# Plano F03 — Vendas, gateway e vitrine

Branch: `feat/F03-vendas` (a partir da `main` com F01+F02).

1. `sales/gateway.ts` + `gateway.test.ts`.
2. `sales/availability.ts` (`availableSeats`, `listOnSale`, `getOnSale`).
3. `sales/purchaseService.ts` com lock de F02 + `purchase.test.ts` + `concurrency.test.ts` (rodar 5× localmente antes de commitar).
4. `sales/gatewayWorker.ts` + loop real em `src/worker.ts` + `worker.test.ts`.
5. `sales/ticketService.ts`.
6. `sales/router.ts` + views `public/storefront.ejs`, `public/event.ejs`, `my/tickets.ejs`; linha em `routes.ts`; `storefront.test.ts`.
7. Verificação com `npm run up` em tempo real (scale 1): compra `…0001` confirma ≤ 5 s; `…0004` fica pendente ~30–40 s e vira recusado; esgotado na página. `npm run gates` verde.
