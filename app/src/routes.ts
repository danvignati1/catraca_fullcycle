import type { Express } from 'express';
import { authRouter } from './auth/router';
import { healthRouter } from './health';
import { eventsRouter } from './events/router';
import { placeholdersRouter } from './placeholders';

/** Registra os routers de cada feature. Cada feature adiciona UMA linha no bloco marcado. */
export function registerRoutes(app: Express): void {
  app.use(healthRouter); // F01: GET /health
  app.use(authRouter); // F01: /signup, /login, /logout

  // ── Features: adicione sua linha aqui (F02 events, F03 sales, F04 partner, F05 checkin, F06 cancel) ──
  app.use('/org', eventsRouter); // F02: /org/events, /org/events/new, /org/events/:id, /org/events/:id/publish
  // ── fim das features ──

  // Provisórias de F01 (/, /my/tickets): ficam por último para não sombrear rotas reais.
  app.use(placeholdersRouter);
}
