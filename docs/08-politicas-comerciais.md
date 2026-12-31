# Políticas comerciais (para quando houver cobrança, publicidade ou depoimentos)

> Hoje o app não cobra, não tem publicidade, depoimentos nem IA. Estas regras já ficam definidas para o dia em que isso mudar. Revise com advogado(a): CDC (Lei 8.078/90), Decreto 7.962/13 (comércio eletrônico), Lei 14.181/21, CONAR, LGPD.

## Identificação do fornecedor (Decreto 7.962/13, art. 2º)
Em todas as páginas de venda e nos Termos: razão social, CNPJ, endereço físico e eletrônico, e-mail e telefone de atendimento. No app: variáveis `EMPRESA_NOME`, `EMPRESA_CNPJ`, `CONTATO_EMAIL`, `ENCARREGADO` preenchem as páginas /privacidade e /termos. **Preencha antes de publicar.** Campos vazios aparecem destacados em amarelo.

## Preços e cobrança
- Mostrar o preço total (com impostos e taxas) antes da contratação, na moeda local, sem taxas escondidas.
- Informar periodicidade, data de cobrança, forma de pagamento, o que está incluso e o que é extra.
- Enviar e-mail de confirmação com resumo do contrato e valor; avisar 30 dias antes de qualquer reajuste.
- Cobrança recorrente só com consentimento claro; nada de caixa pré-marcada; recibo/nota fiscal conforme a legislação.
- Teste grátis: informar quando termina e quanto passa a custar; não cobrar sem aviso.

## Cancelamento
- Cancelar tão fácil quanto contratar, pelo mesmo canal (botão no app) sem ligar para ninguém e sem multa.
- Cancelamento vale ao fim do período já pago ou imediatamente, conforme informado; sem "retenção" enganosa.
- Antes de cancelar, o app lembra de exportar o backup. Dados excluídos conforme docs/02.

## Reembolso
- Contratação à distância: 7 dias de arrependimento com devolução integral (CDC art. 49), por meio do mesmo pagamento, em até 10 dias úteis.
- Falha do serviço que impeça o uso: crédito proporcional ou devolução do período afetado.
- Cobrança indevida: avaliar a restituição em dobro dos valores pagos em excesso conforme o art. 42, parágrafo único, do CDC, considerando a boa-fé objetiva e a exceção de engano justificável. A má-fé subjetiva não é requisito geral. Submeter a política à revisão jurídica antes de cobrar. Consulte o [Informativo 803 do STJ](https://scon.stj.jus.br/jurisprudencia/externo/informativo/?livre=%40CNOT%3D020568).

## Publicidade
- Identificar anúncios como anúncios; não prometer o que o app não faz; comparações com concorrentes só com prova.
- Mensagens a clientes do salão: só com consentimento, com identificação do salão e forma simples de parar (o app já inclui "responda PARAR" e o botão no cartão).
- Descontos e prêmios: regras completas visíveis (o app mostra prazo, valor e condições no cartão).

## Depoimentos
- Somente de pessoas reais, com autorização escrita, indicando se houve pagamento ou vantagem; sem edição que mude o sentido; sem depoimentos fictícios. Os dados "(exemplo)" do app são sempre rotulados.

## Licenças
- O servidor não declara dependências de produção de terceiros. O projeto mantém ferramentas de desenvolvimento em `package.json`. Revise as licenças ao adicionar ou atualizar pacotes e mantenha o inventário em [`docs/licencas.md`](licencas.md), com nome, versão e licença conferida nos metadados do pacote e no lockfile.
- Licença deste código: ver `LICENSE`.

## Transparência sobre IA
O app não usa IA em nenhuma função. Se isso mudar: avisar na tela quando o conteúdo for gerado por IA, explicar a lógica e permitir pedir revisão de decisões automatizadas (LGPD, art. 20); não enviar dados pessoais de clientes a serviços de IA sem base legal e contrato de operador.


## Agendamento online: preço e cancelamento

- O preço de cada serviço aparece na página antes do pedido (art. 31 do CDC); sem preço cadastrado, aparece "valor a combinar" de forma explícita.
- A política de cancelamento e faltas é exibida e exigida (caixa de ciência), e o pedido registra que ela foi aceita.
- O sinal por Pix é opcional e configurado pelo salão: quando ativo, a página mostra o valor, o código Pix e o prazo para pagar antes do pedido ser enviado. Pedido com sinal que passa do prazo sem pagamento é cancelado sozinho e libera o horário. A regra de devolução do sinal deve constar na política de cancelamento do salão. O app não processa pagamento: quem confere o Pix e marca o sinal como recebido é a dona.
