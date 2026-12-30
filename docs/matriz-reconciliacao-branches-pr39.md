# Matriz de reconciliação das branches — PR #39

Data: 2026-12-30  
Branch candidata: `integracao/unificacao-auditoria-2026-12`  
Base: `main`  
Objetivo: uma única linha de integração, sem merges cegos nem perda de comportamento.

## Critério

Uma branch é considerada reconciliada quando seus deltas relevantes foram: (a) comprovadamente herdados pela candidata; (b) portados de forma adaptada; ou (c) deliberadamente não portados com justificativa. Igualdade de nomes de arquivos ou ancestralidade não prova equivalência semântica.

## Matriz final de triagem

| Branch | Resultado da reconciliação | Decisão |
|---|---|---|
| `audit/admin-sqlite-hardening` | Portados `tests/admin.test.mjs` e a documentação de recuperação SQLite; os cenários de CLI já existentes foram preservados em `tests/admin-cli.test.mjs`. | **Reconciliada por port seletivo** |
| `audit/dependencies-2026-12-29` | Compare com `main` sem arquivos alterados nem commits exclusivos. | **Duplicada da base; não integrar** |
| `auditoria/pagamento-divida-tecnica` | Compartilha praticamente todo o histórico de `integration/pr-13-14-15-16`; o delta E2E exclusivo foi portado para `tests/e2e2.mjs`. | **Reconciliada; não integrar em bloco** |
| `ci/node-22-26-matrix` | Matriz Node 22/26 já existe no workflow da candidata. | **Já incorporada** |
| `docs/auditoria-documentacao-meu-salao` | Portado inventário de licenças para `docs/licencas.md`; documentação de segurança/README/env já presente na base candidata. `LICENSE` não foi sobrescrito porque a branch troca o titular placeholder por nome civil, decisão de titularidade que deve ser confirmada. | **Parcial; titularidade pendente** |
| `fix/deploy-healthcheck-node-docs` | Healthcheck/ordenação do Caddy já presentes no Compose; portados testes de publicação e melhorias no guia de backup/Node. | **Reconciliada por port seletivo** |
| `fix/integridade-dados` | Portadas proteções de histórico na interface, reconciliação canônica e teste de formato de ID. A implementação de persistência atual foi mantida por ter validação transacional e lote mais completa que a variante histórica. | **Reconciliada por port seletivo** |
| `fix/p1-migracoes-seguras` | Os testes e regras relevantes já estão cobertos pela implementação modular atual; a versão antiga de `server/store.js` não foi importada por bloco. | **Redundante no código; manter testes da candidata** |
| `fix/sqlite-migration-recovery` | Portados testes de migração e documentação; checkpoint WAL, rollback e recuperação já existem na candidata. Corrigida a ordem do busy timeout/WAL. | **Reconciliada por port seletivo** |
| `fix/ui-audit-2026-12` | Portados ajustes de foco de teclado e grids responsivos em `public/src/styles.css`. | **Incorporada** |
| `integracao/unificacao-auditoria-2026-12` | Branch de trabalho única da PR #39; contém a base arquitetural e os ports descritos nesta matriz. | **Candidata principal** |
| `integration/pr-13-14-15-16` | Portados: aplicação de registros canônicos no IndexedDB, estado de rejeições, descarte explícito de pendência rejeitada, histórico/estorno de consumo e bloqueio de edição destrutiva de atendimento. Não importar o restante em bloco. | **Reconciliada por port seletivo** |
| `perf/benchmark-baseline` | Portados script e workflow de benchmark SQLite; execução da baseline concluiu com sucesso e publicou artefato. | **Incorporada** |
| `refactor/arquitetura-incremental` | É ancestral da candidata; não há razão para cherry-pick/merge adicional. | **Já incorporada como ancestral** |
| `refactor/auditoria-arquitetural-fixes` | Ajustes de agenda/espera e teste arquitetural já presentes na candidata ou superados pela implementação atual. | **Redundante após comparação** |
| `refactor/desacoplamento-dependencias` | Extração de domínio compartilhado e verificações de ciclos já incorporadas/adaptadas na candidata. A variante histórica não deve ser mesclada integralmente. | **Já incorporada/adaptada** |
| `security/auditoria-integral-2026-12` | Portado workflow de npm audit e Gitleaks com permissões de leitura. Gitleaks não encontrou segredos no intervalo examinado. | **Incorporada** |
| `test/cobertura-risco` | Cenários exclusivos de administração foram portados; testes de risco já presentes foram preservados. | **Reconciliada por port seletivo** |
| `test/migracoes-sqlite-regressao` | Portada suíte dedicada `tests/migracoes-sqlite.test.mjs` e incluída em `npm test`, cobertura e CI. | **Incorporada** |

## Alterações funcionais e de segurança portadas

- `server/store.js`: `busy_timeout` é configurado antes de solicitar WAL; idempotência canônica agora cobre `estornosPacote`, devolvendo o registro canônico em reenvio idêntico e recusando colisões de conteúdo.
- `public/src/db.js`: aplicação de registros canônicos e confirmação explícita de eventos aceitos; registros canônicos são aplicados mesmo quando vêm fora da página `mudancas`; descarte restrito a registros locais ainda sujos.
- `public/src/sync.js`: estado de rejeições por sessão e integração da resposta canônica do servidor.
- `public/shared/domain/clientes.js`: estorno pendente não altera o saldo confirmado do pacote.
- `public/src/views/clientes.js`: histórico de consumo, correção com motivo, descarte de correção rejeitada e proteção de histórico de cliente/pacote.
- `public/src/views/atender.js`: campos financeiros e de serviço protegidos quando há recebimento, consumo de pacote ou vínculo de agenda.
- Testes adicionais: `tests/admin.test.mjs`, `tests/migracoes-sqlite.test.mjs`, `tests/e2e2.mjs` (inclui replay idempotente com revisão já atualizada), `tests/domain.test.mjs`, `tests/recibo-total.test.mjs` e `tests/publicacao.test.mjs`.

## Segurança de dependências

A execução de auditoria encontrou uma vulnerabilidade moderada em `minimatch@11.0.23`, dependência transitiva de desenvolvimento de `@eslint/config-array` e ESLint. `npm audit --omit=dev` reportou zero vulnerabilidades de produção. A correção publicada começa em `minimatch@11.0.25`; o lockfile ainda precisa ser atualizado e novamente validado com `npm ci`/audit. Referência: GHSA-p9q2-3w37-w9wr / CVE-2026-162207.

## Estado de validação

- Benchmark SQLite: sucesso, 50 mil registros; artefato publicado pelo workflow.
- Gitleaks: sucesso, nenhum segredo detectado no intervalo examinado.
- Auditoria npm: 1 moderada no conjunto completo (dev); 0 em produção.
- Gitleaks: nenhum segredo encontrado em 30 commits / aproximadamente 189 KB examinados.
- Node 22 e Node 26: `npm ci`, verificação arquitetural, testes completos com cobertura e grupos isolados aprovados.
- Playwright: todos os fluxos E2E aprovados em Node 22 e Node 26, incluindo estorno de pacote, replay canônico e atendimento imediato.
- Benchmark SQLite: sucesso com 50 mil registros e artefato publicado.
- CI de push e CI de PR concluídas com sucesso no HEAD `90be097cb2c76a9206892be9ddb10e9dd7f1730e` (30/12/2026).
- Não declarar a PR pronta nem fazer merge enquanto os checks do HEAD final não estiverem verdes.

## Decisões que permanecem fora da integração automática

1. `LICENSE`: confirmar o nome legal do titular antes de substituir o placeholder.
2. Dependência transitiva `minimatch`: atualizar lockfile para versão corrigida e validar instalação limpa.
3. Banco real: nenhum teste de restauração deve usar o banco de produção; usar cópias descartáveis.
4. `main`: permanecer sem alterações até aprovação explícita da PR validada.

## Critério de conclusão

A reconciliação funcional está portada para uma única branch candidata. A unificação funcional está consolidada e validada no HEAD `90be097cb2c76a9206892be9ddb10e9dd7f1730e`: CI Node 22/26, cobertura, Playwright, migração/recuperação e benchmark passaram. A PR permanece Draft até revisão final e decisão sobre a vulnerabilidade moderada de desenvolvimento e o titular de `LICENSE`.
