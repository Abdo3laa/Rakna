// mongo-seed.js
import mongoose from 'mongoose';
import dotenv from 'dotenv';

// Load environment variables if available
dotenv.config();

// --- 1. Define Constants (Matching Backend Enums Exactly) ---
const SlotStatus = {
    AVAILABLE: 'available',
    OCCUPIED: 'occupied',
    RESERVED: 'reserved',
    ASSIGNED: 'assigned',
    MAINTENANCE: 'maintenance',
    DISABLED: 'disabled',
    CONFLICT: 'conflict',
    VIOLATION: 'violation'
};

// --- 2. Schema Definition ---
// This schema strictly mirrors your backend TypeScript types to prevent any data structural mismatch.
const ParkingSlotSchema = new mongoose.Schema({
    _id: { type: String, required: true }, // Manual customized String ID (e.g., 'A-01', 'B-02')
    status: { 
        type: String, 
        enum: Object.values(SlotStatus), 
        required: true, 
        default: SlotStatus.AVAILABLE 
    },
    current_vehicle: {
        plate_number: { type: String, trim: true, default: null },
        occupied_since: { type: Date, default: null },
        reservation_id: { type: String, default: null }
    },
    conflict_details: {
        expected_plate: { type: String, default: null },
        assigned_session_id: { type: String, default: null }
    },
    violating_vehicle: {
        plate_number: { type: String, trim: true, default: null },
        occupied_since: { type: Date, default: null }
    },
    stats: {
        total_uses_today: { type: Number, default: 0 },
        average_duration_minutes: { type: Number, default: 0 },
        last_cleaned: { type: Date, default: null }
    }
}, { 
    timestamps: true, 
    collection: 'parking_slots',
    _id: false // Prevents automatic Generation of ObjectId since _id is defined manually as a String
});

// Indexing for rapid queries
ParkingSlotSchema.index({ 'current_vehicle.plate_number': 1 });

// Ensure we register the model with the unified name 'ParkingSlot'
const ParkingSlot = mongoose.models.ParkingSlot || mongoose.model("ParkingSlot", ParkingSlotSchema);

// --- 3. Connection & Seeding Logic ---
const MONGO_URI = process.env.MONGO_URI || 'mongodb://localhost:27017/garage';

async function seedMongo() {
    try {
        console.log('🌱 Starting MongoDB seeding (Clean State)...');
        
        await mongoose.connect(MONGO_URI);
        console.log('Connected to MongoDB.');

        console.log('🧹 Clearing old slot data...');
        await ParkingSlot.deleteMany({});

        // Default structure with complete sub-objects initialized explicitly (Prevents primitive null errors)
        const defaultState = {
            status: SlotStatus.AVAILABLE,
            current_vehicle: {
                plate_number: null,
                occupied_since: null,
                reservation_id: null
            },
            conflict_details: {
                expected_plate: null,
                assigned_session_id: null
            },
            violating_vehicle: {
                plate_number: null,
                occupied_since: null
            },
            stats: {
                total_uses_today: 0,
                average_duration_minutes: 0,
                last_cleaned: null
            }
        };

        // Complete set of IDs aligned with masks and garage tracking loops
        const slotsToCreate = [
            { _id: 'A-01', ...defaultState },
            { _id: 'A-02', ...defaultState },
            { _id: 'B-01', ...defaultState },
            { _id: 'B-02', ...defaultState },
            { _id: 'C-01', ...defaultState },
            { _id: 'EMG-01', ...defaultState },
        ];

        await ParkingSlot.insertMany(slotsToCreate);
        
        console.log('✅ MongoDB seeding finished successfully! (All slots set to AVAILABLE with safe object structures)');
    } catch (error) {
        console.error('❌ Seeding error:', error);
    } finally {
        await mongoose.disconnect();
        console.log('Disconnected from MongoDB.');
    }
}

seedMongo();