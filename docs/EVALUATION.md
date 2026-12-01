# Protocolo do avaliador

O avaliador é um agente de **contexto novo** (subagente sem histórico ou outra sessão), diferente do que implementou a feature. Ele recebe só: a feature (ID), o commit a avaliar e este protocolo. Não lê conversas do implementador.

## Passos
1. Clonar o repositório numa pasta temporária vazia e fazer `git checkout <commit>` (nunca avaliar a worktree do implementador).
2. Ler `AGENTS.md`, `docs/PRD.md` (critérios da feature) e `docs/features/<Fxx>/contract.md`.
3. Subir o ambiente com porta e projeto próprios: `CATRACA_PORT=<porta livre> COMPOSE_PROJECT_NAME=catraca-eval-<fxx> npm run up`.
4. Executar **cada item** do contrato exatamente como descrito, guardando a evidência (comando + saída relevante, status HTTP, trecho de HTML/JSON). Não corrigir código; não pular item.
5. Rodar `npm run gates` quando o contrato pedir.
6. Derrubar: `CATRACA_PORT=… COMPOSE_PROJECT_NAME=… npm run down` (ou `docker compose -p catraca-eval-<fxx> down -v`).
7. Escrever o relatório **novo** em `docs/features/<Fxx>/reports/eval-<AAAAMMDD-HHMM>.md` no modelo abaixo. Nunca editar relatório existente.
8. Devolver ao orquestrador: veredito geral e lista de itens reprovados.

O orquestrador commita o relatório sem alterá-lo (um commit só) e atualiza `docs/state.json`.

## Modelo de relatório

```markdown
# Avaliação Fxx — <nome>

- Data: <ISO 8601 com fuso>
- Commit avaliado: <sha completo> (branch <nome>)
- Ferramenta: <ex. Claude Code (subagente general-purpose, contexto novo)>
- Modelo: <ex. claude-sonnet-5-5>
- Ambiente: <SO, docker version, porta usada>
- Veredito geral: APROVADO | REPROVADO (<n> de <m> itens aprovados)

## Itens

### Cxx-01 — <título curto>
- Veredito: APROVADO | REPROVADO
- Evidência:
  ```
  $ <comando>
  <saída relevante>
  ```

(... um bloco por item do contrato ...)

## Critérios do PRD
| Critério | Itens | Veredito |
|---|---|---|

## Observações
<problemas encontrados, flakiness, sugestões — sem alterar o veredito>
```
