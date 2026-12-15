import { Router } from "express";
import type { Request, Response } from 'express'
import { prisma } from "../prsimaForRouters.js";

import { CANCELLABLE_PERIOD_MINUTES, GRACE_PERIOD, HOLDAMOUNT_WHILE_RESERVATIONS, MAX_RESERVATION_HOURS, NO_SHOW_PENALTY_AMOUNT, RESERVATION_CHECK_IF_IT_HAS_CONTINUE } from "../../constants/constants.js"
import { ParkingSessionStatus, paymentMethod, Prisma, ReservationsStatus, TransactionStatus } from "../../generated/prisma/client.js";
import { stripe } from "../../services/stripe.js";
import { sessionLifecycleQueue } from "../../queues/queues.js";
import { SlotStatus } from "../../types/parkingEventTypes.js";
import { ParkingSlot } from "../../mongo_Models/parkingSlot.js";
import { getRedisClient } from "../../db&init/redis.js";
//TODO
// import { authMiddleware } from "../middleware/auth"; // ستحتاج إلى middleware للتحقق من هوية المستخدم
//TODO
//  AUTH
//CHECK BUSINESS LOGIC


const router = Router();

// المسار: POST /reservations
// داخل ملف ReservationRoutes.ts

/*
// 1. --- (Create Reservation) ---
// @param plateNumber: رقم لوحة السيارة
// @param startTime: (DateTime string)
// @param endTime: (DateTime string)
// @param paymentTypeDecision: 
// @param isImmediate: (boolean)
*/
router.post("/", async (req: Request, res: Response) => {
  const userId = req.user?.id!;
  //const { plateNumber, startTime, endTime, paymentTypeDecision, paymentMethodId, isImmediate } = req.body;

  const { plateNumber, startTime, endTime, paymentTypeDecision, isImmediate } = req.body;
  let paymentIntentId: string | null = null;
  let globalLockKey: string | null = null;
  const redis = await getRedisClient();

  try {
    console.log(`\n\n🟢 [DEBUG - NEW RESERVATION REQUEST] ===============================`);
    console.log(`👤 User: ${userId} | 🚗 Plate: ${plateNumber} | ⚡ Immediate: ${isImmediate}`);

    // 1. --- 🛡️ الأساسيات (Basic Validation) ---
    if (!plateNumber || !startTime || !endTime || !paymentTypeDecision || (!startTime && !isImmediate)) {
      return res.status(400).json({ error: "All fields are required." });
    }
    const start = isImmediate ? new Date() : new Date(startTime);
    const end = new Date(endTime);
    const now = new Date();
    now.setSeconds(now.getSeconds() - 30);

    console.log(`🕒 Requested Start: ${start.toISOString()} | End: ${end.toISOString()}`);

    if (start >= end || (start < now && !isImmediate)) {
      return res.status(400).json({ error: "Invalid time range." });
    }

    // 2. --- 👤 صلاحية اليوزر والعربة ---
    const user = await prisma.user.findUnique({ where: { id: userId }, include: { Vehicles: true } });
    if (!user) return res.status(404).json({ error: "User not found." });

    const vehicle = user.Vehicles.find((v: any) => v.plate === plateNumber);
    if (!vehicle) return res.status(403).json({ error: "This vehicle does not belong to the user." });

    if (user.hasOutstandingDebt || vehicle.hasOutstandingDebt) {
      return res.status(403).json({ error: "You have an outstanding debt that must be paid first." });
    }
    const durationInHours = (end.getTime() - start.getTime()) / (1000 * 60 * 60);
    if (durationInHours > MAX_RESERVATION_HOURS) {
      return res.status(400).json({ error: `You cannot reserve a slot for more than ${MAX_RESERVATION_HOURS} hours.` });
    }

    if (!user.paymentGatewayToken) {
      return res.status(400).json({ error: `stripe customer id is not found in the database for this user` });

    }

    // 3. --- 🚫 منع الحجز المزدوج (Double Booking Check) ---

    globalLockKey = `lock:reservation:engine`;

// Use Redis SET with flags as separate arguments to satisfy typings
const acquired = await redis.set(globalLockKey, "locked", "PX", 5000, "NX");

    if (!acquired) {
      console.log(`⚠️ [Redis Lock] Race condition blocked for user ${userId}. System is busy.`);
      return res.status(429).json({ error: "Server is processing other requests. Please try again in a second." });
    }

    const existingActiveReservation = await prisma.reservation.findFirst({
      where: {
        userId: userId,
        status: ReservationsStatus.CONFIRMED,
        endTime: { gt: new Date() }
      }
    });

    if (existingActiveReservation) {
      console.log(`❌ [DEBUG] User already has an active reservation: ${existingActiveReservation.id}`);
      return res.status(400).json({ error: "You already have an active reservation." });
    }

    // 4. --- 🧠 البحث الذكي عن مكان (Smart Search) ---
    console.log(`🔍 [DEBUG] Searching for busy slots between ${start.toISOString()} and ${end.toISOString()}...`);

    // 🚨 المشكلة المحتملة رقم 1: status: { not: 'CANCELLED' } 
    // لو الحجز خلص (COMPLETED) بس وقته لسه ماجاش (مثلا مشي بدري)، هيفضل حاجز المكان!
    // الأفضل تخليها: status: 'CONFIRMED' أو تضيف 'COMPLETED' للـ not.
    
const startWithGrace = new Date(start.getTime() - GRACE_PERIOD * 60000);
    const endWithGrace = new Date(end.getTime() + GRACE_PERIOD * 60000);

    const busyFromReservationsDocs = await prisma.reservation.findMany({
      where: {
        status: { notIn: ["FULFILLED", "CANCELLED"] }, // 👈 راقب دي في الديباج
        startTime: { lt: endWithGrace },
        endTime: { gt: startWithGrace }
      },
      select: { id: true, slotId: true, status: true }
    });
    const busyFromReservations = busyFromReservationsDocs.map(r => r.slotId);

    console.log(`📅 [DEBUG] Busy from Reservations:`, busyFromReservationsDocs.map(r => `Slot: ${r.slotId} (ResID: ${r.id}, Status: ${r.status})`));

    const busyFromSessionsDocs = await prisma.parkingSession.findMany({
      where: {
        status: ParkingSessionStatus.ACTIVE,
        expectedExitTime: { gt: startWithGrace }
      },
      select: { id: true, slotId: true }
    });
    const busyFromSessions = busyFromSessionsDocs.map(s => s.slotId);

    console.log(`🚗 [DEBUG] Busy from Active Sessions:`, busyFromSessionsDocs.map(s => `Slot: ${s.slotId} (SessionID: ${s.id})`));

    const busySlotIds = [...new Set([...busyFromReservations, ...busyFromSessions])];
    console.log(`🧱 [DEBUG] ALL Busy Slot IDs combined:`, busySlotIds);

   
    const paymentMethods = await stripe.paymentMethods.list({
      customer: user.paymentGatewayToken,
      type: "card",
    });

    const defaultPaymentMethodId = paymentMethods.data[0]?.id ?? null;

    console.log(`💳 Retrieved ${paymentMethods.data.length} payment methods for user ${userId}.`);

    if (paymentTypeDecision === paymentMethod.CARD && !defaultPaymentMethodId) {
      return res.status(400).json({ error: "User has no linked cards to proceed with payment." });
    }

      const safeBusyIds = busySlotIds.length > 0 ? busySlotIds : ['00000000-0000-0000-0000-000000000000'];

    const newReservation = await prisma.$transaction(async (tx) => {


      let chosenSlotId: string | null = null;
      let isStacked = false;
      console.log(`🔍 [DEBUG] 1. Attempting Stacking Logic FIRST to optimize space...`);

      const stackable: any[] = await tx.$queryRaw`
        SELECT slotId, endTime
        FROM \`Reservation\`
        WHERE endTime <= ${startWithGrace}
        AND status NOT IN ('CANCELLED', 'FULFILLED')
        AND slotId NOT IN (${Prisma.join(safeBusyIds)})
        ORDER BY endTime DESC
        LIMIT 1
        FOR UPDATE SKIP LOCKED
      `;

      if (stackable.length > 0) {
        chosenSlotId = stackable[0].slotId;
        isStacked = true;
        console.log(`✅ [DEBUG] Stackable Candidate Found & APPROVED: Slot ${chosenSlotId} (End: ${stackable[0].endTime})`);
      } else {
        console.log(`⚠️ [DEBUG] No stackable slots available. Looking for a Truly Free slot...`);


      const trulyFreeSlot: any[] = await tx.$queryRaw`
  SELECT id
  FROM \`ParkingSlot\`
  WHERE id NOT IN (${Prisma.join(safeBusyIds)})
  AND type != 'EMERGENCY' 
  LIMIT 1
  FOR UPDATE
  SKIP LOCKED
`;

if (trulyFreeSlot.length > 0) {
          chosenSlotId = trulyFreeSlot[0].id;
          isStacked = false; // ده حجز عادي مش فوق حد
          console.log(`✅ [DEBUG] Truly Free Slot Found: ${chosenSlotId}`);
        }
      }


    console.log(`🏁 [DEBUG] FINAL CHOSEN SLOT: ${chosenSlotId} | Is Stacked? ${isStacked}`);
      console.log(`====================================================================\n`);

      if (!chosenSlotId) {
        throw new Error("NO_SLOTS_AVAILABLE");
      }



      // 7. --- 💾 إنشاء الحجز في الداتابيز ---
      return await tx.reservation.create({
        data: {
          userId: userId,
          vehicleId: vehicle.id,
          slotId: chosenSlotId,
          startTime: start,
          endTime: end,
          paymentIntentId: paymentIntentId,
          paymentType: paymentTypeDecision,
          status: ReservationsStatus.CONFIRMED,
          isStacked: isStacked
        },
      });
    });



    // ... (باقي كود الدفع وإنشاء الحجز زي ما هو) ...
    // 6. --- 💳 عملية الدفع (Stripe Hold) ---
    if (paymentTypeDecision === paymentMethod.CARD && defaultPaymentMethodId) {
      if (paymentMethods.data.length === 0 || !user.paymentGatewayToken) {
        return res.status(400).json({ error: "Card details missing or user not linked to Stripe." });
      }
      try {
        const paymentIntent = await stripe.paymentIntents.create({
          amount: HOLDAMOUNT_WHILE_RESERVATIONS,
          currency: 'egp',
          customer: user.paymentGatewayToken,
          payment_method: defaultPaymentMethodId,
          capture_method: 'manual',
          confirm: true,
          off_session: true,
        });

        if (!paymentIntent) throw new Error("Stripe transaction failed.");
        paymentIntentId = paymentIntent.id;

        await prisma.reservation.update({
          where: { id: newReservation.id },
          data: { paymentIntentId: paymentIntentId }
        });

        newReservation.paymentIntentId = paymentIntentId;
      } catch (error: any) {
        await prisma.reservation.update({
          where: { id: newReservation.id },
          data: { status: "CANCELLED" }
        });
        return res.status(402).json({
          error: "Payment failed. Reservation cancelled.",
          message: error.raw?.message || error.message
        });
      }
    }




    if (isImmediate) {
      await ParkingSlot.updateOne({
        _id: newReservation.slotId
      }, {
        $set: {
          status: SlotStatus.RESERVED,
          "current_vehicle.reservation_id": newReservation.id,
          "current_vehicle.plate_number": plateNumber,
          "current_vehicle.occupied_since": new Date()
          
        }
      })
      console.log(`🗺️ Slot ${newReservation.slotId} marked as RESERVED in Mongo for immediate booking.`);
    }

    await sessionLifecycleQueue.add("check-reservation-not-moving", {
      reservationId: newReservation.id
    }, { delay: Math.max(new Date(newReservation.startTime).getTime() - Date.now() + (RESERVATION_CHECK_IF_IT_HAS_CONTINUE * 60 * 1000), 0), jobId: `no_show_check_${newReservation.id}` })

    await redis.del(globalLockKey);
    globalLockKey = null;

    return res.status(201).json(newReservation);


  } catch (error: any) {
    // 🚨 التعديل الهام: الرد بـ 409 لو الجراج ممتلئ
    if (error.message === "NO_SLOTS_AVAILABLE") {
      return res.status(409).json({ error: "No available slots for the selected time." });
    }

    console.error("Critical Error:", error);
    res.status(500).json({
      error: `Internal server error: ${error.raw?.message || error.message || "Unknown error"}`
    });
    return;
  } finally {
    if (globalLockKey) {
      await redis.del(globalLockKey);
      console.log(`🧹 [Redis Lock] Released global lock: ${globalLockKey}`);
    }
  }
});

// --- 2. Get Current User's Reservations ---
// المسار: GET /reservations/me
router.get("/", async (req: Request, res: Response) => {
  // TODO: يجب إضافة middleware للتحقق من أن المستخدم مسجل دخوله
  // const userId = req.user.id;

  try {
    const userId = req.user?.id!
    const userReservations = await prisma.reservation.findMany({
      where: {
        userId,
        status: ReservationsStatus.CONFIRMED,
        endTime: {
          gt: new Date(),
        },

      },
      include: { vehicle: true },
      orderBy: {
        startTime: "asc",
      },
    });

    res.status(200).json(userReservations);
  } catch (error) {
    console.error("Error fetching user reservations:", error);
    res.status(500).json({ error: "Internal server error" });
    return;
  }
});


router.get("/active", async (req: Request, res: Response) => {
  try {
    const userId = req.user?.id!;

    // استخدمنا findFirst بدل findMany
    const activeReservation = await prisma.reservation.findFirst({
      where: {
        userId,
        status: ReservationsStatus.CONFIRMED,
        endTime: {
          gt: new Date(), // حجز لسه مخلصش
        },
      },
      include: { vehicle: true },
      orderBy: {
        startTime: "asc", // هات أقرب حجز قادم
      },
    });

    // هيرجع Object الحجز مباشرة، أو null لو معندوش حجز حالي
    res.status(200).json(activeReservation);
  } catch (error) {
    console.error("Error fetching active reservation:", error);
    res.status(500).json({ error: "Internal server error" });
    return;
  }
});


// المسار: POST /reservations/:id/cancel
router.post("/:id/cancel", async (req: Request, res: Response) => {
  if (!req.params.id) {
    return res.status(400).json({ message: "reservation Id is not provided" });
  }

  const userId = req.user?.id!;
  const reservationId = parseInt(req.params.id);

  const { forceCancel } = req.body;

  try {
    // 1. --- 🛡️ التأكد من وجود الحجز وصلاحياته ---
    const reservation = await prisma.reservation.findUnique({
      where: { id: reservationId, userId },
    });

    if (!reservation) {
      return res.status(404).json({ error: "Reservation not found." });
    }
    if (reservation.status !== "CONFIRMED") {
      return res.status(400).json({ error: "Only CONFIRMED reservations can be cancelled." });
    }

    const now = new Date();
    const cancellableDeadLine = new Date(reservation.startTime.getTime() - CANCELLABLE_PERIOD_MINUTES * 60000);
    const isPastDeadline = now > cancellableDeadLine;

    if (isPastDeadline && !forceCancel) {
      return res.status(400).json({
        error: `Reservations can only be cancelled for free up to ${CANCELLABLE_PERIOD_MINUTES} minutes before the start time.`,
        requiresForceCancel: true
      });
    }

    if (reservation.paymentType === paymentMethod.CARD && reservation.paymentIntentId) {
      try {
        if (isPastDeadline && forceCancel) {
          // الحالة الأولى: إلغاء إجباري (Force Cancel) -> سحب الغرامة
          await stripe.paymentIntents.capture(reservation.paymentIntentId, {
            amount_to_capture: NO_SHOW_PENALTY_AMOUNT * 100,
          });
          console.log(`Penalty captured for forced cancellation of reservation: ${reservation.id}`);

          // تسجيل العملية المادية
          await prisma.paymentTransaction.create({
            data: {
              userId: reservation.userId,
              reservationId: reservation.id,
              amount: NO_SHOW_PENALTY_AMOUNT,
              transactionStatus: TransactionStatus.UNPAID_EXIT,
              paymentMethod: reservation.paymentType,
              stripeTransactionId: reservation.paymentIntentId,
            }
          });
        } else {
          await stripe.paymentIntents.cancel(reservation.paymentIntentId);
          console.log(`Successfully cancelled payment intent: ${reservation.paymentIntentId}`);
        }
      } catch (stripeError: any) {
        console.error("Stripe error during cancellation:", stripeError.message);
        return res.status(500).json({ error: "Failed to process payment cancellation." });
      }
    }

    // 4. --- 💾 تحديث حالة الحجز في الداتابيز ---
    const cancelledReservation = await prisma.reservation.update({
      where: { id: reservationId },
      data: { status: ReservationsStatus.CANCELLED },
    });

    await ParkingSlot.updateOne(
      { _id: reservation.slotId },
      {
        $set: {
          status: SlotStatus.AVAILABLE,
          "current_vehicle.plate_number": null,
          "current_vehicle.reservation_id": null,
          "current_vehicle.occupied_since": null
        }
      }
    );

    console.log(`♻️ Slot ${reservation.slotId} is now AVAILABLE after cancellation.`);

    // 5. --- 🧹 مسح الجوب بتاعت الـ No-Show من الـ Queue ---
    try {
      const jobId = `no_show_check_${reservation.id}`;
      const noShowJob = await sessionLifecycleQueue.getJob(jobId);
      if (noShowJob) {
        await noShowJob.remove();
        console.log(`Successfully removed No-Show job: ${jobId}`);
      }
    } catch (queueError) {
      console.error(`Error removing No-Show job for reservation ${reservation.id}:`, queueError);
    }

    res.status(200).json({
      message: isPastDeadline ? "Reservation cancelled with penalty." : "Reservation cancelled successfully.",
      reservation: cancelledReservation
    });

  } catch (error) {
    console.error("Error cancelling reservation:", error);
    res.status(500).json({ error: "Internal server error" });
    return;
  }
});


export default router;