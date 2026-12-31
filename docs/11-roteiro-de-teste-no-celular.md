# Roteiro de teste no celular (30 minutos)

Faça com o app em HTTPS, de preferência no seu celular e no de outra pessoa. Para testar instalação, funcionamento offline e câmera, use um endereço HTTPS com certificado confiável no aparelho. Na rede Wi-Fi, o endereço HTTP do computador pode servir para testes básicos, com limitações nesses recursos. Consulte a [definição de contexto seguro](https://www.w3.org/TR/secure-contexts/). Marque cada item. Se algo falhar, anote o passo e o que apareceu na tela.

## 1. Instalar e abrir
- [ ] Abrir o endereço no Chrome (Android) ou Safari (iPhone) e "Adicionar à tela inicial".
- [ ] Abrir pelo ícone: abre em tela cheia, com as cores vinho e marrom.
- [ ] Entrar com sua conta. Se tiver 2FA, entrar com o código.
- [ ] Menu hambúrguer abre, fecha e leva às telas. Letra A+ e modo escuro funcionam.

## 2. Dia a dia
- [ ] Cadastrar uma cliente (com aniversário) e registrar um atendimento.
- [ ] Conferir o carimbo no cartão e o crédito de cashback.
- [ ] Agendar um horário, confirmar, e usar "Concluir atendimento".
- [ ] Bloquear o almoço em Agenda → Bloqueios e ver o horário sumir do link da cliente.
- [ ] Lançar um gasto e ver o Início atualizar (resultado e projeção).
- [ ] Vender um pacote, usar uma sessão e ver "restam" diminuir.

## 3. Cliente (use o celular de outra pessoa)
- [ ] Ler o QR do salão e criar o cartão fidelidade (precisa marcar o consentimento).
- [ ] Abrir o link de agendamento, ver preços, fotos e a política de cancelamento, e pedir um horário.
- [ ] No seu celular: o pedido aparece como alerta vermelho; aprovar; conferir que a cliente foi criada.
- [ ] Na tela Lembretes, tocar em Enviar: o WhatsApp abre com a mensagem pronta.
- [ ] Receber o link `/m/…` numa mensagem de confirmação: confirmar presença; depois remarcar e cancelar. Conferir o alerta no seu app.
- [ ] Faltando menos que o prazo (Agendamento online), o link deve recusar cancelar/remarcar.
- [ ] Com Pix de sinal ligado: pedir um horário e abrir o QR no app do seu banco (confira valor e nome do recebedor antes de pagar).

## 3b. Dinheiro e cadastro (dona)
- [ ] Registrar um atendimento no "Fiado", ver em Caixa e a receber, dar baixa e conferir o fechamento do dia.
- [ ] Marcar "Sinal recebido" na agenda, concluir o atendimento e conferir que o caixa não conta o sinal duas vezes.
- [ ] Registrar uma visita com "Outro serviço nesta visita" e conferir o Relatório do mês por serviço.
- [ ] Importar contatos (celular Android ou arquivo .vcf): as importadas aparecem como "sem autorização" na ficha.
- [ ] Clientes → Duplicadas: juntar duas cadastros e conferir que o histórico ficou numa só.
- [ ] Vender um produto em Estoque e conferir estoque, caixa e relatório. Bloquear uma cliente na ficha e tentar pedir horário pelo link com o telefone dela.
- [ ] Pedir horário com sinal e esperar passar do prazo (teste com prazo de 1 hora): o pedido deve cair e o horário voltar ao link.

## 4. Sem internet
- [ ] Ativar o modo avião, registrar um atendimento e um gasto.
- [ ] Desativar o modo avião: o selo muda para "Sincronizado" e os dados aparecem em outro aparelho.

## 5. Segurança e privacidade
- [ ] Sair da conta e tentar abrir uma tela interna pelo endereço: pede login.
- [ ] Entrar com a conta de funcionária: não aparecem Gastos, Estoque, Relatório, Ajustes nem Equipe.
- [ ] Na página pública `/privacidade`, não há campos amarelos "preencher".
- [ ] "Esqueci minha senha" com o código de recuperação funciona.

## 6. Aparelhos e tamanhos
- [ ] Celular pequeno, celular grande, tablet e computador: nada fica cortado nem rola para o lado.
- [ ] Texto legível com a letra A++ e com alto contraste.
