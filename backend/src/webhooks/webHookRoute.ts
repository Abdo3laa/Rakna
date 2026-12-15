// routes/webhookRoutes.ts
import type { Request, Response } from 'express';
import express, { Router } from 'express';
import { TransactionStatus } from '../../src/generated/prisma/index.js';
import { DEBT_CLEARED } from '../constants/constants.js';
import { getEmitter } from '../db&init/redisWorkerEmitterWithClient.js';
import { prisma } from '../routes/prsimaForRouters.js';
import { stripe } from '../services/stripe.js';
const router = Router();

router.post('/stripe', express.raw({ type: 'application/json' }), async (req: Request, res: Response) => {
    const sig = req.headers['stripe-signature'] as string;
    const Emitter = getEmitter();
    const endpointSecret = process.env.STRIPE_WEBHOOK_SECRET!;

    let event;

    try {
        event = await stripe.webhooks.constructEventAsync(req.body, sig, endpointSecret);
    } catch (err: any) {
        console.error(`❌ Webhook Error: ${err.message}`);
        return res.status(400).send(`Webhook Error: ${err.message}`);
    }

    if (event.type === 'payment_intent.succeeded') {
        const paymentIntent = event.data.object as any;

        const { transactionId, userId } = paymentIntent.metadata;
        const Int_transactionId = parseInt(transactionId);
        const Int_userId = parseInt(userId);

        if (transactionId && userId) {
            console.log(`✅ Webhook: Payment successful for Transaction: ${Int_transactionId}`);

            try {
                // 1. تحديث حالة المعاملة الحالية لـ COMPLETED أولاً
                const updatedTx = await prisma.paymentTransaction.update({
                    where: { id: Int_transactionId },
                    data: {
                        transactionStatus: TransactionStatus.COMPLETED,
                        paidAt: new Date()
                    },
                    include: { parkingSession: true }
                });

                // 2. 🔍 التشيك الذكي: هل لسه عليه ديون تانية؟
                // بنعد المعاملات المعلقة أو الفاشلة لليوزر ده "ما عدا" المعاملة اللي لسه مدفوعة حالاً
                const remainingDebtsCount = await prisma.paymentTransaction.count({
                    where: {
                        userId: Int_userId,
                        id: { not: Int_transactionId }, // استبعاد المعاملة الحالية
                        transactionStatus: {
                            in: [
                                TransactionStatus.UNPAID_EXIT,
                                TransactionStatus.FAILED,
                                TransactionStatus.PENDING // لو بتعتبر الـ PENDING دَين برضه ضيفها، لو لاء شيلها
                            ]
                        }
                    }
                });

                // 3. اتخاذ القرار بناءً على الديون المتبقية
                if (remainingDebtsCount > 0) {
                    console.log(`⚠️ User ${Int_userId} paid one transaction but still has ${remainingDebtsCount} unpaid debts. Keeping blacklisted.`);

                    // اختياري: ممكن تبعت إيفينت للسوكيت تقوله إنه دفع جزء ولسه عليه جزء
                    Emitter.to(`user_${Int_userId}`).emit("PARTIAL_DEBT_PAID", {
                        message: `Payment received for one session, but you still have ${remainingDebtsCount} pending payments.`
                    });

                } else {
                    // 🔓 الراجل سدد كل الديون اللي عليه.. نفكه ونفك عربيتو فوراً
                    console.log(`🎉 User ${Int_userId} has cleared ALL debts. Clearing blacklist status.`);

                    // فك حظر اليوزر
                    await prisma.user.update({
                        where: { id: Int_userId },
                        data: { hasOutstandingDebt: false }
                    });

                    // فك حظر العربية
                    if (updatedTx.parkingSession?.vehicleId) {
                        await prisma.vehicle.update({
                            where: { id: updatedTx.parkingSession.vehicleId },
                            data: { hasOutstandingDebt: false }
                        });
                    }

                    console.log(`🔓 User ${Int_userId} and their vehicle are now cleared from blacklist.`);

                    // إشعار فك الحظر الكلي للتطبيق
                    Emitter.to(`user_${Int_userId}`).emit(DEBT_CLEARED, { message: "Your account is active again!" });
                }

            } catch (dbError) {
                console.error("Database update failed inside webhook:", dbError);
            }
        }
    }

    res.status(200).json({ received: true });
});

export default router;