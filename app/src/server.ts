import path from 'node:path';
import { fileURLToPath } from 'node:url';
import connectPgSimple from 'connect-pg-simple';
import express, { type NextFunction, type Request, type Response } from 'express';
import expressLayouts from 'express-ejs-layouts';
import session from 'express-session';
import { config } from './config';
import { pool } from './db/pool';
import { formatBRL, formatDateTime, STATUS_LABELS, EVENT_STATUS_LABELS } from './lib/format';
import { renderNotFound } from './lib/http';
import { registerRoutes } from './routes';
import './auth/session';

const VIEWS_DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), 'views');

/** Express app completo (sem listen): usado por main.ts e pelos testes (supertest). */
export function createApp(): express.Express {
  const app = express();
  app.disable('x-powered-by');

  app.set('view engine', 'ejs');
  app.set('views', VIEWS_DIR);
  app.use(expressLayouts);
  app.set('layout', 'layout');

  app.use(express.urlencoded({ extended: false }));
  app.use(express.json());

  const PgStore = connectPgSimple(session);
  app.use(
    session({
      name: 'catraca.sid',
      secret: config.SESSION_SECRET,
      resave: false,
      saveUninitialized: false,
      store: new PgStore({
        pool,
        tableName: 'session',
        createTableIfMissing: false,
        pruneSessionInterval: config.NODE_ENV === 'test' ? false : 15 * 60,
      }),
      cookie: { httpOnly: true, sameSite: 'lax', maxAge: 7 * 24 * 60 * 60 * 1000 },
    }),
  );

  // Locals disponíveis em todas as views.
  app.use((req, res, next) => {
    res.locals.currentUser = req.session.user ?? null;
    res.locals.flash = req.session.flash ?? null;
    if (req.session.flash) delete req.session.flash;
    res.locals.formatBRL = formatBRL;
    res.locals.formatDateTime = formatDateTime;
    res.locals.STATUS_LABELS = STATUS_LABELS;
    res.locals.EVENT_STATUS_LABELS = EVENT_STATUS_LABELS;
    res.set('Cache-Control', 'no-store');
    next();
  });

  registerRoutes(app);

  app.use((_req, res) => renderNotFound(res));

  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  app.use((err: Error, _req: Request, res: Response, _next: NextFunction) => {
    console.error('[app] erro não tratado:', err);
    if (res.headersSent) return;
    res.status(500).render('errors/500', { title: 'Erro interno' });
  });

  return app;
}
