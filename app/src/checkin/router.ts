// Rota de check-in (F05). Montado em `/org` (routes.ts).
import { Router } from 'express';
import { requireRole } from '../auth/middleware';
import { loadOwnedEvent, ownedEvent } from '../events/guard';
import { renderManagementPage } from '../events/managementPage';
import { asyncHandler } from '../lib/http';
import { checkIn } from './checkinService';
import './sections';

export const checkinRouter = Router();

checkinRouter.post(
  '/events/:id/checkin',
  requireRole('organizer'),
  loadOwnedEvent,
  asyncHandler(async (req, res) => {
    const event = ownedEvent(res);
    const result = await checkIn(event, (req.body as Record<string, unknown> | undefined)?.code);
    await renderManagementPage(req, res, event, { sectionMessages: { checkin: result } });
  }),
);
