# Plano F04 — API de parceiros

Branch: `feat/F04-api-parceiros` (worktree própria, a partir da `main` com F01–F03). Wave 4, em paralelo com F05 e F06.

1. `partner/auth.ts` + teste de 401.
2. `partner/router.ts` com as 3 rotas + linha em `routes.ts`.
3. `scripts/burst.sh` + script `npm run burst` na raiz.
4. `test/partner.test.ts` e `test/partner.concurrency.test.ts`.
5. Verificação com `npm run up` (porta própria) + curl dos passos 2, 4, 6, 7, 8, 15 e 16 do brief; rajada 5× em eventos novos. `npm run gates` verde.
