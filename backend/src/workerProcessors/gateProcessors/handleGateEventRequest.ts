import { Job } from 'bullmq';
import { GRACE_PERIOD_EARLY_ENTERANCE_MINUTES, OCCUPANCY_CHECK_DELAY_AFTER_ENTRY } from '../../constants/constants.js';
import { ParkingSessionStatus, paymentMethod, ReservationsStatus } from '../../generated/prisma/index.js';
import { ParkingSlot } from '../../mongo_Models/parkingSlot.js';
import { sessionLifecycleQueue } from '../../queues/queues.js';
import { prisma } from "../../routes/prsimaForRouters.js";
import { AlertSeverity, AlertStatus, AlertType, SlotStatus } from '../../types/parkingEventTypes.js';
import { getMQTTClient_IN_WORKER } from '../../workers/consumer.js';
import { assignSlotAndStartSession, findSafeAlternativeSlot } from '../Helpers/helpers.js';
// ... الدوال المساعدة findSafeAlternativeSlot و assignSlotAndStartSession تبقى كما هي ...
import { getEmitter } from '../../db&init/redisWorkerEmitterWithClient.js';
import { redisWorker } from '../../workers/consumer.js';
import { normalizePlate } from '../../utils/plateNormalizer.js';
import { Alert } from '../../mongo_Models/alert.js';
import { getAvailableEmergencySlotId } from '../slotProcessors/getEmergencySlots.js';


/**
 * 🚪 الدالة الرئيسية التي تتعامل مع طلبات الدخول من البوابة (بنمط القرار النهائي).
 */
export const handleGateEntryRequest = async (job: Job) => {
    const { requestId, gate = "gate1", command, reason: incomingReason } = job.data;

    console.log("plate number before normalization: ", job.data.plateNumber);
    const plateNumber = normalizePlate(job.data.plateNumber);
    console.log("plate number after normalization: ", plateNumber);

    // 1. تعريف متغيرات القرار النهائي
    let decision = 'DENY_ENTRY'; // القيمة الافتراضية هي الرفض
    let reason = 'UNHANDLED_CASE';
    let slotName: string | null = null;
    let message: string | null = null;
    let jobStatus: object = { success: false, decision, reason, slotName };



    const mqttClient = await getMQTTClient_IN_WORKER();
    const responseTopic = `garage/gate/event/response`;

    if (incomingReason === "ADMIN_OVERRIDE") {
        // 💡 تم تعديلها هنا إلى ENTRY بدلاً من EXIT لتناسب بوابة الدخول
        decision = command === "OPEN" ? "ALLOW_ENTRY" : "DENY_ENTRY";
        reason = "ADMIN_OVERRIDE";
        message = `Gate ${command} command issued by admin.`;
        jobStatus = { success: true, decision, reason, message };

        const responsePayload = JSON.stringify({
            requestId, decision, gate, reason, message, plateNumber,
            timestamp: new Date().toISOString(),
        });
        console.log("got an Admin event to gate ", gate, "to", command, "applying...");
        mqttClient.publish(responseTopic, responsePayload);
        return jobStatus; // إنهاء الدالة بنجاح للأدمن
    }

    // 2️⃣ فحص اللوحة يأتي هنا (لن يضايق الأدمن الآن لأن الأدمن عمل return فوق)
   if (!plateNumber) {
        decision = 'DENY_ENTRY';
        reason = 'INVALID_PLATE_FORMAT';
        message = 'The system could not recognize or parse the vehicle plate number.';
        jobStatus = { success: false, decision, reason, slotName: null };

        console.error(`🚨 [CRITICAL ALERT] Camera failed to parse plate at ${gate}. Raw Data: "${job.data.plateNumber}"`);

        // 💾 حفظ التنبيه فوراً في الـ MongoDB عشان الفرونت إند يلقطه
        try {
            await Alert.create({
                alert_type: AlertType.CAMERA_OFFLINE, 
                severity: AlertSeverity.CRITICAL, // تصنيف حرِج لأن البوابة هتقف
                description: `فشلت الكاميرا في قراءة لوحة السيارة عند بوابة (${gate}). القراءة الخام من الـ Pi كانت: "${job.data.plateNumber || 'فارغة/بيضاء'}"`,
                plate_number: job.data.plateNumber || "UNKNOWN",
                status: AlertStatus.PENDING,
                details: { gate, requestId, jobId: job.id },
                timestamp: new Date()
            });
            console.log("💾 Critical Alert saved: Camera Reading Failure.");
        } catch (dbErr: any) {
            console.error(`❌ Failed to save Alert to DB: ${dbErr.message}`);
        }

        // 📢 إرسال الرد الفوري للبوابة عبر الـ MQTT عشان تقفل وماتفضلش معلقة
        const responsePayload = JSON.stringify({
            requestId,
            decision,
            gate,
            plateNumber: job.data.plateNumber || "UNKNOWN",
            reason,
            message,
            slotName: null,
            timestamp: new Date().toISOString(),
        });
        
        mqttClient.publish(responseTopic, responsePayload);

        // 🟢 نرجع الـ status ونقفل الـ Job بنجاح مُعالج بدل ما نعمل throw يضرب الـ Worker
        return jobStatus; 
    }


    try {
        if (!plateNumber) {
            reason = 'MISSING_PLATE_NUMBER';
            throw new Error('Missing plateNumber in job data');
        }



        const vehicle = await prisma.vehicle.findUnique({
            where: { plate: plateNumber }
        });

        if (vehicle?.hasOutstandingDebt) {
            console.warn(`BLACKLISTED vehicle ${plateNumber} attempted entry.`);
            reason = 'OUTSTANDING_DEBT';
            message = 'This vehicle has unpaid fees. Please contact customer service to unlock. How did you reserve?';
            decision = 'DENY_ENTRY';
// 💾 حفظ التنبيه الأمني في الداتا بيز
            await Alert.create({
                alert_type: AlertType.SUSPICIOUS_ACTIVITY, 
                severity: AlertSeverity.HIGH,
                plate_number: plateNumber,
                description: `plate ${plateNumber} is blacklisted and trying to get from gate (${gate}).`,
                status: AlertStatus.PENDING,
                details: { gate, requestId, vehicleId: vehicle.id },
                timestamp: new Date()
            });
            // ارمي خطأ هنا عشان نوقف التنفيذ ونروح للـ finally
            throw new Error(reason);
        }

        const now = new Date();
        const gracePeriodStart = new Date(now.getTime() + GRACE_PERIOD_EARLY_ENTERANCE_MINUTES * 60000);

        console.log(await prisma.reservation.findMany({ include: { vehicle: true } }));

        const reservation = await prisma.reservation.findFirst({
            where: {
                vehicle: { plate: plateNumber },
                status: ReservationsStatus.CONFIRMED,
                startTime: { lte: gracePeriodStart },
                endTime: { gte: now },
            },
            include: { vehicle: true }

        });
        console.log(reservation ? `Reservation found for plate ${plateNumber}: ${reservation.id}` : `No reservation found for plate ${plateNumber}.`);
        // =======================
        //  الحالة أ: يوجد حجز
        // =======================
        if (reservation) {

            const reservationLateJob = await sessionLifecycleQueue.getJob(`no_show_check_${reservation.id}`)


            console.log(`🔍 Found reservation ${reservation.id} for plate ${plateNumber}.`);
            const designatedSlotStatus = await ParkingSlot.findById(reservation.slotId).select('status').lean();
            console.log(`Designated slot ${reservation.slotId} status: ${designatedSlotStatus?.status}`);

const currentStatus = designatedSlotStatus?.status?.toUpperCase();
         if (
    currentStatus === SlotStatus.AVAILABLE.toUpperCase() ||
    currentStatus === SlotStatus.RESERVED.toUpperCase() ||
    currentStatus === "AVAILABLE" || 
    currentStatus === "RESERVED"
) {
                const designatedSlot = await prisma.parkingSlot.findUnique({ where: { id: reservation.slotId } });
                await assignSlotAndStartSession(reservation, designatedSlot);
                console.log(`✅ Reservation honored. Vehicle ${plateNumber} assigned to slot ${designatedSlot?.id}.`);
                console.log(`saeed ${designatedSlotStatus} vs ${SlotStatus.AVAILABLE.toUpperCase()}`);
                // ✅ تعيين القرار بالنجاح
                decision = 'ALLOW_ENTRY';
                reason = 'RESERVATION_HONORED';
                message = `Vehicle assigned to reserved slot ${designatedSlot?.id} and session started.`;
                slotName = designatedSlot?.id || "";
                await reservationLateJob?.remove();


            } else {
                console.log(`⚠️ Designated slot is OCCUPIED. Searching for a safe alternative for reservation ${reservation.id}...`);
                const alternativeSlot = await findSafeAlternativeSlot();

                if (alternativeSlot) {
                    await assignSlotAndStartSession(reservation, alternativeSlot);

                    console.log(`✅ reservation relocated. Vehicle ${plateNumber} assigned to alternative slot ${alternativeSlot.id}.`);
                    // ✅ تعيين القرار بالنجاح مع مكان بديل
                    decision = 'ALLOW_ENTRY';
                    reason = 'VIOLATED_RESERVATION_RELOCATED';
                    message = `Vehicle assigned to alternative slot ${alternativeSlot.id} and session started.`;
                    slotName = alternativeSlot.id;
                    await reservationLateJob?.remove();

                } else {
                    // 🔥 هنا يتدخل بطل الطوارئ (Emergency Slot) 🔥
                    console.warn(`🚨 No normal alternative slots available! Trying to rescue with EMERGENCY SLOT...`);
                    const emergencySlotId = await getAvailableEmergencySlotId();

                    if (emergencySlotId) {
                        // جلب بيانات مكان الطوارئ لتمريرها لدالة الـ Session
                        const emergencySlot = await prisma.parkingSlot.findUnique({ where: { id: emergencySlotId } });
                        
                        // تعيين العميل في مكان الطوارئ
                        await assignSlotAndStartSession(reservation, emergencySlot);
                        
                        console.log(`🚑 EMERGENCY RESCUE SUCCESS. Vehicle ${plateNumber} assigned to EMERGENCY slot ${emergencySlotId}.`);
                        decision = 'ALLOW_ENTRY';
                        reason = 'EMERGENCY_RELOCATION';
                        message = `Your slot was occupied. You have been redirected to EMERGENCY slot ${emergencySlotId}.`;
                        slotName = emergencySlotId;
                        await reservationLateJob?.remove();

                    } else {
                        // 💀 هنا الجراج حرفياً جايب آخره ومفيش حتى طوارئ (الحالة الأسوأ)
                        reason = 'NO_SAFE_ALTERNATIVE_SLOT';
                        message = 'Garage is fully occupied including emergency slots; no safe slots available.';
                        await Alert.create({
                            alert_type: AlertType.VIOLATION,
                            severity: AlertSeverity.CRITICAL,
                            plate_number: plateNumber,
                            description:`Severe congestion crisis: A car holds a confirmed reservation ID ${reservation.id} but its spot is occupied, and no alternative or emergency parking space was found in the garage! Entry denied.`,
                            status: AlertStatus.PENDING,
                            details: { gate, requestId, reservationId: reservation.id, designatedSlotId: reservation.slotId },
                            timestamp: new Date()
                        });
                        // هنا هينزل يكمل عادي والقرار هيفضل 'DENY_ENTRY'
                    }
                }
            

            }
        }
        // =======================
        //  الحالة ب: لا يوجد حجز (Walk-in)
        // =======================
        else {
            const permission = await redisWorker.get(`entry-permit:${plateNumber}`);

            if (!permission) {
                reason = 'NO_RESERVATION_OR_PERMIT';
                message = 'No walk-in permit found, have you scanned the QR code.';
                 await Alert.create({
                alert_type: AlertType.VIOLATION, 
                severity: AlertSeverity.MEDIUM, // تصنيف حرِج لأن البوابة هتقف
description: `Camera failed to read the vehicle plate at gate (${gate}). Raw data from Pi: "${job.data.plateNumber || 'empty/blank'}"`,                plate_number: job.data.plateNumber || "UNKNOWN",
                status: AlertStatus.PENDING,
                details: { gate, requestId, jobId: job.id },
                timestamp: new Date()
            });

            } else {
                console.log(`🅿️ Walk-in permit found for ${plateNumber}. Searching for a safe slot...`);
                const { userId, vehicleId, expectedExitTime, paymentTypeDecision, paymentIntentId } = JSON.parse(permission);
                const expectedExitTimeDate = new Date(expectedExitTime); // Convert string to Date
                const safeSlot = await findSafeAlternativeSlot();

                if (!safeSlot) {
                    reason = 'GARAGE_IS_FULL';
                    message = 'Sorry, the garage is currently full.'; // Add message for this case
                } else {


                    const now = new Date(); // Get current time precisely here
                    const exitDelay = expectedExitTimeDate.getTime() - now.getTime();
                    const occupancyCheckDelay = OCCUPANCY_CHECK_DELAY_AFTER_ENTRY; // Use constant

                    // 2. Create Delayed Jobs
                    const exitJob = await sessionLifecycleQueue.add(
                        'check-session-expiry',
                        { vehicleId }, // Initial data, will update with sessionId
                        { delay: exitDelay > 0 ? exitDelay : 0 }
                    );

                    const occupancyCheckJob = await sessionLifecycleQueue.add(
                        'check-actual-occupancy',
                        { vehicleId }, // Initial data, will update with sessionId
                        { delay: occupancyCheckDelay }
                    );

                    if (!exitJob?.id || !occupancyCheckJob?.id) {
                        // Attempt to remove jobs if one failed
                        if (exitJob) await exitJob.remove();
                        if (occupancyCheckJob) await occupancyCheckJob.remove();
                        throw new Error('Failed to create necessary session jobs for walk-in.');
                    }

                    if (paymentTypeDecision === paymentMethod.CARD && !paymentIntentId) {
                        // Attempt to remove jobs if one failed
                        if (exitJob) await exitJob.remove();
                        if (occupancyCheckJob) await occupancyCheckJob.remove();
                        throw new Error('payment should be with cart and there is not payment Id in the redis permission.');
                    }

                    const newSession = await prisma.parkingSession.create({
                        data:
                        {
                            userId, vehicleId, slotId: safeSlot.id, expectedExitTime,
                            entryTime: now, exitCheckJobId: exitJob.id,
                            occupancyCheckJobId: occupancyCheckJob.id, status: ParkingSessionStatus.ACTIVE,
                            paymentType: paymentTypeDecision,
                            paymentIntentId,
                        }
                    });

                    // 4. Update Jobs with Session ID
                    await exitJob.updateData({ ...exitJob.data, parkingSessionId: newSession.id });
                    await occupancyCheckJob.updateData({ ...occupancyCheckJob.data, parkingSessionId: newSession.id });

                    await ParkingSlot.updateOne({ _id: safeSlot.id }, {
                        $set: {
                            status: SlotStatus.ASSIGNED, current_vehicle: {
                                plate_number: plateNumber,
                                occupied_since: null,
                                reservation_id: null,

                            }
                        },
                        // Optional: $inc stats.total_uses_today if assignment counts
                    });
                    await redisWorker.del(`entry-permit:${plateNumber}`);

                    // ✅ تعيين القرار بالنجاح للـ Walk-in
                    decision = 'ALLOW_ENTRY';
                    message = `Walk-in vehicle assigned to slot ${safeSlot.id} and session started.`;
                    reason = 'WALK_IN_PERMIT_ACCEPTED';
                    slotName = safeSlot.id;
                }
            }
        }

        jobStatus = { success: true, decision, reason, slotName, message };

    } catch (error: any) {
        console.error(`❌ CRITICAL ERROR in job ${job.id}: ${error.message}`);
        reason = 'INTERNAL_SERVER_ERROR'; // decision يبقى على قيمته الافتراضية 'DENY_ENTRY'
        jobStatus = { success: false, error: error.message };

    } finally {
        // 2. إرسال القرار النهائي عبر MQTT
        // هذا الجزء سيعمل دائمًا، سواء نجحت العملية أو فشلت
        const responsePayload = JSON.stringify({
            requestId,
            decision,
            gate,
            plateNumber,
            reason,
            message,
            slotName,
            timestamp: new Date().toISOString(),
        });



        console.log(`📢 Publishing final decision to topic ${responseTopic}:`, responsePayload);
        mqttClient.publish(responseTopic, responsePayload);
        getEmitter().to(`user_${plateNumber}`).emit("DECISION_GATE_ENTRY_EMIT", {
            status: "DECISION_MADE",
            decision,
            message,
            slotName
        })

        // 3. إرجاع نتيجة المهمة للـ Queue نفسها
        return jobStatus;
    }
};