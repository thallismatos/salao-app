# Auditoria da persistência SQLite

**Escopo original:** leitura estática de `server/store.js`, `server/server.js`, `scripts/admin.mjs` e testes de persistência existentes. A auditoria inicial não alterou esquema nem dados. As correções posteriores estão registradas na seção de acompanhamento ao final deste documento.

## Resumo executivo

A implementação já tem salvaguardas relevantes: WAL, `busy_timeout=5000`, chaves estrangeiras, transações `BEGIN IMMEDIATE` nas gravações concorrentes, `user_version` para duas migrações, `VACUUM INTO` para cópia consistente e teste de restauração com WAL pendente. Os testes existentes também exercitam concorrência e restauração.

**Não recomendo uma migração de esquema ou alteração de persistência neste momento.** Há pontos de robustez que devem ser tratados antes de uma mudança estrutural.

## Achados priorizados

### P1 — Erros de DDL podem ser confundidos com coluna já existente

**Evidência:** `server/store.js:88-98`.

O laço executa nove `ALTER TABLE ... ADD COLUMN` e captura qualquer exceção com `catch { /* coluna já existe */ }`. A mensagem não é verificada. Portanto, erros diferentes de coluna duplicada — por exemplo, falha de I/O, banco somente leitura ou bloqueio — também são ignorados. O processo pode continuar com esquema incompleto e falhar mais tarde em uma consulta menos relacionada.

**Recomendação:** aceitar somente o erro específico de coluna duplicada; propagar todos os demais. Migrar essas alterações para etapas versionadas e transacionais.

### P1 — Migrações de privacidade executam escritas fora de uma transação única

**Evidência:** `server/store.js:143-153`.

A limpeza de lápides, a conversão de registros para texto cifrado e a conversão de tokens antigos para hash são feitas em comandos separados, sem uma transação envolvendo a etapa inteira. As operações são em grande parte idempotentes e podem ser repetidas na inicialização, o que reduz o risco de recuperação; ainda assim, uma falha no meio deixa uma migração parcialmente aplicada até a próxima inicialização. Com a chave errada ou dados corrompidos, a leitura/decifragem também pode interromper o processo após parte das linhas já ter sido atualizada.

**Recomendação:** envolver cada migração lógica em `BEGIN IMMEDIATE`/ `COMMIT`/ `ROLLBACK`, com identificador de versão/estado e teste que simule falha no meio e reabertura. Não alterar isso sem uma cópia validada do banco real.

### P1 — Backup e restauração são operações operacionais sensíveis

**Evidência:** `server/store.js:687-688`; `scripts/admin.mjs` nos comandos `backup` e `restaurar`; `tests/estabilizacao.test.mjs` no teste de restauração com WAL.

O backup usa `VACUUM INTO`, abordagem apropriada para obter uma cópia consistente do SQLite. A restauração verifica integridade e tabelas mínimas, tenta preservar o banco atual e impede restaurar quando o banco está ocupado. O teste existente confirma cenário com WAL pendente e preservação da revisão.

**Risco residual:** o procedimento envolve várias operações de arquivo (cópia, remoção de sidecars, rename e ajuste de revisão), não uma troca atômica única. Uma interrupção do processo durante a janela de substituição merece teste dedicado de recuperação. A cópia de segurança também precisa estar fora do volume/host de produção para proteger contra perda do servidor.

**Recomendação:** antes de automatizar restauração em produção, testar interrupção em cada etapa em ambiente descartável, manter backup externo e documentar parada do servidor, validação e retorno ao arquivo anterior.

### P2 — Versão do esquema está parcialmente centralizada

**Evidência:** `server/store.js:88-99` e `server/store.js:126-141`.

O `PRAGMA user_version` controla atualmente as etapas 1 e 2, mas várias alterações de coluna e índices são aplicadas fora desse fluxo. Isso dificulta saber, apenas pela versão, quais transformações foram concluídas e quais ainda são executadas em toda inicialização.

**Recomendação:** consolidar futuras mudanças em migrações numeradas, com pré-condições, pós-condições e execução transacional. Primeiro mapear os bancos legados que precisam ser suportados.

### P2 — Concorrência e bloqueio precisam continuar sendo testados sob carga

**Evidência:** `server/store.js:36-38`, `server/store.js:600-660` e testes `tests/multiprocesso.test.mjs`, `tests/store-agenda.test.mjs`.

WAL, timeout de bloqueio e transações imediatas são escolhas coerentes para múltiplos processos. Porém, `DatabaseSync` executa operações síncronas no event loop. A suíte atual valida cenários funcionais de concorrência, mas não demonstra limite de latência ou comportamento com volume elevado de escritores.

**Recomendação:** acrescentar teste de estresse com múltiplos processos, duração, taxa de erro, latência p95/p99 e verificação final de integridade. Não aumentar timeouts sem medir.

## Salvaguardas já identificadas

- `PRAGMA journal_mode = WAL`, `busy_timeout = 5000` e `foreign_keys = ON`: `server/store.js:35-38`.
- Migrações `user_version` com transação e rollback: `server/store.js:126-141`.
- Gravações de sincronização e servidor protegidas por transações: `server/store.js` (fluxo de sincronização) e `server/store.js:648-660`.
- Cópia consistente por `VACUUM INTO`: `server/store.js:687-688`.
- Teste de restauração com WAL pendente, banco ocupado e revisão monotônica: `tests/estabilizacao.test.mjs`.
- Testes de múltiplos processos: `tests/multiprocesso.test.mjs`.

## Conclusão e critério para liberar futura alteração

A compatibilidade automatizada com Node 22 e 26 está aprovada na matriz do PR de cobertura. Isso não substitui testes de migração sobre cópias representativas de bancos antigos.

Antes de alterar a persistência:
1. Corrigir a captura genérica de erros dos `ALTER TABLE`.
2. Tornar as migrações de privacidade transacionais e testáveis contra interrupção.
3. Criar testes de falha/interrupção do fluxo de restauração.
4. Executar teste de estresse multiprocesso e validar `PRAGMA integrity_check`.
5. Confirmar a versão real do Node no host do backend e a política de backup externo.

**Estado da auditoria inicial:** somente leitura. Nenhuma migração foi executada contra dados reais e nenhum banco de produção foi aberto ou alterado.


## Acompanhamento das correções — PR #38

**Implementado na branch `fix/sqlite-migration-recovery`:**

- **DDL incremental:** os nove `ALTER TABLE` agora são executados em uma transação `BEGIN IMMEDIATE`. Somente a mensagem específica `duplicate column name` é tratada como idempotência; qualquer outro erro provoca rollback e interrompe a inicialização.
- **Migração de privacidade:** limpeza de lápides, cifragem de registros e conversão de tokens para hash agora compartilham uma transação. Uma falha em qualquer linha reverte todas as alterações dessa etapa.
- **TOTP legado:** a migração já era transacional; foram adicionados testes de falha na segunda linha para demonstrar o rollback integral.
- **Restauração:** antes da cópia de segurança do banco ativo e da substituição do arquivo, o comando exige checkpoint WAL completo. Se houver bloqueio ou checkpoint incompleto, a restauração aborta antes de remover os sidecars.

**Testes de recuperação adicionados:** `tests/migracao-recuperacao.test.mjs`, incluído em `npm test` e `npm run coverage`. Os testes injetam erros SQLite via triggers e comparam os valores persistidos antes/depois para detectar migração parcial.

**Ainda pendente:** CI do PR #38 (Node 22, Node 26, Playwright e suítes segmentadas); teste de estresse multiprocesso com p95/p99; teste explícito de interrupção do processo em cada etapa de restauração; confirmação do runtime Node e da cópia externa de backup no host real. Até essas verificações passarem, não executar migração nem restauração em produção.

## Estado consolidado — PR #39

A revisão desta branch confirma que os dois primeiros achados P1 foram tratados na implementação consolidada:

- **DDL incremental:** `server/store.js` consulta `PRAGMA table_info` antes de adicionar colunas e não captura indiscriminadamente erros de DDL.
- **Migração de privacidade:** limpeza de lápides, cifragem e hashes estão agrupados em transação com rollback; os testes de recuperação verificam falhas simuladas.
- **Restauração:** `scripts/admin.mjs` exige checkpoint WAL completo antes de substituir o banco ativo.
- **Inicialização concorrente:** o `busy_timeout` é configurado antes de `PRAGMA journal_mode = WAL`, reduzindo a disputa de lock entre processos que abrem o banco ao mesmo tempo.
- **Idempotência append-only:** a validação canônica também cobre `estornosPacote`; reenvio idêntico retorna o registro canônico e colisão com conteúdo diferente é recusada.

**Testes incluídos na consolidação:** `tests/migracao-recuperacao.test.mjs`, `tests/migracoes-sqlite.test.mjs`, `tests/admin-cli.test.mjs`, `tests/admin.test.mjs`, `tests/store-agenda.test.mjs` e `tests/multiprocesso.test.mjs`.

**Validação final concluída no HEAD `90be097cb2c76a9206892be9ddb10e9dd7f1730e` (30/12/2026):** CI de push e de PR passou em Node 22 e 26; `npm ci`, `npm run check`, suíte completa com cobertura, grupos isolados e Playwright E2E passaram. O teste multiprocesso SQLite passou em Node 22 e 26 após configurar `busy_timeout` antes de `journal_mode=WAL`. Benchmark de 50 mil registros e Gitleaks também passaram. A auditoria npm reporta uma vulnerabilidade moderada somente no conjunto de desenvolvimento (`minimatch@11.0.23`); `npm audit --omit=dev` reporta zero vulnerabilidades.

**Limite operacional:** este documento não afirma que um banco de produção foi aberto, migrado, restaurado ou testado. A validação de recuperação deve continuar sendo feita em cópias descartáveis antes de qualquer operação no banco real.