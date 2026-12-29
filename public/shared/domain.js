// Regras de negócio do salão: funções puras, sem acesso a tela, rede ou banco.
// O mesmo arquivo roda no app (navegador) e no servidor (páginas públicas).

export const SERVICOS = ['Esmaltação', 'Manutenção', 'Alongamento em gel', 'Nail art', 'Pedicure', 'Spa dos pés', 'Outro'];
export const PAGAMENTOS = ['PIX', 'Dinheiro', 'Débito', 'Crédito', 'Fiado', 'Gift card', 'Pacote'];
export const FORMAS_RECEBER = ['PIX', 'Dinheiro', 'Débito', 'Crédito'];
export const PAGAMENTOS_GASTO = ['PIX', 'Dinheiro', 'Débito', 'Crédito', 'Boleto'];
export const CATEGORIAS = ['Esmaltes e produtos', 'Descartáveis', 'Aluguel', 'Água e luz', 'Internet', 'Marketing', 'Equipamentos', 'Taxas de cartão', 'Sistema e ferramentas', 'Outros'];
export const ORIGENS = ['Instagram', 'Indicação', 'QR do salão', 'Agendamento online', 'Passou na porta', 'WhatsApp', 'Outro'];
export const STATUS_AGENDA = ['Solicitado', 'Agendado', 'Confirmado', 'Concluído', 'Faltou', 'Cancelado'];

export const REGRAS_PADRAO = {
  id: 'regras',
  salao: 'Meu Salão',
  whatsapp: '',
  visitasPremio: 6,
  premio: 'nail art grátis',
  diasLembrar: 12,
  diasSumida: 45,
  meta: 5000,
  cashbackPct: 5,
  bonusIndicacao: 10,
  validadePresenteDias: 365,
  mensagem: 'Oi {nome}! Aqui é do {salao}. Já faz {dias} dias da sua última visita. Vamos marcar sua manutenção? {premio} (Para não receber mais mensagens, responda PARAR.)',
  fichas: {},
  mensagemGoogle: 'Que bom que você gostou, {nome}! 💖 Se puder, deixa uma avaliação rapidinho para o {salao}, ajuda muito: {link}',
  mensagemCancelamento: 'Oi {nome}! Seu horário {quando} no {salao} foi cancelado. Quando quiser remarcar é só me chamar por aqui 💅',
  mensagemProximo: 'Oi {nome}! Foi um prazer te atender hoje 💖 Já quer deixar o próximo horário marcado? É só escolher aqui: {link}',
  mensagemObrigada: 'Obrigada pela avaliação, {nome}! 💖 Fico muito feliz que você gostou. Até a próxima no {salao}!',
  mensagemAvaliacao: 'Oi {nome}! Obrigada por vir ao {salao} 💅 Como foi o seu atendimento? Me responde com uma nota de 1 a 5 e, se quiser, conta o que achou.',
  mensagemVaga: 'Oi {nome}! Abriu um horário {quando} no {salao}. Quer aproveitar? Me responde aqui que eu reservo para você.',
  mimoAniversario: '10% de desconto em qualquer serviço neste mês',
  mensagemAniversario: 'Parabéns, {nome}! 🎉 O {salao} deseja um dia lindo. Seu mimo de aniversário: {mimo}. Vem aproveitar!',
  mensagemLembrete: 'Oi {nome}! Passando para lembrar do seu horário hoje, {quando}, no {salao}. Te espero!',
  mensagemConfirmacao: 'Oi {nome}! Aqui é do {salao}. Passando para confirmar seu horário de {servico}: {quando}. Pode confirmar?',
};

const dois = (n) => String(n).padStart(2, '0');
const arredonda = (v) => Math.round(v * 100) / 100;

// Fachada de compatibilidade: mantém os imports existentes enquanto o domínio é modularizado.
import { hojeISO, diasEntre, somarDias, fmtData, diaSemana, rotuloMes, mesesAtras, DIAS_SEMANA, dataCivilISO, validadeCivilISO, pacoteDentroValidade } from './domain/datas.js';
import { fmtBRL, parseValor, primeiroNome, slugify } from './domain/formatacao.js';
import { tokenSeguro, novoId, codigoQR, lerCodigoQR, idEstorno } from './domain/identificadores.js';
import { minutos, horaDe, agendaDoDia, conflito, bloqueiosDoDia, feriadosNacionais, choqueBloqueio, proximoAgendamento, quando, minutosAte } from './domain/agenda.js';
import { statsCliente, saldoCredito, aniversarioValido, lerAniversario, fmtAniversario, diasParaAniversario, aniversariantes, aceitaMensagens, motivoSemMensagem, pedidosAbertos, pacoteAtivo, pacotesAtivos, valorPorSessao, pacoteRestante, pacotesARealizar, pacotesAtencao, ESTADOS_RENOVACAO, saldoPacote, escolherPacoteElegivel, migrarPacoteLegado } from './domain/clientes.js';
import { consumoDoServico, estoqueAtual, estoqueBaixo, custoDoConsumo, itensDe, lucroPorServico } from './domain/estoque.js';
import { statusPresente, comissoesMes, resumoMes, serieMeses, ultimoDiaDoMes, taxaFaltaRecente, projecaoReceita, csvContador, csvComissoes, aReceber, totalAReceber, valorLiquido, resumoRecibo, caixaDoDia, ehFiado, recebidoAtendimento, situacaoFinanceira } from './domain/financeiro.js';
export { statusPresente, comissoesMes, resumoMes, serieMeses, ultimoDiaDoMes, taxaFaltaRecente, projecaoReceita, csvContador, csvComissoes, aReceber, totalAReceber, valorLiquido, caixaDoDia, ehFiado, recebidoAtendimento, situacaoFinanceira, resumoRecibo };
export { consumoDoServico, estoqueAtual, estoqueBaixo, custoDoConsumo, itensDe, lucroPorServico };
export { statsCliente, saldoCredito, aniversarioValido, lerAniversario, fmtAniversario, diasParaAniversario, aniversariantes, aceitaMensagens, motivoSemMensagem, pedidosAbertos, pacoteAtivo, pacotesAtivos, valorPorSessao, pacoteRestante, pacotesARealizar, pacotesAtencao, ESTADOS_RENOVACAO, saldoPacote, escolherPacoteElegivel, migrarPacoteLegado };

export { hojeISO, diasEntre, somarDias, fmtData, diaSemana, rotuloMes, mesesAtras };
export { fmtBRL, parseValor, primeiroNome, slugify };
export { tokenSeguro, novoId, codigoQR, lerCodigoQR };
export { minutos, horaDe, agendaDoDia, conflito, bloqueiosDoDia, feriadosNacionais, choqueBloqueio, proximoAgendamento, quando, minutosAte };

/* ---------- cliente: fidelidade, crédito, situação ---------- */

/** Atendimentos que contam: ignora os apagados (o app já filtra, mas o servidor também usa). */


/* ---------- gift card ---------- */


/* ---------- agenda ---------- */


/* ---------- bloqueios de horário e profissionais ---------- */


/** Por dia do mês: quantos confirmados, a confirmar e pedidos, valor previsto e se há bloqueio de dia inteiro. */
export function calendarioMes(ym, agendamentos, regras) {
  const dias = {};
  const ultimo = Number(ultimoDiaDoMes(ym).slice(8));
  for (let i = 1; i <= ultimo; i++) {
    const data = `${ym}-${dois(i)}`;
    const dia = agendamentos.filter((a) => a.data === data);
    dias[data] = {
      confirmados: dia.filter((a) => a.status === 'Confirmado').length,
      aConfirmar: dia.filter((a) => a.status === 'Agendado').length,
      pedidos: dia.filter((a) => a.status === 'Solicitado').length,
      concluidos: dia.filter((a) => a.status === 'Concluído').length,
      previsto: arredonda(dia.filter((a) => ['Agendado', 'Confirmado'].includes(a.status)).reduce((x, a) => x + (a.valor || 0), 0)),
      folga: bloqueiosDoDia(regras, data).some((b) => b.diaInteiro),
    };
  }
  return dias;
}

/* ---------- mensagens e links ---------- */

function aplicar(modelo, vars) {
  let t = modelo;
  for (const [k, v] of Object.entries(vars)) t = t.replaceAll(`{${k}}`, v ?? '');
  return t.replace(/\s+$/, '').replace(/ {2,}/g, ' ');
}

export function mensagemRetorno(cliente, stats, regras) {
  let premio = '';
  if (stats.premioLiberado) premio = `Você tem um prêmio liberado: ${regras.premio}!`;
  else if (stats.faltam > 0 && stats.faltam <= 2 && stats.visitas > 0) {
    premio = `Faltam só ${stats.faltam} ${stats.faltam === 1 ? 'visita' : 'visitas'} para ganhar ${regras.premio}.`;
  }
  return aplicar(regras.mensagem, { nome: primeiroNome(cliente.nome), salao: regras.salao, dias: stats.dias ?? '', premio });
}

/** Se houver `link`, a cliente recebe também o endereço onde confirma, cancela ou remarca sozinha. */
const comLink = (texto, link, rotulo) => (link && !texto.includes(link) ? `${texto}\n\n${rotulo}: ${link}` : texto);
export function mensagemConfirmacao(ag, cliente, regras, hoje, link = '') {
  return comLink(aplicar(regras.mensagemConfirmacao, { nome: primeiroNome(cliente.nome), salao: regras.salao, servico: ag.servico.toLowerCase(), quando: quando(ag, hoje), endereco: regras.endereco || '', link }), link, 'Confirmar, cancelar ou remarcar');
}

export const STATUS_ALTERAVEIS = ['Agendado', 'Confirmado', 'Solicitado'];
/** O que a cliente pode fazer sozinha pelo link do horário. */
export function acoesDoHorario(ag, regras, hoje, agora) {
  const o = opcoesOnline(regras);
  const folga = minutosAte(ag, hoje, agora) / 60;
  const aberto = STATUS_ALTERAVEIS.includes(ag.status) && folga > 0;
  const noPrazo = aberto && folga >= (o.prazoCancelarH ?? 2);
  return {
    confirmar: aberto && ag.status === 'Agendado',
    cancelar: noPrazo,
    remarcar: noPrazo && o.ativo && o.servicos.includes(ag.servico),
    prazoH: o.prazoCancelarH ?? 2,
    foraDoPrazo: aberto && !noPrazo,
  };
}

/** Aniversário guardado só como dia e mês ('MM-DD'): não precisamos do ano de nascimento. */
/** Último dia do mês de aniversário no ano de `hoje` (AAAA-MM-DD), ou null sem aniversário. */
export function validadeMimo(cliente, hoje) {
  if (!aniversarioValido(cliente.aniversario)) return null;
  const ano = Number(hoje.slice(0, 4)), mes = Number(cliente.aniversario.slice(0, 2));
  return `${ano}-${String(mes).padStart(2, '0')}-${String(new Date(ano, mes, 0).getDate()).padStart(2, '0')}`;
}
/** Situação do mimo de aniversário: 'disponivel' (no mês do aniversário), 'usado' (já usado neste ano) ou null. */
export function situacaoMimo(cliente, hoje) {
  const ate = validadeMimo(cliente, hoje);
  if (!ate || hoje.slice(0, 7) !== ate.slice(0, 7)) return null;
  if ((cliente.mimoUsadoEm || '').slice(0, 4) === hoje.slice(0, 4)) return { estado: 'usado', ate, usadoEm: cliente.mimoUsadoEm };
  return { estado: 'disponivel', ate };
}
export function mensagemAniversario(cliente, regras, hoje = hojeISO()) {
  const ate = validadeMimo(cliente, hoje);
  const validade = ate ? `${ate.slice(8)}/${ate.slice(5, 7)}` : '';
  const modelo = regras.mensagemAniversario || REGRAS_PADRAO.mensagemAniversario;
  const texto = aplicar(modelo, { nome: primeiroNome(cliente.nome), salao: regras.salao, mimo: regras.mimoAniversario || REGRAS_PADRAO.mimoAniversario, validade });
  return validade && !modelo.includes('{validade}') ? `${texto} Vale até ${validade}.` : texto;
}

/* ---------- lista de espera (guardada na própria cliente: c.espera) ---------- */
export const PERIODOS = [['qualquer', 'Qualquer horário'], ['manha', 'Manhã (até 12h)'], ['tarde', 'Tarde (12h às 18h)'], ['noite', 'Noite (depois das 18h)']];
export const periodoDaHora = (hora) => { const m = minutos(hora); return m < 720 ? 'manha' : m < 1080 ? 'tarde' : 'noite'; };
/** Quem espera um horário, da mais antiga para a mais nova. */
export const listaEspera = (clientes) => clientes.filter((c) => c.espera).map((c) => ({ c, e: c.espera })).sort((a, b) => (a.e.desde || '').localeCompare(b.e.desde || ''));
/** Quem da lista combina com um horário que vagou (período e, se informado, o serviço). Só quem aceita mensagens. */
export function esperaCompativel(clientes, { hora, servico }) {
  return listaEspera(clientes.filter(aceitaMensagens)).filter(({ e }) => (e.periodo === 'qualquer' || !e.periodo || e.periodo === periodoDaHora(hora)) && (!e.servico || !servico || e.servico === servico));
}
export function mensagemVaga(cliente, regras, quandoTxt) {
  return aplicar(regras.mensagemVaga || REGRAS_PADRAO.mensagemVaga, { nome: primeiroNome(cliente.nome), salao: regras.salao, quando: quandoTxt });
}

/** Só aceita endereços https de avaliação do Google (g.page, maps.app.goo.gl, google.com/maps, search.google.com). */
export function linkGoogleValido(url) {
  try { const u = new URL(String(url).trim()); return u.protocol === 'https:' && /(^|\.)(google\.com|g\.page|goo\.gl|g\.co)$/.test(u.hostname) ? u.href : null; } catch { return null; }
}
export const linkComoChegar = (endereco) => (endereco ? `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(endereco)}` : '');
export function mensagemGoogle(cliente, regras) {
  return aplicar(regras.mensagemGoogle || REGRAS_PADRAO.mensagemGoogle, { nome: primeiroNome(cliente.nome), salao: regras.salao, link: regras.linkGoogle || '' });
}

export const mensagemCancelamento = (ag, cliente, regras, hoje) => aplicar(regras.mensagemCancelamento || REGRAS_PADRAO.mensagemCancelamento, { nome: primeiroNome(cliente.nome), salao: regras.salao, quando: quando(ag, hoje) });
export const mensagemProximo = (cliente, regras, link) => aplicar(regras.mensagemProximo || REGRAS_PADRAO.mensagemProximo, { nome: primeiroNome(cliente.nome), salao: regras.salao, link });
export const mensagemObrigada = (cliente, regras) => aplicar(regras.mensagemObrigada || REGRAS_PADRAO.mensagemObrigada, { nome: primeiroNome(cliente.nome), salao: regras.salao });

export function mensagemAvaliacao(cliente, regras) {
  return aplicar(regras.mensagemAvaliacao || REGRAS_PADRAO.mensagemAvaliacao, { nome: primeiroNome(cliente.nome), salao: regras.salao });
}

export function mensagemLembrete(ag, cliente, regras, hoje, link = '') {
  return comLink(aplicar(regras.mensagemLembrete || REGRAS_PADRAO.mensagemLembrete, { nome: primeiroNome(cliente.nome), salao: regras.salao, servico: ag.servico.toLowerCase(), quando: `às ${ag.hora}`, endereco: regras.endereco || '', link }), link, 'Se precisar remarcar ou cancelar');
}

/** Número no formato do wa.me (só dígitos, com 55). Devolve null se não parecer um telefone. */
export function telefoneWhatsApp(tel) {
  let d = String(tel || '').replace(/\D/g, '');
  if (d.length === 10 || d.length === 11) d = '55' + d;
  return d.length >= 12 && d.length <= 13 ? d : null;
}

export function linkWhatsApp(tel, mensagem) {
  const n = telefoneWhatsApp(tel);
  return n ? `https://wa.me/${n}?text=${encodeURIComponent(mensagem)}` : null;
}

/** Dados que a página pública do cartão pode mostrar (nada de telefone ou valores). */
export function cartaoPublico(cliente, clientes, atendimentos, agendamentos, regras, hoje) {
  const s = statsCliente(cliente, atendimentos, regras, hoje);
  const prox = proximoAgendamento(agendamentos, cliente.id, hoje);
  return {
    salao: regras.salao,
    whatsapp: telefoneWhatsApp(regras.whatsapp),
    nome: primeiroNome(cliente.nome),
    codigo: codigoQR(cliente),
    ref: cliente.ref || null,
    visitasPremio: regras.visitasPremio,
    premio: regras.premio,
    carimbos: s.carimbosNoCartao,
    faltam: s.faltam,
    premioLiberado: s.premioLiberado,
    visitas: s.visitas,
    credito: saldoCredito(cliente, clientes, atendimentos, regras).saldo,
    cashbackPct: regras.cashbackPct,
    bonusIndicacao: regras.bonusIndicacao,
    historico: s.historico.slice(0, 5).map((a) => ({ data: a.data, servico: a.servico, premio: !!a.premio })),
    proximo: prox ? { data: prox.data, hora: prox.hora, servico: prox.servico, quando: quando(prox, hoje) } : null,
  };
}

/** A cliente pode receber mensagens do salão? Só deixa de poder se ela pediu para parar. */
/** Não recebe mensagens quem revogou o consentimento ou quem foi importada e ainda não autorizou. */

/* ---------- estoque e lucro por serviço ---------- */

/* ---------- agenda: semana, confirmações e faltas ---------- */

/** Segunda-feira da semana de um dia. */
export function inicioSemana(iso) {
  const [y, m, d] = iso.split('-').map(Number);
  const dow = new Date(y, m - 1, d).getDay();
  return somarDias(iso, dow === 0 ? -6 : 1 - dow);
}

/** Taxa de falta = faltas / (concluídos + faltas) no mês; valor perdido = soma do valor previsto das faltas. */
export function resumoAgenda(ym, ags) {
  const doMes = ags.filter((a) => a.data.startsWith(ym));
  const faltas = doMes.filter((a) => a.status === 'Faltou');
  const feitos = doMes.filter((a) => a.status === 'Concluído').length;
  const base = feitos + faltas.length;
  return {
    faltas: faltas.length, concluidos: feitos, cancelados: doMes.filter((a) => a.status === 'Cancelado').length,
    taxaFalta: base ? faltas.length / base : null,
    valorPerdido: arredonda(faltas.reduce((s, a) => s + (a.valor || 0), 0)),
  };
}

/** Horários de um dia que ainda não foram confirmados (para pedir confirmação). */
export const aConfirmar = (ags, dia) => agendaDoDia(ags, dia).filter((a) => a.status === 'Agendado');

/* ---------- agendamento online ---------- */

export const ONLINE_PADRAO = {
  ativo: false, prazoCancelarH: 2, prazoSinalH: 24, intervaloMin: 0, inicio: '09:00', fim: '18:00', passo: 30, dias: [1, 2, 3, 4, 5, 6], antecedenciaH: 3, maxDias: 30,
  servicos: ['Esmaltação', 'Manutenção', 'Alongamento em gel', 'Nail art', 'Pedicure', 'Spa dos pés'],
  duracoes: { 'Esmaltação': 60, 'Manutenção': 90, 'Alongamento em gel': 150, 'Nail art': 60, 'Pedicure': 60, 'Spa dos pés': 90 },
  precos: {},
  politica: 'Se precisar cancelar ou remarcar, avise com pelo menos 24 horas de antecedência. Faltas sem aviso podem impedir novos pedidos pelo link.',
};
export const opcoesOnline = (regras) => ({ ...ONLINE_PADRAO, ...(regras?.online || {}), duracoes: { ...ONLINE_PADRAO.duracoes, ...(regras?.online?.duracoes || {}) }, precos: { ...(regras?.online?.precos || {}) } });
export const precoOnline = (regras, servico) => { const p = opcoesOnline(regras).precos[servico]; return Number.isFinite(p) && p > 0 ? p : 0; };
export const duracaoOnline = (regras, servico) => opcoesOnline(regras).duracoes[servico] || 60;

/** Pedido que exigia sinal e passou do prazo sem o sinal ser marcado como recebido: deve ser cancelado para liberar o horário. */
export const pedidoExpirado = (ag, regras, agoraMs) => {
  const h = opcoesOnline(regras).prazoSinalH;
  return ag.status === 'Solicitado' && ag.sinal > 0 && !ag.sinalRecebidoEm && h > 0 && !!ag.criadoEm && agoraMs > ag.criadoEm + h * 3600_000;
};

/** Horários que a cliente pode pedir: dentro do expediente, sem choque com a agenda (pedidos pendentes também seguram o horário). */
export function horariosLivres({ data, servico, regras, agendamentos, hoje, agora }) {
  const o = opcoesOnline(regras);
  if (!o.ativo || !o.servicos.includes(servico)) return [];
  if (!/^\d{4}-\d{2}-\d{2}$/.test(data) || data < hoje || data > somarDias(hoje, o.maxDias)) return [];
  const [y, m, d] = data.split('-').map(Number);
  if (!o.dias.includes(new Date(y, m - 1, d).getDay())) return [];
  const dur = duracaoOnline(regras, servico);
  const minimo = data === hoje ? minutos(agora) + o.antecedenciaH * 60 : 0;
  // intervalo entre atendimentos: cada horário existente também ganha a folga
  const folga = o.intervaloMin > 0 ? agendamentos.map((a) => ({ ...a, duracao: (a.duracao || 60) + o.intervaloMin })) : agendamentos;
  const lista = [];
  for (let t = minutos(o.inicio); t + dur <= minutos(o.fim); t += Math.max(15, o.passo)) {
    if (t < minimo) continue;
    const hora = horaDe(t);
    if (choqueBloqueio(regras, data, hora, dur)) continue;
    if (!conflito({ id: '#novo', data, hora, duracao: dur + o.intervaloMin }, folga)) lista.push(hora);
  }
  return lista;
}

/* ---------- relatório mensal ---------- */

export function relatorioMes(ym, { atendimentos, gastos, regras, presentes = [], agendamentos = [], clientes = [], produtos = [], vendas = [], hoje = hojeISO() }) {
  const ant = mesesAtras(ym, 1);
  const r = resumoMes(ym, atendimentos, gastos, regras, presentes, hoje, vendas);
  const a = resumoMes(ant, atendimentos, gastos, regras, presentes, hoje, vendas);
  const var_ = (x, y) => (y ? (x - y) / Math.abs(y) : null);
  const doMes = atendimentos.filter((x) => x.data.startsWith(ym));
  const porCliente = new Map();
  for (const x of doMes) if (x.clienteId) porCliente.set(x.clienteId, (porCliente.get(x.clienteId) || 0) + (x.valor || 0) - (x.creditoUsado || 0));
  const antes = new Set(atendimentos.filter((x) => x.data < `${ym}-01` && x.clienteId).map((x) => x.clienteId));
  const ativas = [...porCliente.keys()];
  return {
    ym, anterior: ant, resumo: r, resumoAnterior: a,
    variacao: { receitas: var_(r.receitas, a.receitas), gastos: var_(r.gastos, a.gastos), resultado: var_(r.resultado, a.resultado), atendimentos: var_(r.atendimentos, a.atendimentos) },
    lucroServicos: lucroPorServico(ym, atendimentos, produtos),
    agenda: resumoAgenda(ym, agendamentos),
    topClientes: [...porCliente.entries()].map(([id, valor]) => ({ nome: clientes.find((c) => c.id === id)?.nome || 'Cliente removida', valor })).sort((x, y) => y.valor - x.valor).slice(0, 5),
    clientesAtendidas: ativas.length,
    clientesNovas: clientes.filter((c) => (c.cadastro || '').startsWith(ym)).length,
    clientesQueVoltaram: ativas.filter((id) => antes.has(id)).length,
    presentesVendidos: r.presentesVendidos,
    gastosPorCategoria: r.porCategoria,
  };
}

/* ---------- projeção de receita e indicadores do negócio ---------- */

const ATIVOS = ['Agendado', 'Confirmado'];
const diasNoMes = (ym) => new Date(Number(ym.slice(0, 4)), Number(ym.slice(5, 7)), 0).getDate();
const duracaoDe = (a) => a.duracao || 60;

/** Indicadores de gestão do mês. */
export function kpisNegocio(ym, { atendimentos, gastos, agendamentos, clientes, regras, vendas = [], hoje = hojeISO() }) {
  const r = resumoMes(ym, atendimentos, gastos, regras, [], hoje, vendas);
  const ats = atendimentos.filter((a) => a.data.startsWith(ym));
  const o = opcoesOnline(regras);
  // ponto de equilíbrio: quantos atendimentos no ticket médio pagam os gastos do mês
  const equilibrio = r.ticket ? Math.ceil(r.gastos / (r.receitas / Math.max(1, r.atendimentos))) : null;
  // receita por hora trabalhada (horários concluídos que viraram atendimento)
  const concl = agendamentos.filter((a) => a.data.startsWith(ym) && a.status === 'Concluído');
  const minutosFeitos = concl.reduce((s, a) => s + duracaoDe(a), 0);
  const receitaConcl = concl.reduce((s, a) => { const at = ats.find((x) => x.id === a.atendimentoId); return s + (at ? (at.valor || 0) - (at.creditoUsado || 0) : 0); }, 0);
  // ocupação: minutos ocupados ÷ minutos de expediente dos dias de atendimento (até hoje, se for o mês atual)
  const ultimo = ym === hoje.slice(0, 7) ? Number(hoje.slice(8)) : diasNoMes(ym);
  let capacidade = 0;
  for (let d = 1; d <= ultimo; d++) { const dow = new Date(Number(ym.slice(0, 4)), Number(ym.slice(5, 7)) - 1, d).getDay(); if (o.dias.includes(dow)) capacidade += minutos(o.fim) - minutos(o.inicio); }
  const ocupados = agendamentos.filter((a) => a.data.startsWith(ym) && a.data <= `${ym}-${dois(ultimo)}` && ['Concluído', ...ATIVOS].includes(a.status)).reduce((s, a) => s + duracaoDe(a), 0);
  // clientes
  const antes = new Set(atendimentos.filter((x) => x.data < `${ym}-01` && x.clienteId).map((x) => x.clienteId));
  const atendidas = [...new Set(ats.filter((x) => x.clienteId).map((x) => x.clienteId))];
  const situacoes = { Ativa: 0, Chamar: 0, Sumida: 0, Nova: 0 };
  for (const c of clientes) { const s = statsCliente(c, atendimentos, regras, hoje); situacoes[s.situacao] = (situacoes[s.situacao] || 0) + 1; }
  const porDiaSemana = Array.from({ length: 7 }, (_, i) => ({ nome: DIAS_SEMANA[i], valor: 0 }));
  for (const a of ats) { const [y, m, d] = a.data.split('-').map(Number); porDiaSemana[new Date(y, m - 1, d).getDay()].valor += (a.valor || 0) - (a.creditoUsado || 0); }
  return {
    ticket: r.ticket, atendimentos: r.atendimentos, equilibrio, equilibrioPct: equilibrio ? r.atendimentos / equilibrio : null,
    receitaPorHora: minutosFeitos ? arredonda(receitaConcl / (minutosFeitos / 60)) : null,
    ocupacao: capacidade ? Math.min(1, ocupados / capacidade) : null,
    clientesAtendidas: atendidas.length, clientesQueVoltaram: atendidas.filter((id) => antes.has(id)).length,
    taxaRetorno: atendidas.length ? atendidas.filter((id) => antes.has(id)).length / atendidas.length : null,
    novas: clientes.filter((c) => (c.cadastro || '').startsWith(ym)).length,
    indicacoes: clientes.filter((c) => c.indicadaPor && (c.cadastro || '').startsWith(ym)).length,
    nota: notaMedia(ats),
    situacoes, totalClientes: clientes.length,
    porDiaSemana: porDiaSemana.map((x) => ({ ...x, valor: arredonda(x.valor) })),
    custoFixoPct: r.receitas ? gastos.filter((g) => g.data.startsWith(ym) && g.tipo === 'Fixo').reduce((s, g) => s + g.valor, 0) / r.receitas : null,
  };
}

/** Indicadores de uma cliente (para a ficha e para a lista). */
export function kpisCliente(c, atendimentos, agendamentos, regras, hoje = hojeISO()) {
  const meus = atendimentos.filter((a) => a.clienteId === c.id && !a.premio).sort((a, b) => (a.data < b.data ? -1 : 1));
  const total = arredonda(meus.reduce((s, a) => s + (a.valor || 0) - (a.creditoUsado || 0), 0));
  const gaps = meus.slice(1).map((a, i) => diasEntre(meus[i].data, a.data)).filter((g) => g > 0);
  const freq = gaps.length ? Math.round(gaps.reduce((x, y) => x + y, 0) / gaps.length) : null;
  const ultima = meus.at(-1)?.data || null;
  const ags = agendamentos.filter((a) => a.clienteId === c.id);
  const faltas = ags.filter((a) => a.status === 'Faltou').length;
  const concl = ags.filter((a) => a.status === 'Concluído').length;
  const contar = (f) => { const m = new Map(); for (const a of meus) m.set(f(a), (m.get(f(a)) || 0) + 1); return [...m.entries()].sort((x, y) => y[1] - x[1])[0]?.[0] || null; };
  const doAno = meus.filter((a) => a.data > somarDias(hoje, -365));
  return {
    visitas: meus.length, total, ticket: meus.length ? arredonda(total / meus.length) : null, freq, ultima,
    diasSemVir: ultima ? diasEntre(ultima, hoje) : null,
    previsao: ultima && freq ? somarDias(ultima, freq) : null,
    atrasada: !!(ultima && freq && somarDias(ultima, freq) < hoje),
    ultimos12m: arredonda(doAno.reduce((s, a) => s + (a.valor || 0) - (a.creditoUsado || 0), 0)),
    faltas, taxaFalta: faltas + concl ? faltas / (faltas + concl) : null,
    nota: notaMedia(meus),
    servicoFavorito: (() => { const m = new Map(); for (const a of meus) for (const i of itensDe(a)) m.set(i.servico, (m.get(i.servico) || 0) + 1); return [...m.entries()].sort((x, y) => y[1] - x[1])[0]?.[0] || null; })(),
    diaFavorito: (() => { const d = contar((a) => { const [y, m, n] = a.data.split('-').map(Number); return new Date(y, m - 1, n).getDay(); }); return d == null ? null : DIAS_SEMANA[d]; })(),
  };
}

/* ---------- pacotes de sessões (guardados na cliente: c.pacotes) ----------
   A receita é reconhecida a cada sessão usada (preço ÷ sessões), então os indicadores do mês não inflam quando o pacote é vendido.
   O dinheiro recebido adiantado e ainda não "realizado" aparece como "Pacotes a realizar". */

/* ---------- funções que a dona liga e desliga (os dados continuam guardados quando desliga) ---------- */
export const MODULOS = [
  ['estoque', 'Estoque e lucro por serviço', 'Produtos, consumo por serviço e lucro de cada serviço.'],
  ['pacotes', 'Pacotes de sessões', 'Vender pacote e usar sessões no atendimento.'],
  ['espera', 'Lista de espera', 'Avisar quem espera quando um horário vagar.'],
  ['aniversario', 'Aniversário das clientes', 'Campo de aniversário e mensagem com mimo.'],
  ['avaliacao', 'Avaliação das clientes', 'Notas de 1 a 5 e pedido de avaliação.'],
  ['portfolio', 'Portfólio de fotos', 'Fotos dos seus trabalhos na página de agendamento.'],
  ['profissionais', 'Profissionais e comissão', 'Mais de uma profissional, com comissão.'],
];
export const moduloAtivo = (regras, nome) => regras?.modulos?.[nome] !== false;

/** Média das notas (1 a 5) dos atendimentos; null se ninguém avaliou. */
export function notaMedia(atendimentos) {
  const ns = atendimentos.map((a) => Number(a.nota)).filter((n) => n >= 1 && n <= 5);
  return ns.length ? { media: arredonda(ns.reduce((s, n) => s + n, 0) / ns.length), qtd: ns.length } : null;
}
export const NOTAS = [['', 'Sem nota'], ['5', '5 · Adorei'], ['4', '4 · Gostou'], ['3', '3 · Regular'], ['2', '2 · Ruim'], ['1', '1 · Muito ruim']];

/* ----- Pix: sinal para garantir o horário (BR Code estático, padrão do Banco Central) ----- */
export function crc16(texto) {
  let crc = 0xFFFF;
  for (let i = 0; i < texto.length; i++) {
    crc ^= texto.charCodeAt(i) << 8;
    for (let b = 0; b < 8; b++) crc = (crc & 0x8000) ? ((crc << 1) ^ 0x1021) & 0xFFFF : (crc << 1) & 0xFFFF;
  }
  return crc.toString(16).toUpperCase().padStart(4, '0');
}
const semAcento = (t) => String(t || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^A-Za-z0-9 ]/g, '').trim();
/** Texto "copia e cola" do Pix. valor em reais (opcional). */
export function pixPayload({ chave, nome, cidade, valor = 0, txid = '***' }) {
  const campo = (id, v) => `${id}${String(v.length).padStart(2, '0')}${v}`;
  const conta = campo('00', 'br.gov.bcb.pix') + campo('01', String(chave).trim());
  const corpo = campo('00', '01') + campo('01', '11') + campo('26', conta) + campo('52', '0000') + campo('53', '986')
    + (valor > 0 ? campo('54', Number(valor).toFixed(2)) : '') + campo('58', 'BR')
    + campo('59', (semAcento(nome) || 'SALAO').toUpperCase().slice(0, 25)) + campo('60', (semAcento(cidade) || 'BRASIL').toUpperCase().slice(0, 15))
    + campo('62', campo('05', (String(txid).replace(/[^A-Za-z0-9]/g, '').slice(0, 25)) || '***')) + '6304';
  return corpo + crc16(corpo);
}
export const pixConfigurado = (regras) => { const p = regras?.online?.pix; return !!(p && String(p.chave || '').trim().length >= 5 && Number(p.sinalPct) > 0); };
/** Valor do sinal em reais (0 quando o serviço não tem preço ou o Pix não está configurado). */
export function sinalValor(regras, preco) {
  if (!pixConfigurado(regras) || !(preco > 0)) return 0;
  return Math.round(preco * Math.min(100, Number(regras.online.pix.sinalPct))) / 100;
}

/** Cálculo exibido na tela; a decisão e a classificação oficial são validadas no servidor pelo fuso do salão. */
export function antecedenciaCancelamento(ag, agoraMs = Date.now()) {
  if (!ag?.data || !ag?.hora) return null;
  const atendimento = new Date(`${ag.data}T${ag.hora}:00`).getTime();
  if (!Number.isFinite(atendimento)) return null;
  const diferenca = atendimento - agoraMs;
  const limite = 24 * 60 * 60 * 1000;
  return {
    diferencaMs: diferenca,
    categoria: diferenca === limite ? 'no_limite_exato' : diferenca < limite ? 'menos_de_24h' : 'mais_de_24h',
  };
}


/* ----- Cancelamentos, retenção e lista de bloqueio ----- */
/** Mesmo telefone, com ou sem 55 e com ou sem o 9 extra. */
export const foneChave = (t) => { const n = telefoneWhatsApp(t); return n ? n.replace(/^55/, '').replace(/^(\d{2})9(\d{8})$/, '$1$2') : null; };

/** Cancelamentos dos últimos n meses (pelo mês do horário): pela cliente, pelo salão e por falta de sinal. */
export function cancelamentosPorMes(ymAtual, agendamentos, n = 6) {
  return Array.from({ length: n }, (_, i) => {
    const ym = mesesAtras(ymAtual, n - 1 - i);
    const l = { ym, cliente: 0, salao: 0, expirou: 0, total: 0 };
    for (const a of agendamentos) {
      if (a.status !== 'Cancelado' || !a.data.startsWith(ym)) continue;
      const k = a.canceladoPor === 'cliente' ? 'cliente' : a.canceladoPor === 'expirou' ? 'expirou' : 'salao';
      l[k]++; l.total++;
    }
    return l;
  });
}

/** Retenção: das clientes atendidas no mês anterior, quantas voltaram neste mês; e quem está sumida há mais de `dias`. */
export function retencaoMes(ym, clientes, atendimentos, hoje, dias = 90) {
  const ant = mesesAtras(ym, 1);
  const ids = (m) => new Set(atendimentos.filter((a) => a.clienteId && a.data.startsWith(m) && !a.premio).map((a) => a.clienteId));
  const base = ids(ant), atual = ids(ym);
  const voltaram = [...base].filter((id) => atual.has(id)).length;
  const ultima = new Map();
  for (const a of atendimentos) if (a.clienteId && (!ultima.has(a.clienteId) || a.data > ultima.get(a.clienteId))) ultima.set(a.clienteId, a.data);
  const limite = somarDias(hoje, -dias);
  const inativas = clientes.filter((c) => ultima.has(c.id) && ultima.get(c.id) < limite).map((c) => ({ c, ultima: ultima.get(c.id), dias: diasEntre(ultima.get(c.id), hoje) })).sort((a, b) => b.dias - a.dias);
  return { base: base.size, voltaram, taxa: base.size ? voltaram / base.size : null, inativas };
}

/** Lista de bloqueio: clientes que não podem pedir horário pelo link público. */
export const clienteBloqueada = (clientes, telefone) => {
  const f = foneChave(telefone);
  return !!f && clientes.some((c) => c.bloqueioOnline && foneChave(c.telefone) === f);
};
export const faltasDaCliente = (clienteId, agendamentos) => agendamentos.filter((a) => a.clienteId === clienteId && a.status === 'Faltou').length;

/* ---------- despesas fixas ---------- */

/**
 * Despesas fixas combinadas nos ajustes (`regras.fixas`: {id, descricao, categoria, valor, dia}).
 * Devolve o que deve ser lançado hoje: só o mês corrente, só a partir do dia combinado e uma única vez por mês
 * (a fixa guarda `ultimoMes`; assim, apagar o gasto lançado não faz ele voltar sozinho).
 */
export function fixasParaLancar(fixas = [], hoje) {
  const ym = hoje.slice(0, 7);
  const dia = Number(hoje.slice(8, 10));
  return fixas
    .filter((f) => f && f.id && f.ativo !== false && Number(f.valor) > 0 && f.ultimoMes !== ym && dia >= Math.min(28, Math.max(1, Number(f.dia) || 1)))
    .map((f) => ({
      fixaId: f.id,
      ym,
      gasto: {
        id: `fx-${f.id}-${ym}`,
        data: `${ym}-${String(Math.min(28, Math.max(1, Number(f.dia) || 1))).padStart(2, '0')}`,
        categoria: f.categoria || 'Outros',
        descricao: f.descricao || 'Despesa fixa',
        valor: arredonda(Number(f.valor)),
        tipo: 'Fixo',
        pagamento: f.pagamento || 'Pix',
        situacao: 'A pagar',
        fixaId: f.id,
      },
    }));
}

/** Total mensal previsto das despesas fixas ativas. */
export const totalFixas = (fixas = []) => arredonda(fixas.filter((f) => f && f.ativo !== false).reduce((s, f) => s + (Number(f.valor) || 0), 0));


/* ---------- catálogo de serviços ---------- */

/**
 * Catálogo de serviços do salão: nome, duração (min) e preço padrão. Vem de `regras.catalogo` (tela "Serviços")
 * ou, enquanto a dona não editar, da lista inicial. O preço e a duração do agendamento online seguem o catálogo.
 */
export const catalogoServicos = (regras) => {
  const o = opcoesOnline(regras);
  const lista = Array.isArray(regras?.catalogo) && regras.catalogo.length ? regras.catalogo : SERVICOS.filter((n) => n !== 'Outro').map((nome) => ({ nome }));
  return lista.filter((x) => x && x.nome && x.nome !== 'Outro').map((x) => ({ nome: x.nome, dur: x.dur || o.duracoes[x.nome] || 60, preco: Number.isFinite(x.preco) ? x.preco : (o.precos[x.nome] || 0) }));
};
/** Nomes dos serviços para os seletores (sempre termina em "Outro"); `extra` inclui um nome antigo que saiu do catálogo. */
export const servicosDoSalao = (regras, extra = '') => {
  const nomes = catalogoServicos(regras).map((x) => x.nome);
  if (extra && extra !== 'Outro' && !nomes.includes(extra)) nomes.push(extra);
  return [...nomes, 'Outro'];
};
export const precoPadraoServico = (regras, nome) => catalogoServicos(regras).find((x) => x.nome === nome)?.preco || 0;
export const duracaoPadraoServico = (regras, nome) => catalogoServicos(regras).find((x) => x.nome === nome)?.dur || 60;

/** Linha do tempo da cliente: atendimentos, horários, fotos, fiado recebido e avisos, do mais recente para o mais antigo. */
export function linhaDoTempo(cliente, { atendimentos = [], agendamentos = [], fotos = [] }) {
  const ev = [];
  for (const a of atendimentos.filter((x) => x.clienteId === cliente.id)) {
    ev.push({ data: a.data, tipo: 'atendimento', titulo: a.premio ? `${a.servico} (prêmio)` : a.servico, valor: a.valor || 0 });
    if (a.recebidoEm) ev.push({ data: a.recebidoEm, tipo: 'recebido', titulo: `Fiado recebido (${a.recebidoForma || 'PIX'})`, valor: a.valor || 0 });
  }
  for (const g of agendamentos.filter((x) => x.clienteId === cliente.id)) {
    if (g.status === 'Cancelado') ev.push({ data: g.data, tipo: 'cancelado', titulo: `Horário cancelado: ${g.servico}` });
    else if (g.status === 'Faltou') ev.push({ data: g.data, tipo: 'faltou', titulo: `Faltou: ${g.servico}` });
    else if (g.status !== 'Concluído') ev.push({ data: g.data, tipo: 'agendado', titulo: `Horário marcado: ${g.servico}` });
  }
  for (const f of fotos.filter((x) => x.clienteId === cliente.id)) ev.push({ data: f.data, tipo: 'foto', titulo: f.legenda ? `Foto: ${f.legenda}` : 'Foto adicionada' });
  if (cliente.cadastro) ev.push({ data: cliente.cadastro, tipo: 'cadastro', titulo: cliente.origem ? `Cadastro (${cliente.origem})` : 'Cadastro' });
  return ev.filter((e) => e.data).sort((a, b) => (a.data < b.data ? 1 : a.data > b.data ? -1 : 0));
}

/* ---------- meta por dia e previsão de caixa ---------- */

/** Quanto falta da meta e quanto faturar por dia de atendimento que ainda resta no mês (domingos e dias fechados não contam). */
export function ritmoDaMeta(meta, realizado, hoje, diasAbertos = [1, 2, 3, 4, 5, 6], fechados = []) {
  if (!(meta > 0)) return null;
  const falta = arredonda(Math.max(0, meta - realizado));
  const ym = hoje.slice(0, 7);
  const ultimo = Number(new Date(Number(ym.slice(0, 4)), Number(ym.slice(5, 7)), 0).getDate());
  let restantes = 0;
  for (let n = Number(hoje.slice(8, 10)); n <= ultimo; n++) {
    const d = `${ym}-${String(n).padStart(2, '0')}`;
    if (diasAbertos.includes(new Date(`${d}T12:00:00`).getDay()) && !fechados.includes(d)) restantes++;
  }
  return { falta, diasRestantes: restantes, porDia: falta === 0 ? 0 : restantes > 0 ? arredonda(falta / restantes) : null, batida: falta === 0 };
}

/**
 * Previsão de entradas e saídas das próximas `semanas` semanas (padrão 4), semana a semana.
 * Entradas: horários agendados/confirmados × (1 − taxa de falta), já descontado o sinal recebido. O fiado em aberto
 * vai à parte (não se sabe quando a cliente paga). Saídas: gastos "A pagar" (os atrasados entram na 1ª semana) e as
 * despesas fixas que ainda vão ser lançadas dentro da janela.
 */
export function fluxoDeCaixa(hoje, { atendimentos = [], agendamentos = [], gastos = [], fixas = [], taxaFalta = 0 } = {}, semanas = 4) {
  const fimTotal = somarDias(hoje, semanas * 7 - 1);
  const buckets = Array.from({ length: semanas }, (_, i) => ({ ini: somarDias(hoje, i * 7), fim: somarDias(hoje, i * 7 + 6), entradas: 0, saidas: 0, saldo: 0 }));
  const onde = (data) => (data < hoje ? 0 : buckets.findIndex((b) => data >= b.ini && data <= b.fim));
  let atrasadas = 0;
  for (const a of agendamentos) {
    if (!['Agendado', 'Confirmado'].includes(a.status) || a.data < hoje || a.data > fimTotal) continue;
    const resta = Math.max(0, (Number(a.valor) || 0) - (a.sinalRecebidoEm ? Number(a.sinal) || 0 : 0));
    buckets[onde(a.data)].entradas += resta * (1 - taxaFalta);
  }
  for (const g of gastos) {
    if (g.situacao !== 'A pagar' || g.data > fimTotal) continue;
    if (g.data < hoje) atrasadas += g.valor || 0;
    buckets[onde(g.data)].saidas += g.valor || 0;
  }
  const lancados = new Set(gastos.map((g) => g.id));
  for (let d = hoje; d <= fimTotal; d = somarDias(d, 1)) {
    const ym = d.slice(0, 7);
    for (const f of fixas) {
      if (!f || f.ativo === false || !(Number(f.valor) > 0) || f.ultimoMes === ym || lancados.has(`fx-${f.id}-${ym}`)) continue;
      if (Math.min(28, Math.max(1, Number(f.dia) || 1)) === Number(d.slice(8, 10))) buckets[onde(d)].saidas += Number(f.valor);
    }
  }
  for (const b of buckets) { b.entradas = arredonda(b.entradas); b.saidas = arredonda(b.saidas); b.saldo = arredonda(b.entradas - b.saidas); }
  const fiado = totalAReceber(atendimentos); // inclui o restante em fiado depois do gift card
  const entradas = arredonda(buckets.reduce((s, b) => s + b.entradas, 0)), saidas = arredonda(buckets.reduce((s, b) => s + b.saidas, 0));
  return { semanas: buckets, fiado, atrasadas: arredonda(atrasadas), totais: { entradas, saidas, saldo: arredonda(entradas - saidas), saldoComFiado: arredonda(entradas - saidas + fiado) } };
}

/** Dias do mês com bloqueio de dia inteiro (folga, viagem): não contam como dia de atendimento na meta. */
export function diasFechadosDoMes(regras, hoje) {
  const ym = hoje.slice(0, 7), ultimo = new Date(Number(ym.slice(0, 4)), Number(ym.slice(5, 7)), 0).getDate();
  const dias = [];
  for (let n = 1; n <= ultimo; n++) { const d = `${ym}-${String(n).padStart(2, '0')}`; if (bloqueiosDoDia(regras, d).some((b) => b.diaInteiro)) dias.push(d); }
  return dias;
}

export { dataCivilISO, validadeCivilISO, pacoteDentroValidade, idEstorno };
