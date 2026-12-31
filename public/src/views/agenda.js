import { h, formulario, janela, icone, aviso, avisoDesfazer } from '../ui.js';
import * as db from '../servicos/persistencia.js';
import { st, app, hoje, clientePorId, porNome, ehDona, linkHorario } from '../estado.js';
import { resumoPreferencias } from './ficha.js';
import { abrirEspera, avisarVaga, sairDaEspera } from './espera.js';
import {
  SERVICOS, agendaDoDia, conflito, minutos, horaDe, somarDias, diaSemana, fmtBRL, parseValor, novoId, linkWhatsApp,
  mensagemConfirmacao, mensagemCancelamento, mensagemProximo, quando, fmtData, proximoAgendamento, inicioSemana, resumoAgenda, aConfirmar, aceitaMensagens, telefoneWhatsApp, tokenSeguro,
  bloqueiosDoDia, choqueBloqueio, calendarioMes, feriadosNacionais, moduloAtivo, servicosDoSalao, antecedenciaCancelamento } from '../domain.js';
import { dadosDaRecusa } from '../domain/agenda.js';
import { pacoteDentroValidade, saldoPacote } from '../domain.js';

let diaSel = null;
const visiveis = () => (profSel ? st.agendamentos.filter((a) => a.profissionalId === profSel) : st.agendamentos);
let modo = 'dia'; // 'dia' | 'semana' | 'equipe' | 'mes'
let profSel = ''; // filtro por profissional ('' = todas)
let deslocamento = 0; // dias a partir de hoje no início da faixa

const profissionais = () => (moduloAtivo(st.regras, 'profissionais') ? st.regras.profissionais || [] : []);
const nomeProf = (id) => profissionais().find((p) => p.id === id)?.nome || '';
const DURACOES = [30, 45, 60, 90, 120, 150, 180].map((m) => ({ valor: String(m), rotulo: m >= 60 ? `${Math.floor(m / 60)}h${m % 60 ? ` ${m % 60}min` : ''}` : `${m} min` }));
const classeStatus = { Solicitado: 'apagar', Agendado: 'apagar', Confirmado: 'pago', 'Concluído': 'ativa', Faltou: 'sumida', Cancelado: '' };

export function abrirAgendamento({ clienteId = '', data = null, ag = null, servico = '', valor = 0, hora = '' } = {}) {
  if (!st.clientes.length) { alert('Cadastre uma cliente antes de agendar.'); return; }
  const edicao = !!ag;
  formulario({
    titulo: edicao ? 'Editar horário' : 'Novo horário',
    campos: [
      { nome: 'clienteId', rotulo: 'Cliente', tipo: 'select', opcoes: [{ valor: '', rotulo: 'Escolha a cliente' }, ...st.clientes.slice().sort(porNome).map((c) => ({ valor: c.id, rotulo: c.nome }))], valor: ag?.clienteId || clienteId, obrigatorio: true },
      { nome: 'data', rotulo: 'Dia', tipo: 'data', valor: ag?.data || data || diaSel || hoje(), obrigatorio: true },
      { nome: 'hora', rotulo: 'Horário', tipo: 'hora', valor: ag?.hora || hora || '09:00', obrigatorio: true },
      { nome: 'duracao', rotulo: 'Duração', tipo: 'select', opcoes: DURACOES, valor: String(ag?.duracao || 60) },
      { nome: 'servico', rotulo: 'Serviço', tipo: 'select', opcoes: servicosDoSalao(st.regras, ag?.servico), valor: ag?.servico || (servicosDoSalao(st.regras).includes(servico) ? servico : servicosDoSalao(st.regras)[0]) },
      { nome: 'valor', rotulo: 'Valor previsto (R$)', tipo: 'valor', valor: (ag?.valor || valor) ? String(ag?.valor || valor).replace('.', ',') : '' },
      ...(profissionais().length ? [{ nome: 'profissionalId', rotulo: 'Profissional', tipo: 'select', opcoes: [{ valor: '', rotulo: 'Sem profissional definida' }, ...profissionais().map((p) => ({ valor: p.id, rotulo: p.nome }))], valor: ag?.profissionalId || profSel }] : []),
      { nome: 'obs', rotulo: 'Observações', tipo: 'area', valor: ag?.obs },
    ],
    aoSalvar: async (v) => {
      const valor = v.valor ? parseValor(v.valor) : 0;
      if (Number.isNaN(valor)) throw new Error('Valor inválido');
      const novo = { ...(ag || { id: novoId(), status: 'Agendado' }), ...v, duracao: Number(v.duracao), valor };
      const bloq = choqueBloqueio(st.regras, novo.data, novo.hora, novo.duracao);
      if (bloq && !confirm(`Esse horário cai em um bloqueio (${bloq.motivo}, ${bloq.diaInteiro ? 'dia inteiro' : `${bloq.inicio} às ${bloq.fim}`}). Agendar mesmo assim?`)) throw new Error('Escolha outro horário.');
      const choque = conflito(novo, st.agendamentos);
      if (choque) {
        if (!confirm(`Esse horário já tem ${clientePorId(choque.clienteId)?.nome || 'outro agendamento'} às ${choque.hora}. Agendar mesmo assim?`)) throw new Error('Escolha outro horário.');
        // Sinal de autorização pontual, validado no servidor durante a sincronização.
        novo.conflitoAutorizado = true;
      }
      if (edicao && (ag.data !== novo.data || ag.hora !== novo.hora)) {
        const historico = Array.isArray(ag.reagendamentos) ? [...ag.reagendamentos] : [];
        const remarcacao = {
          de: { data: ag.data, hora: ag.hora },
          para: { data: novo.data, hora: novo.hora },
          responsavel: st.conta?.nome || st.conta?.email || 'Equipe',
          em: new Date().toISOString(),
        };
        novo.remarcadoDe = remarcacao.de;
        novo.remarcadoPor = 'salao';
        novo.remarcadoEm = Date.now();
        novo.reagendamentos = [...historico, remarcacao];
      }
      await db.salvar('agendamentos', novo);
      if (!edicao && novo.clienteId) await sairDaEspera(novo.clienteId);
      diaSel = novo.data;
      deslocamento = Math.max(-30, Math.min(60, Math.floor((new Date(novo.data) - new Date(hoje())) / 86400000)) - 1);
      app.ir('#/agenda');
    },
    aoExcluir: edicao ? async () => { await db.apagar('agendamentos', ag.id); app.render(); } : null,
  });
}

/** Pedido feito pela cliente no link do salão: aprova (cria a cliente se for nova) ou recusa, e já prepara o aviso por WhatsApp. */
async function responderPedido(ag, aprovar) {
  const s = ag.solicitante || {};
  const tel = telefoneWhatsApp(s.telefone);
  let c = st.clientes.find((x) => telefoneWhatsApp(x.telefone) === tel);
  if (aprovar && !c) {
    c = { id: novoId(), nome: s.nome, telefone: s.telefone, origem: 'Agendamento online', cadastro: hoje(), token: tokenSeguro(16), ref: tokenSeguro(6), obs: '', ...(ag.consentimento ? { consentimento: ag.consentimento } : {}) };
    await db.salvar('clientes', c);
  }
  if (aprovar) {
    const { solicitante, consentimento, criadoPor, ...resto } = ag;
    await db.salvar('agendamentos', { ...resto, clienteId: c.id, status: 'Confirmado' });
  } else {
    await db.salvar('agendamentos', dadosDaRecusa(ag, st.conta?.nome || st.conta?.email || 'Salão'));
  }
  const primeiro = (s.nome || '').split(' ')[0];
  const quandoTxt = quando(ag, hoje());
  const texto = aprovar
    ? `Oi ${primeiro}! Seu horário no ${st.regras.salao} está confirmado: ${ag.servico}, ${quandoTxt}. Te espero!`
    : `Oi ${primeiro}! Não consegui o horário que você pediu (${quandoTxt}) no ${st.regras.salao}. Quer escolher outro? Me diga qual dia e hora ficam bons.`;
  const link = linkWhatsApp(s.telefone, texto);
  const dlg = janela(aprovar ? 'Horário confirmado' : 'Pedido recusado', h('div', { class: 'coluna' },
    h('p', { class: 'muted' }, aprovar ? `${s.nome} já está na agenda. Avise por WhatsApp:` : `Avise ${s.nome} por WhatsApp:`),
    h('div', { class: 'acoes' },
      link && h('a', { class: 'botao', href: link, target: '_blank', rel: 'noopener', onclick: () => dlg.close() }, icone('chat', 18), 'Avisar no WhatsApp'),
      h('button', { class: 'sec', onclick: () => dlg.close() }, 'Fechar'))));
  dlg.addEventListener('close', () => app.render());
}

const marcarPedido = (ag) => db.salvar('agendamentos', { ...ag, confirmacaoPedidaEm: Date.now() });

async function mudarStatus(ag, status) {
  let novo = { ...ag, status, ...(status === 'Cancelado' ? { canceladoPor: 'salao', canceladoEm: Date.now() } : {}) };
  // Reabrir volta a ocupar o horário, que pode ter sido dado a outra cliente.
  if (['Cancelado', 'Faltou'].includes(ag.status) && !['Cancelado', 'Faltou'].includes(status)) {
    const choque = conflito(novo, st.agendamentos);
    if (choque) {
      if (!confirm(`Esse horário já tem ${clientePorId(choque.clienteId)?.nome || 'outro agendamento'} às ${choque.hora}. Reabrir mesmo assim?`)) return;
      novo.conflitoAutorizado = true;
    }
  }
  if (status === 'Faltou') {
    const elegivel = st.contratosPacote.find((p) => p.clienteId === ag.clienteId && p.estadoVencimento !== 'encerrado_com_perda' && pacoteDentroValidade(p, hoje()) && saldoPacote(p, st.consumosPacote, st.estornosPacote) > 0);
    if (elegivel) novo = { ...novo, pacoteFaltaEstado: 'aguardando_decisao', pacoteFaltaPacoteId: elegivel.id };
  }
  await db.salvar('agendamentos', novo);
  if (['Cancelado', 'Faltou'].includes(status) && ag.data >= hoje() && moduloAtivo(st.regras, 'espera')) avisarVaga(ag, abrirAgendamento);
}

function abrirCancelamento(ag) {
  if (ag.status === 'Concluído') { aviso('Atendimento concluído não pode ser cancelado sem correção autorizada.'); return; }
  if (ag.status === 'Cancelado') { aviso('Este horário já está cancelado.'); return; }
  const calc = antecedenciaCancelamento(ag);
  const rotulo = calc?.categoria === 'no_limite_exato' ? 'No limite exato de 24 h'
    : calc?.categoria === 'menos_de_24h' ? 'Menos de 24 h'
    : calc?.categoria === 'mais_de_24h' ? 'Mais de 24 h'
    : 'Antecedência indisponível';
  const sugestao = ag.sinalRecebidoEm && ag.sinal > 0
    ? (calc?.categoria === 'menos_de_24h' ? 'Sugestão: reter o sinal; a dona decide.'
      : calc?.categoria === 'mais_de_24h' ? 'Sugestão: devolver o sinal; a dona decide.'
      : 'Sem sugestão automática no limite exato.')
    : 'Sem sinal recebido.';
  formulario({
    titulo: 'Cancelar horário',
    campos: [
      { nome: 'clienteInfo', rotulo: 'Cliente', valor: clientePorId(ag.clienteId)?.nome || 'Cliente removida', obrigatorio: false },
      { nome: 'procedimentoInfo', rotulo: 'Procedimento', valor: ag.servico || 'Não informado', obrigatorio: false },
      { nome: 'horarioInfo', rotulo: 'Data e hora', valor: `${fmtData(ag.data)} às ${ag.hora}`, obrigatorio: false },
      { nome: 'valorInfo', rotulo: 'Valor total', valor: ag.valor ? fmtBRL(ag.valor) : 'Não informado', obrigatorio: false },
      { nome: 'sinalInfo', rotulo: 'Sinal recebido', valor: ag.sinalRecebidoEm && ag.sinal ? fmtBRL(ag.sinal) : 'Sem sinal recebido', obrigatorio: false },
      { nome: 'antecedenciaInfo', rotulo: 'Antecedência', valor: rotulo, dica: sugestao, obrigatorio: false },
      { nome: 'motivo', rotulo: 'Motivo', tipo: 'select', opcoes: ['Solicitação da cliente', 'Indisponibilidade da profissional', 'Problema operacional', 'Emergência', 'Saúde', 'Reagendamento', 'Outro'], obrigatorio: true },
      { nome: 'obs', rotulo: 'Observação', tipo: 'area' },
    ],
    aoSalvar: async (v) => {
      if (!v.motivo) throw new Error('Informe o motivo do cancelamento.');
      const agora = Date.now();
      const novo = {
        ...ag,
        status: 'Cancelado',
        canceladoPor: 'salao',
        canceladoEm: agora,
        cancelamentoConfirmado: true,
        cancelamentoMotivo: v.motivo,
        cancelamentoObs: (v.obs || '').trim(),
        cancelamentoResponsavel: st.conta?.nome || st.conta?.email || 'Equipe',
        cancelamentoAntecedencia: { categoria: calc?.categoria || null, calculadoEm: new Date(agora).toISOString() },
        ...(ag.sinalRecebidoEm && ag.sinal > 0 ? {
          sinalEstado: 'aguardando_decisao',
          cancelamentoFinanceiro: { estado: 'aguardando_decisao', decisaoEm: null, motivo: null, valorAntes: ag.sinal, valorDepois: ag.sinal },
        } : {}),
      };
      await db.salvar('agendamentos', novo);
      if (ag.data >= hoje() && moduloAtivo(st.regras, 'espera')) avisarVaga(novo);
      app.render();
      aviso('Cancelamento registrado. Horário liberado.');
    },
  });
}

function decidirSinal(ag) {
  if (!ehDona()) { aviso('Só a dona pode decidir sobre o sinal.'); return; }
  if ((!ag.sinalRecebidoEm && !st.recebimentos.some((r) => r.agendamentoId === ag.id && r.origem === 'sinal-agendamento')) || ag.sinal <= 0) { aviso('Não há sinal recebido neste agendamento.'); return; }
  formulario({
    titulo: 'Decidir sobre o sinal',
    campos: [
      { nome: 'decisao', rotulo: 'Decisão', tipo: 'select', opcoes: ['Devolver tudo', 'Reter tudo', 'Retenção parcial'], obrigatorio: true },
      { nome: 'valor', rotulo: 'Valor parcial retido (R$)', tipo: 'valor', dica: 'Obrigatório se a decisão for retenção parcial.' },
      { nome: 'motivo', rotulo: 'Motivo', tipo: 'area', obrigatorio: true },
    ],
    aoSalvar: async (v) => {
      if (!v.motivo?.trim()) throw new Error('Informe o motivo da decisão.');
      let estado = v.decisao === 'Devolver tudo' ? 'devolvido' : v.decisao === 'Reter tudo' ? 'retido' : 'parcial';
      let valorRetido = 0;
      if (v.decisao === 'Reter tudo') valorRetido = ag.sinal;
      if (v.decisao === 'Retenção parcial') {
        valorRetido = parseValor(v.valor);
        if (Number.isNaN(valorRetido) || valorRetido < 0 || valorRetido > ag.sinal) throw new Error(`Informe um valor entre R$ 0,00 e ${fmtBRL(ag.sinal)}.`);
      }
      const novo = {
        ...ag,
        sinalEstado: estado,
        sinalDecisao: {
          decisao: v.decisao,
          valorRetido,
          valorAntes: ag.sinal,
          valorDepois: Math.max(0, ag.sinal - valorRetido),
          motivo: v.motivo.trim(),
          responsavel: st.conta?.nome || st.conta?.email || 'Dona',
          decididoEm: new Date().toISOString(),
        },
        cancelamentoFinanceiro: {
          estado,
          decisaoEm: new Date().toISOString(),
          motivo: v.motivo.trim(),
          valorAntes: ag.sinal,
          valorDepois: ag.sinal - valorRetido,
        },
      };
      const existente = st.recebimentos.find((r) => r.agendamentoId === ag.id && r.origem === 'sinal-agendamento');
      const dataRecebimento = existente?.data || (ag.sinalRecebidoEm ? new Date(ag.sinalRecebidoEm).toLocaleDateString('sv-SE') : hoje());
      const recebimentoLegado = existente || { id: novoId(), agendamentoId: ag.id, valor: ag.sinal, metodo: 'PIX', data: dataRecebimento, recebidoEm: ag.sinalRecebidoEm || Date.now(), origem: 'sinal-agendamento' };
      const devolvido = Math.max(0, Math.round((ag.sinal - valorRetido) * 100) / 100);
      const estorno = devolvido > 0 ? { id: novoId(), recebimentoId: recebimentoLegado.id, agendamentoId: ag.id, valor: devolvido, metodo: 'PIX', data: hoje(), motivo: v.motivo.trim(), registradoEm: new Date().toISOString() } : null;
      const operacoes = [];
      if (!existente) operacoes.push({ loja: 'recebimentos', obj: recebimentoLegado });
      if (estorno) operacoes.push({ loja: 'estornos', obj: estorno });
      operacoes.push({ loja: 'agendamentos', obj: novo });
      const gravados = await db.salvarLote(operacoes);
      if (!existente) st.recebimentos.push(gravados[0]);
      if (estorno) st.estornos.push(gravados.find((r) => r.id === estorno.id));
      app.render();
      aviso('Decisão registrada na trilha do agendamento e no financeiro.');
    },
  });
}

function decidirFaltaPacote(ag) {
  if (!ehDona()) { aviso('Só a dona pode decidir sobre consumo da falta.'); return; }
  formulario({
    titulo: 'Decidir falta com pacote',
    campos: [
      { nome: 'decisao', rotulo: 'Decisão', tipo: 'select', opcoes: ['Consumir uma sessão', 'Não consumir'], obrigatorio: true },
      { nome: 'motivo', rotulo: 'Motivo', tipo: 'area', obrigatorio: true },
    ],
    aoSalvar: async (v) => {
      if (!v.motivo?.trim()) throw new Error('Informe o motivo.');
      const itens = [];
      if (v.decisao === 'Consumir uma sessão') {
        const pacoteId = ag.pacoteFaltaPacoteId;
        itens.push({ loja: 'consumosPacote', obj: {
          id: `consumo-falta-${ag.id}`, clienteId: ag.clienteId, pacoteId,
          agendamentoId: ag.id,
          data: hoje(), tipo: 'falta_decidida', registradoEm: new Date().toISOString(),
          motivo: v.motivo.trim(), responsavel: st.conta?.nome || st.conta?.email || 'Dona',
        } });
      }
      itens.push({ loja: 'agendamentos', obj: {
        ...ag,
        pacoteFaltaEstado: v.decisao === 'Consumir uma sessão' ? 'sessao_consumida' : 'sessao_nao_consumida',
        pacoteFaltaDecisao: {
          decisao: v.decisao, motivo: v.motivo.trim(),
          responsavel: st.conta?.nome || st.conta?.email || 'Dona',
          decididoEm: new Date().toISOString(),
        },
      } });
      await db.salvarLote(itens);
      app.render();
      aviso('Decisão registrada no agendamento.');
    },
  });
}

const blocoSinal = (ag, aoMudar) => ag.sinal > 0 && h('div', { class: 'cartao destaque-suave', id: 'bloco-sinal' },
  h('p', {}, h('strong', {}, `Sinal combinado: ${fmtBRL(ag.sinal)}`), ' · ', (ag.sinalRecebidoEm || st.recebimentos.some((r) => r.agendamentoId === ag.id && r.origem === 'sinal-agendamento')) ? 'recebido ✓' : 'ainda não recebido'),
  ag.sinalEstado === 'aguardando_decisao' && h('p', { class: 'pequeno neg', id: 'sinal-aguardando' }, 'Sinal: aguardando decisão da dona. Nada foi devolvido ou retido.'),
  ag.sinalEstado && ag.sinalEstado !== 'aguardando_decisao' && h('p', { class: 'muted pequeno' }, `Decisão do sinal: ${ag.sinalEstado}.`),
  ag.sinalEstado === 'aguardando_decisao' && ehDona() && h('button', { class: 'sec pequeno', id: 'btn-decidir-sinal', onclick: () => decidirSinal(ag) }, 'Decidir sinal'),
  ehDona() && h('button', { class: 'sec pequeno', id: 'btn-sinal', disabled: !!ag.sinalRecebidoEm || st.recebimentos.some((r) => r.agendamentoId === ag.id && r.origem === 'sinal-agendamento'), onclick: async () => {
    if (ag.sinalRecebidoEm || st.recebimentos.some((r) => r.agendamentoId === ag.id && r.origem === 'sinal-agendamento')) { aviso('Este sinal já possui registro financeiro. Não é possível desfazer o recebimento por aqui.'); return; }
    const recebidoEm = Date.now();
    const [recebimento] = await db.salvarLote([
      { loja: 'recebimentos', obj: { id: novoId(), agendamentoId: ag.id, valor: ag.sinal, metodo: 'PIX', data: hoje(), recebidoEm, origem: 'sinal-agendamento' } },
      { loja: 'agendamentos', obj: { ...ag, sinalRecebidoEm: recebidoEm } },
    ]);
    st.recebimentos.push(recebimento);
    aoMudar();
  } }, ag.sinalRecebidoEm || st.recebimentos.some((r) => r.agendamentoId === ag.id && r.origem === 'sinal-agendamento') ? 'Sinal recebido' : 'Marcar sinal recebido'));

function detalhe(ag) {
  const c = clientePorId(ag.clienteId);
  const pedir = c && linkWhatsApp(c.telefone, mensagemConfirmacao(ag, c, st.regras, hoje(), linkHorario(ag)));
  const fechar = (dlg) => dlg.close();
  let dlg;
  const bt = (rotulo, fn, cls = 'sec') => h('button', { class: cls, onclick: async () => { await fn(); fechar(dlg); } }, rotulo);
  const aberto = ['Agendado', 'Confirmado'].includes(ag.status);
  const pedido = ag.status === 'Solicitado';
  if (pedido) {
    const s = ag.solicitante || {};
    dlg = janela('Pedido de horário', h('div', { class: 'coluna' },
      h('p', {}, h('strong', {}, s.nome || 'Cliente'), ` · ${s.telefone || ''}`),
      h('p', { class: 'muted' }, `${ag.servico} · ${quando(ag, hoje())} · ${ag.duracao || 60} min`),
      ag.obs && h('p', {}, `Recado: ${ag.obs}`),
      blocoSinal(ag, () => fechar(dlg)),
      telefoneWhatsApp(s.telefone) && st.clientes.some((x) => telefoneWhatsApp(x.telefone) === telefoneWhatsApp(s.telefone)) && h('p', { class: 'muted pequeno' }, 'Esse WhatsApp já é de uma cliente cadastrada; o horário entra na ficha dela.'),
      h('div', { class: 'acoes' },
        h('button', { id: 'btn-aprovar', onclick: async () => { fechar(dlg); await responderPedido(ag, true); } }, icone('ok', 18), 'Aprovar'),
        h('button', { id: 'btn-recusar', class: 'sec', onclick: async () => { fechar(dlg); await responderPedido(ag, false); } }, 'Recusar'),
        h('button', { class: 'sec', onclick: () => fechar(dlg) }, 'Fechar'))));
    return;
  }
  dlg = janela(c?.nome || 'Cliente removida', h('div', { class: 'coluna' },
    h('p', { class: 'muted' }, `${ag.servico} · ${quando(ag, hoje())} · ${ag.duracao || 60} min${ag.valor ? ` · ${fmtBRL(ag.valor)}` : ''}${nomeProf(ag.profissionalId) ? ` · com ${nomeProf(ag.profissionalId)}` : ''}`),
    ag.obs && h('p', {}, ag.obs),
    blocoSinal(ag, () => fechar(dlg)),
    ag.pacoteFaltaEstado === 'aguardando_decisao' && h('p', { class: 'cartao destaque-suave pequeno', id: 'falta-pacote-aguardando' }, 'Falta com pacote: aguardando decisão da dona. Nenhuma sessão foi consumida.',
      ehDona() && h('button', { class: 'sec pequeno', onclick: () => decidirFaltaPacote(ag) }, 'Decidir falta')),
    resumoPreferencias(c) && h('p', { class: 'cartao destaque-suave pequeno' }, h('strong', {}, 'Preferências: '), resumoPreferencias(c)),
    c?.cuidados && h('p', { class: 'aviso-cuidado pequeno' }, h('strong', {}, 'Cuidados: '), c.cuidados),
    h('p', {}, h('span', { class: `pilula ${classeStatus[ag.status]}` }, ag.status)),
    h('div', { class: 'acoes' },
      aberto && bt('Concluir atendimento', () => { app.preencher = { clienteId: ag.clienteId, servico: ag.servico, valor: ag.valor, data: ag.data, agendamentoId: ag.id, profissionalId: ag.profissionalId || '' }; app.ir('#/atender'); }, ''),
      aberto && pedir && h('a', { class: 'botao sec', href: pedir, target: '_blank', rel: 'noopener', onclick: () => { marcarPedido(ag); fechar(dlg); } }, icone('chat', 18), ag.confirmacaoPedidaEm ? 'Pedir de novo' : 'Pedir confirmação'),
      ag.status === 'Agendado' && bt('Marcar confirmado', () => mudarStatus(ag, 'Confirmado')),
      ag.status === 'Cancelado' && c && aceitaMensagens(c) && linkWhatsApp(c.telefone, mensagemCancelamento(ag, c, st.regras, hoje())) && h('a', { class: 'botao sec', id: 'btn-avisar-cancel', href: linkWhatsApp(c.telefone, mensagemCancelamento(ag, c, st.regras, hoje())), target: '_blank', rel: 'noopener', onclick: () => fechar(dlg) }, icone('chat', 18), 'Avisar cancelamento'),
      ag.status === 'Concluído' && c && aceitaMensagens(c) && st.conta?.slug && st.regras.online?.ativo && linkWhatsApp(c.telefone, 'x') && h('a', { class: 'botao sec', id: 'btn-proximo', href: linkWhatsApp(c.telefone, mensagemProximo(c, st.regras, `${location.origin}/agendar/${st.conta.slug}`)), target: '_blank', rel: 'noopener', onclick: () => fechar(dlg) }, icone('chat', 18), 'Convidar para o próximo'),
      aberto && bt('Faltou', () => mudarStatus(ag, 'Faltou')),
      aberto && bt('Cancelar horário', () => abrirCancelamento(ag)),
      !aberto && ag.status !== 'Concluído' && bt('Reabrir', () => mudarStatus(ag, 'Agendado')),
      aberto && h('button', { class: 'sec', id: 'btn-reagendar', onclick: () => { fechar(dlg); abrirAgendamento({ ag }); } }, 'Reagendar'),
      h('button', { class: 'sec', onclick: () => { fechar(dlg); abrirAgendamento({ ag }); } }, 'Editar'),
      h('button', { class: 'sec', onclick: () => fechar(dlg) }, 'Fechar'))));
}

/**
 * Muda o horário, o dia ou a profissional de um agendamento (arrastar e soltar). Respeita bloqueios e conflitos,
 * pergunta antes de abrir exceção e deixa "Desfazer" por 8 segundos.
 */
export async function remarcarPara(ag, { data = ag.data, profissionalId = ag.profissionalId || '' } = {}) {
  if (!['Agendado', 'Confirmado'].includes(ag.status)) { aviso('Só dá para mover horários agendados ou confirmados.'); return false; }
  if (data === ag.data && (profissionalId || '') === (ag.profissionalId || '')) return false;
  const novo = { ...ag, data, ...(profissionalId ? { profissionalId } : { profissionalId: undefined }) };
  if (!novo.profissionalId) delete novo.profissionalId;
  const bloq = choqueBloqueio(st.regras, novo.data, novo.hora, novo.duracao || 60);
  if (bloq && !confirm(`Esse horário cai em um bloqueio (${bloq.motivo}). Mover mesmo assim?`)) return false;
  const choque = conflito(novo, st.agendamentos);
  if (choque && !confirm(`Já existe ${clientePorId(choque.clienteId)?.nome || 'outro agendamento'} às ${choque.hora}. Mover mesmo assim?`)) return false;
  // Sem esta autorização o servidor recusa o encaixe.
  if (choque) novo.conflitoAutorizado = true;
  await db.salvar('agendamentos', novo);
  const i = st.agendamentos.findIndex((x) => x.id === ag.id); if (i >= 0) st.agendamentos[i] = novo;
  app.render();
  const cli = clientePorId(ag.clienteId);
  const aviso2 = cli && aceitaMensagens(cli) && linkWhatsApp(cli.telefone, `Oi, ${cli.nome.split(' ')[0]}! Seu horário no ${st.regras.salao} mudou para ${fmtData(data)} às ${ag.hora}. Se não der certo, é só me avisar.`);
  avisoDesfazer(data !== ag.data ? `Horário movido para ${fmtData(data)}.` : 'Horário passou para outra profissional.', async () => { await db.salvar('agendamentos', conflito(ag, st.agendamentos) ? { ...ag, conflitoAutorizado: true } : ag); const j = st.agendamentos.findIndex((x) => x.id === ag.id); if (j >= 0) st.agendamentos[j] = ag; app.render(); }, aviso2 ? h('a', { class: 'aviso-desfazer', id: 'btn-avisar-mudanca', href: aviso2, target: '_blank', rel: 'noopener' }, 'Avisar cliente') : null);
  return true;
}

/** Torna uma área um destino de "soltar" um horário arrastado; `aoSoltar` recebe o agendamento. */
function alvoDeSoltar(el, aoSoltar) {
  el.addEventListener('dragover', (e) => { e.preventDefault(); el.classList.add('alvo-soltar'); });
  el.addEventListener('dragleave', () => el.classList.remove('alvo-soltar'));
  el.addEventListener('drop', (e) => {
    e.preventDefault(); el.classList.remove('alvo-soltar');
    const ag = st.agendamentos.find((a) => a.id === e.dataTransfer.getData('text/plain'));
    if (ag) aoSoltar(ag);
  });
  return el;
}

export function linhaAgendamento(ag, aoClicar = detalhe, { arrastavel = false } = {}) {
  const c = clientePorId(ag.clienteId);
  const fim = horaDe(minutos(ag.hora) + (ag.duracao || 60));
  const podeArrastar = arrastavel && ['Agendado', 'Confirmado'].includes(ag.status);
  return h('li', podeArrastar ? { draggable: 'true', 'data-ag': ag.id, class: 'arrastavel', ondragstart: (e) => { e.dataTransfer.setData('text/plain', ag.id); e.dataTransfer.effectAllowed = 'move'; } } : {}, h('button', { class: 'item item-botao horario', onclick: () => aoClicar(ag) },
    h('div', { class: 'hora' }, h('strong', {}, ag.hora), h('span', { class: 'sub' }, `até ${fim}`)),
    h('div', { class: 'cresce' }, h('strong', {}, c?.nome || (ag.solicitante ? `${ag.solicitante.nome} (pedido)` : 'Cliente removida')), h('span', { class: 'sub' }, ag.servico + (nomeProf(ag.profissionalId) ? ` · ${nomeProf(ag.profissionalId)}` : ''))),
    h('span', { class: `pilula ${classeStatus[ag.status]}` }, ag.status)));
}

/** Resumo de hoje para a tela inicial. */
export function blocoHoje() {
  const lista = agendaDoDia(st.agendamentos, hoje()).filter((a) => ['Agendado', 'Confirmado'].includes(a.status));
  return h('div', {},
    h('div', { class: 'cabeca-secao' }, h('h2', {}, 'Hoje'), h('a', { href: '#/agenda' }, 'Ver agenda')),
    lista.length ? h('ul', { class: 'lista' }, lista.slice(0, 4).map((a) => linhaAgendamento(a)))
      : h('div', { class: 'cartao vazio-suave' }, h('p', { class: 'muted' }, 'Nenhum horário para hoje.'), h('button', { class: 'sec', onclick: () => abrirAgendamento({ data: hoje() }) }, 'Agendar um horário')));
}

/** Lista os horários de amanhã ainda sem confirmação, cada um com seu botão de WhatsApp. */
function confirmarAmanha() {
  const amanha = somarDias(hoje(), 1);
  const lista = aConfirmar(st.agendamentos, amanha);
  const dlg = janela(`Confirmar ${fmtData(amanha)}`, h('div', { class: 'coluna' },
    h('p', { class: 'muted pequeno' }, 'Toque em cada cliente: o WhatsApp abre com a mensagem pronta. Quando ela responder, marque como confirmado.'),
    lista.length ? h('ul', { class: 'lista' }, lista.map((ag) => {
      const c = clientePorId(ag.clienteId);
      const permitido = c && aceitaMensagens(c);
      const link = permitido && linkWhatsApp(c.telefone, mensagemConfirmacao(ag, c, st.regras, hoje(), linkHorario(ag)));
      const rotulo = h('span', { class: 'sub' }, '');
      const estado = () => { rotulo.textContent = !c ? 'Cliente removida' : !permitido ? 'Pediu para não receber mensagens' : !link ? 'Sem WhatsApp cadastrado' : ag.confirmacaoPedidaEm ? 'Pedido enviado' : ag.servico; };
      estado();
      return h('li', {}, h('div', { class: 'linha-confirma' },
        h('div', { class: 'quem' }, h('strong', {}, `${ag.hora} · ${c?.nome || '—'}`), rotulo),
        link && h('a', { class: 'botao sec pequeno', href: link, target: '_blank', rel: 'noopener', onclick: () => { ag.confirmacaoPedidaEm = Date.now(); estado(); marcarPedido(ag); } }, icone('chat', 16), 'Enviar'),
        h('button', { class: 'sec pequeno', onclick: async (e) => { await mudarStatus(ag, 'Confirmado'); e.target.closest('li').remove(); } }, 'Confirmou')));
    })) : h('p', { class: 'muted' }, 'Tudo confirmado para amanhã.'),
    h('div', { class: 'acoes' }, h('button', { class: 'sec', onclick: () => { dlg.close(); app.render(); } }, 'Fechar'))));
}

const SEMANA = [['1', 'Toda segunda'], ['2', 'Toda terça'], ['3', 'Toda quarta'], ['4', 'Toda quinta'], ['5', 'Toda sexta'], ['6', 'Todo sábado'], ['0', 'Todo domingo'], ['seg-sab', 'Segunda a sábado']];

const linhaBloqueio = (b) => h('li', {}, h('div', { class: 'item horario bloqueio' },
  h('div', { class: 'hora' }, h('strong', {}, b.diaInteiro ? 'Dia todo' : b.inicio), !b.diaInteiro && h('span', { class: 'sub' }, `até ${b.fim}`)),
  h('div', { class: 'cresce' }, h('strong', {}, b.motivo), h('span', { class: 'sub' }, b.semanal ? 'Repete toda semana' : 'Só neste dia')),
  h('span', { class: 'pilula' }, 'Bloqueado')));

/** Cadastro de intervalos (almoço), folgas e bloqueios pontuais. Só a dona mexe: a funcionária vê os bloqueios na agenda. */
function gerenciarBloqueios() {
  const salvar = async (lista) => { st.regras = { ...st.regras, bloqueios: lista }; await db.salvar('config', st.regras); };
  const corpo = h('div', { class: 'coluna' });
  const dlg = janela('Bloqueios da agenda', corpo);
  const desenhar = () => {
    const lista = st.regras.bloqueios || [];
    corpo.replaceChildren(
      h('p', { class: 'muted pequeno' }, 'Horários em que ninguém marca: almoço, folga, curso. Eles também somem do link de agendamento online.'),
      lista.length ? h('ul', { class: 'lista' }, lista.map((b) => h('li', { class: 'item' },
        h('div', { class: 'cresce' }, h('strong', {}, b.motivo || 'Bloqueado'),
          h('span', { class: 'sub' }, `${b.de ? (b.ate && b.ate !== b.de ? `${fmtData(b.de)} a ${fmtData(b.ate)}` : fmtData(b.de)) : b.data ? fmtData(b.data) : (SEMANA.find(([v]) => v === (b.dias || []).join('-') || (b.dias || []).length > 1 && v === 'seg-sab')?.[1] || 'Toda semana')} · ${b.inicio ? `${b.inicio} às ${b.fim}` : 'dia inteiro'}`)),
        h('button', { class: 'perigo pequeno', onclick: async () => { await salvar(lista.filter((x) => x.id !== b.id)); desenhar(); } }, 'Remover'))))
        : h('p', { class: 'muted' }, 'Nenhum bloqueio ainda.'),
      h('div', { class: 'acoes' },
        h('button', { id: 'btn-novo-bloqueio', onclick: () => novoBloqueio(salvar, desenhar) }, icone('mais_', 18), 'Novo bloqueio'),
        h('button', { id: 'btn-feriados', class: 'sec', onclick: async () => { await adicionarFeriados(salvar); desenhar(); } }, `Adicionar feriados de ${anoFeriados()}`),
        h('button', { class: 'sec', onclick: () => { dlg.close(); app.render(); } }, 'Fechar')));
  };
  desenhar();
}

/** O ano dos feriados: o ano corrente; a partir de novembro oferece o próximo. */
const anoFeriados = () => Number(hoje().slice(0, 4)) + (Number(hoje().slice(5, 7)) >= 11 ? 1 : 0);
async function adicionarFeriados(salvar) {
  const lista = st.regras.bloqueios || [];
  const novos = feriadosNacionais(anoFeriados()).filter((f) => f.data >= hoje() && !lista.some((b) => b.data === f.data && !b.inicio))
    .map((f) => ({ id: novoId(), data: f.data, motivo: f.nome }));
  if (!novos.length) { aviso('Os feriados deste ano já estão na lista.'); return; }
  await salvar([...lista, ...novos]);
  aviso(`${novos.length} feriados adicionados. Remova os que você trabalha.`);
}

function novoBloqueio(salvar, depois) {
  formulario({
    titulo: 'Novo bloqueio',
    campos: [
      { nome: 'motivo', rotulo: 'Motivo', tipo: 'texto', valor: 'Almoço', obrigatorio: true },
      { nome: 'repete', rotulo: 'Quando', tipo: 'select', opcoes: [{ valor: 'data', rotulo: 'Só em uma data' }, { valor: 'periodo', rotulo: 'Período de dias (férias)' }, ...SEMANA.map(([valor, rotulo]) => ({ valor, rotulo }))], valor: 'seg-sab' },
      { nome: 'data', rotulo: 'Data (ou primeiro dia das férias)', tipo: 'data', valor: diaSel || hoje() },
      { nome: 'ate', rotulo: 'Último dia (só para período)', tipo: 'data', valor: '' },
      { nome: 'diaInteiro', rotulo: 'Dia inteiro?', tipo: 'select', opcoes: [{ valor: 'nao', rotulo: 'Não, só um intervalo' }, { valor: 'sim', rotulo: 'Sim, é folga' }], valor: 'nao' },
      { nome: 'inicio', rotulo: 'Começa às', tipo: 'hora', valor: '12:00' },
      { nome: 'fim', rotulo: 'Termina às', tipo: 'hora', valor: '13:00' },
    ],
    aoSalvar: async (v) => {
      const periodo = v.repete === 'periodo';
      const inteiro = v.diaInteiro === 'sim' || periodo;
      if (periodo && (!v.data || !v.ate || v.ate < v.data)) throw new Error('Informe o primeiro e o último dia, nessa ordem.');
      if (!inteiro && minutos(v.fim) <= minutos(v.inicio)) throw new Error('O fim precisa ser depois do começo.');
      if (v.repete === 'data' && !v.data) throw new Error('Escolha a data.');
      const b = { id: novoId(), motivo: v.motivo.trim().slice(0, 60), ...(inteiro ? {} : { inicio: v.inicio, fim: v.fim }),
        ...(periodo ? { de: v.data, ate: v.ate } : v.repete === 'data' ? { data: v.data } : { dias: v.repete === 'seg-sab' ? [1, 2, 3, 4, 5, 6] : [Number(v.repete)] }) };
      await salvar([...(st.regras.bloqueios || []), b]);
      depois();
    },
  });
}

/** Mês inteiro: cada dia mostra confirmados (verde), a confirmar (âmbar) e pedidos (vermelho). */
function vMes() {
  const ym = diaSel.slice(0, 7);
  const cal = calendarioMes(ym, visiveis(), st.regras);
  const [y, m] = ym.split('-').map(Number);
  const primeiro = new Date(y, m - 1, 1).getDay();
  const nomeMes = new Date(y, m - 1, 1).toLocaleDateString('pt-BR', { month: 'long', year: 'numeric' });
  const irMes = (n) => { const d = new Date(y, m - 1 + n, 1); diaSel = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-01`; app.render(); };
  const total = Object.values(cal).reduce((t, d) => ({ c: t.c + d.confirmados, a: t.a + d.aConfirmar, p: t.p + d.pedidos, v: t.v + d.previsto }), { c: 0, a: 0, p: 0, v: 0 });
  const celulas = [...Array(primeiro).fill(null), ...Object.keys(cal)];
  return h('div', { class: 'coluna' },
    h('div', { class: 'linha-form' },
      h('button', { class: 'sec pequeno', 'aria-label': 'Mês anterior', onclick: () => irMes(-1) }, icone('voltar', 16)),
      h('button', { class: 'sec pequeno cresce', onclick: () => { diaSel = hoje(); app.render(); } }, nomeMes[0].toUpperCase() + nomeMes.slice(1)),
      h('button', { class: 'sec pequeno', 'aria-label': 'Próximo mês', onclick: () => irMes(1) }, icone('seta', 16))),
    h('p', { class: 'muted pequeno' }, `${total.c} ${total.c === 1 ? "confirmado" : "confirmados"} · ${total.a} a confirmar · ${total.p} ${total.p === 1 ? "pedido" : "pedidos"}${total.v ? ` · previsto ${fmtBRL(total.v)}` : ''}`),
    h('div', { class: 'calendario', role: 'grid', 'aria-label': nomeMes }, 
      ['D', 'S', 'T', 'Q', 'Q', 'S', 'S'].map((x, i) => h('span', { class: 'cab-dia', 'aria-hidden': 'true', title: ['domingo', 'segunda', 'terça', 'quarta', 'quinta', 'sexta', 'sábado'][i] }, x)),
      celulas.map((d) => {
        if (!d) return h('span', { class: 'cel vazia' });
        const x = cal[d];
        const partes = [x.confirmados && `${x.confirmados} confirmados`, x.aConfirmar && `${x.aConfirmar} a confirmar`, x.pedidos && `${x.pedidos} pedidos`, x.folga && 'folga'].filter(Boolean).join(', ');
        return h('button', { class: `cel ${d === hoje() ? 'hoje' : ''} ${x.folga ? 'folga' : ''} ${d === diaSel ? 'ativo' : ''}`, 'aria-label': `${fmtData(d)}${partes ? `: ${partes}` : ': livre'}`,
          onclick: () => { diaSel = d; modo = 'dia'; deslocamento = Math.max(-30, Math.min(60, Math.floor((new Date(d) - new Date(hoje())) / 86400000))); app.render(); } },
          h('strong', {}, String(Number(d.slice(8)))),
          h('span', { class: 'marcas' }, x.confirmados > 0 && h('i', { class: 'm ok' }, String(x.confirmados)), x.aConfirmar > 0 && h('i', { class: 'm av' }, String(x.aConfirmar)), x.pedidos > 0 && h('i', { class: 'm ur' }, String(x.pedidos))),
          x.folga && h('small', {}, 'Folga'));
      })),
    h('p', { class: 'legenda-cal' }, h('i', { class: 'm ok' }, '1'), ' confirmado ', h('i', { class: 'm av' }, '1'), ' a confirmar ', h('i', { class: 'm ur' }, '1'), ' pedido de horário'));
}

/** Dia em colunas, uma por profissional: dá para ver quem está livre e arrastar um horário para outra coluna. */
function vEquipe() {
  const colunas = [...profissionais().map((p) => ({ id: p.id, nome: p.nome })), { id: '', nome: 'Sem profissional' }];
  const doDia = agendaDoDia(st.agendamentos, diaSel);
  const [y, m, n] = diaSel.split('-').map(Number);
  const titulo = new Date(y, m - 1, n).toLocaleDateString('pt-BR', { weekday: 'long', day: 'numeric', month: 'long' });
  return h('div', { class: 'coluna' },
    h('div', { class: 'linha-form' },
      h('button', { class: 'sec pequeno', 'aria-label': 'Dia anterior', onclick: () => { diaSel = somarDias(diaSel, -1); app.render(); } }, icone('voltar', 16)),
      h('button', { class: 'sec pequeno cresce', onclick: () => { diaSel = hoje(); app.render(); } }, titulo),
      h('button', { class: 'sec pequeno', 'aria-label': 'Próximo dia', onclick: () => { diaSel = somarDias(diaSel, 1); app.render(); } }, icone('seta', 16)),
      h('button', { onclick: () => abrirAgendamento({ data: diaSel }) }, icone('mais_', 18), 'Horário')),
    h('p', { class: 'muted pequeno' }, 'Arraste um horário para outra coluna para trocar de profissional (no celular, abra o horário e edite).'),
    h('div', { class: 'equipe-colunas', id: 'equipe-colunas' }, colunas.filter((c) => c.id || doDia.some((a) => !a.profissionalId)).map((col) => {
      const lista = doDia.filter((a) => (a.profissionalId || '') === col.id);
      const ativos = lista.filter((a) => ['Agendado', 'Confirmado'].includes(a.status));
      return alvoDeSoltar(h('section', { class: 'coluna-prof', 'data-prof': col.id },
        h('h3', {}, col.nome), h('span', { class: 'sub' }, ativos.length ? `${ativos.length} ${ativos.length === 1 ? 'horário' : 'horários'} · ${fmtBRL(ativos.reduce((t, a) => t + (a.valor || 0), 0))}` : 'Livre'),
        lista.length ? h('ul', { class: 'lista' }, lista.map((a) => linhaAgendamento(a, detalhe, { arrastavel: true }))) : h('p', { class: 'livre' }, 'Livre')), (ag) => remarcarPara(ag, { profissionalId: col.id }));
    })));
}

function vSemana() {
  const ini = inicioSemana(diaSel);
  const dias = Array.from({ length: 7 }, (_, i) => somarDias(ini, i));
  const doDia = (d) => agendaDoDia(visiveis(), d);
  const ativos = dias.flatMap((d) => doDia(d).filter((a) => ['Agendado', 'Confirmado'].includes(a.status)));
  const previsto = ativos.reduce((s, a) => s + (a.valor || 0), 0);
  const titulo = `${fmtData(dias[0])} a ${fmtData(dias[6])}`;
  return h('div', { class: 'coluna' },
    h('div', { class: 'linha-form' },
      h('button', { class: 'sec pequeno', 'aria-label': 'Semana anterior', onclick: () => { diaSel = somarDias(ini, -7); app.render(); } }, icone('voltar', 16)),
      h('button', { class: 'sec pequeno cresce', onclick: () => { diaSel = hoje(); app.render(); } }, titulo),
      h('button', { class: 'sec pequeno', 'aria-label': 'Próxima semana', onclick: () => { diaSel = somarDias(ini, 7); app.render(); } }, icone('seta', 16)),
      h('button', { onclick: () => abrirAgendamento({ data: diaSel }) }, icone('mais_', 18), 'Horário')),
    h('p', { class: 'muted pequeno' }, ativos.length ? `${ativos.length} ${ativos.length === 1 ? 'horário' : 'horários'} na semana${previsto ? ` · previsto ${fmtBRL(previsto)}` : ''}` : 'Semana livre'),
    h('div', { class: 'semana' }, dias.map((d) => {
      const lista = doDia(d);
      const [y, m, n] = d.split('-').map(Number);
      const rotulo0 = new Date(y, m - 1, n).toLocaleDateString('pt-BR', { weekday: 'long', day: 'numeric' });
      const rotulo = rotulo0[0].toUpperCase() + rotulo0.slice(1);
      return alvoDeSoltar(h('section', { class: `dia-semana ${d === hoje() ? 'hoje' : ''}`, 'data-dia': d },
        h('div', { class: 'cabeca' }, h('button', { onclick: () => { diaSel = d; modo = 'dia'; deslocamento = Math.max(-30, Math.min(60, Math.floor((new Date(d) - new Date(hoje())) / 86400000))); app.render(); } }, rotulo),
          h('span', { class: 'sub' }, (() => { const n = lista.filter((a) => ['Agendado', 'Confirmado'].includes(a.status)).length; return n ? `${n} ${n === 1 ? 'horário' : 'horários'}` : ''; })())),
        lista.length || bloqueiosDoDia(st.regras, d).length ? h('ul', { class: 'lista' }, bloqueiosDoDia(st.regras, d).map(linhaBloqueio), lista.map((a) => linhaAgendamento(a, detalhe, { arrastavel: true }))) : h('p', { class: 'livre' }, 'Livre')), (ag) => remarcarPara(ag, { data: d }));
    })));
}

export function vAgenda() {
  diaSel ||= hoje();
  const base = somarDias(hoje(), deslocamento);
  const dias = Array.from({ length: 14 }, (_, i) => somarDias(base, i));
  const faixa = h('div', { class: 'faixa-dias', role: 'tablist' }, dias.map((d) => {
    const qtd = visiveis().filter((a) => a.data === d && ['Solicitado', 'Agendado', 'Confirmado'].includes(a.status)).length;
    return h('button', { class: `dia ${d === diaSel ? 'ativo' : ''} ${d === hoje() ? 'hoje' : ''}`, role: 'tab', 'aria-selected': d === diaSel, onclick: () => { diaSel = d; app.render(); } },
      h('span', {}, diaSemana(d).slice(0, 3)), h('strong', {}, d.slice(8)), h('i', { class: qtd ? 'ponto' : 'ponto vazio' }));
  }));
  const lista = agendaDoDia(visiveis(), diaSel);
  const ativos = lista.filter((a) => ['Agendado', 'Confirmado'].includes(a.status));
  const previsto = ativos.reduce((s, a) => s + (a.valor || 0), 0);
  const [y, m, d] = diaSel.split('-').map(Number);
  const titulo = new Date(y, m - 1, d).toLocaleDateString('pt-BR', { weekday: 'long', day: 'numeric', month: 'long' });
  const nAmanha = aConfirmar(st.agendamentos, somarDias(hoje(), 1)).length;
  const ra = resumoAgenda(diaSel.slice(0, 7), st.agendamentos);
  const alternador = h('div', { class: 'alternador', role: 'group', 'aria-label': 'Modo de visualização' },
    h('button', { class: `sec pequeno ${modo === 'dia' ? 'ativo' : ''}`, 'aria-pressed': modo === 'dia', onclick: () => { modo = 'dia'; app.render(); } }, 'Dia'),
    h('button', { class: `sec pequeno ${modo === 'semana' ? 'ativo' : ''}`, 'aria-pressed': modo === 'semana', onclick: () => { modo = 'semana'; app.render(); } }, 'Semana'),
    profissionais().length > 0 && h('button', { id: 'btn-modo-equipe', class: `sec pequeno ${modo === 'equipe' ? 'ativo' : ''}`, 'aria-pressed': modo === 'equipe', onclick: () => { modo = 'equipe'; app.render(); } }, 'Equipe'),
    h('button', { id: 'btn-modo-mes', class: `sec pequeno ${modo === 'mes' ? 'ativo' : ''}`, 'aria-pressed': modo === 'mes', onclick: () => { modo = 'mes'; app.render(); } }, 'Mês'));
  const filtroProf = profissionais().length > 0 && h('label', { class: 'filtro-prof' }, 'Profissional ',
    h('select', { id: 'filtro-prof', onchange: (e) => { profSel = e.target.value; app.render(); } },
      h('option', { value: '' }, 'Todas'), profissionais().map((p) => h('option', { value: p.id, selected: p.id === profSel }, p.nome))));
  const nEspera = st.clientes.filter((c) => c.espera).length;
  const btEspera = moduloAtivo(st.regras, 'espera') && h('button', { id: 'btn-espera', class: 'sec pequeno', onclick: () => abrirEspera(abrirAgendamento) }, `Lista de espera${nEspera ? ` (${nEspera})` : ''}`);
  const btBloq = ehDona() && h('button', { id: 'btn-bloqueios', class: 'sec pequeno', onclick: gerenciarBloqueios }, 'Bloqueios');
  const topo = [alternador, filtroProf, btEspera, btBloq,
    nAmanha > 0 && h('button', { id: 'btn-confirmar-amanha', class: 'sec', onclick: confirmarAmanha }, icone('chat', 18), `Confirmar amanhã (${nAmanha})`)];
  const rodape = ra.faltas > 0 && h('p', { class: 'muted pequeno' }, `Faltas em ${diaSel.slice(5, 7)}/${diaSel.slice(0, 4)}: ${ra.faltas} (${Math.round(ra.taxaFalta * 100)}%) · ${fmtBRL(ra.valorPerdido)} que deixaram de entrar`);
  if (modo === 'mes') return h('div', { class: 'coluna' }, ...topo, vMes(), rodape);
  if (modo === 'equipe' && profissionais().length) return h('div', { class: 'coluna' }, ...topo.filter((x) => x !== filtroProf), vEquipe(), rodape);
  if (modo === 'semana') return h('div', { class: 'coluna' }, ...topo, vSemana(), rodape);
  return h('div', {},
    ...topo,
    h('div', { class: 'linha-form' },
      h('button', { class: 'sec pequeno', 'aria-label': 'Semana anterior', onclick: () => { deslocamento -= 7; app.render(); } }, icone('voltar', 16)),
      h('button', { class: 'sec pequeno cresce', onclick: () => { deslocamento = 0; diaSel = hoje(); app.render(); } }, 'Hoje'),
      h('button', { class: 'sec pequeno', 'aria-label': 'Próxima semana', onclick: () => { deslocamento += 7; app.render(); } }, icone('seta', 16)),
      h('button', { onclick: () => abrirAgendamento({ data: diaSel }) }, icone('mais_', 18), 'Horário')),
    faixa,
    h('h2', { class: 'titulo-dia' }, titulo),
    h('p', { class: 'muted pequeno' }, ativos.length ? `${ativos.length} ${ativos.length === 1 ? 'horário' : 'horários'}${previsto ? ` · previsto ${fmtBRL(previsto)}` : ''}` : 'Dia livre'),
    lista.length || bloqueiosDoDia(st.regras, diaSel).length ? h('ul', { class: 'lista' }, bloqueiosDoDia(st.regras, diaSel).map(linhaBloqueio), lista.map((a) => linhaAgendamento(a))) : h('div', { class: 'vazio' }, h('p', {}, 'Nada marcado para este dia.')),
    rodape);
}

/** Quando a cliente costuma voltar: média dos intervalos entre as visitas dela (entre 7 e 45 dias), ou o prazo de lembrete dos ajustes. */
export function diasParaRetorno(c) {
  const datas = st.atendimentos.filter((a) => a.clienteId === c.id && !a.premio).map((a) => a.data).sort();
  const gaps = datas.slice(1).map((d, i) => Math.round((new Date(d) - new Date(datas[i])) / 86400000)).filter((g) => g > 0);
  if (gaps.length) return Math.max(7, Math.min(45, Math.round(gaps.reduce((x, y) => x + y, 0) / gaps.length)));
  return st.regras.diasLembrar || 12;
}

/** Sugestão de data: base + intervalo da cliente, pulando o domingo. */
export function dataSugeridaRetorno(c, base) {
  let d = somarDias(base, diasParaRetorno(c));
  if (new Date(`${d}T12:00:00`).getDay() === 0) d = somarDias(d, 1);
  return d;
}

/** Depois de atender: oferece marcar o retorno já com o mesmo serviço, valor e horário. */
export function sugerirRetorno(c, { servico, valor, data, hora = '' }, extra = null) {
  if (proximoAgendamento(st.agendamentos, c.id, hoje())) return false;
  const dia = dataSugeridaRetorno(c, data);
  const nDias = diasParaRetorno(c);
  const dlg = janela('Agendar o retorno?', h('div', { class: 'campos' },
    h('p', {}, `${c.nome.split(' ')[0]} costuma voltar em cerca de ${nDias} dias. Que tal já deixar marcado?`),
    h('div', { class: 'cartao destaque-suave' }, h('strong', {}, fmtData(dia)), h('div', { class: 'muted' }, `${servico}${valor ? ` · ${fmtBRL(valor)}` : ''}`)),
    h('div', { class: 'acoes' },
      h('button', { id: 'btn-agendar-retorno', onclick: () => { dlg.close(); abrirAgendamento({ clienteId: c.id, data: dia, servico, valor, hora }); } }, icone('agenda', 18), 'Escolher horário'),
      h('button', { class: 'sec', onclick: () => dlg.close() }, 'Agora não'), extra)));
  return true;
}

/** Próximo horário do dia, com atalho para registrar o atendimento. */
export function cartaoAtenderAgora() {
  const d = new Date();
  const agora = d.getHours() * 60 + d.getMinutes();
  const ativos = agendaDoDia(st.agendamentos, hoje()).filter((a) => ['Agendado', 'Confirmado'].includes(a.status));
  const ag = ativos.find((a) => minutos(a.hora) + (a.duracao || 60) >= agora);
  if (!ag) return null;
  const c = clientePorId(ag.clienteId);
  const emCurso = minutos(ag.hora) <= agora;
  const falta = minutos(ag.hora) - agora;
  const quandoTxt = emCurso ? 'Em atendimento agora' : falta < 60 ? `Começa em ${falta} min` : `Hoje às ${ag.hora}`;
  const concluir = () => { app.preencher = { clienteId: ag.clienteId, servico: ag.servico, valor: ag.valor, data: ag.data, agendamentoId: ag.id, profissionalId: ag.profissionalId || '' }; app.ir('#/atender'); };
  return h('section', { class: 'cartao atender-agora', 'aria-label': 'Próximo atendimento' },
    h('span', { class: 'rotulo' }, quandoTxt),
    h('div', { class: 'aa-corpo' },
      h('div', { class: 'cresce' }, h('strong', { class: 'aa-nome' }, c?.nome || (ag.solicitante ? ag.solicitante.nome : 'Cliente')), h('span', { class: 'sub' }, `${ag.hora} · ${ag.servico}${nomeProf(ag.profissionalId) ? ` · ${nomeProf(ag.profissionalId)}` : ''}`)),
      c?.cuidados && h('span', { class: 'pilula alerta-cuidado' }, 'Tem cuidados'),
      h('button', { id: 'btn-atender-agora', onclick: concluir }, icone('mais_', 18), 'Atender agora')),
    c?.cuidados && h('p', { class: 'aviso-cuidado pequeno' }, h('strong', {}, 'Cuidados: '), c.cuidados));
}
