import mongoose, { Schema, Document } from 'mongoose';
// mongo_Models/deviceStatus.ts

export interface IDeviceStatus extends Document {
  deviceId: string;
  name: string;
  type: "SENSOR" | "CAMERA" | "GATE" | "RASPBERRY_PI"; // أضفنا RASPBERRY_PI هنا كـ Type تنظيمي
  status: 'online' | 'offline';
  slotId?: string;
  lastSeen: Date;
  cpuTemp?: number;
  cpuUsage?: number; // 
  ramUsed?: number;  // 
  diskUsed?: number; // 
}

const DeviceStatusSchema: Schema = new Schema(
  {
    deviceId: { type: String, required: true, unique: true, index: true },
    name: { type: String, default: function () { return this.deviceId; } },
    type: { type: String, enum: ["SENSOR", "CAMERA", "GATE", "RASPBERRY_PI"], default: "SENSOR" },
    status: { type: String, required: true, enum: ['online', 'offline'], default: 'offline' },
    slotId: { type: String, default: null },
    lastSeen: { type: Date, required: false, default: Date.now },
    cpuTemp: { type: Number },
    cpuUsage: { type: Number }, // 
    ramUsed: { type: Number },  // 
    diskUsed: { type: Number }, // 
  },
  { timestamps: true }
);
export default mongoose.model<IDeviceStatus>('DeviceStatus', DeviceStatusSchema);