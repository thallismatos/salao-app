# Modelo de contrato de tratamento de dados (operador)

> **Modelo para revisão jurídica.** Use entre o salão (controlador) e quem opera a plataforma (operador), se forem pessoas ou empresas diferentes. Para a hospedagem, use o contrato/DPA do próprio provedor e confira os itens da seção 3.

## 1. Partes
Controlador: [razão social/nome do salão, CNPJ/CPF]. Operador: [empresa, CNPJ].

## 2. Cláusulas
1. **Objeto.** O operador trata dados das clientes do controlador exclusivamente para fornecer o aplicativo Meu Salão (agenda, cadastro, fidelidade, financeiro), conforme as instruções do controlador.
2. **Dados e titulares.** Nome, WhatsApp, histórico de atendimentos e consentimento das clientes. **Dado sensível, opcional:** o campo "cuidados de saúde" da ficha (alergias, pele, unhas), que só pode ser preenchido com a concordância registrada da cliente (consentimento específico, LGPD art. 11, I). Também há fotos de referência opcionais.
3. **Instruções.** O operador só trata dados conforme este contrato e o uso normal do app. Instruções adicionais por escrito.
4. **Confidencialidade.** Quem tem acesso aos dados assume dever de sigilo.
5. **Segurança.** Medidas mínimas: HTTPS; hash de senhas; criptografia dos dados pessoais em repouso; controle de acesso por conta; limite de tentativas; histórico de segurança; backups diários; atualização de segurança do ambiente.
6. **Suboperadores.** Hospedagem [nome e país]. Mudança de suboperador será informada com [30] dias de antecedência; o controlador pode se opor.
7. **Incidentes.** O operador comunica o controlador em até [48 horas] após tomar conhecimento de incidente que envolva os dados, com as informações disponíveis.
8. **Direitos dos titulares.** O app oferece ao controlador as ferramentas de acesso, correção, exclusão e revogação; o operador ajuda no que for necessário.
9. **Transferência internacional.** Só com as garantias dos arts. 33 a 36 da LGPD, informadas ao controlador.
10. **Devolução e exclusão.** Ao fim do contrato, o controlador exporta os dados (Mais > Conta e backup) e o operador os apaga do servidor (e dos backups em até 14 dias), salvo obrigação legal.
11. **Auditoria.** O controlador pode pedir evidências das medidas de segurança, 1 vez por ano, com aviso prévio.
12. **Responsabilidade.** Conforme a LGPD (art. 42) e o contrato principal.
13. **Foro.** [cidade].

Assinaturas: [local, data, partes].

## 3. Conferência da hospedagem (antes de contratar)
- [ ] Contrato/DPA com cláusulas de proteção de dados
- [ ] País dos servidores (preferir Brasil ou país com garantias)
- [ ] Disco persistente, snapshots e criptografia de disco
- [ ] HTTPS automático e redirecionamento
- [ ] Logs com retenção configurável
- [ ] Autenticação em dois fatores na conta da hospedagem
