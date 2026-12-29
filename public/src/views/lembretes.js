// Lembretes do dia: confirmar amanhã, lembrar quem vem hoje e chamar quem deve voltar. Um toque abre o WhatsApp com a mensagem pronta.
import { h, icone } from '../ui.js';
import * as db from '../servicos/persistencia.js';
import { st, hoje, clientePorId, pendentesRetorno, linkHorario } from '../estado.js';
import { agendaDoDia, aConfirmar, somarDias, aceitaMensagens, motivoSemMensagem, linkWhatsApp, mensagemConfirmacao, esperaCompativel, mensagemVaga, quando, mensagemLembrete, mensagemRetorno, telefoneWhatsApp, fmtData, aniversariantes, mensagemAniversario, fmtAniversario, mensagemAvaliacao, moduloAtivo } from '../domain.js';

function motivoSem(c) {
  if (!c) return 'Cliente removida';
  if (!aceitaMensagens(c)) return motivoSemMensagem(c);
  if (!telefoneWhatsApp(c.telefone)) return 'Sem WhatsApp cadastrado';
  return '';
}

/** Monta os três grupos com o link já pronto e se o aviso já foi enviado. */
export function lembretesDoDia() {
  const h0 = hoje(), amanha = somarDias(h0, 1);
  const agoraHM = () => new Date().toTimeString().slice(0, 5);
  const doAg = (lista, msg, campo) => lista.map((ag) => {
    const c = clientePorId(ag.clienteId);
    const sem = motivoSem(c);
    return { chave: `${campo}:${ag.id}`, titulo: `${ag.hora} · ${c?.nome || '—'}`, sub: ag.servico, link: sem ? null : linkWhatsApp(c.telefone, msg(ag, c)), sem, enviado: !!ag[campo], marcar: () => db.salvar('agendamentos', { ...ag, [campo]: Date.now() }), href: c ? `#/cliente/${c.id}` : null };
  });
  const ativos = (d) => agendaDoDia(st.agendamentos, d).filter((a) => ['Agendado', 'Confirmado'].includes(a.status));
  const retorno = (itens, premio) => itens.map(({ c, s }) => {
    const sem = motivoSem(c);
    return { chave: `ret:${c.id}`, titulo: c.nome, sub: premio ? `Cartão completo · ${st.regras.premio}` : `${s.dias} dias sem vir`, link: sem ? null : linkWhatsApp(c.telefone, mensagemRetorno(c, s, st.regras)), sem,
      enviado: !!(c.avisadaEm && c.avisadaEm >= somarDias(h0, -7)), marcar: () => db.salvar('clientes', { ...c, avisadaEm: h0 }), href: `#/cliente/${c.id}` };
  });
  const { premios, chamar } = pendentesRetorno();
  const ano = h0.slice(0, 4);
  // avaliação: atendimentos de hoje e dos 2 dias anteriores, de clientes identificadas, sem nota e sem pedido
  const aval = st.atendimentos.filter((a) => a.clienteId && !a.premio && !a.nota && a.data >= somarDias(h0, -2) && a.data <= h0)
    .sort((a, b) => b.data.localeCompare(a.data)).map((a) => {
      const c = clientePorId(a.clienteId);
      if (!c) return null;
      const sem = motivoSem(c);
      return { chave: `aval:${a.id}`, titulo: c.nome, sub: `${a.servico} · ${fmtData(a.data)}`, link: sem ? null : linkWhatsApp(c.telefone, mensagemAvaliacao(c, st.regras)), sem,
        enviado: !!a.avaliacaoPedidaEm, marcar: () => db.salvar('atendimentos', { ...a, avaliacaoPedidaEm: Date.now() }), href: `#/cliente/${c.id}` };
    }).filter(Boolean);
  const niver = aniversariantes(st.clientes, h0, 7).map(({ c, dias }) => {
    const sem = motivoSem(c);
    return { chave: `niver:${c.id}`, titulo: c.nome, sub: dias === 0 ? 'Faz aniversário hoje 🎉' : `Aniversário ${fmtAniversario(c.aniversario)} · em ${dias} ${dias === 1 ? 'dia' : 'dias'}`,
      link: sem ? null : linkWhatsApp(c.telefone, mensagemAniversario(c, st.regras)), sem, enviado: c.parabenizadaEm === ano, marcar: () => db.salvar('clientes', { ...c, parabenizadaEm: ano }), href: `#/cliente/${c.id}` };
  });
  const vagas = !moduloAtivo(st.regras, 'espera') ? [] : st.agendamentos
    .filter((a) => a.status === 'Cancelado' && a.canceladoPor === 'cliente' && a.canceladoEm > Date.now() - 3 * 864e5 && (a.data > h0 || (a.data === h0 && a.hora > agoraHM())))
    .flatMap((ag) => esperaCompativel(st.clientes, { hora: ag.hora, servico: ag.servico }).map(({ c }) => {
      const sem = motivoSem(c);
      return { chave: `vaga:${ag.id}:${c.id}`, titulo: c.nome, sub: `Vaga: ${quando(ag, h0)} · ${ag.servico}`, link: sem ? null : linkWhatsApp(c.telefone, mensagemVaga(c, st.regras, quando(ag, h0))), sem,
        enviado: (ag.vagaAvisos || []).includes(c.id), marcar: () => db.salvar('agendamentos', { ...ag, vagaAvisos: [...(ag.vagaAvisos || []), c.id] }), href: `#/cliente/${c.id}` };
    }));
  const mod = (m, g) => (moduloAtivo(st.regras, m) ? [g] : []);
  return [
    ...(vagas.length ? [{ id: 'vagas', titulo: 'Horários que vagaram', itens: vagas, vazio: '' }] : []),
    { id: 'amanha', titulo: `Confirmar amanhã (${fmtData(amanha)})`, itens: doAg(aConfirmar(st.agendamentos, amanha), (ag, c) => mensagemConfirmacao(ag, c, st.regras, h0, linkHorario(ag)), 'confirmacaoPedidaEm'), vazio: 'Nada a confirmar para amanhã.' },
    { id: 'hoje', titulo: 'Lembrar quem vem hoje', itens: doAg(ativos(h0), (ag, c) => mensagemLembrete(ag, c, st.regras, h0, linkHorario(ag)), 'lembreteEm'), vazio: 'Nenhum horário hoje.' },
    ...mod('aniversario', { id: 'aniversario', titulo: 'Aniversariantes da semana', itens: niver, vazio: 'Nenhum aniversário nos próximos 7 dias. Cadastre o dia/mês na ficha da cliente.' }),
    ...mod('avaliacao', { id: 'avaliacao', titulo: 'Pedir avaliação', itens: aval, vazio: 'Nenhum atendimento recente para avaliar. Quando a cliente responder, registre a nota editando o atendimento.' }),
    { id: 'retorno', titulo: 'Chamar para voltar', itens: [...retorno(premios, true), ...retorno(chamar, false)], vazio: 'Ninguém passou do prazo de retorno.' },
  ];
}

export function vLembretes() {
  const grupos = lembretesDoDia();
  const progresso = h('p', { class: 'muted', id: 'progresso-lembretes', role: 'status' }, '');
  const atualizar = () => {
    const f = document.querySelectorAll('.lembrete.enviado').length;
    const t = document.querySelectorAll('.lembrete[data-envia="1"]').length;
    progresso.textContent = t ? `${f} de ${t} avisos enviados` : 'Nada para enviar agora. Bom sinal!';
  };
  const linha = (i) => {
    const estado = h('span', { class: 'sub' }, i.sem || (i.enviado ? 'Enviado' : i.sub));
    const li = h('li', { class: `item lembrete ${i.enviado ? 'enviado' : ''}`, 'data-envia': i.link ? '1' : '0' },
      h('div', { class: 'cresce' }, i.href ? h('a', { href: i.href }, h('strong', {}, i.titulo)) : h('strong', {}, i.titulo), estado, i.enviado && !i.sem && h('span', { class: 'sub' }, i.sub)),
      i.link && h('a', { class: `botao pequeno ${i.enviado ? 'sec' : ''}`, href: i.link, target: '_blank', rel: 'noopener',
        onclick: () => { i.marcar(); li.classList.add('enviado'); estado.textContent = 'Enviado'; atualizar(); } }, icone('chat', 16), i.enviado ? 'Enviar de novo' : 'Enviar'));
    return li;
  };
  const el = h('div', { class: 'coluna' },
    h('p', { class: 'muted' }, 'Toque em Enviar: o WhatsApp abre com a mensagem pronta e a cliente fica marcada como avisada. Quem pediu para não receber mensagens não aparece com botão.'),
    progresso,
    grupos.map((g) => h('section', { class: 'cartao coluna', id: `lembretes-${g.id}` },
      h('h2', {}, `${g.titulo}${g.itens.length ? ` (${g.itens.length})` : ''}`),
      g.itens.length ? h('ul', { class: 'lista' }, g.itens.map(linha)) : h('p', { class: 'muted' }, g.vazio))));
  queueMicrotask(atualizar);
  return el;
}
