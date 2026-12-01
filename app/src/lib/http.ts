import type { NextFunction, Request, RequestHandler, Response } from 'express';

/** Express 4 não captura rejeições de handlers async: envolva-os com isto. */
export function asyncHandler(
  fn: (req: Request, res: Response, next: NextFunction) => Promise<unknown>,
): RequestHandler {
  return (req, res, next) => {
    fn(req, res, next).catch(next);
  };
}

export type FlashType = 'success' | 'error' | 'info';
export type Flash = { type: FlashType; message: string };

/** Guarda uma mensagem para a próxima página renderizada (exibida no layout como `flash flash-<tipo>`). */
export function setFlash(req: Request, type: FlashType, message: string): void {
  req.session.flash = { type, message };
}

/** 404 genérico: `Página não encontrada`, sem nenhum dado do recurso. */
export function renderNotFound(res: Response): void {
  res.status(404).render('errors/404', { title: 'Página não encontrada' });
}

/** 403: `Acesso negado`. */
export function renderForbidden(res: Response): void {
  res.status(403).render('errors/403', { title: 'Acesso negado' });
}

/** Aceita só caminhos relativos do próprio site ("/x", nunca "//host" ou "http://"). */
export function safeNextPath(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  if (!value.startsWith('/') || value.startsWith('//') || value.startsWith('/\\')) return null;
  return value;
}
