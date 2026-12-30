import { h, formulario, aviso, icone, janela } from '../ui.js';
import * as db from '../servicos/persistencia.js';
import * as sync from '../servicos/sincronizacao.js';
import { st, app, hoje, stats, credito, clientePorId, porNome, statusGift, ehDona } from '../estado.js';
import { SERVICOS, PAGAMENTOS, fmtData, fmtBRL, parseValor, novoId, lerCodigoQR, consumoDoServico, NOTAS, aceitaMensagens, linkWhatsApp, mensagemGoogle, mensagemObrigada, moduloAtivo, pacotesAtivos, valorPorSessao, pacoteRestante, servicosDoSalao, precoPadraoServico, tokenSeguro, resumoRecibo, escolherPacoteElegivel } from '../domain.js';
import { sugerirRetorno } from './agenda.js';
import { pacoteDentroValidade, saldoPacote, idEstorno } from '../domain.js';
import { resumoPreferencias } from './ficha.js';

/** Recibo pronto para o WhatsApp, só para quem autorizou mensagens. */
function botaoRecibo(a) {
  const c = st.clientes.find((x) => x.id === a.clienteId);
  if (!c || !aceitaMensagens(c)) return null;
  const itens = a.itens?.length ? a.itens : [{ servico: a.servico, valor: a.valor }];
  const r = resumoRecibo(a);
  const texto = [`*Recibo · ${st.regras.salao}*`, `${c.nome.split(' ')[0]}, obrigada pela visita!`, `Data: ${fmtData(a.data)}`, '',
    ...itens.map((i) => `• ${i.servico}: ${fmtBRL(i.valor || 0)}`),
    ...(a.creditoUsado ? [`Crédito usado: -${fmtBRL(a.creditoUsado)}`] : []),
    ...(r.gift ? [`Gift card: -${fmtBRL(r.gift)}`] : []),
    ...(r.sinal ? [`Sinal já pago: -${fmtBRL(r.sinal)}`] : []),
    `*${r.fiado ? 'Em aberto' : 'Total'}: ${fmtBRL(r.total)}* (${r.pagamento})`].join('\n');
  const semLink = linkWhatsApp(c.telefone, texto);
  if (!semLink) return null;
  const botao = h('a', { class: 'botao sec', id: 'btn-recibo', href: semLink, target: '_blank', rel: 'noopener' }, icone('chat', 18), 'Enviar recibo');
  // O link da página só entra na mensagem depois que o servidor recebeu o atendimento; sem internet vai só o texto.
  (async () => {
    const token = a.token || tokenSeguro(16);
    if (!a.token) { a.token = token; await db.salvar('atendimentos', a); }
    await sync.sincronizar();
    if ((await db.pendentes()).some((m) => m.tipo === 'atendimentos' && m.id === a.id)) return;
    botao.href = linkWhatsApp(c.telefone, `${texto}\n\nSeu recibo: ${location.origin}/r/${token}`);
    botao.dataset.link = '1';
  })().catch(() => {});
  return botao;
}

export function abrirEdicaoAtendimento(a) {
  const temRecebimentos = st.recebimentos.some((r) => r.atendimentoId === a.id || (a.agendamentoId && r.agendamentoId === a.agendamentoId));
  const temConsumoPacote = st.consumosPacote.some((r) => r.atendimentoId === a.id);
  const temAgendamentoVinculado = !!a.agendamentoId || st.agendamentos.some((ag) => ag.atendimentoId === a.id);
  const temVinculos = temRecebimentos || temConsumoPacote || temAgendamentoVinculado;
  formulario({
    titulo: 'Atendimento',
    campos: [
      ...(!temVinculos ? [{ nome: 'data', rotulo: 'Data', tipo: 'data', valor: a.data, obrigatorio: true }] : []),
      ...(a.itens?.length > 1 || temVinculos ? [] : [
        { nome: 'servico', rotulo: 'Serviço', tipo: 'select', opcoes: servicosDoSalao(st.regras, a.servico), valor: a.servico },
        { nome: 'valor', rotulo: 'Valor do serviço (R$)', tipo: 'valor', valor: String(a.valor).replace('.', ',') },
      ]),
      ...(!temVinculos ? [{ nome: 'pagamento', rotulo: 'Pagamento', tipo: 'select', opcoes: a.pacoteId ? PAGAMENTOS : PAGAMENTOS.filter((x) => x !== 'Pacote'), valor: a.pagamento }] : []),
      { nome: 'nota', rotulo: 'Nota da cliente (1 a 5)', tipo: 'select', opcoes: NOTAS.map(([valor, rotulo]) => ({ valor, rotulo })), valor: String(a.nota || '') },
      { nome: 'comentario', rotulo: 'O que ela disse (opcional)', tipo: 'area', valor: a.comentario || '' },
    ],
    rodape: h('div', { class: 'coluna' }, temVinculos ? h('p', { class: 'muted pequeno' }, 'Data, serviço, valor e forma de pagamento estão protegidos porque este atendimento possui recebimento, consumo de pacote ou vínculo com a agenda. Qualquer correção precisa preservar o histórico financeiro e do serviço.') : null, (a.creditoUsado || a.giftValor) ? h('p', { class: 'muted pequeno' }, `Neste atendimento: ${a.creditoUsado ? `crédito de ${fmtBRL(a.creditoUsado)}` : ''}${a.creditoUsado && a.giftValor ? ' e ' : ''}${a.giftValor ? `gift card de ${fmtBRL(a.giftValor)}` : ''}. Para mudar isso, exclua e registre de novo.`) : null, botaoRecibo(a)),
    aoSalvar: async (v) => {
      const multi = a.itens?.length > 1;
      const valor = multi || temVinculos ? a.valor : parseValor(v.valor);
      if (Number.isNaN(valor)) throw new Error('Valor inválido');
      if (valor < (a.creditoUsado || 0) + (a.giftValor || 0)) throw new Error('O valor não pode ser menor que o crédito e o gift card usados.');
      const { nota, comentario, ...resto } = v;
      const novo = { ...a, ...resto, valor };
      if (nota) novo.nota = Number(nota); else delete novo.nota;
      if (comentario.trim()) novo.comentario = comentario.trim().slice(0, 500); else delete novo.comentario;
      if (!multi && !temVinculos && v.servico !== a.servico) {
        const c = consumoDoServico(st.regras, v.servico);
        if (c.length) novo.consumo = c; else delete novo.consumo;
      }
      if (!multi && !temVinculos) delete novo.itens;
      await db.salvar('atendimentos', novo);
      app.render();
      // nota 4 ou 5 recém-registrada: oferece pedir a avaliação pública no Google
      const cli = clientePorId(a.clienteId);
      const linkG = nota && Number(nota) >= 4 && Number(nota) !== a.nota && st.regras.linkGoogle && cli && aceitaMensagens(cli) ? linkWhatsApp(cli.telefone, mensagemGoogle(cli, st.regras)) : null;
      const linkObrig = !linkG && nota && Number(nota) >= 4 && Number(nota) !== a.nota && cli && aceitaMensagens(cli) ? linkWhatsApp(cli.telefone, mensagemObrigada(cli, st.regras)) : null;
      if (linkG || linkObrig) {
        let d2;
        d2 = janela('Nota ' + nota + '! 🎉', h('div', { class: 'coluna', id: 'oferta-google' }, h('p', {}, linkG ? `${cli.nome.split(' ')[0]} gostou. Que tal pedir uma avaliação no Google?` : `${cli.nome.split(' ')[0]} gostou. Que tal agradecer?`),
          h('a', { class: 'botao', id: 'btn-google', href: linkG || linkObrig, target: '_blank', rel: 'noopener', onclick: () => d2.close() }, icone('chat', 18), linkG ? 'Pedir pelo WhatsApp' : 'Agradecer pelo WhatsApp'),
          h('button', { class: 'sec', onclick: () => d2.close() }, 'Agora não')));
      }
    },
    aoExcluir: ehDona() && !temVinculos ? async () => {
      const dono = clientePorId(a.clienteId);
      const consumo = st.consumosPacote.find((x) => x.atendimentoId === a.id);
      const itens = [{ loja: 'atendimentos', obj: { ...a, apagado: true } }];
      if (consumo) {
        if (!st.estornosPacote.some((x) => x.consumoId === consumo.id)) {
          itens.unshift({ loja: 'estornosPacote', obj: {
            id: idEstorno(), clienteId: consumo.clienteId || a.clienteId, pacoteId: consumo.pacoteId,
            consumoId: consumo.id, motivo: 'Atendimento desfeito pela dona', registradoEm: new Date().toISOString(),
          } });
        }
      } else if (a.pacoteId && dono?.pacotes?.some((p) => p.id === a.pacoteId)) {
        itens.push({ loja: 'clientes', obj: { ...dono, pacotes: dono.pacotes.map((p) => (p.id === a.pacoteId ? { ...p, usadas: Math.max(0, (p.usadas || 0) - 1) } : p)) } });
      } else if (a.pacoteId) {
        aviso('Não foi possível desfazer: o consumo original do pacote não foi encontrado.');
        return;
      }
      await db.salvarLote(itens);
      app.render();
    } : null,
  });
}

async function lerQR(seletor) {
  if (!('BarcodeDetector' in window) || !navigator.mediaDevices?.getUserMedia) {
    aviso('Este aparelho não lê QR pela câmera. Escolha a cliente na lista.');
    return;
  }
  let fluxo;
  try { fluxo = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' } }); } catch { aviso('Sem permissão para usar a câmera.'); return; }
  const video = h('video', { playsinline: true, autoplay: true });
  video.muted = true;
  video.srcObject = fluxo;
  const dlg = h('dialog', {}, h('h2', {}, 'Aponte para o QR da cliente'), video, h('div', { class: 'acoes' }, h('button', { class: 'sec', onclick: () => dlg.close() }, 'Fechar')));
  let ativo = true;
  dlg.addEventListener('close', () => { ativo = false; fluxo.getTracks().forEach((t) => t.stop()); dlg.remove(); });
  document.body.append(dlg);
  dlg.showModal();
  await video.play().catch(() => {});
  const detector = new BarcodeDetector({ formats: ['qr_code'] });
  const ciclo = async () => {
    if (!ativo) return;
    try {
      const r = await detector.detect(video);
      const id = r.length ? lerCodigoQR(r[0].rawValue) : null;
      if (id && st.clientes.some((c) => c.id === id)) {
        seletor.value = id;
        seletor.dispatchEvent(new Event('change'));
        dlg.close();
        aviso('Cliente encontrada');
        return;
      }
    } catch { /* tenta de novo */ }
    setTimeout(ciclo, 300);
  };
  ciclo();
}

export function vAtender(abrirCliente = () => {}) {
  const pre = app.preencher || {};
  app.preencher = null;
  if (!st.clientes.length) {
    return h('div', { class: 'vazio' }, h('p', {}, 'Cadastre uma cliente para registrar atendimentos.'), h('button', { onclick: () => abrirCliente() }, 'Cadastrar cliente'));
  }
  const selCliente = h('select', { id: 'cli' }, [h('option', { value: '' }, 'Escolha a cliente'), ...st.clientes.slice().sort(porNome).map((c) => h('option', { value: c.id }, c.nome))]);
  selCliente.value = clientePorId(pre.clienteId) ? pre.clienteId : '';
  const selServico = h('select', {}, servicosDoSalao(st.regras).map((x) => h('option', { value: x }, x)));
  if (servicosDoSalao(st.regras).includes(pre.servico)) selServico.value = pre.servico;
  const selPag = h('select', { id: 'pag' }, PAGAMENTOS.filter((x) => x !== 'Pacote' || moduloAtivo(st.regras, 'pacotes')).map((x) => h('option', { value: x }, x)));
  const valor = h('input', { type: 'text', inputmode: 'decimal', placeholder: '0,00', autocomplete: 'off', id: 'valor-atendimento', value: pre.valor ? String(pre.valor).replace('.', ',') : '' });
  const data = h('input', { type: 'date', value: pre.data || hoje() });
  const premio = h('input', { type: 'checkbox' });
  const usarCredito = h('input', { type: 'checkbox' });
  const selGift = h('select', { id: 'gift' });
  const erro = h('p', { class: 'pequeno neg', role: 'alert' });
  const dica = h('p', { class: 'pequeno muted' });
  let valorAuto = !pre.valor;
  const preencherPreco = () => { if (!valorAuto) return; const pr = precoPadraoServico(st.regras, selServico.value); valor.value = pr > 0 ? String(pr).replace('.', ',') : ''; valor.dispatchEvent(new Event('input')); };
  valor.addEventListener('input', (e) => { if (e.isTrusted) valorAuto = false; });
  selServico.addEventListener('change', preencherPreco);
  queueMicrotask(preencherPreco);
  const blocoCredito = h('label', { class: 'check', hidden: true }, usarCredito, h('span', {}));
  const blocoGift = h('label', { hidden: true }, 'Qual gift card?', selGift);
  const selResto = h('select', { id: 'pag-restante' }, h('option', { value: '' }, 'Escolha'), ...['PIX', 'Dinheiro', 'Débito', 'Crédito', 'Fiado'].map((x) => h('option', { value: x }, x)));
  const blocoResto = h('label', { hidden: true, id: 'bloco-restante' }, 'O gift card não cobre tudo. Como a cliente pagou o restante?', selResto);
  const selPacote = h('select', {});
  const blocoPacote = h('label', { hidden: true }, 'Qual pacote?', selPacote);
  const resumo = h('div', { class: 'conta-final' });
  // comanda: serviços extras da mesma visita
  const extras = [];
  const listaExtras = h('div', { class: 'coluna', id: 'extras' });
  const extrasValor = () => extras.reduce((t, x) => t + (Number.isNaN(parseValor(x.val.value)) ? 0 : parseValor(x.val.value)), 0);
  const addExtra = () => {
    const x = { sel: h('select', { 'aria-label': 'Outro serviço' }, servicosDoSalao(st.regras).map((n) => h('option', { value: n }, n))), val: h('input', { type: 'text', inputmode: 'decimal', placeholder: 'Valor (R$)', autocomplete: 'off', 'aria-label': 'Valor do outro serviço' }) };
    x.linha = h('div', { class: 'duas extra-linha' }, x.sel, x.val, h('button', { type: 'button', class: 'sec pequeno', 'aria-label': 'Remover serviço', onclick: () => { extras.splice(extras.indexOf(x), 1); x.linha.remove(); calc(); } }, icone('fechar', 16)));
    x.val.addEventListener('input', () => calc());
    extras.push(x); listaExtras.append(x.linha);
  };
  const botaoExtra = h('button', { type: 'button', class: 'sec pequeno', id: 'btn-extra', onclick: () => { addExtra(); calc(); } }, icone('mais_', 16), 'Outro serviço nesta visita');

  const calc = () => {
    const c = clientePorId(selCliente.value);
    let v = Number.isNaN(parseValor(valor.value)) ? 0 : parseValor(valor.value);
    const s = c && stats(c);
    const cr = c ? credito(c).saldo : 0;
    dica.textContent = !c ? '' : `${s.premioLiberado ? `${c.nome} tem prêmio liberado: ${st.regras.premio}.` : `${c.nome}: ${s.carimbosNoCartao}/${st.regras.visitasPremio} carimbos.`}${resumoPreferencias(c) ? ` Gosta de: ${resumoPreferencias(c)}.` : ''}${c.cuidados ? ` Atenção: ${c.cuidados}.` : ''}`;
    premio.disabled = !c || !s.premioLiberado;
    if (premio.disabled) premio.checked = false;
    blocoCredito.hidden = !(cr > 0);
    blocoCredito.querySelector('span').textContent = `Usar crédito da cliente (${fmtBRL(cr)} disponível)`;
    if (cr <= 0) usarCredito.checked = false;
    const usaGift = selPag.value === 'Gift card';
    blocoGift.hidden = !usaGift;
    if (usaGift) {
      const disponiveis = st.presentes.map((g) => ({ g, s: statusGift(g) })).filter((x) => x.s.utilizavel);
      const atual = selGift.value;
      selGift.replaceChildren(h('option', { value: '' }, disponiveis.length ? 'Escolha' : 'Nenhum gift card com saldo'), ...disponiveis.map(({ g, s: sg }) => h('option', { value: g.id }, `${g.codigo} · ${g.para || 'sem nome'} · saldo ${fmtBRL(sg.saldo)}`)));
      selGift.value = atual;
    }
    const usaPacote = selPag.value === 'Pacote';
    blocoPacote.hidden = !usaPacote;
    let pk = null;
    if (usaPacote) {
      const contratosCliente = st.contratosPacote.filter((p) => p.clienteId === c.id);
      const idsMigrados = new Set(contratosCliente.map((p) => p.migradoDe).filter(Boolean));
      const contratos = contratosCliente.filter((p) => p.estadoVencimento !== 'encerrado_com_perda' && saldoPacote(p, st.consumosPacote, st.estornosPacote) > 0 && pacoteDentroValidade(p, hoje()));
      const atuais = pacotesAtivos(c, hoje()).filter((p) => !idsMigrados.has(p.id));
      const sel = selPacote.value;
      const opcoes = [
        ...atuais.map((p) => ({ id: p.id, nome: p.nome, restante: pacoteRestante(p), legado: true, pacote: p })),
        ...contratos.map((p) => ({ id: p.id, nome: p.nome, restante: saldoPacote(p, st.consumosPacote, st.estornosPacote), legado: false, pacote: p })),
      ];
      selPacote.replaceChildren(h('option', { value: '' }, opcoes.length ? 'Escolha' : 'Esta cliente não tem pacote ativo'), ...opcoes.map((p) => h('option', { value: p.id }, `${p.nome} · restam ${p.restante}`)));
      selPacote.value = opcoes.some((p) => p.id === sel) ? sel : (opcoes.length === 1 ? opcoes[0].id : '');
      pk = opcoes.find((p) => p.id === selPacote.value) || null;
      if (pk) { const preco = pk.legado ? valorPorSessao(pk.pacote) : pk.pacote.preco / pk.pacote.total; valor.value = String(preco).replace('.', ','); v = preco; }
    }
    if (usaPacote) usarCredito.checked = false;
    blocoCredito.hidden = blocoCredito.hidden || usaPacote;
    const comComanda = !usaPacote && !premio.checked;
    botaoExtra.hidden = !comComanda; listaExtras.hidden = !comComanda;
    if (comComanda) v += extrasValor();
    const base = premio.checked ? 0 : v;
    const credUsado = usarCredito.checked ? Math.min(cr, base) : 0;
    const g = usaGift ? st.presentes.find((x) => x.id === selGift.value) : null;
    const giftUsado = g ? Math.min(statusGift(g).saldo, base - credUsado) : 0;
    const cobrar = Math.max(0, base - credUsado - giftUsado);
    blocoResto.hidden = !(usaGift && g && cobrar > 0);
    if (blocoResto.hidden) selResto.value = '';
    resumo.replaceChildren(...[
      h('div', { class: 'linha' }, h('span', {}, comComanda && extras.length ? `Serviços (${extras.length + 1})` : 'Serviço'), h('strong', {}, fmtBRL(base))),
      credUsado > 0 && h('div', { class: 'linha' }, h('span', {}, 'Crédito da cliente'), h('strong', {}, `− ${fmtBRL(credUsado)}`)),
      giftUsado > 0 && h('div', { class: 'linha' }, h('span', {}, 'Gift card'), h('strong', {}, `− ${fmtBRL(giftUsado)}`)),
      h('div', { class: 'linha total' }, h('span', {}, 'Cobrar agora'), h('strong', {}, fmtBRL(cobrar)))].filter(Boolean));
    return { c, v: base, credUsado, g, giftUsado, pk };
  };
  [selCliente, selPag, selGift, selPacote, selResto].forEach((e) => e.addEventListener('change', calc));
  [valor].forEach((e) => e.addEventListener('input', calc));
  [premio, usarCredito].forEach((e) => e.addEventListener('change', calc));
  selPag.addEventListener('change', calc);

  const profs = moduloAtivo(st.regras, 'profissionais') ? st.regras.profissionais || [] : [];
  const selProf = h('select', {}, h('option', { value: '' }, 'Sem profissional definida'), profs.map((p) => h('option', { value: p.id, selected: p.id === pre.profissionalId }, p.nome)));
  const form = h('form', {
    class: 'campos',
    onsubmit: async (e) => {
      e.preventDefault();
      erro.textContent = '';
      const { c, v, credUsado, g, giftUsado, pk } = calc();
      if (!c) { erro.textContent = 'Escolha a cliente.'; return; }
      if (!premio.checked && selPag.value !== 'Pacote' && Number.isNaN(parseValor(valor.value))) { erro.textContent = 'Informe o valor, por exemplo 45,00.'; valor.focus(); return; }
      if (!data.value) { erro.textContent = 'Informe a data.'; return; }
      if (selPag.value === 'Pacote' && !pk) { erro.textContent = 'Escolha o pacote usado.'; return; }
      if (selPag.value === 'Gift card' && !g) { erro.textContent = 'Escolha o gift card usado.'; return; }
      const usarComanda = extras.length > 0 && !premio.checked && selPag.value !== 'Pacote';
      if (usarComanda && extras.some((x) => Number.isNaN(parseValor(x.val.value)) || parseValor(x.val.value) < 0)) { erro.textContent = 'Informe o valor de cada serviço extra.'; return; }
      const principal = Math.max(0, v - (usarComanda ? extrasValor() : 0));
      const itens = usarComanda ? [{ servico: selServico.value, valor: principal, consumo: consumoDoServico(st.regras, selServico.value) }, ...extras.map((x) => ({ servico: x.sel.value, valor: parseValor(x.val.value), consumo: consumoDoServico(st.regras, x.sel.value) }))].map((i) => (i.consumo.length ? i : { servico: i.servico, valor: i.valor })) : null;
      const ag0 = st.agendamentos.find((x) => x.id === pre.agendamentoId);
      const sinalAbatido = ag0?.sinalRecebidoEm && ag0.sinal > 0 ? Math.min(ag0.sinal, Math.max(0, v - credUsado - giftUsado)) : 0;
      const resto = Math.max(0, v - credUsado - giftUsado - sinalAbatido);
      const restoComGift = selPag.value === 'Gift card' && resto > 0;
      if (restoComGift && !selResto.value) { erro.textContent = 'Escolha como a cliente pagou o restante.'; selResto.focus(); return; }
      const reg = {
        id: novoId(), clienteId: c.id, data: data.value, servico: itens ? itens.map((i) => i.servico).join(' + ') : selServico.value, valor: v,
        ...(itens ? { itens } : {}), pagamento: selPag.value,
        premio: premio.checked, criadoEm: Date.now(),
        ...(credUsado ? { creditoUsado: credUsado } : {}),
        ...(g && giftUsado ? { giftId: g.id, giftValor: giftUsado } : {}),
        ...(restoComGift ? { pagamentoRestante: selResto.value } : {}),
        ...(pk ? { pacoteId: pk.id } : {}),
        ...(pre.agendamentoId ? { agendamentoId: pre.agendamentoId } : {}),
        ...(sinalAbatido > 0 ? { sinalAbatido } : {}),
        ...(selProf.value ? { profissionalId: selProf.value } : {}),
        ...((itens ? itens.flatMap((i) => i.consumo || []) : consumoDoServico(st.regras, selServico.value)).length ? { consumo: itens ? itens.flatMap((i) => i.consumo || []) : consumoDoServico(st.regras, selServico.value) } : {}),
      };
      if (!pk) await db.salvar('atendimentos', reg);
      if (resto > 0 && selPag.value !== 'Fiado' && selPag.value !== 'Pacote') {
        const metodo = restoComGift ? selResto.value : selPag.value;
        if (['PIX', 'Dinheiro', 'Débito', 'Crédito'].includes(metodo)) {
          await db.salvar('recebimentos', {
            id: `rec-atendimento-${reg.id}-pagamento`,
            atendimentoId: reg.id,
            valor: resto,
            metodo,
            data: reg.data,
            recebidoEm: Date.now(),
            origem: 'atendimento',
          });
          st.recebimentos.push({
            id: `rec-atendimento-${reg.id}-pagamento`,
            atendimentoId: reg.id,
            valor: resto,
            metodo,
            data: reg.data,
            recebidoEm: Date.now(),
            origem: 'atendimento',
          });
        }
      }
      if (pk) {
        const consumoId = `consumo-${reg.id}`;
        const pacoteId = pk.legado ? `contrato-legado-${pk.pacote.id}` : pk.pacote.id;
        const consumo = { id: consumoId, clienteId: c.id, pacoteId, atendimentoId: reg.id, data: reg.data, tipo: 'conclusao', registradoEm: new Date().toISOString() };
        if (pk.legado) {
          const legado = pk.pacote;
          const clienteAtualizado = { ...c, pacotes: c.pacotes.map((p) => (p.id === legado.id ? { ...p, usadas: (p.usadas || 0) + 1 } : p)) };
          const contrato = {
            id: pacoteId, clienteId: c.id, nome: legado.nome,
            total: legado.total, usadasMigradas: Number(legado.usadas) || 0, preco: legado.preco || 0,
            contratadoEm: legado.comprado || data.value, validade: legado.validade,
            validadeEm: legado.validade, migradoDe: legado.id,
          };
          reg.pacoteId = pacoteId;
          await db.salvarLote([
            { loja: 'atendimentos', obj: reg },
            { loja: 'clientes', obj: clienteAtualizado },
            { loja: 'contratosPacote', obj: contrato },
            { loja: 'consumosPacote', obj: consumo },
          ]);
        } else {
          await db.salvarLote([
            { loja: 'atendimentos', obj: reg },
            { loja: 'consumosPacote', obj: consumo },
          ]);
        }
      }
      const ag = st.agendamentos.find((x) => x.id === pre.agendamentoId);
      if (ag) await db.salvar('agendamentos', { ...ag, status: 'Concluído', atendimentoId: reg.id });
      await new Promise((ok) => setTimeout(ok, 0));
      aviso(`${c.nome} atendida. Registrado!`);
      app.ir(ag ? '#/agenda' : '#/atender');
      const recibo = botaoRecibo(reg);
      app.render();
      if (!premio.checked) sugerirRetorno(c, { servico: reg.servico, valor: reg.valor || (ag?.valor ?? 0), data: reg.data, hora: ag?.hora || '' }, recibo);
    },
  },
  h('label', {}, 'Cliente', selCliente), dica,
  h('div', { class: 'acoes', style: 'margin:0' }, h('button', { type: 'button', class: 'sec pequeno', onclick: () => lerQR(selCliente) }, icone('qr', 16), 'Ler QR da cliente')),
  h('label', {}, 'Serviço', selServico),
  h('div', { class: 'duas' }, h('label', {}, 'Valor (R$)', valor), h('label', {}, 'Pagamento', selPag)),
  listaExtras, botaoExtra,
  blocoGift, blocoResto, blocoPacote, blocoCredito,
  h('label', {}, 'Data', data),
  profs.length > 0 && h('label', {}, 'Profissional', selProf),
  h('label', { class: 'check' }, premio, 'Resgate de prêmio (não conta carimbo)'),
  resumo, erro,
  h('button', { type: 'submit', class: 'grande' }, icone('ok', 18), 'Registrar atendimento'));
  calc();

  const recentes = st.atendimentos.slice().sort((a, b) => (a.data < b.data ? 1 : a.data > b.data ? -1 : (b.criadoEm || 0) - (a.criadoEm || 0))).slice(0, 8);
  return h('div', {}, pre.agendamentoId && h('p', { class: 'cartao destaque-suave' }, `Concluindo um horário da agenda. Confira o valor e registre.${(() => { const a0 = st.agendamentos.find((x) => x.id === pre.agendamentoId); return a0?.sinalRecebidoEm ? ` Sinal de ${fmtBRL(a0.sinal)} já recebido por Pix: cobre só o restante.` : ''; })()}`), form,
    h('h2', {}, 'Últimos atendimentos'),
    recentes.length ? h('ul', { class: 'lista' }, recentes.map((a) => h('li', {}, h('button', { class: 'item item-botao', onclick: () => abrirEdicaoAtendimento(a) },
      h('div', { class: 'cresce' }, h('strong', {}, clientePorId(a.clienteId)?.nome || 'Cliente removida'), h('span', { class: 'sub' }, `${a.servico} · ${fmtData(a.data)}`)),
      h('strong', {}, fmtBRL(a.valor)))))) : h('p', { class: 'muted' }, 'Nenhum atendimento registrado.'));
}
