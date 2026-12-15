import { describe, it, expect, vi, beforeEach } from 'vitest';
import { authenticateUser } from '../src/middleware/AuthenticateUser.js';
import { requireAdminRule } from '../src/middleware/requireAdminRules.js';

// We'll mock firebase admin and prisma to isolate middleware logic
vi.mock('../src/services/firebaseAdmin.js', () => ({
  admin: {
    auth: () => ({
      verifyIdToken: vi.fn(),
    }),
  },
}));

vi.mock('../src/routes/prsimaForRouters.js', () => ({
  prisma: {
    user: {
      findUnique: vi.fn(),
    },
  },
}));

import { admin } from '../src/services/firebaseAdmin.js';
import { prisma } from '../src/routes/prsimaForRouters.js';

describe('Auth middleware', () => {
  beforeEach(() => {
    vi.resetAllMocks();
  });

  it('returns 401 when Authorization header missing', async () => {
    const req: any = { headers: {} };
    const res: any = { status: vi.fn(() => res), json: vi.fn() };
    const next = vi.fn();

    await authenticateUser(req, res, next);

    expect(res.status).toHaveBeenCalledWith(401);
    expect(res.json).toHaveBeenCalled();
    expect(next).not.toHaveBeenCalled();
  });

  it('returns 401 when token invalid', async () => {
    const req: any = { headers: { authorization: 'Bearer bad' } };
    const res: any = { status: vi.fn(() => res), json: vi.fn() };
    const next = vi.fn();

    (admin.auth().verifyIdToken as any).mockRejectedValue(new Error('invalid'));

    await authenticateUser(req, res, next);

    expect(res.status).toHaveBeenCalledWith(401);
    expect(next).not.toHaveBeenCalled();
  });

  it('attaches user and calls next on valid token and existing user', async () => {
    const req: any = { headers: { authorization: 'Bearer good' } };
    const res: any = { status: vi.fn(() => res), json: vi.fn() };
    const next = vi.fn();

    (admin.auth().verifyIdToken as any).mockResolvedValue({ uid: 'u1' });
    (prisma.user.findUnique as any).mockResolvedValue({ id: 5, role: 'USER' });

    await authenticateUser(req, res, next);

    expect(next).toHaveBeenCalled();
    expect(req.user).toMatchObject({ id: 5, role: 'USER' });
  });

  it('requireAdminRule rejects non-admin', () => {
    const req: any = { user: { role: 'USER' } };
    const res: any = { status: vi.fn(() => res), json: vi.fn() };
    const next = vi.fn();

    requireAdminRule(req, res, next);

    expect(res.status).toHaveBeenCalledWith(403);
    expect(next).not.toHaveBeenCalled();
  });

  it('requireAdminRule allows admin', () => {
    const req: any = { user: { role: 'ADMIN' } };
    const res: any = { status: vi.fn(() => res), json: vi.fn() };
    const next = vi.fn();

    requireAdminRule(req, res, next);

    expect(next).toHaveBeenCalled();
  });
});
