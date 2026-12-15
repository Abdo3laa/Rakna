import { describe, it, expect, beforeAll, afterAll } from "vitest";
import mongoose from "mongoose";
import { prisma } from "../src/routes/prsimaForRouters";
import { ParkingSlot } from "../src/mongo_Models/parkingSlot"; // مسار مونجو
import { SlotStatus } from "../src/types/parkingEventTypes";
import dotenv from "dotenv";

dotenv.config();

describe("Seed 4 Real Reservations for Testing", () => {
  beforeAll(async () => {
    const mongoUri = process.env.MONGO_URI || "mongodb://127.0.0.1:27017/smart_garage";
    await mongoose.connect(mongoUri);
    console.log("✅ Connected to MongoDB.");
  });

  afterAll(async () => {
    await mongoose.disconnect();
    await prisma.$disconnect();
    console.log("🔌 Disconnected from DBs.");
  });

  it("🔥 Should forcefully inject 4 REAL reservations into MySQL and MongoDB", async () => {
    // ==========================================
    // ⚙️ إعدادات الحجز الأساسية (عدلها ببيانات حقيقية من الداتابيز عندك)
    // ==========================================
    const TARGET_USER_ID = 1; // 👈 حط ID يوزر موجود
    const TARGET_VEHICLE_ID = 1;           // 👈 حط ID عربية موجودة
    const TARGET_PLATE = "A B C 111";        // 👈 حط نمرة العربية

    // قائمة الأماكن اللي عايزين نحجزها
    const targetSlots = ["A-01", "A-02", "B-01", "B-02"];
    
    // وقت الحجز (من دلوقتي لمدة ساعتين)
    const startTime = new Date();
    const endTime = new Date(Date.now() + 1* 60 * 60 * 1000);

    console.log(`⏳ Seeding reservations for ${targetSlots.length} slots...`);

    let createdCount = 0;

    for (const slotId of targetSlots) {
      // 1. زرع الحجز في MySQL
      const realReservation = await prisma.reservation.create({
        data: {
          userId: TARGET_USER_ID,
          vehicleId: TARGET_VEHICLE_ID,
          slotId: slotId,
          startTime: startTime,
          endTime: endTime,
          paymentType: "CASH",
          status: "CONFIRMED", 
          isStacked: false,
          paymentIntentId: `test_pi_${slotId}`, // عشان يكون Unqiue لو عامل عليه قيد
        },
      });

      // 2. تحديث المكان في MongoDB
      await ParkingSlot.findOneAndUpdate(
        { _id: slotId },
        {
          $set: {
            status: SlotStatus.RESERVED,
            current_vehicle: {
              plate_number: TARGET_PLATE,
              reservation_id: realReservation.id.toString(),
              occupied_since: null, 
            },
          },
        },
        { upsert: true, new: true }
      );

      console.log(`✅ Reserved ${slotId} -> Reservation ID: ${realReservation.id}`);
      createdCount++;
    }

    // 3. التحقق إن الـ 4 اتعملوا بنجاح
    expect(createdCount).toBe(4);

    console.log("🎉 All 4 reservations are LIVE in both databases! Ready for the next test.");
  });
});