import type { Express } from 'express';
import { authRouter } from './auth/router';
import { healthRouter } from './health';
import { checkinRouter } from './checkin/router';
import { eventsRouter } from './events/router';
import { salesRouter } from './sales/router';
import { partnerApi } from './partner/router';
import { cancelRouter } from './cancel/router';

/** Registra os routers de cada feature. Cada feature adiciona UMA linha no bloco marcado. */
export function registerRoutes(app: Express): void {
  app.use(healthRouter); // F01: GET /health
  app.use(authRouter); // F01: /signup, /login, /logout

  // ── Features: adicione sua linha aqui (F02 events, F03 sales, F04 partner, F05 checkin, F06 cancel) ──
  app.use('/org', eventsRouter); // F02: /org/events, /org/events/new, /org/events/:id, /org/events/:id/publish
  app.use(salesRouter); // F03: /, /events/:id, /events/:id/purchase, /my/tickets
  app.use('/api/partner', partnerApi); // F04: /api/partner/events, /events/:eventId/purchases, /tickets/:ticketId
  app.use('/org', checkinRouter); // F05: POST /org/events/:id/checkin (+ seções Painel e Check-in na gestão)
  app.use('/org', cancelRouter); // F06: POST /org/events/:id/cancel (+ seção "cancelamento" na gestão)
  // ── fim das features ──
}
