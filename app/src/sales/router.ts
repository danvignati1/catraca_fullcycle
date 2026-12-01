// Vitrine, página pública do evento, compra web e "Meus ingressos" (F03). Montado na raiz (routes.ts).
import { Router, type Request, type Response } from 'express';
import { requireRole } from '../auth/middleware';
import { asyncHandler, renderNotFound, setFlash } from '../lib/http';
import { getOnSale, listOnSale, type OnSaleEvent } from './availability';
import { purchase } from './purchaseService';
import { listByUser } from './ticketService';

export const SALES_MESSAGES = {
  soldOut: 'Ingressos esgotados',
  invalidCard: 'Número do cartão deve ter 16 dígitos',
  purchased: 'Compra recebida! Status: pendente',
} as const;

export const salesRouter = Router();

salesRouter.get(
  '/',
  asyncHandler(async (_req, res) => {
    const events = await listOnSale();
    res.render('public/storefront', { title: 'Vitrine', events });
  }),
);

function renderEventPage(
  req: Request,
  res: Response,
  event: OnSaleEvent,
  opts: { status?: number; errors?: string[] } = {},
): void {
  res.status(opts.status ?? 200).render('public/event', {
    title: event.name,
    event,
    errors: opts.errors ?? [],
    loginNext: `/login?next=${encodeURIComponent(`/events/${event.id}`)}`,
  });
}

salesRouter.get(
  '/events/:id',
  asyncHandler(async (req, res) => {
    const event = await getOnSale(req.params.id);
    if (!event) return renderNotFound(res);
    renderEventPage(req, res, event);
  }),
);

// Quem caiu no login a partir de um POST de compra volta para a página do evento.
salesRouter.get('/events/:id/purchase', (req, res) => {
  res.redirect(`/events/${encodeURIComponent(req.params.id)}`);
});

salesRouter.post(
  '/events/:id/purchase',
  requireRole('participant'),
  asyncHandler(async (req, res) => {
    const user = req.session.user!;
    const cardNumber = typeof req.body?.cardNumber === 'string' ? req.body.cardNumber.trim() : '';
    const result = await purchase({
      eventId: req.params.id,
      buyerEmail: user.email,
      cardNumber,
      channel: 'web',
      userId: user.id,
    });
    if (result.ok) {
      setFlash(req, 'success', SALES_MESSAGES.purchased);
      return res.redirect('/my/tickets');
    }
    if (result.error === 'event_not_available') return renderNotFound(res);
    const event = await getOnSale(req.params.id);
    if (!event) return renderNotFound(res);
    if (result.error === 'sold_out') return renderEventPage(req, res, event, { status: 409, errors: [SALES_MESSAGES.soldOut] });
    return renderEventPage(req, res, event, { status: 422, errors: [SALES_MESSAGES.invalidCard] });
  }),
);

salesRouter.get(
  '/my/tickets',
  requireRole('participant'),
  asyncHandler(async (req, res) => {
    const tickets = await listByUser(req.session.user!.id);
    res.render('my/tickets', { title: 'Meus ingressos', tickets });
  }),
);
