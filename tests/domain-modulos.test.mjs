import test from 'node:test';
import assert from 'node:assert/strict';
import { hojeISO, diasEntre, somarDias, fmtData, diaSemana, rotuloMes, mesesAtras, dataCivilISO } from '../public/src/domain/datas.js';
import { fmtBRL, parseValor, primeiroNome, slugify } from '../public/src/domain/formatacao.js';
import { tokenSeguro, novoId, codigoQR, lerCodigoQR } from '../public/src/domain/identificadores.js';

test('módulo de datas mantém calendário ISO local', () => {
  assert.equal(hojeISO(new Date(2026, 11, 18)), '2026-12-18');
  assert.equal(diasEntre('2026-12-17', '2026-12-18'), 1);
  assert.equal(somarDias('2026-12-18', 2), '2026-12-20');
  assert.equal(fmtData('2026-12-18'), '18/12/2026');
  assert.equal(dataCivilISO('2026-12-29'), '2026-12-29');
  assert.equal(dataCivilISO('2026-12-29T02:00:00.000Z', 'America/Sao_Paulo'), '2026-12-28');
  assert.equal(dataCivilISO('2026-12-30T02:59:59.000Z', 'America/Sao_Paulo'), '2026-12-29');
  assert.equal(dataCivilISO('2026-02-31'), '');
  assert.equal(diaSemana('2026-12-18'), 'sexta');
  assert.equal(rotuloMes('2026-12'), 'dez');
  assert.equal(mesesAtras('2026-01', 1), '2025-12');
});

test('módulo de formatação preserva valores brasileiros e normalização', () => {
  assert.equal(fmtBRL(12.5), 'R$ 12,50');
  assert.equal(parseValor('1.234,56'), 1234.56);
  assert.equal(primeiroNome('Maria Silva'), 'Maria');
  assert.equal(slugify('Salão da Glícea'), 'salao-da-glicea');
});

test('módulo de identificadores gera tokens e mantém formato do QR', () => {
  assert.match(tokenSeguro(20), /^[a-z2-9]{20}$/);
  assert.match(novoId(), /^[a-z2-9]{10}$/);
  assert.equal(codigoQR({ id: 'abc123' }), 'SALAO:abc123');
  assert.equal(lerCodigoQR('SALAO:abc123'), 'abc123');
  assert.equal(lerCodigoQR('texto inválido'), null);
});

import { minutos, horaDe, agendaDoDia, conflito, bloqueiosDoDia, feriadosNacionais, choqueBloqueio, proximoAgendamento, quando, minutosAte } from '../public/src/domain/agenda.js';

test('módulo de agenda converte horários, ordena e detecta conflitos', () => {
  assert.equal(minutos('09:30'), 570);
  assert.equal(horaDe(570), '09:30');
  const ags = [
    { id: 'b', data: '2026-12-18', hora: '10:00', duracao: 60, status: 'Agendado' },
    { id: 'a', data: '2026-12-18', hora: '09:00', duracao: 60, status: 'Confirmado' },
  ];
  assert.deepEqual(agendaDoDia(ags, '2026-12-18').map((a) => a.id), ['a', 'b']);
  assert.equal(conflito({ id: 'novo', data: '2026-12-18', hora: '09:30', duracao: 30 }, ags).id, 'a');
  assert.equal(conflito({ id: 'novo', data: '2026-12-18', hora: '11:00', duracao: 30 }, ags), null);
});

test('módulo de agenda calcula bloqueios, feriados e horário seguinte', () => {
  const regras = { bloqueios: [
    { id: 'pontual', data: '2026-12-18', inicio: '12:00', fim: '13:00' },
    { id: 'semanal', dias: [5] },
  ] };
  assert.equal(bloqueiosDoDia(regras, '2026-12-18').length, 2);
  assert.equal(choqueBloqueio(regras, '2026-12-18', '12:30', 30).id, 'pontual');
  assert.ok(feriadosNacionais(2026).some((f) => f.nome === 'Natal' && f.data === '2026-12-25'));
  const ag = { id: 'x', clienteId: 'c1', data: '2026-12-19', hora: '14:00', status: 'Agendado' };
  assert.equal(proximoAgendamento([ag], 'c1', '2026-12-18').id, 'x');
  assert.equal(quando(ag, '2026-12-18'), 'amanhã às 14:00');
  assert.equal(minutosAte(ag, '2026-12-19', '13:00'), 60);
});

import { statsCliente, saldoCredito, lerAniversario, diasParaAniversario, aniversariantes, aceitaMensagens, pacoteAtivo, pacoteElegivel, pacotesARealizar, saldoPacote, pacotesAtencao, escolherPacoteElegivel } from '../public/src/domain/clientes.js';

test('módulo de clientes calcula fidelidade, cashback e consentimento', () => {
  const cliente = { id: 'c1' };
  const atendimentos = [
    { clienteId: 'c1', data: '2026-12-01', valor: 100, pagamento: 'PIX' },
    { clienteId: 'c2', data: '2026-12-02', valor: 50, pagamento: 'PIX' },
  ];
  const regras = { visitasPremio: 6, diasLembrar: 12, diasSumida: 45, cashbackPct: 5, bonusIndicacao: 10 };
  assert.equal(statsCliente(cliente, atendimentos, regras, '2026-12-18').situacao, 'Chamar');
  assert.equal(saldoCredito(cliente, [], atendimentos, regras).cashback, 5);
  assert.equal(aceitaMensagens({ importada: true }), false);
  assert.equal(aceitaMensagens({ consentimento: { revogadoEm: '2026-01-01' } }), false);
  assert.equal(aceitaMensagens({ consentimento: { aceitoEm: '2026-01-01' } }), true);
});

test('módulo de clientes trata aniversários e pacotes', () => {
  assert.equal(lerAniversario('18/12'), '12-18');
  assert.equal(diasParaAniversario('12-20', '2026-12-18'), 2);
  assert.equal(aniversariantes([{ id: 'c', aniversario: '12-20' }], '2026-12-18')[0].c.id, 'c');
  assert.equal(pacoteAtivo({ total: 5, usadas: 2, validade: '2026-12-31' }, '2026-12-18'), true);
  assert.equal(pacoteAtivo({ total: 1, usadas: 0, validade: '2026-12-29T02:00:00.000Z' }, '2026-12-29'), false);
  assert.equal(pacoteElegivel({ total: 1, usadas: 0, validadeEm: '2026-12-29T02:00:00.000Z' }, '2026-12-29'), false);
  assert.equal(pacotesARealizar([{ pacotes: [{ total: 5, usadas: 2, preco: 100, validade: '2026-12-31' }] }], '2026-12-18'), 60);
});

import { consumoDoServico, estoqueAtual, estoqueBaixo, custoDoConsumo, itensDe, lucroPorServico } from '../public/src/domain/estoque.js';

test('módulo de estoque calcula ficha técnica, saldo e alerta de reposição', () => {
  const regras = { fichas: { Esmaltação: [{ produtoId: 'p1', qtd: 2 }, { produtoId: '', qtd: 1 }, { produtoId: 'p2', qtd: 0 }] } };
  assert.deepEqual(consumoDoServico(regras, 'Esmaltação'), [{ produtoId: 'p1', qtd: 2 }]);
  const produto = { id: 'p1', qtd: 10, minimo: 4, contadoEm: 1000 };
  const atendimentos = [{ criadoEm: 500, consumo: [{ produtoId: 'p1', qtd: 3 }] }, { criadoEm: 1500, consumo: [{ produtoId: 'p1', qtd: 2 }] }];
  const vendas = [{ produtoId: 'p1', qtd: 1, criadoEm: 1600 }];
  assert.equal(estoqueAtual(produto, atendimentos, vendas), 7);
  assert.equal(estoqueBaixo([{ ...produto, qtd: 6 }], atendimentos, vendas)[0].atual, 3);
});

test('módulo de estoque calcula custos e lucro por serviço com comanda e legado', () => {
  const produtos = [{ id: 'p1', custo: 2 }];
  assert.equal(custoDoConsumo([{ produtoId: 'p1', qtd: 3 }], produtos), 6);
  assert.deepEqual(itensDe({ servico: 'Pedicure', valor: 50 })[0], { servico: 'Pedicure', valor: 50, consumo: undefined });
  const linhas = lucroPorServico('2026-12', [
    { data: '2026-12-01', servico: 'Esmaltação', valor: 50, consumo: [{ produtoId: 'p1', qtd: 2 }] },
    { data: '2026-11-30', servico: 'Pedicure', valor: 100 },
  ], produtos);
  assert.equal(linhas.length, 1);
  assert.equal(linhas[0].lucro, 46);
});

import { statusPresente, comissoesMes, resumoMes, serieMeses, taxaFaltaRecente, projecaoReceita, csvContador, aReceber, totalAReceber, caixaDoDia } from '../public/src/domain/financeiro.js';

test('módulo financeiro calcula comissão, resumo mensal e série histórica', () => {
  const atendimentos = [
    { id: 'a1', data: '2026-12-02', profissionalId: 'p1', servico: 'Manicure', valor: 100, creditoUsado: 10, pagamento: 'PIX' },
    { id: 'a2', data: '2026-12-03', profissionalId: 'p1', servico: 'Pedicure', valor: 50, pagamento: 'Dinheiro' },
  ];
  const regras = { meta: 200, profissionais: [{ id: 'p1', nome: 'Ana', comissao: 40 }] };
  assert.equal(comissoesMes('2026-12', atendimentos, regras).totalComissao, 56);
  const resumo = resumoMes('2026-12', atendimentos, [{ data: '2026-12-04', valor: 20, categoria: 'Produtos' }], regras);
  assert.equal(resumo.receitas, 140);
  assert.equal(resumo.resultado, 120);
  assert.equal(resumo.ticket, 75);
  assert.deepEqual(serieMeses(1, '2026-12', atendimentos, [], [])[0], { ym: '2026-12', rotulo: 'dez', receita: 140, gasto: 0 });
});

test('módulo financeiro mantém gift card, projeção e taxa de faltas', () => {
  const atendimentos = [{ data: '2026-12-01', valor: 100, creditoUsado: 0, giftId: 'g1', giftValor: 20 }];
  assert.equal(statusPresente({ id: 'g1', valor: 100 }, atendimentos, '2026-12-18').saldo, 80);
  const ags = [
    ...Array.from({ length: 5 }, (_, i) => ({ data: `2026-12-0${i + 1}`, status: i < 2 ? 'Faltou' : 'Concluído' })),
    { data: '2026-12-20', status: 'Confirmado', valor: 200 },
  ];
  assert.equal(taxaFaltaRecente(ags, '2026-12-18'), 0.4);
  const proj = projecaoReceita('2026-12', { atendimentos, agendamentos: ags, regras: { meta: 500 }, hoje: '2026-12-18' });
  assert.equal(proj.realizado, 100);
  assert.equal(proj.esperado, 120);
  assert.equal(proj.projecao, 220);
});

test('módulo financeiro calcula fiado, caixa diário e exportação CSV segura', () => {
  const atendimentos = [
    { data: '2026-12-18', valor: 80, creditoUsado: 10, pagamento: 'Fiado' },
    { data: '2026-12-17', valor: 50, pagamento: 'Fiado', recebidoEm: '2026-12-18', recebidoForma: 'PIX' },
    { data: '2026-12-18', valor: 30, pagamento: 'Dinheiro' },
  ];
  assert.equal(totalAReceber(atendimentos), 70);
  assert.equal(aReceber(atendimentos).length, 1);
  const caixa = caixaDoDia('2026-12-18', atendimentos, [{ data: '2026-12-18', valor: 5, pagamento: 'Dinheiro' }]);
  assert.equal(caixa.total, 80);
  assert.equal(caixa.saldo, 75);
  const csv = csvContador('2026-12', { atendimentos: [{ data: '2026-12-18', servico: '=1+1', valor: 10, pagamento: 'PIX' }], gastos: [] });
  assert.ok(csv.receitas.includes("'=1+1"));
  assert.ok(csv.receitas.startsWith('\uFEFF'));
});


test('saldo e indicadores de pacotes consideram migração, estorno confirmado e contrato moderno', () => {
  const pacote = { id: 'p1', clienteId: 'c1', total: 6, usadasMigradas: 2, preco: 300, validadeEm: '2027-01-05' };
  const consumos = [
    { id: 'cons1', pacoteId: 'p1' },
    { id: 'cons2', pacoteId: 'p1' },
  ];
  const estornos = [
    { id: 'est1', pacoteId: 'p1', consumoId: 'cons1', sujo: 0 },
    { id: 'est-pendente', pacoteId: 'p1', consumoId: 'cons2', sujo: 1 },
  ];
  assert.equal(saldoPacote(pacote, consumos, estornos), 3, 'estorno pendente não devolve sessão no saldo confirmado');
  const clientes = [{ id: 'c1', pacotes: [] }];
  assert.equal(pacotesARealizar(clientes, '2026-12-28', [pacote], consumos, estornos), 150);
  const atencao = pacotesAtencao(clientes, '2026-12-28', [pacote], consumos, estornos);
  assert.equal(atencao.vencendo.length, 1, 'contratos modernos entram nos indicadores');
});


test('estorno de pacote vencido devolve saldo histórico sem reativar a sessão', () => {
  const pacote = { id: 'p-vencido', clienteId: 'c1', total: 4, usadasMigradas: 1, preco: 200, validadeEm: '2026-12-27' };
  const consumos = [{ id: 'cons-vencido', pacoteId: 'p-vencido' }];
  const estornos = [{ id: 'est-vencido', pacoteId: 'p-vencido', consumoId: 'cons-vencido', sujo: 0 }];
  assert.equal(saldoPacote(pacote, consumos, estornos), 3, 'saldo histórico devolve a sessão estornada');
  assert.equal(escolherPacoteElegivel({ id: 'c1', pacotes: [] }, '2026-12-28', [pacote], consumos, estornos), null,
    'pacote vencido não volta a ser elegível apenas pelo estorno');
  assert.equal(pacote.validadeEm, '2026-12-27', 'validade permanece inalterada');
});


test('pacote legado migrado aparece uma vez e é consumido pelo contrato moderno', () => {
  const cliente = { id: 'c1', pacotes: [{ id: 'leg1', total: 6, usadas: 2, preco: 300, validade: '2027-01-05' }] };
  const contrato = { id: 'contrato-legado-leg1', clienteId: 'c1', migradoDe: 'leg1', total: 6, usadasMigradas: 2, preco: 300, validadeEm: '2027-01-05' };
  const escolhido = escolherPacoteElegivel(cliente, '2026-12-28', [contrato], [], []);
  assert.equal(escolhido.id, contrato.id);
  assert.equal(pacotesARealizar([cliente], '2026-12-28', [contrato], [], []), 200,
    'o valor a realizar não deve contar o mesmo pacote legado e moderno duas vezes');
});
