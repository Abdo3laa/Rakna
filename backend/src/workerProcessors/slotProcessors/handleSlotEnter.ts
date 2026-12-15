import { ParkingSlot } from "../../mongo_Models/parkingSlot.js";
import { AlertSeverity, AlertType, SlotStatus } from "../../types/parkingEventTypes.js";
import { prisma } from '../../routes/prsimaForRouters.js';
import { ParkingSessionStatus } from "../../generated/prisma/client.js"; // Import SlotType
import { sessionLifecycleQueue } from "../../queues/queues.js"; // Corrected import
import { Alert } from "../../mongo_Models/alert.js";
import { sendFCMNotification } from "../../services/notifications.js";

import { findSafeAlternativeSlot } from "../Helpers/helpers.js";
import { HANDLE_HAS_DONE_VIOLATION, HANDLE_SLOT_ENTER_EMIT, HANDLE_SLOT_HAS_BEEN_OVERTAKEN, OCCUPANCY_CHECK_DELAY_AFTER_ENTRY } from "../../constants/constants.js";
import { getAvailableEmergencySlotId } from "./getEmergencySlots.js";
import { getEmitter } from "../../db&init/redisWorkerEmitterWithClient.js";
interface SlotEnterParams {
    slot_id: string;
    plate_number: string | null;
    timestamp: any;
}

export const handleSlotEnter = async ({ slot_id, plate_number, timestamp }: SlotEnterParams) => {
    const Emitter = getEmitter();


    if (!plate_number) {
        console.warn(`🅿️ Slot ${slot_id} occupied, but no plate number detected.`);
        // Optionally update slot to OCCUPIED without vehicle details, or create an alert
        await ParkingSlot.updateOne({ _id: slot_id }, { $set: { status: SlotStatus.OCCUPIED, 'current_vehicle': null } });
        await Alert.create({
            alert_type: AlertType.CAMERA_OFFLINE,
            title: 'Occupancy Without Plate',
            description: `Slot ${slot_id} became occupied but no license plate was detected.`,
            severity: AlertSeverity.LOW,
            timestamp: new Date(timestamp) instanceof Date ? new Date(timestamp) : new Date(),
            details: { slotId: slot_id }
        });
        return; // Exit early
    }

    const userVehicle = await prisma.vehicle.findUnique({
        where: {
            plate: plate_number
        }
    })

    // If no plate number detected, we can't do much matching, maybe just log or create a basic alert


    // Use lean() for performance if not modifying the object directly after fetching
    const TargetSlot = await ParkingSlot.findById(slot_id).lean();
    const eventTimestamp = new Date(timestamp); // Ensure it's a Date object

    if (!TargetSlot) {
        console.error(`❌ handleSlotEnter: Couldn't find slot ID [${slot_id}] sent with the event.`);
        // Maybe create a critical alert here?
        throw new Error(`Slot ID [${slot_id}] not found in MongoDB.`);
    }

    switch (TargetSlot.status) {
        // --- Case 1: Slot was ASSIGNED (Expected Scenario or Conflict) ---
        case SlotStatus.ASSIGNED:

            // --- Subcase 1.1: Correct Vehicle Arrived ---
            if (TargetSlot.current_vehicle.plate_number === plate_number) {
                console.log(`✅ Correct vehicle ${plate_number} reached assigned slot ${slot_id}.`);

                // Update MongoDB: Set as OCCUPIED, record actual occupancy time
                await ParkingSlot.updateOne(
                    { _id: slot_id },
                    {
                        $set: {
                            status: SlotStatus.OCCUPIED,
                            current_vehicle: {
                                ...TargetSlot.current_vehicle,
                                occupied_since: eventTimestamp
                            }
                        },
                        $inc: { 'stats.total_uses_today': 1 }
                    }
                );

                Emitter.to(`user_${userVehicle?.userId}`).emit(HANDLE_SLOT_ENTER_EMIT, {
                    type: "SLOT_ENTER_SUCCESS",
                    message: "You have parked, your car is now safe!"
                })
                // Cancel the occupancy check job (no longer needed)
                try {
                    const session = await prisma.parkingSession.findFirst({
                        where: { slotId: slot_id, status: ParkingSessionStatus.ACTIVE },
                        select: { id: true, occupancyCheckJobId: true }
                    });
                    if (session?.occupancyCheckJobId) {
                        const occupancyJob = await sessionLifecycleQueue.getJob(session.occupancyCheckJobId);
                        if (occupancyJob) {
                            await occupancyJob.remove();
                            console.log(`🧹 Removed occupancy check job ${session.occupancyCheckJobId} for session ${session.id}.`);
                        }
                    } else {
                        console.warn(`No active session or occupancy check job ID found for slot ${slot_id} to remove the check job.`);
                    }
                } catch (error) {
                    console.error(`Error removing occupancy check job for slot ${slot_id}:`, error);
                }

            }
            // --- Subcase 1.2: WRONG Vehicle Entered Assigned Slot ---
            else {
                const expectedPlate = TargetSlot.current_vehicle.plate_number;
                console.warn(`🚨 WRONG VEHICLE! Vehicle ${plate_number} entered slot ${slot_id}, which was assigned to ${expectedPlate}.`);

                try {

                    // 1. Create Alert for Dashboard
                    await Alert.create({
                        alert_type: AlertType.SLOT_CONFLICT,
                        title: 'Wrong Slot Occupied',
                        description: `Vehicle [${plate_number}] occupied slot [${slot_id}] which was assigned to vehicle [${expectedPlate}].`,
                        severity: AlertSeverity.HIGH,
                        timestamp: eventTimestamp,
                        details: {
                            slotId: slot_id,
                            detectedPlate: plate_number,
                            expectedPlate: expectedPlate,
                            assignedSessionId: TargetSlot.current_vehicle.reservation_id // Assuming this holds session/reservation ID
                        }
                    });

                    // 2. Update MongoDB: Mark Slot as CONFLICTED
                    await ParkingSlot.updateOne({ _id: slot_id }, {
                        $set: {
                            status: SlotStatus.CONFLICT, // <-- Set conflict state
                            'current_vehicle.plate_number': plate_number, // Store actual plate
                            'current_vehicle.occupied_since': eventTimestamp, // Store actual time
                            'conflict_details': { // Store expected info
                                expected_plate: expectedPlate,
                                assigned_session_id: TargetSlot.current_vehicle.reservation_id
                            }
                        },
                        $inc: { 'stats.total_uses_today': 1 } // Still counts as a use
                    });
                    console.log(`🚩 Slot ${slot_id} marked as CONFLICTED. Actual: ${plate_number}, Expected: ${expectedPlate}.`);


                    // 2.1 the slot that the occupier has Assigned but didn't go for it 


                    const violatorVehicle = await prisma.vehicle.findUnique({ where: { plate: plate_number } });
                    let violatorSession = null;
                    if (violatorVehicle) {
                        violatorSession = await prisma.parkingSession.findFirst({
                            where: { vehicleId: violatorVehicle.id, status: ParkingSessionStatus.ACTIVE },
                            select: { id: true, slotId: true, occupancyCheckJobId: true, userId: true } // هات المكان الأصلي والجوب
                        });

                        if (violatorSession && violatorSession.slotId && violatorSession.slotId !== slot_id) {

                            await ParkingSlot.updateOne({
                                _id: violatorSession.slotId,
                            }, {
                                $set: {
                                    status: SlotStatus.AVAILABLE,
                                    current_vehicle: {}
                                }
                            })
                            //make it even available before the affected person search for another slot so it can be possible that he finds it
                            console.log(`🧹 Freed original slot ${violatorSession.slotId} for violator session ${violatorSession.id}.`);

                            await prisma.parkingSession.update({
                                where: { id: violatorSession.id },
                                data: { involvedInConflict: true,
                                    slotId: slot_id
                                 }
                            });
                            console.log(`Marked session for violating vehicle ${plate_number} as involvedInConflict.`);

                        }
                    } else {
                        console.log(`couldn't mark the violated session ${plate_number}  as involvedInConflict `)
                        // throw new Error(`couldn't mark the violated session ${plate_number}  as involvedInConflict `)
                        //thorw will stop the logic and exit the job right here 

                    }


                    // 3. Attempt to rescue the affected user (Victim 'A')
                    const affectedUserSession = await prisma.parkingSession.findFirst({
                        where: { slotId: slot_id, status: ParkingSessionStatus.ACTIVE },
                        include: {
                            user: true,
                            vehicle: { select: { plate: true } }
                        },
                    });

                    if (!affectedUserSession || !affectedUserSession.userId || affectedUserSession.vehicle.plate !== expectedPlate) {
                        // If the session found doesn't match expected plate, log inconsistency but proceed cautiously
                        console.error(`CRITICAL INCONSISTENCY during conflict: Slot ${slot_id} assigned to ${expectedPlate}, but found ACTIVE session ${affectedUserSession?.id} for plate ${affectedUserSession?.vehicle.plate}. Alert created, but cannot reliably redirect.`);
                        // Maybe update the Alert created earlier with session ID if found?
                        break; // Exit case, manual intervention needed via alert
                    }

                    // --- Rescue Logic ---
                    let newSlotId: string | null = null;
                    let notificationTitle = "";
                    let notificationBody = "";

                    // Cancel the original occupancy check job regardless
                    if (affectedUserSession.occupancyCheckJobId) {
                        const oldOccupancyJob = await sessionLifecycleQueue.getJob(affectedUserSession.occupancyCheckJobId);
                        if (oldOccupancyJob) {
                            await oldOccupancyJob.remove();
                            console.log(`🧹 Removed OLD occupancy check job ${affectedUserSession.occupancyCheckJobId} for conflicted session ${affectedUserSession.id}.`);
                        }
                    }

                    const safeAlternativeSlot = await findSafeAlternativeSlot();

                    if (safeAlternativeSlot) {
                        newSlotId = safeAlternativeSlot.id;
                        console.log(`Found alternative slot ${newSlotId} for affected session ${affectedUserSession.id}.`);

                        // Assign the new slot in MongoDB
                        await ParkingSlot.updateOne({ _id: newSlotId }, {
                            $set: {
                                status: SlotStatus.ASSIGNED,
                                current_vehicle: {
                                    plate_number: affectedUserSession.vehicle.plate,
                                    occupied_since: null,
                                    reservation_id: affectedUserSession.reservationId?.toString()
                                }
                            }
                        });

                        // Schedule NEW occupancy check for the ALTERNATIVE slot
                        const newOccupancyCheckJob = await sessionLifecycleQueue.add(
                            'check-actual-occupancy',
                            { parkingSessionId: affectedUserSession.id },
                            { delay: OCCUPANCY_CHECK_DELAY_AFTER_ENTRY }
                        );
                        console.log(`✨ Scheduled NEW occupancy check job ${newOccupancyCheckJob.id} for redirected session ${affectedUserSession.id} to slot ${newSlotId}.`);


                        notificationTitle = "🔄 Your Parking Slot has changed";
                        notificationBody = `Apologies! Your original slot ${slot_id} was occupied by mistake. You have been redirected to slot ${newSlotId}.`;

                        // Update Prisma Session with new slot and new job ID
                        await prisma.parkingSession.update({
                            where: { id: affectedUserSession.id },
                            data: {
                                slotId: newSlotId,
                                occupancyCheckJobId: newOccupancyCheckJob.id! // Store the NEW job ID
                            }
                        });




                    } else {
                        // No safe alternative, search for emergency
                        const emergencySlotId = await getAvailableEmergencySlotId();
                        if (emergencySlotId) {
                            newSlotId = emergencySlotId;
                            console.log(`Found available emergency slot ${emergencySlotId} for affected session ${affectedUserSession.id}.`);

                            // Assign emergency slot in MongoDB
                            await ParkingSlot.updateOne({ _id: emergencySlotId }, {
                                $set: {
                                    status: SlotStatus.ASSIGNED,
                                    current_vehicle: {
                                        plate_number: affectedUserSession.vehicle.plate,
                                        occupied_since: null,
                                        reservation_id: affectedUserSession.reservationId?.toString()
                                    }
                                }
                            });

                            notificationTitle = "⚠️ Redirected to Emergency Slot";
                            notificationBody = `Your original slot ${slot_id} is occupied, and no alternatives are free. Please proceed to emergency slot ${emergencySlotId}.`;

                            // Update Prisma Session ONLY with new slot ID (NO occupancy check job for emergency)
                            await prisma.parkingSession.update({
                                where: { id: affectedUserSession.id },
                                data: {
                                    slotId: emergencySlotId,
                                    occupancyCheckJobId: null // Explicitly clear/nullify occupancy check
                                }
                            });

                        } else {
                            // No alternative, no emergency
                            console.error(`‼️ CRITICAL: No alternative or emergency slots available for affected session ${affectedUserSession.id}.`);
                            notificationTitle = "⚠️ Critical Parking Issue!";
                            notificationBody = `Your original slot ${slot_id} is occupied, and NO alternative or emergency slots are available. Please contact support immediately.`;
                            // Optional: Update session status
                            // await prisma.parkingSession.update({ where: { id: affectedUserSession.id }, data: { status: ParkingSessionStatus.CONFLICT } });
                        }
                    }

                    //Emit to the affected user
                    if (newSlotId) {
                        Emitter.to(`user_${affectedUserSession.userId}`).emit(HANDLE_SLOT_HAS_BEEN_OVERTAKEN, {
                            type: "SLOT_OVERTAKEN",
                            title: notificationTitle,
                            message: notificationBody,
                            newSlotId: newSlotId,
                            sessionId: affectedUserSession.id
                        })
                    }

                    if (violatorSession?.id) {
                        // Emit to the vaiolator 
                        Emitter.to(`user_${violatorSession.userId}`).emit(HANDLE_HAS_DONE_VIOLATION, {
                            type: "SLOT_VIOLATION",
                            title: "⚠️ Wrong Slot Occupied",
                            message: "You parked in a reserved slot. A violation penalty has been added to your session.",
                            sessionId: violatorSession.id,
                            newSlotId: slot_id,
                        })
                    }


                    if (affectedUserSession.user.notificationToken) {
                        await sendFCMNotification(
                            affectedUserSession.user.notificationToken,
                            notificationTitle,
                            notificationBody,

                        );
                    } else {
                        console.warn(`No notification token found for user in session ${affectedUserSession.user.name}`);
                    }





                    // Optional: Mark the affected user's session too
                    // await prisma.parkingSession.update({ where: { id: affectedUserSession.id }, data: { involvedInConflict: true }});


                } catch (error) {
                    console.error(`Error handling affected user for slot conflict at ${slot_id}:`, error);
                    // Let the error propagate so the job fails if rescue fails critically
                    throw error;
                }
            }
            break;

        // --- Case 2 & 3: Car entered an AVAILABLE or RESERVED slot ---
        case SlotStatus.AVAILABLE:
        case SlotStatus.RESERVED:
            console.warn(`🚨 WRONG/UNAUTHORIZED PARKING! Vehicle ${plate_number} entered ${TargetSlot.status} slot ${slot_id}.`);

            try {
                // Step 1: Check if this vehicle actually has an active session in the garage
                const violatorVehicle = await prisma.vehicle.findUnique({ where: { plate: plate_number } });
                let violatorSession = null;

                if (violatorVehicle) {
                    violatorSession = await prisma.parkingSession.findFirst({
                        where: { vehicleId: violatorVehicle.id, status: ParkingSessionStatus.ACTIVE },
                        select: {
                            id: true,
                            slotId: true,
                            userId: true,
                            occupancyCheckJobId: true,
                            user: {
                                select: {
                                    notificationToken: true
                                }
                            }
                        }
                    });
                }

                if (violatorSession) {
                    // ==========================================
                    // SCENARIO A: Registered User, Wrong Slot 
                    // (Lazy or confused parker who has an active session)
                    // ==========================================
                    console.log(`User ${violatorSession.userId} parked in the wrong slot. Initiating penalty protocol...`);

                    // 1. Free their originally assigned slot (if they had one and it's different)
                    if (violatorSession.slotId && violatorSession.slotId !== slot_id) {
                        await ParkingSlot.updateOne(
                            { _id: violatorSession.slotId },
                            {
                                $set: {
                                    status: SlotStatus.AVAILABLE,
                                    current_vehicle: {}
                                }
                            }
                        );
                        console.log(`🧹 Freed original slot ${violatorSession.slotId} for violator session ${violatorSession.id}.`);
                    }

                    // 2. Mark this current slot as OCCUPIED by the violator
                    await ParkingSlot.updateOne(
                        { _id: slot_id },
                        {
                            $set: {
                                status: SlotStatus.OCCUPIED,
                                current_vehicle: {
                                    plate_number: plate_number,
                                    occupied_since: eventTimestamp,
                                    reservation_id: violatorSession.id,
                                    is_violation: true
                                }
                            },
                            $inc: { 'stats.total_uses_today': 1 }
                        }
                    );

                    // 3. Mark session with violation in Prisma
                    await prisma.parkingSession.update({
                        where: { id: violatorSession.id },
                        data: { involvedInConflict: true,
                            slotId: slot_id
                         } // Or create a specific violation record
                    });

                    // 4. Cancel their original occupancy check job so they don't get a false "No Show"
                    if (violatorSession.occupancyCheckJobId) {
                        const oldJob = await sessionLifecycleQueue.getJob(violatorSession.occupancyCheckJobId);
                        if (oldJob) {
                            await oldJob.remove();
                            console.log(`🧹 Removed old occupancy check job for violator session ${violatorSession.id}.`);
                        }
                    }

                    // 5. Emit penalty notification to the violator
                    const violationTitle = "⚠️ Wrong Slot Occupied";
                    const violationMessage = `You parked in a ${TargetSlot.status.toLowerCase()} slot instead of your assigned one. A violation penalty has been applied.`;

                    Emitter.to(`user_${violatorSession.userId}`).emit(HANDLE_HAS_DONE_VIOLATION, {
                        type: "SLOT_VIOLATION",
                        title: violationTitle,
                        message: violationMessage,
                        sessionId: violatorSession.id,
                        newSlotId: slot_id
                    });

                    // 6. Send FCM Notification
                    if (violatorSession.user?.notificationToken) {
                        await sendFCMNotification(
                            violatorSession.user.notificationToken,
                            violationTitle,
                            violationMessage
                        );
                    }

                    // Note: If the slot was RESERVED, we don't need to rescue the reserver HERE.
                    // The Gate Logic will safely relocate the reserver when they arrive at the gate
                    // because it will see this slot is now OCCUPIED.

                } else {
                    // ==========================================
                    // SCENARIO B: Unregistered Vehicle 
                    // (Security Breach! Tailgating or manual gate open)
                    // ==========================================
                    console.error(`‼️ SECURITY BREACH! Unknown vehicle ${plate_number} parked in ${slot_id} without an active session.`);

                    // 1. Mark slot as OCCUPIED to keep garage map/UI accurate
                    await ParkingSlot.updateOne(
                        { _id: slot_id },
                        {
                            $set: {
                                status: SlotStatus.OCCUPIED,
                                current_vehicle: {
                                    plate_number: plate_number,
                                    occupied_since: eventTimestamp,
                                    is_unauthorized: true
                                }
                            },
                            $inc: { 'stats.total_uses_today': 1 }
                        }
                    );

                    // 2. Create Critical Alert for Dashboard/Security
                    await Alert.create({
                        alert_type: AlertType.SUSPICIOUS_ACTIVITY, // Or SLOT_CONFLICT if SECURITY_BREACH doesn't exist
                        title: 'Unauthorized Vehicle Detected',
                        description: `Vehicle [${plate_number}] with NO ACTIVE SESSION bypassed the gate and occupied slot [${slot_id}].`,
                        severity: AlertSeverity.CRITICAL,
                        timestamp: eventTimestamp,
                        details: {
                            slotId: slot_id,
                            detectedPlate: plate_number,
                            originalStatus: TargetSlot.status
                        }
                    });

                    // 3. Optional: Emit to Admin Dashboard for immediate action
                    // Emitter.to('admin_dashboard').emit('CRITICAL_SECURITY_ALERT', { ... });
                }

            } catch (error) {
                console.error(`Error handling ${TargetSlot.status} slot override at ${slot_id}:`, error);
                throw error;
            }
            break;

        // --- Case 3: Handling Duplicates / Weird States ---
        case SlotStatus.OCCUPIED:
            if (TargetSlot.current_vehicle?.plate_number === plate_number) {
                console.log(`🔄 Duplicate OCCUPIED event for vehicle ${plate_number} in slot ${slot_id}. Ignoring.`);
            } else {
                console.error(`‼️ CRITICAL STATE! Vehicle ${plate_number} detected entering slot ${slot_id} already OCCUPIED by ${TargetSlot.current_vehicle?.plate_number}.`);
                await Alert.create({
                    alert_type: AlertType.SLOT_CONFLICT,
                    title: 'Impossible scenario how occupied an occupied slot',
                    description: `Vehicle [${plate_number}] occupied slot [${slot_id}] which was already occupied, should never happen`,
                    severity: AlertSeverity.HIGH,
                    timestamp: eventTimestamp,
                    details: {
                        slotId: slot_id,
                        detectedPlate: plate_number,
                    }
                });
            }
            break;

        // --- Case 4: CONFLICTED slot (Maybe ignore new entries?) ---
        case SlotStatus.CONFLICT:
            console.warn(` Vehicle ${plate_number} attempted to enter slot ${slot_id} which is already in CONFLICTED state. Ignoring event.`);
            // Or create another alert? For now, ignoring seems safest.
            break;


        case SlotStatus.MAINTENANCE:
        case SlotStatus.DISABLED: // لو بتستخدم الحالة دي
            console.error(`‼️ VIOLATION! Vehicle ${plate_number} entered slot ${slot_id} which is marked as ${TargetSlot.status}.`);
            // 1. إنشاء Alert عالي الأهمية
            await Alert.create({
                alert_type: AlertType.VIOLATION,
                title: `Entry into ${TargetSlot.status} Slot`,
                description: `Vehicle [${plate_number}] entered slot [${slot_id}] which is currently marked as ${TargetSlot.status}.`,
                severity: AlertSeverity.CRITICAL,
                timestamp: eventTimestamp,
                details: {
                    slotId: slot_id,
                    detectedPlate: plate_number,
                    slotStatus: TargetSlot.status
                }
            });
            // 2. ‼️ لا تغير حالة المكان في MongoDB ‼️
            // لازم يفضل MAINTENANCE أو DISABLED عشان المشكلة الأصلية متتنسيش
            break;


        default:
            // أي حالة تانية غير متوقعة
            console.warn(`Unhandled slot status [${TargetSlot.status}] for OCCUPIED event at slot ${slot_id}.`);
            await Alert.create({
                alert_type: AlertType.VIOLATION,
                title: 'Unhandled Slot Status on Entry',
                description: `Vehicle [${plate_number}] entered slot [${slot_id}] which had an unexpected status: ${TargetSlot.status}.`,
                severity: AlertSeverity.CRITICAL,
                timestamp: eventTimestamp,
                details: {
                    slotId: slot_id,
                    detectedPlate: plate_number,
                    slotStatus: TargetSlot.status
                }
            });
            break;
    }
};