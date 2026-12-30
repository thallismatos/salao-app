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

## Resultado inicial — CI #678 / push

Medições feitas em runner Ubuntu do GitHub Actions, SQLite 3.54.1, três amostras de 1.000 registros por versão. Valores em milissegundos (mediana):

| Operação | Node 22.24.0 | Node 26.15.0 |
|---|---:|---:|
| Abertura/migrações | 41,50 | 8,48 |
| Escrita de 1.000 | 44,27 | 37,49 |
| Lista de 1.000 | 1,15 | 2,02 |
| Exportação de 1.000 | 1,94 | 1,45 |
| Pull de 1.000 | 2,57 | 1,58 |

**Leitura correta:** escrita de lote é o caminho mais caro entre as operações medidas. A abertura tem dispersão alta entre as três amostras (Node 22: 53,12 / 9,80 / 41,50 ms; Node 26: 116,55 / 8,48 / 8,26 ms), portanto não é base suficiente para otimização sem mais repetições. Lista, exportação e pull estão na faixa de 1–3 ms para esse volume.

Esses números são uma referência inicial, não uma comparação de melhoria. Para comparação pós-refatoração, repetir no mesmo tipo de runner, mesma versão do Node e mesmos cenários; observar medianas e dispersão.
