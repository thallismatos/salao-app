# Baseline de desempenho — persistência SQLite

Este benchmark registra o custo atual do contrato público de `abrirBanco` antes de decompor `server/store.js`.

## Cenários medidos

- Abertura de banco vazio e execução das migrações.
- Sincronização de 1.000 clientes em quatro lotes de 250.
- Leitura de 1.000 clientes por `lista`.
- Exportação de conta com 1.000 registros.
- Pull de sincronização desde a revisão zero.

São três amostras por execução. O resultado usa mediana e mantém os tempos individuais. O CI executa em Node 22 e 26. Os tempos são diagnósticos, não limites de aprovação: variam conforme CPU, sistema de arquivos e runner.

## Execução reproduzível

```sh
npm ci
npm run benchmark:store
```

O benchmark verifica a quantidade de registros em cada cenário e falha se a operação não concluir integralmente. Não altera banco de produção; usa diretórios temporários e os remove ao terminar.

## Regra para comparar após refatoração

Executar exatamente o mesmo script e os mesmos cenários no mesmo runner/versão de Node. Comparar as medianas separadamente por Node; não misturar runners diferentes. Nenhuma melhoria de desempenho deve ser declarada sem essa comparação.

## Resultado inicial

Aguardando primeira execução CI nesta branch. Os tempos brutos serão anexados ao histórico da PR antes da primeira extração de responsabilidade.
