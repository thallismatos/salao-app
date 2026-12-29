// Congela os totais financeiros calculados a partir de registros no formato atual.
// Depois da mudança para recebimentos, os mesmos dados antigos precisam dar os mesmos números.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as d from '../public/src/domain.js';

const HOJE = '2026-12-23';
const sinalEm = Date.parse('2026-12-20T12:00:00-03:00');
const atendimentos = [
  { id: 'a1', data: '2026-12-23', servico: 'Gel', valor: 85, pagamento: 'PIX', sinalAbatido: 25, profissionalId: 'p1', clienteId: 'c1' },
  { id: 'a2', data: '2026-12-23', servico: 'Gel', valor: 100, pagamento: 'Gift card', giftValor: 60, pagamentoRestante: 'Fiado', clienteId: 'c2' },
  { id: 'a3', data: '2026-12-10', servico: 'Pé', valor: 50, pagamento: 'Fiado', creditoUsado: 10, profissionalId: 'p1', clienteId: 'c1' },
  { id: 'a4', data: '2026-11-15', servico: 'Mão', valor: 40, pagamento: 'Dinheiro', clienteId: 'c2' },
  { id: 'a5', data: '2026-12-23', servico: 'Mão', valor: 30, pagamento: 'Pacote', clienteId: 'c3' },
];
const gastos = [{ id: 'g1', data: '2026-12-23', categoria: 'Material', valor: 20, pagamento: 'Dinheiro' }];
const agendamentos = [
  { id: 'x1', data: '2026-12-28', status: 'Agendado', valor: 90, sinal: 30, sinalRecebidoEm: sinalEm },
  { id: 'x2', data: '2026-12-29', status: 'Confirmado', valor: 60 },
];
const regras = { profissionais: [{ id: 'p1', nome: 'Ana', comissao: 10 }] };

test('resumo do mês, série e relatório por forma de pagamento', () => {
  const r = d.resumoMes('2026-12', atendimentos, gastos, regras, [], HOJE, []);
  assert.deepEqual([r.faturamento, r.descontos, r.receitas, r.gastos, r.resultado, r.atendimentos, r.ticket], [265, 10, 255, 20, 235, 4, 66.25]);
  assert.deepEqual(r.porPagamento.map((p) => [p.nome, p.valor]), [['Gift card', 100], ['PIX', 85], ['Fiado', 50], ['Pacote', 30]]);
  assert.deepEqual(d.serieMeses(2, '2026-12', atendimentos, gastos).map((m) => [m.ym, m.receita, m.gasto]), [['2026-11', 40, 0], ['2026-12', 255, 20]]);
});

test('caixa do dia, inclusive o dia em que o sinal entrou', () => {
  const c = d.caixaDoDia(HOJE, atendimentos, gastos, agendamentos);
  assert.deepEqual([c.entradas, c.saidas, c.total, c.saldo, c.dinheiroEsperado, c.semEntrada, c.fiadoDoDia], [{ PIX: 60 }, { Dinheiro: 20 }, 60, 40, -20, 90, 40]);
  assert.deepEqual(d.caixaDoDia('2026-12-20', atendimentos, gastos, agendamentos).entradas, { PIX: 30 });
});

test('a receber, comissão e projeção', () => {
  assert.equal(d.totalAReceber(atendimentos), 80);
  const com = d.comissoesMes('2026-12', atendimentos, regras);
  assert.deepEqual([com.linhas[0].receita, com.totalComissao, com.semProfissional], [125, 12.5, 2]);
  const p = d.projecaoReceita('2026-12', { atendimentos, agendamentos, regras, hoje: HOJE });
  assert.deepEqual([p.realizado, p.agendado, p.projecao], [255, 150, 405]);
});

test('recebimentos append-only calculam saldo, estorno e caixa novo sem alterar o legado', () => {
  const atendimento = { id: 'novo-a1', data: '2026-12-23', servico: 'Gel', valor: 42, pagamento: 'Fiado' };
  const recebimentos = [
    { id: 'rec-1', atendimentoId: 'novo-a1', valor: 20, metodo: 'PIX', data: '2026-12-20' },
    { id: 'rec-2', atendimentoId: 'novo-a1', valor: 22, metodo: 'Dinheiro', data: '2026-12-23' },
  ];
  const estornos = [{ id: 'est-1', recebimentoId: 'rec-1', atendimentoId: 'novo-a1', valor: 10, metodo: 'PIX', data: '2026-12-24' }];
  assert.equal(d.recebidoAtendimento(atendimento, recebimentos, estornos), 32);
  assert.equal(d.situacaoFinanceira(atendimento, recebimentos, estornos), 'estornado_parcial');
  assert.equal(d.totalAReceber([atendimento], recebimentos, estornos), 10);
  const caixa = d.caixaDoDia('2026-12-23', [atendimento], [], [], [], [], recebimentos, estornos);
  assert.deepEqual(caixa.entradas, { Dinheiro: 22 });
});

test('previsão de caixa', () => {
  const f = d.fluxoDeCaixa(HOJE, { atendimentos, agendamentos, gastos });
  assert.deepEqual(f.totais, { entradas: 120, saidas: 0, saldo: 120, saldoComFiado: 200 });
  // inclui o fiado que sobrou depois do gift card: é o mesmo total da lista "a receber"
  assert.equal(f.fiado, 80);
  assert.equal(f.fiado, d.totalAReceber(atendimentos));
});

test('CSV de receitas para o contador', () => {
  assert.deepEqual(d.csvContador('2026-12', { atendimentos, gastos }).receitas.trim().split('\r\n').slice(1), [
    '2026-12-10;Pé;50,00;10,00;40,00;Fiado (a receber)',
    '2026-12-23;Gel;85,00;0,00;85,00;PIX',
    '2026-12-23;Gel;100,00;0,00;100,00;Fiado (a receber)',
    '2026-12-23;Mão;30,00;0,00;30,00;Pacote',
  ]);
});


test('KPIs do negócio conciliam receita por hora, ocupação, retorno e custo fixo', () => {
  const ats = [
    { id: 'a1', data: '2026-12-02', clienteId: 'c1', valor: 100, creditoUsado: 10 },
    { id: 'a2', data: '2026-12-03', clienteId: 'c2', valor: 50 },
    { id: 'ant', data: '2026-11-20', clienteId: 'c1', valor: 80 },
  ];
  const ags = [
    { id: 'g1', data: '2026-12-02', status: 'Concluído', atendimentoId: 'a1', duracao: 60 },
    { id: 'g2', data: '2026-12-03', status: 'Confirmado', duracao: 60 },
    { id: 'g3', data: '2026-12-11', status: 'Confirmado', duracao: 120 },
    { id: 'g4', data: '2026-12-04', status: 'Cancelado', duracao: 60 },
  ];
  const clientes = [
    { id: 'c1', cadastro: '2026-12-01' },
    { id: 'c2', cadastro: '2026-12-02', indicadaPor: 'c1' },
    { id: 'c3', cadastro: '2026-11-01' },
  ];
  const k = d.kpisNegocio('2026-12', {
    atendimentos: ats,
    gastos: [
      { data: '2026-12-02', valor: 20, tipo: 'Fixo' },
      { data: '2026-12-03', valor: 10, tipo: 'Variável' },
    ],
    agendamentos: ags,
    clientes,
    regras: { online: { dias: [2, 3, 4], inicio: '09:00', fim: '10:00' } },
    hoje: '2026-12-10',
  });

  assert.deepEqual(
    [k.ticket, k.atendimentos, k.equilibrio, k.equilibrioPct],
    [75, 2, 1, 2],
  );
  assert.equal(k.receitaPorHora, 90, 'considera apenas atendimento concluído vinculado ao agendamento');
  assert.equal(k.ocupacao, 1 / 3, 'considera expediente até hoje e ignora cancelados e datas futuras');
  assert.deepEqual([k.clientesAtendidas, k.clientesQueVoltaram, k.taxaRetorno], [2, 1, 0.5]);
  assert.deepEqual([k.novas, k.indicacoes, k.totalClientes], [2, 1, 3]);
  assert.equal(k.custoFixoPct, 20 / 140);
  assert.equal(k.porDiaSemana.reduce((s, x) => s + x.valor, 0), 140);
});


test('despesas fixas respeitam vencimento, limite do mês e prevenção de duplicidade', () => {
  const fixas = [
    { id: 'aluguel', descricao: 'Aluguel', categoria: 'Aluguel', valor: 900, dia: 5, ultimoMes: '2026-11' },
    { id: 'internet', descricao: 'Internet', valor: 100, dia: 31, ultimoMes: '2026-11' },
    { id: 'ja-lancada', valor: 80, dia: 1, ultimoMes: '2026-12' },
    { id: 'inativa', valor: 50, dia: 1, ativo: false },
  ];

  assert.deepEqual(d.fixasParaLancar(fixas, '2026-12-04'), []);
  const noVencimento = d.fixasParaLancar(fixas, '2026-12-05');
  assert.equal(noVencimento.length, 1);
  assert.deepEqual(
    [noVencimento[0].fixaId, noVencimento[0].gasto.id, noVencimento[0].gasto.data, noVencimento[0].gasto.valor, noVencimento[0].gasto.tipo],
    ['aluguel', 'fx-aluguel-2026-12', '2026-12-05', 900, 'Fixo'],
  );

  assert.deepEqual(d.fixasParaLancar(fixas, '2026-12-27').map((x) => x.fixaId), ['aluguel']);
  assert.deepEqual(d.fixasParaLancar(fixas, '2026-12-28').map((x) => x.fixaId), ['aluguel', 'internet']);
  assert.equal(d.totalFixas(fixas), 1080);
});
