# Meu Salão

App completo para salão de manicure: clientes, agenda, atendimentos, gastos, resumo do mês, cartão fidelidade com QR, gift card, indicação, cashback e lembrete de retorno. Login na nuvem, funciona offline e sincroniza entre aparelhos.

## Rodar
Precisa de Node 22.13 ou mais novo. O servidor não declara dependências de produção de terceiros. Para executar as ferramentas de desenvolvimento e os testes, instale as dependências com `npm ci`. Para conferir os arquivos de distribuição, rode `npm run conferir-publicacao`. A validação da configuração no destino usa `node scripts/admin.mjs verificar-config`, conforme o guia de publicação.

    node --no-warnings server/server.js
    # abre http://localhost:8080

O comando usa as variáveis do ambiente do processo. Para carregar um arquivo `.env` local com Node 22.13+, use `node --env-file=.env --no-warnings server/server.js`. Se copiar `.env.example`, ajuste `DATA_DIR` e `BACKUP_DIR` para caminhos graváveis no seu sistema. Não versione o arquivo `.env`.

Todas as variáveis estão em `.env.example`. As principais: `SALAO_CHAVE` (criptografia dos dados pessoais, gere com `node scripts/admin.mjs gerar-chave`), `TRUST_PROXY=1` (atrás de proxy HTTPS), `FORCE_HTTPS`, `ALLOW_SIGNUP=false` (depois de criar as contas), `EMPRESA_*` (páginas legais), `BACKUP_DIR`, `METRICS_TOKEN`, `ALERT_WEBHOOK_URL`.

## Visual, menu e acessibilidade (v3.0)
- Paleta marrom e vinho, claro/escuro/alto contraste, letra A/A+/A++ e reduzir animações (menu → Acessibilidade; fica salvo no aparelho).
- Menu hambúrguer no celular e tablet; barra lateral fixa no PC (≥1024px). Busca em qualquer tela com `/` ou Ctrl+K.
- Alertas coloridos (vermelho = urgente, âmbar = atenção, azul = para fazer, verde = boa notícia), com sino e contador.
- Início: projeção de receita do mês (recebido + agendado × (1 − taxa de falta recente) + ritmo), meta, ponto de equilíbrio, receita por hora, ocupação, retorno e novas clientes.
- Clientes: ordenar por nome/gasto/recente/antiga; cada cliente mostra total, ticket, frequência de volta, taxa de falta e serviço favorito.

## Agenda: bloqueios, mês e profissionais (v3.1)
- **Bloqueios** (Agenda → Bloqueios): almoço, folgas e horários pontuais. Valem na agenda (aviso ao marcar) e somem do link de agendamento online.
- **Mês**: calendário com confirmados (verde), a confirmar (âmbar) e pedidos (vermelho) por dia; toque no dia para abrir.
- **Profissionais** (Equipe): nome e % de comissão. Horários e atendimentos levam a profissional; profissionais diferentes podem atender no mesmo horário; filtro na agenda; o relatório do mês mostra a comissão a pagar.

## Lembretes do dia (v3.2)
Menu → Lembretes do dia: três listas com WhatsApp de um toque (mensagem pronta, cliente marcada como avisada, contador "X de Y enviados"): confirmar amanhã, lembrar quem vem hoje e chamar para voltar (prêmio liberado e passou do prazo). Quem pediu para não receber mensagens não ganha botão. O texto do lembrete de hoje pode ser ajustado em `mensagemLembrete` nas regras. Também há **Aniversariantes da semana**: o aniversário é opcional, guardado só como dia e mês (sem ano), e a mensagem leva o mimo definido em Ajustes. O envio continua manual (abre o WhatsApp); envio automático exigiria um serviço pago da API do WhatsApp.

## Lista de espera (v3.4)
Agenda → Lista de espera, ou o botão na ficha da cliente: serviço, período (manhã/tarde/noite) e observação. Quando um horário é cancelado ou marcado como falta, o app mostra quem da lista combina (período e serviço) com o WhatsApp pronto e atalho para agendar. Ao agendar a cliente, ela sai da lista. Fica guardada na ficha da cliente: é apagada junto com ela e entra no pedido de cópia dos dados. Quem pediu para não receber mensagens não é sugerida.

## Contador, avaliação, pacotes e portfólio (v3.5)
- **Contador:** Relatório → "Receitas (CSV)" e "Despesas (CSV)". Separador `;` e vírgula decimal (abre direto no Excel), sem nome de cliente.
- **Avaliação:** a lista Lembretes tem "Pedir avaliação" (atendimentos dos últimos 3 dias). Quando a cliente responder, edite o atendimento e registre a nota (1 a 5) e o comentário. A média aparece no Início e na ficha da cliente; nota 1 ou 2 gera alerta por 14 dias.
- **Pacotes:** na ficha, "Vender pacote" (nome, sessões, preço, validade). No atendimento, pagamento "Pacote" usa uma sessão (valor = preço ÷ sessões, reconhecido como receita no dia do uso). O Início mostra "Pacotes a realizar" (já recebido, ainda não usado). Alertas de pacote vencendo (14 dias) e de última sessão. O dinheiro do pacote em si você registra como preferir fora do app: o app só reconhece a receita sessão a sessão.
- **Portfólio:** Menu → Portfólio de fotos (até 12). As fotos aparecem na página pública de agendamento, que só existe com o agendamento online ligado. Só ficam públicas as fotos marcadas como portfólio; as fotos de referência das clientes nunca são públicas.

## Publicação e conferências (v3.6)
Comandos `admin`: `verificar-config` (o que falta antes de publicar) e `testar-restauracao` (prova que o backup abre). Roteiro de teste no celular: [docs/11-roteiro-de-teste-no-celular.md](docs/11-roteiro-de-teste-no-celular.md).

## Simplicidade e dias fechados (v3.7)
- **Funções do app** (Ajustes): liga e desliga estoque, pacotes, lista de espera, aniversário, avaliação, portfólio e profissionais. Desligado some do menu e das telas, e os dados continuam guardados.
- **Assistente da primeira vez** (`#/comecar`, convite no Início): horário, dias, almoço, serviços com duração e preço, e ligar o agendamento pelo link.
- **Dias fechados:** Agenda → Bloqueios aceita período (férias) e o botão de feriados nacionais do ano (inclui Carnaval e Sexta-feira Santa); remova os que você trabalha.
- Ajustes também edita as mensagens de lembrete, horário vago e avaliação.

## Cliente, dinheiro e importação (v4.0)
- **Link do horário** (`/m/…`): vai na mensagem de confirmação/lembrete; a cliente confirma, remarca ou cancela sozinha até X horas antes (Agendamento online → prazo). Depois do prazo, só pelo WhatsApp. A dona vê um alerta e, em cancelamentos, a lista "Horários que vagaram" oferece o horário a quem está na lista de espera.
- **Sinal por Pix**: em Agendamento online, informe a chave e o % do sinal. A cliente vê QR e "copia e cola" depois de pedir o horário; você marca "Sinal recebido" na agenda. O app não confere o pagamento. A chave Pix fica pública na página de agendamento.
- **Fiado e Caixa** (só dona): escolha "Fiado" no pagamento; em Menu → Caixa e a receber você dá baixa, cobra pelo WhatsApp e fecha o dia (entradas por forma, dinheiro esperado x contado, resumo para copiar).
- **Comanda**: "Outro serviço nesta visita" soma serviços numa visita (conta uma visita; relatórios e lucro separam por serviço).
- **Importar contatos** (.vcf, .csv ou seletor do Android) e **Duplicadas** (juntar cadastros). Importadas entram **sem autorização de mensagens** até a dona marcar "Ela autorizou".
- **Google e endereço**: link de avaliação (enviado a nota 4–5), endereço, "Como chegar" e `{endereco}` nas mensagens. Menu → Agenda: densidade compacta/padrão/grande.

## Mais ideias do Master UP (v4.1)
- **Prazo do sinal**: pedido com sinal que não é pago no prazo (Agendamento online, padrão 24 h) é cancelado sozinho e o horário volta a ficar livre. A cliente vê o prazo e o Pix também na página do link do horário.
- **Intervalo entre atendimentos**: folga em minutos que o link da cliente respeita antes e depois de cada horário.
- **Relatório**: cancelamentos por mês (pela cliente, pelo salão, sem sinal) e retenção (quantas voltaram, quem sumiu há mais de 90 dias).
- **Lista de bloqueio**: na ficha, "Bloquear pedidos pelo link" (sugerido a partir de 3 faltas). Ela continua podendo ser agendada por você.
- **Mensagens novas**: aviso de cancelamento, convite para o próximo horário e agradecimento pela avaliação (editáveis em Ajustes).
- **Venda de produto** (Estoque → produto → Vender): entra nas receitas e no caixa, baixa o estoque; só a dona.
- **Cor do painel**: Menu → Cor (vale no tema claro).

## Retorno da cliente
Depois de registrar um atendimento, o app sugere agendar o retorno na data em que aquela cliente costuma voltar (média dos intervalos dela, entre 7 e 45 dias, pulando domingo), já com o mesmo serviço e valor. Em Mais > Retornos cada cliente tem os botões Agendar e WhatsApp.

## Estoque e lucro por serviço

Mais > Estoque e lucro (só a dona): cadastre produtos (quantidade, custo por unidade, aviso de mínimo), monte a ficha técnica de cada serviço e, a cada atendimento, o consumo baixa do estoque sozinho. "Chegou mais" já lança o gasto em Esmaltes e produtos. O Início mostra o lucro por serviço (receita menos custo dos produtos) e avisa produtos acabando. Custos e estoque não são enviados às funcionárias.

## Ficha da cliente

Na página da cliente: cores favoritas, formato, tamanho, manias, cuidados de saúde (só salva com a caixa "a cliente concordou") e até 12 fotos de referência das unhas, reduzidas no aparelho. As preferências aparecem na agenda e na tela de atender. Tudo é apagado junto com a cliente e entra no pedido de cópia dos dados.

## Agendamento online

Mais > Agendamento online (só a dona): liga o link `/agendar/<seu-salao>`, define expediente, dias, antecedência, serviços e duração. A cliente escolhe um horário livre e envia um **pedido**; ele aparece na agenda como "Solicitado" (segura o horário) e só vira horário quando você aprova. Aprovar cria a cliente se for nova (com o consentimento dado no pedido) e já abre o WhatsApp com a confirmação; recusar também prepara o aviso. A página pública mostra o preço de cada serviço (ou "valor a combinar") e a sua política de cancelamento e faltas, que a cliente precisa aceitar para enviar o pedido. Ela não mostra dados de ninguém.

## Relatório do mês

Mais > Relatório do mês: resumo, comparação com o mês anterior, lucro por serviço, gastos, pagamentos, clientes e faltas. "Imprimir / salvar em PDF" usa o diálogo do navegador.

## Agenda

Alternador Dia/Semana, botão "Confirmar amanhã" (abre o WhatsApp com a mensagem pronta para cada cliente que aceita mensagens) e taxa de falta do mês (faltas ÷ concluídos + faltas) com o valor que deixou de entrar.

## Equipe
Verificação em dois fatores: Mais > Conta e backup (app autenticador + 8 códigos de reserva).

Mais > Equipe: a dona cria o acesso de cada funcionária (e-mail + senha inicial). Ela agenda, atende, cadastra e vê clientes, mas não vê gastos nem resultado, não muda ajustes e não exclui clientes ou atendimentos. Desativar ou remover corta o acesso na hora.

## Segurança, privacidade e LGPD
Veja `docs/`: tratamento e bases legais (01), retenção (02), direitos dos titulares (03), incidentes (04), contrato de operador (05), backup e chaves (06), controles e ameaças (07), políticas comerciais (08) e o **checklist de conformidade (09)**. Páginas servidas pelo app: `/privacidade`, `/termos`, `/cookies`. Ferramentas de administração: `node --no-warnings scripts/admin.mjs`.

## Publicar
Guia completo: `docs/10-guia-de-publicacao.md`. Com Docker: copie `.env.example` para `.env`, ajuste o `Caddyfile` com seu domínio e rode `docker compose up -d` (HTTPS automático). Sem Docker, configure as variáveis no gerenciador de segredos da hospedagem e execute `node --no-warnings server/server.js` atrás de um proxy HTTPS. Configure `DATA_DIR` em disco persistente.

Qualquer hospedagem que rode Node com disco persistente (Fly.io, Railway, Render com disco, VPS). Precisa de HTTPS para instalar como app e para a câmera do QR. Faça backup da pasta `DATA_DIR`.

## API

Consulte o [contrato OpenAPI](docs/openapi.json) e o [guia da API](docs/api.md).

## Como funciona
- `public/`: o app (PWA, JS puro). Dados no aparelho (IndexedDB) e sincronizados com o servidor; em conflito vale a última alteração.
- `server/`: API, SQLite, senha com scrypt, sessões de 90 dias, limite de tentativas.
- Páginas públicas sem login: `/c/<token>` cartão da cliente, `/g/<token>` gift card, `/entrar/<salao>` cadastro pelo QR do salão (com consentimento LGPD).

## Testes

    npm ci                              # instala ferramentas de desenvolvimento
    npm test                            # suíte de unidade, API e segurança
    npm run check                       # verificações estáticas e de integridade
    node scripts/verificar-dependencias.mjs
    npm run e2e                         # suíte completa de navegador com Playwright
    npm run conferir-publicacao          # checklist automatizado para publicação

A suíte E2E inclui os cenários de navegador definidos no script `e2e` de
`package.json`, incluindo sincronização, telas, consentimento, gift card e
convergência multi-operação. Ela requer o Chromium compatível com Playwright.
Em CI, consulte o workflow para a instalação do navegador.

## Limites conhecidos
- Os dados guardados no aparelho não são criptografados. Sem e-mail. A recuperação de senha usa um código mostrado uma vez ao criar a conta (ou gerado em Mais > Conta e backup). Quem perder senha e código perde o acesso.
- Leitura de QR pela câmera só em Chrome/Android; em outros, digite o código.
- WhatsApp abre a mensagem pronta, o envio é manual (envio automático exige a API oficial paga).
- Não testado em celular físico.
- O link do horário só funciona depois que o app sincronizou o horário com o servidor (se a dona enviar a mensagem sem internet, a cliente pode ver "link não encontrado" até a sincronização).
- O sinal Pix é informativo: o app não confirma o pagamento e não devolve sinal; a decisão de devolver ou manter é da dona.
- Fiado não tem juros nem parcelas.
- A lista de bloqueio responde "não foi possível" sem dizer o motivo, mas quem testar vários telefones pode deduzir quem está bloqueada (o limite de 6 pedidos por hora por aparelho reduz isso).
- A funcionária consegue, pelo servidor, gravar clientes e horários (inclusive marcar bloqueio e sinal): as restrições dessas telas são de interface. Produtos, vendas, gastos e configurações ficam bloqueados no servidor.
