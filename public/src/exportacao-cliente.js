// Monta a cópia dos dados da cliente sem expor credenciais ou identificadores internos.
export function montarPacoteDadosCliente({ cliente, atendimentos = [], agendamentos = [], fotos = [] }) {
  const {
    id: _id, token: _token, ref: _ref, pedidos: _pedidos, indicadaPor: _indicadaPor,
    ...dadosCliente
  } = cliente;

  return {
    gerado_em: new Date().toISOString(),
    cliente: dadosCliente,
    pacotes: Array.isArray(cliente.pacotes) ? cliente.pacotes : [],
    atendimentos: atendimentos.map(({ data, servico, valor, pagamento, premio, nota, comentario }) => ({
      data, servico, valor, pagamento, premio: !!premio, nota: nota || null, comentario: comentario || null,
    })),
    agendamentos: agendamentos.map(({ data, hora, servico, status }) => ({ data, hora, servico, status })),
    fotos: fotos.map(({ data, legenda, img }) => ({ data, legenda, imagem: img })),
  };
}
