/**
 * O handler criado devolve false para rotas alheias e true após responder ao sync. Erros de validação viram 400,
 * conflitos de agenda viram 409 com os dados do choque. Falhas de autenticação são propagadas.
 */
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

    if (usuario.func && mudancas.some((m) => m?.tipo === 'estornosPacote')) {
      throw new ErroHttp(403, 'Somente a dona pode estornar consumo de pacote');
    }
    if (usuario.func && mudancas.some((m) => m?.tipo === 'consumosPacote' && m.dados?.tipo === 'falta_decidida')) {
      throw new ErroHttp(403, 'Somente a dona pode decidir o consumo de pacote por falta');
    }

    // `titular` é um marcador interno para operações executadas pelo servidor.
    // Nunca aceite esse privilégio dentro de um payload HTTP autenticado.
    const mudancasSeguras = mudancas.map((m) => {
      if (!m || typeof m !== 'object' || Array.isArray(m)) return m;
      const { titular: _titularNaoConfiavel, ...segura } = m;
      return segura;
    });

    expirarPedidos(usuario.id);

    let resultado;
    try {
      resultado = banco.sincronizar(
        usuario.id,
        desde,
        mudancasSeguras,
        usuario.func ? PERMISSAO_FUNCIONARIA : null,
        // Apps antigos tratam tudo o que foi enviado como aceito: para eles o lote continua sendo tudo ou nada.
        { parcial: aceitaParcial === true },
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
