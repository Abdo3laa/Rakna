import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('../src/routes/prsimaForRouters.js', () => ({
  prisma: {
    vehicle: { findUnique: vi.fn() },
    reservation: { findFirst: vi.fn(), findMany: vi.fn() },
    parkingSlot: { findUnique: vi.fn() },
    parkingSession: { findFirst: vi.fn(), findMany: vi.fn(), update: vi.fn() },
    paymentTransaction: { findFirst: vi.fn() },
  },
}));

vi.mock('../src/mongo_Models/parkingSlot.js', () => ({
  ParkingSlot: { findById: vi.fn(), updateOne: vi.fn() },
}));

vi.mock('../src/db&init/mqtt.js', () => ({ getMQTTClient_IN_WORKER: vi.fn(async () => ({ publish: vi.fn() })) }));
vi.mock('../src/db&init/redisWorkerEmitterWithClient.js', () => ({ getEmitter: vi.fn(() => ({ to: () => ({ emit: vi.fn() }) })) }));

import { handleGateEntryRequest } from '../src/workerProcessors/gateProcessors/handleGateEventRequest.js';
import { handleGateExitRequest } from '../src/workerProcessors/gateProcessors/handleGateExitRequest.js';
import { prisma } from '../src/routes/prsimaForRouters.js';
import { ParkingSlot } from '../src/mongo_Models/parkingSlot.js';

describe('Gate Processors', () => {
  beforeEach(() => {
    vi.resetAllMocks();
  });

  it('deny entry for vehicle with outstanding debt', async () => {
    (prisma.vehicle.findUnique as any).mockResolvedValue({ plate: 'A', hasOutstandingDebt: true });
    const job: any = { id: 'j1', data: { plateNumber: 'A' } };
    const res = await handleGateEntryRequest(job as any);
    expect(res.success).toBe(false);
    expect(res.decision).toBeUndefined();
  });

  it('honors reservation and allows entry', async () => {
    (prisma.vehicle.findUnique as any).mockResolvedValue({ plate: 'B', hasOutstandingDebt: false });
    const fakeReservation = { id: 2, slotId: 'slot1', isStacked: false, vehicle: { plate: 'B' }, startTime: new Date(), endTime: new Date(Date.now()+60000) };
    (prisma.reservation.findFirst as any).mockResolvedValue(fakeReservation);
    (ParkingSlot.findById as any).mockResolvedValue({ status: 'AVAILABLE' });
    (prisma.parkingSlot.findUnique as any).mockResolvedValue({ id: 'slot1' });
    const job: any = { id: 'j2', data: { plateNumber: 'B' , requestId: 'r2'} };
    const res = await handleGateEntryRequest(job as any);
    expect(res.success).toBe(true);
    expect(res.decision).toBe('ALLOW_ENTRY');
  });

  it('exit denies when no session found', async () => {
    (prisma.vehicle.findUnique as any).mockResolvedValue({ id: 10, plate: 'C' });
    (prisma.parkingSession.findFirst as any).mockResolvedValue(null);
    const job: any = { id: 'j3', data: { plateNumber: 'C' } };
    const res = await handleGateExitRequest(job as any);
    expect(res.success).toBe(false);
  });

});
