# Inventário de dependências e licenças

**Projeto:** Meu Salão / Salão App  
**Versão de referência:** 4.2.0  
**Fontes:** `package.json` e `package-lock.json` versionados no repositório.  
**Escopo:** dependências diretas declaradas; este documento não substitui a análise das dependências transitivas.

O servidor não declara dependências de produção de terceiros em `package.json`. As dependências diretas abaixo são ferramentas de desenvolvimento/teste. As versões correspondem às versões resolvidas no lockfile consultado.

## Dependências diretas de desenvolvimento

| Pacote | Versão resolvida | Licença declarada no lockfile | Uso |
|---|---:|---|---|
| `@eslint/js` | 10.0.1 | MIT | Desenvolvimento/testes; faixa declarada `^10.0.1` |
| `eslint` | 10.17.0 | MIT | Desenvolvimento/testes; faixa declarada `^10.17.0` |
| `globals` | 17.15.1 | MIT | Desenvolvimento/testes; faixa declarada `^17.15.1` |
| `playwright` | 1.66.1 | Apache-2.0 | Desenvolvimento/testes; faixa declarada `^1.66.1` |
| `prettier` | 3.10.3 | MIT | Desenvolvimento/testes; faixa declarada `^3.10.3` |

## Dependências transitivas

As dependências transitivas são registradas no `package-lock.json`. Ao avaliar distribuição, publicação ou mudança de dependências, confira os metadados/licenças de todos os pacotes instalados, incluindo transitivos. Não presuma que a licença de uma dependência direta se aplica às dependências dela.

## Processo de manutenção

1. Ao alterar `package.json` ou `package-lock.json`, revisar este inventário.
2. Conferir nome, versão resolvida e campo `license` nos metadados do pacote/lockfile.
3. Se a licença estiver ausente, ambígua ou expressa como identificador não padronizado, investigar a licença publicada pelo mantenedor antes de concluir.
4. Não registrar licença por suposição.
5. Anotar a data de revisão e a fonte consultada.

**Última revisão documental:** 29/12/2026.  
**Observação:** a tabela foi gerada a partir dos campos de licença existentes no lockfile; ela não representa parecer jurídico.
