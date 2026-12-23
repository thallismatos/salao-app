/** Rotas de conta, autenticação, recuperação, segundo fator e equipe.
 * Dependências são injetadas pelo servidor para manter regras e contratos existentes.
 */
export function criarHandlerContasEquipe(ctx) {
  const {
    banco, cadastroAberto, limitar, corpoJson, ErroHttp, hashSenha, validarSenha,
    log, metricas, metricasToken,
    usuarioLogado, hashToken, conferirBloqueio, conferirSenha, SENHA_FALSA,
    registrarFalha, limparFalhas, segundoFatorOk, timingSafeEqual, hashCodigo,
    novoCodigoRecuperacao, ipMascarado, exigirDono, tokenDe, novoSegredo,
    verificarTotp, uriTotp, novosCodigosReserva, hashReserva, json, abrirSessao,
    publicoUsuario, VERSAO_LEGAL, slugify, tokenSeguro,
  } = ctx;
  return async function tratar(req, res, url, ip) {
    const rota = `${req.method} ${url.pathname}`;
    let m0;
if (rota === 'POST /api/cadastro') {
  if (!cadastroAberto) throw new ErroHttp(403, 'Novos cadastros estão fechados neste servidor');
  limitar(`cad:${ip}`, 5, 3600_000);
  const { email, senha, salao, aceite } = await corpoJson(req, 10_000);
  if (aceite !== true) throw new ErroHttp(400, 'É preciso aceitar os Termos de Uso e a Política de Privacidade');
  const em = String(email || '').trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(em) || em.length > 120) throw new ErroHttp(400, 'E-mail inválido');
  if (typeof senha !== 'string' || senha.length < 8 || senha.length > 200) throw new ErroHttp(400, 'A senha precisa ter pelo menos 8 caracteres');
  const nome = String(salao || '').trim();
  if (nome.length < 2 || nome.length > 60) throw new ErroHttp(400, 'Informe o nome do salão');
  if (banco.usuarioPorEmail(em) || banco.funcionarioPorEmail(em)) throw new ErroHttp(409, 'Já existe uma conta com esse e-mail');
  let slug = slugify(nome);
  while (!banco.slugLivre(slug)) slug = `${slugify(nome).slice(0, 24)}-${tokenSeguro(4)}`;
  const id = banco.criarUsuario({ email: em, senha: await hashSenha(senha), slug, salao: nome });
  const codigoRecuperacao = novoCodigoRecuperacao();
  banco.guardarCodigo(id, hashCodigo(codigoRecuperacao));
  banco.aceitar(id, VERSAO_LEGAL);
  banco.auditar(id, 'conta_criada', ipMascarado(ip));
  return json(res, 201, { ...abrirSessao(id, { papel: 'dona', email: em, slug, salao: nome, aceiteOk: true }, null, req.headers['user-agent']), codigoRecuperacao });
}

if (rota === 'POST /api/entrar') {
  limitar(`login:${ip}`, 10, 60_000);
  const { email, senha, codigo } = await corpoJson(req, 10_000);
  const em = String(email || '').trim().toLowerCase();
  conferirBloqueio(em);
  const dona = banco.usuarioPorEmail(em);
  const func = dona ? null : banco.funcionarioPorEmail(em);
  const alvo = dona || func;
  const ok = await conferirSenha(String(senha || ''), alvo ? alvo.senha : SENHA_FALSA);
  if (!alvo || !ok || (func && !func.ativo)) {
    registrarFalha(em);
    if (alvo) banco.auditar(dona ? dona.id : func.usuario_id, 'login_falhou', ipMascarado(ip), func ? func.nome : null);
    throw new ErroHttp(401, 'E-mail ou senha incorretos');
  }
  if (dona && dona.totp_ativo) {
    if (!String(codigo || '').trim()) throw Object.assign(new ErroHttp(401, 'Digite o código do app autenticador'), { extra: { precisa2fa: true } });
    if (!segundoFatorOk(dona, codigo)) {
      registrarFalha(em);
      banco.auditar(dona.id, 'login_2fa_falhou', ipMascarado(ip));
      throw Object.assign(new ErroHttp(401, 'Código incorreto ou já usado'), { extra: { precisa2fa: true } });
    }
  }
  limparFalhas(em);
  if (func) {
    const d = banco.usuarioPorId(func.usuario_id);
    banco.acessoFuncionario(func.id);
    banco.auditar(d.id, 'login_funcionaria', ipMascarado(ip), func.nome);
    return json(res, 200, abrirSessao(d.id, publicoUsuario({ ...d, func }), func.id, req.headers['user-agent']));
  }
  banco.auditar(dona.id, 'login', ipMascarado(ip));
  return json(res, 200, abrirSessao(dona.id, publicoUsuario({ ...dona, func: null }), null, req.headers['user-agent']));
}

if (rota === 'POST /api/sair') {
  const m = /^Bearer (.+)$/.exec(req.headers.authorization || '');
  if (m) banco.apagarSessao(hashToken(m[1]));
  return json(res, 200, { ok: true });
}

if (rota === 'POST /api/recuperar') {
  limitar(`rec:${ip}`, 5, 3600_000);
  const { email, codigo, novaSenha, codigo2fa } = await corpoJson(req, 10_000);
  const em = String(email || '').trim().toLowerCase();
  conferirBloqueio(`rec:${em}`);
  const u = banco.usuarioPorEmail(em);
  validarSenha(novaSenha);
  const esperado = Buffer.from(u?.codigo || '0'.repeat(64));
  const recebido = Buffer.from(hashCodigo(codigo));
  const ok = u && u.codigo && esperado.length === recebido.length && timingSafeEqual(esperado, recebido);
  if (!ok) { registrarFalha(`rec:${em}`); throw new ErroHttp(401, 'E-mail ou código de recuperação incorretos'); }
  if (u.totp_ativo && !segundoFatorOk(u, codigo2fa)) { registrarFalha(`rec:${em}`); throw Object.assign(new ErroHttp(401, 'Esta conta usa verificação em dois fatores: informe também o código do app ou um código de reserva'), { extra: { precisa2fa: true } }); }
  limparFalhas(`rec:${em}`);
  banco.auditar(u.id, 'senha_recuperada', ipMascarado(ip));
  banco.trocarSenha(u.id, await hashSenha(novaSenha));
  banco.apagarSessoesDe(u.id);
  const novo = novoCodigoRecuperacao(); // o código usado deixa de valer
  banco.guardarCodigo(u.id, hashCodigo(novo));
  return json(res, 200, { ...abrirSessao(u.id, publicoUsuario({ ...u, func: null }), null, req.headers['user-agent']), codigoRecuperacao: novo });
}

if (rota === 'POST /api/senha') {
  const u = usuarioLogado(req);
  limitar(`senha:${u.id}`, 5, 600_000);
  const { atual, nova } = await corpoJson(req, 10_000);
  if (!await conferirSenha(String(atual || ''), u.func ? u.func.senha : u.senha)) throw new ErroHttp(401, 'A senha atual está incorreta');
  validarSenha(nova);
  if (u.func) {
    banco.definirSenhaFuncionario(u.func.id, await hashSenha(nova), false);
    banco.apagarSessoesFuncionario(u.func.id, hashToken(tokenDe(req)));
  } else {
    banco.trocarSenha(u.id, await hashSenha(nova));
    banco.apagarSessoesDe(u.id, hashToken(tokenDe(req)));
  }
  banco.auditar(u.id, 'senha_trocada', ipMascarado(ip), u.func ? u.func.nome : null);
  return json(res, 200, { ok: true });
}

if (rota === 'POST /api/sair-todos') {
  const u = usuarioLogado(req);
  banco.auditar(u.id, 'sair_de_todos', ipMascarado(ip), u.func ? u.func.nome : null);
  if (u.func) banco.apagarSessoesFuncionario(u.func.id, hashToken(tokenDe(req)));
  else banco.apagarSessoesDe(u.id, hashToken(tokenDe(req)));
  return json(res, 200, { ok: true });
}

if (rota === 'POST /api/codigo-recuperacao') {
  const u = exigirDono(usuarioLogado(req));
  limitar(`senha:${u.id}`, 5, 600_000);
  const { senha } = await corpoJson(req, 10_000);
  if (!await conferirSenha(String(senha || ''), u.senha)) throw new ErroHttp(401, 'A senha está incorreta');
  const novo = novoCodigoRecuperacao();
  banco.guardarCodigo(u.id, hashCodigo(novo));
  banco.auditar(u.id, 'codigo_recuperacao_novo', ipMascarado(ip));
  return json(res, 200, { codigoRecuperacao: novo });
}

if (rota === 'POST /api/aceite') {
  const u = usuarioLogado(req);
  if (u.func) return json(res, 200, { ok: true });
  banco.aceitar(u.id, VERSAO_LEGAL);
  banco.auditar(u.id, 'termos_aceitos', ipMascarado(ip), VERSAO_LEGAL);
  return json(res, 200, { ok: true });
}

if (rota === 'GET /api/auditoria') {
  const u = exigirDono(usuarioLogado(req));
  return json(res, 200, { eventos: banco.auditoriaDe(u.id, 40) });
}

if (rota === 'POST /api/excluir-conta') {
  const u = exigirDono(usuarioLogado(req));
  limitar(`senha:${u.id}`, 5, 600_000);
  const { senha } = await corpoJson(req, 10_000);
  if (!await conferirSenha(String(senha || ''), u.senha)) throw new ErroHttp(401, 'A senha está incorreta');
  banco.excluirUsuario(u.id);
  log('info', 'conta_excluida');
  return json(res, 200, { ok: true });
}

if (rota === 'GET /api/metricas') {
  const t = String(req.headers['x-metricas-token'] || '');
  if (!metricasToken || t.length !== metricasToken.length || !timingSafeEqual(Buffer.from(t), Buffer.from(metricasToken))) throw new ErroHttp(404, 'Rota não encontrada');
  return json(res, 200, { ...metricas, em: new Date().toISOString(), criptografia: banco.cifraAtiva });
}

/* ----- verificação em dois fatores (só a dona) ----- */
if (rota === 'POST /api/2fa/iniciar') {
  const u = exigirDono(usuarioLogado(req));
  limitar(`senha:${u.id}`, 5, 600_000);
  const { senha } = await corpoJson(req, 2_000);
  if (!await conferirSenha(String(senha || ''), u.senha)) throw new ErroHttp(401, 'A senha está incorreta');
  if (u.totp_ativo) throw new ErroHttp(400, 'A verificação em dois fatores já está ativa');
  const segredo = novoSegredo();
  banco.totpGuardarPendente(u.id, segredo);
  return json(res, 200, { segredo, uri: uriTotp(segredo, u.email) });
}
if (rota === 'POST /api/2fa/ativar') {
  const u = exigirDono(usuarioLogado(req));
  limitar(`senha:${u.id}`, 8, 600_000);
  const { codigo } = await corpoJson(req, 2_000);
  const seg = banco.totpSegredo(u);
  const passo = seg && !u.totp_ativo ? verificarTotp(seg, codigo, 0) : null;
  if (!passo) throw new ErroHttp(400, 'Código incorreto. Confira a hora do celular e tente de novo.');
  const reservas = novosCodigosReserva();
  banco.totpAtivar(u.id, reservas.map(hashReserva), passo);
  banco.auditar(u.id, '2fa_ativado', ipMascarado(ip));
  return json(res, 200, { codigosReserva: reservas });
}
if (rota === 'POST /api/2fa/desativar') {
  const u = exigirDono(usuarioLogado(req));
  limitar(`senha:${u.id}`, 5, 600_000);
  const { senha, codigo } = await corpoJson(req, 2_000);
  if (!await conferirSenha(String(senha || ''), u.senha)) throw new ErroHttp(401, 'A senha está incorreta');
  if (u.totp_ativo && !segundoFatorOk(u, codigo)) throw new ErroHttp(401, 'Código incorreto ou já usado');
  banco.totpDesativar(u.id);
  banco.auditar(u.id, '2fa_desativado', ipMascarado(ip));
  return json(res, 200, { ok: true });
}

/* ----- equipe (só a dona) ----- */
if (rota === 'GET /api/equipe') {
  const u = exigirDono(usuarioLogado(req));
  return json(res, 200, { equipe: banco.funcionarios(u.id).map((f) => ({ id: f.id, nome: f.nome, email: f.email, ativo: !!f.ativo, aguardaTrocaDeSenha: !!f.trocar_senha, ultimoAcesso: f.ultimo_acesso })) });
}
if (rota === 'POST /api/equipe') {
  const u = exigirDono(usuarioLogado(req));
  limitar(`equipe:${u.id}`, 20, 3600_000);
  const { nome, email, senha } = await corpoJson(req, 5_000);
  const n = String(nome || '').trim().replace(/\s+/g, ' ');
  const em = String(email || '').trim().toLowerCase();
  if (n.length < 2 || n.length > 60) throw new ErroHttp(400, 'Informe o nome da funcionária');
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(em) || em.length > 120) throw new ErroHttp(400, 'E-mail inválido');
  validarSenha(senha);
  if (banco.usuarioPorEmail(em) || banco.funcionarioPorEmail(em)) throw new ErroHttp(409, 'Já existe uma conta com esse e-mail');
  if (banco.funcionarios(u.id).length >= 10) throw new ErroHttp(400, 'Limite de 10 funcionárias por salão');
  const id = banco.criarFuncionario(u.id, { nome: n, email: em, senha: await hashSenha(senha) });
  banco.auditar(u.id, 'equipe_criada', ipMascarado(ip), n);
  return json(res, 201, { id });
}
if ((m0 = /^POST \/api\/equipe\/(\d+)\/(ativo|senha|excluir)$/.exec(rota))) {
  const u = exigirDono(usuarioLogado(req));
  limitar(`equipe:${u.id}`, 60, 3600_000);
  const f = banco.funcionario(u.id, Number(m0[1]));
  if (!f) throw new ErroHttp(404, 'Funcionária não encontrada');
  const corpo = await corpoJson(req, 2_000);
  if (m0[2] === 'ativo') {
    banco.ativarFuncionario(f.id, corpo.ativo === true);
    banco.auditar(u.id, corpo.ativo === true ? 'equipe_reativada' : 'equipe_desativada', ipMascarado(ip), f.nome);
  } else if (m0[2] === 'senha') {
    validarSenha(corpo.senha);
    banco.definirSenhaFuncionario(f.id, await hashSenha(corpo.senha), true);
    banco.apagarSessoesFuncionario(f.id);
    banco.auditar(u.id, 'equipe_senha_redefinida', ipMascarado(ip), f.nome);
  } else {
    banco.excluirFuncionario(f.id);
    banco.auditar(u.id, 'equipe_removida', ipMascarado(ip), f.nome);
  }
  return json(res, 200, { ok: true });
}


    return false;
  };
}
