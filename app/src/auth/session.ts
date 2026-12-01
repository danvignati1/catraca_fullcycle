import 'express-session';
import type { Request } from 'express';
import type { Flash } from '../lib/http';

export type Role = 'participant' | 'organizer';

/** Snapshot do usuário guardado na sessão e exposto em `res.locals.currentUser`. */
export type SessionUser = { id: string; name: string; email: string; role: Role };

declare module 'express-session' {
  interface SessionData {
    user?: SessionUser;
    flash?: Flash;
  }
}

export function currentUser(req: Request): SessionUser | null {
  return req.session?.user ?? null;
}

/** Regenera a sessão (evita fixation) e grava o usuário logado. */
export function signIn(req: Request, user: SessionUser): Promise<void> {
  return new Promise((resolve, reject) => {
    req.session.regenerate((err) => {
      if (err) return reject(err);
      req.session.user = { id: user.id, name: user.name, email: user.email, role: user.role };
      req.session.save((err2) => (err2 ? reject(err2) : resolve()));
    });
  });
}
