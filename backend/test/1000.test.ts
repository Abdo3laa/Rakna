import request from "supertest";
import { app } from "../src/server";
import { prisma } from '../src/routes/prsimaForRouters';
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

const MOCK_USER_ID = 56;
const TARGET_RESERVATION_ID = 879; // الـ ID اللي إنت حددته

// 🛑 1. الميدلوير المزور لمنع الـ 401
vi.mock("../src/middleware/AuthenticateUser", () => ({
  authenticateUser: (req: any, res: any, next: any) => {
    req.user = { id: MOCK_USER_ID, role: "CLIENT" };
    next();
  },
}));
// 🛑 2. عمل Mock لـ Stripe
vi.mock("../src/services/stripe", () => ({
  stripe: {
    paymentMethods: {
      list: vi.fn().mockResolvedValue({ data: [{ id: "pm_mock_123" }] }),
    },
    paymentIntents: {
      create: vi.fn().mockResolvedValue({ id: "pi_mock_123" }),
    },
  },
}));

// 🛑 3. عمل Mock للـ Queue
vi.mock("../../queues/queues", () => ({
  sessionLifecycleQueue: {
    add: vi.fn().mockResolvedValue(true),
  },
}));

// 🛑 4. تعطيل الـ Rate Limiter
vi.mock("express-rate-limit", () => ({
  default: () => (req: any, res: any, next: any) => next(),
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