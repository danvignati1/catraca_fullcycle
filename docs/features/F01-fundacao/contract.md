# Contrato F01 — Fundação & harness

## Pré-requisitos
- Linux/macOS com Docker, Git, Node LTS, `curl`. Nenhuma outra instalação no host.
- Clone limpo do commit avaliado numa pasta vazia (`git clone <repo> f01 && cd f01 && git checkout <commit>`).
- Porta 3000 livre (ou usar `CATRACA_PORT=<porta> COMPOSE_PROJECT_NAME=catraca-eval-f01` em todos os comandos e ajustar `BASE`).
- `BASE=http://localhost:3000`. Login por curl: `curl -s -c jar -b jar -o /dev/null -w '%{http_code} %{redirect_url}\n' -d 'email=<e>&password=<s>' $BASE/login`.

## Itens

| ID | Tipo | Procedimento | Esperado |
|---|---|---|---|
| C01-01 | cmd | `npm run up` no clone limpo, sem nenhum passo antes | exit 0; `curl -s $BASE/health` → `{"ok":true}`; `curl -s -o /dev/null -w '%{http_code}' $BASE/` → `200` |
| C01-02 | http | Login com cada conta da seed (`org.a@catraca.dev`, `org.b@catraca.dev`, `participante@catraca.dev`, senha `catraca123`) | 302; organizadores → `/org/events`, participante → `/` |
| C01-03 | cmd | `npm run down`; `docker ps --filter name=catraca`; `curl -m 3 $BASE/health` | nenhum container listado; curl falha (conexão recusada) |
| C01-04 | cmd | `npm run up` de novo; `docker compose logs app \| grep -i error`; login org A | exit 0; nenhum erro de seed/migration; login 302 |
| C01-05 | cmd | `docker compose exec -T db psql -U catraca -tAc "select role, count(*) from users group by role order by role"` após 2 subidas | `organizer\|2` e `participant\|1` (sem duplicar) |
| C01-06 | cmd | `npm run gates` | exit 0; saída mostra typecheck e testes Vitest executados (≥ 1 arquivo de teste, 0 falhas) |
| C01-07 | http | `POST /signup` com `name=Ana&email=ana.<rand>@ex.com&password=segredo1` | 302 → `/`; `GET /` com o mesmo jar mostra "Sair" e o nome |
| C01-08 | http | `POST /signup` repetindo o mesmo e-mail; depois com `email=invalido` | 422, mensagem de erro no HTML, nenhum usuário novo |
| C01-09 | http | `POST /login` com senha errada | 401 e `E-mail ou senha inválidos` no HTML |
| C01-10 | http | Logado, `POST /logout`; depois `GET /` | 302 → `/`; página mostra "Entrar" |
| C01-11 | http | `GET /org/events` deslogado; e logado como participante (seed e o criado em C01-07) | deslogado: 302 para `/login…`; participante: 403 `Acesso negado` |
| C01-12 | http | `GET /signup` e `GET /login` não oferecem papel; `grep -ri "organizer" app/src/auth` não mostra criação de organizador | não há rota/campo de cadastro de organizador |
| C01-13 | file | `cat AGENTS.md CLAUDE.md` | AGENTS.md tem `npm run up`, `npm run down`, `npm run gates`, regras e mapa de artefatos; CLAUDE.md referencia `AGENTS.md` |
| C01-14 | cmd | `grep -ri "stripe\|api_key\|secret_key" docker-compose.yml app/src/config.ts` e subida sem `.env` | subida não exige chave de pagamento nem `.env` |

## Mapeamento critério → itens

| Critério | Itens |
|---|---|
| AC-F01-1 | C01-01, C01-02, C01-14 |
| AC-F01-2 | C01-03, C01-04, C01-05 |
| AC-F01-3 | C01-06 |
| AC-F01-4 | C01-07, C01-08, C01-09, C01-10 |
| AC-F01-5 | C01-02, C01-05, C01-12 |
| AC-F01-6 | C01-13 |
| AC-F01-7 | C01-11 |

XF-01, XF-02 e XF-03 (F01 como provedora) estão mapeados nos contratos de F02, F03 e F04.
