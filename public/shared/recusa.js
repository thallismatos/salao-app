/** Recusa de um pedido feito pelo link: o servidor só aceita cancelamento com confirmação, motivo e responsável. */
export function dadosDaRecusa(pedido, responsavel = 'Salão', agora = Date.now()) {
  const { solicitante, consentimento, criadoPor, ...resto } = pedido;
  return {
    ...resto,
    clienteId: '',
    status: 'Cancelado',
    canceladoPor: 'salao',
    canceladoEm: agora,
    cancelamentoConfirmado: true,
    cancelamentoMotivo: 'Pedido recusado pelo salão',
    cancelamentoResponsavel: responsavel,
  };
}
