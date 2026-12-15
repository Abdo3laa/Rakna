import request from "supertest";
import { app } from "../src/server";
import { prisma } from '../src/routes/prsimaForRouters';
import { describe, expect, it, vi, beforeAll, afterAll } from "vitest";

const MOCK_USER_ID = 56;
const TARGET_RESERVATION_ID = 879; // الـ ID اللي إنت حددته

// 🛑 1. الـ Mock للميدلوير بناءً على المسار الفعلي اللي قفشناه
vi.mock("../src/middleware/AuthenticateUser", () => ({
    authenticateUser: (req: any, res: any, next: any) => {
        req.user = { id: MOCK_USER_ID, role: "CLIENT" };
        next();
    },
}));

// 🛑 2. الـ Mock الجذري لـ Stripe لمنع أي كاش حقيقي أو مشاكل شبكة
vi.mock("stripe", () => {
    return {
        default: vi.fn().mockImplementation(() => ({
            paymentIntents: {
                cancel: vi.fn().mockResolvedValue({ status: "canceled" }),
                capture: vi.fn().mockResolvedValue({ status: "succeeded" }),
            },
        })),
    };
});

// تأمين إضافي لملف الـ wrapper الداخلي لـ Stripe
vi.mock("../src/services/stripe", () => ({
    stripe: {
        paymentIntents: {
            cancel: vi.fn().mockResolvedValue({ status: "canceled" }),
            capture: vi.fn().mockResolvedValue({ status: "succeeded" }),
        },
    },
}));

// 🛑 3. الـ Mock للـ Queue عشان لما ييجي يمسح جوب الـ No-Show
vi.mock("../../queues/queues", () => ({
    sessionLifecycleQueue: {
        getJob: vi.fn().mockResolvedValue({
            remove: vi.fn().mockResolvedValue(true),
        }),
    },
}));

describe("Cancel Reservation Integration Test (RES-04)", () => {

    beforeAll(async () => {

    });

    afterAll(async () => {
        // 🧹 تنظيف بعد ما التيست يخلص
        vi.restoreAllMocks();
    });

    it("✅ Should successfully cancel the reservation for free before the deadline", async () => {

        // إرسال طلب الإلغاء للراوت الفعلي بتاعك
        const response = await request(app)
            .post(`/api/client/reservations/${TARGET_RESERVATION_ID}/cancel`)
            .send({ forceCancel: false });

        console.log("📊 Cancel Response Status:", response.status);
        console.log("📝 Cancel Response Body:", response.body);

        // ==========================================
        // 🎯 الـ Assertions المطلوبة
        // ==========================================

        // 1️⃣ السيرفر يرجع 200 نجاح
        expect(response.status).toBe(200);
        expect(response.body.message).toBe("Reservation cancelled successfully.");

        // 2️⃣ نأكد من الداتابيز الحقيقية إن الحالة بقت CANCELLED فعلاً
        const updatedReservation = await prisma.reservation.findUnique({
            where: { id: TARGET_RESERVATION_ID }
        });
        expect(updatedReservation?.status).toBe("CANCELLED");
    });
});