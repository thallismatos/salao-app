# Guia de publicação (passo a passo)

> Não consegui testar a publicação no ambiente em que o app foi feito (sem rede e sem Docker). Siga com atenção e, se algum passo falhar, a mensagem de erro costuma dizer o que falta.

## O que você precisa
1. **Um domínio** (por exemplo, `meusalao.com.br`), de registro.br, GoDaddy etc. Custa em torno de R$ 40 por ano.
2. **Um servidor que rode Docker**, com disco que não se apaga. Um VPS pequeno (1 GB de memória) basta. Escolha um provedor com servidor no Brasil, se puder, e ative a autenticação em dois fatores na conta dele.
3. **Um lugar fora do servidor para os backups** (outro provedor, Google Drive via `rclone`, ou os snapshots do provedor).

## Passo a passo (VPS com Docker)
1. **DNS:** crie um registro `A` do seu domínio (ou subdomínio, como `app.meusalao.com.br`) apontando para o IP do servidor.
2. **Servidor:** instale Docker e o plugin Compose (guia do próprio Docker para o seu Linux). Libere só as portas 22, 80 e 443 no firewall.
3. **Enviar o projeto:** descompacte o zip no servidor, por exemplo em `/opt/salao`.
4. **Configurar:** `cp .env.example .env` e edite:
   - `SALAO_CHAVE`: gere com `docker compose run --rm app node scripts/admin.mjs gerar-chave`. **Guarde em dois lugares.**
   - `EMPRESA_NOME`, `EMPRESA_CNPJ`, `CONTATO_EMAIL`, `ENCARREGADO`.
   - `TRUST_PROXY=1` e `FORCE_HTTPS=true` (já vêm assim).
5. **Domínio no Caddy:** edite o `Caddyfile` e troque `meusalao.exemplo.com.br` pelo seu.
6. **Subir:** `docker compose up -d --build`. O Caddy obtém o certificado HTTPS sozinho (o DNS precisa já estar apontando).
7. **Conferir:** abra `https://seudominio/api/saude` (deve mostrar `{"ok":true}`) e `https://seudominio/privacidade`.
8. **Criar a sua conta** no app e guardar o código de recuperação. Ative a verificação em dois fatores em Mais > Conta e backup.
9. **Fechar o cadastro:** edite `.env`, troque para `ALLOW_SIGNUP=false` e rode `docker compose up -d`. Assim ninguém mais cria conta no seu servidor. (Contas de funcionárias são criadas por você em Mais > Equipe e continuam funcionando.)
10. **Instalar no celular:** abra o endereço no Chrome (Android) ou Safari (iPhone) e escolha "Adicionar à tela inicial".
11. **Imprimir o QR do salão:** Mais > QR do salão.

## Backups fora da máquina
O servidor guarda cópias diárias em `/backups` (volume do Docker). Copie para fora todo dia, por exemplo com `rclone` num agendamento (`cron`):

    docker run --rm -v salao_backups:/backups -v ~/.config/rclone:/config/rclone rclone/rclone copy /backups remoto:salao-backups

Configure o remoto com `rclone config` antes e confirme o acesso com `rclone lsd remoto:`. Ajuste o nome do volume com `docker volume ls` (o Compose pode prefixá-lo com o nome do projeto).

Para automatizar a cópia diária, adicione ao `crontab -e` do servidor (ajuste o caminho do arquivo de configuração e o nome real do volume):

```cron
15 3 * * * docker run --rm -e RCLONE_CONFIG=/config/rclone/rclone.conf -v salao_backups:/backups:ro -v /root/.config/rclone:/config/rclone:ro rclone/rclone copy /backups remoto:salao-backups >> /var/log/salao-backup-offsite.log 2>&1
```

Confira o log diariamente e teste a cópia com `rclone check`. A cada trimestre, restaure uma cópia baixada do remoto em outra pasta, conforme [o guia de backup e continuidade](06-backup-e-continuidade.md). O comando de cópia não apaga arquivos antigos no destino; aplique retenção no armazenamento remoto somente depois de confirmar que as cópias recentes e a chave `SALAO_CHAVE` estão preservadas.

## Monitoramento
- Crie um monitor gratuito (por exemplo UptimeRobot) para `https://seudominio/api/saude` com aviso por e-mail.
- Opcional: `ALERT_WEBHOOK_URL` com o endereço de entrada de um canal do Slack ou Discord, para receber alertas de erro, falha de backup e conta bloqueada.
- Opcional: `METRICS_TOKEN` e consulta a `/api/metricas` com o cabeçalho `x-metricas-token`.

## Atualizar o app depois
Antes de atualizar, faça um backup com `docker compose run --rm app node scripts/admin.mjs backup /backups/pre-atualizacao.db`. Use um nome de arquivo ainda não existente e confirme a cópia fora do servidor. Depois envie os arquivos novos e rode `docker compose up -d --build`. Os dados ficam nos volumes do Compose.

## Em plataformas de aplicativos (Fly.io, Railway, Render etc.)
Funciona se houver **disco persistente** montado em `DATA_DIR`, HTTPS do próprio provedor (`TRUST_PROXY=1`, `FORCE_HTTPS=true`) e Node.js 22.13 ou mais novo, conforme `package.json`. Sem disco persistente, os dados se perdem a cada reinício: não use.

## Conferências prontas (rode no servidor)
- `docker compose exec app node scripts/admin.mjs verificar-config`: verifica a configuração mínima no destino. Exige revisão jurídica registrada, cadastro fechado e diretório de backup existente com acesso de escrita ao processo. Também valida os parâmetros de retenção e frequência. Execute após preparar o ambiente.
- Se a operação oferecer cadastro público, configure `ALLOW_SIGNUP=true` e execute `docker compose exec app node scripts/admin.mjs verificar-config --cadastro-publico` para declarar essa escolha. Sem a opção, o verificador exige `ALLOW_SIGNUP=false`.
- Código 0 indica aprovação da configuração mínima. Confira também certificado e domínio, restauração de backup externo e recebimento de alertas. A verificação de acesso ao diretório não substitui um backup real.
- `docker compose run --rm app node scripts/admin.mjs testar-restauracao`: cria uma cópia do banco configurado e verifica sua integridade. Para verificar uma cópia externa, siga o procedimento de restauração em pasta isolada do [guia de backup](06-backup-e-continuidade.md).
- O roteiro de teste no celular está em `docs/11-roteiro-de-teste-no-celular.md`.

## Antes de divulgar para clientes
- [ ] Páginas `/privacidade` e `/termos` sem campos amarelos e revisadas por advogado(a) (`LEGAL_REVISADO=true`)
- [ ] Backup fora do servidor funcionando e restauração testada
- [ ] Monitor de disponibilidade ativo
- [ ] Teste no seu celular: criar cliente, atender, ler o QR, cartão aberto por outra pessoa, modo avião e voltar
- [ ] Segundo fator ativo na sua conta e na conta do provedor
