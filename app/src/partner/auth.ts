// Autenticação da API de parceiros (F04, AC-F04-5): `X-Api-Key` = config.PARTNER_API_KEY.
// Aplicada a todo `/api/partner/*` antes de qualquer validação de corpo ou de rota.
import { createHash, timingSafeEqual } from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';
import { config } from '../config';

/** Compara em tempo constante (hash SHA-256 de ambos → buffers de mesmo tamanho). */
export function isValidPartnerKey(value: unknown): boolean {
  if (typeof value !== 'string' || value === '') return false;
  const given = createHash('sha256').update(value).digest();
  const expected = createHash('sha256').update(config.PARTNER_API_KEY).digest();
  return timingSafeEqual(given, expected);
}

/** Envia `401 {"error":"unauthorized"}`. */
export function sendUnauthorized(res: Response): void {
  res.status(401).json({ error: 'unauthorized' });
}

/** Middleware: chave ausente ou inválida → 401; senão segue. */
export function partnerAuth(req: Request, res: Response, next: NextFunction): void {
  if (!isValidPartnerKey(req.get('X-Api-Key'))) {
    sendUnauthorized(res);
    return;
  }
  next();
}
