# Grafo de dependências de módulos

- Algoritmo de SCC: Tarjan.
- Escopo: public/src, public/shared, server.
- Módulos analisados: **69**.
- Arestas locais: **198**.
- Componentes fortemente conexos com ciclo: **0**.
- Imports dinâmicos literais locais: **1**.
- Expressões dinâmicas expandidas manualmente: **1**.
- Imports dinâmicos não resolvidos: **0**.
- Specifiers externos observados: 9.

## Maiores fan-outs

| Módulo | Imports locais |
|---|---:|
| public/src/app.js | 29 |
| server/server.js | 13 |
| public/src/views/clientes.js | 12 |
| public/src/views/inicio.js | 10 |
| public/shared/domain.js | 7 |
| public/src/views/agenda.js | 7 |
| public/src/views/atender.js | 7 |
| public/src/views/mais.js | 7 |
| public/src/views/financeiro.js | 6 |
| public/src/views/privacidade.js | 6 |
| public/src/views/equipe.js | 5 |
| public/src/views/estoque.js | 5 |

## Maiores fan-ins

| Módulo | Dependentes |
|---|---:|
| public/src/ui.js | 26 |
| public/src/domain.js | 25 |
| public/src/estado.js | 24 |
| public/src/servicos/persistencia.js | 18 |
| public/shared/domain/datas.js | 6 |
| public/src/servicos/sincronizacao.js | 6 |
| public/src/views/agenda.js | 5 |
| public/src/views/ficha.js | 5 |
| public/src/views/mes.js | 5 |
| public/src/qr.js | 4 |
| public/shared/domain.js | 3 |
| public/shared/domain/estoque.js | 3 |

## Importações dinâmicas

- public/src/app.js: carregador parametrizado expandido para 23 telas.
- public/src/views/clientes.js: `./atender.js`.

## Limites da análise

A leitura de imports usa expressões regulares, não um parser AST completo. O carregador parametrizado de telas em `public/src/app.js` é expandido explicitamente para todos os módulos em `public/src/views`. Qualquer outra importação dinâmica não literal é listada como não resolvida e faz o verificador falhar. Imports externos são inventariados, mas não são arestas do grafo local.

Arquivo completo: [DOT](grafo-dependencias-modulos.dot). JSON: execute `node scripts/verificar-ciclos.mjs --json` ou baixe o artefato do workflow CI.
