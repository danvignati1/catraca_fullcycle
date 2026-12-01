# Plano F05 — Check-in & painel

Branch: `feat/F05-checkin-painel` (worktree própria, a partir da `main` com F01–F03). Wave 4, em paralelo com F04 e F06.

1. `checkin/panelService.ts` + `panel.test.ts`.
2. `checkin/checkinService.ts` + `checkin.test.ts` (ordem de R10).
3. Seções `panel.ejs`/`checkin.ejs`, `checkin/sections.ts`, rota POST e linha em `routes.ts`.
4. Teste de integração com `purchaseService` + `processDueAttempts` (XF-08).
5. Verificação com `npm run up` (porta própria) + curl dos passos 9, 10 e 11 (parte do check-in) do brief. `npm run gates` verde.
