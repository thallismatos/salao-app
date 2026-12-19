# Registro das operações de tratamento, finalidades e bases legais

> Rascunho técnico para apoiar a LGPD (art. 37: registro das operações). Revise com advogado(a) antes de usar como documento oficial.
> Versão 2026-12-14.

## Papéis
| Dados | Controlador | Operador |
|---|---|---|
| Conta do salão (e-mail, senha em hash, nome do salão, aceite, histórico de segurança) | Quem opera a plataforma (você, ou a empresa que a oferecer) | Hospedagem |
| Dados das clientes do salão (nome, WhatsApp, atendimentos, consentimento) | **O salão** | Quem opera a plataforma; hospedagem como suboperador |

Se você usa o app só no seu próprio salão, você é a controladora dos dois grupos e a hospedagem é a operadora.

## Operações de tratamento
| # | Operação | Dados | Titular | Finalidade | Base legal (art. 7º) | Retenção | Compartilhamento |
|---|---|---|---|---|---|---|---|
| 1 | Criar e manter a conta | e-mail, hash da senha, nome do salão | Dona do salão | Dar acesso ao app | V, execução de contrato | Até excluir a conta | Hospedagem |
| 1b | Acesso de funcionárias | nome, e-mail, hash da senha, último acesso | Funcionária | Permitir que a equipe use agenda e atendimento sem ver o financeiro | V e IX | Até a dona remover a funcionária ou excluir a conta | Hospedagem |
| 2 | Aceite dos termos | data, versão aceita | Dona do salão | Prova de ciência dos termos | IX, legítimo interesse; II | Enquanto a conta existir | Nenhum |
| 3 | Histórico de segurança | evento, data, IP truncado | Dona do salão | Segurança e prevenção a fraude; mostrar atividade da conta | IX, legítimo interesse | 180 dias | Nenhum |
| 4 | Cadastro de cliente | nome, WhatsApp, origem, observações | Cliente | Agenda, atendimento, identificação no cartão | V, execução de contrato | Enquanto houver relação; revisão após 24 meses sem visita | Hospedagem |
| 5 | Atendimentos e pagamentos | data, serviço, valor, forma de pagamento | Cliente | Fidelidade, crédito, financeiro, obrigações contábeis | V e II | Dados da cliente: como item 4. Valores: mantidos sem identificar a cliente após exclusão | Hospedagem; contador do salão (fora do app) |
| 6 | Mensagens por WhatsApp | WhatsApp, nome | Cliente | Lembretes de retorno, confirmação de horário, avisos do cartão | I, consentimento (livre, informado, específico, revogável) | Até revogar | O WhatsApp (envio feito pelo salão, do aparelho dela) |
| 7 | Cartão público por link/QR | primeiro nome, carimbos, crédito | Cliente | Mostrar o cartão à cliente | V | Enquanto o cadastro existir | Nenhum |
| 8 | Indicação | vínculo indicada/indicadora | Cliente | Bônus de indicação | V | Como item 4 | Nenhum |
| 9 | Gift card | nome de quem recebe/presenteia (opcional), valor | Compradora e presenteada | Venda e uso do vale | V | Até a validade + 5 anos para o financeiro | Nenhum |

## Dados sensíveis, crianças e decisões automatizadas
- **Sensíveis (art. 5º, II):** não coletados por padrão. O campo "observações" é livre: oriente a equipe a **não** anotar saúde ali. Existe um campo próprio, "Cuidados de saúde" (alergias, pele, unhas fracas) na ficha da cliente, que só é salvo com a caixa "a cliente concordou" marcada (a data fica registrada); use só quando necessário ao atendimento e apague se ela retirar o consentimento. Esses dados são criptografados no servidor, entram no pedido de cópia dos dados e são apagados junto com a cliente.
- **Aniversário (opcional):** guardado só como dia e mês, sem ano de nascimento, para enviar parabéns e um mimo. Não é usado para mensagem se a cliente pediu para não receber mensagens; entra no pedido de cópia dos dados e é apagado com a cliente.
- **Pacotes e avaliação:** o pacote fica na ficha (nome, sessões, preço, validade) e a nota/comentário no atendimento; entram no pedido de cópia e são apagados com a cliente (o comentário é limpo no atendimento anonimizado).
- **Portfólio público:** fotos só de unhas, publicadas pela dona com confirmação de que a cliente concordou. Não são enviadas ao servidor com identificação de cliente e podem ser retiradas a qualquer momento.
- **Fotos de referência:** fotos das unhas (sem rosto), reduzidas no aparelho, até 12 por cliente; apagadas junto com a cliente.
- **Crianças:** não são público-alvo. Se atender menores, o cadastro deve ser feito com o responsável.
- **Decisões automatizadas/IA:** nenhuma. Prêmios e créditos seguem regras fixas e transparentes.

## Consentimento (item 6): como o app prova
Cadastro pelo QR grava `consentimento = { em, canal, versao, texto }`. Cadastro feito pelo salão grava `{ em, canal: 'salao' }` quando a caixa "Autorizou receber mensagens" é marcada (o salão deve ter obtido o ok da cliente). A revogação (`revogadoEm`) é feita pela cliente no cartão e **não pode ser desfeita pelo salão**; só a própria cliente pode voltar a aceitar.

**Regra de mensagens (desde a versão 4.2.0):** o app só monta lembretes, retornos e avisos de WhatsApp para quem tem `consentimento` registrado e não revogado. Cadastro manual com a caixa desmarcada, contatos importados e clientes antigas sem registro **não recebem** mensagens até a dona marcar "Ela autorizou receber mensagens" na ficha. A tela de Privacidade mostra quantas clientes estão em cada situação.

## Revisão
Revisar este registro a cada nova funcionalidade que use dados pessoais (por exemplo, envio automático de mensagens, pagamentos online, análise de comportamento) e pelo menos uma vez por ano.


## Agendamento online (pedidos de horário)

- **Dados:** nome, WhatsApp, serviço, dia/hora e recado opcional, informados pela própria cliente, com aceite de mensagens sobre o horário (versão da política e data registradas).
- **Base legal:** consentimento (mensagens) e execução de contrato/procedimentos preliminares (marcar o atendimento).
- **Ciclo de vida:** o pedido fica na agenda como "Solicitado". Ao aprovar, a cliente é cadastrada (ou o horário entra na ficha de quem já existe) e os dados do pedido são removidos do horário. Ao recusar, são removidos. Pedidos **sem sinal** esquecidos devem ser respondidos ou recusados: não expiram sozinhos. Pedidos **com sinal** que passam do prazo (`prazoSinalH`) sem pagamento são cancelados automaticamente pelo servidor e o horário é liberado.
- **Proteções:** limite de pedidos por IP, por salão e por WhatsApp; a lista pública de horários livres não expõe dados de ninguém.


## Novidades v4.0 e dados pessoais
- **Token do horário** (`agendamentos.token`): link secreto e não adivinhável (16 caracteres) que dá à própria cliente acesso ao seu horário (serviço, data, hora, valor). Não expõe nome, telefone nem histórico; os logs mascaram o token.
- **Sinal Pix**: o app guarda só o valor combinado e a data em que a dona marcou como recebido; não há dados bancários da cliente. A chave Pix do salão é pública na página de agendamento.
- **Fiado**: registra o valor devido e a forma de recebimento; é dado financeiro do salão, visível só à dona. Excluir a cliente anonimiza o atendimento, como antes.
- **Importação de contatos**: só a dona importa; contatos entram marcados `importada` e **sem consentimento**: não recebem lembretes nem promoções até a dona registrar que a cliente autorizou. O arquivo é lido no aparelho e descartado; nada é enviado a terceiros.
- **Mesclar duplicadas**: preserva a revogação de consentimento de qualquer uma das cadastros.
- **Venda de produto** (`vendas`): pode citar a cliente. Entra na exportação "meus dados" e, ao excluir a cliente, perde o vínculo com ela (o valor permanece só para o financeiro). Bloqueio de pedidos pelo link (`bloqueioOnline`) é anotação interna do salão.
