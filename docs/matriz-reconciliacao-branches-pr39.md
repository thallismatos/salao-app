# Matriz de reconciliação das branches — PR #39

Data da inspeção: 2026-12-30  
Branch-alvo: `integracao/unificacao-auditoria-2026-12`  
Head inspecionado: `9bf07d0c45e7daf3f685c219b2605c71c5e4d4ab`

## Método e limites

A matriz cruza o diff de cada branch contra o head da PR #39. O compare de GitHub indica divergência e arquivos tocados; **isso não prova por si só ausência funcional** (o código pode ter sido portado/adaptado por outro commit). Por isso os estados “parcial / verificar” são deliberados. Não se descartou código apenas por diferença de histórico. Cada port deve ser validado por leitura de diff e testes dirigidos.

## Matriz

| Branch | Áreas/deltas identificados | Classificação inicial | Decisão / próximo passo |
|---|---|---|---|
| `audit/admin-sqlite-hardening` | workflow CI, documentação SQLite, package, testes admin/domain/store/financeiro | Parcial / verificar | Comparar scripts admin, configuração de CI e testes com recuperação migrada; preservar regressões únicas. |
| `auditoria/pagamento-divida-tecnica` | sincronização, estado/db/domain, views, store e extensa suíte de testes | Parcial / potencialmente redundante com integração histórica | Não cherry-pick em bloco; mapear casos de teste e regras por comportamento para evitar regressão/duplicação. |
| `ci/node-22-26-matrix` | workflow CI | Incorporado em princípio | PR #39 reportada com matriz Node 22/26; confirmar conteúdo atual do workflow e execução no head novo. |
| `docs/auditoria-documentacao-meu-salao` | README, SECURITY, LICENSE, env example e docs de segurança/políticas/conformidade/publicação | Parcial / verificar | Consolidar apenas melhorias/documentos ainda ausentes; resolver conteúdo licenciamento antes de descartar. |
| `fix/deploy-healthcheck-node-docs` | docker-compose, guia publicação, teste publicação | Parcial / verificar | Conferir healthcheck e compatibilidade do compose; integrar se diferir funcionalmente. |
| `fix/integridade-dados` | regras domínio/DB, views e store, testes E2E/domain/recibo | Parcial / verificar | Revisar concorrência transacional, histórico de pacotes, IDs append-only e canonicalização; testes são gate. |
| `fix/p1-migracoes-seguras` | store + teste agenda | Parcial / verificar | Comparar migração P1 com versão atual e port somente se regra/teste exclusivo. |
| `fix/sqlite-migration-recovery` | admin CLI, store, CI, docs e testes de recuperação | Parcial / verificar (alta prioridade) | Revisar checkpoint WAL/restore, transações e recuperação; integrar proteção que não exista e cobrir regressões. |
| `fix/ui-audit-2026-12` | stylesheet | Delta aparentemente ausente | Avaliar visualmente/testar CSS; portar alterações não regressivas se a auditoria de UI ainda for válida. |
| `integration/pr-13-14-15-16` | arquivos funcionais e testes em larga escala | Histórico integrado / potencialmente redundante | Não importar em bloco; identificar casos/regras que ainda não estejam presentes na PR #39. |
| `perf/benchmark-baseline` | workflow de benchmark e script | Delta aparentemente ausente | Revisar metodologia e custo; incluir como workflow não bloqueante se baseline reproduzível e útil. |
| `refactor/auditoria-arquitetural-fixes` | publicação, views, store, teste arquitetural | Parcial / verificar | Portar apenas correções arquiteturais pontuais que não estejam absorvidas pelo refactor da PR #39. |
| `refactor/desacoplamento-dependencias` | domain shared, módulos, views, serviços, SW e verificador de ciclos | Majoritariamente incorporado/adaptado; delta restante por verificar | A PR #39 contém a divisão em `public/shared/domain/*` e script de ciclos; comparar imports/serviços e não duplicar módulos. |
| `security/auditoria-integral-2026-12` | workflow de auditoria integral | Delta aparentemente ausente | Inspecionar workflow, permissions e secrets; habilitar apenas com mínimo privilégio e CI válida. |
| `test/cobertura-risco` | CI, package e testes admin/domain/security/store/financeiro | Parcial / verificar | Identificar testes únicos e thresholds; manter os que cobrem risco sem duplicar assertions. |
| `test/migracoes-sqlite-regressao` | CI, package e suite dedicada de migrações SQLite | Delta aparentemente ausente | Revisar suite; integrar testes úteis ao pipeline após compatibilidade com a estrutura de migrações atual. |
| `refactor/arquitetura-incremental` | base da PR #37 | Base já ancestral da PR #39 | Não cherry-pick; a PR #39 parte do head da PR #37. |
| `audit/dependencies-2026-12-29` | coincide com main baseline | Incorporado como ancestral/base | Nenhuma ação adicional. |

## O que pode ser descartado

- Cherry-picks completos de branches históricas/integrações quando os mesmos comportamentos e testes já estão na PR #39: **descartar a duplicação, não o requisito**.
- Commits puramente de histórico que não acrescentam código, regra, teste ou documentação única.
- Não descartar ainda os deltas de UI, benchmark, workflow de auditoria integral ou suite de regressão de migrações; estão marcados como pendências de revisão.

## Gate para declarar reconciliação concluída

1. Inspecionar os diffs completos dos deltas listados como “verificar”, com foco primeiro em integridade, SQLite recovery/admin e testes.
2. Portar incrementalmente o conteúdo comprovadamente ausente para esta branch, sem merge/cherry-pick cego.
3. Atualizar esta matriz para “incorporado”, “duplicado descartado” ou “descartado com justificativa” com referência a commit/teste.
4. Rodar `npm ci`, `npm run check`, `npm test`, E2E Playwright e CI Node 22/26 no novo head. A CI verde do head anterior não cobre novos commits.
5. Manter PR #39 Draft e `main` sem alteração até autorização explícita de merge.

**Estado no momento da criação:** matriz de triagem inicial. Não representa certificação de que todas as branches foram semanticamente reconciliadas.
