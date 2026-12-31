# Auditoria da documentação

## Escopo e método

Revisão do README, SECURITY e dos arquivos Markdown de `docs/`, com confronto dos procedimentos com `scripts/admin.mjs`, configuração, código do servidor, Compose e workflows. Os relatórios de arquitetura e de PR foram lidos como registros históricos. Os números de linha abaixo referem-se ao estado desta revisão. Links Markdown relativos foram conferidos quanto à existência do destino. Não foi testada a disponibilidade de sites externos nem de serviços de produção.

## Classificação

- **Crítico** impede uma implementação ou recuperação necessária sem alternativa documentada.
- **Alto** pode causar perda de dados, falsa aprovação operacional ou orientação jurídica incorreta.
- **Médio** provoca retrabalho, interpretação errada ou verificação incompleta.
- **Baixo** prejudica a leitura ou a manutenção sem bloquear o uso.

## Tipos

- **Procedimento incorreto** apresenta passos incompletos ou incompatíveis com o sistema.
- **Informação desatualizada** diverge do comportamento ou da referência consultada.
- **Documentação ausente** omite instruções ou informações necessárias.
- **Clareza** indica uma formulação que permite interpretação equivocada.
- **Referência** indica um destino difícil de localizar ou navegar.

Nenhum achado foi classificado como crítico. Priorizar P01–P05 antes de publicar. As prioridades refletem o uso operacional da documentação e devem ser revistas se o contexto mudar.

## Correções propostas

### P01 — Recuperação com expectativa incorreta de sincronização

**Alto · procedimento incorreto · `docs/06-backup-e-continuidade.md:25`**. A redação anterior prometia retorno automático de registros recentes, em conflito com a linha 16. Uma recuperação pode perder alterações já sincronizadas.

Substituir a frase por `Meta operacional a validar em simulação: recuperar em até 4 horas e limitar a perda a 24 horas. Alterações já sincronizadas após o backup não são reenviadas automaticamente. Preserve uma exportação atualizada antes da restauração.`

**Aceitação** conferir que a seção Continuidade menciona a ausência de reenvio automático e que a meta é identificada como meta, não garantia. Comparar com a linha 16.

**Corrigido e verificado** a seção identifica a meta como sujeita a simulação e informa que alterações já sincronizadas não são reenviadas automaticamente.

### P02 — Rotação de chave sugere importação sem comando correspondente

**Alto · procedimento incorreto · `docs/06-backup-e-continuidade.md:22`**. O CLI oferece exportação, mas não oferece importação de contas. A instrução anterior podia deixar o operador sem caminho de recuperação.

Substituir por `Troca de chave: o CLI não oferece importação de contas nem rotação automática. Preserve a chave anterior e um backup validado. Planeje e teste a migração em ambiente isolado antes de trocar a chave em produção.`

**Aceitação** executar `node scripts/admin.mjs` e conferir que a lista não contém importação ou rotação. A nova seção deve exigir teste prévio.

**Corrigido e verificado** a lista de comandos não contém importação ou rotação. A seção agora orienta preservar a chave e testar a migração em ambiente isolado.

### P03 — Teste de backup externo ignora a indicação de arquivo

**Alto · procedimento incorreto · `docs/10-guia-de-publicacao.md:54`**. `testar-restauracao` copia o banco configurado e não lê um argumento de arquivo. O operador poderia considerar validada uma cópia externa nunca aberta.

**Corrigido nesta revisão.** A linha agora explica o escopo do comando e aponta para o procedimento isolado do guia de backup.

**Aceitação aprovada** o link relativo resolve. Em diretórios temporários separados, `testar-restauracao`, `backup <arquivo>` e `restaurar <arquivo>` retornaram código 0, e `PRAGMA integrity_check` no banco restaurado retornou `ok`. Foi usado banco vazio de teste, sem dados reais. A verificação comprova o fluxo técnico básico, sem validar dados de produção.

### P04 — Restauração de incidente sem arquivo de entrada

**Alto · procedimento incorreto · `docs/04-plano-de-resposta-a-incidentes.md:25`**. O comando anterior sem argumento falhava e não explicava a parada necessária do servidor.

Substituir a etapa 6 inteira por `6. **Recuperar** Se necessário, pare o servidor e execute` seguido do comando `node --no-warnings scripts/admin.mjs restaurar <arquivo-de-backup>` e da frase `Siga o procedimento de validação do guia de backup e reative o servidor.`

**Aceitação** conferir no CLI que `restaurar` exige um arquivo e executar o fluxo em diretório temporário conforme P03.

**Corrigido e verificado** sem arquivo, o CLI recusou a operação. Com backup de teste em diretório temporário, a restauração retornou código 0. O link para o guia resolve.

### P05 — Retenção de backups apresentada como prazo garantido

**Alto · informação desatualizada · `docs/02-politica-de-retencao-e-exclusao.md:14-15`**. A política anterior apresentava um prazo fixo. `BACKUP_KEEP` limita quantidade, e a frequência é configurável. Cópias externas não são apagadas pela rotação local.

Na linha 14, substituir o prazo por `Até BACKUP_KEEP cópias locais (padrão 14)` e a descrição por `A mais antiga é removida na rotação local`. Na linha 15, substituir o prazo por `Depende da frequência, retenção e cópias externas` e a descrição por `Definir e verificar a política de expiração em cada destino externo`.

**Aceitação** conferir em `server/server.js` a rotação por quantidade e em `docs/10-guia-de-publicacao.md:39` a ausência de exclusão remota pelo comando de cópia.

**Corrigido e verificado** a tabela distingue quantidade local, frequência e política de expiração externa.

### P06 — Exclusão de conta sem confirmação explícita

**Médio · procedimento incorreto · `docs/02-politica-de-retencao-e-exclusao.md:7`**. O CLI exige confirmação e a operação apaga dados. A instrução anterior abreviada causava falha no procedimento e omitia o efeito da confirmação.

Na linha 7, substituir o conteúdo da última célula por `Mais > Privacidade > Excluir conta` ou `node --no-warnings scripts/admin.mjs excluir-conta <email> --confirmo`, após conferir a conta e preservar a exportação necessária. A exclusão é irreversível.

**Aceitação** conferir a exigência de `--confirmo` em `scripts/admin.mjs:136`. Não executar a exclusão em conta real para validar a documentação.

**Corrigido e verificado** a linha informa o e-mail, a confirmação e o efeito irreversível. A exigência foi conferida no código do CLI.

### P07 — Prazo de resposta generalizado

**Médio · informação desatualizada · `docs/03-direitos-dos-titulares.md:3`**. A redação anterior aplicava o prazo de 15 dias a todos os direitos. A ANPD distingue confirmação/acesso simplificado e declaração completa.

Substituir por `Para confirmação e acesso, disponibilize o formato simplificado imediatamente ou a declaração completa em até 15 dias, conforme o art. 19 da LGPD. O contador do app é uma referência operacional. Confirme os prazos específicos dos demais pedidos com a assessoria jurídica.`

**Aceitação** confrontar o texto com a seção de confirmação e acesso da [ANPD](https://www.gov.br/anpd/pt-br/assuntos/titular-de-dados/direito-dos-titulares). Solicitar revisão jurídica antes de uso oficial.

**Corrigido e conferido** o procedimento distingue as duas formas de resposta e remete à ANPD. A página pública em `server/legal.js` também distingue os prazos. A redação jurídica ainda deve passar por revisão profissional antes da publicação.

### P08 — Condição de reembolso em dobro restrita à má-fé

**Médio · informação desatualizada · `docs/08-politicas-comerciais.md:23`**. A formulação anterior podia orientar uma política futura de cobrança inadequada. O STJ descreve a boa-fé objetiva e a exceção de engano justificável.

Substituir por `Cobrança indevida: avaliar a restituição em dobro conforme o art. 42, parágrafo único, do CDC, considerando a boa-fé objetiva e a exceção de engano justificável. Submeter a política à revisão jurídica antes de cobrar.`

**Aceitação** comparar com o [Informativo 803 do STJ](https://scon.stj.jus.br/jurisprudencia/externo/informativo/?livre=%40CNOT%3D020568). A política não deve exigir prova de má-fé subjetiva como condição geral.

**Corrigido e conferido** a cláusula distingue valores pagos em excesso, boa-fé objetiva e engano justificável. A revisão jurídica continua necessária antes de iniciar cobranças.

### P09 — Exclusão de cliente não contempla vínculos financeiros

**Médio · procedimento incorreto · `docs/03-direitos-dos-titulares.md:9`**. O servidor bloqueia exclusão de cliente com histórico de pacotes. A instrução anterior podia deixar um pedido sem tratamento.

Acrescentar após a ação do salão `Se o sistema bloquear a exclusão por histórico de pacotes, registre o impedimento, avalie a obrigação de retenção e responda à titular com orientação jurídica.`

**Aceitação** conferir o bloqueio em `server/store.js:224` e verificar que a orientação não promete exclusão automática.

**Corrigido e conferido** o procedimento prevê registrar o impedimento e responder à titular com orientação jurídica.

### P10 — Instalação sem Docker omite carregamento do ambiente

**Médio · documentação ausente · `README.md:8` e `README.md:95`**. O processo lê `process.env`. O comando simples não carrega `.env` automaticamente. Em produção, a ausência de chave bloqueia a inicialização.

Após o comando local, acrescentar `Para carregar um arquivo .env local com Node 22.13+, use node --env-file=.env --no-warnings server/server.js. Em produção, forneça as variáveis pelo gerenciador de segredos da hospedagem e configure o diretório persistente.`

**Aceitação** verificar a opção com `node --help` e testar apenas com um arquivo de ambiente e diretório temporários. Confirmar que a chave não é versionada.

**Corrigido e conferido** o README explica o carregamento local e a configuração da hospedagem. A opção `--env-file` foi testada com um arquivo temporário sem segredos.

### P11 — Backup manual no Compose usa destino padrão diferente

**Médio · procedimento incorreto · `docs/10-guia-de-publicacao.md:47`**. O CLI usa `DATA_DIR/backups` por padrão, enquanto o guia orienta copiar o volume de `BACKUP_DIR`. Uma cópia manual podia ficar fora do destino monitorado.

Substituir o comando por `docker compose run --rm app node scripts/admin.mjs backup /backups/pre-atualizacao.db` e acrescentar `Confirme a cópia fora do servidor antes de atualizar.`

**Aceitação** conferir que o Compose monta `backups:/backups` e que o CLI aceita o caminho como primeiro argumento. Em ambiente de teste, confirmar a existência do arquivo no volume.

**Corrigido e conferido** o guia fornece o destino explícito. O caminho foi validado com banco temporário e a montagem foi conferida no Compose. A execução do volume Docker real permanece dependente do ambiente de publicação.

### P12 — Guia de teste físico sugere HTTP na rede local sem ressalva

**Médio · clareza · `docs/11-roteiro-de-teste-no-celular.md:3`**. A orientação anterior permitia interpretar HTTP por IP como suficiente para recursos da PWA e câmera.

Substituir `(ou na mesma rede Wi-Fi, usando o endereço do computador)` por `(use HTTPS também na rede Wi-Fi para testar instalação e câmera; HTTP por IP pode limitar esses recursos)`.

**Aceitação** o roteiro deve exigir HTTPS para os testes de instalação e câmera e distinguir o teste básico por HTTP.

**Corrigido e conferido** o roteiro exige certificado confiável para instalação, offline e câmera e limita HTTP a testes básicos. A referência é a [especificação de contextos seguros](https://www.w3.org/TR/secure-contexts/).

### P13 — Controles de segurança descritos sem a condição da chave

**Médio · clareza · `docs/09-checklist-de-conformidade.md:10`**. A marca de implementação podia ser interpretada como evidência de criptografia efetiva no ambiente.

Substituir a célula de evidência por `AES-256-GCM para dados pessoais no servidor quando SALAO_CHAVE está ativa. ⛔ Verificar a chave em produção e testar em banco descartável. Dados locais no aparelho não são criptografados.`

**Aceitação** conferir `server/config.js` e `docs/07-seguranca-controles-e-ameacas.md:42`. A célula distingue servidor e aparelho.

**Corrigido e conferido** o checklist distingue a chave no servidor dos dados locais e indica o teste automatizado.

### P14 — Contato de segurança ainda sem canal operacional

**Médio · documentação ausente · `SECURITY.md:5-7`**. O relato privado dependia de um canal ainda não definido. A lacuna impedia encaminhar relatos pelo canal dedicado.

Habilitar o reporte privado do GitHub e indicar o formulário em `SECURITY.md`. Informar os dados necessários à reprodução e evitar prometer um prazo sem acordo com o mantenedor.

**Aceitação** confirmar que a API retorna `enabled: true`, conferir o formulário e validar o recebimento com um teste coordenado pelo mantenedor.

**Canal habilitado e documentado** a API do GitHub retornou `enabled: true` após a habilitação do reporte privado. `SECURITY.md` aponta para o formulário do repositório. O recebimento de uma mensagem real e o prazo de resposta ainda precisam ser validados pelo mantenedor.

### P15 — Referência ao arquivo de licença em checklist é imprecisa

**Baixo · informação desatualizada · `docs/09-checklist-de-conformidade.md:36`**. A expressão anterior sem código de terceiros ignorava ferramentas de desenvolvimento declaradas.

Substituir a evidência por `LICENSE para o código do projeto. Dependências de desenvolvimento e licenças inventariadas em docs/licencas.md.`

**Aceitação** comparar com `package.json` e `docs/licencas.md`. A frase deve distinguir o código do projeto das dependências.

**Corrigido e conferido** o checklist referencia a licença do projeto e o inventário das dependências.

### P16 — Referência abreviada a documento de backup

**Baixo · referência · `docs/07-seguranca-controles-e-ameacas.md:23`**. A referência anterior `docs/06` não era um caminho de arquivo navegável.

Substituir `docs/06` por `[guia de backup](06-backup-e-continuidade.md)`.

**Aceitação** resolver o link a partir de `docs/` e confirmar que o arquivo existe.

**Corrigido e verificado** a tabela contém um link relativo cujo destino existe.

## Resultado da verificação

Não foram encontrados links Markdown relativos com destino inexistente na varredura inicial. Referências em texto simples foram avaliadas separadamente. P03 foi aplicada e verificada com banco temporário vazio. P01, P02, P04, P05, P06, P07, P08, P09, P10, P11, P12, P13, P15 e P16 foram corrigidos e verificados. Em P14, o canal foi habilitado e documentado. O teste de recebimento permanece pendente. Não foram executados testes em produção, revisão jurídica profissional, teste em celular físico ou publicação Docker.
