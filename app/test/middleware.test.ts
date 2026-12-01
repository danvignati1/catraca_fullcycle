import type { Request, Response } from 'express';
import { describe, expect, it, vi } from 'vitest';
import { requireAuth, requireRole } from '../src/auth/middleware';

function fakeReq(user?: { role: 'participant' | 'organizer' }, url = '/x?y=1'): Request {
  return { session: { user: user && { id: 'usr_x', name: 'X', email: 'x@ex.com', ...user } }, originalUrl: url } as unknown as Request;
}

function fakeRes() {
  const res = { redirect: vi.fn(), status: vi.fn(), render: vi.fn() };
  res.status.mockReturnValue(res);
  return res;
}

describe('requireAuth / requireRole', () => {
  it('requireAuth: sem sessão → redirect /login?next=', () => {
    const res = fakeRes();
    const next = vi.fn();
    requireAuth(fakeReq(undefined), res as unknown as Response, next);
    expect(res.redirect).toHaveBeenCalledWith('/login?next=%2Fx%3Fy%3D1');
    expect(next).not.toHaveBeenCalled();
  });

  it('requireAuth: com sessão → next()', () => {
    const next = vi.fn();
    requireAuth(fakeReq({ role: 'participant' }), fakeRes() as unknown as Response, next);
    expect(next).toHaveBeenCalled();
  });

  it('requireRole: papel diferente → 403 errors/403', () => {
    const res = fakeRes();
    const next = vi.fn();
    requireRole('organizer')(fakeReq({ role: 'participant' }), res as unknown as Response, next);
    expect(res.status).toHaveBeenCalledWith(403);
    expect(res.render).toHaveBeenCalledWith('errors/403', expect.anything());
    expect(next).not.toHaveBeenCalled();
  });

  it('requireRole: papel certo → next()', () => {
    const next = vi.fn();
    requireRole('organizer')(fakeReq({ role: 'organizer' }), fakeRes() as unknown as Response, next);
    expect(next).toHaveBeenCalled();
  });
});
