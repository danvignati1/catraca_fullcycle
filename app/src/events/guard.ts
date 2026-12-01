// Guarda de dono (R13): toda rota `/org/events/:id/*` (de qualquer feature) usa este middleware
// DEPOIS de `requireRole('organizer')`. O parâmetro da rota precisa se chamar `:id`.
import type { RequestHandler, Response } from 'express';
import { asyncHandler, renderNotFound } from '../lib/http';
import { getOwned, type EventRow } from './service';

/**
 * Carrega `events WHERE id = :id AND organizer_id = <usuário logado>` em `res.locals.event`.
 * Inexistente ou de outro organizador → 404 `Página não encontrada` sem nenhum dado do evento.
 */
export const loadOwnedEvent: RequestHandler = asyncHandler(async (req, res, next) => {
  const user = req.session.user;
  const id = req.params.id;
  const event = user && typeof id === 'string' ? await getOwned(user.id, id) : null;
  if (!event) return renderNotFound(res);
  res.locals.event = event;
  next();
});

/** Evento carregado por `loadOwnedEvent` (lança se o middleware não rodou). */
export function ownedEvent(res: Response): EventRow {
  const event = res.locals.event as EventRow | undefined;
  if (!event) throw new Error('ownedEvent(): loadOwnedEvent não foi aplicado nesta rota');
  return event;
}
