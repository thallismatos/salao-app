/** Registro pequeno de rotas HTTP com suporte a caminhos exatos e expressões regulares. */
export function criarRoteador() {
  const rotas = [];
  return {
    on(metodo, caminho, handler) {
      if (typeof metodo !== 'string' || !metodo.trim()) throw new TypeError('Método HTTP obrigatório');
      if (!(typeof caminho === 'string' || caminho instanceof RegExp)) throw new TypeError('Caminho inválido');
      if (typeof handler !== 'function') throw new TypeError('Handler precisa ser uma função');
      rotas.push({ metodo: metodo.toUpperCase(), caminho, handler });
      return this;
    },
    async dispatch(req, res, url, contexto = {}) {
      const metodo = String(req.method || '').toUpperCase();
      for (const rota of rotas) {
        if (rota.metodo !== metodo) continue;
        const match = typeof rota.caminho === 'string'
          ? (url.pathname === rota.caminho ? [] : null)
          : rota.caminho.exec(url.pathname);
        if (match === null) continue;
        await rota.handler({ req, res, url, params: match, ...contexto });
        return true;
      }
      return false;
    },
    get size() { return rotas.length; },
  };
}
