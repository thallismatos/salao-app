# Auditoria de prontidão para produção

## Decisão

**Publicação ainda não validada.** Os testes locais passaram com uma exceção ignorada no Windows. Falta evidência do ambiente de destino, incluindo domínio, TLS, volumes, recuperação externa e revisão jurídica. Nenhum servidor de produção foi alterado nesta auditoria.

## Evidências locais

| Verificação | Resultado |
|---|---|
| `npm run conferir-publicacao` | Código 0 no checkout local. Verifica arquivos e configuração estática. |
| `npm run check` | 119 arquivos JavaScript válidos, 70 módulos e 0 ciclos. |
| `npm test` | 260 aprovados, 0 falhas e 1 ignorado no Windows. O teste ignorado verifica encerramento por SIGTERM. |
| Simulação de produção | Banco temporário e chave aleatória. Saúde respondeu 200, HTTP redirecionou com 308, HTTPS simulado pelo proxy respondeu 200 com HSTS e cadastro fechado respondeu 403. |
| Backup local simulado | Rotina executada em diretório temporário. `PRAGMA integrity_check` retornou `ok`. |
| Docker e navegador local | Docker indisponível no PATH. Chromium do Playwright ausente neste ambiente. Os checks Playwright do PR #42 passaram no GitHub. |

A simulação usou HTTP local com cabeçalho de proxy. Ela não verifica certificados, DNS, volumes Docker, cópias externas ou o comportamento de um celular físico.

## Pendências e critérios de liberação

### R01 — Ambiente de destino e HTTPS

**Alta · operação.** `Caddyfile:2` ainda contém o domínio de exemplo. Não foi fornecido um destino para verificar DNS, certificado, proxy e volumes.

**Ação** configurar o domínio real, restringir o acesso direto ao app e ajustar `TRUST_PROXY` à topologia. No destino, executar `docker compose config --quiet` e subir o ambiente de homologação com `docker compose up -d --build`.

**Aceitação** acessar `https://<dominio>/api/saude` e receber HTTP 200 com `{"ok":true}`. Conferir certificado confiável, redirecionamento HTTP e app saudável em `docker compose ps`. Executar os testes com o domínio real.

**Ensaio de CI** o workflow `compose-smoke.yml` constrói o app em um runner isolado, valida a configuração do Caddy e verifica saúde, redirecionamento, cadastro fechado e integridade de backup no volume. O ensaio usa dados fictícios e não valida DNS ou certificados públicos. Consulte o resultado do workflow no commit correspondente.

O [ensaio no commit 2255c20](https://github.com/thallismatos/salao-app/actions/runs/52906352991) passou no GitHub Actions. O teste construiu o container, verificou o healthcheck e abriu o backup criado no volume.

### R02 — Segredos e cadastro

**Alta · configuração.** `.env.example:10` deixa a chave vazia e a linha 15 abre o cadastro para implantação inicial. A chave é obrigatória para banco persistente em produção. A configuração real não foi verificada.

**Ação** gerar `SALAO_CHAVE` com `node scripts/admin.mjs gerar-chave`, guardar a chave em dois locais seguros e fornecê-la pelo gerenciador de segredos. Criar a conta inicial em acesso restrito. Para instalação privada, fechar o cadastro com `ALLOW_SIGNUP=false` e recriar o serviço.

**Aceitação** executar `docker compose exec app node scripts/admin.mjs verificar-config` no destino. Para instalação privada, confirmar HTTP 403 em `POST /api/cadastro` após fechar o cadastro. Confirmar login e segundo fator da conta inicial.

### R03 — Verificador não garante prontidão operacional

**Alta · lacuna de verificação.** Na versão auditada, `scripts/admin.mjs` tratava revisão jurídica e cadastro fechado como avisos e só verificava se `BACKUP_DIR` tinha valor. Um teste com diretório inexistente, cadastro aberto e revisão pendente retornou código 0. `scripts/verificar-publicacao.mjs` verifica arquivos locais e considera `.env` na raiz uma pendência de distribuição.

**Ação** executar o verificador de publicação em checkout limpo. No destino, executar `verificar-config`. A revisão jurídica é obrigatória para o código 0. O padrão exige cadastro fechado. Para cadastro público aprovado, usar `verificar-config --cadastro-publico` com `ALLOW_SIGNUP=true`.

**Aceitação** testes automatizados devem reprovar diretório inexistente, revisão pendente, cadastro incompatível e parâmetros inválidos de backup. O verificador confere existência e acesso ao diretório sem gravar arquivos. Registrar os avisos e as evidências de R01 a R06 no destino.

**Implementado localmente** o verificador de configuração aplica esses critérios. A saída da verificação estática esclarece seu escopo. A gravação e a recuperação reais ainda dependem de teste no destino.

### R04 — Recuperação fora do servidor

**Alta · continuidade.** A simulação inicial comprovou integridade de um banco vazio. Um teste adicional agora restaura dados fictícios criptografados de uma cópia em diretório separado. A cópia em armazenamento externo real ainda precisa ser validada.

**Ação** configurar cópia externa conforme `docs/10-guia-de-publicacao.md`. Baixar uma cópia para ambiente isolado, usar a chave correspondente e restaurar em outro `DATA_DIR` com o servidor de destino parado. Não substituir o banco de produção.

**Aceitação** verificar `PRAGMA integrity_check` igual a `ok`, entrar em conta de teste e conferir clientes e atendimentos. Registrar tempo de recuperação e política de expiração externa.

**Evidência local** `node --no-warnings --test --test-name-pattern "backup criptografado" tests/admin-cli.test.mjs` passou. O teste confere a integridade, a leitura dos dados com a chave correta e a rejeição de uma chave incorreta. A simulação não verifica o provedor externo nem o tempo de recuperação no destino.

### R05 — Privacidade e termos

**Alta · conformidade.** `.env.example:19-23` contém campos vazios e revisão desativada. A revisão profissional e os dados do responsável dependem do titular.

**Ação** preencher os dados reais, solicitar revisão jurídica dos textos e só definir `LEGAL_REVISADO=true` após a revisão.

**Aceitação** abrir `/privacidade` e `/termos` no domínio final, conferir dados e ausência de campos a preencher. Registrar a revisão e a versão aprovada.

### R06 — Monitoramento e resposta

**Média · operação.** `server/server.js:37-38` permite configurar métricas e alertas. O destino e o recebimento não foram testados.

**Ação** configurar monitor externo para `/api/saude`, canal de alertas e responsável de plantão. Se usar métricas, configurar `METRICS_TOKEN` e manter o token em segredo.

**Aceitação** simular uma indisponibilidade em homologação, confirmar alerta recebido e registrar o procedimento de resposta. Sem token válido, `/api/metricas` não deve expor métricas.

### R07 — Celular e canal privado

**Média · validação externa.** A câmera, instalação PWA e sincronização offline precisam de teste em aparelho real. O reporte privado foi habilitado no GitHub, com recebimento ainda não confirmado.

**Ação** executar `docs/11-roteiro-de-teste-no-celular.md` em HTTPS. Coordenar um teste de recebimento do canal privado com o mantenedor.

**Aceitação** registrar dispositivo, navegador e resultados do roteiro. Confirmar o recebimento privado e documentar o responsável pelo acompanhamento.

## Ordem de execução

1. Definir o destino e os responsáveis. Preparar R01, R02 e R05 em homologação.
2. Demonstrar a recuperação externa de R04 e o alerta de R06.
3. Concluir R07 e registrar as evidências de R03.
4. Autorizar a publicação somente após revisar as evidências e os riscos restantes.

## Arquitetura das alterações do PR #43

O [PR #43](https://github.com/thallismatos/salao-app/pull/43) adicionou verificações de prontidão, um ensaio de recuperação e um teste do Compose. A alteração reforça a preparação para publicação. A execução no domínio e no armazenamento definitivos continua pendente, conforme R01 a R06. As referências abaixo apontam para o código deste checkout.

### Componentes e responsabilidades

- `server/config.js:3-25` interpreta chave, HTTPS e confiança no proxy. `server/config.js:28-39` rejeita configuração inválida e exige chave em produção com banco em disco.
- `scripts/admin.mjs:81-120` reutiliza essa leitura e verifica os requisitos de publicação. A saída é 1 para pendência obrigatória e 0 quando os requisitos passam. O acesso ao diretório é consultado sem gravar um arquivo. `--cadastro-publico` muda a expectativa do verificador, não a configuração do servidor.
- `scripts/verificar-publicacao.mjs:13-41` confere arquivos locais, exclusões do Docker e referências à versão do Node. A aprovação é estática e não comprova serviços externos.
- `Dockerfile:2-13` define a imagem, o usuário e a checagem de saúde. `docker-compose.yml:3-28` liga app e Caddy aos volumes e publica as portas do Caddy.
- `server/server.js:255-270` agenda a rotina de backup e retenção. `server/store.js:920` usa `VACUUM INTO` para criar a cópia. `scripts/admin.mjs:20-25` oferece o backup manual.
- `scripts/admin.mjs:26-78` valida a cópia antes de substituir o banco, preserva o anterior quando existe e ajusta revisões na restauração. `server/cripto.js:7-28` implementa a cifra e a leitura autenticada dos valores cifrados.
- `.github/workflows/compose-smoke.yml:3-17` define o job de push e PR. As etapas em `.github/workflows/compose-smoke.yml:18-75` criam configuração fictícia, validam arquivos, iniciam o app, verificam respostas e backup e removem os recursos do runner.
- `tests/admin-cli.test.mjs:44-82` exercita a recuperação de dados cifrados com cópia externa simulada. `tests/etapa20.test.mjs:170-195` cobre a aprovação e a reprovação da configuração.

### Fluxos verificados

1. O operador executa `verificar-config`. O comando lê o ambiente com `lerConfiguracao` em `scripts/admin.mjs:81-85` e `server/config.js:3-25`. Confere acesso ao diretório e demais requisitos em `scripts/admin.mjs:86-112`, imprime os resultados e encerra com o código correspondente em `scripts/admin.mjs:113-120`.
2. No servidor, a inicialização exige a chave em produção com banco em disco, conforme `server/config.js:36-39`, e abre o banco em `server/server.js:44-46`. Uma requisição HTTP sem HTTPS reconhecido recebe redirecionamento quando a opção está ativa, exceto a rota de saúde, conforme `server/server.js:92` e `server/server.js:239-245`. A saúde consulta o SQLite e retorna 200 ou erro 503 em `server/server.js:176-180`.
3. A rotina agendada inicia após cinco segundos e se repete conforme a configuração em `server/server.js:255-270`. Com diretório configurado e banco em disco, chama `copiarPara`, remove cópias antigas acima da retenção e registra `backup_ok`. O método executa `VACUUM INTO` em `server/store.js:920`. A cópia para armazenamento externo é uma operação separada descrita em `docs/10-guia-de-publicacao.md:27-39`.
4. Na restauração, o comando copia o arquivo para um nome temporário e verifica integridade e tabelas em `scripts/admin.mjs:26-42`. Se já houver banco, tenta preservar uma cópia consistente e suas revisões em `scripts/admin.mjs:44-68`. Remove os arquivos auxiliares antigos e instala o novo banco em `scripts/admin.mjs:70-78`. O teste lê o cliente com a chave correta e verifica rejeição de outra chave em `tests/admin-cli.test.mjs:71-80`.
5. No CI, o job valida Compose e Caddy, sobe apenas o app e testa saúde, redirecionamento, HSTS e cadastro fechado em `.github/workflows/compose-smoke.yml:33-56`. Depois cria um backup no volume e verifica sua integridade em `.github/workflows/compose-smoke.yml:57-69`. O cabeçalho de proxy é simulado. O job não comprova TLS público ou cópia fora do servidor.

### Decisões e custos

O código evidencia as escolhas abaixo. O PR não registra uma discussão histórica de todas as alternativas, portanto os motivos são uma avaliação técnica das opções.

- A leitura compartilhada em `server/config.js:3-25` evita divergência entre CLI e servidor. Uma segunda implementação independente foi descartada pelo risco de regras diferentes.
- A opção explícita de cadastro público em `scripts/admin.mjs:84-85` e `scripts/admin.mjs:106-107` permite avaliar instalações privadas e públicas. Exigir sempre cadastro fechado impediria validar uma instalação pública deliberada.
- A consulta de acesso em `scripts/admin.mjs:86-92` evita efeitos no diretório. Apenas conferir se a variável existe perderia erros de permissão. Uma gravação real detectaria mais falhas, mas exige uma etapa separada no destino.
- O ensaio em diretório separado em `tests/admin-cli.test.mjs:62-80` verifica leitura e chave sem tocar em produção. Verificar apenas a integridade estrutural deixaria a falha de decifragem passar.
- O job em `.github/workflows/compose-smoke.yml:33-69` acrescenta execução real do app às verificações estáticas. Um teste público completo de TLS dependeria de domínio e infraestrutura externos, ausentes neste job.

### Falhas e detecção

| Componente | Efeito e detecção disponível | Lacuna de monitoramento |
|---|---|---|
| Configuração e CLI | Valores inválidos impedem inicialização ou retornam código 1 em `server/config.js:28-39` e `scripts/admin.mjs:113-120`. | A CLI precisa ser executada no destino. Não há agendamento dessa verificação nesses trechos. |
| Verificação estática | Arquivos fora dos requisitos produzem pendências e saída 1 em `scripts/verificar-publicacao.mjs:40-42`. | A execução é manual pelo comando indicado em `scripts/verificar-publicacao.mjs:1-2`. Ela não observa o ambiente de destino. |
| App e proxy | Banco indisponível retorna 503 em `server/server.js:176-180`. O healthcheck em `Dockerfile:13` consulta a rota. O CI testa o redirecionamento em `.github/workflows/compose-smoke.yml:45-55`. | DNS, certificado e disponibilidade pública precisam de monitor externo. O healthcheck não verifica TLS. |
| Backup e retenção | Falha gera alerta no servidor e sucesso gera `backup_ok` em `server/server.js:260-266`. O webhook opcional é enviado sem confirmação de entrega em `server/server.js:50-57`. | Não há comprovação automática de cópia externa recente ou de entrega do webhook nesses trechos. Conferir logs e testar recuperação externa. |
| Cifra e restauração | Chave ausente ou incorreta impede decifrar em `server/cripto.js:22-28`. A CLI recusa cópia inválida em `scripts/admin.mjs:34-42`. O teste de recuperação está em `tests/admin-cli.test.mjs:71-80`. | A integridade SQLite sozinha não confirma acesso à chave. Repetir o ensaio com cópia e chave do destino em ambiente isolado. |
| Compose e CI | Falhas de comando ou assertivas reprovam o job. Logs são exibidos na falha em `.github/workflows/compose-smoke.yml:70-75`. | O Caddy é validado sintaticamente, sem teste de certificado público. Não há evidência de execução no VPS neste job. |

### Reprodução local

- `node --no-warnings --test --test-name-pattern="backup criptografado|verificar-config" tests/admin-cli.test.mjs tests/etapa20.test.mjs` deve aprovar os dois testes de configuração e recuperação simulada. Nesta revisão, ambos passaram.
- `npm run conferir-publicacao` deve terminar com código 0 quando não houver pendências estáticas. Nesta revisão, terminou com código 0. Execute em um checkout sem `.env` ou dados locais na raiz, conforme `scripts/verificar-publicacao.mjs:23-27`.

### Quando isso mudar

Revisar este registro se mudarem `server/config.js`, os requisitos da CLI, a política de cadastro, a topologia de proxy, a rota de saúde, a cifra ou o formato do banco, a rotina e o armazenamento de backup, a imagem Docker ou as etapas do workflow. Revalidar as referências de linha e executar os testes correspondentes. A publicação no VPS exige registrar separadamente os resultados de TLS, recuperação externa e recebimento de alertas.
