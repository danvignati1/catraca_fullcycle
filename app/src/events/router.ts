// Rotas de gestão de eventos do organizador (F02). Montado em `/org` (routes.ts).
import { Router } from 'express';
import { requireRole } from '../auth/middleware';
import { asyncHandler, renderNotFound, setFlash } from '../lib/http';
import { loadOwnedEvent, ownedEvent } from './guard';
import { renderManagementPage } from './managementPage';
import * as eventService from './service';
import { formValues } from './validation';

export const eventsRouter = Router();

eventsRouter.use(requireRole('organizer'));

eventsRouter.get(
  '/events',
  asyncHandler(async (req, res) => {
    const events = await eventService.listByOrganizer(req.session.user!.id);
    res.render('org/events-list', { title: 'Meus eventos', events });
  }),
);

eventsRouter.get('/events/new', (_req, res) => {
  res.render('org/event-new', { title: 'Novo evento', values: formValues({}), errors: [] });
});

eventsRouter.post(
  '/events/new',
  asyncHandler(async (req, res) => {
    const result = await eventService.create(req.session.user!.id, req.body);
    if (!result.ok) {
      return res.status(422).render('org/event-new', { title: 'Novo evento', values: result.values, errors: result.errors });
    }
    setFlash(req, 'success', 'Evento criado');
    res.redirect(`/org/events/${result.event.id}`);
  }),
);

eventsRouter.get(
  '/events/:id',
  loadOwnedEvent,
  asyncHandler(async (req, res) => {
    await renderManagementPage(req, res, ownedEvent(res));
  }),
);

eventsRouter.post(
  '/events/:id',
  loadOwnedEvent,
  asyncHandler(async (req, res) => {
    const event = ownedEvent(res);
    const result = await eventService.update(req.session.user!.id, event.id, req.body);
    if (result.ok) {
      setFlash(req, 'success', 'Evento atualizado');
      return res.redirect(`/org/events/${event.id}`);
    }
    switch (result.error) {
      case 'not_found':
        return renderNotFound(res);
      case 'cancelled':
        return renderManagementPage(req, res, event, { status: 409, errors: [result.message] });
      case 'invalid':
        return renderManagementPage(req, res, event, { status: 422, errors: result.errors, values: result.values });
    }
  }),
);

eventsRouter.post(
  '/events/:id/publish',
  loadOwnedEvent,
  asyncHandler(async (req, res) => {
    const event = ownedEvent(res);
    const result = await eventService.publish(req.session.user!.id, event.id);
    if (result.ok) {
      setFlash(req, 'success', 'Evento publicado');
      return res.redirect(`/org/events/${event.id}`);
    }
    if (result.error === 'not_found') return renderNotFound(res);
    return renderManagementPage(req, res, result.event, { status: 409, errors: [result.message] });
  }),
);
