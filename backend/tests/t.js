import { systemQueue } from "../src/queues/queues";

// دالة لمحاكاة وصول البيانات من الـ Pi وضخها في الكيو
async function simulatePiStatusEvent() {
    const mockPiData = {
        type: "pi_status",
        cpu_temp: 48.5,
        cpu_usage: 23.4,
        ram_used: 61.2,
        disk_used: 42.1,
    };

    // إضافة الـ Job للكيو باسم 'pi-status-update'
    const job = await systemQueue.add("pi-status-update", mockPiData);
    console.log(`[🚀 Queue] Job added to systemQueue. ID: ${job.id}`);
}

// لعمل سيميوليشن فوري عند تشغيل السيرفر (تقدر تناديها جوه تيمر أو endpoint)
simulatePiStatusEvent();