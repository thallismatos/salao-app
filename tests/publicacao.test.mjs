import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { exigirChaveEmProducao } from '../server/config.js';

const raiz = fileURLToPath(new URL('..', import.meta.url));
const ler = (f) => readFileSync(join(raiz, f), 'utf8');

test('.dockerignore impede que segredos e dados locais entrem no contexto de build', () => {
  const linhas = ler('.dockerignore').split('\n').map((l) => l.trim());
  for (const item of ['.env', 'data/', 'backups/', '*.db', 'node_modules/', '.git/']) assert.ok(linhas.includes(item), `.dockerignore sem ${item}`);
});

test('Dockerfile, package.json e README pedem o mesmo Node (node:sqlite sem opção experimental exige 22.13+)', () => {
  const minimo = JSON.parse(ler('package.json')).engines.node.replace('>=', '');
  const [mMaj, mMin] = minimo.split('.').map(Number);
  const imagem = ler('Dockerfile').match(/^FROM node:(\S+)/m)[1].split('-')[0];
  const [maj, min = '999'] = imagem.split('.');
  assert.ok(Number(maj) > mMaj || (Number(maj) === mMaj && Number(min) >= mMin), `imagem ${imagem} abaixo do mínimo ${minimo}`);
  assert.ok(ler('README.md').includes(`Node ${minimo}`), 'README com Node diferente do package.json');
});

test('a pasta do projeto não carrega lixo de teste nem dados (ex.: undefined/, exportações, banco local)', () => {
  const sobras = ['undefined', 'data', 'backups', '.env'].filter((n) => existsSync(join(raiz, n)));
  const exportacoes = readdirSync(raiz).filter((n) => /^exportacao-salao-.*\.json$/.test(n));
  assert.deepEqual([...sobras, ...exportacoes], []);
});

test('o .gitignore cobre os arquivos que nunca devem ser publicados', () => {
  const g = ler('.gitignore').split('\n').map((l) => l.trim());
  for (const item of ['.env', 'data/', 'backups/', '*.db', 'undefined/']) assert.ok(g.includes(item), `.gitignore sem ${item}`);
});

test('a política de privacidade fala do campo de saúde e a de cookies fala do código do cartão no aparelho', async () => {
  const { paginaLegal } = await import('../server/legal.js');
  const empresa = { nome: 'Studio', email: 'a@b.co', encarregado: 'Ana' };
  const priv = paginaLegal('privacidade', empresa);
  const cook = paginaLegal('cookies', empresa);
  assert.match(priv, /cuidados de saúde/i);
  assert.match(priv, /consentimento específico/i);
  assert.doesNotMatch(priv, /Não coletamos dados sensíveis/);
  assert.match(cook, /localStorage[\s\S]*cartão/i);
  assert.match(cook, /Código do cartão da cliente/);
  assert.doesNotMatch(cook, /não guardam nada no aparelho/);
});


test('produção não inicia com banco persistente sem chave de criptografia', () => {
  assert.throws(
    () => exigirChaveEmProducao({ ambiente: 'production', dadosDir: '/dados', chave: null }),
    /Produção bloqueada.*SALAO_CHAVE/,
  );
  assert.doesNotThrow(() => exigirChaveEmProducao({ ambiente: 'production', dadosDir: '/dados', chave: 'a'.repeat(64) }));
  assert.doesNotThrow(() => exigirChaveEmProducao({ ambiente: 'production', dadosDir: ':memory:', chave: null }));
  assert.doesNotThrow(() => exigirChaveEmProducao({ ambiente: 'test', dadosDir: '/dados', chave: null }));
});


test('Compose aguarda o healthcheck do app antes de iniciar o Caddy', () => {
  const compose = ler('docker-compose.yml');
  const dockerfile = ler('Dockerfile');
  assert.match(dockerfile, /^HEALTHCHECK /m);
  assert.match(compose, /depends_on:\s*app:\s*condition:\s*service_healthy/);
});

test('guia de publicação informa o mínimo Node 22.13 exigido pelo projeto', () => {
  assert.match(ler('docs/10-guia-de-publicacao.md'), /Node(?:\.js)? 22\.13 ou mais novo/);
  assert.doesNotMatch(ler('docs/10-guia-de-publicacao.md'), /Node 22\.12 ou mais novo/);
});
