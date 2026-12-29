# Inventário de trabalho existente — auditoria arquitetural

Data da coleta inicial: 2026-12-29; atualização final: 2026-12-29
Repositório: thallismatos/salao-app
Base de comparação: main em 6cde991a99ab79003859e5f161d2643f99ee8cb8
Branch deste inventário: refactor/arquitetura-incremental

## Objetivo e limites

Este documento consolida o trabalho já existente no GitHub antes de iniciar novas alterações de produção. Foram consultados os PRs abertos, seus arquivos, commits, descrições, checks publicados e as branches de refatoração relevantes. A existência de check verde confirma apenas o commit/execução indicado, não substitui revisão de código nem prova de equivalência funcional em produção.

Na coleta inicial, esta atividade foi somente leitura. Após autorização explícita para executar o plano, as alterações selecionadas foram aplicadas na branch de trabalho, sem integrar PRs nem alterar `main`. O estado final e a validação estão registrados na última seção.

## Estado geral na coleta inicial

- main permanece na referência-base acima.
- Há 7 PRs abertos: #24 a #30.
- Há uma branch de desacoplamento com 81 commits à frente de main, sem PR correspondente identificado na listagem de PRs abertos.
- PRs #26 e #28 alteram o mesmo arquivo de persistência e tratam parcialmente do mesmo problema de migração; não devem ser integrados em sequência sem consolidar o conteúdo.
- PR #26 contém correções independentes (ciclo agenda/lista de espera) junto com uma correção de migração que foi superada em profundidade por #28.
- PR #27 declara três problemas de integridade, mas o conteúdo atual cobre apenas o primeiro (IDs de estorno); não está concluído.
- PR #25 contém pendências de dados do titular/contato legal e teve execução de CI com falha seguida de execução posterior verde. Manter pendências humanas explícitas.
- A branch refactor/desacoplamento-dependencias é ampla (81 commits à frente) e não deve ser incorporada integralmente sem revisão e seleção de commits.

## Inventário dos PRs abertos na coleta inicial

### #24 — test: medir cobertura nativa da suíte Node
Branch: test/cobertura-risco
Arquivos: .github/workflows/ci.yml, package.json, tests/admin-cli.test.mjs, tests/domain.test.mjs, tests/seguranca-operacional.test.mjs, tests/store-agenda.test.mjs, tests/totais-financeiros.test.mjs.
Escopo: instrumentação de cobertura nativa, matriz Node 22/26 e testes de risco financeiro, segurança operacional, administração, backup/restauração e catálogo.
Validação declarada no PR: 201 testes aprovados em Node 22 e 26 e E2E Playwright aprovado. Checks consultados no head 456d69a7: todos os 17 check runs listados concluídos com sucesso.
Decisão: manter como candidato de integração após conferir se #30 não duplica/substitui alterações de CI e package.json. Os testes de produção são aditivos e não alteram código de produção.

### #25 — docs: corrigir achados da auditoria documental
Branch: docs/auditoria-documentacao-meu-salao
Arquivos: .env.example, README.md, docs/07-seguranca-controles-e-ameacas.md, docs/08-politicas-comerciais.md, docs/09-checklist-de-conformidade.md, docs/10-guia-de-publicacao.md, docs/12-auditoria-arquitetura-e-plano-de-refatoracao.md, docs/licencas.md.
Escopo: alinhamento documental, exemplo de ambiente e inventário de licenças.
Pendências declaradas: e-mail real para SECURITY.md e titular dos direitos autorais em LICENSE; revisão jurídica permanece pendente.
Checks consultados: houve uma execução com falha nos grupos http-e-publicacao e npm test, seguida por execução posterior com esses grupos e a suíte completa em sucesso. Não tratar os placeholders legais como resolvidos.
Decisão: integrar somente após fornecer e validar os dados do titular e contato, revisar os diffs e manter a revisão jurídica identificada como pendente.

### #26 — refactor: corrigir pontos da auditoria arquitetural
Branch: refactor/auditoria-arquitetural-fixes
Arquivos: docs/10-guia-de-publicacao.md, package.json, public/src/views/agenda.js, public/src/views/espera.js, server/store.js, tests/arquitetura-basica.test.mjs.
Escopo: quebra do ciclo ESM agenda/lista de espera por injeção de callback; tratamento de erro de migração que ignora apenas coluna duplicada; guarda arquitetural; ajuste da versão mínima do Node.
Commits: 6. Checks consultados no head c901ca52: os checks listados estão concluídos com sucesso.
Sobreposição: server/store.js e a lógica de migração sobrepõem diretamente #28. A solução de #28 é mais explícita (PRAGMA table_info) e tem regressões adicionais. A quebra do ciclo e seu teste são independentes e devem ser preservados.
Decisão: não integrar #26 inteiro. Separar/transportar a correção de ciclo e seu teste para a linha de trabalho final; não reintroduzir a implementação de migração mais simples de #26 se #28 for adotado.

### #27 — fix: integridade dos dados financeiros e pacotes
Branch: fix/integridade-dados
Arquivos: public/src/domain.js, public/src/domain/identificadores.js, public/src/views/caixa.js, tests/recibo-total.test.mjs.
Escopo efetivamente presente: geração de identificadores compactos para estornos, respeitando o limite de 40 caracteres do servidor, com teste de regressão.
O próprio corpo do PR diz que há três problemas e que os demais só serão adicionados depois da validação da primeira etapa. O head atual não comprova a conclusão dos três problemas.
Decisão: manter aberto e incompleto até inventariar os outros dois achados e suas correções/testes. Não classificar como resolvido.

### #28 — fix(db): tornar migrações de schema seguras
Branch: fix/p1-migracoes-seguras
Arquivos: server/store.js, tests/store-agenda.test.mjs.
Escopo: verificar colunas por PRAGMA table_info; preservar idempotência; testar migração de banco legado, reabertura e falha explícita de DDL inválido.
Validação declarada: npm ci, verificação de dependências, npm run check, 27 testes no grupo de sincronização/persistência, 187 testes na suíte e E2E Playwright. Checks consultados no head 8f5f5e7b: todos os 15 check runs listados concluídos com sucesso.
Decisão: candidato preferencial para a correção de migração, após revisão do diff e confirmação da compatibilidade com a base atual. Não mesclar junto com #26 sem resolver a sobreposição.

### #29 — fix(deploy): alinhar healthcheck e versão mínima do Node
Branch: fix/deploy-healthcheck-node-docs
Arquivos: docker-compose.yml, docs/10-guia-de-publicacao.md, tests/publicacao.test.mjs.
Escopo: Caddy aguardar app healthy, documentação Node 22.13+, cópia externa via rclone e testes de publicação.
Validação declarada: npm ci, verificação de dependências, check, npm test (187), E2E. A configuração efetiva do destino remoto continua dependente de credenciais, servidor e volume reais.
Decisão: candidato de integração após revisar conflito documental com #25 e verificar o ambiente real de deploy. Não declarar backup externo operacional apenas por documentação/testes.

### #30 — ci: validar compatibilidade Node 22 e 26
Branch: ci/node-22-26-matrix
Arquivos: .github/workflows/ci.yml.
Escopo: executar validação de dependências, verificações, grupos de testes, suíte e E2E em Node 22 e 26.
Validação declarada: sucesso nas duas versões. Checks consultados no head 32dcb613: todos os 28 check runs listados concluídos com sucesso.
Decisão: candidato de integração, mas comparar com #24, que também altera CI e package.json para cobertura/matriz. Consolidar em uma única mudança de workflow, sem descartar cobertura de risco.

## Branch extensa de desacoplamento

Branch: refactor/desacoplamento-dependencias
Comparação consultada: 81 commits à frente de main, 0 atrás. A lista de commits inclui múltiplas tentativas/correções para extrair domínio compartilhado, compatibilidade de imports, ciclo agenda/lista de espera, scanner de ciclos, caminhos servidos pelo PWA, serviços de persistência/sincronização e encaminhamento de dependências de telas por serviços de aplicação.

Arquivos relevantes observados:
- public/shared/domain.js e public/shared/domain/*.js: extração do domínio para uma pasta servida ao navegador.
- public/src/domain.js e public/src/domain/*.js: fachadas de compatibilidade.
- server/server.js e server/paginas-publicas.js: backend importa regras de ../public/shared/domain.js.
- public/src/servicos/persistencia.js reexporta ../db.js; public/src/servicos/sincronizacao.js reexporta ../sync.js. São fronteiras de importação, não extrações da implementação de persistência/sincronização.
- public/sw.js inclui os módulos compartilhados no precache.
- scripts/verificar-ciclos.mjs implementa detecção de ciclos e expande conservadoramente as rotas dinâmicas do app.

Riscos/observações:
1. 81 commits tornam a revisão e atribuição de regressões difícil; não fazer merge integral.
2. A camada compartilhada está em public/shared, que é servida ao navegador; o servidor importa diretamente dessa árvore pública. Isso elimina a duplicação de lógica, mas mantém o domínio acoplado ao diretório de assets públicos. Avaliar mover para shared/ na raiz exige revisão de resolução de caminhos, servidor estático, build/deploy e precache.
3. Os serviços de persistência/sincronização observados são reexports finos; não se pode afirmar que a implementação IndexedDB ou sincronização foi modularizada.
4. A mudança do service worker/precache é sensível a implantação/offline: precisa teste de atualização, cache completo e execução offline.
5. A branch contém o trabalho de quebra do ciclo, mas não foi demonstrado aqui que todos os fluxos de agenda/lista de espera e criação de cliente foram exercitados em navegador.
6. Não foi executada suíte local nesta coleta. Os checks consultados pertencem a PRs específicos, não a esta branch extensa.

Decisão: usar como fonte de alterações selecionadas e evidências, não como branch de integração. Extrair commits pequenos e necessários após comparar cada diff contra main e rodar testes no conjunto consolidado.

## Matriz de cobertura dos achados arquiteturais F-01 a F-10 na coleta inicial

| Achado | Trabalho existente | Estado após inventário |
|---|---|---|
| F-01 persistência/store concentrado e extração de validadores | Nenhum PR aberto separa de fato a implementação de server/store.js; #28 melhora migração. | Pendente; #28 resolve apenas migrações, não decomposição do store. |
| F-02 custo/escala da sincronização | Branch extensa cria fronteiras de reexportação, sem benchmark comprovado. | Pendente; medir baseline antes de otimizar. |
| F-03 domínio acoplado ao frontend | Branch extensa extrai public/shared/domain e servidor importa daí. | Parcial; funcionalmente compartilhado, fisicamente dentro de public/. Revisar e testar deploy. |
| F-04 estado global mutável | Nenhum PR aberto inventaria/controla todas as mutações de estado. | Pendente. |
| F-05 ciclo agenda/lista de espera | #26 e branch extensa quebram ciclo por injeção de callback. | Correção implementada em branches, ainda não integrada; validar E2E e escolher um único conjunto de commits. |
| F-06 server.js com muitas responsabilidades | Nenhum PR aberto divide responsabilidades principais do servidor. | Pendente. |
| F-07 domínio comum servidor/navegador | Branch extensa cria public/shared/domain e altera imports do servidor. | Parcial; precisa avaliar localização, fronteiras e compatibilidade. |
| F-08 roteamento dividido entre server.js e rotas.js | Nenhum PR aberto consolida o roteamento. | Pendente. |
| F-09 migrações SQLite sem versionamento robusto/erros ocultos | #28 melhora detecção de coluna existente e adiciona regressões; #26 contém solução sobreposta mais simples. | Parcialmente coberto por #28; revisar histórico/versionamento e idempotência total antes de declarar concluído. |
| F-10 documentação/publicação/legal | #25 e #29; #30 matriz de Node. | Parcial; pendências de titular/contato e deploy externo real permanecem. |

## Dependências e ordem de integração recomendadas na coleta inicial

1. Consolidar #24 + #30 em um workflow único, preservando cobertura e matriz Node 22/26; comparar alterações de package.json e CI.
2. Revisar #28 como fonte da migração segura. Incorporar somente a quebra do ciclo e seu teste de #26, sem duplicar a alteração de store.js.
3. Completar #27 antes de integrar correções financeiras/pacotes; identificar os outros dois problemas, testes e contratos.
4. Revisar #25 e #29 em conjunto por conflito em docs/10-guia-de-publicacao.md; obter titular/contato antes de fechar placeholders.
5. Avaliar a branch extensa por commits lógicos: domínio compartilhado; ciclo de dependências; precache/servidor estático; serviços. Não copiar seus 81 commits como bloco.
6. Só depois iniciar ARC-00/benchmark/extração de persistência e demais mudanças do plano F-01 a F-10, com baseline reproduzível e regressões definidas.

## Próximos passos bloqueados/pendentes na coleta inicial

- Revisar diffs completos e não apenas descrições dos PRs antes de qualquer integração.
- Obter os dados reais para LICENSE e SECURITY.md.
- Confirmar o estado dos três achados de integridade do PR #27.
- Rodar a suíte consolidada localmente ou em CI sobre a branch de integração, incluindo Playwright e Node 22/26.
- Medir baseline de sincronização; nenhum número de benchmark foi produzido nesta coleta.
- Fazer auditoria de módulos/imports novamente após a seleção de commits; o scanner de ciclos não substitui análise de importação dinâmica não literal.
- Não mesclar PRs automaticamente e não alterar main nesta etapa.


## Execução após o fechamento do inventário — 2026-12-29

Branch de trabalho: `refactor/arquitetura-incremental`
PR de acompanhamento: #37 — https://github.com/thallismatos/salao-app/pull/37

### Alterações realizadas na branch (não integradas à main)

1. Consolidação da CI a partir dos diffs de #24 e #30:
   - validação, grupos de testes, suíte completa com cobertura e E2E em Node 22 e 26;
   - testes de CLI administrativo adicionados ao grupo de robustez;
   - suíte completa passa a executar `npm run coverage`.
2. Incorporados testes adicionais de #24: administração/backup/restauração, catálogo e cancelamento, expiração de bloqueio, preservação de pedidos de cliente, estorno de pacote e KPIs/despesas fixas.
3. Migração de SQLite de #28 selecionada como implementação preferencial:
   - consulta `PRAGMA table_info` antes de cada `ALTER TABLE`;
   - ignora apenas colunas já existentes por verificação positiva;
   - erros inesperados de schema passam a interromper a inicialização.
4. Quebra independente do ciclo ESM de #26:
   - `espera.js` deixa de importar `agenda.js`;
   - `abrirEspera` recebe `abrirAgendamento` por injeção;
   - teste arquitetural verifica a ausência do import circular.
5. `package.json` inclui os testes administrativos e arquiteturais nas duas entradas de suíte (`test` e `coverage`).

### Limites da validação desta etapa

- A PR #37 permanece em rascunho e não foi integrada.
- A consulta de execuções de GitHub Actions para o commit de CI e para o head atual retornou lista vazia; o status combinado também não retornou checks. Portanto, não há evidência de execução dos testes nesta branch.
- A tentativa de clonar o repositório no ambiente de execução local falhou porque o ambiente não consegue resolver `github.com`. Nenhum teste local foi executado.
- Os checks verdes das PRs de origem (#24, #26 e #28) pertencem aos respectivos commits e não comprovam a integração combinada.
- Nenhuma alteração foi feita em `main`; a branch de trabalho está 14 commits à frente e 0 atrás da base consultada.
- Não declarar a etapa aprovada até executar `npm ci`, `npm run check`, `npm run coverage` e `npm run e2e` em Node 22 e 26, e revisar eventuais falhas.


### Resultado da validação consolidada — commit b8b2768

Execução GitHub Actions `ci`, run #600, evento `push`, no commit `b8b27687f65efb433dd06cd482b9bb79e7f46737`: **concluída com sucesso**.

- Dependências e integridade: Node 22 e Node 26 aprovados.
- Quatro grupos de testes (domínio/financeiro, HTTP/publicação, sincronização/persistência e robustez/API): aprovados nas duas versões.
- Suíte completa com cobertura: 204 testes aprovados, 0 falhas, em Node 22 e Node 26.
- Playwright E2E: aprovado em Node 22 e Node 26.
- Cobertura Node 22: linhas 99,16%; branches 89,15%; funções 94,27%.
- Cobertura Node 26: linhas 98,38%; branches 86,95%; funções 93,37%.

A primeira execução da combinação encontrou dois testes de migração sem os imports de `DatabaseSync` e `spawnSync`; os imports foram adicionados no commit `b8b2768`. A execução #600, feita após a correção, concluiu todos os 14 jobs com sucesso. O workflow de diagnóstico individual #118 também terminou com sucesso.

**Ressalva:** a execução #600 valida o commit acima. Esta atualização documental cria um novo commit e, portanto, exige nova execução dos checks no novo head antes de qualquer merge. A PR #37 permanece em rascunho e `main` permanece sem alterações.


### Reavaliação do PR #27 após consultar o diff completo

A conclusão inicial de que #27 continha somente o primeiro achado ficou desatualizada. O head atual `630d612e0e3515aba6f9f04d30bf86cdf12c2702` altera 13 arquivos e contém três grupos de correção:

1. **ID de estorno:** passa a usar `idEstorno()`, identificador curto independente do ID de origem e compatível com o limite de 40 caracteres do servidor; há teste com 500 gerações.
2. **Validade civil de pacotes:** adiciona `dataCivilISO`, `validadeCivilISO` e `pacoteDentroValidade`; atualiza seleção/expiração em telas e regras do domínio para considerar o último dia civil do pacote, inclusive quando há timestamp UTC.
3. **Persistência atômica:** adiciona `db.salvarLote` e grava pacote legado + contrato na mesma transação IndexedDB; teste E2E verifica rollback quando um dos registros é inválido.

Validação de origem: CI #569 e diagnóstico #111 concluídos com sucesso. Portanto, os três grupos têm implementação e testes no head atual, apesar do texto do PR ainda descrever apenas a primeira etapa.

**Não integrar o PR #27 inteiro ainda.** O diff faz `server/store.js` importar `../public/src/domain/datas.js`, criando dependência do servidor sobre a árvore de código do frontend. Também altera `server/store.js` (sobreposição com a migração #28 já selecionada) e `public/src/views/agenda.js` (sobreposição com a quebra de ciclo #26 já selecionada). A validade civil deve ser portada junto com uma fronteira de domínio compartilhada adequada, preservando a migração segura e a correção de ciclo já incorporadas à PR #37.

### Revalidação do head documental

O commit `01a0e7f680084fd25a68e95fe721dd1d8ab9a6c1` passou no workflow `ci` #618 (evento push): dependências/check, quatro grupos de teste, 204/204 testes e E2E aprovados em Node 22 e 26. O workflow de diagnóstico #124 também concluiu com sucesso. O workflow de evento pull_request #620 estava concluindo seus dois jobs E2E quando esta nota foi adicionada; a próxima atualização documental exigirá nova execução para o novo head.


## Atualização final da execução — 29/12/2026

**Branch:** `refactor/arquitetura-incremental`  
**PR de acompanhamento:** #37 — https://github.com/thallismatos/salao-app/pull/37  
**Base:** `main` em `6cde991a99ab79003859e5f161d2643f99ee8cb8`. Nenhum merge foi feito em `main`.

### Status dos PRs de origem

- **#24 e #30 — integrados seletivamente:** matriz Node 22/26, cobertura nativa, testes administrativos e de risco preservados no workflow único.
- **#25 — documentação integrada parcialmente:** README, exemplo de ambiente, SECURITY sem endereço fictício, políticas, checklist e inventário de licenças. `LICENSE` continua com o titular em aberto; nenhum nome foi presumido. Revisão jurídica permanece pendente.
- **#26 — correção de ciclo integrada:** injeção de callback entre agenda e lista de espera e teste arquitetural. A migração de schema foi obtida de #28, não da implementação sobreposta de #26.
- **#27 — correções de pacote/estorno integradas e ampliadas:** ID curto, data civil, saldo migrado, deduplicação de legado/contrato, gravação multi-loja atômica, estorno ao desfazer atendimento e rejeição de estorno duplicado ou incompatível com o consumo original.
- **#28 — migração segura integrada:** `PRAGMA table_info`, reabertura idempotente e falha explícita em DDL inesperado.
- **#29 — publicação integrada documentalmente:** Compose espera healthcheck, guia de cópia externa via rclone e teste de publicação. Docker real, credenciais remotas e restauração externa não foram executados.
- **Branch extensa `refactor/desacoplamento-dependencias` — selecionada, não incorporada em bloco:** domínio compartilhado, fachadas e fronteiras de tela foram transportados; não foram copiados os 81 commits indiscriminadamente.

### Estado técnico atual

- Domínio compartilhado em `public/shared/domain/`; fachadas de compatibilidade mantêm imports antigos.
- Servidor e navegador usam as mesmas regras puras de data e domínio.
- `public/src/servicos/persistencia.js` e `sincronizacao.js` ainda são fachadas de reexportação; não representam extração completa das implementações IndexedDB/sync.
- O scanner Tarjan percorre `public/src`, `public/shared` e `server`, resolve imports/reexports locais e imports dinâmicos literais, e expande o carregador parametrizado de telas em `app.js`. A execução validada encontrou **69 módulos e nenhum ciclo**. O scanner não é um parser AST completo; imports dinâmicos não literais fora da expansão explícita devem continuar sendo auditados.
- Migrações SQLite estão mais seguras, mas a decomposição de `server/store.js`, a redução do estado global e o benchmark de sincronização continuam pendentes.

### Validação consolidada

Commit de código validado: `e2c00f7d6358b21e30ea01fccc981f637954b000`.

- Workflow `ci` #667 (push): todos os 14 jobs aprovados.
- Workflow `ci` #668 (pull_request): todos os 14 jobs aprovados.
- Diagnóstico individual #145: concluído com sucesso.
- Suíte completa: **210 testes aprovados, 0 falhas**, Node 22 e Node 26.
- Playwright: aprovado em Node 22 e Node 26, incluindo gravação multi-loja e rollback.
- Cobertura Node 22: linhas 99,21%; branches 89,38%; funções 94,38%.
- Cobertura Node 26: linhas 98,48%; branches 87,05%; funções 93,47%.
- Verificação do grafo e comparação dos arquivos versionados: 69 módulos, 198 arestas, 0 ciclos, 0 imports dinâmicos não resolvidos.

### Pendências reais — não declarar concluído

1. Confirmar titular de direitos autorais para substituir o placeholder de `LICENSE`.
2. Configurar e testar um endereço monitorado para relatos de segurança; `SECURITY.md` não inventa contato.
3. Revisão jurídica dos textos antes de publicação.
4. Teste em Docker real, healthcheck do Compose e restauração de backup externo via rclone.
5. Concluído: grafo DOT/relatório versionados em `docs/grafo-dependencias-modulos.dot` e `.md`; JSON pode ser emitido com `node scripts/verificar-ciclos.mjs --json` ou baixado do artefato CI.
6. Medir baseline de sincronização e continuar a decomposição de store/serviços/estado.
7. Revisão independente antes de integrar na branch principal.

A PR #37 permanece em rascunho. Não fazer merge automático; a branch precisa de revisão final e de nova CI após esta atualização documental.

### Resultado do grafo completo versionado

- **69 módulos**, **198 arestas locais**, **0 componentes fortemente conexos com ciclo**.
- 1 import dinâmico literal local resolvido (`views/clientes.js → ./atender.js`).
- 1 carregador dinâmico parametrizado em `app.js`, expandido para as 23 telas permitidas.
- 0 imports dinâmicos não resolvidos; 9 specifiers externos observados (módulos nativos `node:`).
- Maiores fan-ins: `ui.js` (26), `domain.js` (25), `estado.js` (24), `servicos/persistencia.js` (18).
- Maiores fan-outs: `app.js` (29), `server.js` (13), `views/clientes.js` (12), `views/inicio.js` (10).
- DOT e relatório Markdown estão versionados; o JSON completo é gerado por `npm run grafo:modulos` e disponibilizado como artefato CI.

