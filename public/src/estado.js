// Estado do app em memória e atalhos usados por todas as telas.
import * as db from './db.js';
import { fixasParaLancar, REGRAS_PADRAO, hojeISO, somarDias, statsCliente, saldoCredito, statusPresente, aceitaMensagens, pedidosAbertos, estoqueBaixo, resumoAgenda, aConfirmar, projecaoReceita, diasEntre, aniversariantes, pacotesAtencao, moduloAtivo, tokenSeguro, aReceber, totalAReceber, diasEntre as diasEntreDatas, fmtData as fmtDataCurta, migrarPacoteLegado } from './domain.js';

export const st = {
  conta: null,
  clientes: [], atendimentos: [], gastos: [], agendamentos: [], presentes: [], produtos: [], fotos: [], vendas: [], recebimentos: [], estornos: [],
  contratosPacote: [], consumosPacote: [], estornosPacote: [], intencoesRenovacao: [],
  regras: { ...REGRAS_PADRAO },
};

/** Ponte com o roteador (preenchida em app.js) para as telas poderem navegar sem importar umas às outras. */
export const app = { render() {}, ir(hash) { location.hash = hash; }, preencher: null };

export async function carregar() {
  const [clientes, atendimentos, gastos, agendamentos, presentes, config, produtos, fotos, vendas, recebimentos, estornos, contratosPacote, consumosPacote, estornosPacote, intencoesRenovacao] = await Promise.all(
    ['clientes', 'atendimentos', 'gastos', 'agendamentos', 'presentes', 'config', 'produtos', 'fotos', 'vendas', 'recebimentos', 'estornos', 'contratosPacote', 'consumosPacote', 'estornosPacote', 'intencoesRenovacao'].map(db.listar),
  );
  Object.assign(st, { clientes, atendimentos, gastos, agendamentos, presentes, produtos, fotos, vendas, recebimentos, estornos, contratosPacote, consumosPacote, estornosPacote, intencoesRenovacao });
  st.regras = { ...REGRAS_PADRAO, salao: st.conta?.salao || REGRAS_PADRAO.salao, ...config.find((c) => c.id === 'regras') };
  for (const cliente of st.clientes) {
    for (const legado of cliente.pacotes || []) {
      const id = `contrato-legado-${legado.id}`;
      if (!st.contratosPacote.some((p) => p.id === id || (p.clienteId === cliente.id && p.migradoDe === legado.id))) {
        const contrato = migrarPacoteLegado(legado, cliente.id);
        await db.criarAutomatico('contratosPacote', contrato);
        st.contratosPacote.push(contrato);
      }
    }
  }
  if (st.conta && ehDona()) await lancarFixas();
}

/** Lança as despesas fixas do mês (uma vez cada), sem sobrescrever um lançamento que já exista. */
async function lancarFixas() {
  const pend = fixasParaLancar(st.regras.fixas, hojeISO());
  if (!pend.length) return;
  for (const { gasto } of pend) {
    const novo = await db.criarAutomatico('gastos', gasto);
    if (novo) st.gastos.push(novo);
  }
}

export const hoje = () => hojeISO();
export const stats = (c) => statsCliente(c, st.atendimentos, st.regras, hoje());
export const credito = (c) => saldoCredito(c, st.clientes, st.atendimentos, st.regras);
export const statusGift = (g) => statusPresente(g, st.atendimentos, hoje());
export const clientePorId = (id) => st.clientes.find((c) => c.id === id);
export const porNome = (a, b) => a.nome.localeCompare(b.nome, 'pt-BR');
export const norm = (s) => String(s || '').normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase();
export const pct = (v) => (v == null ? '—' : `${Math.round(v * 100)}%`);

export const linkEntrada = (ref) => `${location.origin}/entrar/${st.conta.slug}${ref ? `?i=${ref}` : ''}`;
export const linkCartao = (c) => `${location.origin}/c/${c.token}`;
export const linkPresente = (g) => `${location.origin}/g/${g.token}`;

/** Pendências de retorno: quem está com prêmio, quem chamar e quem sumiu. */
export function pendentesRetorno() {
  const todas = st.clientes.filter(aceitaMensagens).map((c) => ({ c, s: stats(c) })).sort((a, b) => (b.s.dias ?? 0) - (a.s.dias ?? 0));
  return {
    premios: todas.filter((x) => x.s.premioLiberado),
    chamar: todas.filter((x) => x.s.situacao === 'Chamar' && !x.s.premioLiberado),
    sumidas: todas.filter((x) => x.s.situacao === 'Sumida' && !x.s.premioLiberado),
  };
}

/** Pedidos de clientes (acesso, correção, exclusão) que o salão ainda não respondeu. */
export function pedidosPendentes() {
  return st.clientes.flatMap((c) => pedidosAbertos(c).map((p) => ({ c, p }))).sort((a, b) => a.p.em.localeCompare(b.p.em));
}

/** Funcionárias têm acesso limitado: sem financeiro, sem excluir, sem ajustes. */
export const ehDona = () => st.conta?.papel !== 'funcionaria';

/**
 * Central de alertas, do mais urgente ao mais tranquilo. Cores: urgente (vermelho), aviso (âmbar), info (azul), ok (verde).
 * A funcionária só vê o que é do dia a dia: sem financeiro, estoque ou privacidade.
 */
export function alertasSalao() {
  const lista = [];
  const dona = ehDona();
  const h = hoje();
  const ym = h.slice(0, 7);
  const add = (nivel, titulo, sub, href, icone) => lista.push({ nivel, titulo, sub, href, icone });
  const n = (x, um, varios) => `${x} ${x === 1 ? um : varios}`;

  const pedidosH = st.agendamentos.filter((a) => a.status === 'Solicitado').length;
  if (pedidosH) add('aviso', n(pedidosH, 'pedido de horário', 'pedidos de horário'), 'Clientes pediram pelo link do salão. Aprove ou recuse.', '#/agenda', 'agenda');
  const doLink = st.agendamentos.filter((a) => a.data >= h && (a.canceladoPor === 'cliente' && a.canceladoEm > Date.now() - 3 * 864e5 || a.remarcadoPor === 'cliente' && a.remarcadoEm > Date.now() - 3 * 864e5));
  if (doLink.length) {
    const a = doLink[0], c = clientePorId(a.clienteId), nm = c ? c.nome.split(' ')[0] : 'Uma cliente';
    add('aviso', n(doLink.length, 'mudança feita pela cliente', 'mudanças feitas pelas clientes'), `${nm} ${a.canceladoPor === 'cliente' ? 'cancelou' : 'remarcou'} pelo link (${fmtDataCurta(a.data)} ${a.hora}).`, '#/lembretes', 'agenda');
  }
  if (dona) {
    const fiados = aReceber(st.atendimentos, st.recebimentos, st.estornos);
    if (fiados.length) {
      const velho = fiados.filter((a) => diasEntreDatas(a.data, h) > 7).length;
      add(velho ? 'aviso' : 'info', `${n(fiados.length, 'valor a receber', 'valores a receber')} no fiado (R$ ${totalAReceber(st.atendimentos, st.recebimentos, st.estornos).toFixed(2).replace('.', ',')})`, velho ? `${n(velho, 'está', 'estão')} há mais de 7 dias. Hora de lembrar a cliente.` : 'Quando receber, marque em Caixa e a receber.', '#/caixa', 'caixa');
    }
  }
  const amanha = aConfirmar(st.agendamentos, somarDias(h, 1)).length;
  if (amanha) add('info', `${n(amanha, 'horário', 'horários')} de amanhã sem confirmar`, 'Peça a confirmação por WhatsApp para evitar faltas.', '#/lembretes', 'chat');
  const pk = moduloAtivo(st.regras, 'pacotes') ? pacotesAtencao(st.clientes, h, st.contratosPacote, st.consumosPacote, st.estornosPacote) : { vencendo: [], acabando: [] };
  if (pk.vencendo.length) add('aviso', n(pk.vencendo.length, 'pacote vencendo', 'pacotes vencendo'), `${pk.vencendo.slice(0, 2).map(({ c, restante }) => `${c.nome.split(' ')[0]} (${restante} sobrando)`).join(', ')}. Chame para usar antes de vencer.`, `#/cliente/${pk.vencendo[0].c.id}`, 'caixa');
  if (pk.acabando.length) add('info', n(pk.acabando.length, 'pacote na última sessão', 'pacotes na última sessão'), `${pk.acabando.slice(0, 3).map(({ c }) => c.nome.split(' ')[0]).join(', ')}. Boa hora de oferecer a renovação.`, `#/cliente/${pk.acabando[0].c.id}`, 'caixa');
  const baixas = !moduloAtivo(st.regras, 'avaliacao') ? [] : st.atendimentos.filter((a) => a.nota && a.nota <= 2 && a.data >= somarDias(h, -14));
  if (baixas.length) {
    const c = clientePorId(baixas[0].clienteId);
    add('aviso', n(baixas.length, 'avaliação baixa', 'avaliações baixas'), `${c ? `${c.nome.split(' ')[0]} deu nota ${baixas[0].nota}. ` : ''}Vale um contato para entender e resolver.`, c ? `#/cliente/${c.id}` : '#/clientes', 'alerta');
  }
  const nivers = moduloAtivo(st.regras, 'aniversario') ? aniversariantes(st.clientes.filter(aceitaMensagens), h, 0) : [];
  if (nivers.length) add('ok', n(nivers.length, 'aniversariante hoje', 'aniversariantes hoje'), `${nivers.map((x) => x.c.nome.split(' ')[0]).slice(0, 3).join(', ')}. Mande os parabéns com o mimo.`, '#/lembretes', 'estrela');
  const { premios, chamar, sumidas } = pendentesRetorno();
  if (chamar.length + sumidas.length) add('info', `${chamar.length} para chamar · ${sumidas.length} sumidas`, 'Passaram do prazo de retorno.', '#/retornos', 'sino');
  if (premios.length) add('ok', n(premios.length, 'prêmio liberado', 'prêmios liberados'), `Cartão completo (${st.regras.visitasPremio} visitas). Avise a cliente.`, '#/retornos', 'estrela');

  if (dona) {
    for (const { c, p } of pedidosPendentes().slice(0, 1)) {
      const dias = diasEntre(p.em.slice(0, 10), h);
      const total = pedidosPendentes().length;
      add(dias >= 10 ? 'urgente' : 'aviso', n(total, 'pedido de cliente sobre dados pessoais', 'pedidos de clientes sobre dados pessoais'), dias >= 10 ? `O mais antigo (${c.nome}) tem ${dias} dias. O prazo legal é de 15.` : 'A lei dá 15 dias para responder.', '#/privacidade', 'escudo');
    }
    const vencidos = st.gastos.filter((g) => g.situacao === 'A pagar' && g.data < h);
    if (vencidos.length) add('urgente', `${n(vencidos.length, 'conta vencida', 'contas vencidas')} a pagar`, 'Gastos marcados como "A pagar" com data anterior a hoje.', '#/gastos', 'gastos');
    const baixo = moduloAtivo(st.regras, 'estoque') ? estoqueBaixo(st.produtos, st.atendimentos, st.vendas) : [];
    if (baixo.length) add('aviso', n(baixo.length, 'produto acabando', 'produtos acabando'), baixo.slice(0, 3).map(({ p }) => p.nome).join(', '), '#/estoque', 'caixa');
    const ra = resumoAgenda(ym, st.agendamentos);
    if (ra.faltas > 0 && ra.taxaFalta >= 0.1) add(ra.taxaFalta >= 0.2 ? 'urgente' : 'aviso', `Taxa de falta em ${Math.round(ra.taxaFalta * 100)}% neste mês`, `${n(ra.faltas, 'falta', 'faltas')} · ${ra.valorPerdido.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })} que deixaram de entrar.`, '#/agenda', 'alerta');
    const pr = projecaoReceita(ym, { atendimentos: st.atendimentos, agendamentos: st.agendamentos, regras: st.regras, hoje: h });
    if (st.regras.meta > 0 && pr.metaPct != null) {
      if (pr.metaPct >= 1) add('ok', 'Meta do mês no caminho certo', `Projeção de ${pr.projecao.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })} para uma meta de ${st.regras.meta.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })}.`, '#/inicio', 'alvo');
      else if (pr.diasRestantes <= 12 && pr.metaPct < 0.8) add('aviso', 'Meta do mês em risco', `Projeção de ${Math.round(pr.metaPct * 100)}% da meta. Faltam ${pr.faltaParaMeta.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })}.`, '#/inicio', 'alvo');
    }
    const vencendo = st.presentes.map((g) => ({ g, s: statusGift(g) })).filter(({ g, s }) => s.utilizavel && g.validade && g.validade <= somarDias(h, 15));
    if (vencendo.length) add('info', n(vencendo.length, 'gift card vence', 'gift cards vencem') + ' em até 15 dias', 'Avise quem ganhou o presente.', '#/presentes', 'presente');
    if (!st.regras.whatsapp) add('info', 'Cadastre o WhatsApp do salão', 'Ele aparece nas páginas das clientes e nos pedidos de horário.', '#/config', 'ajustes');
    if (st.conta && st.conta.doisFatores === false) add('info', 'Ative a verificação em duas etapas', 'Protege a conta do salão mesmo se a senha vazar.', '#/conta', 'escudo');
  }
  const ordem = { urgente: 0, aviso: 1, info: 2, ok: 3 };
  return lista.sort((a, b) => ordem[a.nivel] - ordem[b.nivel]);
}

/** Link para a cliente confirmar, cancelar ou remarcar o próprio horário. O token nasce na primeira vez que o link é montado e vai junto no próximo salvamento. */
export function linkHorario(ag) {
  if (!ag.token) ag.token = tokenSeguro(16);
  return `${location.origin}/m/${ag.token}`;
}
