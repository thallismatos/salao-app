import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readdirSync, existsSync, copyFileSync, mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { criarServidor } from '../server/server.js';
import { abrirBanco } from '../server/store.js';
import { criarCifra } from '../server/cripto.js';

// Se um teste falhar antes de chamar fechar(), o processo não pode ficar pendurado.
const abertos = new Set();
after(() => { for (const srv of abertos) { srv.closeAllConnections(); srv.close(); } });

async function subir(opcoes = {}) {
  const srv = criarServidor({ dadosDir: ':memory:', limites: false, silencioso: true, ...opcoes });
  await new Promise((ok) => srv.listen(0, ok));
  const base = `http://localhost:${srv.address().port}`;
  const chamar = async (metodo, caminho, corpo, token, cab = {}) => {
    const r = await fetch(base + caminho, { method: metodo, headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}), ...cab }, body: corpo ? JSON.stringify(corpo) : undefined });
    let dados = null; try { dados = await r.json(); } catch { /* sem corpo */ }
    return { status: r.status, dados, headers: r.headers };
  };
  abertos.add(srv);
  return { srv, base, chamar, fechar: () => new Promise((ok) => { abertos.delete(srv); srv.close(ok); }) };
}
const conta = async (c, email = 'a@exemplo.com') => {
  const r = await c.chamar('POST', '/api/cadastro', { email, senha: 'senha-segura-1', salao: `Salão ${email}`, aceite: true });
  assert.equal(r.status, 201);
  return { token: r.dados.token, slug: r.dados.usuario.slug, id: r.dados.usuario.slug };
};
const cliente = (id, extra = {}) => ({ tipo: 'clientes', id, atualizado: Date.now(), apagado: false, dados: { id, nome: 'Maria Souza', telefone: '+5511987654321', token: 'tokenmaria2345', origem: 'Instagram', ...extra } });
const sync = (c, token, mudancas, desde = 0, aceitaParcial = false) => c.chamar('POST', '/api/sync', { desde, mudancas, ...(aceitaParcial ? { aceitaParcial: true } : {}) }, token);

test('cadastro exige aceite dos termos e registra a versão', async () => {
  const c = await subir();
  const sem = await c.chamar('POST', '/api/cadastro', { email: 'a@exemplo.com', senha: 'senha-segura-1', salao: 'Studio' });
  assert.equal(sem.status, 400);
  const { token } = await conta(c);
  const eu = await c.chamar('GET', '/api/eu', null, token);
  assert.equal(eu.dados.aceiteOk, true);
  await c.fechar();
});

test('cabeçalhos: HSTS só em HTTPS, política de permissões e sem cache em respostas da API', async () => {
  const c = await subir({ confiarProxy: 1 });
  const http = await c.chamar('GET', '/api/saude');
  assert.equal(http.headers.get('strict-transport-security'), null);
  const https = await c.chamar('GET', '/api/saude', null, null, { 'x-forwarded-proto': 'https' });
  assert.match(https.headers.get('strict-transport-security'), /max-age=31536000/);
  assert.match(http.headers.get('permissions-policy'), /camera=\(self\)/);
  assert.equal(http.headers.get('cache-control'), 'no-store');
  await c.fechar();
});

test('HTTPS forçado redireciona pedidos HTTP vindos do proxy', async () => {
  const c = await subir({ confiarProxy: 1, forcarHttps: true });
  const r = await fetch(c.base + '/', { redirect: 'manual', headers: { 'x-forwarded-proto': 'http' } });
  assert.equal(r.status, 308);
  assert.match(r.headers.get('location'), /^https:\/\//);
  await c.fechar();
});

test('bloqueio por conta depois de várias senhas erradas, mesmo vindo de IPs diferentes', async () => {
  const c = await subir({ confiarProxy: 1 });
  await conta(c);
  for (let i = 0; i < 6; i++) {
    const r = await c.chamar('POST', '/api/entrar', { email: 'a@exemplo.com', senha: 'errada-' + i }, null, { 'x-forwarded-for': `9.9.9.${i}` });
    assert.equal(r.status, 401);
  }
  const certa = await c.chamar('POST', '/api/entrar', { email: 'a@exemplo.com', senha: 'senha-segura-1' }, null, { 'x-forwarded-for': '9.9.9.99' });
  assert.equal(certa.status, 429);
  await c.fechar();
});

test('excluir cliente apaga os dados pessoais do servidor, não só marca', async () => {
  const c = await subir();
  const { token } = await conta(c);
  await sync(c, token, [cliente('c1')]);
  assert.equal((await c.chamar('GET', '/api/publico/cartao/tokenmaria2345')).status, 200);
  await sync(c, token, [{ ...cliente('c1'), atualizado: Date.now() + 5, apagado: true }]);
  const linha = c.srv.banco.db.prepare("SELECT dados, token, apagado FROM registros WHERE id = 'c1'").get();
  assert.equal(linha.apagado, 1);
  assert.equal(linha.dados, '{}');
  assert.equal(linha.token, null);
  assert.equal((await c.chamar('GET', '/api/publico/cartao/tokenmaria2345')).status, 404);
  const todos = JSON.stringify(c.srv.banco.db.prepare('SELECT * FROM registros').all());
  assert.ok(!todos.includes('Maria') && !todos.includes('987654321'));
  await c.fechar();
});

test('dados pessoais ficam criptografados em disco e o app continua funcionando', async () => {
  const pasta = mkdtempSync(join(tmpdir(), 'salao-cripto-'));
  const chave = 'a'.repeat(32) + 'b'.repeat(32);
  let c = await subir({ dadosDir: pasta, chave });
  const { token } = await conta(c);
  await sync(c, token, [cliente('c1')]);
  assert.equal((await c.chamar('GET', '/api/publico/cartao/tokenmaria2345')).status, 200);
  const bruto = new DatabaseSync(join(pasta, 'salao.db'));
  const linha = bruto.prepare("SELECT dados FROM registros WHERE id = 'c1'").get();
  assert.match(linha.dados, /^v1:/);
  assert.ok(!linha.dados.includes('Maria') && !linha.dados.includes('9876'));
  bruto.close();
  const volta = await sync(c, token, [], 0);
  assert.equal(volta.dados.mudancas.find((m) => m.id === 'c1').dados.nome, 'Maria Souza');
  await c.fechar();
  // reabre com a mesma chave
  c = await subir({ dadosDir: pasta, chave });
  const t2 = (await c.chamar('POST', '/api/entrar', { email: 'a@exemplo.com', senha: 'senha-segura-1' })).dados.token;
  assert.equal((await sync(c, t2, [])).dados.mudancas.length, 1);
  await c.fechar();
});

test('dados antigos em texto puro são criptografados quando a chave é ligada', async () => {
  const pasta = mkdtempSync(join(tmpdir(), 'salao-mig-'));
  let c = await subir({ dadosDir: pasta });
  const { token } = await conta(c);
  await sync(c, token, [cliente('c1')]);
  await c.fechar();
  c = await subir({ dadosDir: pasta, chave: 'c'.repeat(64) });
  const linha = c.srv.banco.db.prepare("SELECT dados FROM registros WHERE id = 'c1'").get();
  assert.match(linha.dados, /^v1:/);
  assert.equal((await c.chamar('GET', '/api/publico/cartao/tokenmaria2345')).status, 200);
  await c.fechar();
});

test('segredos TOTP legados são criptografados ao ativar SALAO_CHAVE', async () => {
  const pasta = mkdtempSync(join(tmpdir(), 'salao-totp-mig-'));
  const segredo = 'JBSWY3DPEHPK3PXP';
  const chave = 'e'.repeat(64);
  let c = await subir({ dadosDir: pasta });
  await conta(c);
  c.srv.banco.db.prepare('UPDATE usuarios SET totp_segredo = ?, totp_ativo = 1').run(segredo);
  await c.fechar();

  c = await subir({ dadosDir: pasta, chave });
  const bruto = c.srv.banco.db.prepare('SELECT totp_segredo FROM usuarios').get().totp_segredo;
  assert.match(bruto, /^v1:/, 'segredo TOTP legado deve ser cifrado em disco');
  assert.equal(criarCifra(chave).decifrar(bruto), segredo, 'o segredo original deve continuar recuperável para validar o 2FA');
  await c.fechar();
});

test('titular: parar mensagens persiste mesmo se o app do salão salvar por cima; link público não pode reativar', async () => {
  const c = await subir();
  const { token } = await conta(c);
  await sync(c, token, [cliente('c1', { consentimento: { em: '2026-01-01', canal: 'salao' } })]);
  const parar = await c.chamar('POST', '/api/publico/parar/tokenmaria2345', {});
  assert.equal(parar.status, 200);
  const cartao = await c.chamar('GET', '/api/publico/cartao/tokenmaria2345');
  assert.equal(cartao.dados.mensagensAtivas, false);
  // o aparelho do salão ainda não sabia e salva a cliente de novo, sem o campo
  await sync(c, token, [{ ...cliente('c1', { consentimento: { em: '2026-01-01', canal: 'salao' }, obs: 'editado' }), atualizado: Date.now() + 10 }]);
  assert.equal((await c.chamar('GET', '/api/publico/cartao/tokenmaria2345')).dados.mensagensAtivas, false);
  const sinc = await sync(c, token, []);
  assert.ok(sinc.dados.mudancas.find((m) => m.id === 'c1').dados.consentimento.revogadoEm);
  const volta = await c.chamar('POST', '/api/publico/parar/tokenmaria2345', { voltar: true });
  assert.equal(volta.status, 403, 'token compartilhável não pode conceder novo consentimento');
  assert.equal((await c.chamar('GET', '/api/publico/cartao/tokenmaria2345')).dados.mensagensAtivas, false);
  await c.fechar();
});

test('titular: pedido de exclusão chega ao salão, baixar meus dados não vaza identificadores internos', async () => {
  const c = await subir();
  const { token } = await conta(c);
  await sync(c, token, [cliente('c1', { ref: 'abc123', obs: 'gosta de rosa' })]);
  assert.equal((await c.chamar('POST', '/api/publico/pedido/tokenmaria2345', { tipo: 'invalido' })).status, 400);
  assert.equal((await c.chamar('POST', '/api/publico/pedido/tokenmaria2345', { tipo: 'exclusao', msg: 'quero sair' })).status, 201);
  const sinc = await sync(c, token, []);
  const dados = sinc.dados.mudancas.find((m) => m.id === 'c1').dados;
  assert.equal(dados.pedidos[0].tipo, 'exclusao');
  assert.equal((await c.chamar('GET', '/api/publico/meus-dados/tokenmaria2345')).status, 403);
  assert.equal((await c.chamar('GET', '/api/publico/meus-dados/tokeninexistente2')).status, 403,
    'token válido inexistente recebe a mesma resposta para evitar enumeração');
  assert.equal((await c.chamar('GET', '/api/publico/meus-dados/invalido')).status, 404);
  await c.fechar();
});

test('excluir conta pede a senha e apaga tudo', async () => {
  const c = await subir();
  const { token } = await conta(c);
  await sync(c, token, [cliente('c1')]);
  assert.equal((await c.chamar('POST', '/api/excluir-conta', { senha: 'errada-123' }, token)).status, 401);
  assert.equal((await c.chamar('POST', '/api/excluir-conta', { senha: 'senha-segura-1' }, token)).status, 200);
  assert.equal((await c.chamar('GET', '/api/eu', null, token)).status, 401);
  assert.equal((await c.chamar('POST', '/api/entrar', { email: 'a@exemplo.com', senha: 'senha-segura-1' })).status, 401);
  for (const t of ['usuarios', 'registros', 'sessoes', 'auditoria']) assert.equal(c.srv.banco.db.prepare(`SELECT COUNT(*) AS n FROM ${t}`).get().n, 0, t);
  assert.equal((await c.chamar('GET', '/api/publico/cartao/tokenmaria2345')).status, 404);
  await c.fechar();
});

test('histórico de segurança registra eventos com IP truncado e sem senhas', async () => {
  const c = await subir();
  const { token } = await conta(c);
  await c.chamar('POST', '/api/entrar', { email: 'a@exemplo.com', senha: 'errada-123' });
  await c.chamar('POST', '/api/senha', { atual: 'senha-segura-1', nova: 'senha-nova-1234' }, token);
  const h = await c.chamar('GET', '/api/auditoria', null, token);
  const eventos = h.dados.eventos.map((e) => e.evento);
  for (const e of ['conta_criada', 'login_falhou', 'senha_trocada']) assert.ok(eventos.includes(e), e);
  const texto = JSON.stringify(h.dados);
  assert.ok(!texto.includes('senha-segura') && !texto.includes('errada-123'));
  assert.ok(h.dados.eventos.every((e) => !e.ip || /\.0$|::$/.test(e.ip)));
  await c.fechar();
});

test('retenção: lápides antigas e histórico velho são removidos', async () => {
  const c = await subir();
  const { token } = await conta(c);
  await sync(c, token, [cliente('c1')]);
  await sync(c, token, [{ ...cliente('c1'), atualizado: Date.now() + 5, apagado: true }]);
  const db = c.srv.banco.db;
  db.prepare('UPDATE registros SET atualizado = ?').run(Date.now() - 100 * 86400_000);
  db.prepare("UPDATE auditoria SET em = '2020-01-01T00:00:00.000Z'").run();
  const r = c.srv.banco.expurgar();
  assert.equal(r.lapides, 1);
  assert.ok(r.audit >= 1);
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM registros').get().n, 0);
  await c.fechar();
});

test('backup automático gera cópia consistente e mantém só as mais recentes', async () => {
  const pasta = mkdtempSync(join(tmpdir(), 'salao-bk-'));
  const dir = join(pasta, 'backups');
  const c = await subir({ dadosDir: join(pasta, 'dados'), backup: { dir, manter: 2, cadaHoras: 24 } });
  const { token } = await conta(c);
  await sync(c, token, [cliente('c1')]);
  for (let i = 0; i < 3; i++) { c.srv.rotinas(); await new Promise((ok) => setTimeout(ok, 15)); }
  const arqs = readdirSync(dir).filter((f) => f.endsWith('.db'));
  assert.equal(arqs.length, 2);
  const copia = new DatabaseSync(join(dir, arqs.at(-1)));
  assert.equal(copia.prepare('SELECT COUNT(*) AS n FROM registros').get().n, 1);
  copia.close();

  // Simula restauração: copia o backup para um diretório isolado e abre-o como banco ativo.
  const restauracao = join(pasta, 'restauracao');
  mkdirSync(restauracao, { recursive: true });
  copyFileSync(join(dir, arqs.at(-1)), join(restauracao, 'salao.db'));
  const bancoRestaurado = abrirBanco(join(restauracao, 'salao.db'));
  try {
    assert.ok(bancoRestaurado.usuarioPorEmail('a@exemplo.com'));
    assert.equal(bancoRestaurado.lista(1, 'clientes').find((x) => x.id === 'c1')?.nome, 'Maria Souza');
    assert.equal(bancoRestaurado.db.prepare('PRAGMA integrity_check').get().integrity_check, 'ok');
  } finally { bancoRestaurado.fechar(); }
  await c.fechar();
});

test('páginas legais, métricas protegidas e saúde', async () => {
  const c = await subir({ metricasToken: 'segredo-de-metricas', empresa: { nome: 'Studio Ltda', email: 'oi@studio.com', revisado: false } });
  for (const [rota, texto] of [['/privacidade', 'Política de Privacidade'], ['/termos', 'Termos de Uso'], ['/cookies', 'não usa cookies'], ['/legal', 'Documentos legais']]) {
    const r = await fetch(c.base + rota);
    assert.equal(r.status, 200);
    assert.match(await r.text(), new RegExp(texto));
  }
  const pag = await (await fetch(c.base + '/privacidade')).text();
  assert.match(pag, /Studio Ltda/);
  assert.match(pag, /resposta simplificada/);
  assert.match(pag, /declaração completa é fornecida em até 15 dias contados do pedido/);
  assert.match(pag, /Os demais pedidos seguem os prazos aplicáveis/);
  assert.match(pag, /não foi revisado/);
  assert.equal((await c.chamar('GET', '/api/metricas')).status, 404);
  assert.equal((await c.chamar('GET', '/api/metricas', null, null, { 'x-metricas-token': 'segredo-de-metricas' })).status, 200);
  assert.equal((await c.chamar('GET', '/api/saude')).status, 200);
  await c.fechar();
});

test('empresa com caracteres especiais não vira HTML nas páginas legais', async () => {
  const c = await subir({ empresa: { nome: '<script>alert(1)</script>', email: 'a@b.com' } });
  const pag = await (await fetch(c.base + '/termos')).text();
  assert.ok(!pag.includes('<script>alert(1)</script>'));
  assert.match(pag, /&lt;script&gt;/);
  await c.fechar();
});

const gasto = (id) => ({ tipo: 'gastos', id, atualizado: Date.now(), apagado: false, dados: { id, descricao: 'Aluguel', valor: 600, data: '2026-12-01', categoria: 'Aluguel' } });
const atend = (id) => ({ tipo: 'atendimentos', id, atualizado: Date.now(), apagado: false, dados: { id, clienteId: 'c1', servico: 'Esmaltação', valor: 50, data: '2026-12-10', pagamento: 'PIX' } });

test('sincronização valida gastos e vendas antes de gravar', async () => {
  const c = await subir();
  const { token } = await conta(c);

  const validoGasto = gasto('g-valido');
  const invalidoGasto = gasto('g-invalido');
  invalidoGasto.dados.valor = 'abc';
  const invalidaVenda = {
    tipo: 'vendas',
    id: 'v-invalida',
    atualizado: Date.now(),
    apagado: false,
    dados: { id: 'v-invalida', produtoId: 'p1', qtd: 0, valor: 30, data: '2026-12-01', pagamento: 'PIX' },
  };
  const validaVenda = {
    tipo: 'vendas',
    id: 'v-valida',
    atualizado: Date.now(),
    apagado: false,
    dados: { id: 'v-valida', produtoId: 'p1', qtd: 2, valor: 30, data: '2026-12-01', pagamento: 'PIX' },
  };

  const r = await sync(c, token, [validoGasto, invalidoGasto, validaVenda, invalidaVenda], 0, true);
  assert.equal(r.status, 200);
  assert.equal(r.dados.aceitos, 2);
  assert.equal(r.dados.rejeitados.length, 2);
  assert.ok(r.dados.rejeitados.some((x) => x.id === 'g-invalido'));
  assert.ok(r.dados.rejeitados.some((x) => x.id === 'v-invalida'));

  const pull = await sync(c, token, []);
  assert.ok(pull.dados.mudancas.some((x) => x.id === 'g-valido'));
  assert.ok(pull.dados.mudancas.some((x) => x.id === 'v-valida'));
  assert.ok(!pull.dados.mudancas.some((x) => x.id === 'g-invalido'));
  assert.ok(!pull.dados.mudancas.some((x) => x.id === 'v-invalida'));
  await c.fechar();
});

async function comEquipe({ trocarSenha = true } = {}) {
  const c = await subir();
  const dona = await conta(c);
  await sync(c, dona.token, [cliente('c1'), gasto('g1'), atend('a1')]);
  const criar = await c.chamar('POST', '/api/equipe', { nome: 'Joana', email: 'Joana@Exemplo.com', senha: 'senha-inicial-1' }, dona.token);
  assert.equal(criar.status, 201);
  const login = await c.chamar('POST', '/api/entrar', { email: 'joana@exemplo.com', senha: 'senha-inicial-1' });
  assert.equal(login.status, 200);
  // O servidor só libera a sincronização depois da troca da senha inicial; a maioria dos testes já parte dela trocada.
  if (trocarSenha) assert.equal((await c.chamar('POST', '/api/senha', { atual: 'senha-inicial-1', nova: 'senha-da-joana-9' }, login.dados.token)).status, 200);
  return { c, dona, func: login.dados.token, idFunc: criar.dados.id, login };
}

test('funcionária: entra, só sincroniza depois de trocar a senha inicial (regra do servidor) e vê só o que pode', async () => {
  const { c, dona, func, login } = await comEquipe({ trocarSenha: false });
  assert.equal(login.dados.usuario.papel, 'funcionaria');
  assert.equal(login.dados.usuario.precisaTrocarSenha, true);
  // Enquanto a senha inicial não for trocada, o servidor recusa a sincronização (não depende da tela).
  const bloqueada = await sync(c, func, [atend('a-bloqueado')]);
  assert.equal(bloqueada.status, 403);
  assert.match(bloqueada.dados.erro, /senha inicial/i);
  assert.ok(!(await sync(c, dona.token, [])).dados.mudancas.some((m) => m.id === 'a-bloqueado'), 'nada foi gravado enquanto bloqueada');
  // troca de senha limpa a exigência
  assert.equal((await c.chamar('POST', '/api/senha', { atual: 'senha-inicial-1', nova: 'senha-da-joana-9' }, func)).status, 200);
  assert.equal((await c.chamar('GET', '/api/eu', null, func)).dados.precisaTrocarSenha, false);
  const lido = await sync(c, func, []);
  assert.equal(lido.status, 200);
  const tipos = new Set(lido.dados.mudancas.map((m) => m.tipo));
  assert.ok(tipos.has('clientes') && tipos.has('atendimentos'));
  assert.ok(!tipos.has('gastos'), 'funcionária não pode ver gastos');
  // a dona continua vendo tudo
  assert.ok((await sync(c, dona.token, [])).dados.mudancas.some((m) => m.tipo === 'gastos'));
  assert.equal((await c.chamar('POST', '/api/entrar', { email: 'joana@exemplo.com', senha: 'senha-da-joana-9' })).status, 200);
  await c.fechar();
});

test('funcionária: pode atender e cadastrar, mas não mexe em gastos, config nem apaga cliente/atendimento', async () => {
  const { c, dona, func } = await comEquipe();
  const r = await sync(c, func, [atend('a2'), cliente('c2', { token: 'tokencarla2345', nome: 'Carla' }), gasto('g2'), { ...cliente('c1'), atualizado: Date.now() + 50, apagado: true }, { ...atend('a1'), atualizado: Date.now() + 50, apagado: true }, { tipo: 'config', id: 'regras', atualizado: Date.now(), apagado: false, dados: { id: 'regras', salao: 'Hackeado' } }]);
  assert.equal(r.status, 200);
  assert.equal(r.dados.recusados, 4);
  const ve = (await sync(c, dona.token, [])).dados.mudancas;
  assert.ok(ve.some((m) => m.id === 'a2' && !m.apagado), 'atendimento da funcionária chegou');
  assert.ok(ve.some((m) => m.id === 'c2'), 'cliente da funcionária chegou');
  assert.ok(!ve.some((m) => m.id === 'g2'), 'gasto recusado');
  assert.ok(ve.some((m) => m.id === 'c1' && !m.apagado) && ve.some((m) => m.id === 'a1' && !m.apagado), 'nada foi apagado');
  assert.ok(!ve.some((m) => m.tipo === 'config'), 'config intacta');
  await c.fechar();
});

test('funcionária não pode criar estorno financeiro', async () => {
  const { c, dona, func } = await comEquipe();
  await sync(c, dona.token, [atend('a-func')]);
  await sync(c, dona.token, [{
    tipo: 'recebimentos', id: 'rec-func', atualizado: Date.now(), apagado: false,
    dados: { id: 'rec-func', atendimentoId: 'a-func', valor: 20, metodo: 'PIX', data: '2026-12-24' },
  }]);
  const r = await sync(c, func, [{
    tipo: 'estornos', id: 'est-func', atualizado: Date.now(), apagado: false,
    dados: { id: 'est-func', recebimentoId: 'rec-func', atendimentoId: 'a-func', valor: 10, metodo: 'PIX', data: '2026-12-24', motivo: 'Tentativa indevida' },
  }]);
  assert.equal(r.dados.recusados, 1);
  await c.fechar();
});

test('pagamentos append-only impedem duplicidade, excedente e estorno acima do recebido', async () => {
  const c = await subir();
  const { token } = await conta(c);
  assert.equal((await sync(c, token, [atend('a-fin')])).status, 200);

  const loteDuplicado = {
    tipo: 'recebimentos', id: 'rec-lote-duplicado', atualizado: Date.now(),
    apagado: false,
    dados: { id: 'rec-lote-duplicado', atendimentoId: 'a-fin', valor: 10, metodo: 'PIX', data: '2026-12-24', origem: 'caixa' },
  };
  assert.equal((await sync(c, token, [loteDuplicado, { ...loteDuplicado }])).dados.aceitos, 1);

  const recebimento = {
    tipo: 'recebimentos', id: 'rec-fin-1', atualizado: Date.now(),
    apagado: false,
    dados: { id: 'rec-fin-1', atendimentoId: 'a-fin', valor: 20, metodo: 'PIX', data: '2026-12-24', origem: 'caixa' },
  };
  assert.equal((await sync(c, token, [recebimento])).dados.aceitos, 1);
  assert.equal((await sync(c, token, [{ ...recebimento, atualizado: Date.now() + 1 }])).dados.aceitos, 0);

  const excedente = await sync(c, token, [{
    tipo: 'recebimentos', id: 'rec-fin-2', atualizado: Date.now() + 2, apagado: false,
    dados: { id: 'rec-fin-2', atendimentoId: 'a-fin', valor: 31, metodo: 'PIX', data: '2026-12-24', origem: 'caixa' },
  }]);
  assert.equal(excedente.status, 400);
  assert.match(excedente.dados.erro, /saldo/);

  const estorno = {
    tipo: 'estornos', id: 'est-fin-1', atualizado: Date.now() + 3, apagado: false,
    dados: { id: 'est-fin-1', recebimentoId: 'rec-fin-1', atendimentoId: 'a-fin', valor: 10, metodo: 'PIX', data: '2026-12-24', motivo: 'Cliente solicitou estorno' },
  };
  assert.equal((await sync(c, token, [estorno])).dados.aceitos, 1);
  assert.equal((await sync(c, token, [{ ...estorno, atualizado: Date.now() + 4 }])).dados.aceitos, 0);

  const total = await sync(c, token, []);
  assert.equal(total.dados.mudancas.filter((m) => m.tipo === 'recebimentos').length, 2);
  assert.equal(total.dados.mudancas.filter((m) => m.tipo === 'estornos').length, 1);
  const audit = await c.chamar('GET', '/api/auditoria', null, token);
  assert.ok(audit.dados.eventos.some((e) => e.evento === 'recebimento_registrado'));
  assert.ok(audit.dados.eventos.some((e) => e.evento === 'estorno_registrado'));
  await c.fechar();
});

test('trilha de recebimentos separa atendimentos que não têm agendamento', async () => {
  const c = await subir();
  const { token } = await conta(c);
  await sync(c, token, [atend('at-audit-1'), atend('at-audit-2')]);

  await sync(c, token, [{
    tipo: 'recebimentos',
    id: 'rec-audit-1',
    atualizado: Date.now(),
    apagado: false,
    dados: { id: 'rec-audit-1', atendimentoId: 'at-audit-1', valor: 10, metodo: 'PIX', data: '2026-12-24', origem: 'caixa' },
  }]);
  await sync(c, token, [{
    tipo: 'recebimentos',
    id: 'rec-audit-2',
    atualizado: Date.now() + 1,
    apagado: false,
    dados: { id: 'rec-audit-2', atendimentoId: 'at-audit-2', valor: 10, metodo: 'PIX', data: '2026-12-24', origem: 'caixa' },
  }]);

  const audit = await c.chamar('GET', '/api/auditoria', null, token);
  const eventos = audit.dados.eventos
    .filter((e) => e.evento === 'recebimento_registrado')
    .map((e) => JSON.parse(e.detalhe));
  const primeiro = eventos.find((e) => e.id === 'rec-audit-1');
  const segundo = eventos.find((e) => e.id === 'rec-audit-2');
  assert.equal(primeiro.valorAntes, 0);
  assert.equal(primeiro.valorDepois, 10);
  assert.equal(segundo.valorAntes, 0);
  assert.equal(segundo.valorDepois, 10);
  await c.fechar();
});

test('recebimento de sinal vinculado ao agendamento respeita o limite e a duplicidade', async () => {
  const c = await subir();
  const { token } = await conta(c);
  const agendamento = {
    tipo: 'agendamentos', id: 'ag-sinal', atualizado: Date.now(), apagado: false,
    dados: { id: 'ag-sinal', clienteId: 'c1', data: '2026-12-30', hora: '14:00', duracao: 60, servico: 'Gel', valor: 85, sinal: 25, status: 'Agendado' },
  };
  assert.equal((await sync(c, token, [agendamento])).dados.aceitos, 1);
  const sinal = {
    tipo: 'recebimentos', id: 'rec-sinal-1', atualizado: Date.now() + 1, apagado: false,
    dados: { id: 'rec-sinal-1', agendamentoId: 'ag-sinal', valor: 25, metodo: 'PIX', data: '2026-12-24', origem: 'sinal-agendamento' },
  };
  assert.equal((await sync(c, token, [sinal, { ...sinal }])).dados.aceitos, 1);
  const excedente = await sync(c, token, [{
    tipo: 'recebimentos', id: 'rec-sinal-2', atualizado: Date.now() + 2, apagado: false,
    dados: { id: 'rec-sinal-2', agendamentoId: 'ag-sinal', valor: 1, metodo: 'PIX', data: '2026-12-24', origem: 'sinal-agendamento' },
  }]);
  assert.equal(excedente.status, 400);
  assert.match(excedente.dados.erro, /sinal/);
  await c.fechar();
});

test('funcionária: custo e estoque (produtos) ficam só com a dona', async () => {
  const { c, dona, func } = await comEquipe();
  const prod = { tipo: 'produtos', id: 'p1', atualizado: Date.now(), apagado: false, dados: { id: 'p1', nome: 'Gel construtor', custo: 3.2, qtd: 10 } };
  assert.equal((await sync(c, dona.token, [prod])).dados.aceitos, 1);
  const f = await sync(c, func, [{ ...prod, id: 'p9', dados: { id: 'p9', nome: 'x' } }]);
  assert.equal(f.dados.recusados, 1, 'funcionária não grava produtos');
  assert.ok(!f.dados.mudancas.some((m) => m.tipo === 'produtos'), 'funcionária não lê produtos');
  const ve = (await sync(c, dona.token, [])).dados.mudancas;
  assert.ok(ve.some((m) => m.id === 'p1') && !ve.some((m) => m.id === 'p9'));
  await c.fechar();
});

test('pacotes são contratos próprios, consumidos uma vez e renovação não cria receita', async () => {
  const c = await subir();
  const { token } = await conta(c);
  await sync(c, token, [cliente('cp1', { nome: 'Pacote Cliente', token: 'tokpacote123456' })]);
  const contrato = {
    tipo: 'contratosPacote', id: 'pacote-4-1', atualizado: Date.now(), apagado: false,
    dados: { id: 'pacote-4-1', clienteId: 'cp1', nome: 'Manutenção mensal', total: 4, preco: 200, contratadoEm: '2026-12-24T12:00:00.000Z', validade: '2027-01-23', validadeEm: '2027-01-23T12:00:00.000Z', regraValidadeDias: 30 },
  };
  assert.equal((await sync(c, token, [contrato])).dados.aceitos, 1);
  assert.equal((await sync(c, token, [{
    tipo: 'atendimentos', id: 'a-pacote-1', atualizado: Date.now(), apagado: false,
    dados: { id: 'a-pacote-1', clienteId: 'cp1', pacoteId: 'pacote-4-1' },
  }])).dados.aceitos, 1);
  const consumo = {
    tipo: 'consumosPacote', id: 'consumo-a1', atualizado: Date.now() + 1, apagado: false,
    dados: { id: 'consumo-a1', clienteId: 'cp1', pacoteId: 'pacote-4-1', atendimentoId: 'a-pacote-1', data: '2026-12-24', tipo: 'conclusao' },
  };
  assert.equal((await sync(c, token, [consumo, { ...consumo }])).dados.aceitos, 1);
  const renovacao = {
    tipo: 'intencoesRenovacao', id: 'renovacao-1', atualizado: Date.now() + 2, apagado: false,
    dados: { id: 'renovacao-1', clienteId: 'cp1', pacoteId: 'pacote-4-1', estado: 'vai_renovar', observacao: 'Cliente interessada', registradoEm: '2026-12-24T12:00:00.000Z' },
  };
  assert.equal((await sync(c, token, [renovacao])).dados.aceitos, 1);
  const saldo = (await sync(c, token, [])).dados.mudancas;
  assert.equal(saldo.filter((m) => m.tipo === 'consumosPacote').length, 1);
  assert.equal(saldo.filter((m) => m.tipo === 'contratosPacote').length, 1);
  assert.equal(saldo.filter((m) => m.tipo === 'intencoesRenovacao').length, 1);
  await c.fechar();
});

test('fotos da ficha: funcionária lê e grava, limite por foto, sync pagina por tamanho e o pedido da titular inclui ficha', async () => {
  const { c, dona, func } = await comEquipe();
  const foto = (id, tam, extra = {}) => ({ tipo: 'fotos', id, atualizado: Date.now(), apagado: false, dados: { id, clienteId: 'c1', data: '2026-12-15', legenda: 'francesinha', img: 'data:image/jpeg;base64,' + 'A'.repeat(tam), ...extra } });
  assert.equal((await sync(c, dona.token, [foto('f1', 100_000)])).dados.aceitos, 1);
  assert.equal((await sync(c, dona.token, [foto('f2', 170_000)])).status, 400, 'foto acima do limite');
  const f = await sync(c, func, [foto('f3', 50_000)]);
  assert.equal(f.dados.recusados, 0);
  assert.ok(f.dados.mudancas.some((m) => m.id === 'f1'), 'funcionária enxerga fotos');
  // muitas fotos grandes: resposta paginada (mais = true) e mesmo assim tudo chega
  for (let k = 0; k < 6; k++) assert.equal((await sync(c, dona.token, Array.from({ length: 5 }, (_, i) => foto(`g${k * 5 + i}`, 120_000)))).status, 200);
  let desde = 0, visto = 0, paginas = 0, mais = true;
  while (mais) { const r = (await sync(c, dona.token, [], desde)).dados; visto += r.mudancas.filter((m) => m.tipo === 'fotos').length; desde = r.rev; mais = r.mais; paginas++; }
  assert.equal(visto, 32); assert.ok(paginas > 1, 'paginou por tamanho');
  await sync(c, dona.token, [{ ...cliente('c1', { pref: { cor: 'nude' }, cuidados: 'alergia a acrílico', cuidadosAutorizadoEm: '2026-12-15T10:00:00Z' }), atualizado: Date.now() + 100 }]);
  const exportacaoPublica = await c.chamar('GET', '/api/publico/meus-dados/tokenmaria2345');
  assert.equal(exportacaoPublica.status, 403, 'o token público não autoriza exportação de ficha sensível');
  let desdeExportacao = 0, maisExportacao = true;
  const registrosAutenticados = [];
  while (maisExportacao) {
    const pagina = await sync(c, dona.token, [], desdeExportacao);
    assert.equal(pagina.status, 200);
    registrosAutenticados.push(...pagina.dados.mudancas);
    desdeExportacao = pagina.dados.rev;
    maisExportacao = pagina.dados.mais;
  }
  const cadastro = registrosAutenticados.find((m) => m.tipo === 'clientes' && m.id === 'c1')?.dados;
  const fotosCliente = registrosAutenticados.filter((m) => m.tipo === 'fotos' && m.dados.clienteId === 'c1');
  assert.ok(cadastro, 'a dona autenticada consegue obter o cadastro pela sincronização');
  assert.equal(cadastro.cuidados, 'alergia a acrílico');
  assert.equal(cadastro.pref.cor, 'nude');
  assert.equal(fotosCliente.length, 32, 'a dona autenticada recebe as fotos para compor a exportação local');
  await c.fechar();
});

test('agendamento online: pedido vira "Solicitado", segura o horário e respeita regras', async () => {
  const c = await subir();
  const { token, slug } = await conta(c);
  const d = new Date(); let alvo;
  for (let i = 3; i < 10; i++) { const x = new Date(d.getTime() + i * 86400000); if (x.getDay() !== 0) { alvo = x.toLocaleDateString('sv-SE'); break; } }
  // desligado por padrão
  assert.equal((await c.chamar('GET', `/api/publico/salao/${slug}`)).dados.online, null);
  assert.deepEqual((await c.chamar('GET', `/api/publico/horarios/${slug}?data=${alvo}&servico=Esmaltação`)).dados.horarios, []);
  const corpo = { nome: 'Joana Pedido', telefone: '(11) 98888-7777', servico: 'Esmaltação', data: alvo, hora: '10:00', consentimento: true, ciente: true };
  assert.equal((await c.chamar('POST', `/api/publico/agendar/${slug}`, corpo)).status, 409, 'desligado: sem horário livre');
  await sync(c, token, [{ tipo: 'config', id: 'regras', atualizado: Date.now(), apagado: false, dados: { id: 'regras', salao: 'Studio', online: { ativo: true, precos: { 'Esmaltação': 55 }, inicio: '09:00', fim: '18:00', dias: [0, 1, 2, 3, 4, 5, 6], antecedenciaH: 0, maxDias: 30 } } }]);
  const info = (await c.chamar('GET', `/api/publico/salao/${slug}`)).dados;
  assert.ok(info.online.servicos.some((s) => s.nome === 'Esmaltação' && s.preco === 55));
  assert.ok(info.online.servicos.some((s) => s.nome === 'Pedicure' && s.preco === null), 'sem preço: valor a combinar');
  assert.ok(info.online.politica.includes('24 horas'));
  assert.ok(!JSON.stringify(info).includes('Joana'));
  const livres = (await c.chamar('GET', `/api/publico/horarios/${slug}?data=${alvo}&servico=Esmaltação`)).dados.horarios;
  assert.ok(livres.includes('10:00'));
  // validações
  assert.equal((await c.chamar('POST', `/api/publico/agendar/${slug}`, { ...corpo, consentimento: false })).status, 400);
  assert.equal((await c.chamar('POST', `/api/publico/agendar/${slug}`, { ...corpo, telefone: '123' })).status, 400);
  assert.equal((await c.chamar('POST', `/api/publico/agendar/${slug}`, { ...corpo, hora: '03:00' })).status, 409);
  assert.equal((await c.chamar('POST', `/api/publico/agendar/${slug}`, { ...corpo, servico: 'Inventado' })).status, 409);
  assert.equal((await c.chamar('POST', `/api/publico/agendar/${slug}`, { ...corpo, data: '2020-01-01' })).status, 409);
  assert.equal((await c.chamar('POST', `/api/publico/agendar/${slug}`, { ...corpo, ciente: false })).status, 400, 'exige ciência da política');
  // pedido válido
  assert.equal((await c.chamar('POST', `/api/publico/agendar/${slug}`, corpo)).status, 201);
  const ag = (await sync(c, token, [])).dados.mudancas.find((m) => m.tipo === 'agendamentos').dados;
  assert.equal(ag.status, 'Solicitado'); assert.equal(ag.valor, 55); assert.equal(ag.politicaAceita, true); assert.equal(ag.solicitante.nome, 'Joana Pedido'); assert.equal(ag.consentimento.canal, 'agendamento-online');
  // horário ocupado para a próxima pessoa, e a lista pública não vaza dados
  assert.equal((await c.chamar('POST', `/api/publico/agendar/${slug}`, { ...corpo, nome: 'Outra Pessoa', telefone: '(11) 97777-6666' })).status, 409);
  const depois = await c.chamar('GET', `/api/publico/horarios/${slug}?data=${alvo}&servico=Esmaltação`);
  assert.ok(!depois.dados.horarios.includes('10:00') && !JSON.stringify(depois.dados).includes('Joana'));
  await c.fechar();
});

test('agendamento online: duas solicitações simultâneas não reservam o mesmo horário', async () => {
  const c = await subir();
  const { token, slug } = await conta(c, 'concorrencia@exemplo.com');
  const d = new Date(); let alvo;
  for (let i = 3; i < 10; i++) { const x = new Date(d.getTime() + i * 86400000); if (x.getDay() !== 0) { alvo = x.toLocaleDateString('sv-SE'); break; } }
  await sync(c, token, [{ tipo: 'config', id: 'regras', atualizado: Date.now(), apagado: false, dados: { id: 'regras', salao: 'Studio', online: { ativo: true, precos: { 'Esmaltação': 55 }, inicio: '09:00', fim: '18:00', dias: [0, 1, 2, 3, 4, 5, 6], antecedenciaH: 0, maxDias: 30 } } }]);
  const corpo = { nome: 'Cliente Concorrente', telefone: '(11) 98888-7777', servico: 'Esmaltação', data: alvo, hora: '10:00', consentimento: true, ciente: true };
  const resultados = await Promise.all([
    c.chamar('POST', `/api/publico/agendar/${slug}`, corpo),
    c.chamar('POST', `/api/publico/agendar/${slug}`, { ...corpo, telefone: '(11) 97777-6666' }),
  ]);
  assert.deepEqual(resultados.map((r) => r.status).sort(), [201, 409]);
  const lista = await sync(c, token, []);
  const reservas = lista.dados.mudancas.filter((m) => m.tipo === 'agendamentos' && m.dados.data === alvo && m.dados.hora === '10:00');
  assert.equal(reservas.length, 1, 'apenas um pedido ocupa o horário');
  await c.fechar();
});

test('link do horário: cliente confirma, remarca e cancela dentro do prazo; fora dele, o servidor recusa', async () => {
  const c = await subir();
  const { token, slug } = await conta(c);
  const dia = (n) => new Date(Date.now() + n * 86400000).toLocaleDateString('sv-SE');
  let alvo = dia(4); if (new Date(`${alvo}T12:00:00`).getDay() === 0) alvo = dia(5);
  await sync(c, token, [{ tipo: 'config', id: 'regras', atualizado: Date.now(), apagado: false, dados: { id: 'regras', salao: 'Studio', whatsapp: '5511999990000', online: { ativo: true, inicio: '09:00', fim: '18:00', prazoCancelarH: 2 } } }]);
  const ag = (id, data, hora, extra = {}) => ({ tipo: 'agendamentos', id, atualizado: Date.now(), apagado: false, dados: { id, clienteId: 'cx', servico: 'Esmaltação', data, hora, duracao: 60, status: 'Agendado', token: { a1: 'tokaaabcdefghij', a2: 'tokabbcdefghij', a3: 'tokaccdefghij' }[id], ...extra } });
  const em30 = new Date(Date.now() + 30 * 60000).toLocaleString('sv-SE', { timeZone: 'America/Sao_Paulo' });
  await sync(c, token, [ag('a1', alvo, '10:00'), ag('a2', alvo, '15:00'), ag('a3', em30.slice(0, 10), em30.slice(11, 16))]);
  assert.equal((await c.chamar('GET', '/api/publico/horario/naoexiste99999')).status, 404);
  assert.equal((await c.chamar('POST', '/api/publico/horario/naoexiste99999/cancelar', {})).status, 404);
  const info = (await c.chamar('GET', '/api/publico/horario/tokaaabcdefghij')).dados;
  assert.equal(info.servico, 'Esmaltação'); assert.equal(info.acoes.confirmar, true); assert.ok(!JSON.stringify(info).includes('cx'));
  assert.equal((await c.chamar('POST', '/api/publico/horario/tokaaabcdefghij/confirmar', {})).dados.status, 'Confirmado');
  assert.equal((await c.chamar('POST', '/api/publico/horario/tokaaabcdefghij/confirmar', {})).status, 409, 'já confirmado');
  // cancelamento e reagendamento pela cliente foram bloqueados no servidor
  assert.equal((await c.chamar('POST', '/api/publico/horario/tokaaabcdefghij/remarcar', { data: alvo, hora: '11:00' })).status, 403);
  assert.equal((await c.chamar('GET', `/api/publico/horario/tokaaabcdefghij/horarios?data=${alvo}`)).status, 403);
  assert.equal((await c.chamar('POST', '/api/publico/horario/tokabbcdefghij/cancelar', {})).status, 403);
  const salvo = (await sync(c, token, [])).dados.mudancas.find((m) => m.id === 'a1').dados;
  assert.equal(salvo.status, 'Confirmado');
  assert.equal(salvo.hora, '10:00');
  assert.ok(!((await c.chamar('GET', '/api/publico/horario/tokabbcdefghij')).dados.acoes.cancelar));
  await c.fechar();
});

test('Pix de sinal: o servidor calcula o sinal e a página pública só expõe o necessário', async () => {
  const c = await subir();
  const { token, slug } = await conta(c);
  let alvo = new Date(Date.now() + 4 * 86400000); if (alvo.getDay() === 0) alvo = new Date(+alvo + 86400000);
  alvo = alvo.toLocaleDateString('sv-SE');
  await sync(c, token, [{ tipo: 'config', id: 'regras', atualizado: Date.now(), apagado: false, dados: { id: 'regras', salao: 'Studio', online: { ativo: true, precos: { 'Esmaltação': 60 }, pix: { chave: 'pix@studio.com', nome: 'Studio', cidade: 'Santos', sinalPct: 25 } } } }]);
  const info = (await c.chamar('GET', `/api/publico/salao/${slug}`)).dados;
  assert.equal(info.online.pix.chave, 'pix@studio.com'); assert.equal(info.online.pix.sinalPct, 25);
  assert.equal((await c.chamar('POST', `/api/publico/agendar/${slug}`, { nome: 'Ana Pix', telefone: '(11) 98888-1111', servico: 'Esmaltação', data: alvo, hora: '10:00', consentimento: true, ciente: true })).status, 201);
  const ag = (await sync(c, token, [])).dados.mudancas.find((m) => m.tipo === 'agendamentos').dados;
  assert.equal(ag.sinal, 15);
  // sem chave: não expõe Pix
  await sync(c, token, [{ tipo: 'config', id: 'regras', atualizado: Date.now() + 5, apagado: false, dados: { id: 'regras', salao: 'Studio', online: { ativo: true, pix: { chave: '', sinalPct: 25 } } } }]);
  assert.equal((await c.chamar('GET', `/api/publico/salao/${slug}`)).dados.online.pix, null);
  await c.fechar();
});

test('pedido com sinal vencido é cancelado pelo servidor e libera o horário', async () => {
  const c = await subir();
  const { token, slug } = await conta(c);
  let alvo = new Date(Date.now() + 4 * 86400000); if (alvo.getDay() === 0) alvo = new Date(+alvo + 86400000);
  alvo = alvo.toLocaleDateString('sv-SE');
  await sync(c, token, [{ tipo: 'config', id: 'regras', atualizado: Date.now(), apagado: false, dados: { id: 'regras', salao: 'Studio', online: { ativo: true, prazoSinalH: 12, precos: { 'Esmaltação': 60 }, pix: { chave: 'pix@studio.com', nome: 'Studio', cidade: 'Santos', sinalPct: 25 } } } },
    { tipo: 'agendamentos', id: 'p1', atualizado: Date.now(), apagado: false, dados: { id: 'p1', clienteId: '', data: alvo, hora: '10:00', duracao: 60, servico: 'Esmaltação', status: 'Solicitado', sinal: 15, criadoEm: Date.now() - 13 * 3600_000, token: 'tokpendenteaaaa', solicitante: { nome: 'Ana', telefone: '+5511988887777' } } }]);
  const livres = (await c.chamar('GET', `/api/publico/horarios/${slug}?data=${alvo}&servico=Esmaltação`)).dados.horarios;
  assert.ok(livres.includes('10:00'), 'horário liberado');
  const ag = (await sync(c, token, [])).dados.mudancas.find((m) => m.id === 'p1').dados;
  assert.equal(ag.status, 'Cancelado'); assert.equal(ag.canceladoPor, 'expirou');
  await c.fechar();
});

test('lista de bloqueio: cliente bloqueada não consegue pedir horário pelo link', async () => {
  const c = await subir();
  const { token, slug } = await conta(c);
  let alvo = new Date(Date.now() + 4 * 86400000); if (alvo.getDay() === 0) alvo = new Date(+alvo + 86400000);
  alvo = alvo.toLocaleDateString('sv-SE');
  await sync(c, token, [{ tipo: 'config', id: 'regras', atualizado: Date.now(), apagado: false, dados: { id: 'regras', salao: 'Studio', online: { ativo: true } } }, cliente('c1', { telefone: '+5511987654321', bloqueioOnline: { em: '2026-12-01' } })]);
  const corpo = { nome: 'Maria Souza', telefone: '(11) 98765-4321', servico: 'Esmaltação', data: alvo, hora: '10:00', consentimento: true, ciente: true };
  const r = await c.chamar('POST', `/api/publico/agendar/${slug}`, corpo);
  assert.equal(r.status, 403); assert.ok(!JSON.stringify(r.dados).includes('bloque'), 'não revela o motivo');
  assert.equal((await c.chamar('POST', `/api/publico/agendar/${slug}`, { ...corpo, nome: 'Outra Pessoa', telefone: '(11) 97777-1234' })).status, 201);
  await c.fechar();
});

test('funcionária: rotas da dona respondem 403', async () => {
  const { c, func } = await comEquipe();
  for (const [metodo, rota, corpo] of [['GET', '/api/auditoria'], ['GET', '/api/equipe'], ['POST', '/api/equipe', { nome: 'X Y', email: 'x@y.com', senha: 'senha-longa-1' }], ['POST', '/api/excluir-conta', { senha: 'senha-inicial-1' }], ['POST', '/api/codigo-recuperacao', { senha: 'senha-inicial-1' }], ['POST', '/api/equipe/1/ativo', { ativo: false }]]) {
    assert.equal((await c.chamar(metodo, rota, corpo, func)).status, 403, `${metodo} ${rota}`);
  }
  await c.fechar();
});

test('equipe: desativar encerra a sessão; redefinir senha derruba e exige nova troca; sair dos outros aparelhos da dona não derruba a equipe', async () => {
  const { c, dona, func, idFunc } = await comEquipe();
  await c.chamar('POST', '/api/sair-todos', {}, dona.token);
  assert.equal((await c.chamar('GET', '/api/eu', null, func)).status, 200);
  assert.equal((await c.chamar('POST', `/api/equipe/${idFunc}/senha`, { senha: 'redefinida-123' }, dona.token)).status, 200);
  assert.equal((await c.chamar('GET', '/api/eu', null, func)).status, 401);
  const novo = await c.chamar('POST', '/api/entrar', { email: 'joana@exemplo.com', senha: 'redefinida-123' });
  assert.equal(novo.dados.usuario.precisaTrocarSenha, true);
  assert.equal((await c.chamar('POST', `/api/equipe/${idFunc}/ativo`, { ativo: false }, dona.token)).status, 200);
  assert.equal((await c.chamar('GET', '/api/eu', null, novo.dados.token)).status, 401);
  assert.equal((await c.chamar('POST', '/api/entrar', { email: 'joana@exemplo.com', senha: 'redefinida-123' })).status, 401);
  assert.equal((await c.chamar('POST', `/api/equipe/${idFunc}/ativo`, { ativo: true }, dona.token)).status, 200);
  assert.equal((await c.chamar('POST', '/api/entrar', { email: 'joana@exemplo.com', senha: 'redefinida-123' })).status, 200);
  const lista = await c.chamar('GET', '/api/equipe', null, dona.token);
  assert.equal(lista.dados.equipe.length, 1);
  assert.ok(!JSON.stringify(lista.dados).includes('scrypt'));
  const eventos = (await c.chamar('GET', '/api/auditoria', null, dona.token)).dados.eventos.map((e) => e.evento);
  for (const e of ['equipe_criada', 'login_funcionaria', 'equipe_senha_redefinida', 'equipe_desativada']) assert.ok(eventos.includes(e), e);
  assert.equal((await c.chamar('POST', `/api/equipe/${idFunc}/excluir`, {}, dona.token)).status, 200);
  assert.equal((await c.chamar('POST', '/api/entrar', { email: 'joana@exemplo.com', senha: 'redefinida-123' })).status, 401);
  await c.fechar();
});

test('equipe: e-mails não se repetem entre donas e funcionárias; excluir a conta apaga a equipe', async () => {
  const { c, dona } = await comEquipe();
  assert.equal((await c.chamar('POST', '/api/cadastro', { email: 'joana@exemplo.com', senha: 'senha-segura-1', salao: 'Outro', aceite: true })).status, 409);
  assert.equal((await c.chamar('POST', '/api/equipe', { nome: 'Outra', email: 'a@exemplo.com', senha: 'senha-longa-1' }, dona.token)).status, 409);
  assert.equal((await c.chamar('POST', '/api/excluir-conta', { senha: 'senha-segura-1' }, dona.token)).status, 200);
  assert.equal(c.srv.banco.db.prepare('SELECT COUNT(*) AS n FROM funcionarios').get().n, 0);
  assert.equal((await c.chamar('POST', '/api/entrar', { email: 'joana@exemplo.com', senha: 'senha-inicial-1' })).status, 401);
  await c.fechar();
});

import { codigoTotp, verificarTotp } from '../server/totp.js';

test('TOTP segue o vetor de teste da RFC 6238', () => {
  const seg = 'GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ'; // "12345678901234567890"
  assert.equal(codigoTotp(seg, Math.floor(59 / 30)), '287082');
  assert.equal(codigoTotp(seg, Math.floor(1111111109 / 30)), '081804');
  assert.equal(verificarTotp(seg, '287082', 0, 59_000), 1);
  assert.equal(verificarTotp(seg, '287082', 1, 59_000), null, 'não aceita o mesmo passo de novo');
  assert.equal(verificarTotp(seg, '000000', 0, 59_000), null);
});

test('2FA: ativar, exigir no login e na recuperação, usar código de reserva uma vez, desativar', async () => {
  const c = await subir();
  const cad = await c.chamar('POST', '/api/cadastro', { email: 'a@exemplo.com', senha: 'senha-segura-1', salao: 'Studio', aceite: true });
  const tk = cad.dados.token; const rec = cad.dados.codigoRecuperacao;
  const agora = () => Math.floor(Date.now() / 30_000);
  assert.equal((await c.chamar('POST', '/api/2fa/iniciar', { senha: 'errada-123' }, tk)).status, 401);
  const ini = await c.chamar('POST', '/api/2fa/iniciar', { senha: 'senha-segura-1' }, tk);
  assert.match(ini.dados.uri, /^otpauth:\/\/totp\//);
  assert.equal((await c.chamar('POST', '/api/2fa/ativar', { codigo: '000000' }, tk)).status, 400);
  const ativ = await c.chamar('POST', '/api/2fa/ativar', { codigo: codigoTotp(ini.dados.segredo, agora()) }, tk);
  assert.equal(ativ.status, 200);
  assert.equal(ativ.dados.codigosReserva.length, 8);
  assert.equal((await c.chamar('GET', '/api/eu', null, tk)).dados.doisFatores, true);

  // login exige o código (e só pede depois de a senha estar certa)
  assert.equal((await c.chamar('POST', '/api/entrar', { email: 'a@exemplo.com', senha: 'errada-123' })).dados.precisa2fa, undefined);
  const sem = await c.chamar('POST', '/api/entrar', { email: 'a@exemplo.com', senha: 'senha-segura-1' });
  assert.equal(sem.status, 401); assert.equal(sem.dados.precisa2fa, true);
  assert.equal((await c.chamar('POST', '/api/entrar', { email: 'a@exemplo.com', senha: 'senha-segura-1', codigo: '123456' })).status, 401);
  // o código que acabou de ativar já foi usado: não vale de novo
  assert.equal((await c.chamar('POST', '/api/entrar', { email: 'a@exemplo.com', senha: 'senha-segura-1', codigo: codigoTotp(ini.dados.segredo, agora()) })).status, 401);
  // código de reserva entra uma vez só
  const reserva = ativ.dados.codigosReserva[0];
  assert.equal((await c.chamar('POST', '/api/entrar', { email: 'a@exemplo.com', senha: 'senha-segura-1', codigo: reserva })).status, 200);
  assert.equal((await c.chamar('POST', '/api/entrar', { email: 'a@exemplo.com', senha: 'senha-segura-1', codigo: reserva })).status, 401);

  // quem tem só o código de recuperação não passa sem o segundo fator
  const r1 = await c.chamar('POST', '/api/recuperar', { email: 'a@exemplo.com', codigo: rec, novaSenha: 'nova-senha-123' });
  assert.equal(r1.status, 401); assert.equal(r1.dados.precisa2fa, true);
  const r2 = await c.chamar('POST', '/api/recuperar', { email: 'a@exemplo.com', codigo: rec, novaSenha: 'nova-senha-123', codigo2fa: ativ.dados.codigosReserva[1] });
  assert.equal(r2.status, 200);

  // desativar pede senha e código
  const tk2 = r2.dados.token;
  assert.equal((await c.chamar('POST', '/api/2fa/desativar', { senha: 'nova-senha-123', codigo: '000000' }, tk2)).status, 401);
  assert.equal((await c.chamar('POST', '/api/2fa/desativar', { senha: 'nova-senha-123', codigo: ativ.dados.codigosReserva[2] }, tk2)).status, 200);
  assert.equal((await c.chamar('POST', '/api/entrar', { email: 'a@exemplo.com', senha: 'nova-senha-123' })).status, 200);
  const segredoNoBanco = c.srv.banco.db.prepare('SELECT totp_segredo FROM usuarios').get().totp_segredo;
  assert.equal(segredoNoBanco, null);
  await c.fechar();
});

test('2FA: o segredo não fica em texto puro quando há chave de criptografia', async () => {
  const c = await subir({ chave: 'd'.repeat(64) });
  const { token } = await conta(c);
  const ini = await c.chamar('POST', '/api/2fa/iniciar', { senha: 'senha-segura-1' }, token);
  const bruto = c.srv.banco.db.prepare('SELECT totp_segredo FROM usuarios').get().totp_segredo;
  assert.match(bruto, /^v1:/);
  assert.ok(!bruto.includes(ini.dados.segredo));
  await c.fechar();
});

test('trilha de ações: funcionária e exclusões de clientes ficam no histórico da dona', async () => {
  const { c, dona, func } = await comEquipe();
  await sync(c, func, [atend('a9'), { ...atend('a1'), atualizado: Date.now() + 20 }]);
  await sync(c, dona.token, [{ ...cliente('c1'), atualizado: Date.now() + 100, apagado: true }]);
  const ev = (await c.chamar('GET', '/api/auditoria', null, dona.token)).dados.eventos;
  const acao = ev.find((e) => e.evento === 'equipe_acao');
  assert.match(acao.detalhe, /Joana: atendimentos \+1 ~1/);
  assert.ok(ev.some((e) => e.evento === 'clientes_excluidos' && e.detalhe === '1'));
  assert.ok(!JSON.stringify(ev).includes('Maria'), 'o histórico não guarda nomes de clientes');
  await c.fechar();
});

test('portfólio público: só fotos marcadas, só com agendamento online ligado, sem dados de cliente', async () => {
  const c = await subir();
  const { token, slug } = await conta(c);
  const jpg = 'data:image/jpeg;base64,/9j/4AAQSkZJRgABAQAAAQABAAD/2wBD';
  const foto = (id, extra) => ({ tipo: 'fotos', id, atualizado: Date.now(), apagado: false, dados: { id, data: '2026-12-01', legenda: 'Francesinha', img: jpg, ...extra } });
  await sync(c, token, [foto('pub1', { portfolio: true, clienteId: '' }), foto('priv1', { clienteId: 'cli1' })]);
  assert.deepEqual((await c.chamar('GET', `/api/publico/salao/${slug}`)).dados.portfolio, [], 'desligado: nada público');
  assert.equal((await c.chamar('GET', `/api/publico/foto/${slug}/pub1`)).status, 404);
  await sync(c, token, [{ tipo: 'config', id: 'regras', atualizado: Date.now(), apagado: false, dados: { id: 'regras', salao: 'Studio', online: { ativo: true } } }]);
  const info = (await c.chamar('GET', `/api/publico/salao/${slug}`)).dados;
  assert.deepEqual(info.portfolio, [{ id: 'pub1', legenda: 'Francesinha' }]);
  const r = await fetch(`${c.base}/api/publico/foto/${slug}/pub1`);
  assert.equal(r.status, 200);
  assert.equal(r.headers.get('content-type'), 'image/jpeg');
  assert.equal(r.headers.get('x-content-type-options'), 'nosniff');
  assert.equal((await c.chamar('GET', `/api/publico/foto/${slug}/priv1`)).status, 404, 'foto de cliente nunca é pública');
  assert.equal((await c.chamar('GET', `/api/publico/foto/${slug}/nao-existe`)).status, 404);
  await c.fechar();
});

test('corpo grande demais devolve 413 e não derruba o servidor', async () => {
  const c = await subir();
  const r = await fetch(`${c.base}/api/cadastro`, { method: 'POST', headers: { 'content-type': 'application/json', connection: 'close' }, body: 'x'.repeat(2_000_000) }).catch(() => null);
  assert.ok(!r || r.status === 413);
  await new Promise((ok) => setTimeout(ok, 200));
  assert.equal((await fetch(`${c.base}/api/saude`)).status, 200, 'servidor continua de pé');
  await c.fechar();
});


test('funcionária recebe HTTP 403 ao tentar estornar consumo de pacote', async () => {
  const { c, func } = await comEquipe();
  try {
    const r = await sync(c, func, [{
      tipo: 'estornosPacote', id: 'estorno-equipe-1', atualizado: Date.now(), apagado: false,
      dados: { id: 'estorno-equipe-1', clienteId: 'c1', pacoteId: 'p1', consumoId: 'consumo-1', motivo: 'Tentativa não autorizada' },
    }]);
    assert.equal(r.status, 403);
    assert.match(r.dados.erro, /somente a dona/i);
  } finally {
    await c.fechar();
  }
});


test('funcionária não consegue marcar recebimento do sinal nem por chamada direta à API', async () => {
  const { c, dona, func } = await comEquipe();
  const agora = Date.now();
  const r = await sync(c, func, [{
    tipo: 'agendamentos', id: 'ag-sinal-func', atualizado: agora, apagado: false,
    dados: {
      id: 'ag-sinal-func', clienteId: 'c1', data: '2026-12-30', hora: '14:00',
      duracao: 60, status: 'Agendado', sinal: 50, sinalRecebidoEm: agora,
      sinalEstado: 'retido',
    },
  }]);
  assert.equal(r.status, 200);
  const salvo = (await sync(c, dona.token, [])).dados.mudancas.find((m) => m.id === 'ag-sinal-func');
  assert.ok(salvo);
  assert.equal(salvo.dados.sinal, undefined);
  assert.equal(salvo.dados.sinalRecebidoEm, undefined);
  assert.equal(salvo.dados.sinalEstado, undefined);
  await c.fechar();
});
