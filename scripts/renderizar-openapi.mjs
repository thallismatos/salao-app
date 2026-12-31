// Gera HTML local a partir do contrato versionado, sem enviar dados a terceiros.
import { readFileSync } from 'node:fs';

const spec = JSON.parse(readFileSync(new URL('../docs/openapi.json', import.meta.url), 'utf8'));
const escapar = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const bloco = (v) => `<pre>${escapar(JSON.stringify(v, null, 2))}</pre>`;
const secoes = [];
for (const [path, methods] of Object.entries(spec.paths)) for (const [method, op] of Object.entries(methods)) {
  const titulo = `${method.toUpperCase()} ${path}`;
  const partes = [`<h2>${escapar(titulo)}</h2>`, `<p>${escapar(op.description)}</p>`, `<p>Fonte ${escapar(op['x-source'])}</p>`, `<p>Autenticação ${escapar(JSON.stringify(op.security))}</p>`];
  if (op.parameters?.length) partes.push('<h3>Parâmetros</h3>', bloco(op.parameters));
  if (op.requestBody) partes.push('<h3>Corpo da requisição</h3>', bloco(op.requestBody));
  for (const [status, resposta] of Object.entries(op.responses)) partes.push(`<h3>Resposta ${escapar(status)}</h3>`, `<p>${escapar(resposta.description)}</p>`, bloco(resposta.content));
  secoes.push(`<section id="${escapar(op.operationId)}">${partes.join('\n')}</section>`);
}
process.stdout.write(`<!doctype html>\n<html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${escapar(spec.info.title)}</title><style>body{font:16px system-ui;max-width:960px;margin:2rem auto;padding:0 1rem}section{border-top:1px solid #bbb;margin-top:2rem}pre{overflow:auto;background:#f2f4f6;padding:1rem}h2{overflow-wrap:anywhere}</style></head><body><h1>${escapar(spec.info.title)}</h1><p>${escapar(spec.info.description)}</p>${secoes.join('\n')}</body></html>\n`);
