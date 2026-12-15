import { describe, it, expect, vi, beforeEach } from "vitest";
import { handleSessionExpiry } from "../src/workerProcessors/sessionProcessors/handleSessionExpiry";
import { handleGracePeriodExpiry } from "../src/workerProcessors/sessionProcessors/handleGracePeriodExpiry";
import { prisma } from '../src/routes/prsimaForRouters';
import { ParkingSlot } from "../src/mongo_Models/parkingSlot";
import { sessionLifecycleQueue } from "../src/queues/queues";
import { ParkingSessionStatus } from "../src/generated/prisma/client";
import { SlotStatus, AlertType } from "../src/types/parkingEventTypes";
import { Alert } from "../src/mongo_Models/alert";
import { sendFCMNotification } from "../src/services/notifications";
import { getEmitter } from "../src/db&init/redisWorkerEmitterWithClient";

// 1. تعريف الـ Mocks الموحدة
vi.mock("../src/routes/prsimaForRouters", () => ({
    prisma: {
        parkingSession: {
            findFirst: vi.fn(),
            findUnique: vi.fn(),
            update: vi.fn(),
        },
    },
}));

vi.mock("../src/mongo_Models/parkingSlot", () => ({
    ParkingSlot: {
        findById: vi.fn(),
    },
}));

vi.mock("../src/mongo_Models/alert", () => ({
    Alert: {
        create: vi.fn().mockResolvedValue(true),
    },
}));

vi.mock("../src/queues/queues", () => ({
    sessionLifecycleQueue: {
        add: vi.fn(),
    },
}));

vi.mock("../src/services/notifications", () => ({
    sendFCMNotification: vi.fn().mockResolvedValue(true),
}));

vi.mock("../src/db&init/redisWorkerEmitterWithClient", () => ({
    getEmitter: vi.fn().mockReturnValue({
        to: vi.fn().mockReturnThis(),
        emit: vi.fn().mockReturnValue(true),
    }),
}));

describe("Session & Grace Period Expiry Flow", () => {
    beforeEach(() => {
        vi.clearAllMocks();
    });

    it("1️⃣ Should start grace period when session expires and slot is occupied", async () => {
        const mockSessionId = "sess_49";
        
        (prisma.parkingSession.findFirst as any).mockResolvedValue({
            id: mockSessionId,
            slotId: "A-01",
            status: ParkingSessionStatus.ACTIVE,
            user: { notificationToken: "tok_123" }
        });

        (ParkingSlot.findById as any).mockReturnValue({
            select: () => ({ lean: () => Promise.resolve({ status: SlotStatus.OCCUPIED }) })
        });

        await handleSessionExpiry({ data: { parkingSessionId: mockSessionId } });

        expect(sessionLifecycleQueue.add).toHaveBeenCalledWith(
            'check-grace-period-expiry',
            { parkingSessionId: mockSessionId },
            expect.any(Object)
        );
    });

    it("2️⃣ Should start penalty time when grace period expires", async () => {
        const mockSessionId = "sess_49";

        (prisma.parkingSession.findUnique as any).mockResolvedValue({
            id: mockSessionId,
            slotId: "A-01",
            userId: "u_1",
            status: ParkingSessionStatus.ACTIVE,
            overtimeStartTime: null,
            user: { notificationToken: "tok_123" }
        });

        (ParkingSlot.findById as any).mockReturnValue({
            select: () => ({ lean: () => Promise.resolve({ status: SlotStatus.OCCUPIED }) })
        });

        await handleGracePeriodExpiry({ data: { parkingSessionId: mockSessionId }, id: "job_442" } as any);

        expect(prisma.parkingSession.update).toHaveBeenCalledWith(
            expect.objectContaining({
                where: { id: mockSessionId },
                data: expect.objectContaining({ overtimeStartTime: expect.any(Date) })
            })
        );
        
        expect(Alert.create).toHaveBeenCalled();
    }, 10000); // زيادة الـ Timeout لهذا التيست تحديداً
});