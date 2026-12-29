import { h, formulario, icone, copiar, aviso } from '../ui.js';
import * as db from '../db.js';
import * as sync from '../sync.js';
import { st, app, hoje, stats, credito, clientePorId, porNome, norm, linkCartao, linkEntrada, ehDona, carregar } from '../estado.js';
import {
  ORIGENS, fmtData, fmtBRL, kpisCliente, novoId, tokenSeguro, codigoQR, linkWhatsApp, mensagemRetorno, quando, proximoAgendamento, lerAniversario, fmtAniversario , linhaDoTempo , situacaoMimo } from '../domain.js';
import { qrSvg } from '../qr.js';
import { blocoFicha, fotosDa } from './ficha.js';
import { abrirAgendamento } from './agenda.js';
import { aceitaMensagens, pedidosAbertos, faltasDaCliente } from '../domain.js';
import { entrarNaEspera } from './espera.js';
import { abrirImportacao, abrirDuplicadas } from './importar.js';
import { pacoteAtivo, pacoteRestante, valorPorSessao, parseValor, somarDias, moduloAtivo, saldoPacote } from '../domain.js';
import { montarPacoteDadosCliente } from '../exportacao-cliente.js';

let busca = '';
let filtro = 'Todas';
let ordem = 'nome';
const ORDENS = [['nome', 'Nome'], ['gasto', 'Quem mais gastou'], ['recente', 'Visita recente'], ['antiga', 'Mais tempo sem vir']];
export const classeSituacao = { Ativa: 'ativa', Chamar: 'chamar', Sumida: 'sumida', Nova: '' };
export const kpi = (rotulo, valor, extra = '', negativo = false, dica = '') =>
  h('div', { class: `kpi ${extra}` }, h('div', { class: 'rotulo' }, rotulo), h('div', { class: `valor ${negativo ? 'neg' : ''}` }, valor), dica && h('span', { class: 'dica-kpi' }, dica));

export function abrirCliente(c) {
  const edicao = !!c;
  formulario({
    titulo: edicao ? 'Editar cliente' : 'Nova cliente',
    campos: [
      { nome: 'nome', rotulo: 'Nome e sobrenome', valor: c?.nome, obrigatorio: true },
      { nome: 'telefone', rotulo: 'WhatsApp (com DDD)', tipo: 'tel', valor: c?.telefone },
      { nome: 'origem', rotulo: 'Como conheceu', tipo: 'select', opcoes: ORIGENS, valor: c?.origem || ORIGENS[0] },
      { nome: 'indicadaPor', rotulo: 'Indicada por', tipo: 'select', opcoes: [{ valor: '', rotulo: 'Ninguém' }, ...st.clientes.filter((x) => x.id !== c?.id).sort(porNome).map((x) => ({ valor: x.id, rotulo: x.nome }))], valor: c?.indicadaPor || '' },
      ...(moduloAtivo(st.regras, 'aniversario') ? [{ nome: 'aniversario', rotulo: 'Aniversário (dia/mês, opcional)', valor: fmtAniversario(c?.aniversario), dica: 'Ex.: 23/05. Não pedimos o ano.' }] : []),
      { nome: 'cadastro', rotulo: 'Cadastro', tipo: 'data', valor: c?.cadastro || hoje() },
      { nome: 'obs', rotulo: 'Observações', tipo: 'area', valor: c?.obs },
      ...(c?.consentimento?.revogadoEm ? [] : [{ nome: 'autorizou', rotulo: 'Autorizou receber mensagens no WhatsApp', tipo: 'check', valor: !!c?.consentimento }]),
    ],
    aoSalvar: async (v) => {
      if (st.clientes.some((x) => norm(x.nome) === norm(v.nome) && x.id !== c?.id)) throw new Error('Já existe uma cliente com esse nome. Use nome e sobrenome.');
      const { autorizou, aniversario = c?.aniversario ? fmtAniversario(c.aniversario) : '', ...resto } = v;
      const niver = aniversario ? lerAniversario(aniversario) : '';
      if (aniversario && !niver) throw new Error('Aniversário inválido. Use dia/mês, por exemplo 23/05.');
      const obj = { ...(c || { id: novoId() }), ...resto };
      if (autorizou === true && !obj.consentimento) obj.consentimento = { em: new Date().toISOString(), canal: 'salao' };
      if (autorizou === false && obj.consentimento && !obj.consentimento.revogadoEm && obj.consentimento.canal === 'salao') delete obj.consentimento;
      obj.token ||= tokenSeguro(16);
      obj.ref ||= tokenSeguro(6);
      if (!obj.indicadaPor) delete obj.indicadaPor;
      if (niver) obj.aniversario = niver; else delete obj.aniversario;
      await db.salvar('clientes', obj);
      app.ir(`#/cliente/${obj.id}`);
    },
    aoExcluir: edicao && ehDona() ? async () => {
      const possuiHistoricoPacotes = (c.pacotes || []).length
        || st.contratosPacote.some((p) => p.clienteId === c.id)
        || st.consumosPacote.some((p) => p.clienteId === c.id)
        || st.estornosPacote.some((p) => p.clienteId === c.id);
      if (possuiHistoricoPacotes) {
        aviso('Esta cliente possui histórico de pacotes. A exclusão ficará bloqueada até existir um fluxo próprio de preservação e anonimização desse histórico.');
        return;
      }
      // Os dados pessoais somem do servidor. Os valores dos atendimentos ficam sem identificar a cliente, para o financeiro do salão não mudar.
      for (const a of st.atendimentos.filter((x) => x.clienteId === c.id)) await db.salvar('atendimentos', { ...a, clienteId: '', obs: '', comentario: '' });
      for (const a of st.agendamentos.filter((x) => x.clienteId === c.id)) await db.apagar('agendamentos', a.id);
      for (const v of st.vendas.filter((x) => x.clienteId === c.id)) { const { clienteId, ...resto } = v; await db.salvar('vendas', resto); }
      for (const x of st.clientes.filter((y) => y.indicadaPor === c.id)) { const { indicadaPor, ...resto } = x; await db.salvar('clientes', resto); }
      for (const f of fotosDa(c)) await db.apagar('fotos', f.id);
      await db.apagar('clientes', c.id);
      app.ir('#/clientes');
    } : null,
  });
}

export function cartaoFidelidade(c, s) {
  const N = st.regras.visitasPremio;
  const casas = Array.from({ length: N }, (_, i) => {
    const cheio = i < s.carimbosNoCartao;
    const ultimo = i === N - 1;
    return h('div', { class: `carimbo ${cheio ? (ultimo ? 'premio' : 'cheio') : ''}`, 'aria-label': cheio ? 'Carimbo' : 'Vazio' }, cheio ? icone(ultimo ? 'estrela' : 'ok', 20) : ultimo ? icone('estrela', 20) : i + 1);
  });
  const qr = h('div', { class: 'qr' });
  qr.innerHTML = qrSvg(codigoQR(c));
  return h('div', { class: 'fidelidade' },
    h('div', { class: 'topo-cartao' }, h('span', { class: 'marca' }, st.regras.salao), h('span', {}, `${s.carimbosNoCartao}/${N}`)),
    h('div', { class: 'carimbos', style: `grid-template-columns: repeat(${N <= 6 ? 3 : N <= 8 ? 4 : 5}, 1fr)` }, casas),
    h('div', { class: 'rodape-cartao' },
      h('div', {}, h('div', { class: 'nome-cartao' }, c.nome),
        h('div', { class: 'pequeno' }, `Prêmio: ${st.regras.premio}`),
        h('div', { class: 'pequeno' }, s.premioLiberado ? 'Prêmio liberado!' : `Faltam ${s.faltam} ${s.faltam === 1 ? 'visita' : 'visitas'}`)),
      qr));
}

export function vClientes() {
  const lista = h('ul', { class: 'lista grade grade-clientes' });
  const ordenar = h('select', { id: 'ordem-clientes', 'aria-label': 'Ordenar por', onchange: (e) => { ordem = e.target.value; preencher(); } }, ORDENS.map(([v, r]) => h('option', { value: v, selected: v === ordem }, r)));
  const FILTROS = ['Todas', 'Chamar', 'Sumida', 'Prêmio', 'Nova'];
  const chips = h('div', { class: 'chips', role: 'group', 'aria-label': 'Filtrar' });
  const preencher = () => {
    chips.replaceChildren(...FILTROS.map((f) => h('button', { class: `chip ${f === filtro ? 'ativo' : ''}`, onclick: () => { filtro = f; preencher(); } }, f)));
    const achadas = st.clientes.map((c) => ({ c, s: stats(c), k: kpisCliente(c, st.atendimentos, st.agendamentos, st.regras, hoje()) }))
      .filter(({ c, s }) => norm(c.nome).includes(norm(busca)) && (filtro === 'Todas' || (filtro === 'Prêmio' ? s.premioLiberado : s.situacao === filtro)))
      .sort((a, b) => (ordem === 'gasto' ? b.k.total - a.k.total : ordem === 'recente' ? (b.k.ultima || '').localeCompare(a.k.ultima || '') : ordem === 'antiga' ? (a.k.ultima || '9999').localeCompare(b.k.ultima || '9999') : 0) || porNome(a.c, b.c));
    lista.replaceChildren(...(achadas.length ? achadas.map(({ c, s, k }) => h('li', {}, h('a', { class: 'item', href: `#/cliente/${c.id}` },
      h('span', { class: 'avatar', 'aria-hidden': 'true' }, c.nome.trim()[0]?.toUpperCase()),
      h('div', { class: 'cresce' }, h('strong', {}, c.nome), h('span', { class: 'sub' }, s.visitas ? `${s.visitas} ${s.visitas === 1 ? 'visita' : 'visitas'} · última em ${fmtData(s.ultima)}` : 'Ainda sem visitas'),
        k.visitas > 0 && h('span', { class: 'mini-kpis' }, h('span', {}, 'Total ', h('b', {}, fmtBRL(k.total))), h('span', {}, 'Ticket ', h('b', {}, fmtBRL(k.ticket))), k.freq && h('span', {}, 'Volta a cada ', h('b', {}, `${k.freq} dias`)), k.atrasada && h('span', { class: 'neg' }, 'Atrasada'))),
      h('div', { class: 'direita' }, h('span', { class: `pilula ${s.premioLiberado ? 'premio' : classeSituacao[s.situacao]}` }, s.premioLiberado ? 'Prêmio' : s.situacao),
        h('span', { class: 'sub' }, s.premioLiberado ? '' : `faltam ${s.faltam}`))))) : [h('li', { class: 'vazio' }, st.clientes.length ? 'Nenhuma cliente com esse filtro.' : 'Nenhuma cliente cadastrada ainda.')]));
  };
  preencher();
  return h('div', {},
    h('div', { class: 'linha-form' },
      h('label', { class: 'cresce' }, 'Buscar', h('input', { type: 'search', value: busca, placeholder: 'Nome da cliente', oninput: (e) => { busca = e.target.value; preencher(); } })),
      h('label', {}, 'Ordenar', ordenar),
      h('button', { onclick: () => abrirCliente() }, icone('mais_', 18), 'Nova'),
      ehDona() && h('button', { class: 'sec', id: 'btn-importar', onclick: () => abrirImportacao() }, 'Importar'),
      ehDona() && h('button', { class: 'sec', id: 'btn-duplicadas', onclick: () => abrirDuplicadas() }, 'Duplicadas')),
    chips, lista);
}

function abrirAtendimentoEdicao(a) {
  import('./atender.js').then((m) => m.abrirEdicaoAtendimento(a));
}

export function vCliente(id) {
  const c = clientePorId(id);
  if (!c) return h('p', { class: 'vazio' }, 'Cliente não encontrada. ', h('a', { href: '#/clientes' }, 'Voltar'));
  const s = stats(c);
  const k = kpisCliente(c, st.atendimentos, st.agendamentos, st.regras, hoje());
  const cr = credito(c);
  const parou = !aceitaMensagens(c);
  const linkRetorno = !parou && linkWhatsApp(c.telefone, mensagemRetorno(c, s, st.regras));
  const linkEnviarCartao = !parou && c.token && linkWhatsApp(c.telefone, `Oi ${c.nome.split(' ')[0]}! Este é o seu cartão fidelidade do ${st.regras.salao}: ${linkCartao(c)}`);
  const prox = proximoAgendamento(st.agendamentos, c.id, hoje());
  const indicadas = st.clientes.filter((x) => x.indicadaPor === c.id);
  const indicadora = c.indicadaPor && clientePorId(c.indicadaPor);
  return h('div', { class: 'coluna' },
    h('a', { class: 'voltar', href: '#/clientes' }, icone('voltar', 18), 'Clientes'),
    cartaoFidelidade(c, s),
    blocoPacotes(c),
    h('div', { class: 'acoes' },
      h('button', { onclick: () => { app.preencher = { clienteId: c.id }; app.ir('#/atender'); } }, icone('ok', 18), 'Atendimento'),
      h('button', { class: 'sec', onclick: () => abrirAgendamento({ clienteId: c.id }) }, icone('agenda', 18), 'Agendar'),
      moduloAtivo(st.regras, 'pacotes') && h('button', { id: 'btn-vender-pacote', class: 'sec', onclick: () => venderPacote(c) }, icone('caixa', 18), 'Vender pacote'),
      moduloAtivo(st.regras, 'espera') && h('button', { class: 'sec', onclick: () => entrarNaEspera(c.id, () => app.render()) }, icone('relogio', 18), c.espera ? 'Na lista de espera' : 'Lista de espera'),
      linkRetorno && h('a', { class: 'botao sec', href: linkRetorno, target: '_blank', rel: 'noopener' }, icone('chat', 18), 'WhatsApp'),
      h('button', { class: 'sec', onclick: () => abrirCliente(c) }, 'Editar')),
    (c.bloqueioOnline || faltasDaCliente(c.id, st.agendamentos) >= 3) && h('div', { class: `cartao ${c.bloqueioOnline ? 'item-alerta' : 'destaque-suave'}`, id: 'bloco-bloqueio' },
      h('strong', {}, c.bloqueioOnline ? 'Bloqueada para pedir horário pelo link' : `${faltasDaCliente(c.id, st.agendamentos)} faltas registradas`),
      h('p', { class: 'muted pequeno' }, c.bloqueioOnline ? 'Ela não consegue pedir horário pelo link do salão (você ainda pode agendar para ela). Fale com ela pelo WhatsApp.' : 'Se quiser, bloqueie os pedidos dela pelo link do salão.'),
      ehDona() && h('button', { class: 'sec pequeno', id: 'btn-bloqueio', onclick: async () => { const novo = { ...c }; if (c.bloqueioOnline) delete novo.bloqueioOnline; else novo.bloqueioOnline = { em: new Date().toISOString() }; await db.salvar('clientes', novo); const i = st.clientes.findIndex((x) => x.id === c.id); if (i >= 0) st.clientes[i] = novo; app.render(); } }, c.bloqueioOnline ? 'Liberar pedidos pelo link' : 'Bloquear pedidos pelo link')),
    !c.consentimento && h('div', { class: 'cartao item-alerta', id: 'aviso-importada' }, h('strong', {}, c.importada ? 'Contato importado: ainda sem autorização' : 'Sem autorização registrada para mensagens'), h('p', { class: 'muted pequeno' }, 'O app não monta lembretes nem promoções para ela até você registrar que ela autorizou. Quando ela concordar, marque abaixo.'),
      h('button', { class: 'sec pequeno', id: 'btn-autorizou', onclick: async () => { const novo = { ...c, consentimento: { em: new Date().toISOString(), canal: 'salao' } }; delete novo.importada; await db.salvar('clientes', novo); const i = st.clientes.findIndex((x) => x.id === c.id); if (i >= 0) st.clientes[i] = novo; app.render(); } }, 'Ela autorizou receber mensagens')),
    parou && c.consentimento?.revogadoEm && h('div', { class: 'cartao item-alerta' }, h('strong', {}, 'Pediu para não receber mensagens'), h('p', { class: 'muted pequeno' }, 'Não envie lembretes nem promoções por WhatsApp para esta cliente. Ela some da lista de retornos.')),
    ...pedidosAbertos(c).map((p) => pedidoTitular(c, p)),
    prox && h('div', { class: 'cartao destaque-suave' }, h('strong', {}, 'Próximo horário'), h('div', {}, `${prox.servico} · ${quando(prox, hoje())}`)),
    h('div', { class: 'kpis kpis-cliente' },
      kpi('Visitas', k.visitas), kpi('Total gasto', fmtBRL(k.total), '', false, `${fmtBRL(k.ultimos12m)} nos últimos 12 meses`),
      kpi('Ticket médio', k.ticket == null ? '—' : fmtBRL(k.ticket)), kpi('Volta a cada', k.freq ? `${k.freq} dias` : '—', '', false, k.freq ? 'média entre as visitas' : 'precisa de 2 visitas'),
      kpi('Última visita', k.ultima ? fmtData(k.ultima) : '—', '', false, k.diasSemVir == null ? '' : `há ${k.diasSemVir} ${k.diasSemVir === 1 ? 'dia' : 'dias'}`),
      kpi('Volta prevista', k.previsao ? fmtData(k.previsao) : '—', '', k.atrasada, k.atrasada ? 'já passou do prazo' : ''),
      kpi('Prefere', k.servicoFavorito || '—', '', false, k.diaFavorito ? `dia preferido: ${k.diaFavorito}` : ''),
      kpi('Faltas', k.faltas, '', k.faltas >= 2, k.taxaFalta != null ? `${Math.round(k.taxaFalta * 100)}% dos horários` : ''),
      !moduloAtivo(st.regras, 'avaliacao') ? null : kpi('Avaliação', k.nota ? `★ ${String(k.nota.media).replace('.', ',')}` : '—', '', k.nota != null && k.nota.media < 3, k.nota ? `${k.nota.qtd} ${k.nota.qtd === 1 ? 'nota' : 'notas'}` : 'sem notas ainda'),
      kpi('Crédito', fmtBRL(cr.saldo))),
    (cr.cashback > 0 || cr.bonus > 0 || cr.usado > 0) && h('p', { class: 'muted pequeno' }, `Crédito: ${fmtBRL(cr.cashback)} de cashback + ${fmtBRL(cr.bonus)} de ${cr.indicadas} ${cr.indicadas === 1 ? 'indicação' : 'indicações'} − ${fmtBRL(cr.usado)} já usados.`),
    h('div', { class: 'cartao' },
      h('h3', {}, 'Cartão da cliente'),
      h('p', { class: 'muted pequeno' }, 'A cliente vê os carimbos no próprio celular, sem instalar nada.'),
      h('div', { class: 'acoes' },
        linkEnviarCartao ? h('a', { class: 'botao', href: linkEnviarCartao, target: '_blank', rel: 'noopener' }, icone('chat', 18), 'Enviar por WhatsApp') : null,
        h('button', { class: 'sec', onclick: () => copiar(linkCartao(c)) }, icone('copiar', 18), 'Copiar link'),
        h('button', { class: 'sec', onclick: () => copiar(linkEntrada(c.ref), 'Link de indicação copiado') }, icone('presente', 18), 'Link de indicação'))),
    h('p', { class: 'muted pequeno' }, [c.telefone, c.origem && `Veio por: ${c.origem}`, indicadora && `Indicada por ${indicadora.nome}`, indicadas.length && `Indicou ${indicadas.length}`, c.cadastro && `Cadastro: ${fmtData(c.cadastro)}`, c.consentimento && !parou && `Aceitou mensagens (${fmtData(c.consentimento.em.slice(0, 10))})`].filter(Boolean).join(' · ')),
    blocoFicha(c),
    c.obs && h('p', {}, c.obs),
    ehDona() && h('div', { class: 'acoes' }, h('button', { class: 'sec pequeno', onclick: () => exportarCliente(c) }, 'Exportar dados desta cliente')),
    blocoMimo(c),
    blocoLinhaDoTempo(c),
    h('h2', {}, 'Histórico'),
    s.historico.length
      ? h('ul', { class: 'lista' }, s.historico.map((a) => h('li', {}, h('button', { class: 'item item-botao', onclick: () => abrirAtendimentoEdicao(a) },
        h('div', { class: 'cresce' }, h('strong', {}, a.servico), h('span', { class: 'sub' }, `${fmtData(a.data)} · ${a.pagamento}${a.premio ? ' · prêmio' : ''}${a.creditoUsado ? ` · crédito ${fmtBRL(a.creditoUsado)}` : ''}${a.nota ? ` · ★ ${a.nota}` : ''}`), a.comentario && h('span', { class: 'sub' }, `“${a.comentario}”`)),
        h('strong', {}, fmtBRL(a.valor))))))
      : h('p', { class: 'muted' }, 'Sem atendimentos ainda.'));
}

function venderPacote(c) {
  formulario({
    titulo: `Vender pacote para ${c.nome.split(' ')[0]}`,
    campos: [
      { nome: 'nome', rotulo: 'Nome do pacote', valor: 'Manutenção mensal', obrigatorio: true },
      { nome: 'total', rotulo: 'Quantidade de sessões', tipo: 'select', opcoes: ['4', '6'], valor: '4', obrigatorio: true },
      { nome: 'preco', rotulo: 'Preço do pacote (R$)', tipo: 'valor', obrigatorio: true },
      { nome: 'validadeDias', rotulo: 'Validade (dias)', tipo: 'num', valor: '30', dica: 'Pacotes mensais novos têm 30 dias corridos.' },
    ],
    aoSalvar: async (v) => {
      const total = Math.floor(Number(v.total)), preco = parseValor(v.preco), dias = Math.floor(Number(v.validadeDias));
      if (![4, 6].includes(total)) throw new Error('Pacotes novos devem ter 4 ou 6 sessões.');
      if (Number.isNaN(preco) || preco <= 0) throw new Error('Informe o preço do pacote.');
      if (dias !== 30) throw new Error('Pacotes novos devem vencer em 30 dias corridos.');
      const agora = new Date();
      const contratadoEm = agora.toISOString();
      const validadeEm = new Date(agora.getTime() + 30 * 86400_000).toISOString();
      const p = { id: novoId(), nome: v.nome.trim().slice(0, 60), total, usadas: 0, preco, comprado: hoje(), validade: somarDias(hoje(), dias), contratadoEm, validadeEm };
      const contrato = {
        id: `contrato-legado-${p.id}`, clienteId: c.id, nome: p.nome, total, usadas: 0, preco,
        contratadoEm, validade: validadeEm.slice(0, 10), validadeEm,
        regraValidadeDias: 30, estadoRenovacao: 'ainda_nao_consultada', migradoDe: p.id,
        procedimentos: ['livre'], criadoPor: st.conta?.nome || st.conta?.email || 'Dona',
      };
      // A venda cria duas representações compatíveis do mesmo pacote.
      // Grave ambas atomicamente para nunca deixar pacote legado sem contrato (ou vice-versa).
      const [clienteSalvo, contratoSalvo] = await db.salvarLote([
        { loja: 'clientes', obj: { ...c, pacotes: [...(c.pacotes || []), p] } },
        { loja: 'contratosPacote', obj: contrato },
      ]);
      // Atualize também o estado em memória: a tela de Atendimento pode ser aberta
      // sem recarregar o app e precisa enxergar o vínculo migradoDe imediatamente.
      const indiceCliente = st.clientes.findIndex((x) => x.id === clienteSalvo.id);
      if (indiceCliente >= 0) st.clientes[indiceCliente] = clienteSalvo;
      else st.clientes.push(clienteSalvo);
      st.contratosPacote = [...st.contratosPacote.filter((x) => x.id !== contratoSalvo.id), contratoSalvo];
      app.render();
    },
  });
}

function abrirIntencaoRenovacao(pacote) {
  formulario({
    titulo: 'Intenção de renovação',
    campos: [
      { nome: 'estado', rotulo: 'Estado', tipo: 'select', opcoes: ['ainda_nao_consultada', 'vai_renovar', 'nao_vai_renovar', 'pensando', 'renovacao_realizada'], valor: pacote.estadoRenovacao || 'ainda_nao_consultada', obrigatorio: true },
      { nome: 'observacao', rotulo: 'Observação', tipo: 'area' },
    ],
    aoSalvar: async (v) => {
      const novo = { ...pacote, estadoRenovacao: v.estado };
      await db.salvar('contratosPacote', novo);
      await db.salvar('intencoesRenovacao', {
        id: novoId(), clienteId: pacote.clienteId, pacoteId: pacote.id,
        estado: v.estado, observacao: (v.observacao || '').trim(),
        responsavel: st.conta?.nome || st.conta?.email || 'Dona',
        registradoEm: new Date().toISOString(),
      });
      app.render();
    },
  });
}

function decidirPacoteVencido(pacote, tipo) {
  formulario({
    titulo: tipo === 'estender' ? 'Estender pacote vencido' : 'Encerrar pacote com perda',
    campos: [
      ...(tipo === 'estender' ? [{ nome: 'novaValidade', rotulo: 'Nova validade', tipo: 'data', obrigatorio: true }] : []),
      { nome: 'motivo', rotulo: 'Motivo', tipo: 'area', obrigatorio: true },
    ],
    aoSalvar: async (v) => {
      if (!v.motivo?.trim()) throw new Error('Informe o motivo.');
      if (tipo === 'estender' && !v.novaValidade) throw new Error('Informe a nova validade.');
      const novo = {
        ...pacote,
        ...(tipo === 'estender' ? {
          validadeAnterior: pacote.validadeEm || pacote.validade,
          validadeEm: `${v.novaValidade}T23:59:59.000Z`,
          validade: v.novaValidade,
          estadoVencimento: 'estendido',
        } : { estadoVencimento: 'encerrado_com_perda', perdaRegistradaEm: new Date().toISOString() }),
        decisaoVencimento: {
          tipo, motivo: v.motivo.trim(),
          responsavel: st.conta?.nome || st.conta?.email || 'Dona',
          decididoEm: new Date().toISOString(),
        },
      };
      await db.salvar('contratosPacote', novo);
      app.render();
    },
  });
}

function abrirEstornoConsumo(consumo, pacote) {
  if (!ehDona()) { aviso('Só a dona pode corrigir consumo de pacote.'); return; }
  if (st.estornosPacote.some((e) => e.consumoId === consumo.id)) { aviso('Este consumo já possui uma correção registrada ou pendente.'); return; }
  formulario({
    titulo: 'Corrigir consumo de pacote',
    campos: [
      { nome: 'motivo', rotulo: 'Motivo da correção', tipo: 'area', obrigatorio: true, dica: 'Explique por que esta sessão foi consumida incorretamente.' },
    ],
    aoSalvar: async (v) => {
      const motivo = String(v.motivo || '').trim();
      if (motivo.length < 3) throw new Error('Informe um motivo com pelo menos 3 caracteres.');
      if (!confirm('Confirma devolver uma sessão ao saldo histórico deste pacote? O atendimento e o financeiro não serão alterados.')) return;
      const novo = {
        id: novoId(),
        consumoId: consumo.id,
        pacoteId: pacote.id,
        clienteId: pacote.clienteId,
        motivo,
        registradoEm: new Date().toISOString(),
        responsavel: st.conta?.nome || st.conta?.email || 'Dona',
      };
      await db.salvar('estornosPacote', novo);
      await sync.sincronizar();
      await carregar();
      app.render();
      const salvo = st.estornosPacote.find((e) => e.consumoId === consumo.id);
      if (salvo?.sujo === 1) {
        const detalhe = sync.detalheConflitoSync();
        const rejeitado = sync.foiRejeitado('estornosPacote', salvo.id);
        aviso(rejeitado
          ? `O servidor rejeitou esta correção. Ela continua pendente neste aparelho. ${detalhe}`
          : 'Correção salva neste aparelho, mas ainda aguarda confirmação do servidor. O saldo confirmado não foi alterado.');
      } else {
        aviso('Sessão devolvida ao saldo do pacote. Atendimento e financeiro permaneceram intactos.');
      }
    },
  });
}

function blocoPacotes(c) {
  const lista = c.pacotes || [];
  const contratos = st.contratosPacote.filter((p) => p.clienteId === c.id);
  if (!lista.length && !contratos.length) return null;
  return h('section', { class: 'cartao coluna', id: 'pacotes-cliente' }, h('h3', {}, 'Pacotes'),
    h('ul', { class: 'lista' }, [...lista.filter((p) => !contratos.some((x) => x.migradoDe === p.id)).slice().reverse().map((p) => {
      const ativo = pacoteAtivo(p, hoje());
      const rest = pacoteRestante(p);
      const contratoMigrado = st.contratosPacote.some((x) => x.clienteId === c.id && x.migradoDe === p.id);
      const podeRemover = !(Number(p.usadas) > 0) && !contratoMigrado;
      return h('li', { class: 'item' },
        h('div', { class: 'cresce' }, h('strong', {}, p.nome), h('span', { class: 'sub' }, `${p.usadas || 0} de ${p.total} usadas · ${fmtBRL(p.preco)} (${fmtBRL(valorPorSessao(p))} por sessão)`),
          h('span', { class: 'sub' }, ativo ? `Vale até ${fmtData(p.validade)}` : rest ? `Venceu em ${fmtData(p.validade)} com ${rest} ${rest === 1 ? 'sessão' : 'sessões'} sobrando` : 'Concluído')),
        ehDona() && (podeRemover
          ? h('button', { class: 'perigo pequeno', onclick: async () => { if (confirm(`Remover o pacote "${p.nome}"? Os atendimentos já feitos continuam.`)) { await db.salvar('clientes', { ...c, pacotes: lista.filter((x) => x.id !== p.id) }); app.render(); } } }, 'Remover')
          : h('span', { class: 'sub' }, 'Remoção bloqueada para preservar o histórico de sessões.')));
    }), ...contratos.slice().reverse().map((p) => {
      const consumos = st.consumosPacote.filter((x) => x.pacoteId === p.id).slice().sort((a, b) => String(b.data || b.registradoEm || '').localeCompare(String(a.data || a.registradoEm || '')));
      const consumidos = (Number(p.usadasMigradas) || 0) + consumos.length;
      const estornosConfirmados = new Set(st.estornosPacote.filter((x) => x.pacoteId === p.id && x.sujo !== 1).map((x) => x.consumoId)).size;
      const consumidosLiquidos = Math.max(0, consumidos - estornosConfirmados);
      const rest = saldoPacote(p, st.consumosPacote, st.estornosPacote);
      const validade = p.validadeEm || p.validade || '';
      const vencido = !!validade && String(validade).slice(0, 10) < hoje();
      const historico = h('div', { class: 'coluna' },
        h('strong', {}, 'Histórico de sessões'),
        consumos.length ? h('ul', { class: 'lista' }, consumos.map((consumo) => {
          const estorno = st.estornosPacote.find((x) => x.consumoId === consumo.id);
          const atendimento = st.atendimentos.find((x) => x.id === consumo.atendimentoId);
          const agendamento = st.agendamentos.find((x) => x.id === consumo.agendamentoId);
          const data = consumo.data || consumo.registradoEm?.slice(0, 10);
          const descricao = consumo.tipo === 'falta_decidida'
            ? `Falta decidida pela dona${agendamento?.data ? ` · ${fmtData(agendamento.data)}` : ''}`
            : `Atendimento · ${atendimento?.servico || 'Atendimento concluído'}`;
          const situacao = !estorno ? 'Consumida' : estorno.sujo === 1
            ? (sync.foiRejeitado('estornosPacote', estorno.id) ? 'Correção rejeitada — pendente de resolução' : 'Correção pendente de confirmação')
            : 'Estornada';
          return h('li', { class: 'item' },
            h('div', { class: 'cresce' },
              h('strong', {}, data ? fmtData(String(data).slice(0, 10)) : 'Data não informada'),
              h('span', { class: 'sub' }, descricao),
              h('span', { class: 'sub' }, situacao),
              estorno && h('span', { class: 'sub' }, `Motivo: ${estorno.motivo || 'Não informado'}`),
              estorno && h('span', { class: 'sub' }, `Correção: ${estorno.registradoEm ? fmtData(estorno.registradoEm.slice(0, 10)) : 'aguardando servidor'} · ${estorno.responsavel || 'Responsável autenticado pelo servidor'}`)),
            !estorno && ehDona() && h('button', { class: 'sec pequeno', onclick: () => abrirEstornoConsumo(consumo, p) }, 'Corrigir consumo'),
            estorno?.sujo === 1 && sync.foiRejeitado('estornosPacote', estorno.id) && ehDona() && h('button', {
              class: 'perigo pequeno',
              onclick: async () => {
                if (!confirm('Descartar esta correção rejeitada somente deste aparelho? O consumo original será mantido.')) return;
                await db.descartarPendente('estornosPacote', estorno.id);
                // Reconsulta o histórico remoto: a revisão pode já ter avançado quando o servidor recusou o ID local duplicado.
                await db.gravarMeta('rev', 0);
                await sync.sincronizar();
                await carregar();
                app.render();
                aviso('Correção rejeitada descartada deste aparelho. O histórico confirmado foi atualizado.');
              },
            }, 'Descartar correção rejeitada'));
        })) : h('span', { class: 'sub' }, 'Nenhum consumo individual registrado.'),
        Number(p.usadasMigradas) > 0 && h('span', { class: 'sub' }, `${p.usadasMigradas} sessão(ões) migrada(s) sem identificação individual; não podem receber estorno individual.`));
      return h('li', { class: 'item', id: `pacote-${p.id}` },
        h('div', { class: 'cresce' },
          h('strong', {}, p.nome),
          h('span', { class: 'sub' }, `${consumidosLiquidos} de ${p.total} usadas · ${rest} restantes · ${fmtBRL(p.preco)}`),
          h('span', { class: 'sub' }, vencido && rest > 0 ? `Vencido com ${rest} sessões; aguardando decisão da dona` : `Vale até ${fmtData(validade.slice(0, 10))}`),
          ehDona() && h('span', { class: 'sub' }, `Renovação: ${p.estadoRenovacao || 'ainda_nao_consultada'}`)),
        historico,
        h('div', { class: 'duplo' },
          ehDona() && h('button', { class: 'sec pequeno', onclick: () => abrirIntencaoRenovacao(p) }, 'Renovação'),
          ehDona() && vencido && rest > 0 && h('button', { class: 'sec pequeno', onclick: () => decidirPacoteVencido(p, 'estender') }, 'Estender'),
          ehDona() && vencido && rest > 0 && h('button', { class: 'perigo pequeno', onclick: () => decidirPacoteVencido(p, 'encerrar') }, 'Perda')));
    })]));
}
const ROTULO_PEDIDO = { acesso: 'quer uma cópia dos dados dela', correcao: 'pediu para corrigir os dados', exclusao: 'pediu para excluir os dados dela', outro: 'enviou um pedido sobre os dados' };

/** Aviso de pedido da titular (LGPD): o salão tem até 15 dias para responder. */
export function pedidoTitular(c, p) {
  const dias = Math.max(0, Math.floor((Date.now() - new Date(p.em).getTime()) / 86400000));
  return h('div', { class: 'cartao item-alerta pedido' },
    h('strong', {}, `${c.nome} ${ROTULO_PEDIDO[p.tipo] || ROTULO_PEDIDO.outro}`),
    h('p', { class: 'muted pequeno' }, `Pedido há ${dias === 0 ? 'menos de 1 dia' : `${dias} dia${dias > 1 ? 's' : ''}`}. O prazo para responder é de 15 dias.${p.msg ? ` Ela escreveu: “${p.msg}”` : ''}`),
    p.tipo === 'acesso' && h('p', { class: 'muted pequeno' }, 'A cópia é gerada neste aparelho e inclui ficha, histórico, preferências, cuidados informados e fotos. Confirme a sincronização antes de baixar e entregue por um canal em que a identidade da cliente tenha sido verificada. O link do cartão não serve para comprovar identidade.'),
    ehDona() && h('div', { class: 'acoes' },
      p.tipo === 'acesso' && h('button', { class: 'sec pequeno', onclick: () => exportarCliente(c) }, 'Baixar os dados dela'),
      p.tipo === 'correcao' && h('button', { class: 'sec pequeno', onclick: () => abrirCliente(c) }, 'Corrigir dados'),
      p.tipo === 'exclusao' && h('button', { class: 'perigo pequeno', onclick: () => abrirCliente(c) }, 'Abrir para excluir'),
      h('button', { class: 'pequeno', onclick: async () => { if (!confirm('Confirma que a cliente já recebeu a resposta ou os dados pelo canal verificado?')) return; await db.salvar('clientes', { ...c, pedidos: c.pedidos.map((x) => (x.id === p.id ? { ...x, atendidoEm: new Date().toISOString() } : x)) }); app.render(); } }, 'Marcar como respondido')));
}

export async function exportarCliente(c) {
  if (!navigator.onLine) { aviso('Conecte à internet para sincronizar os dados antes de gerar a cópia.'); return; }
  await sync.sincronizar();
  if (sync.estadoSync() !== 'ok') { aviso('Não foi possível confirmar a sincronização. Resolva as pendências e tente novamente.'); return; }
  if ((await db.pendentes()).length) { aviso('Ainda existem alterações pendentes de sincronização. Tente novamente após resolvê-las.'); return; }
  await carregar();
  const atual = st.clientes.find((x) => x.id === c.id);
  if (!atual) { aviso('A cliente não está mais disponível neste cadastro.'); return; }
  c = atual;
  const pacote = montarPacoteDadosCliente({
    cliente: c,
    atendimentos: st.atendimentos.filter((a) => a.clienteId === c.id),
    agendamentos: st.agendamentos.filter((a) => a.clienteId === c.id),
    vendas: st.vendas.filter((v) => v.clienteId === c.id),
    fotos: fotosDa(c),
    contratosPacote: st.contratosPacote,
    consumosPacote: st.consumosPacote,
    intencoesRenovacao: st.intencoesRenovacao,
  });
  const a = h('a', { href: URL.createObjectURL(new Blob([JSON.stringify(pacote, null, 2)], { type: 'application/json' })), download: `dados-${c.nome.split(' ')[0].toLowerCase()}.json` });
  document.body.append(a); a.click(); a.remove();
}

const ICONE_TEMPO = { atendimento: '✂️', recebido: '💰', cancelado: '✖️', faltou: '⚠️', agendado: '📅', foto: '📷', cadastro: '⭐' };
function blocoLinhaDoTempo(c) {
  const ev = linhaDoTempo(c, { atendimentos: st.atendimentos, agendamentos: st.agendamentos, fotos: st.fotos || [] });
  if (ev.length < 2) return null;
  return h('details', { class: 'cartao', id: 'linha-tempo' },
    h('summary', {}, `Linha do tempo (${ev.length})`),
    h('ol', { class: 'lista tempo' }, ev.slice(0, 60).map((e) => h('li', { class: 'item' },
      h('span', { 'aria-hidden': 'true' }, ICONE_TEMPO[e.tipo] || '•'),
      h('div', { class: 'cresce' }, h('strong', {}, e.titulo), h('span', { class: 'sub' }, fmtData(e.data))),
      e.valor ? h('span', {}, fmtBRL(e.valor)) : null))),
    ev.length > 60 ? h('p', { class: 'muted pequeno' }, `Mostrando os 60 mais recentes de ${ev.length}.`) : null);
}

function blocoMimo(c) {
  if (!moduloAtivo(st.regras, 'aniversario')) return null;
  const m = situacaoMimo(c, hoje());
  if (!m) return null;
  const ate = fmtData(m.ate);
  return h('div', { class: 'cartao', id: 'bloco-mimo' },
    h('h3', {}, '🎂 Mimo de aniversário'),
    m.estado === 'usado'
      ? h('p', { class: 'muted pequeno' }, `Já usado em ${fmtData(m.usadoEm)}.`)
      : h('p', { class: 'pequeno' }, `${st.regras.mimoAniversario || 'Mimo do mês'} · vale até ${ate}.`),
    ehDona() && h('div', { class: 'acoes' }, m.estado === 'usado'
      ? h('button', { class: 'sec pequeno', onclick: async () => { const { mimoUsadoEm, ...r } = c; await db.salvar('clientes', r); app.render(); } }, 'Desfazer')
      : h('button', { class: 'sec pequeno', id: 'btn-mimo-usado', onclick: async () => { await db.salvar('clientes', { ...c, mimoUsadoEm: hoje() }); app.render(); } }, 'Marcar como usado')));
}
