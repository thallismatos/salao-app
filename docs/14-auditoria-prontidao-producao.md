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
