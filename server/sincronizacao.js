/** Controller HTTP da sincronização autenticada entre dispositivos. */
export function criarHandlerSincronizacao(ctx) {
  const { banco, usuarioLogado, limitar, corpoJson, ErroHttp, expirarPedidos, PERMISSAO_FUNCIONARIA, ipMascarado, json } = ctx;

  return async function tratarSincronizacao(req, res, url, ip) {
    if (req.method !== 'POST' || url.pathname !== '/api/sync') return false;

    const usuario = usuarioLogado(req);
    // A troca da senha inicial é exigida aqui no servidor, não só na tela.
    if (usuario.func?.trocar_senha) throw new ErroHttp(403, 'Troque a senha inicial para continuar');
    limitar(`sync:${usuario.id}`, 120, 60_000);
    const { desde, mudancas, aceitaParcial } = await corpoJson(req);
    if (!Number.isInteger(desde) || desde < 0 || !Array.isArray(mudancas)) {
      throw new ErroHttp(400, 'Pedido de sincronização inválido');
    }
    // Estorno de sessão é decisão administrativa exclusiva da titular.
    // A tentativa é recusada explicitamente, em vez de ser silenciosamente filtrada.
    if (usuario.func && mudancas.some((m) => m?.tipo === 'estornosPacote')) {
      throw new ErroHttp(403, 'Só a dona do salão pode estornar consumo de pacote');
    }

    expirarPedidos(usuario.id);

    let resultado;
    try {
      resultado = banco.sincronizar(
        usuario.id,
        desde,
        mudancas,
        usuario.func ? PERMISSAO_FUNCIONARIA : null,
        // Apps antigos tratam tudo o que foi enviado como aceito: para eles o lote continua sendo tudo ou nada.
        { parcial: aceitaParcial === true, responsavel: usuario.func?.nome || usuario.email || 'Dona' },
      );
    } catch (erro) {
      const resposta = new ErroHttp(erro.codigo === 'CONFLITO_AGENDA' ? 409 : 400, erro.message);
      if (erro.codigo === 'CONFLITO_AGENDA') resposta.extra = erro.extra || {};
      throw resposta;
    }

    // Registra ações da equipe e exclusões de clientes feitas pela dona.
    const resumo = resultado.resumo || {};
    const frase = Object.entries(resumo)
      .map(([tipo, contagem]) => `${tipo} ${[
        contagem.novo && `+${contagem.novo}`,
        contagem.alterado && `~${contagem.alterado}`,
        contagem.apagado && `-${contagem.apagado}`,
      ].filter(Boolean).join(' ')}`)
      .join(', ');

    if (usuario.func && frase) {
      banco.auditar(usuario.id, 'equipe_acao', ipMascarado(ip), `${usuario.func.nome}: ${frase}`);
    } else if (!usuario.func && resumo.clientes?.apagado) {
      banco.auditar(usuario.id, 'clientes_excluidos', ipMascarado(ip), `${resumo.clientes.apagado}`);
    }

    delete resultado.resumo;
    json(res, 200, resultado);
    return true;
  };
}
