# Procedimento para falha de backup

## Escopo e limites

Aplica-se ao Salão App com Docker Compose, serviço `app` e volume `backups` montado em `/backups`. A configuração está em `docker-compose.yml` e `Dockerfile`. O VPS e o armazenamento externo ainda precisam ser configurados e validados pelo operador. Os comandos Compose abaixo foram exercitados no [ensaio de CI](https://github.com/thallismatos/salao-app/actions/runs/52912387641), com dados fictícios. A execução no VPS exige confirmação após a instalação.

Execute os comandos Compose na pasta do projeto, com o `.env` fornecido pelo ambiente seguro. Não publique a chave `SALAO_CHAVE`, o conteúdo de `.env`, URLs de webhook ou arquivos de backup. O backup contém dados identificáveis mesmo com criptografia dos dados pessoais.

## Sintomas

- Log JSON com `nivel` igual a `alerta` e `evento` iniciado por `falha no backup:`.
- Ausência de `backup_ok` após o intervalo configurado em `BACKUP_EVERY_HOURS`, cujo padrão é 24 horas. A rotina também é agendada cinco segundos após iniciar o servidor.
- Arquivo recente ausente no armazenamento externo. O sucesso local não comprova a cópia externa.

Se houver indício de exposição de dados ou chave, trate também como incidente de segurança conforme [o plano de resposta](04-plano-de-resposta-a-incidentes.md).

## Diagnóstico

1. Na plataforma de logs, filtre o serviço `app` por `backup_ok` e `falha no backup:`. Registre horário UTC, último sucesso e mensagem de erro em canal restrito. A saída esperada é ao menos um `backup_ok` após a última execução. Se não houver eventos, confira se a coleta de logs está ativa e se `BACKUP_DIR` foi definido.
2. Confira a sintaxe do Compose.

```sh
docker compose config --quiet
```

Resultado esperado: código 0, sem saída. Código diferente de 0 indica configuração inválida. O comando não comprova acesso ao volume.

3. Confira os requisitos no processo do app.

```sh
docker compose exec -T app node --no-warnings scripts/admin.mjs verificar-config
```

Resultado esperado: código 0 e `[ok]` para `BACKUP_DIR`. `[FALTA]` e código 1 indicam requisito obrigatório pendente. A verificação de acesso não grava um arquivo. O comando pressupõe instalação privada com `ALLOW_SIGNUP=false`. Se o cadastro público for deliberado, a opção correspondente está no [guia de publicação](10-guia-de-publicacao.md) e precisa ser validada no destino.

4. No painel da hospedagem, confira espaço livre, montagem de `/backups` e permissões para o usuário do contêiner. O Dockerfile usa `node`. Se o volume estiver ausente, cheio ou sem acesso, registre a causa antes de alterar a configuração. Confirme separadamente a data da última cópia externa no provedor.

## Mitigação

1. Preserve os backups existentes. Não apague volumes nem execute limpeza automática para liberar espaço durante o incidente.
2. Corrija a montagem, a capacidade ou a permissão identificada com o responsável pela hospedagem. Se for necessário alterar `.env`, obtenha a configuração aprovada pelo canal de segredos. Confirme que `BACKUP_DIR` aponta para o volume persistente e que `BACKUP_KEEP` e `BACKUP_EVERY_HOURS` são válidos.
3. Se a alteração exigir recriar o app, programe a interrupção com o responsável. O comando abaixo foi executado no CI isolado. Confirme o projeto Compose e a versão implantada antes de usá-lo no VPS.

```sh
docker compose up -d --build --wait --wait-timeout 120 app
```

Resultado esperado: código 0 e serviço saudável dentro de 120 segundos. O comando pode recriar o app e interromper requisições. Se falhar, interrompa a mudança e siga a reversão.

4. Repita `verificar-config` e confira nos logs um novo `backup_ok` após a inicialização. Sem reinício, aguarde a próxima execução configurada. Se houver nova falha, escale. Confirme a cópia no armazenamento externo pelo canal aprovado.

## Reversão

Reverta a alteração de configuração se o app não ficar saudável, se o volume esperado desaparecer ou se a falha persistir após a próxima rotina. Restaure a configuração anterior aprovada pelo responsável, preservando a chave correspondente ao banco. Reaplique a configuração com o procedimento de publicação do destino e repita as verificações de configuração e logs acima. A configuração anterior pode manter o backup indisponível, portanto mantenha o incidente aberto.

Se houver perda ou corrupção do banco, escale antes de restaurar. Pare o servidor pelo controle da hospedagem, preserve o banco atual e exportações recentes dos aparelhos. Valide uma cópia externa em diretório isolado com a chave correspondente antes de qualquer troca. O procedimento está no [guia de backup](06-backup-e-continuidade.md). A invocação da restauração no contêiner de produção precisa ser confirmada no VPS. Não há comando de troca automática aprovado neste manual. Os aparelhos não reenviam automaticamente os registros sincronizados após o backup.

## Verificação e evidências

- Encerrar somente após `verificar-config` retornar 0, novo `backup_ok` aparecer e a cópia externa recente ser confirmada. Registre horário e local da evidência sem anexar dados pessoais.
- Em homologação local, os comandos abaixo exercitam falha, recuperação, retenção e restauração com dados temporários. Execute-os na raiz do repositório com Node compatível com `package.json`.

```sh
node --no-warnings --test tests/backup-operacional.test.mjs
node --no-warnings --test --test-name-pattern "backup automático" tests/seguranca.test.mjs
node --no-warnings --test --test-name-pattern "backup criptografado" tests/admin-cli.test.mjs
```

Os três comandos devem retornar código 0. O primeiro simula falha de escrita e uma nova tentativa bem-sucedida. O segundo verifica a retenção. O terceiro restaura dados cifrados de uma cópia externa simulada. A recuperação no VPS e a entrega do webhook continuam exigindo teste no destino.

## Escalonamento

- Escale imediatamente se não houver cópia recuperável, a chave estiver indisponível, o banco apresentar corrupção ou houver suspeita de exposição. Informe ao responsável o horário do último sucesso, a causa observada e a existência de cópia externa, sem enviar segredos.
- Para manutenção do código, abra uma [issue no repositório](https://github.com/thallismatos/salao-app/issues/new) dirigida ao mantenedor `thallismatos`, com informações não sensíveis. Para vulnerabilidade ou exposição, use o [canal privado de segurança](https://github.com/thallismatos/salao-app/security/advisories/new), conforme `SECURITY.md`.
- O contato do responsável pela hospedagem e seu substituto ainda precisa ser cadastrado pelo operador no plano de incidentes. Confirme esse contato antes de publicar no VPS.
