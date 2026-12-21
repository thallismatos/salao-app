// Controller de arquivos públicos e páginas legais.
import fs from 'node:fs/promises';
import path from 'node:path';

export function criarHandlerEstatico({ publicDir, empresa, responder, MIME, ErroHttp, paginaLegal }) {
  return async function estatico(req, res, url) {
    if (req.method !== 'GET' && req.method !== 'HEAD') throw new ErroHttp(405, 'Método não permitido');
    let rel;
    try { rel = decodeURIComponent(url.pathname); } catch { throw new ErroHttp(400, 'Endereço inválido'); }
    const pagina = /^\/(privacidade|termos|cookies|legal)\/?$/.exec(rel);
    if (pagina) return responder(res, 200, paginaLegal(pagina[1], empresa), MIME['.html'], { 'Cache-Control': 'no-cache' });
    if (rel === '/') rel = '/index.html';
    else if (/^\/(c|g|r|entrar|agendar|m)\/[^/]+$/.test(rel)) rel = '/publico.html';
    const arquivo = path.normalize(path.join(publicDir, rel));
    if (!arquivo.startsWith(path.normalize(publicDir + path.sep))) throw new ErroHttp(404, 'Não encontrado');
    let conteudo;
    try {
      conteudo = await fs.readFile(arquivo);
    } catch {
      throw new ErroHttp(404, 'Não encontrado');
    }
    const extensao = path.extname(arquivo);
    const cache = extensao === '.png' ? 'public, max-age=86400' : 'no-cache';
    responder(res, 200, req.method === 'HEAD' ? undefined : conteudo, MIME[extensao] || 'application/octet-stream', { 'Cache-Control': cache });
  };
}
