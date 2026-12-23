import { gzipSync } from 'node:zlib';
// Primitivas HTTP compartilhadas pelo servidor. Mantém os contratos atuais de resposta.
export class ErroHttp extends Error {
  constructor(status, mensagem) {
    super(mensagem);
    this.status = status;
  }
}

export const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
};

export const CSP = "default-src 'self'; img-src 'self' data:; style-src 'self' 'unsafe-inline'; script-src 'self'; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'";

export function cabecalhos(res, extra = {}) {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'no-referrer');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Content-Security-Policy', CSP);
  res.setHeader('Permissions-Policy', 'camera=(self), microphone=(), geolocation=(), payment=()');
  res.setHeader('Cross-Origin-Opener-Policy', 'same-origin');
  res.setHeader('Cross-Origin-Resource-Policy', 'same-origin');
  if (res.hsts) res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
  for (const [k, v] of Object.entries(extra)) res.setHeader(k, v);
}

export function responder(res, status, corpo, tipo = MIME['.json'], extra = {}) {
  cabecalhos(res, { 'Content-Type': tipo, ...extra });
  res.statusCode = status;
  if (/\bgzip\b/.test(res.req?.headers?.['accept-encoding'] || '') && Buffer.byteLength(corpo || '') > 1024) {
    res.setHeader('Content-Encoding', 'gzip');
    res.setHeader('Vary', 'Accept-Encoding');
    return res.end(gzipSync(corpo));
  }
  res.end(corpo);
}

export const json = (res, status, obj) => responder(
  res,
  status,
  JSON.stringify(obj),
  MIME['.json'],
  { 'Cache-Control': 'no-store' },
);

export async function corpoJson(req, limite = 1_000_000) {
  let total = 0;
  const partes = [];
  for await (const parte of req) {
    total += parte.length;
    if (total > limite) throw new ErroHttp(413, 'Pedido grande demais');
    partes.push(parte);
  }
  if (!total) return {};
  try {
    const objeto = JSON.parse(Buffer.concat(partes).toString('utf8'));
    return objeto && typeof objeto === 'object' ? objeto : {};
  } catch {
    throw new ErroHttp(400, 'JSON inválido');
  }
}
