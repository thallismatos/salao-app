# Auditoria de arquitetura e plano de refatoração

**Projeto auditado:** Meu Salão / Salão App  
**Versão de referência inicial:** 4.1.0  
**Versão mais recente registrada neste histórico:** 4.2.0  
**Data da auditoria inicial:** 18/12/2026  

> Este arquivo preserva o histórico das auditorias e entregas. As observações de cada etapa descrevem o estado daquele momento e não devem ser tratadas automaticamente como pendências atuais. Consulte a seção “Estado atual registrado” para riscos e pendências ainda documentados.

## 1. Escopo e limites

Esta etapa estabelece uma linha de base técnica e registra a ordem segura de evolução. Não moveu módulos nem alterou regras de negócio. A divisão física dos arquivos deve ocorrer em etapas pequenas, com testes entre cada extração, porque os módulos atuais possuem dependências cruzadas.

Foram inspecionados a árvore de arquivos, os módulos ES, os scripts, o workflow de CI, os testes e os arquivos de configuração. A suíte automatizada principal foi executada localmente.

## Estado atual registrado

Esta síntese reflete os riscos e pendências descritos na entrega 20 (versão 4.2.0), registrada neste documento. Não substitui uma nova auditoria do código, da implantação e dos testes.

| Item | Estado documentado | Evidência / ação para revalidar |
|---|---|---|
| Revisão independente de segurança | Pendente | Realizar teste de invasão por terceiro e registrar escopo, data e achados |
| Testes em aparelho físico | Pendente | Executar o roteiro `docs/11-roteiro-de-teste-no-celular.md` em aparelhos reais |
| Carga e Docker real | Pendente no histórico | Executar testes em ambiente representativo de produção |
| Revisão jurídica dos textos | Pendente do titular | Obter revisão profissional e registrar versão/data |
| Contato de segurança e titular da licença | Pendente de preenchimento | Completar `SECURITY.md` e `LICENSE` com dados reais |
| Dados locais sem criptografia, limites em memória e ausência de rotação automática da chave | Riscos conhecidos documentados | Reavaliar impacto e mitigação antes de alterar arquitetura |

Atualize esta tabela somente após verificar a implementação e registrar evidência recente. Os detalhes históricos permanecem nas entregas abaixo.

## 2. Arquitetura encontrada

| Camada | Local | Responsabilidade observada |
|---|---|---|
| Interface | `public/index.html`, `public/src/views/` | Telas e fluxos da aplicação |
| Composição da aplicação | `public/src/app.js` | Inicialização, navegação e composição das telas |
| Estado | `public/src/estado.js` | Estado em memória e carregamento de dados |
| Domínio | `public/src/domain.js` | Regras de agenda, clientes, financeiro, estoque, pacotes e mensagens |
| Persistência local | `public/src/db.js` | IndexedDB e fila de alterações locais |
| Sincronização | `public/src/sync.js` | Comunicação e aplicação de alterações remotas |
| API/servidor | `server/server.js` | HTTP, rotas, autenticação e fluxos da API |
| Persistência do servidor | `server/store.js` | SQLite, isolamento por conta e persistência |
| Segurança | `server/auth.js`, `server/cripto.js`, `server/totp.js` | Senhas, tokens, criptografia e 2FA |
| Privacidade | `server/legal.js`, `docs/` | Páginas e documentação de privacidade/conformidade |
| Qualidade | `tests/`, `.github/workflows/` | Testes automatizados e CI |

## 3. Concentração de responsabilidades

Os maiores arquivos por número de linhas nesta versão são:

| Arquivo | Linhas | Observação |
|---|---:|---|
| `public/src/domain.js` | 845 | Concentra muitos contextos do domínio |
| `server/server.js` | 709 | Concentra inicialização HTTP e múltiplos grupos de rotas/fluxos |
| `public/src/views/agenda.js` | 368 | Tela com fluxo de agenda relativamente extenso |
| `public/src/publico.js` | 306 | Fluxo público com várias responsabilidades de interface |
| `server/store.js` | 266 | Persistência central; precisa permanecer coesa, mas com contratos claros |

O tamanho, isoladamente, não prova baixa qualidade. É um sinal para revisar coesão, acoplamento, complexidade e testabilidade antes de extrair módulos.

## 4. Riscos e oportunidades prioritários

### Prioridade alta

1. **Domínio concentrado:** separar gradualmente regras por contexto (agenda, clientes, financeiro, estoque, fidelidade, pacotes e relatórios), mantendo uma fachada de compatibilidade durante a migração.
2. **Servidor concentrado:** extrair rotas, controladores e serviços por contexto, sem mudar contratos HTTP na primeira etapa.
3. **Sincronização:** especificar e testar concorrência, conflitos, exclusões, repetição segura e recuperação após interrupção de rede antes de mudar o algoritmo.
4. **Persistência e migrações:** documentar o formato dos registros e criar migrações versionadas antes de qualquer mudança de schema.
5. **Segurança local:** revisar dados sensíveis no IndexedDB, ciclo de vida de sessão e estratégia de chaves em dispositivos compartilhados.

### Prioridade média

1. Definir convenções de nomes, erros e validações.
2. Documentar contratos dos módulos e da API.
3. Avaliar componentes reutilizáveis de interface após identificar duplicações concretas.
4. Adicionar verificação estática progressiva (lint/format/type-check) sem impor uma migração tecnológica ampla.
5. Expandir testes de integração e navegador para cobrir fluxos críticos.

## 5. Ordem recomendada de refatoração

1. **Linha de base:** manter testes existentes, adicionar verificação de sintaxe e registrar contratos atuais.
2. **Domínio:** extrair funções puras por contexto em módulos pequenos; preservar `domain.js` temporariamente como fachada de reexportação para não quebrar imports existentes.
3. **Backend:** separar rotas/controladores/serviços/repositórios por contexto; manter caminhos, payloads e códigos HTTP compatíveis.
4. **Frontend:** separar composição, estado, serviços de dados e componentes; migrar uma tela por vez.
5. **Sincronização:** especificar invariantes e casos de conflito; implementar mudanças apenas com testes de regressão e cenários multi-dispositivo.
6. **Segurança e operação:** revisar armazenamento local, logs, backups, restauração, retenção e configuração de produção.
7. **Validação final:** suíte unitária, integração, E2E, testes offline/online, migração e checklist de publicação.

## 6. Linha de base de testes

Na máquina de auditoria, com Node.js v22.16.0:

- `npm test`: **84 testes aprovados, 0 falhas**.
- Testes E2E: não executados nesta etapa. O script E2E importa Playwright de um caminho absoluto (`/opt/npm-tools/node_modules/playwright/index.mjs`), que não é uma dependência declarada no `package.json`; isso reduz a portabilidade do teste.
- Testes em aparelhos físicos e testes de carga: não executados.

A aprovação da suíte atual não comprova ausência de defeitos nem cobre todos os cenários de concorrência e operação real.

## 7. Verificação de sintaxe adicionada

Foi adicionado `npm run check`, implementado com APIs nativas do Node.js. O script percorre os arquivos `.js`, `.mjs` e `.cjs` do repositório (ignorando `.git`, `node_modules`, `dist` e `coverage`) e executa `node --check` em cada arquivo.

O workflow de CI agora executa essa verificação antes da suíte de testes. Isso é uma proteção inicial, não substitui ESLint, Prettier, análise de tipos ou testes de comportamento.

## 8. Decisões deliberadas nesta etapa

- Nenhum arquivo de produção foi movido ou renomeado.
- Nenhum contrato da API foi alterado.
- Nenhum schema ou dado persistido foi modificado.
- Nenhuma dependência externa foi adicionada.
- A refatoração estrutural começará somente depois de preservar os contratos atuais com testes.

## Entrega 2 — primeira extração do domínio

- Criados `public/src/domain/datas.js`, `formatacao.js` e `identificadores.js`.
- `public/src/domain.js` permanece como fachada de compatibilidade: os imports existentes continuam funcionando.
- Extraídas funções puras de datas/calendário, formatação/normalização e geração de identificadores.
- Criado `tests/domain-modulos.test.mjs` para validar os novos módulos diretamente.
- A extração não altera regras de negócio nem o formato dos dados persistidos.
- Validação após a extração: `npm run check` e suíte de testes concluídas sem falhas.

Próximo recorte recomendado: separar as regras de agenda e disponibilidade em um módulo próprio, mantendo `domain.js` como fachada até a migração completa dos consumidores.


## Entrega 3 — extração das regras centrais de agenda

Foi criado `public/src/domain/agenda.js` para concentrar conversão de horários, ordenação diária, detecção de conflitos, bloqueios, feriados nacionais, próximo agendamento, rótulos relativos e cálculo de minutos até um horário. `public/src/domain.js` continua como fachada de compatibilidade e reexporta essas funções, preservando os imports existentes na interface e no servidor.

A extração não altera regras de negócio. Foram adicionados testes diretos do novo módulo; calendário mensal, comissões e regras de agendamento online permanecem no domínio principal nesta etapa, pois têm dependências compartilhadas que serão tratadas em recortes próprios.

## Entrega 4 — extração de clientes e fidelização

Foi criado `public/src/domain/clientes.js` para concentrar regras puras de fidelidade, saldo de crédito/cashback, validação e cálculo de aniversários, consentimento para mensagens, pedidos em aberto e pacotes de sessões. `public/src/domain.js` continua reexportando essas funções como fachada de compatibilidade. Indicadores mais abrangentes da ficha da cliente e mensagens que dependem da configuração geral do salão permanecem no domínio principal para evitar dependências circulares nesta etapa.

Foram adicionados testes diretos para fidelidade, cashback, consentimento, aniversários e pacotes. Validação desta entrega: `npm run check` verificou 55 arquivos JavaScript e `npm test` concluiu 91 testes sem falhas. Testes E2E e em dispositivos físicos não foram executados.

## Entrega 5 — extração de estoque, produtos e custos

Foi criado `public/src/domain/estoque.js` para concentrar as regras puras de ficha técnica/consumo por serviço, cálculo de saldo de estoque após contagens, consumo de atendimentos e vendas, alertas de estoque mínimo, custo do consumo, normalização de itens de comanda (incluindo registros antigos) e lucro por serviço.

`public/src/domain.js` permanece como fachada e reexporta `consumoDoServico`, `estoqueAtual`, `estoqueBaixo`, `custoDoConsumo`, `itensDe` e `lucroPorServico`, preservando os imports existentes. As funções que agregam esses dados ao resumo financeiro e aos relatórios permanecem no módulo principal nesta etapa, evitando misturar regras de estoque com agregações de períodos.

Foram adicionados testes diretos do novo módulo para ficha técnica, saldo e alerta de reposição, custos, compatibilidade com registros antigos e lucro por serviço. Validação desta entrega: `npm run check` verificou 56 arquivos JavaScript e `npm test` concluiu 93 testes, com 0 falhas. Testes E2E e em dispositivos físicos não foram executados.

## Entrega 6 — extração de financeiro e relatórios financeiros

Foi criado `public/src/domain/financeiro.js` para concentrar cálculos de comissão por profissional, resumo mensal, série histórica, projeção de receita, taxa recente de faltas, situação de gift cards, contas a receber/fiado, fechamento diário de caixa e exportação CSV para contabilidade. `public/src/domain.js` continua como fachada de compatibilidade e reexporta as funções extraídas, mantendo os consumidores existentes.

As agregações de relatório que também dependem de agenda, clientes e indicadores operacionais (`relatorioMes` e `kpisNegocio`) permanecem no domínio principal nesta etapa; elas utilizam o novo módulo financeiro por meio da fachada. Isso evita criar dependências circulares entre os módulos.

Foram adicionados testes diretos para comissão, resumo mensal, série histórica, gift card, projeção, taxa de faltas, fiado, caixa diário e proteção contra fórmulas em CSV. Validação desta entrega: `npm run check` verificou 57 arquivos JavaScript válidos e `npm test` concluiu 96 testes, com 0 falhas. Testes E2E e em dispositivos físicos não foram executados.

## Entrega 7 — primeira separação estrutural do backend

- Criado `server/http.js` para centralizar `ErroHttp`, tipos MIME, cabeçalhos de segurança, respostas JSON/HTTP e leitura limitada de corpos JSON.
- Criado `server/estaticos.js` como controller/fábrica do tratamento de arquivos estáticos e páginas legais.
- `server/server.js` passou a consumir esses módulos, mantendo a composição do servidor, a API e os contratos HTTP existentes.
- Criados testes unitários para as primitivas HTTP; os testes de integração existentes continuam cobrindo páginas estáticas, rotas públicas, limites de corpo, autenticação e API.
- Nenhuma rota, payload, status HTTP, schema SQLite ou regra de negócio foi intencionalmente alterada.
- Próximo passo: separar os grupos de rotas autenticadas e públicas em controllers por contexto, injetando dependências explicitamente e preservando os testes de contrato.

## Entrega 8 — infraestrutura inicial de roteamento da API

- Criado `server/rotas.js`, um roteador pequeno sem dependências externas, com registro por método HTTP, caminho exato ou expressão regular, passagem de parâmetros e propagação de erros dos handlers.
- Integradas ao novo roteador as rotas `GET /api/saude` e `GET /api/eu`; as demais rotas continuam no fluxo legado de `server/server.js`, sem mudança de contrato.
- Criados `tests/rotas.test.mjs` com cobertura para correspondência de método/caminho, parâmetros regex, validação de registro e propagação de erros.
- O roteador é uma etapa de infraestrutura: ainda não representa a extração completa dos controllers de autenticação, equipe, sincronização e endpoints públicos.
- Validação desta entrega: `npm test` concluiu 103 testes, com 0 falhas; `npm run check` verificou 62 arquivos JavaScript válidos.
- Testes E2E, navegador, carga e dispositivos físicos não foram executados nesta entrega.
- Próximo passo: migrar um grupo de rotas por vez para módulos próprios, começando por autenticação e equipe, com testes de contrato antes/depois.

## Entrega 9 — extração das rotas de autenticação e equipe

- Criado `server/contas-equipe.js`, que concentra o tratamento dos endpoints de cadastro, login, logout, recuperação e troca de senha, encerramento de sessões, código de recuperação, aceite legal, auditoria, exclusão de conta, métricas protegidas, segundo fator (TOTP) e gerenciamento de funcionárias.
- `server/server.js` agora injeta explicitamente as dependências do banco, autenticação, validação, limites de uso, auditoria e respostas HTTP no handler extraído. O arquivo principal mantém a composição do servidor, o roteamento global e os demais contextos da API.
- Os caminhos, métodos, formatos de payload, códigos HTTP, regras de autorização da dona e funcionária, limites de tentativas, auditoria e comportamento de sessão foram preservados; nenhuma migração de banco ou dependência externa foi adicionada.
- A extração é estrutural: os handlers continuam usando as mesmas funções e regras de negócio existentes. A suíte de integração cobre cadastro, login, bloqueio, recuperação, troca de senha, sessão, 2FA, permissões da equipe, redefinição de senha de funcionária e exclusão da conta.
- Validação desta entrega: `npm test` concluiu 103 testes, com 0 falhas; `npm run check` verificou 63 arquivos JavaScript válidos.
- Testes E2E em navegador, carga, sincronização multi-dispositivo e testes em aparelhos físicos não foram executados nesta entrega.
- Próximo passo recomendado: extrair sincronização e endpoints públicos em módulos próprios, depois revisar autorização centralizada, erros e limites por rota. A separação futura de `contas-equipe.js` em controllers menores pode ser feita quando os contratos estiverem estáveis e os testes específicos de cada grupo estiverem isolados.

## Entrega 10 — extração do controller de sincronização

- Criado `server/sincronizacao.js` para concentrar o endpoint autenticado `POST /api/sync`: autenticação, limite de requisições, validação do cursor e da lista de mudanças, expiração de pedidos pendentes, chamada ao mecanismo de persistência/sincronização e auditoria das ações.
- `server/server.js` injeta explicitamente banco, autenticação, limitador, leitura do corpo, erro HTTP, expiração de pedidos, permissões da funcionária, mascaramento de IP e resposta JSON. O controller devolve `false` para rotas que não atende e `true` após tratar a sincronização.
- A lógica de revisão, resolução de conflitos, validação detalhada dos registros, isolamento por conta, paginação e persistência continua no `banco.sincronizar` (`server/store.js`). Esta etapa não altera algoritmo de conflito, schema, payloads, status HTTP ou permissões; apenas separa o limite HTTP do mecanismo de dados.
- Adicionado `tests/sincronizacao.test.mjs` com testes do controller para correspondência de rota, validação, expiração, remoção do resumo interno da resposta, aplicação das permissões e trilha de auditoria. A suíte de integração existente continua cobrindo sincronização incremental, precedência da alteração mais recente, isolamento entre contas, rejeição de dados inválidos, limites de lote, permissões da equipe e sincronização de fotos.
- Validação desta entrega: `npm test` concluiu 107 testes, com 0 falhas; `npm run check` verificou 65 arquivos JavaScript válidos; verificações `node --check` dos arquivos alterados concluídas sem erros.
- Não foram executados testes E2E em navegador, testes de carga ou validação em múltiplos dispositivos físicos. A suíte automatizada não substitui esses cenários reais.
- Próximo passo recomendado: extrair os endpoints públicos em controllers por contexto e, depois, revisar os limites de responsabilidade entre `server/server.js`, `server/store.js` e os controllers, preservando os contratos atuais.

## Entrega 11 — extração dos endpoints públicos

- Criado `server/paginas-publicas.js`, responsável pelos endpoints públicos de cartão fidelidade, presente, dados públicos do salão, fotos do portfólio, consulta de horários, pedido de agendamento, consulta/confirmar/cancelar/remarcar horário, direitos da titular (parar mensagens, pedidos e exportação dos dados) e criação de cartão pelo QR do salão.
- `server/server.js` passou a montar o controller com injeção explícita de dependências e delegar o grupo de endpoints públicos. O servidor principal permanece responsável pela composição, identificação do IP, autenticação dos demais grupos, tratamento global de erros e resposta 404.
- Foram preservados métodos, caminhos, formatos de resposta, limites por IP/conta, validações, regras de agenda, expiração de pedidos, auditoria, consentimento e restrições de exposição de dados. A extração não introduz novos recursos nem altera as regras de negócio.
- Criado `tests/paginas-publicas.test.mjs` para verificar que o controller ignora caminhos/métodos alheios e mantém o contrato da consulta de cartão. Os testes de integração existentes continuam cobrindo agendamento online, links de horário, portfólio público, presentes, cartão, direitos da titular, bloqueios e limites.
- Validação desta entrega: `npm test` concluiu 109 testes, com 0 falhas; `npm run check` verificou 67 arquivos JavaScript válidos.
- Não foram executados testes E2E em navegador, carga ou validação em dispositivos físicos/múltiplos aparelhos.
- Próximo passo recomendado: revisar os limites de responsabilidade entre `server/server.js`, controllers e `server/store.js`; depois, considerar a divisão dos controllers maiores em módulos por domínio, sempre acompanhada de testes de contrato.

## Entrega 12 — auditoria aprofundada e endurecimento operacional

### Revisão arquitetural

A revisão confirma uma separação em camadas mais clara do que a linha de base inicial: `server/server.js` compõe o processo HTTP e injeta dependências; `contas-equipe.js`, `sincronizacao.js` e `paginas-publicas.js` tratam contextos HTTP; `store.js` concentra persistência SQLite, transações, criptografia de campos e sincronização; `http.js` e `estaticos.js` tratam transporte e arquivos estáticos. No frontend, `domain.js` continua como fachada compatível para os módulos de domínio extraídos.

`server/server.js` ainda contém infraestrutura transversal (limites por IP, interpretação de proxy, rotinas de backup/retensão, métricas e montagem da aplicação). `server/store.js` ainda é um módulo de persistência relativamente concentrado. Esses pontos foram registrados como oportunidades futuras, não foram fragmentados nesta etapa para evitar uma extração mecânica sem contratos isolados.

### Correções implementadas

- Criado `server/seguranca-operacional.js` para centralizar a anonimização de IP e o controle de tentativas de autenticação.
- Corrigida a anonimização IPv6: o formato anterior produzia valores inconsistentes em endereços comprimidos, como `::1`. Agora IPv6 é reduzido ao prefixo /64; IPv4 mantém apenas os três primeiros octetos; endereços inválidos viram `?`; IPv4 mapeado em IPv6 também é tratado.
- O mapa de tentativas de login/recuperação agora tem retenção de 24 horas, limpeza periódica e limite de 10.000 chaves. Isso evita crescimento indefinido causado por tentativas com e-mails arbitrários. O bloqueio progressivo após seis falhas, a duração progressiva, as métricas e a limpeza após autenticação foram preservados.
- `server/server.js` passou a utilizar essas funções sem alterar os contratos dos endpoints.
- Criado `tests/seguranca-operacional.test.mjs` cobrindo IPv4/IPv6, bloqueio progressivo, limpeza e limite de memória.

### Riscos e recomendações identificados

1. **Proxy reverso:** `TRUST_PROXY` só deve ser maior que zero quando a aplicação estiver atrás de um proxy conhecido, com acesso direto ao backend bloqueado e cabeçalhos `X-Forwarded-*` sobrescritos pelo proxy. Caso contrário, IP e protocolo encaminhados podem ser forjados.
2. **Limites em memória:** rate limits e bloqueios são locais ao processo. Em múltiplas instâncias, cada instância terá contadores independentes; uma implantação escalada deverá usar armazenamento compartilhado.
3. **Concorrência no agendamento público:** a checagem de disponibilidade e a gravação do pedido são operações sequenciais no fluxo HTTP. Para garantir exclusão mútua sob concorrência intensa, é recomendável evoluir a criação do agendamento para uma operação transacional no `store.js`, com teste de duas requisições simultâneas para o mesmo horário. Não foi alterado aqui porque requer definir e testar a regra de conflito no nível de persistência.
4. **Backup:** a rotina gera cópias consistentes do SQLite e aplica retenção local. Ainda é necessário testar restauração periódica em ambiente separado e manter cópia fora do mesmo disco/servidor.
5. **Observabilidade:** logs e métricas são locais ao processo. Uma implantação de produção deve encaminhá-los a um destino persistente e monitorar falhas de backup, indisponibilidade do banco e alertas.
6. **Módulos concentrados:** `store.js` e `contas-equipe.js` ainda merecem subdivisão por contratos internos, mas somente após testes específicos de persistência, autenticação e autorização.

### Validação

A suíte automatizada foi ampliada com três testes operacionais. Validação desta entrega: `npm test` concluiu 112 testes, com 0 falhas; `npm run check` verificou 69 arquivos JavaScript válidos. Não foram executados testes de carga, teste de restauração de backup, navegador real ou sincronização entre aparelhos físicos.

## Entrega 13 — integridade transacional dos agendamentos online

### Problema tratado

A consulta de horários livres e a gravação do pedido público eram duas operações separadas. Duas solicitações simultâneas poderiam consultar a mesma disponibilidade antes de qualquer uma persistir o pedido, resultando em dupla ocupação.

### Correção implementada

- Adicionado `banco.gravarAgendamentoSeLivre` em `server/store.js`. O método abre uma transação `BEGIN IMMEDIATE`, lê os agendamentos atuais da conta, executa a validação de disponibilidade dentro da transação e grava o novo agendamento/remarcação antes de confirmar. Se o horário não estiver mais livre, a transação é revertida e o método retorna `false`.
- O endpoint público de criação de pedidos passou a validar o horário no momento da gravação transacional. A resposta `409` e a mensagem de horário ocupado foram preservadas.
- A remarcação pelo link também passou a validar e gravar o novo horário na mesma transação, excluindo o próprio agendamento da verificação de conflito.
- O timestamp de atualização usado nessa operação é monotônico em relação ao registro anterior, evitando que uma atualização do servidor no mesmo milissegundo seja descartada pela regra de precedência do armazenamento.
- A regra de horários, duração, intervalos, dias de funcionamento, antecedência e status continua sendo calculada por `horariosLivres`; a mudança protege a atomicidade da decisão e não substitui as regras do domínio.

### Testes

- Adicionado teste de integração com duas solicitações HTTP simultâneas para o mesmo salão, data e horário, usando contatos diferentes. O resultado esperado é exatamente uma resposta `201`, uma resposta `409` e apenas um registro ocupando o horário.
- Os testes existentes de pedido público, validação, bloqueio, expiração, sinal e remarcação continuam passando.
- Validação desta entrega: `npm test` concluiu 113 testes, com 0 falhas; `npm run check` verificou 69 arquivos JavaScript válidos.

### Limites conhecidos

A proteção usa o bloqueio de escrita do SQLite (`BEGIN IMMEDIATE`) e, portanto, coordena escritores que compartilham o mesmo arquivo de banco. Ela não coordena instâncias que estejam usando bancos separados. A rotina de teste cobre concorrência de requisições no servidor integrado, mas não é um teste de carga multi-processo nem de múltiplos dispositivos físicos.

### Próximos passos

- Revisar operações de edição/cancelamento feitas pelo app autenticado para garantir que toda alteração de agenda também preserve as mesmas invariantes de conflito.
- Criar teste de concorrência contra duas instâncias de servidor apontando para o mesmo arquivo SQLite.
- Exercitar backup e restauração em ambiente isolado.

## Entrega 14 — validação de persistência multi-conexão e operações de agenda

### Revisão dos caminhos de escrita

- Agendamento público e remarcação por link usam `gravarAgendamentoSeLivre`, com `BEGIN IMMEDIATE` envolvendo leitura, validação e gravação.
- Alterações feitas no aplicativo autenticado chegam pelo endpoint `/api/sync` e são aplicadas por `banco.sincronizar`, também dentro de `BEGIN IMMEDIATE`; a precedência de atualização continua baseada no campo `atualizado` (última atualização aceita vence).
- A rotina de expiração de pedidos e ações de confirmação/cancelamento feitas por link público usam gravações do servidor no armazenamento SQLite.
- A interface autenticada ainda faz a confirmação de conflitos de agenda no cliente. A sincronização não possui, nesta entrega, uma regra de domínio no servidor que rejeite sobreposições de horários manuais. Isso permanece como risco conhecido para dispositivos com dados desatualizados; não foi alterado sem uma regra explícita para preservar a opção existente de confirmar conflitos intencionais.

### Testes adicionados

Criado `tests/store-agenda.test.mjs`, executado contra duas conexões `DatabaseSync` independentes que compartilham o mesmo arquivo SQLite. Os testes cobrem:

1. Duas conexões não conseguem reservar o mesmo horário pelo método transacional; a segunda lê o estado já confirmado e é recusada.
2. Reservas em horários distintos são preservadas nas duas conexões.
3. Uma exceção durante a validação reverte a transação e não deixa gravação parcial.
4. Remarcação exclui o próprio registro da checagem de conflito e persiste o novo horário.
5. Duas conexões sincronizam atualizações do mesmo registro; a revisão mais recente, conforme o timestamp recebido, prevalece e fica visível para ambas.
6. O backup automático é copiado para um diretório isolado, reaberto como banco SQLite e validado com leitura dos dados e `PRAGMA integrity_check`.

### Limites e próximos passos

- O teste usa duas conexões SQLite no mesmo processo, não dois processos/containers nem aparelhos físicos. O bloqueio `BEGIN IMMEDIATE` é fornecido pelo próprio SQLite sobre o arquivo compartilhado.
- A sincronização autenticada continua aceitando sobreposições manuais porque o produto atualmente permite confirmar um conflito na interface. Próxima melhoria recomendada: transportar uma autorização explícita e limitada ao conflito confirmado, validar a sobreposição no servidor durante `/api/sync` e cobrir criação/edição/importação/remarcação com testes de contrato.
- O teste de restauração foi acrescentado à suíte: o backup mais recente é copiado para um diretório isolado, reaberto como banco ativo, e os dados essenciais e `PRAGMA integrity_check` são verificados. Isso valida o fluxo básico de restauração local, mas não substitui um ensaio operacional em outro servidor ou com chave de criptografia de produção.


## Entrega 15 — integridade de conflitos na sincronização autenticada

- A persistência agora valida sobreposições de agendamentos dentro da mesma transação `BEGIN IMMEDIATE` usada pelo lote de sincronização. A validação considera data, duração, status e profissional, ignorando o próprio registro, horários cancelados/faltas e profissionais diferentes quando ambos estão definidos.
- A interface de agenda envia `conflitoAutorizado: true` somente quando a pessoa confirma explicitamente o aviso de sobreposição. O servidor consome esse sinal uma única vez e não o persiste no registro; a confirmação continua possível sem deixar uma autorização permanente para edições futuras.
- Se uma mudança conflitar sem autorização explícita, o lote é revertido integralmente e a sincronização retorna HTTP 409 (conflito), evitando aplicação parcial silenciosa.
- O mecanismo mantém a precedência por `atualizado`: mudanças antigas/duplicadas não são rejeitadas por conflitos introduzidos posteriormente.
- `public/src/db.js` remove o sinal pontual do registro local quando a alteração é confirmada como enviada.
- Testes adicionados cobrem rejeição com rollback, autorização pontual, profissionais distintos e agendamentos cancelados.
- Limitação: a confirmação explícita é um sinal funcional enviado pelo cliente autenticado; não é uma assinatura criptográfica nem um fluxo de aprovação separado. O servidor continua aplicando as permissões existentes da conta/equipe.


## Entrega 16 — sincronização multi-processo e orientação para conflitos

### Concorrência entre processos

- A abertura do SQLite agora configura `PRAGMA busy_timeout = 5000`, mantendo WAL e chaves estrangeiras. Quando outro processo detém temporariamente o bloqueio de escrita, o SQLite aguarda até cinco segundos antes de retornar `SQLITE_BUSY`, em vez de falhar imediatamente em uma corrida normal de gravações.
- Criado `tests/multiprocesso.test.mjs`: inicia dois processos Node independentes, ambos apontando para o mesmo diretório/arquivo SQLite; um processo grava dados e o outro os lê pela API, e depois ambos tentam sincronizar agendamentos sobrepostos simultaneamente. O teste confirma que uma alteração é aceita, a outra recebe HTTP 409 e apenas um agendamento conflitante permanece gravado.

### Orientação no aplicativo

- O erro de conflito de agenda agora inclui metadados mínimos (tipo/ID/data/hora/profissional do registro recusado e data/hora/profissional do registro que já ocupa o período). Não inclui nome, telefone ou outros dados pessoais da cliente.
- O frontend reconhece HTTP 409 como estado `conflito`, mostra uma orientação específica e mantém a alteração pendente no IndexedDB. O botão de estado direciona a pessoa para a agenda para revisar o horário; não descarta nem marca como enviada a mudança recusada. Após corrigir a agenda, a sincronização pode ser tentada novamente.
- A autorização explícita de conflito intencional continua sendo pontual e não é persistida.

### Validação

- `npm test`: 124 testes aprovados, 0 falhas, incluindo o teste com dois processos independentes.
- `npm run check`: 71 arquivos JavaScript válidos.
- Integridade do ZIP verificada com `unzip -t`.
- Não foram executados testes em aparelhos físicos, teste de carga prolongado ou validação de rede móvel/offline em dispositivos reais. O teste multi-processo usa dois servidores Node locais compartilhando o mesmo arquivo SQLite.

## Entrega 17 — recuperação automática e reenvio seguro da sincronização

### Recuperação de falhas transitórias

- Criado `public/src/sync-retry.js` com uma política isolada e testável para classificar falhas transitórias e calcular o intervalo de repetição.
- `public/src/sync.js` agora agenda novas tentativas para falhas de rede e respostas HTTP 408, 425, 429 e 5xx, usando espera progressiva de 1, 2, 4, 8 segundos e assim por diante, limitada a 30 segundos.
- Quando o servidor envia `Retry-After`, o cliente respeita a indicação dentro do limite de 30 segundos. Ao recuperar a conexão, o evento `online` antecipa a tentativa. Uma sincronização concluída zera o contador e cancela a tentativa pendente.
- Erros permanentes de validação/autorização e conflitos HTTP 409 não entram em repetição automática. Isso evita repetir indefinidamente uma operação que exige correção humana.
- As alterações locais continuam marcadas como pendentes até que o servidor confirme o lote. O fluxo existente de sincronização incremental e paginação foi preservado.

### Reenvio após reinício

- Criado teste de integração que inicia um servidor, grava uma alteração, encerra o processo, inicia outro servidor apontando para o mesmo diretório de dados e reenvia exatamente o mesmo pacote.
- O segundo envio é tratado como repetição idempotente pela regra existente de precedência de `atualizado`: não cria uma segunda linha nem avança a versão do registro com uma duplicação.
- A recuperação após reinício foi validada com dois processos Node em sequência e o mesmo arquivo SQLite persistente.

### Arquivos

- `public/src/sync-retry.js`: classificação de erros e cálculo do atraso.
- `public/src/sync.js`: agendamento de repetição, respeito a `Retry-After`, cancelamento após sucesso e tentativa imediata quando a conexão volta.
- `tests/sync-retry.test.mjs`: testes unitários da política de repetição.
- `tests/multiprocesso.test.mjs`: teste de reenvio após reinício do servidor.
- `package.json`: inclusão dos novos testes.

### Validação e limites

- `npm test`: 128 testes aprovados, 0 falhas.
- `npm run check`: 73 arquivos JavaScript válidos.
- Teste de reenvio após reinício e idempotência: aprovado.
- A política de repetição foi testada unitariamente; não foi feita simulação automatizada de navegador com perda/retorno real de rede, nem teste de carga prolongado ou em aparelhos físicos.
- A repetição automática não resolve conflitos HTTP 409: esses casos continuam exigindo revisão da agenda. A estratégia de backoff protege falhas transitórias, mas não substitui monitoramento operacional nem backup externo.

## Entrega 18 — lotes de sincronização e isolamento entre contas

### Leitura incremental de alterações locais

- O IndexedDB foi atualizado para a versão 5 e recebe o índice `idx_sujo` nas lojas sincronizadas. A migração é executada no `onupgradeneeded`, preservando os registros já existentes.
- `lotePendente` usa cursor sobre o índice de registros sujos e limita a leitura por quantidade e tamanho aproximado, em vez de carregar todos os registros pendentes de todas as lojas para só então cortar o lote.
- O sincronizador mantém lotes de até 400 registros e aproximadamente 700 KB. Quando há mais pendências, busca o próximo lote depois de confirmar o anterior.
- `marcarEnviados` agrupa confirmações por loja, usando uma transação por loja e mantendo a comparação de `atualizado` para não limpar uma edição feita durante o envio.
- `aplicarRemotos` também agrupa atualizações por loja, reduzindo a quantidade de transações e preservando qualquer edição local ainda suja cuja versão seja igual ou mais nova que a versão recebida.

### Isolamento ao trocar de conta

- O cache de conexões IndexedDB agora é indexado pelo nome do banco, e cada operação de sincronização captura explicitamente o banco correspondente à sessão que iniciou o processo.
- A sincronização valida a geração e o token da sessão depois de cada operação assíncrona. Uma resposta iniciada na conta anterior não é aplicada ao banco da conta nova.
- A API captura o token usado no início da requisição e só encerra a sessão se a resposta 401 corresponder ao mesmo token. Assim, uma resposta atrasada de uma sessão anterior não derruba uma sessão recém-iniciada.
- Os gatilhos de sincronização (mudança local, online/offline, visibilidade e intervalo) são registrados uma única vez, evitando duplicação de listeners após entrar novamente no aplicativo.

### Validação e limites

- `npm test`: 128 testes aprovados, 0 falhas.
- `npm run check`: 73 arquivos JavaScript válidos.
- `node --check` aprovado para `public/src/db.js`, `public/src/sync.js` e `server/server.js`.
- A migração e o comportamento do cursor IndexedDB foram revisados no código, mas não foi possível executar um teste de navegador nesta sessão: o Chromium do ambiente bloqueou a navegação local com `ERR_BLOCKED_BY_ADMINISTRATOR`. Portanto, a execução de testes reais no navegador e a carga com milhares de registros continuam pendentes.
- O fluxo de paginação do servidor e a política de repetição existentes foram preservados. Esta etapa otimiza a leitura e a aplicação local dos lotes; não altera o formato da API nem a regra de resolução de conflitos.

## Entrega 19 — revisão completa da etapa 18 e correção da sincronização local

### Revisão e conferência de conteúdo

- Conferido que a etapa 18 contém todos os arquivos e todas as alterações das etapas 1 a 16 (104 arquivos, nenhuma regressão a versão anterior). O pacote da etapa 17 chegou corrompido (truncado), mas as alterações dela (`sync-retry.js`, repetição com espera progressiva, `Retry-After`, teste de reenvio após reinício) estão presentes na 18 e foram validadas por testes.
- Os 128 testes e a verificação de sintaxe da etapa 18 passavam, mas **nenhum deles usava IndexedDB**. O E2E existente falhava na etapa 18 (passava na 16) justamente por isso.

### Erros encontrados e corrigidos

1. **Sincronização quebrada em navegador real (crítico).** O índice `idx_sujo` da etapa 18 era sobre um campo booleano, e booleano não é chave válida no IndexedDB: `IDBKeyRange.only(true)` lança `DataError` e o índice não contém registros pendentes. Resultado: nenhuma alteração local era enviada ao servidor e a repetição automática não disparava (o erro não tem `status`).
   - `sujo` agora é `1` (pendente) ou `0` (sincronizado). O banco local sobe para a versão 6 e a migração converte os registros existentes, inclusive os de bancos já criados na versão 5.
2. **Aplicativo podia não abrir offline.** `sync-retry.js` (etapa 17) e os sete módulos de `src/domain/` (etapas anteriores) não estavam no pré-cache do service worker. Todos foram incluídos e a versão do cache subiu para `salao-v42`.
3. **Limite de lote medido em caracteres.** O limite de ~700 KB contava caracteres, enquanto o servidor limita bytes (1 MB). Com muito texto acentuado o lote podia estourar e receber 413, que não é repetido. Agora a medição é em bytes UTF-8.
4. **Atualização de banco bloqueada por outra aba** não avisava nada; passou a registrar um aviso no console enquanto aguarda.
5. **E2E dependia de caminho fixo** (`/opt/npm-tools/...`). Criado `tests/helpers/playwright.mjs`, que usa o pacote `playwright` instalado, a variável `PLAYWRIGHT_MODULE` ou o caminho antigo.

### Testes adicionados

- `tests/sw-precache.test.mjs`: percorre os imports a partir de `app.js` e falha se algum módulo faltar no pré-cache.
- `tests/db-sync-navegador.e2e.mjs` (Chromium real + servidor real): migração do banco v5 com `sujo` booleano, lotes por quantidade e por bytes UTF-8, edição durante o envio, dado remoto versus edição local, isolamento entre contas, repetição após 503 com `Retry-After`, e descarte de resposta atrasada ao trocar de conta. Os testes foram executados também contra a etapa 18 original e falham nela, como esperado.

### Limites conhecidos

- Um único registro maior que o limite do servidor (1 MB) continua recebendo 413 sem repetição; é preciso reduzir o registro (por exemplo, fotos).
- Não foi feita carga com milhares de registros nem teste em aparelho físico.
- Se outra aba com versão antiga do app estiver aberta, a atualização do banco espera ela ser fechada.

## Entrega 19.1 — auditoria completa da etapa 19 (versão 4.1.2)

Auditoria feita antes de seguir para novas funções: testes, cobertura, análise estática, navegador real e dados malformados.

### Erro encontrado e corrigido

- **Endereços com `%` inválido (ex.: `/%`, `/g/%`, `/c/%`) davam erro 500** ("URI malformed") em `server/estaticos.js`. Agora respondem 400. Teste: `tests/estaticos.test.mjs`.

### Limpeza

- Removidos 17 imports/variáveis sem uso (`publico.js`, `caixa`, `clientes`, `comecar`, `equipe`, `financeiro`, `inicio`, `lembretes`, `mais`, `privacidade`, `server.js`). A análise estática (`tsc --checkJs`) não encontrou nome indefinido nem import quebrado; o que sobrou é ruído de tipagem de código JavaScript sem tipos.

### Testes novos

- `tests/telas-navegador.e2e.mjs`: abre as 22 telas como dona (celular e PC) e como funcionária (rotas só da dona devem redirecionar), procurando erro de JavaScript, tela em branco, falta de título e rolagem lateral; também carrega os 41 módulos. Verificado com uma tela quebrada de propósito.
- `tests/convergencia-navegador.e2e.mjs [semente] [operações]`: dois aparelhos fazem operações aleatórias (criar, editar, apagar, sincronizar em ordem embaralhada); no fim os dois e o servidor precisam ter os mesmos dados, iguais ao previsto pela regra "a última alteração vence".
- `tests/robustez-api.test.mjs`: mais de mil requisições malformadas (tipos errados, JSON quebrado, textos enormes, `__proto__`, caminhos perigosos) em todas as rotas da API; nenhuma pode gerar 5xx nem derrubar o servidor.

### Conferido sem alteração

- Comandos de administração (`backup`, `testar-restauracao`, `exportar`, `auditoria`, `expurgo`, `verificar-config`) funcionam com banco real.
- Leitor de QR já checa suporte do navegador antes de usar `BarcodeDetector`.
- Sem dependências de terceiros no app (`verificar-dependencias`).

### Limites conhecidos (inalterados)

- Registro único acima de 1 MB continua recebendo 413 sem repetição.
- Sem teste em aparelho físico, sem teste de carga com milhares de registros e sem teste de leitura de QR pela câmera real.
- Dois aparelhos editando o mesmo registro no mesmo milissegundo seguem a regra de desempate do servidor (não testado de propósito).


## Entrega 20 — correções da auditoria externa e da revisão (versão 4.2.0)

Os itens abaixo foram apontados por uma segunda auditoria e **reproduzidos antes de corrigir**. Cada um tem teste de regressão (`tests/etapa20.test.mjs`, `tests/publicacao.test.mjs`, `tests/seguranca.test.mjs`).

### Segurança e integridade
1. **Revogação de mensagens perdida.** Se o registro da cliente tivesse data de atualização no futuro (relógio adiantado em um aparelho), o servidor respondia 200 "mensagens desativadas" mas não gravava. `gravarDoServidor` agora passa à frente da data existente e falha de forma visível se a gravação não for aceita. Vale também para confirmação de horário e expiração de pedidos.
2. **Tokens dos links públicos em texto puro.** A coluna `token` do SQLite agora guarda só o hash (SHA-256); bancos antigos são convertidos na abertura. Um backup vazado não revela os links.
3. **`verificar-config` aprovava valores inválidos.** Servidor e verificador passam a usar a mesma leitura (`server/config.js`): `SALAO_CHAVE` com 64 caracteres hexadecimais, `FORCE_HTTPS` true/false (ou 1/0) e `TRUST_PROXY` numérico. O servidor não inicia com valor inválido.
4. **Troca da senha inicial da funcionária** passou a ser exigida no servidor (a sincronização responde 403 até a troca).
5. **Teto de memória** no controle de requisições por IP/rota (`tetoContadores`, padrão 50 mil entradas).
6. **`.dockerignore`** criado; Dockerfile passou de `node:22.12` para `node:22-slim` (o `node:sqlite` só dispensa a opção experimental a partir da 22.13) e `engines` para `>=22.13`.

### Consentimento e privacidade
7. **Mensagens só com autorização registrada.** Cadastro manual sem marcar a caixa, contato importado e cliente antiga sem registro deixam de aparecer como autorizadas. **Mudança de comportamento:** donas com clientes antigas sem registro precisam marcar "Ela autorizou" na ficha de cada uma para voltar a ver lembretes e retornos.
8. **Política de privacidade e de cookies** corrigidas (campo de saúde opcional com consentimento específico, fotos de referência, código do cartão no `localStorage` das páginas públicas). `VERSAO_LEGAL` subiu para 2026-12-19, o que pede novo aceite às donas.
9. **Exportação "baixar meus dados"** agora inclui o arquivo das fotos da ficha.

### Financeiro
10. **Gift card parcial.** Ao pagar com gift card que não cobre tudo, o atendimento pede a forma de pagamento do restante (PIX, dinheiro, débito, crédito ou fiado). O caixa conta só a parte do gift como "pago antes"; o restante entra pela forma escolhida, ou vira conta a receber se for fiado. Atendimentos antigos sem essa informação aparecem como "restante sem forma de pagamento" no caixa, em vez de serem chutados como PIX.
11. **Venda de gift card** agora registra como foi paga e entra no caixa do dia. Vendas antigas sem forma de pagamento não alteram caixas passados.

### Ordem do pacote
12. A pasta `undefined/` (relatório e foto de teste) era gerada pelo E2E quando rodava sem argumento e foi parar no pacote da etapa anterior. O E2E agora usa pasta temporária; `.gitignore`, `.dockerignore` e um teste impedem que volte.

### Ainda pendente (depende do titular do projeto)
- `SECURITY.md` (e-mail de contato) e `LICENSE` (titular dos direitos) têm campos a preencher. `npm run conferir-publicacao` lista o que falta.
- Revisão dos textos legais por advogado(a).
- Testes em aparelho físico, carga e Docker real (não há Docker neste ambiente de desenvolvimento).


## Entrega 21 — domínio compartilhado e integridade transacional de pacotes (29/12/2026)

### Domínio e dependências

- O domínio puro passou a ter uma implementação comum em `public/shared/domain/`. As fachadas `public/src/domain.js` e `public/src/domain/*.js` preservam compatibilidade com os módulos existentes.
- O servidor importa as regras puras compartilhadas, evitando manter uma cópia independente das funções de data e domínio.
- As telas passam pelas fronteiras `public/src/servicos/persistencia.js` e `sincronizacao.js`. Essas fronteiras ainda são reexports finos; a implementação de IndexedDB e sincronização não foi extraída para serviços autônomos.
- `scripts/verificar-ciclos.mjs` usa Tarjan para encontrar componentes fortemente conexos. A execução de CI percorreu 69 módulos de produção e 198 arestas locais, sem encontrar ciclos. O grafo DOT e o relatório Markdown estão versionados em `docs/grafo-dependencias-modulos.dot` e `docs/grafo-dependencias-modulos.md`; o JSON pode ser gerado com `node scripts/verificar-ciclos.mjs --json`. O scanner resolve imports estáticos, reexports, imports dinâmicos literais e expande o carregador parametrizado das telas em `app.js`. Como usa análise lexical/regex, não substitui parser AST; imports dinâmicos não literais fora da expansão explícita exigem revisão.

### Integridade de pacotes e estornos

- Validade passou a ser comparada como data civil ISO, considerando o último dia completo e o fuso do salão, em vez de comparar timestamps UTC diretamente.
- O saldo do contrato desconta `usadasMigradas`, consumos e estornos; seleção, telas, alertas e KPIs não contam simultaneamente o pacote legado e seu contrato migrado.
- Venda de pacote grava cliente e contrato em uma transação IndexedDB única. Consumo de pacote grava atendimento e ledger de consumo juntos.
- Desfazer atendimento marca o atendimento como removido e registra estorno vinculado ao consumo original na mesma transação. O servidor valida o vínculo e impede estornar duas vezes o mesmo consumo.
- IDs de estorno são curtos e respeitam o limite de 40 caracteres do servidor.
- Testes de regressão cobrem data civil, saldo migrado, limite no servidor, rollback de gravação multi-loja e estorno duplicado.

### Migrações e publicação

- Migrações de schema consultam `PRAGMA table_info` antes de alterar tabelas; erro inesperado de DDL interrompe a inicialização.
- Compose agora aguarda o healthcheck do app antes de iniciar o Caddy. O guia documenta cópia externa com rclone e verificação/restauração, mas o procedimento não foi executado contra um servidor e destino reais.

### Validação da entrega

No commit de código `e2c00f7d6358b21e30ea01fccc981f637954b000`, os workflows `ci` #667 (push) e #668 (pull_request) concluíram com sucesso, assim como o diagnóstico individual #145. A suíte registrou 210 testes aprovados, sem falhas, e Playwright passou em Node 22 e 26. O verificador Tarjan e a comparação dos arquivos do grafo passaram com 69 módulos, 198 arestas, zero ciclos e zero imports dinâmicos não resolvidos. As métricas de cobertura constam no inventário `docs/inventario-prs-arquitetura.md`.

### Limites e pendências

- A localização de `public/shared` dentro da árvore pública mantém uma dependência física do servidor em relação a assets públicos; mover para uma pasta compartilhada na raiz exige análise de rotas, deploy, precache e compatibilidade.
- `store.js`, estado global e sincronização ainda precisam de decomposição e benchmark; esta entrega não os declara resolvidos.
- Não houve teste em Docker real, dispositivo físico, carga com milhares de registros ou destino remoto de backup.
- Titular da licença, canal de segurança e revisão jurídica continuam pendentes.
