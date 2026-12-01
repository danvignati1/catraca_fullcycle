// API de parceiros (F04): contrato HTTP fixo pelo brief. Montado em `/api/partner` (routes.ts).
// Ordem: 401 (chave) → 422 (corpo) → 404 (evento indisponível) → 409 (esgotado).
import express, { type NextFunction, type Request, type Response } from 'express';
import { asyncHandler } from '../lib/http';
import { toIsoOffset } from '../lib/format';
import { isCardNumber, isEmail } from '../lib/validation';
import { listOnSale } from '../sales/availability';
import { purchase } from '../sales/purchaseService';
import { getById, toApi } from '../sales/ticketService';
import { isValidPartnerKey, partnerAuth, sendUnauthorized } from './auth';

export type PartnerEvent = { id: string; name: string; startsAt: string; priceCents: number; availableSeats: number };

function sendError(res: Response, status: number, error: string): void {
  res.status(status).json({ error });
}

/** Corpo válido: objeto com `buyerEmail` (e-mail) e `cardNumber` (16 dígitos), ambos strings. */
function parsePurchaseBody(body: unknown): { buyerEmail: string; cardNumber: string } | null {
  if (typeof body !== 'object' || body === null || Array.isArray(body)) return null;
  const { buyerEmail, cardNumber } = body as Record<string, unknown>;
  if (!isEmail(buyerEmail) || !isCardNumber(cardNumber)) return null;
  return { buyerEmail, cardNumber };
}

/** Erros do body-parser (JSON malformado, charset, tamanho). */
function isBodyParserError(err: unknown): boolean {
  const type = (err as { type?: unknown } | null)?.type;
  return typeof type === 'string' && /^(entity|encoding|charset|request)\./.test(type);
}

export const partnerRouter = express.Router();

// Chave antes de tudo — inclusive de rotas inexistentes sob o prefixo.
partnerRouter.use(partnerAuth);
partnerRouter.use(express.json());

partnerRouter.get(
  '/events',
  asyncHandler(async (_req, res) => {
    const events = await listOnSale();
    const body: PartnerEvent[] = events.map((e) => ({
      id: e.id,
      name: e.name,
      startsAt: toIsoOffset(e.starts_at),
      priceCents: e.price_cents,
      availableSeats: e.availableSeats,
    }));
    res.status(200).json(body);
  }),
);

partnerRouter.post(
  '/events/:eventId/purchases',
  asyncHandler(async (req, res) => {
    const input = parsePurchaseBody(req.body);
    if (!input) return sendError(res, 422, 'invalid_request');
    const result = await purchase({ ...input, eventId: req.params.eventId, channel: 'partner' });
    if (!result.ok) {
      if (result.error === 'invalid_request') return sendError(res, 422, 'invalid_request');
      if (result.error === 'sold_out') return sendError(res, 409, 'sold_out');
      return sendError(res, 404, 'event_not_available');
    }
    const { ticket } = result;
    res.status(202).json({ ticketId: ticket.id, code: ticket.code, status: ticket.status });
  }),
);

partnerRouter.get(
  '/tickets/:ticketId',
  asyncHandler(async (req, res) => {
    const ticket = await getById(req.params.ticketId);
    if (!ticket) return sendError(res, 404, 'ticket_not_found');
    res.status(200).json(toApi(ticket));
  }),
);

// Rota inexistente (já autenticada) → JSON, não a página HTML do site.
partnerRouter.use((_req, res) => sendError(res, 404, 'not_found'));

// Tratador de erros do prefixo. Fica FORA do router: o express.json() global (server.ts) roda antes
// e um JSON malformado chega como erro — e o Express pula routers (handlers de 3 argumentos) quando
// há erro pendente. Ordem preservada: chave (401) primeiro, depois corpo (422).
// eslint-disable-next-line @typescript-eslint/no-unused-vars
export function partnerErrorHandler(err: unknown, req: Request, res: Response, _next: NextFunction): void {
  if (res.headersSent) return;
  if (!isValidPartnerKey(req.get('X-Api-Key'))) return sendUnauthorized(res);
  if (isBodyParserError(err)) return sendError(res, 422, 'invalid_request');
  console.error('[partner] erro não tratado:', err);
  sendError(res, 500, 'internal_error');
}

/** Montagem em `/api/partner`: router + tratador de erros (uma linha em routes.ts). */
export const partnerApi = [partnerRouter, partnerErrorHandler];
