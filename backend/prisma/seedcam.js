const { PrismaClient } = require('@prisma/client');
import { prisma } from '../dist/src/routes/prsimaForRouters';
// تأكد من أن المسميات هنا تطابق الـ Enums المعرفة عندك في schema.prisma تماماً
const GateType = {
    ENTRY: 'ENTRY', // أو المسمى الخاص ببوابة الدخول لديك
    EXIT: 'EXIT'    // أو المسمى الخاص ببوابة الخروج لديك
};

const GateStatus = {
    OPEN: 'OPEN',
    CLOSED: 'CLOSED'
};

async function seedGates() {
    try {
        console.log('🧹 Clearing old gates data (Optional)...');
        // يمكنك تفعيل السطر التالي إذا كنت تريد تنظيف الجدول قبل الإدخال
        // await prisma.gate.deleteMany({});

        console.log('🌱 Seeding Gates...');

        // إنشاء البوابة الأولى (بوابة الدخول)
        const entryGate = await prisma.gate.create({
            data: {
                name: 'Main Entry Gate',
                type: GateType.ENTRY,
                status: GateStatus.CLOSED // القيمة الافتراضية CLOSED ولكن يمكنك تحديدها صراحة
            }
        });
        console.log(`✅ Created Entry Gate with ID: ${entryGate.id}`);

        // إنشاء البوابة الثانية (بوابة الخروج)
        const exitGate = await prisma.gate.create({
            data: {
                name: 'Main Exit Gate',
                type: GateType.EXIT,
                status: GateStatus.CLOSED
            }
        });
        console.log(`✅ Created Exit Gate with ID: ${exitGate.id}`);

        console.log('🎉 Gates seeding finished successfully!');
    } catch (error) {
        console.error('❌ Error seeding gates:', error);
    } finally {
        await prisma.$disconnect();
        console.log('Disconnected from Prisma.');
    }
}

seedGates();