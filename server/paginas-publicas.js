import { statsCliente, telefoneWhatsApp as numeroZap } from '../public/src/domain.js';
// Endpoints públicos do salão, cartões, presentes, titularidade e agendamento online.
// Regras e contratos HTTP permanecem compatíveis com o servidor anterior.
const TOKEN_OK = /^[a-z2-9]{10,40}$/;

export function criarHandlerPaginasPublicas(deps) {
  const {
    banco, limitar, ErroHttp, json, responder, corpoJson,
    regrasDe, hojeNoSalao, agoraNoSalao, fotosPortfolio, expirarPedidos, ipMascarado,
    cartaoPublico, statusPresente, telefoneWhatsApp, opcoesOnline, duracaoOnline, precoOnline,
    pixConfigurado, horariosLivres, clienteBloqueada, sinalValor, acoesDoHorario,
    novoId, tokenSeguro, VERSAO_LEGAL,
  } = deps;

  return async function tratarPaginasPublicas(req, res, url, ip) {
    const rota = `${req.method} ${url.pathname}`;
    let m;
    if ((m = /^GET \/api\/publico\/cartao\/([^/]+)$/.exec(rota))) {
      limitar(`pub:${ip}`, 90, 60_000);
      if (!TOKEN_OK.test(m[1])) throw new ErroHttp(404, 'Cartão não encontrado');
      const achado = banco.registroPorToken('clientes', m[1]);
      if (!achado) throw new ErroHttp(404, 'Cartão não encontrado');
      const uid = achado.usuarioId;
      const dono = banco.usuarioPorId(uid);
      const regras = regrasDe(uid);
      const dados = cartaoPublico(achado.dados, banco.lista(uid, 'clientes'), banco.lista(uid, 'atendimentos'), banco.lista(uid, 'agendamentos'), regras, hojeNoSalao());
      return json(res, 200, { ...dados, slug: dono.slug, mensagensAtivas: !!achado.dados.consentimento && !achado.dados.consentimento.revogadoEm, pedidos: (achado.dados.pedidos || []).map((p) => ({ tipo: p.tipo, em: p.em, atendido: !!p.atendidoEm })) });
    }

    if ((m = /^GET \/api\/publico\/presente\/([^/]+)$/.exec(rota))) {
      limitar(`pub:${ip}`, 90, 60_000);
      if (!TOKEN_OK.test(m[1])) throw new ErroHttp(404, 'Presente não encontrado');
      const achado = banco.registroPorToken('presentes', m[1]);
      if (!achado) throw new ErroHttp(404, 'Presente não encontrado');
      const uid = achado.usuarioId;
      const regras = regrasDe(uid);
      const st = statusPresente(achado.dados, banco.lista(uid, 'atendimentos'), hojeNoSalao());
      const g = achado.dados;
      return json(res, 200, {
        salao: regras.salao, whatsapp: telefoneWhatsApp(regras.whatsapp), codigo: g.codigo, para: g.para || '', de: g.de || '',
        mensagem: g.mensagem || '', valor: g.valor, saldo: st.saldo, status: st.status, validade: g.validade || null,
      });
    }

    if ((m = /^GET \/api\/publico\/salao\/([^/]+)$/.exec(rota))) {
      limitar(`pub:${ip}`, 90, 60_000);
      const dono = banco.usuarioPorSlug(m[1]);
      if (!dono) throw new ErroHttp(404, 'Salão não encontrado');
      const r = regrasDe(dono.id);
      const o = opcoesOnline(r);
      return json(res, 200, {
        salao: r.salao, premio: r.premio, visitasPremio: r.visitasPremio, cashbackPct: r.cashbackPct, bonusIndicacao: r.bonusIndicacao,
        portfolio: o.ativo ? fotosPortfolio(dono.id).slice(0, 12).map((f) => ({ id: f.id, legenda: f.legenda || '' })) : [],
        online: o.ativo ? { servicos: o.servicos.map((nome) => ({ nome, duracao: duracaoOnline(r, nome), preco: precoOnline(r, nome) || null })), politica: o.politica || '', maxDias: o.maxDias, dias: o.dias, whatsapp: telefoneWhatsApp(r.whatsapp), endereco: r.endereco || '', pix: pixConfigurado(r) ? { chave: o.pix.chave, nome: o.pix.nome || r.salao, cidade: o.pix.cidade || '', sinalPct: Number(o.pix.sinalPct), prazoH: o.prazoSinalH } : null } : null,
      });
    }

    // Portfólio: só fotos marcadas pela dona como públicas (portfolio:true), nunca as fotos de referência das clientes.
    if ((m = /^GET \/api\/publico\/foto\/([^/]+)\/([A-Za-z0-9_-]{1,40})$/.exec(rota))) {
      limitar(`foto:${ip}`, 240, 60_000);
      const dono = banco.usuarioPorSlug(m[1]);
      const f = dono && opcoesOnline(regrasDe(dono.id)).ativo ? fotosPortfolio(dono.id).find((x) => x.id === m[2]) : null;
      const b64 = /^data:image\/jpeg;base64,([A-Za-z0-9+/=]+)$/.exec(f?.img || '')?.[1];
      if (!b64) throw new ErroHttp(404, 'Foto não encontrada');
      return responder(res, 200, Buffer.from(b64, 'base64'), 'image/jpeg', { 'Cache-Control': 'public, max-age=300', 'Cross-Origin-Resource-Policy': 'same-origin' });
    }

    // Recibo do atendimento: o token do link é o segredo, como no cartão.
    if ((m = /^GET \/api\/publico\/recibo\/([^/]+)$/.exec(rota))) {
      limitar(`recibo:${ip}`, 60, 60_000);
      const achado = /^[A-Za-z0-9_-]{12,64}$/.test(m[1]) ? banco.registroPorToken('atendimentos', m[1]) : null;
      const a = achado?.dados;
      const cliente = a && banco.lista(achado.usuarioId, 'clientes').find((c) => c.id === a.clienteId);
      if (!cliente) throw new ErroHttp(404, 'Recibo não encontrado');
      const itens = (a.itens?.length ? a.itens : [{ servico: a.servico, valor: a.valor }]).map((i) => ({ servico: i.servico, valor: Number(i.valor) || 0 }));
      const regras = regrasDe(achado.usuarioId);
      const st = statsCliente(cliente, banco.lista(achado.usuarioId, 'atendimentos'), regras, hojeNoSalao());
      return json(res, 200, {
        whatsapp: numeroZap(regras.whatsapp),
        fidelidade: { atual: st.carimbosNoCartao, meta: regras.visitasPremio, liberado: st.premioLiberado, premio: regras.premio },
        salao: regras.salao, nome: String(cliente.nome || '').split(' ')[0], data: a.data, itens,
        credito: Number(a.creditoUsado) || 0, total: Math.max(0, (Number(a.valor) || 0) - (Number(a.creditoUsado) || 0)),
        pagamento: a.pagamento || '', fiado: a.pagamento === 'Fiado' && !a.recebidoEm,
      });
    }

    // Agendamento online: a cliente vê só horários livres (sem dados de ninguém) e envia um PEDIDO que a dona aprova.
    if ((m = /^GET \/api\/publico\/horarios\/([^/]+)$/.exec(rota))) {
      limitar(`horarios:${ip}`, 120, 60_000);
      const dono = banco.usuarioPorSlug(m[1]);
      if (!dono) throw new ErroHttp(404, 'Salão não encontrado');
      expirarPedidos(dono.id);
      const servico = url.searchParams.get('servico') || '';
      const data = url.searchParams.get('data') || '';
      const horarios = horariosLivres({ data, servico, regras: regrasDe(dono.id), agendamentos: banco.lista(dono.id, 'agendamentos'), hoje: hojeNoSalao(), agora: agoraNoSalao() });
      return json(res, 200, { horarios });
    }

    if ((m = /^POST \/api\/publico\/agendar\/([^/]+)$/.exec(rota))) {
      limitar(`agendar:${ip}`, 6, 3600_000);
      const dono = banco.usuarioPorSlug(m[1]);
      if (dono) expirarPedidos(dono.id);
      if (!dono) throw new ErroHttp(404, 'Salão não encontrado');
      limitar(`agendar-salao:${dono.id}`, 100, 24 * 3600_000);
      const { nome, telefone, servico, data, hora, consentimento, obs, ciente } = await corpoJson(req, 5_000);
      const n = String(nome || '').trim().replace(/\s+/g, ' ');
      if (n.length < 2 || n.length > 80) throw new ErroHttp(400, 'Informe seu nome');
      const tel = telefoneWhatsApp(telefone);
      if (!tel) throw new ErroHttp(400, 'Informe um WhatsApp válido com DDD');
      if (consentimento !== true) throw new ErroHttp(400, 'É preciso aceitar receber mensagens sobre este horário');
      const regras = regrasDe(dono.id);
      if (opcoesOnline(regras).politica && ciente !== true) throw new ErroHttp(400, 'Confirme que leu a política de cancelamento');
      const ags = banco.lista(dono.id, 'agendamentos');
      const pendentes = ags.filter((a) => a.status === 'Solicitado' && a.solicitante?.telefone === `+${tel}`).length;
      if (clienteBloqueada(banco.lista(dono.id, 'clientes'), tel)) throw new ErroHttp(403, 'Não foi possível pedir este horário pelo link. Fale com o salão pelo WhatsApp.');
      if (pendentes >= 3) throw new ErroHttp(429, 'Você já tem pedidos aguardando resposta do salão.');
      const ag = {
        id: novoId(), clienteId: '', data, hora, duracao: duracaoOnline(regras, servico), servico, valor: precoOnline(regras, servico), valorInformado: precoOnline(regras, servico) > 0, politicaAceita: !!opcoesOnline(regras).politica, status: 'Solicitado',
        ...(sinalValor(regras, precoOnline(regras, servico)) > 0 ? { sinal: sinalValor(regras, precoOnline(regras, servico)) } : {}),
        token: tokenSeguro(16), solicitante: { nome: n, telefone: `+${tel}` }, obs: String(obs || '').trim().slice(0, 200), criadoPor: 'cliente', criadoEm: Date.now(),
        consentimento: { em: new Date().toISOString(), canal: 'agendamento-online', versao: VERSAO_LEGAL, texto: 'Aceito receber mensagens do salão no WhatsApp sobre este horário' },
      };
      const reservado = banco.gravarAgendamentoSeLivre(dono.id, ag, (atuais) => {
        const livres = horariosLivres({ data: String(data || ''), servico: String(servico || ''), regras, agendamentos: atuais, hoje: hojeNoSalao(), agora: agoraNoSalao() });
        return livres.includes(hora);
      });
      if (!reservado) throw new ErroHttp(409, 'Esse horário acabou de ser ocupado. Escolha outro.');
      return json(res, 201, { ok: true });
    }

    // Link do horário: a própria cliente confirma, cancela ou remarca (o token do horário é o segredo, como no cartão).
    if ((m = /^(GET|POST) \/api\/publico\/horario\/([^/]+)(?:\/(horarios|confirmar|cancelar|remarcar))?$/.exec(rota))) {
      limitar(`horario:${ip}`, 60, 3600_000);
      if (!TOKEN_OK.test(m[2])) throw new ErroHttp(404, 'Horário não encontrado');
      const achado = banco.registroPorToken('agendamentos', m[2]);
      if (!achado) throw new ErroHttp(404, 'Horário não encontrado');
      expirarPedidos(achado.usuarioId);
      const dono = banco.usuarioPorId(achado.usuarioId);
      const regras = regrasDe(dono.id);
      const ag = banco.registroPorToken('agendamentos', m[2])?.dados || achado.dados;
      const acoes = acoesDoHorario(ag, regras, hojeNoSalao(), agoraNoSalao());
      if (m[1] === 'GET' && !m[3]) {
        return json(res, 200, { salao: regras.salao, whatsapp: regras.whatsapp || '', endereco: regras.endereco || '', servico: ag.servico, data: ag.data, hora: ag.hora, duracao: ag.duracao || 60,
          status: ag.status, valor: ag.valor || 0, sinal: ag.sinal || 0, sinalRecebidoEm: ag.sinalRecebidoEm || null,
          pix: ag.sinal > 0 && !ag.sinalRecebidoEm && ['Solicitado', 'Agendado'].includes(ag.status) && pixConfigurado(regras) ? { chave: regras.online.pix.chave, nome: regras.online.pix.nome || regras.salao, cidade: regras.online.pix.cidade || '' } : null,
          expiraEm: ag.status === 'Solicitado' && ag.sinal > 0 && !ag.sinalRecebidoEm && opcoesOnline(regras).prazoSinalH > 0 && ag.criadoEm ? ag.criadoEm + opcoesOnline(regras).prazoSinalH * 3600_000 : null, politica: opcoesOnline(regras).politica || '', acoes, slug: dono.slug });
      }
      if (m[1] === 'GET' && m[3] === 'horarios') {
        if (!acoes.remarcar) throw new ErroHttp(409, 'Este horário não pode ser remarcado pelo link');
        const outros = banco.lista(dono.id, 'agendamentos').filter((a) => a.id !== ag.id);
        return json(res, 200, { horarios: horariosLivres({ data: url.searchParams.get('data') || '', servico: ag.servico, regras, agendamentos: outros, hoje: hojeNoSalao(), agora: agoraNoSalao() }) });
      }
      if (m[1] !== 'POST' || !m[3] || m[3] === 'horarios') throw new ErroHttp(405, 'Método não permitido');
      limitar(`horario-acao:${achado.usuarioId}`, 200, 24 * 3600_000);
      const agora = Date.now();
      if (m[3] === 'confirmar') {
        if (!acoes.confirmar) throw new ErroHttp(409, 'Este horário não precisa de confirmação');
        ag.status = 'Confirmado'; ag.confirmadoPor = 'cliente'; ag.confirmadoEm = agora;
      } else if (m[3] === 'cancelar') {
        if (!acoes.cancelar) throw new ErroHttp(409, acoes.foraDoPrazo ? `Faltam menos de ${acoes.prazoH} horas. Fale com o salão para cancelar.` : 'Este horário não pode mais ser cancelado');
        ag.status = 'Cancelado'; ag.canceladoPor = 'cliente'; ag.canceladoEm = agora;
      } else {
        if (!acoes.remarcar) throw new ErroHttp(409, acoes.foraDoPrazo ? `Faltam menos de ${acoes.prazoH} horas. Fale com o salão para remarcar.` : 'Este horário não pode ser remarcado pelo link');
        const { data, hora } = await corpoJson(req, 1_000);
        ag.remarcadoDe = { data: ag.data, hora: ag.hora }; ag.remarcadoPor = 'cliente'; ag.remarcadoEm = agora;
        ag.data = data; ag.hora = hora;
        if (ag.status === 'Confirmado') ag.status = 'Agendado';
        delete ag.confirmacaoPedidaEm; delete ag.lembreteEm;
        const reservado = banco.gravarAgendamentoSeLivre(dono.id, ag, (atuais) => {
          const outros = atuais.filter((a) => a.id !== ag.id);
          const livres = horariosLivres({ data: String(data || ''), servico: ag.servico, regras, agendamentos: outros, hoje: hojeNoSalao(), agora: agoraNoSalao() });
          return livres.includes(hora);
        });
        if (!reservado) throw new ErroHttp(409, 'Esse horário acabou de ser ocupado. Escolha outro.');
      }
      if (m[3] !== 'remarcar') banco.gravarDoServidor(dono.id, 'agendamentos', ag.id, ag);
      banco.auditar(dono.id, `cliente_${m[3]}_horario`, ipMascarado(ip));
      return json(res, 200, { ok: true, status: ag.status, data: ag.data, hora: ag.hora });
    }

    // Direitos da titular (LGPD art. 18), direto do cartão dela: parar mensagens, baixar os dados, pedir exclusão/correção.
    if ((m = /^POST \/api\/publico\/(parar|pedido)\/([^/]+)$/.exec(rota))) {
      limitar(`titular:${ip}`, 20, 3600_000);
      if (!TOKEN_OK.test(m[2])) throw new ErroHttp(404, 'Cartão não encontrado');
      const achado = banco.registroPorToken('clientes', m[2]);
      if (!achado) throw new ErroHttp(404, 'Cartão não encontrado');
      const corpo = await corpoJson(req, 2_000);
      const c = achado.dados;
      if (m[1] === 'parar') {
        const voltar = corpo.voltar === true;
        c.consentimento = voltar
          ? { em: new Date().toISOString(), canal: 'cartao-da-cliente' }
          : { ...(c.consentimento || {}), revogadoEm: new Date().toISOString() };
        banco.gravarDoServidor(achado.usuarioId, 'clientes', c.id, c, { titular: true });
        banco.auditar(achado.usuarioId, voltar ? 'titular_voltou_a_receber' : 'titular_parou_mensagens', ipMascarado(ip));
        return json(res, 200, { ok: true, mensagensAtivas: voltar });
      }
      const tipo = ['acesso', 'correcao', 'exclusao', 'outro'].includes(corpo.tipo) ? corpo.tipo : null;
      if (!tipo) throw new ErroHttp(400, 'Escolha o tipo do pedido');
      const pedidos = Array.isArray(c.pedidos) ? c.pedidos : [];
      if (pedidos.filter((p) => !p.atendidoEm).length >= 5) throw new ErroHttp(429, 'Você já tem pedidos em aberto. O salão vai responder.');
      c.pedidos = [...pedidos, { id: tokenSeguro(6), tipo, em: new Date().toISOString(), msg: String(corpo.msg || '').slice(0, 300), atendidoEm: null }];
      banco.gravarDoServidor(achado.usuarioId, 'clientes', c.id, c, { titular: true });
      banco.auditar(achado.usuarioId, `titular_pediu_${tipo}`, ipMascarado(ip));
      return json(res, 201, { ok: true });
    }

    if ((m = /^GET \/api\/publico\/meus-dados\/([^/]+)$/.exec(rota))) {
      limitar(`titular:${ip}`, 20, 3600_000);
      if (!TOKEN_OK.test(m[1])) throw new ErroHttp(404, 'Cartão não encontrado');
      const achado = banco.registroPorToken('clientes', m[1]);
      if (!achado) throw new ErroHttp(404, 'Cartão não encontrado');
      const c = achado.dados;
      const dono = banco.usuarioPorId(achado.usuarioId);
      const atend = banco.lista(achado.usuarioId, 'atendimentos').filter((a) => a.clienteId === c.id).map((a) => ({ data: a.data, servico: a.servico, valor: a.valor, pagamento: a.pagamento, premio: !!a.premio }));
      const ags = banco.lista(achado.usuarioId, 'agendamentos').filter((a) => a.clienteId === c.id).map((a) => ({ data: a.data, hora: a.hora, servico: a.servico, status: a.status }));
      const vendas = banco.lista(achado.usuarioId, 'vendas').filter((v) => v.clienteId === c.id).map((v) => ({ data: v.data, produto: v.nome, quantidade: v.qtd, valor: v.valor, pagamento: v.pagamento }));
      const fotos = banco.lista(achado.usuarioId, 'fotos').filter((f) => f.clienteId === c.id).map((f) => ({ data: f.data, legenda: f.legenda || '', imagem: f.img || null }));
      const { id, token, ref, indicadaPor, ...resto } = c;
      return json(res, 200, { gerado_em: new Date().toISOString(), responsavel: dono.salao, compras_de_produtos: vendas, cadastro: { nome: resto.nome, telefone: resto.telefone, aniversario: resto.aniversario || null, lista_de_espera: resto.espera || null, pacotes: resto.pacotes || [], origem: resto.origem, cadastro: resto.cadastro, consentimento: resto.consentimento || null, observacoes: resto.obs || '', preferencias: resto.pref || null, cuidados_de_saude: resto.cuidados || '', fotos_guardadas: fotos }, atendimentos: atend, agendamentos: ags });
    }

    if ((m = /^POST \/api\/publico\/entrar\/([^/]+)$/.exec(rota))) {
      limitar(`entrar:${ip}`, 8, 3600_000);
      const dono = banco.usuarioPorSlug(m[1]);
      if (!dono) throw new ErroHttp(404, 'Salão não encontrado');
      limitar(`entrar-salao:${dono.id}`, 200, 24 * 3600_000);
      const { nome, telefone, consentimento, ref } = await corpoJson(req, 5_000);
      const n = String(nome || '').trim().replace(/\s+/g, ' ');
      if (n.length < 2 || n.length > 80) throw new ErroHttp(400, 'Informe seu nome');
      const tel = telefoneWhatsApp(telefone);
      if (!tel) throw new ErroHttp(400, 'Informe um WhatsApp válido com DDD');
      if (consentimento !== true) throw new ErroHttp(400, 'É preciso aceitar receber mensagens para criar o cartão');
      const clientes = banco.lista(dono.id, 'clientes');
      if (clientes.some((c) => telefoneWhatsApp(c.telefone) === tel)) return json(res, 200, { jaTem: true });
      const indicadora = typeof ref === 'string' && ref ? clientes.find((c) => c.ref === ref) : null;
      const cliente = {
        id: novoId(), nome: n, telefone: `+${tel}`, origem: indicadora ? 'Indicação' : 'QR do salão', cadastro: hojeNoSalao(),
        token: tokenSeguro(16), ref: tokenSeguro(6), obs: '', criadoPor: 'cliente',
        consentimento: { em: new Date().toISOString(), canal: 'qr-salao', versao: VERSAO_LEGAL, texto: 'Aceito receber mensagens do salão no WhatsApp sobre meu cartão e meus horários' }, ...(indicadora ? { indicadaPor: indicadora.id } : {}),
      };
      banco.gravarDoServidor(dono.id, 'clientes', cliente.id, cliente);
      return json(res, 201, { token: cliente.token });
    }

    return false;
  };
}
