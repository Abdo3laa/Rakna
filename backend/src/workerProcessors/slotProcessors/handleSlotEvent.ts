import { Job } from 'bullmq';
// Assuming you have these defined elsewhere:
import { handleSlotEnter } from '../slotProcessors/handleSlotEnter.js';
import { handleSlotExit } from '../slotProcessors/handleSlotExit.js';
import { Alert } from '../../mongo_Models/alert.js';
import { AlertSeverity, AlertStatus, AlertType } from '../../types/parkingEventTypes.js';

export const handleSlotEvent = async (job: Job) => {
    // Extract all relevant data from the job
    const { slot_id, plate_number, event_type, timestamp } = job.data;
    console.log(plate_number)
    // Basic validation
    if (!slot_id){
        throw new Error('❌ Slot Event Job ${job.id}: Missing slot_id in job data.')
    
    }
    
    if(!event_type ) {
        throw new Error('❌ Slot Event Job ${job.id}: Missing event_type in the job data.')
    }
if (!plate_number) {
        const message = `🚨 [SECURITY VIOLATION]: Vehicle occupied slot (${slot_id || 'UNKNOWN'}) but ANPR failed to capture or normalize the plate number.`;
        console.error(message);

        try {
            // 💾 حفظ التنبيه فوراً كـ VIOLATION وحالة حرجة HIGH
            await Alert.create({
                alert_type: AlertType.VIOLATION, // 👈 تصنيف مخالفة صريحة
                severity: AlertSeverity.HIGH,    // 👈 درجة خطورة عالية لأن المكان اتشغل غلط
description: `Security Alert: Slot (${slot_id || 'UNKNOWN'}) occupancy detected, but the system failed to recognize the vehicle plate number (hidden plate or camera reading error).`,                plate_number: "UNKNOWN_VIOLATION",
                status: AlertStatus.PENDING,
                details: { 
                    slotId: slot_id, 
                    jobId: job.id,
                    reason: "OCCUPIED_WITHOUT_PLATE"
                },
                timestamp: new Date()
            });
            console.log(`💾 Security Alert Saved: Violation recorded for slot ${slot_id}`);
        } catch (dbErr: any) {
            console.error(`❌ Failed to save Violation Alert to DB: ${dbErr.message}`);
        }

        // 🟢 ننهي الـ Job بنجاح مُعالج (success: false للوجيك بس الـ Worker يفضل عايش)
        return { 
            success: false, 
            reason: 'SLOT_OCCUPIED_WITH_MISSING_PLATE', 
            message 
        };
    }
    try {
        switch (event_type) { // Use event_type based on your previous examples
            case "OCCUPIED": // Assuming OCCUPIED maps to enter
            case "enter": // Keep both if needed
                console.log(`Job ${job.id}: Handling slot enter event for ${slot_id}`);
                // Pass the necessary data to the handler
                return await handleSlotEnter({ slot_id, plate_number, timestamp });

            case "AVAILABLE": // Assuming AVAILABLE maps to exit
            case "exit": // Keep both if needed
                console.log(`Job ${job.id}: Handling slot exit event for ${slot_id}`);
                // Pass the necessary data to the handler
                return await handleSlotExit(slot_id, timestamp); // plate_number might not be available on exit

            default:
                console.warn(`Job ${job.id}: Unknown slot event type: ${event_type}`);
                return; // Ignore unknown event types
        }

    } catch (error: any) {
        console.error(`❌ CRITICAL ERROR processing Slot Event Job ${job.id} (${event_type} for ${slot_id}): ${error.message}`);
        // Re-throw the error so BullMQ knows the job failed
        throw error;
    }
};