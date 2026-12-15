import { Router, type Request, type Response } from "express";
import { Alert } from "../../mongo_Models/alert.js";
import { AlertStatus } from "../../types/parkingEventTypes.js";
import { gateQueue, sessionLifecycleQueue } from "../../queues/queues.js";
import { getEmitter } from "../../db&init/redisWorkerEmitterWithClient.js";
import { DECISION_GATE_ENTRY_EMIT } from "../../constants/constants.js";

const router = Router();

/* ---------------- GET ALL ALERTS ---------------- */
// Admin Only
router.get("/", async (req: Request, res: Response): Promise<void> => {
  try {
    const alerts = await Alert.find({})
      .sort({ timestamp: -1 }) // newest first
      .limit(100);

    res.status(200).json({ success: true, data: alerts });
  } catch (error: any) {
    res.status(500).json({
      code: error.code || null,
      message: `Error while fetching the Alerts: ${error.message || "Unknown error"}`,
    });
  }
});


// POST /api/admin/alerts/:alertId/reject-entry
router.post("/:alertId/reject-entry", async (req, res) => {
    const { alertId } = req.params;

    try {
        const alert = await Alert.findById(alertId);
        if (!alert || alert.status !== AlertStatus.PENDING) {
            return res.status(400).json({ error: "Alert not found or already processed." });
        }

        // تحديث حالة الـ Alert بالرفض
        alert.status = AlertStatus.RESOLVED; // أو ممكن تعمل حالة جديدة REJECTED
        await alert.save();

        // إرسال إشعار لليوزر إن طلبه اترفض
        getEmitter().to(`user_${alert.plate_number}`).emit(DECISION_GATE_ENTRY_EMIT, {
            status: "DECISION_MADE",
            decision: "DENY_ENTRY",
            message: "تم رفض طلب الدخول من قبل الأمن لعدم تطابق البيانات أو عدم التواجد.",
            slotName: null
        });

        return res.status(200).json({ message: "تم رفض الطلب وإغلاق التنبيه." });
    } catch (error) {
        return res.status(500).json({ error: "Internal server error" });
    }
});

// POST /api/admin/alerts/:alertId/approve-entry
router.post("/:alertId/approve-entry", async (req, res) => {
    const { alertId } = req.params;

    try {
        const alert = await Alert.findById(alertId);
        if (!alert || alert.status !== AlertStatus.PENDING) {
            return res.status(400).json({ error: "Alert not found or already processed." });
        }

        // 1. تحديث حالة الـ Alert إنه تم التعامل معاه
        alert.status = AlertStatus.RESOLVED;
        await alert.save();

        const plateNumber = alert.plate_number;
        const gate = alert.details.gate;


        await gateQueue.add('gate-event-entry-request', {
            requestId: `manual_approved_${Date.now()}`,
            gate: gate,
            plateNumber: plateNumber,
            reason: 'ADMIN_VERIFIED_MANUAL_ENTRY', // ده السبب اللي هيخليه يكمل
            command: 'OPEN'
        });

        return res.status(200).json({ message: "تمت الموافقة وتم توجيه أمر فتح البوابة." });
    } catch (error) {
        return res.status(500).json({ error: "Internal server error" });
    }
});

 
router.patch("/:id/resolve", async (req: Request, res: Response): Promise<void> => {
  try {
    const id = req.params.id;

    const alert = await Alert.findOneAndUpdate(
      { _id: id },
      {
        $set: { status: AlertStatus.RESOLVED },
      },
      {
        new: true,
      }
    );

    if (!alert) {
      res.status(404).json({
        success: false,
        message: "Alert not found",
      });
      return;
    }

    res.status(200).json({
      success: true,
      data: alert,
    });
  } catch (error: any) {
    res.status(500).json({
      code: error.code || null,
      message: `Error while resolving the Alert: ${error.message || "Unknown error"}`,
    });
  }
});


export default router;