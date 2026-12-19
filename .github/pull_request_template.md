## O que muda e por quê

## Checklist de revisão (outra pessoa marca)
- [ ] `npm test` e `node scripts/verificar-dependencias.mjs` passam
- [ ] Toda consulta nova ao banco é parametrizada e filtra por `usuario_id`
- [ ] Nada de dado pessoal em logs, mensagens de erro ou URLs
- [ ] Texto de usuário entra na tela com `textContent`/`h()`, nunca `innerHTML`
- [ ] Rota nova: autenticação, limite de uso, validação de tamanho e tipo, teste de acesso entre contas
- [ ] Mudou dado pessoal coletado, finalidade ou retenção? Atualizei docs/01, docs/02 e a Política de Privacidade (e subi `VERSAO_LEGAL` se o texto mudou)
- [ ] Mudou o esquema do banco? Há migração que funciona em banco existente
- [ ] Atualizei o checklist docs/09 se algum item mudou de status
