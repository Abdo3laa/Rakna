import { Router } from "express";
import type { Request, Response } from 'express'
import { ParkingSlot } from "../../mongo_Models/parkingSlot.js";
import { prisma } from "../prsimaForRouters.js";
import { Alert } from "../../mongo_Models/alert.js";
import { AlertSeverity, AlertStatus, AlertType } from "../../types/parkingEventTypes.js";
import { getEmitter } from "../../db&init/redisWorkerEmitterWithClient.js";
import { NEW_MANUAL_ENTRY_REQUEST } from "../../constants/constants.js";

const router = Router();


router.get("/", async (req: Request, res: Response): Promise<void> => {
  try {
    const slots = await ParkingSlot.find({})
      .sort({ _id: 1 });

    res.status(200).json({ success: true, data: slots });
  } catch (error: any) {
    res.status(500).json({
      code: error.code || null,
      message: `Error while fetching the Slots: ${error.message || "Unknown error"}`,
    });
  }
});




// POST /api/gate/request-manual-entry
router.post("/request-manual-entry", async (req, res) => {
    const userId = req.user?.id;
    const { vehicleId, gate = "gate1" } = req.body;
if (!userId) {
    throw new Error("User ID is required"); 
}
    try {

        // 1. التأكد إن العربية ملك اليوزر
        const vehicle = await prisma.vehicle.findFirst({ where: { id: vehicleId, userId:userId } });
        if (!vehicle) return res.status(403).json({ error: "Unauthorized vehicle." });

        // 2. إنشاء Alert في شاشة الأدمن (SOC)
        const newAlert = await Alert.create({
            alert_type: AlertType.CAMERA_OFFLINE, // أو ممكن تعمل Type جديد زي MANUAL_ENTRY_REQUEST
            severity: AlertSeverity.CRITICAL,
            plate_number: vehicle.plate,
            description: `طلب فتح بوابة يدوي: العميل صاحب السيارة ${vehicle.plate} يطلب الدخول من البوابة ${gate}.`,
            status: AlertStatus.PENDING,
            details: { gate, vehicleId: vehicle.id, userId, requestType: "MANUAL_ENTRY" },
            timestamp: new Date()
        });

        // 3. إرسال إنذار لحظي للأدمن عبر Socket.io
        getEmitter().to('admin_dashboard_room').emit(NEW_MANUAL_ENTRY_REQUEST, {
            alertId: newAlert._id,
            plate: vehicle.plate,
            gate: gate,
            message: "SOC entry request needs urgent attention.",
            timestamp: newAlert.timestamp
        });

        return res.status(200).json({ message: "تم إرسال الطلب للأمن، برجاء الانتظار..." });
    } catch (error) {
        return res.status(500).json({ error: "Internal server error" });
    }
});


export default router;