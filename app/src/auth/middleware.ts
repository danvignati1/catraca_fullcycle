import type { RequestHandler } from 'express';
import { renderForbidden } from '../lib/http';
import type { Role } from './session';

function loginRedirect(originalUrl: string): string {
  return `/login?next=${encodeURIComponent(originalUrl)}`;
}

/** Sem sessão → 302 /login?next=<url>. */
export const requireAuth: RequestHandler = (req, res, next) => {
  if (!req.session.user) return res.redirect(loginRedirect(req.originalUrl));
  next();
};

/** Sem sessão → 302 /login?next=<url>; papel diferente → 403 `Acesso negado`. */
export function requireRole(role: Role): RequestHandler {
  return (req, res, next) => {
    const user = req.session.user;
    if (!user) return res.redirect(loginRedirect(req.originalUrl));
    if (user.role !== role) return renderForbidden(res);
    next();
  };
}
