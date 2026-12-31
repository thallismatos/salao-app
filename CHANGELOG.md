# Changelog

## Não lançado

Alterações desde a consolidação do PR #41 até o PR #47. [Comparar commits](https://github.com/thallismatos/salao-app/compare/7a217f8...5c92036). O projeto mantém a versão `4.2.0` em `package.json` neste intervalo, sem uma nova tag de lançamento.

As dependências de produção e desenvolvimento e a versão mínima do Node permaneceram inalteradas.

**Atenção à publicação**

- Para operadores, `verificar-config` agora retorna código 1 se requisitos obrigatórios falharem, incluindo revisão jurídica, política de cadastro e acesso ao diretório de backup. Para uma instalação privada, use `ALLOW_SIGNUP=false`. Para cadastro público deliberado, use `ALLOW_SIGNUP=true` e `verificar-config --cadastro-publico`. A checagem estática indica que TLS, cópia externa e alertas precisam ser validados no destino. [a5cd4ed](https://github.com/thallismatos/salao-app/commit/a5cd4ed)

### Adicionadas

- Para desenvolvedores, o contrato OpenAPI 3.1 documenta 45 operações HTTP com exemplos, autenticação, erros e limites. O guia e o gerador HTML local ajudam a consultar a API. A CI verifica o contrato e exercita as rotas. [eec5756](https://github.com/thallismatos/salao-app/commit/eec5756)
- Ensaio do Compose na CI com verificação de saúde, respostas HTTP e integridade do backup no volume. O ensaio usa configuração fictícia. [2255c20](https://github.com/thallismatos/salao-app/commit/2255c20)
- Procedimento para falha de backup com diagnóstico, mitigação, reversão e escalonamento. O teste verifica o registro da falha e uma tentativa posterior bem-sucedida. A entrega de webhook exige validação no destino. [bb5ac7b](https://github.com/thallismatos/salao-app/commit/bb5ac7b)

### Alteradas

- A documentação distingue criptografia no servidor dos dados locais do aparelho e esclarece os limites de troca de chave e recuperação. Revise o guia antes de restaurar ou trocar chaves. [e2e556e](https://github.com/thallismatos/salao-app/commit/e2e556e) · [2e61cdc](https://github.com/thallismatos/salao-app/commit/2e61cdc)
- O repositório documenta o fluxo de commit, PR e merge e as decisões de sincronização e restauração. [fa5f133](https://github.com/thallismatos/salao-app/commit/fa5f133) · [68bfb1a](https://github.com/thallismatos/salao-app/commit/68bfb1a)
- A auditoria de prontidão registra os riscos de publicação e a arquitetura do ensaio Compose. DNS, TLS e recuperação externa continuam dependendo de validação no destino. [3905e00](https://github.com/thallismatos/salao-app/commit/3905e00) · [66411a5](https://github.com/thallismatos/salao-app/commit/66411a5)

### Corrigidas

- A orientação de restauração esclarece que alterações já sincronizadas depois do backup não retornam automaticamente ao servidor. O teste de recuperação verifica dados cifrados com a chave correta e rejeita uma chave incorreta. [2563b85](https://github.com/thallismatos/salao-app/commit/2563b85) · [c5b7437](https://github.com/thallismatos/salao-app/commit/c5b7437)
- Para titulares, a página de privacidade esclarece os prazos de confirmação e acesso aos dados. Os guias distinguem a resposta simplificada da declaração completa. [3cb8646](https://github.com/thallismatos/salao-app/commit/3cb8646)
- Os guias de publicação e teste no celular esclarecem a configuração de ambiente, o destino do backup manual e os requisitos de HTTPS para recursos do navegador. [35ac5e2](https://github.com/thallismatos/salao-app/commit/35ac5e2) · [e6d1b29](https://github.com/thallismatos/salao-app/commit/e6d1b29) · [63d1721](https://github.com/thallismatos/salao-app/commit/63d1721)
- Os guias comerciais esclarecem a orientação sobre restituição de cobrança indevida e revisão jurídica. [aee1ed4](https://github.com/thallismatos/salao-app/commit/aee1ed4)

### Segurança

- O `SECURITY.md` aponta para o canal privado de relatos no GitHub. Envie reproduções sem credenciais ou dados pessoais. [014f1da](https://github.com/thallismatos/salao-app/commit/014f1da)
- Os guias de privacidade esclarecem que cópias externas exigem uma política própria de expiração e que a exclusão pode ser bloqueada por histórico de pacotes. [ce6ee3a](https://github.com/thallismatos/salao-app/commit/ce6ee3a) · [c38eb8a](https://github.com/thallismatos/salao-app/commit/c38eb8a)
