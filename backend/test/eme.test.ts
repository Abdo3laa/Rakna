import { describe, it, expect, vi, beforeEach } from "vitest";
import { handleSlotEnter } from "../src/workerProcessors/slotProcessors/handleSlotEnter"; // المسار الخاص بـ handleSlotEnter
import { ParkingSlot } from "../src/mongo_Models/parkingSlot";
import { prisma } from '../src/routes/prsimaForRouters';
// ... imports السابقة
import { findSafeAlternativeSlot } from "../src/workerProcessors/Helpers/helpers"; // تأكد من المسار الصحيح
import { getAvailableEmergencySlotId } from "../src/workerProcessors/slotProcessors/getEmergencySlots";
import { SlotStatus } from "../src/types/parkingEventTypes";

// ... باقي
//  الكود
// 🛑 Mocks
// أضف هذا في قسم الـ Mocks في ملف test/eme.test.ts
vi.mock("../src/db&init/redisWorkerEmitterWithClient", () => ({
    getEmitter: vi.fn().mockReturnValue({
        to: vi.fn().mockReturnThis(),
        emit: vi.fn(),
    }),
}));
vi.mock("../src/mongo_Models/alert", () => ({
    Alert: {
        create: vi.fn().mockResolvedValue({}),
    },
}));
vi.mock("../src/services/notifications", () => ({
    sendFCMNotification: vi.fn().mockResolvedValue({}),
}));
vi.mock("../src/mongo_Models/parkingSlot");
vi.mock("../src/routes/prsimaForRouters", () => ({
    prisma: {
        vehicle: { findUnique: vi.fn() },
        parkingSession: { 
            findFirst: vi.fn(),
            update: vi.fn()
        }
    }
}));
vi.mock("../src/handlers/getEmergencySlots");
vi.mock("../src/Helpers/helpers");
vi.mock("../src/queues/queues");
vi.mock("../src/workerProcessors/Helpers/helpers", () => ({
    findSafeAlternativeSlot: vi.fn(),
}));

vi.mock("../src/workerProcessors/slotProcessors/getEmergencySlots", () => ({    
    getAvailableEmergencySlotId: vi.fn(),
}));

describe("Emergency Slot Logic Integration", () => {
    
    beforeEach(() => {
        vi.clearAllMocks();
    });

    it("🚨 Should assign Emergency Slot when Alternative is unavailable", async () => {
        // 1. إعداد البيانات (Mock Data)
        const mockSlotId = "slot_123";
        const violatorPlate = "XYZ-789";
        const emergencySlotId = "emergency_001";

        // الـ Slot الأساسي مشغول بمخالف
        (ParkingSlot.findById as any).mockReturnValue({
    lean: vi.fn().mockResolvedValue({ 
        _id: mockSlotId, 
        status: SlotStatus.ASSIGNED, // تأكد أنها نفس القيمة التي يستخدمها الكود
        current_vehicle: { plate_number: "ORIGINAL-123" } 
    })
});

        // لا يوجد بديل آمن
        (findSafeAlternativeSlot as any).mockResolvedValue(null);
        
        // يوجد Emergency Slot
        (getAvailableEmergencySlotId as any).mockResolvedValue(emergencySlotId);

        // محاكاة وجود جلسة للمتضرر
        (prisma.parkingSession.findFirst as any).mockResolvedValue({
            id: "sess_1",
            userId: "user_1",
            vehicle: { plate: "ORIGINAL-123" },
            user: { notificationToken: "token" }
        });

        // 2. التنفيذ
        await handleSlotEnter({ 
            slot_id: mockSlotId, 
            plate_number: violatorPlate, 
            timestamp: new Date() 
        });

        // 3. التحقق (Assertions)
        // التأكد من استدعاء البحث عن طوارئ
        expect(getAvailableEmergencySlotId).toHaveBeenCalled();

        // التأكد من تحديث الـ MongoDB بتخصيص الـ Emergency Slot
        expect(ParkingSlot.updateOne).toHaveBeenNthCalledWith(
    2, // الاستدعاء الثاني
    { _id: emergencySlotId },
    expect.objectContaining({
        $set: expect.objectContaining({ status: "assigned" }) // تأكد من مطابقة الـ Case (assigned vs ASSIGNED)
    })
        );
        
        console.log("✅ Emergency Slot successfully assigned and verified.");
    });
});