import { Router } from 'express';
import { requireRole } from './auth/middleware';

// Páginas provisórias de F01 para a navegação e os testes de acesso funcionarem
// antes das features reais (a de /org/events saiu com F02). São montadas DEPOIS dos routers das features em
// routes.ts, então a rota real (F02: /org/events, F03: / e /my/tickets) tem
// precedência. Quem implementar a rota real pode remover a linha correspondente.
export const placeholdersRouter = Router();

placeholdersRouter.get('/', (_req, res) => {
  res.render('home/placeholder', { title: 'Vitrine' });
});

placeholdersRouter.get('/my/tickets', requireRole('participant'), (_req, res) => {
  res.render('home/my-tickets-placeholder', { title: 'Meus ingressos' });
});
