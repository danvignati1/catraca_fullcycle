# Plano F06 — Cancelamento

Branch: `feat/F06-cancelamento` (worktree própria, a partir da `main` com F01–F03). Wave 4, em paralelo com F04 e F05.

1. `cancel/cancelService.ts` + testes unitários de transição.
2. Rota POST + seção `cancel.ejs` + `cancel/sections.ts` + linha em `routes.ts`.
3. Ajuste da página de gestão (F02) para esconder edição/publicação quando cancelado (conflito provável com F05 em `event-manage.ejs`/`routes.ts`).
4. `test/cancel.test.ts` incluindo resposta tardia do gateway (XF-10).
5. Verificação com `npm run up` (porta própria) em tempo real: cartão `…0003` pendente + `…0001` confirmado → cancelar → banco `cancelled`/`refunded` imediatamente e ainda após 45 s. `npm run gates` verde.
