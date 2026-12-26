// Garante que o app continua sem dependências de terceiros em produção (só os testes de navegador usam Playwright) e sem padrões perigosos conhecidos. Roda no CI.
import { readFileSync, readdirSync, statSync } from 'node:fs';
import path from 'node:path';

const raiz = path.join(import.meta.dirname, '..');
const pkg = JSON.parse(readFileSync(path.join(raiz, 'package.json'), 'utf8'));
const erros = [];
// Exceções explícitas, só em desenvolvimento: não entram na imagem de produção.
const PERMITIDAS_DEV = new Set(['playwright', 'eslint', '@eslint/js', 'globals', 'prettier']);
for (const campo of ['dependencies', 'devDependencies', 'optionalDependencies']) {
  const extras = Object.keys(pkg[campo] || {}).filter((n) => !(campo === 'devDependencies' && PERMITIDAS_DEV.has(n)));
  if (extras.length) erros.push(`${campo}: reavalie a licença e as vulnerabilidades de ${extras.join(', ')}`);
}
const arquivos = [];
(function andar(d) { for (const n of readdirSync(d)) { if (['node_modules', 'data', '.git', 'tests'].includes(n)) continue; const p = path.join(d, n); statSync(p).isDirectory() ? andar(p) : /\.(js|mjs|html)$/.test(n) && arquivos.push(p); } })(raiz);
const proibidos = [[/\beval\s*\(/, 'eval()'], [/new Function\s*\(/, 'new Function()'], [/document\.write\s*\(/, 'document.write()'], [/https?:\/\/(?!localhost|127\.0\.0\.1|www\.w3\.org|claude\.com|wa\.me)[a-z0-9.-]+\/[^\s'"`]*\.js/i, 'script de terceiros']];
for (const f of arquivos) {
  if (f === import.meta.filename) continue;
  const t = readFileSync(f, 'utf8');
  for (const [re, nome] of proibidos) if (re.test(t)) erros.push(`${path.relative(raiz, f)}: ${nome}`);
  // innerHTML só com SVG gerado pelo próprio app (qrSvg) ou o logotipo fixo
  for (const m of t.matchAll(/innerHTML\s*=\s*([^;\n]+)/g)) if (!/^(qrSvg\(|'<svg )/.test(m[1].trim())) erros.push(`${path.relative(raiz, f)}: innerHTML com conteúdo não permitido: ${m[1].slice(0, 50)}`);
}
if (erros.length) { console.error(erros.join('\n')); process.exit(1); }
console.log(`OK: sem dependências de terceiros em produção; ${arquivos.length} arquivos verificados.`);
