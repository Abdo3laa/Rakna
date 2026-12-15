import { Router, type Request, type Response } from "express";
import { CANCELED_RESERVATION_EMITTER_MESSAGE } from "../../constants/constants.js";
import { getSocketServer } from "../../db&init/socket.js";
import { ReservationsStatus } from "../../generated/prisma/client.js";
import { ParkingSlot } from "../../mongo_Models/parkingSlot.js";
import { stripe } from "../../services/stripe.js";
import { SlotStatus } from "../../types/parkingEventTypes.js";
import { findSafeAlternativeSlot } from "../../workerProcessors/Helpers/helpers.js";
import { prisma } from "../prsimaForRouters.js";

const router = Router();

/* ---------------- GET ALL RESERVATIONS ---------------- */
// Admin Only — returns upcoming CONFIRMED reservations
router.get("/", async (req, res) => {
  const reservations = await prisma.reservation.findMany({
    orderBy: { startTime: "desc" },
    include: {
      user: { select: { name: true, email: true } },
      vehicle: { select: { plate: true } },
    },
  });
  res.status(200).json({ success: true, data: reservations });
});

/* ---------------- UPDATE RESERVATION ---------------- */
// PUT /api/admin/reservations/:id
router.put("/:id", async (req: Request, res: Response): Promise<void> => {


  let notificationTitle = "Reservation Updated";
  let notificationMessage = "Your reservation has been updated by the admin.";

  if (!req.params.id) {
    res.status(400).json({ error: "No reservation id provided." });
    return;
  }

  const reservationId = parseInt(req.params.id, 10);
  if (isNaN(reservationId)) {
    res.status(400).json({ error: "Invalid reservation ID." });
    return;
  }

  const reservation = await prisma.reservation.findFirst({ where: { id: reservationId } })

  if (reservation?.status !== 'CONFIRMED') {
    res.status(400).json({
      error: "Can only change CONFIRMED reservations",
    });
    return;
  }
  // Whitelist only fields admin is allowed to change
  const { status, slotId, startTime, endTime, paymentType, isStacked } = req.body;

  const updateData: Record<string, any> = {};
  if (status !== undefined) updateData.status = status;
  if (slotId !== undefined) {
    const safeSlot = await findSafeAlternativeSlot();
    console.log(`Admin requested slot change to ${slotId} for reservation ${reservationId}. Suggested safe slot is ${safeSlot?.id}`);

    if (!safeSlot) {
      res.status(400).json({ error: "No safe alternative slots available." });
      return;
    }

    if (safeSlot.id !== slotId) {
      res.status(400).json({
        error: `Slot ${slotId} is not available. Suggested safe slot: ${safeSlot.id}`
      });
      return;
    }

    updateData.slotId = slotId;
  }

  if (startTime !== undefined) updateData.startTime = new Date(startTime);
  if (endTime !== undefined) updateData.endTime = new Date(endTime);
  if (paymentType !== undefined) updateData.paymentType = paymentType;
  if (isStacked !== undefined) updateData.isStacked = isStacked;

  if (Object.keys(updateData).length === 0) {
    res.status(400).json({
      error: "No valid fields provided. Admins can update: status, slotId, startTime, endTime, paymentType, isStacked.",
    });
    return;
  }

  try {
    const reservation = await prisma.reservation.findUnique({
      where: { id: reservationId },
    });

    if (!reservation) {
      res.status(404).json({ error: "Reservation not found." });
      return;
    }

    // If admin is cancelling — also cancel Stripe PaymentIntent if exists
    if (
      updateData.status === ReservationsStatus.CANCELLED &&
      reservation.status !== ReservationsStatus.CANCELLED
    ) {
      notificationTitle = "Reservation Cancelled";
      notificationMessage =
        "Your reservation has been cancelled by the admin.";

      if (reservation.paymentIntentId) {
        try {
          await stripe.paymentIntents.cancel(reservation.paymentIntentId);
          console.log(
            `Admin cancelled reservation ${reservationId}, PaymentIntent ${reservation.paymentIntentId} cancelled.`
          );
        } catch (stripeError: any) {
          console.error("Error cancelling Stripe intent:", stripeError.message);
        }
      }
    }

    const updatedReservation = await prisma.$transaction(async (tx) => {

      // 1. هات الحجز القديم عشان نعرف الـ old slot
      const oldReservation = await tx.reservation.findUnique({
        where: { id: reservationId }
      });

      const oldSlotId = oldReservation?.slotId;

      // 2. فضّي الـ old slot
      if (oldSlotId) {
        await ParkingSlot.updateOne({
          _id: oldSlotId,
        },
          { $set: { status: SlotStatus.AVAILABLE } })
      }

      // 3. احجز الـ new slot
      if (slotId) {
        await ParkingSlot.updateOne({
          _id: slotId,
        },
          { $set: { status: SlotStatus.RESERVED } })
      }

      // 4. حدّث reservation
      const newRes = await tx.reservation.update({
        where: { id: reservationId },
        data: {
          ...updateData,
          slotId: slotId ?? oldSlotId
        }
      });

      return newRes;
    });

    // --- Notify user if reservation was cancelled ---
    try {
      const io = getSocketServer();

      io.to(`user_${reservation.userId}`).emit(
        CANCELED_RESERVATION_EMITTER_MESSAGE,
        {
          title: notificationTitle,
          message: notificationMessage,
          reservationId: reservation.id,
          updatedFields: Object.keys(updateData),
        }
      );
    } catch (socketError: any) {
      console.error(
        "Socket emit failed (reservation-update):",
        socketError.message
      );
    }

    res.status(200).json({ success: true, data: updatedReservation });
  } catch (error: any) {
    console.error("Error updating reservation:", error);
    res.status(500).json({ error: "Internal server error" });
  }
});

export default router;