# Política de segurança

## Reportar uma vulnerabilidade

Envie relatos de vulnerabilidades pelo [canal privado do GitHub](https://github.com/thallismatos/salao-app/security/advisories/new). Na página do repositório, abra **Security** → **Report a vulnerability**.

Inclua a versão afetada, o impacto e os passos de reprodução sem dados pessoais ou credenciais reais. Não envie detalhes sensíveis por issues públicas nem divulgue a vulnerabilidade antes da correção. O mantenedor poderá responder no relato privado para coordenar a correção.

## Versões suportadas

Somente a versão mais recente.

## Boas práticas de quem opera o servidor

Use HTTPS, defina `SALAO_CHAVE`, `ALLOW_SIGNUP=false` depois de criar as contas, mantenha o Node.js atualizado (versão em `.nvmrc`), faça backup fora da máquina e leia `docs/04-plano-de-resposta-a-incidentes.md`.
