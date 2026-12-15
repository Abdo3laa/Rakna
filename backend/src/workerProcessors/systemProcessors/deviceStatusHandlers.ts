import type { Job } from "bullmq";
import deviceStatus from "../../mongo_Models/deviceStatus.js";
import { getEmitter } from "../../db&init/redisWorkerEmitterWithClient.js";
import { PI_STATUS_UPDATED } from "../../constants/constants.js";

export const handleDeviceStatus = async (job: Job) => {
  try {
    if (!job || !job.data) {
      console.error(`[❌ Worker] Job data is completely empty for job ${job?.id}`);
      return { success: false, reason: "Empty job data" };
    }

    const Emitter = getEmitter();
    const {
      type = "pi_status",
      cpu_temp = null,
      cpu_usage = 0,
      ram_used = 0,
      disk_used = 0,
      deviceId
    } = job.data;

    const finalDeviceId = deviceId || "raspberry_pi_main";

    console.log(`[📦 Worker] Processing Pi status inside system-queue for job ${job.id}`);

    // 1. بث البيانات فوراً عبر الـ Socket
    if (Emitter) {
  Emitter.emit(PI_STATUS_UPDATED, {
    type,
    deviceId: finalDeviceId, // ✅ ضروري جداً لتحديد أي جهاز يتم تحديثه في الموبايل
    cpuTemp: cpu_temp,       // تحويل إلى camelCase ليطابق الواجهة
    cpuUsage: cpu_usage,     // تحويل إلى camelCase
    ramUsed: ram_used,       // تحويل إلى camelCase
    diskUsed: disk_used      // تحويل إلى camelCase
  });
  console.log("[📡 Socket] Pi status broadcasted to all connected clients.");
}

    // 2. 🛡️ الحل السحري: التحديث عبر الـ Native MongoDB Collection لتفادي الـ Hooks والـ 'this'
    // باستخدام deviceStatus.collection بنخترق المونجوس وبنكلم الداتابيز مباشرة
    await deviceStatus.collection.updateOne(
      { deviceId: finalDeviceId },
      {
        $set: {
          status: "online",
          lastSeen: new Date(),
          cpuTemp: cpu_temp,
          cpuUsage: cpu_usage,
          ramUsed: ram_used,
          diskUsed: disk_used
        }
      },
      { upsert: true }
    );

    console.log(`✅ Status for device ${finalDeviceId} has been updated directly via Native Mongo.`);
    return { success: true, deviceId: finalDeviceId };

  } catch (error: any) {
    console.error(`Error processing 'raspberry-status': ${error.message}`);
    throw error;
  }
};