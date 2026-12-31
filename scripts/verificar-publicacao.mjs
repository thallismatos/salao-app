// Confere arquivos locais de distribuição. Não altera nada. Saída 1 se houver pendência.
// Uso: npm run conferir-publicacao
import { readFileSync, existsSync, readdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const raiz = join(dirname(fileURLToPath(import.meta.url)), '..');
const ler = (f) => (existsSync(join(raiz, f)) ? readFileSync(join(raiz, f), 'utf8') : '');
const pendencias = [];
const ok = [];
const conferir = (cond, bom, ruim) => (cond ? ok : pendencias).push(cond ? bom : ruim);

// campos que só o titular do projeto pode preencher
for (const f of ['SECURITY.md', 'LICENSE', 'README.md']) {
  const marcas = ler(f).match(/\[[^\]\n]*preencher[^\]\n]*\]/gi) || [];
  conferir(marcas.length === 0, `${f}: sem campos a preencher`, `${f}: preencher ${marcas.join(' ')}`);
}
for (const f of readdirSync(join(raiz, 'docs'))) {
  const marcas = ler(`docs/${f}`).match(/\[[^\]\n]*preencher[^\]\n]*\]/gi) || [];
  if (marcas.length) pendencias.push(`docs/${f}: preencher ${[...new Set(marcas)].join(' ')}`);
}

// arquivos que não podem ir na distribuição
const proibidos = ['undefined', 'data', 'backups', '.env'].filter((n) => existsSync(join(raiz, n)));
conferir(proibidos.length === 0, 'sem pastas/arquivos de teste ou dados locais na raiz', `remover da raiz antes de distribuir: ${proibidos.join(', ')}`);
const exportacoes = readdirSync(raiz).filter((n) => /^exportacao-salao-.*\.json$/.test(n));
conferir(exportacoes.length === 0, 'sem exportações de dados na raiz', `remover exportações de dados: ${exportacoes.join(', ')}`);

// Docker
const di = ler('.dockerignore');
for (const item of ['.env', 'data/', 'backups/', '*.db']) conferir(di.split('\n').some((l) => l.trim() === item), `.dockerignore ignora ${item}`, `.dockerignore não ignora ${item}`);
const pkg = JSON.parse(ler('package.json'));
const minimo = pkg.engines?.node?.replace('>=', '');
const imagem = (ler('Dockerfile').match(/^FROM node:(\S+)/m) || [])[1] || '';
const [maj, min = '999'] = imagem.split('-')[0].split('.');
const [mMaj, mMin] = (minimo || '0.0').split('.').map(Number);
conferir(Number(maj) > mMaj || (Number(maj) === mMaj && Number(min) >= mMin), `Dockerfile (${imagem}) atende o mínimo do package.json (${minimo})`, `Dockerfile usa node:${imagem}, abaixo do mínimo ${minimo}`);
conferir(ler('README.md').includes(`Node ${minimo}`), `README cita o mesmo Node mínimo (${minimo})`, `README não cita Node ${minimo}`);

console.log(ok.map((t) => `[ok]       ${t}`).concat(pendencias.map((t) => `[PENDENTE] ${t}`)).join('\n'));
console.log(pendencias.length ? `\n${pendencias.length} pendência(s) nos arquivos de distribuição.` : '\nVerificação estática concluída. No destino, execute verificar-config e valide os serviços externos.');
process.exit(pendencias.length ? 1 : 0);
