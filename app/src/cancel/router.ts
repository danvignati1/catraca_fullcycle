// Rota de cancelamento (F06, R11). Montado em `/org` (routes.ts).
import { Router } from 'express';
import { requireRole } from '../auth/middleware';
import { loadOwnedEvent, ownedEvent } from '../events/guard';
import { renderManagementPage } from '../events/managementPage';
import { asyncHandler, renderNotFound, setFlash } from '../lib/http';
import { CANCEL_MESSAGES, cancel } from './cancelService';
import './sections';

export const cancelRouter = Router();

cancelRouter.post(
  '/events/:id/cancel',
  requireRole('organizer'),
  loadOwnedEvent,
  asyncHandler(async (req, res) => {
    const event = ownedEvent(res);
    const result = await cancel(req.session.user!.id, event.id);
    if (result.ok) {
      setFlash(req, 'success', CANCEL_MESSAGES.success(result.refunded, result.cancelled));
      return res.redirect(`/org/events/${event.id}`);
    }
    if (result.error === 'not_found') return renderNotFound(res);
    return renderManagementPage(req, res, result.event, { status: 409, errors: [result.message] });
  }),
);
