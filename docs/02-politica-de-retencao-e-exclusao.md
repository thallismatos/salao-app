# Política de retenção e exclusão

> Rascunho. Prazos legais (contábil/fiscal, consumidor) devem ser confirmados com contador(a) e advogado(a).

| Dado | Prazo | O que acontece no fim | Como é feito |
|---|---|---|---|
| Conta do salão | Enquanto ativa | Exclusão total | Mais > Privacidade > Excluir conta (ou `admin.mjs excluir-conta`) |
| Cliente excluída pelo salão | Imediato | Nome, WhatsApp, observações e token somem do servidor; fica uma lápide vazia (id + data) | Botão Excluir no cadastro |
| Lápide de registro excluído | 90 dias | Removida do banco (dá tempo de todos os aparelhos sincronizarem a exclusão) | Rotina automática diária |
| Atendimentos de cliente excluída | Mantidos | Perdem o vínculo com a cliente; ficam só valores e serviços para o financeiro | Automático na exclusão |
| Cliente sem visita há 24 meses | Revisão | O app avisa em Mais > Privacidade; o salão decide excluir | Manual, assistida |
| Histórico de segurança (logins etc.) | 180 dias | Apagado | Rotina automática diária |
| Sessões de login | 90 dias | Expiram e são apagadas | Automático |
| Backups do servidor | 14 cópias (uma por dia) | A mais antiga é apagada ao criar a nova | Rotina automática; ajuste com `BACKUP_KEEP` |
| Dados após excluir a conta | Até 14 dias nos backups | Somem quando o último backup que os continha é rotacionado | Automático |
| Logs do servidor | Sem dados pessoais (IP truncado, sem tokens) | Rotação pela hospedagem, sugerido 30 dias | Configurar na hospedagem |

## Obrigações que podem exigir guardar
Registros financeiros e fiscais (em geral 5 anos), defesa em processos e cumprimento de ordem judicial. Por isso os valores dos atendimentos permanecem sem identificar a cliente.

## Pedido de exclusão de uma cliente
1. A cliente pede pelo cartão, ou o salão recebe por outro meio.
2. Aparece em Mais > Privacidade com prazo de 15 dias.
3. O salão abre o cadastro e clica em Excluir; marca o pedido como respondido (ou ele some junto com o cadastro).
4. A cópia salva no celular do salão some na próxima sincronização.
