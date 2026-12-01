# Plano F02 — Gestão de eventos

Branch: `feat/F02-eventos` (a partir da `main` com F01).

1. `events/validation.ts` + testes unitários de parsing (data, preço, lotação).
2. `events/service.ts` (create/update/publish/list/getOwned/occupiedSeats/lockEvent).
3. `events/guard.ts` (`loadOwnedEvent`) e `events/managementRegistry.ts`.
4. `events/router.ts` + views `org/events-list.ejs`, `org/event-new.ejs`, `org/event-manage.ejs`; linha em `routes.ts`.
5. `test/events.test.ts` cobrindo AC-F02-1..6 e XF-01; `npm run gates` verde.
6. Verificação manual com `npm run up` + curl (fluxo dos passos 2–4 e 9–11 do brief que dependem só de F02).
