import test from 'node:test';
import assert from 'node:assert/strict';
import {
  REGRAS_PADRAO, statsCliente, resumoMes, parseValor, telefoneWhatsApp, linkWhatsApp,
  mensagemRetorno, mensagemConfirmacao, diasEntre, somarDias, lerCodigoQR, codigoQR, saldoCredito,
  statusPresente, conflito, agendaDoDia, proximoAgendamento, serieMeses, mesesAtras, tokenSeguro,
  cartaoPublico, slugify, quando,
  consumoDoServico, estoqueAtual, estoqueBaixo, lucroPorServico, inicioSemana, resumoAgenda, aConfirmar,
  horariosLivres, opcoesOnline, relatorioMes, catalogoServicos, servicosDoSalao, precoPadraoServico, duracaoPadraoServico, antecedenciaCancelamento,
} from '../public/src/domain.js';

const regras = { ...REGRAS_PADRAO, salao: 'Studio Bia', premio: 'nail art grátis' };
const cli = { id: 'c1', nome: 'Ana Lu', telefone: '(11) 91234-5678' };
const at = (data, valor = 50, extra = {}) => ({ id: data + valor + JSON.stringify(extra), clienteId: 'c1', data, valor, servico: 'Esmaltação', pagamento: 'PIX', ...extra });

test('datas', () => {
  assert.equal(diasEntre('2026-12-01', '2026-12-13'), 12);
  assert.equal(somarDias('2026-12-30', 3), '2027-01-02');
  assert.equal(mesesAtras('2026-02', 3), '2025-11');
  assert.equal(slugify('Studio da Bia & Cia!'), 'studio-da-bia-cia');
});

test('tokens são longos e únicos', () => {
  const a = tokenSeguro(16), b = tokenSeguro(16);
  assert.equal(a.length, 16);
  assert.notEqual(a, b);
  assert.match(a, /^[a-z2-9]+$/);
});

test('parseValor aceita formatos brasileiros', () => {
  assert.equal(parseValor('45'), 45);
  assert.equal(parseValor('45,5'), 45.5);
  assert.equal(parseValor('R$ 1.200,50'), 1200.5);
  assert.equal(parseValor('1200.5'), 1200.5);
  for (const ruim of ['abc', '-3', '']) assert.ok(Number.isNaN(parseValor(ruim)));
});

test('situação da cliente pelos dias sem vir', () => {
  const hoje = '2026-12-13';
  assert.equal(statsCliente(cli, [], regras, hoje).situacao, 'Nova');
  assert.equal(statsCliente(cli, [at('2026-12-09')], regras, hoje).situacao, 'Ativa');
  assert.equal(statsCliente(cli, [at('2026-12-01')], regras, hoje).situacao, 'Chamar');
  assert.equal(statsCliente(cli, [at('2026-10-29')], regras, hoje).situacao, 'Sumida');
});

test('cartão fidelidade: faltam, prêmio liberado e resgate', () => {
  const hoje = '2026-12-13';
  const visitas = (n) => Array.from({ length: n }, (_, i) => at(`2026-11-${String(i + 1).padStart(2, '0')}`));
  let s = statsCliente(cli, visitas(2), regras, hoje);
  assert.deepEqual([s.carimbosNoCartao, s.faltam, s.premioLiberado], [2, 4, false]);
  s = statsCliente(cli, visitas(6), regras, hoje);
  assert.deepEqual([s.premioLiberado, s.faltam], [true, 0]);
  const comResgate = [...visitas(6), at('2026-12-10', 0, { premio: true })];
  s = statsCliente(cli, comResgate, regras, hoje);
  assert.deepEqual([s.premioLiberado, s.faltam, s.visitas], [false, 6, 7]);
  s = statsCliente(cli, [...comResgate, at('2026-12-11'), at('2026-12-12')], regras, hoje);
  assert.deepEqual([s.carimbosNoCartao, s.faltam], [2, 4]);
});

test('cashback, indicação e uso de crédito', () => {
  const r = { ...regras, cashbackPct: 5, bonusIndicacao: 10 };
  const amiga = { id: 'c2', nome: 'Bia', indicadaPor: 'c1' };
  const semVisita = { id: 'c3', nome: 'Caio', indicadaPor: 'c1' };
  const ats = [at('2026-12-01', 100), at('2026-12-02', 100, { pagamento: 'Gift card', giftValor: 100 }), { ...at('2026-12-03', 40), clienteId: 'c2' }];
  let c = saldoCredito(cli, [cli, amiga, semVisita], ats, r);
  assert.equal(c.cashback, 5, 'gift card e prêmio não geram cashback');
  assert.equal(c.indicadas, 1, 'só conta amiga que já veio');
  assert.equal(c.bonus, 10);
  assert.equal(c.saldo, 15);
  c = saldoCredito(cli, [cli, amiga], [...ats, at('2026-12-05', 50, { creditoUsado: 12 })], r);
  assert.equal(c.usado, 12);
  assert.equal(c.saldo, 4.9, 'cashback só sobre o que foi pago em dinheiro');
  assert.equal(saldoCredito(cli, [cli], [at('2026-12-01', 100, { creditoUsado: 1000 })], r).saldo, 0, 'nunca negativo');
});

test('gift card: saldo, uso parcial e validade', () => {
  const g = { id: 'g1', valor: 100, validade: '2027-06-01' };
  assert.deepEqual(statusPresente(g, [], '2026-12-13'), { usado: 0, saldo: 100, status: 'Ativo', utilizavel: true });
  const usos = [at('2026-12-10', 60, { giftId: 'g1', giftValor: 60 })];
  assert.equal(statusPresente(g, usos, '2026-12-13').saldo, 40);
  assert.equal(statusPresente(g, [...usos, at('2026-12-11', 40, { giftId: 'g1', giftValor: 40 })], '2026-12-13').status, 'Usado');
  assert.equal(statusPresente(g, [], '2027-06-02').status, 'Vencido');
});

test('agenda: conflito, ordem e próximo horário', () => {
  const ags = [
    { id: 'a1', clienteId: 'c1', data: '2026-12-14', hora: '14:00', duracao: 90, status: 'Agendado', servico: 'Alongamento em gel' },
    { id: 'a2', clienteId: 'c1', data: '2026-12-14', hora: '09:00', duracao: 60, status: 'Confirmado', servico: 'Esmaltação' },
    { id: 'a3', clienteId: 'c2', data: '2026-12-14', hora: '10:00', duracao: 60, status: 'Cancelado', servico: 'Esmaltação' },
  ];
  assert.deepEqual(agendaDoDia(ags, '2026-12-14').map((a) => a.id), ['a2', 'a3', 'a1']);
  assert.equal(conflito({ id: 'novo', data: '2026-12-14', hora: '15:00', duracao: 60 }, ags)?.id, 'a1');
  assert.equal(conflito({ id: 'novo', data: '2026-12-14', hora: '15:15', duracao: 30 }, ags)?.id, 'a1');
  assert.equal(conflito({ id: 'novo', data: '2026-12-14', hora: '15:30', duracao: 30 }, ags.slice(1)), null);
  assert.equal(conflito({ id: 'novo', data: '2026-12-14', hora: '10:00', duracao: 60 }, ags), null, 'cancelado libera o horário');
  assert.equal(conflito({ id: 'a1', data: '2026-12-14', hora: '14:00', duracao: 90 }, ags), null, 'não conflita consigo mesmo');
  assert.equal(proximoAgendamento(ags, 'c1', '2026-12-14', '10:00').id, 'a1');
  assert.equal(proximoAgendamento(ags, 'c2', '2026-12-14'), null);
  assert.equal(quando(ags[0], '2026-12-13'), 'amanhã às 14:00');
});

test('resumo do mês com descontos e presentes', () => {
  const ats = [at('2026-12-02', 45), at('2026-12-05', 150, { creditoUsado: 5 }), at('2026-11-20', 45, { servico: 'Nail art' })];
  const gastos = [
    { data: '2026-12-01', valor: 120, categoria: 'Esmaltes e produtos', situacao: 'Pago' },
    { data: '2026-12-05', valor: 600, categoria: 'Aluguel', situacao: 'A pagar' },
    { data: '2026-11-30', valor: 10, categoria: 'Outros', situacao: 'A pagar' },
  ];
  const presentes = [{ id: 'g1', valor: 100, criadoEm: '2026-12-03', validade: '2027-12-03' }];
  const r = resumoMes('2026-12', ats, gastos, regras, presentes, '2026-12-13');
  assert.equal(r.faturamento, 195);
  assert.equal(r.descontos, 5);
  assert.equal(r.receitas, 190);
  assert.equal(r.resultado, -530);
  assert.equal(r.ticket, 97.5);
  assert.equal(r.aPagar, 610);
  assert.equal(r.presentesVendidos, 100);
  assert.equal(r.presentesEmAberto, 100);
  assert.equal(r.porCategoria[0].nome, 'Aluguel');
  assert.equal(resumoMes('2027-01', ats, gastos, regras).margem, null);
  const serie = serieMeses(3, '2026-12', ats, gastos);
  assert.deepEqual(serie.map((x) => x.rotulo), ['out', 'nov', 'dez']);
  assert.equal(serie[2].receita, 190);
  assert.equal(serie[1].gasto, 10);
});

test('WhatsApp e mensagens', () => {
  assert.equal(telefoneWhatsApp('(11) 91234-5678'), '5511912345678');
  assert.equal(telefoneWhatsApp('+55 11 91234-5678'), '5511912345678');
  assert.equal(telefoneWhatsApp('123'), null);
  const s = statsCliente(cli, [at('2026-11-20'), at('2026-11-25'), at('2026-11-28'), at('2026-12-01'), at('2026-12-02')], regras, '2026-12-20');
  const msg = mensagemRetorno(cli, s, regras);
  assert.match(msg, /^Oi Ana! Aqui é do Studio Bia\. Já faz 18 dias/);
  assert.match(msg, /Faltam só 1 visita para ganhar nail art grátis\. \(Para não receber mais mensagens, responda PARAR\.\)$/);
  assert.ok(linkWhatsApp(cli.telefone, msg).startsWith('https://wa.me/5511912345678?text='));
  assert.equal(linkWhatsApp('abc', msg), null);
  const conf = mensagemConfirmacao({ servico: 'Manutenção', data: '2026-12-14', hora: '15:00' }, cli, regras, '2026-12-13');
  assert.equal(conf, 'Oi Ana! Aqui é do Studio Bia. Passando para confirmar seu horário de manutenção: amanhã às 15:00. Pode confirmar?');
});

test('código do QR e cartão público não vazam dados', () => {
  assert.equal(lerCodigoQR(codigoQR({ id: 'k3j9x2m1p0' })), 'k3j9x2m1p0');
  assert.equal(lerCodigoQR('https://exemplo.com'), null);
  const c = { ...cli, token: 'segredo123', ref: 'abc123' };
  const pub = cartaoPublico(c, [c], [at('2026-12-01', 80)], [], { ...regras, whatsapp: '(11) 90000-1111' }, '2026-12-13');
  const texto = JSON.stringify(pub);
  assert.ok(!texto.includes('91234'), 'sem telefone da cliente');
  assert.ok(!texto.includes('segredo123'), 'sem o token');
  assert.ok(!texto.includes('80'), 'sem valores');
  assert.equal(pub.nome, 'Ana');
  assert.equal(pub.whatsapp, '5511900001111');
  assert.equal(pub.carimbos, 1);
});

test('estoque: contagem menos consumo dos atendimentos posteriores; aviso de mínimo', () => {
  const p = { id: 'p1', nome: 'Base', qtd: 10, contadoEm: 1000, minimo: 4, custo: 2 };
  const ats = [
    { criadoEm: 500, consumo: [{ produtoId: 'p1', qtd: 5 }] }, // antes da contagem: não conta
    { criadoEm: 2000, consumo: [{ produtoId: 'p1', qtd: 3 }] },
    { criadoEm: 3000, consumo: [{ produtoId: 'p1', qtd: 3.5 }, { produtoId: 'outro', qtd: 9 }] },
  ];
  assert.equal(estoqueAtual(p, ats), 3.5);
  assert.deepEqual(estoqueBaixo([p, { id: 'p2', qtd: 1, minimo: 0 }], ats).map((x) => x.p.id), ['p1']);
  assert.equal(estoqueBaixo([p], []).length, 0);
});

test('ficha técnica: copia só itens válidos', () => {
  const r = { fichas: { Esmaltação: [{ produtoId: 'p1', qtd: 2 }, { produtoId: 'p2', qtd: 0 }, { produtoId: '', qtd: 1 }] } };
  assert.deepEqual(consumoDoServico(r, 'Esmaltação'), [{ produtoId: 'p1', qtd: 2 }]);
  assert.deepEqual(consumoDoServico(r, 'Pedicure'), []);
});

test('lucro por serviço: receita sem crédito usado menos custo dos produtos', () => {
  const produtos = [{ id: 'p1', custo: 1.5 }, { id: 'p2', custo: 10 }];
  const ats = [
    at('2026-12-02', 100, { servico: 'Alongamento em gel', consumo: [{ produtoId: 'p1', qtd: 4 }, { produtoId: 'p2', qtd: 1 }] }),
    at('2026-12-09', 100, { servico: 'Alongamento em gel', creditoUsado: 10, consumo: [{ produtoId: 'p1', qtd: 4 }, { produtoId: 'p2', qtd: 1 }] }),
    at('2026-12-10', 40, { servico: 'Esmaltação' }),
    at('2026-11-10', 999, { servico: 'Esmaltação' }),
  ];
  const l = lucroPorServico('2026-12', ats, produtos);
  assert.equal(l[0].nome, 'Alongamento em gel');
  assert.equal(l[0].receita, 190);
  assert.equal(l[0].custo, 32);
  assert.equal(l[0].lucro, 158);
  assert.equal(l[0].qtd, 2);
  const e = l.find((x) => x.nome === 'Esmaltação');
  assert.equal(e.lucro, 40); assert.equal(e.semFicha, 1);
});

test('agenda: semana começa na segunda; taxa de falta ignora cancelados e agendados', () => {
  assert.equal(inicioSemana('2026-12-15'), '2026-12-14'); // terça
  assert.equal(inicioSemana('2026-12-13'), '2026-12-07'); // domingo pertence à semana anterior
  assert.equal(inicioSemana('2026-12-14'), '2026-12-14');
  const ags = [
    { data: '2026-12-01', status: 'Concluído', valor: 50 }, { data: '2026-12-02', status: 'Concluído', valor: 50 }, { data: '2026-12-03', status: 'Concluído', valor: 50 },
    { data: '2026-12-04', status: 'Faltou', valor: 70 }, { data: '2026-12-05', status: 'Cancelado', valor: 90 }, { data: '2026-12-20', status: 'Agendado', valor: 90 },
    { data: '2026-11-04', status: 'Faltou', valor: 10 },
  ];
  const r = resumoAgenda('2026-12', ags);
  assert.equal(r.faltas, 1); assert.equal(r.taxaFalta, 0.25); assert.equal(r.valorPerdido, 70); assert.equal(r.cancelados, 1);
  assert.equal(resumoAgenda('2026-10', ags).taxaFalta, null);
  assert.equal(aConfirmar([{ data: '2026-12-16', hora: '10:00', status: 'Agendado' }, { data: '2026-12-16', hora: '11:00', status: 'Confirmado' }], '2026-12-16').length, 1);
});

test('agendamento online: expediente, passo, conflitos, antecedência e dias', () => {
  const r = { ...REGRAS_PADRAO, online: { ativo: true, inicio: '09:00', fim: '12:00', passo: 30, dias: [1, 2, 3, 4, 5], antecedenciaH: 2, maxDias: 10, servicos: ['Esmaltação', 'Alongamento em gel'], duracoes: { 'Esmaltação': 60, 'Alongamento em gel': 150 } } };
  const base = { servico: 'Esmaltação', regras: r, agendamentos: [], hoje: '2026-12-14', agora: '08:00' }; // 14/12/2026 é segunda
  assert.deepEqual(horariosLivres({ ...base, data: '2026-12-15' }), ['09:00', '09:30', '10:00', '10:30', '11:00']);
  // pedido pendente e agendado seguram o horário; cancelado libera
  const ags = [{ id: 'a', data: '2026-12-15', hora: '09:30', duracao: 60, status: 'Solicitado' }, { id: 'b', data: '2026-12-15', hora: '11:00', duracao: 60, status: 'Cancelado' }];
  assert.deepEqual(horariosLivres({ ...base, data: '2026-12-15', agendamentos: ags }), ['10:30', '11:00']);
  // serviço longo só cabe no começo
  assert.deepEqual(horariosLivres({ ...base, servico: 'Alongamento em gel', data: '2026-12-16' }), ['09:00', '09:30']);
  // antecedência no próprio dia
  assert.deepEqual(horariosLivres({ ...base, data: '2026-12-14', agora: '09:10' }), []);
  assert.deepEqual(horariosLivres({ ...base, data: '2026-12-14', agora: '07:40' }), ['10:00', '10:30', '11:00']);
  // domingo, passado, além do limite, serviço não oferecido, desligado
  assert.deepEqual(horariosLivres({ ...base, data: '2026-12-20' }), []);
  assert.deepEqual(horariosLivres({ ...base, data: '2026-12-13' }), []);
  assert.deepEqual(horariosLivres({ ...base, data: '2027-01-30' }), []);
  assert.deepEqual(horariosLivres({ ...base, servico: 'Pedicure', data: '2026-12-15' }), []);
  assert.deepEqual(horariosLivres({ ...base, regras: { ...r, online: { ...r.online, ativo: false } }, data: '2026-12-15' }), []);
  assert.equal(opcoesOnline({}).ativo, false);
});

test('relatório do mês: comparação com o anterior, clientes que voltaram e top clientes', () => {
  const clientes = [{ id: 'c1', nome: 'Ana', cadastro: '2026-10-01' }, { id: 'c2', nome: 'Bia', cadastro: '2026-12-03' }];
  const ats = [
    { id: '1', clienteId: 'c1', data: '2026-11-05', valor: 100, servico: 'Esmaltação' },
    { id: '2', clienteId: 'c1', data: '2026-12-05', valor: 100, servico: 'Esmaltação' },
    { id: '3', clienteId: 'c2', data: '2026-12-06', valor: 150, servico: 'Pedicure', creditoUsado: 10 },
  ];
  const gastos = [{ id: 'g', data: '2026-12-02', valor: 40, categoria: 'Aluguel' }, { id: 'g2', data: '2026-11-02', valor: 40, categoria: 'Aluguel' }];
  const r = relatorioMes('2026-12', { atendimentos: ats, gastos, regras: REGRAS_PADRAO, clientes, produtos: [] });
  assert.equal(r.resumo.receitas, 240);
  assert.equal(r.variacao.receitas, 1.4);
  assert.equal(r.clientesAtendidas, 2); assert.equal(r.clientesNovas, 1); assert.equal(r.clientesQueVoltaram, 1);
  assert.deepEqual(r.topClientes.map((c) => c.nome), ['Bia', 'Ana']);
  assert.equal(r.variacao.gastos, 0);
});

import { projecaoReceita as _proj, kpisCliente as _kc } from '../public/src/domain.js';
test('projecaoReceita soma realizado + agendado futuro', () => {
  const p = _proj('2026-12', {
    atendimentos: [{ id: 'a1', data: '2026-12-02', valor: 100 }],
    agendamentos: [{ id: 'g1', data: '2026-12-20', valor: 80, status: 'Confirmado' }],
    regras: REGRAS_PADRAO, hoje: '2026-12-10',
  });
  assert.equal(p.realizado, 100);
  assert.ok(p.projecao >= 100 && p.projecao <= 180);
});
test('projecaoReceita de mês passado = só realizado', () => {
  const p = _proj('2026-11', { atendimentos: [{ id: 'a', data: '2026-11-05', valor: 50 }], agendamentos: [], regras: REGRAS_PADRAO, hoje: '2026-12-10' });
  assert.equal(p.projecao, 50);
});
test('kpisCliente: total, ticket e frequência', () => {
  const k = _kc({ id: 'c1' }, [
    { clienteId: 'c1', data: '2026-10-01', valor: 100 },
    { clienteId: 'c1', data: '2026-10-21', valor: 60 },
  ], [], REGRAS_PADRAO, '2026-12-01');
  assert.equal(k.visitas, 2);
  assert.equal(k.total, 160);
  assert.equal(k.ticket, 80);
  assert.equal(k.freq, 20);
});

import { bloqueiosDoDia, choqueBloqueio, calendarioMes, comissoesMes, conflito as _conf, horariosLivres as _hl } from '../public/src/domain.js';
test('bloqueios semanais e pontuais', () => {
  const regras = { ...REGRAS_PADRAO, bloqueios: [
    { id: 'a', dias: [1, 2, 3, 4, 5, 6], inicio: '12:00', fim: '13:00', motivo: 'Almoço' },
    { id: 'b', data: '2026-12-24', motivo: 'Folga' },
  ] };
  assert.equal(bloqueiosDoDia(regras, '2026-12-21').length, 1); // segunda
  assert.equal(bloqueiosDoDia(regras, '2026-12-20').length, 0); // domingo
  assert.equal(bloqueiosDoDia(regras, '2026-12-24').some((b) => b.diaInteiro), true);
  assert.ok(choqueBloqueio(regras, '2026-12-21', '11:30', 60));
  assert.equal(choqueBloqueio(regras, '2026-12-21', '13:00', 60), null);
});
test('horariosLivres pula almoço e folga', () => {
  const regras = { ...REGRAS_PADRAO, online: { ativo: true, inicio: '10:00', fim: '15:00', passo: 60, dias: [1, 2, 3, 4, 5, 6], servicos: ['Esmaltação'], duracoes: { 'Esmaltação': 60 } },
    bloqueios: [{ id: 'a', dias: [1, 2, 3, 4, 5, 6], inicio: '12:00', fim: '13:00', motivo: 'Almoço' }, { id: 'b', data: '2026-12-24', motivo: 'Folga' }] };
  const l = _hl({ data: '2026-12-21', servico: 'Esmaltação', regras, agendamentos: [], hoje: '2026-12-16', agora: '08:00' });
  assert.deepEqual(l, ['10:00', '11:00', '13:00', '14:00']);
  assert.deepEqual(_hl({ data: '2026-12-24', servico: 'Esmaltação', regras, agendamentos: [], hoje: '2026-12-16', agora: '08:00' }), []);
});
test('conflito entre profissionais diferentes não existe', () => {
  const ags = [{ id: '1', data: '2026-12-21', hora: '10:00', duracao: 60, status: 'Agendado', profissionalId: 'p1' }];
  assert.equal(_conf({ id: '2', data: '2026-12-21', hora: '10:00', duracao: 60, profissionalId: 'p2' }, ags), null);
  assert.ok(_conf({ id: '2', data: '2026-12-21', hora: '10:00', duracao: 60, profissionalId: 'p1' }, ags));
  assert.ok(_conf({ id: '2', data: '2026-12-21', hora: '10:00', duracao: 60 }, ags));
});
test('calendarioMes conta por status', () => {
  const c = calendarioMes('2026-12', [
    { id: '1', data: '2026-12-21', status: 'Confirmado', valor: 50 }, { id: '2', data: '2026-12-21', status: 'Agendado', valor: 30 }, { id: '3', data: '2026-12-21', status: 'Solicitado' },
  ], { bloqueios: [{ id: 'b', data: '2026-12-24' }] });
  assert.deepEqual([c['2026-12-21'].confirmados, c['2026-12-21'].aConfirmar, c['2026-12-21'].pedidos, c['2026-12-21'].previsto], [1, 1, 1, 80]);
  assert.equal(c['2026-12-24'].folga, true);
});
test('comissoesMes', () => {
  const r = comissoesMes('2026-12', [
    { data: '2026-12-02', valor: 100, profissionalId: 'p1' }, { data: '2026-12-03', valor: 50, profissionalId: 'p1' }, { data: '2026-12-04', valor: 80 },
  ], { profissionais: [{ id: 'p1', nome: 'Ana', comissao: 40 }] });
  assert.equal(r.linhas[0].receita, 150);
  assert.equal(r.linhas[0].comissao, 60);
  assert.equal(r.semProfissional, 1);
});

import { mensagemLembrete as _ml } from '../public/src/domain.js';
test('mensagemLembrete usa nome, hora e salão', () => {
  const m = _ml({ hora: '14:30', servico: 'Manutenção' }, { nome: 'Joana Lima' }, { ...REGRAS_PADRAO, salao: 'Studio Bia' }, '2026-12-16');
  assert.match(m, /Joana/); assert.match(m, /14:30/); assert.match(m, /Studio Bia/);
});

import { lerAniversario as _la, diasParaAniversario as _dpa, aniversariantes as _an, mensagemAniversario as _ma } from '../public/src/domain.js';
test('aniversário: leitura, contagem e mensagem', () => {
  assert.equal(_la('23/5'), '05-23');
  assert.equal(_la('31/02'), null);
  assert.equal(_la('abc'), null);
  assert.equal(_dpa('12-20', '2026-12-16'), 4);
  assert.equal(_dpa('01-02', '2026-12-30'), 3); // vira o ano
  assert.equal(_dpa('12-16', '2026-12-16'), 0);
  const l = _an([{ id: '1', nome: 'A', aniversario: '12-18' }, { id: '2', nome: 'B', aniversario: '12-17' }, { id: '3', nome: 'C', aniversario: '06-01' }, { id: '4', nome: 'D' }], '2026-12-16', 7);
  assert.deepEqual(l.map((x) => x.c.id), ['2', '1']);
  assert.match(_ma({ nome: 'Joana Lima' }, { ...REGRAS_PADRAO, salao: 'Studio Bia' }), /Joana.*Studio Bia.*10%/s);
});

import { esperaCompativel as _ec, periodoDaHora as _pdh, mensagemVaga as _mv, listaEspera as _le } from '../public/src/domain.js';
test('lista de espera: período, serviço e consentimento', () => {
  assert.deepEqual(['08:00', '12:00', '17:59', '18:00'].map(_pdh), ['manha', 'tarde', 'tarde', 'noite']);
  const ok = { em: '2026-11-01', canal: 'salao' };
  const cs = [
    { id: '1', nome: 'A', espera: { desde: '2026-12-02', periodo: 'tarde', servico: '' }, consentimento: ok },
    { id: '2', nome: 'B', espera: { desde: '2026-12-01', periodo: 'qualquer', servico: 'Pedicure' }, consentimento: ok },
    { id: '3', nome: 'C', espera: { desde: '2026-12-03', periodo: 'manha' }, consentimento: ok },
    { id: '4', nome: 'D', espera: { desde: '2026-12-04', periodo: 'qualquer' }, consentimento: { ...ok, revogadoEm: '2026-12-05' } },
    { id: '5', nome: 'E' },
    { id: '6', nome: 'F (sem autorização registrada)', espera: { desde: '2026-12-01', periodo: 'qualquer' } },
  ];
  assert.deepEqual(_le(cs).map((x) => x.c.id), ['2', '6', '1', '3', '4']); // mais antiga primeiro (a lista mostra todas; quem não autorizou aparece marcada)
  assert.deepEqual(_ec(cs, { hora: '15:00', servico: 'Manutenção' }).map((x) => x.c.id), ['1']);
  assert.deepEqual(_ec(cs, { hora: '09:00', servico: 'Pedicure' }).map((x) => x.c.id), ['2', '3']);
  assert.match(_mv({ nome: 'Ana Lu' }, { ...REGRAS_PADRAO, salao: 'Studio Bia' }, 'amanhã às 15:00'), /Ana.*amanhã às 15:00.*Studio Bia/s);
});

import { csvContador as _csv } from '../public/src/domain.js';
test('csvContador: vírgula decimal, sem cliente, anti-fórmula', () => {
  const r = _csv('2026-12', {
    atendimentos: [{ data: '2026-12-02', servico: 'Esmaltação', valor: 100.5, creditoUsado: 10, pagamento: 'Pix', clienteId: 'x' }],
    gastos: [{ data: '2026-12-03', categoria: 'Material', descricao: '=HYPERLINK("x")', valor: 20, situacao: 'Pago' }],
  });
  assert.match(r.receitas, /2026-12-02;Esmaltação;100,50;10,00;90,50;Pix/);
  assert.ok(!r.receitas.includes('clienteId'));
  assert.match(r.despesas, /"'=HYPERLINK\(""x""\)"/);
  assert.ok(r.despesas.startsWith('\uFEFF'));
});

import { notaMedia as _nm, mensagemAvaliacao as _mav, kpisCliente as _kc2 } from '../public/src/domain.js';
test('avaliação: média e mensagem', () => {
  assert.equal(_nm([{ nota: 5 }, { nota: 4 }, {}]).media, 4.5);
  assert.equal(_nm([{}]), null);
  assert.match(_mav({ nome: 'Ana Lu' }, { ...REGRAS_PADRAO, salao: 'Studio Bia' }), /Ana.*Studio Bia/s);
  assert.equal(_kc2({ id: 'c' }, [{ clienteId: 'c', data: '2026-12-01', valor: 10, nota: 3 }], [], REGRAS_PADRAO, '2026-12-10').nota.media, 3);
});

import { pacotesAtivos as _pa, valorPorSessao as _vps, pacotesARealizar as _par, pacotesAtencao as _pat } from '../public/src/domain.js';
test('pacotes: sessões, validade e valor a realizar', () => {
  const c = { id: 'c', nome: 'Ana', pacotes: [
    { id: 'p1', nome: 'Manutenção', total: 4, usadas: 1, preco: 200, validade: '2026-12-25' },
    { id: 'p2', nome: 'Velho', total: 2, usadas: 0, preco: 100, validade: '2026-11-01' },
    { id: 'p3', nome: 'Acabando', total: 3, usadas: 2, preco: 150, validade: '2027-03-01' },
  ] };
  assert.deepEqual(_pa(c, '2026-12-16').map((p) => p.id), ['p1', 'p3']);
  assert.equal(_vps(c.pacotes[0]), 50);
  assert.equal(_par([c], '2026-12-16'), 3 * 50 + 1 * 50);
  const a = _pat([c], '2026-12-16');
  assert.deepEqual(a.vencendo.map((x) => x.p.id), ['p1']);
  assert.deepEqual(a.acabando.map((x) => x.p.id), ['p3']);
});

import { feriadosNacionais as _fn, bloqueiosDoDia as _bd } from '../public/src/domain.js';
test('feriados nacionais e bloqueio por período', () => {
  const f = _fn(2026).map((x) => x.data);
  assert.ok(f.includes('2026-04-03'), 'Sexta-feira Santa 2026');
  assert.ok(f.includes('2026-02-16') && f.includes('2026-02-17'), 'Carnaval 2026');
  assert.ok(f.includes('2026-12-25'));
  assert.ok(_fn(2027).map((x) => x.data).includes('2027-03-26'), 'Sexta-feira Santa 2027');
  const r = { bloqueios: [{ id: 'f', de: '2027-01-10', ate: '2027-01-20', motivo: 'Férias' }] };
  assert.equal(_bd(r, '2027-01-09').length, 0);
  assert.equal(_bd(r, '2027-01-10')[0].diaInteiro, true);
  assert.equal(_bd(r, '2027-01-20').length, 1);
  assert.equal(_bd(r, '2027-01-21').length, 0);
});

import { moduloAtivo as _ma2, MODULOS as _MOD } from '../public/src/domain.js';
test('módulos: tudo ligado por padrão, desliga só o que foi desligado', () => {
  assert.ok(_MOD.every(([m]) => _ma2({}, m)));
  assert.equal(_ma2({ modulos: { estoque: false } }, 'estoque'), false);
  assert.equal(_ma2({ modulos: { estoque: false } }, 'pacotes'), true);
});

test('acoesDoHorario: prazo mínimo para cancelar/remarcar e confirmação só de "Agendado"', async () => {
  const { acoesDoHorario, minutosAte } = await import('../public/src/domain.js');
  const regras = { online: { ativo: true, prazoCancelarH: 2 } };
  const ag = { status: 'Agendado', data: '2026-12-20', hora: '10:00', servico: 'Esmaltação' };
  assert.equal(minutosAte(ag, '2026-12-20', '08:00'), 120);
  const longe = acoesDoHorario(ag, regras, '2026-12-18', '09:00');
  assert.deepEqual([longe.confirmar, longe.cancelar, longe.remarcar], [true, true, true]);
  const perto = acoesDoHorario(ag, regras, '2026-12-20', '08:30');
  assert.deepEqual([perto.confirmar, perto.cancelar, perto.remarcar, perto.foraDoPrazo], [true, false, false, true]);
  assert.equal(acoesDoHorario({ ...ag, status: 'Confirmado' }, regras, '2026-12-18', '09:00').confirmar, false);
  assert.equal(acoesDoHorario({ ...ag, status: 'Cancelado' }, regras, '2026-12-18', '09:00').cancelar, false);
  assert.equal(acoesDoHorario(ag, { online: { ativo: false } }, '2026-12-18', '09:00').remarcar, false);
});

test('Pix: CRC16 confere com o vetor padrão e o código tem os campos obrigatórios', async () => {
  const { crc16, pixPayload, sinalValor, pixConfigurado } = await import('../public/src/domain.js');
  assert.equal(crc16('123456789'), '29B1');
  const p = pixPayload({ chave: 'ana@exemplo.com', nome: 'Estúdio Ana', cidade: 'São Paulo', valor: 16.5 });
  assert.ok(p.startsWith('000201') && p.includes('br.gov.bcb.pix') && p.includes('540516.50') && p.includes('STUDIO ANA') && p.includes('SAO PAULO'));
  assert.equal(crc16(p.slice(0, -4)), p.slice(-4));
  const regras = { online: { pix: { chave: 'ana@exemplo.com', sinalPct: 30 } } };
  assert.equal(sinalValor(regras, 55), 16.5); assert.equal(sinalValor(regras, 0), 0);
  assert.equal(pixConfigurado({ online: { pix: { chave: 'ab', sinalPct: 30 } } }), false);
});

test('fiado e caixa do dia: fiado só entra quando recebido; gift card/pacote não geram entrada; dinheiro esperado desconta saídas', async () => {
  const { aReceber, totalAReceber, caixaDoDia } = await import('../public/src/domain.js');
  const ats = [
    { id: '1', data: '2026-12-10', valor: 60, pagamento: 'PIX' },
    { id: '2', data: '2026-12-10', valor: 80, pagamento: 'Dinheiro' },
    { id: '3', data: '2026-12-10', valor: 50, pagamento: 'Fiado' },
    { id: '4', data: '2026-12-10', valor: 40, pagamento: 'Gift card' },
    { id: '5', data: '2026-12-01', valor: 70, pagamento: 'Fiado' },
    { id: '6', data: '2026-12-02', valor: 30, pagamento: 'Fiado', recebidoEm: '2026-12-10', recebidoForma: 'Dinheiro' },
  ];
  const gastos = [{ data: '2026-12-10', valor: 20, pagamento: 'Dinheiro' }, { data: '2026-12-10', valor: 99, pagamento: 'Boleto', situacao: 'A pagar' }];
  assert.deepEqual(aReceber(ats).map((a) => a.id), ['5', '3']);
  assert.equal(totalAReceber(ats), 120);
  const cx = caixaDoDia('2026-12-10', ats, gastos);
  assert.equal(cx.entradas.PIX, 60); assert.equal(cx.entradas.Dinheiro, 110);
  assert.equal(cx.total, 170); assert.equal(cx.totalSaidas, 20); assert.equal(cx.dinheiroEsperado, 90);
  assert.equal(cx.fiadoDoDia, 50); assert.equal(cx.semEntrada, 40);
});

test('comanda: vários serviços na mesma visita contam uma visita, mas cada serviço no seu relatório e lucro', async () => {
  const { itensDe, resumoMes, lucroPorServico, kpisCliente } = await import('../public/src/domain.js');
  const produtos = [{ id: 'p1', custo: 2 }];
  const comanda = { id: 'a', clienteId: 'c', data: '2026-12-10', servico: 'Esmaltação + Nail art', valor: 90, pagamento: 'PIX', itens: [{ servico: 'Esmaltação', valor: 60, consumo: [{ produtoId: 'p1', qtd: 5 }] }, { servico: 'Nail art', valor: 30 }], consumo: [{ produtoId: 'p1', qtd: 5 }] };
  const antigo = { id: 'b', clienteId: 'c', data: '2026-12-11', servico: 'Esmaltação', valor: 50, pagamento: 'PIX' };
  assert.deepEqual(itensDe(antigo).map((i) => i.servico), ['Esmaltação']);
  const r = resumoMes('2026-12', [comanda, antigo], [], {});
  assert.equal(r.atendimentos, 2); assert.equal(r.receitas, 140);
  assert.deepEqual(Object.fromEntries(r.porServico.map((x) => [x.nome, x.valor])), { 'Esmaltação': 110, 'Nail art': 30 });
  const lucro = Object.fromEntries(lucroPorServico('2026-12', [comanda, antigo], produtos).map((x) => [x.nome, x]));
  assert.equal(lucro['Esmaltação'].qtd, 2); assert.equal(lucro['Esmaltação'].custo, 10); assert.equal(lucro['Nail art'].receita, 30);
});

test('contatos: lê vCard e CSV, classifica importação sem duplicar e mescla clientes preservando consentimento', async () => {
  const C = await import('../public/src/contatos.js');
  const { aceitaMensagens } = await import('../public/src/domain.js');
  const vcf = 'BEGIN:VCARD\nFN:Ana Souza\nTEL;TYPE=CELL:(11) 91234-5678\nEND:VCARD\nBEGIN:VCARD\nN:Lima;Bia;;;\nTEL:+55 11 98888-0000\nEND:VCARD\nBEGIN:VCARD\nFN:Sem Fone\nEND:VCARD';
  const lista = C.lerVcf(vcf);
  assert.equal(lista.length, 3); assert.equal(lista[1].nome, 'Bia Lima');
  assert.equal(C.lerCsvContatos('Nome;Celular\nAna Souza;11 91234-5678\n"Lima, Bia";11988880000').length, 2);
  const existentes = [{ id: 'x', nome: 'ana souza', telefone: '+5511912345678' }];
  const cls = C.classificarImportacao([...lista, { nome: 'Bia Lima', telefone: '11 98888-0000' }, { nome: '', telefone: '1' }], existentes);
  assert.deepEqual(cls.map((x) => x.estado), ['existe', 'novo', 'novo-sem-telefone', 'repetido', 'sem-nome']);
  assert.equal(C.foneChave('(11) 91234-5678'), C.foneChave('+55 11 1234-5678'.replace('1234', '91234')) );
  const nova = C.novaClienteImportada(cls[1], '2026-12-17');
  assert.equal(aceitaMensagens(nova), false, 'importada não recebe mensagens até autorizar');
  assert.equal(aceitaMensagens({ ...nova, consentimento: { em: 'x', canal: 'salao' } }), true);
  const a = { id: 'a', nome: 'Ana Souza', telefone: '+5511912345678', consentimento: { em: 'x', canal: 'salao' } };
  const b = { id: 'b', nome: 'Ana S.', telefone: '11 91234-5678', aniversario: '05-23', consentimento: { em: 'y', canal: 'salao', revogadoEm: 'z' } };
  assert.equal(C.acharDuplicadas([a, b, { id: 'c', nome: 'Outra', telefone: '' }]).length, 1);
  const r = C.mesclarClientes(a, b, { atendimentos: [{ id: '1', clienteId: 'b' }, { id: '2', clienteId: 'a' }], agendamentos: [], fotos: [{ id: 'f', clienteId: 'b' }] });
  assert.equal(r.cliente.aniversario, '05-23'); assert.ok(r.cliente.consentimento.revogadoEm, 'revogação prevalece');
  const r2 = C.mesclarClientes(a, b, { vendas: [{ id: 'v', clienteId: 'b' }], clientes: [a, b, { id: 'z', indicadaPor: 'b' }] });
  assert.equal(r2.vendas[0].clienteId, 'a'); assert.equal(r2.indicadas[0].indicadaPor, 'a', 'indicações apontam para a cadastro que ficou');
  assert.equal(r.atendimentos.length, 1); assert.equal(r.atendimentos[0].clienteId, 'a'); assert.equal(r.fotos[0].clienteId, 'a'); assert.equal(r.removerId, 'b');
});

test('Google e endereço: só links https do Google; mensagem leva o link; {endereco} entra nos lembretes', async () => {
  const { linkGoogleValido, mensagemGoogle, linkComoChegar, mensagemLembrete, REGRAS_PADRAO } = await import('../public/src/domain.js');
  assert.ok(linkGoogleValido('https://g.page/r/abc/review')); assert.ok(linkGoogleValido('https://www.google.com/maps/place/x'));
  assert.equal(linkGoogleValido('http://g.page/r/abc'), null); assert.equal(linkGoogleValido('https://evil.com/google.com'), null); assert.equal(linkGoogleValido('javascript:alert(1)'), null);
  assert.ok(mensagemGoogle({ nome: 'Ana Souza' }, { salao: 'Studio', linkGoogle: 'https://g.page/r/abc' }).includes('https://g.page/r/abc'));
  assert.ok(linkComoChegar('Rua A, 10').includes('query=Rua%20A%2C%2010'));
  const m = mensagemLembrete({ hora: '10:00', servico: 'Esmaltação', data: '2026-12-20' }, { nome: 'Ana' }, { ...REGRAS_PADRAO, salao: 'S', endereco: 'Rua A, 10', mensagemLembrete: 'Te espero em {endereco}' }, '2026-12-20');
  assert.ok(m.includes('Rua A, 10'));
});

test('caixa com sinal: o sinal entra no dia em que foi recebido e é abatido no dia do atendimento', async () => {
  const { caixaDoDia, totalAReceber, csvContador } = await import('../public/src/domain.js');
  const recebidoEm = new Date('2026-12-08T15:00:00').getTime();
  const ags = [{ id: 'g', sinal: 15, sinalRecebidoEm: recebidoEm }];
  const ats = [{ id: 'a', data: '2026-12-10', valor: 60, pagamento: 'Dinheiro', sinalAbatido: 15, agendamentoId: 'g' }, { id: 'b', data: '2026-12-10', valor: 50, pagamento: 'Fiado', sinalAbatido: 10 }];
  assert.equal(caixaDoDia('2026-12-08', ats, [], ags).entradas.PIX, 15);
  assert.equal(caixaDoDia('2026-12-10', ats, [], ags).entradas.Dinheiro, 45);
  assert.equal(totalAReceber(ats), 40);
  assert.ok(csvContador('2026-12', { atendimentos: ats, gastos: [] }).receitas.includes('Fiado (a receber)'));
});

test('pedido com sinal expira e intervalo entre atendimentos afasta horários', async () => {
  const { pedidoExpirado, horariosLivres } = await import('../public/src/domain.js');
  const regras = { online: { ativo: true, prazoSinalH: 12, intervaloMin: 15, inicio: '09:00', fim: '13:00', passo: 30, dias: [0, 1, 2, 3, 4, 5, 6], antecedenciaH: 0, maxDias: 30, servicos: ['Esmaltação'] } };
  const ag = { status: 'Solicitado', sinal: 15, criadoEm: 1000 };
  assert.equal(pedidoExpirado(ag, regras, 1000 + 11 * 3600_000), false);
  assert.equal(pedidoExpirado(ag, regras, 1000 + 13 * 3600_000), true);
  assert.equal(pedidoExpirado({ ...ag, sinalRecebidoEm: 5 }, regras, 1000 + 13 * 3600_000), false);
  assert.equal(pedidoExpirado({ ...ag, sinal: 0 }, regras, 1000 + 13 * 3600_000), false);
  const existente = [{ id: 'x', data: '2026-12-30', hora: '10:00', duracao: 60, status: 'Agendado' }];
  const sem = horariosLivres({ data: '2026-12-30', servico: 'Esmaltação', regras: { online: { ...regras.online, intervaloMin: 0 } }, agendamentos: existente, hoje: '2026-12-17', agora: '08:00' });
  const com = horariosLivres({ data: '2026-12-30', servico: 'Esmaltação', regras, agendamentos: existente, hoje: '2026-12-17', agora: '08:00' });
  assert.ok(sem.includes('09:00') && sem.includes('11:00'));
  assert.ok(!com.includes('09:00') && !com.includes('11:00') && com.includes('12:00'));
});

test('pacotes append-only escolhem vencimento mais próximo e calculam saldo', async () => {
  const { saldoPacote, escolherPacoteElegivel, migrarPacoteLegado } = await import('../public/src/domain.js');
  const consumos = [{ pacoteId: 'p1', atendimentoId: 'a1' }];
  const estornos = [{ pacoteId: 'p1', consumoId: 'c1' }];
  assert.equal(saldoPacote({ id: 'p1', total: 4 }, consumos, estornos), 4);
  const cliente = { id: 'c1', pacotes: [{ id: 'legado', total: 4, usadas: 1, validade: '2026-12-31' }] };
  const contratos = [
    { id: 'p6', clienteId: 'c1', total: 6, validadeEm: '2027-01-10T10:00:00.000Z' },
    { id: 'p4', clienteId: 'c1', total: 4, validadeEm: '2026-12-25T10:00:00.000Z' },
  ];
  assert.equal(escolherPacoteElegivel(cliente, '2026-12-24', contratos, [], []).id, 'p4');
  assert.equal(migrarPacoteLegado({ id: 'l1', total: 4, usadas: 1, preco: 200, validade: '2026-12-31' }, 'c1').id, 'contrato-legado-l1');
});

test('cancelamentos por origem, retenção e lista de bloqueio', async () => {
  const { cancelamentosPorMes, retencaoMes, clienteBloqueada } = await import('../public/src/domain.js');
  const ags = [{ status: 'Cancelado', data: '2026-12-05', canceladoPor: 'cliente' }, { status: 'Cancelado', data: '2026-12-06', canceladoPor: 'salao' }, { status: 'Cancelado', data: '2026-12-07' }, { status: 'Cancelado', data: '2026-12-08', canceladoPor: 'expirou' }, { status: 'Agendado', data: '2026-12-09' }];
  const dez = cancelamentosPorMes('2026-12', ags).at(-1);
  assert.deepEqual([dez.cliente, dez.salao, dez.expirou, dez.total], [1, 2, 1, 4]);
  const clientes = [{ id: 'a', nome: 'A' }, { id: 'b', nome: 'B' }, { id: 'c', nome: 'C' }];
  const ats = [{ clienteId: 'a', data: '2026-11-10' }, { clienteId: 'b', data: '2026-11-12' }, { clienteId: 'a', data: '2026-12-02' }, { clienteId: 'c', data: '2026-08-01' }];
  const r = retencaoMes('2026-12', clientes, ats, '2026-12-17');
  assert.equal(r.base, 2); assert.equal(r.voltaram, 1); assert.equal(r.taxa, 0.5); assert.deepEqual(r.inativas.map((x) => x.c.id), ['c']);
  assert.equal(clienteBloqueada([{ telefone: '+5511912345678', bloqueioOnline: { em: 'x' } }], '5511912345678'), true);
  assert.equal(clienteBloqueada([{ telefone: '+5511912345678', bloqueioOnline: { em: 'x' } }], '(11) 1234-5678'), true);
  assert.equal(clienteBloqueada([{ telefone: '+5511912345678' }], '5511912345678'), false);
});

test('venda de produto: entra nas receitas e no caixa, baixa o estoque, e não distorce o ticket dos serviços', async () => {
  const { resumoMes, estoqueAtual, caixaDoDia, serieMeses } = await import('../public/src/domain.js');
  const ats = [{ id: 'a', data: '2026-12-10', valor: 100, pagamento: 'PIX', servico: 'X' }];
  const vendas = [{ id: 'v', data: '2026-12-10', produtoId: 'p1', qtd: 2, valor: 40, pagamento: 'Dinheiro', criadoEm: 2000 }];
  const r = resumoMes('2026-12', ats, [], {}, [], '2026-12-17', vendas);
  assert.equal(r.vendasProdutos, 40); assert.equal(r.receitas, 140); assert.equal(r.ticket, 100);
  assert.equal(estoqueAtual({ id: 'p1', qtd: 5, contadoEm: 1000 }, [], vendas), 3);
  assert.equal(estoqueAtual({ id: 'p1', qtd: 5, contadoEm: 3000 }, [], vendas), 5, 'venda anterior à contagem não conta');
  const cx = caixaDoDia('2026-12-10', ats, [], [], vendas);
  assert.equal(cx.entradas.Dinheiro, 40); assert.equal(cx.total, 140);
  assert.equal(serieMeses(1, '2026-12', ats, [], vendas)[0].receita, 140);
});


test('catálogo de serviços mantém preço e duração do online e preserva serviço legado', () => {
  const regrasCatalogo = {
    online: {
      precos: { 'Esmaltação': 55 },
      duracoes: { 'Esmaltação': 40, 'Banho Gel': 75 },
    },
    catalogo: [
      { nome: 'Banho Gel', preco: 130, dur: 90 },
      { nome: 'Esmaltação' },
      { nome: 'Serviço sem preço' },
      { nome: 'Outro', preco: 999, dur: 999 },
      null,
    ],
  };
  assert.deepEqual(catalogoServicos(regrasCatalogo), [
    { nome: 'Banho Gel', dur: 90, preco: 130 },
    { nome: 'Esmaltação', dur: 40, preco: 55 },
    { nome: 'Serviço sem preço', dur: 60, preco: 0 },
  ]);
  assert.deepEqual(
    servicosDoSalao(regrasCatalogo, 'Serviço antigo'),
    ['Banho Gel', 'Esmaltação', 'Serviço sem preço', 'Serviço antigo', 'Outro'],
  );
  assert.equal(precoPadraoServico(regrasCatalogo, 'Banho Gel'), 130);
  assert.equal(duracaoPadraoServico(regrasCatalogo, 'Banho Gel'), 90);

  const padrao = catalogoServicos({});
  assert.ok(padrao.length > 0);
  assert.equal(padrao.some((x) => x.nome === 'Outro'), false);
  assert.equal(precoPadraoServico({}, 'Serviço inexistente'), 0);
  assert.equal(duracaoPadraoServico({}, 'Serviço inexistente'), 60);
});

test('estimativa de antecedência distingue o limite de 24h sem substituir a validação do servidor', () => {
  const ag = { data: '2026-12-30', hora: '12:00' };
  const atendimento = new Date('2026-12-30T12:00:00').getTime();
  const limite = 24 * 60 * 60 * 1000;

  assert.deepEqual(antecedenciaCancelamento(ag, atendimento - limite), {
    diferencaMs: limite,
    categoria: 'no_limite_exato',
  });
  assert.equal(antecedenciaCancelamento(ag, atendimento - limite + 1).categoria, 'menos_de_24h');
  assert.equal(antecedenciaCancelamento(ag, atendimento - limite - 1).categoria, 'mais_de_24h');
  assert.equal(antecedenciaCancelamento({}, atendimento), null);
  assert.equal(antecedenciaCancelamento({ data: '2026-99-99', hora: '99:99' }, atendimento), null);
});

test('pacotes migrados descontam sessões anteriores e não duplicam legado em KPIs e seleção', async () => {
  const { saldoPacote, escolherPacoteElegivel, pacotesARealizar, pacotesAtencao } = await import('../public/src/domain.js');
  const cliente = { id: 'cliente-migrado', pacotes: [{ id: 'legado-1', total: 4, usadas: 2, preco: 200, validade: '2026-12-31' }] };
  const contrato = { id: 'contrato-legado-legado-1', clienteId: cliente.id, total: 4, usadasMigradas: 2, preco: 200, validade: '2026-12-31', migradoDe: 'legado-1' };
  const consumos = [{ id: 'consumo-1', pacoteId: contrato.id, atendimentoId: 'atendimento-1' }];
  assert.equal(saldoPacote(contrato, consumos, []), 1);
  assert.equal(escolherPacoteElegivel(cliente, '2026-12-29', [contrato], consumos, []).id, contrato.id);
  assert.equal(pacotesARealizar([cliente], '2026-12-29', [contrato], consumos, []), 50);
  const atencao = pacotesAtencao([cliente], '2026-12-29', [contrato], consumos, []);
  assert.equal(atencao.vencendo.length, 1);
  assert.equal(atencao.vencendo[0].restante, 1);
  assert.equal(atencao.acabando.length, 1);
});

test('estorno pendente não devolve saldo confirmado nem altera indicadores de pacote', async () => {
  const { saldoPacote, pacotesARealizar, pacotesAtencao } = await import('../public/src/domain.js');
  const pacote = { id: 'p1', clienteId: 'c1', total: 6, usadasMigradas: 2, preco: 300, validadeEm: '2027-01-05' };
  const consumos = [{ id: 'cons1', pacoteId: 'p1' }, { id: 'cons2', pacoteId: 'p1' }];
  const estornos = [
    { id: 'est1', pacoteId: 'p1', consumoId: 'cons1', sujo: 0 },
    { id: 'est-pendente', pacoteId: 'p1', consumoId: 'cons2', sujo: 1 },
  ];
  assert.equal(saldoPacote(pacote, consumos, estornos), 3);
  assert.equal(pacotesARealizar([{ id: 'c1', pacotes: [] }], '2026-12-28', [pacote], consumos, estornos), 150);
  const atencao = pacotesAtencao([{ id: 'c1', pacotes: [] }], '2026-12-28', [pacote], consumos, estornos);
  assert.equal(atencao.vencendo.length, 1);
  assert.equal(atencao.vencendo[0].restante, 3);
  assert.equal(saldoPacote(pacote, consumos, estornos.map((e) => ({ ...e, sujo: 0 }))), 4);
});

test('estorno de pacote vencido devolve saldo histórico sem reativar o contrato', async () => {
  const { saldoPacote, escolherPacoteElegivel } = await import('../public/src/domain.js');
  const pacote = { id: 'p-vencido', clienteId: 'c1', total: 4, usadasMigradas: 1, preco: 200, validadeEm: '2026-12-27' };
  const consumos = [{ id: 'cons-vencido', pacoteId: pacote.id }];
  const estornos = [{ id: 'est-vencido', pacoteId: pacote.id, consumoId: 'cons-vencido', sujo: 0 }];
  assert.equal(saldoPacote(pacote, consumos, estornos), 3);
  assert.equal(escolherPacoteElegivel({ id: 'c1', pacotes: [] }, '2026-12-28', [pacote], consumos, estornos), null);
  assert.equal(pacote.validadeEm, '2026-12-27');
});

test('validade civil considera o último dia inteiro e rejeita datas inválidas', async () => {
  const { dataCivilISO, validadeCivilISO, pacoteDentroValidade } = await import('../public/src/domain.js');
  assert.equal(dataCivilISO('2026-02-30'), null);
  assert.equal(dataCivilISO('2026-12-29T00:30:00.000Z'), '2026-12-29');
  const pacote = { validade: '2026-12-29', validadeEm: '2026-12-29T00:30:00.000Z' };
  assert.equal(validadeCivilISO(pacote), '2026-12-29');
  assert.equal(pacoteDentroValidade(pacote, '2026-12-29'), true);
  assert.equal(pacoteDentroValidade(pacote, '2026-12-30'), false);
  assert.equal(pacoteDentroValidade({ validade: '2026-02-30' }, '2026-02-28'), false);
});


test('validade de pacotes usa data civil do salão, inclusive no último dia', async () => {
  const { dataCivilISO, pacoteDentroValidade } = await import('../public/src/domain.js');
  assert.equal(dataCivilISO('2026-12-29'), '2026-12-29');
  assert.equal(dataCivilISO('2026-13-01'), null);
  assert.equal(pacoteDentroValidade({ validade: '2026-12-29', validadeEm: '2026-12-29T00:30:00.000Z' }, '2026-12-29'), true);
  assert.equal(pacoteDentroValidade({ validadeEm: '2026-12-29T00:30:00.000Z' }, '2026-12-29'), true);
  assert.equal(pacoteDentroValidade({ validade: '2026-12-28' }, '2026-12-29'), false);
  assert.equal(pacoteDentroValidade({ validade: 'data-invalida' }, '2026-12-29'), false);
  assert.equal(pacoteDentroValidade({ validade: '2026-02-30' }, '2026-12-29'), false);
  assert.equal(pacoteDentroValidade({ validade: '2026-02-30', validadeEm: '2026-12-29T00:30:00.000Z' }, '2026-12-29'), false, 'data civil inválida não pode ser mascarada pela data legada');
});
