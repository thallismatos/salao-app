import * as db from '../servicos/persistencia.js';
import { aviso } from '../ui.js';
import { hoje } from '../estado.js';
import { somarDias, novoId, tokenSeguro } from '../domain.js';

/** Dados de mentira para testar o app. Todos levam "(exemplo)" no nome. */
export async function carregarExemplos() {
  const mk = (nome, tel, origem, dias, extra = {}) => ({
    c: { id: novoId(), nome: `${nome} (exemplo)`, telefone: tel, origem, cadastro: somarDias(hoje(), -Math.max(...dias) - 5), obs: '', token: tokenSeguro(16), ref: tokenSeguro(6), consentimento: { em: new Date().toISOString(), canal: 'salao' }, ...extra },
    dias,
  });
  const ana = mk('Ana Lu', '(11) 91111-0001', 'Instagram', [30, 4]);
  const bia = mk('Bia Souza', '(11) 91111-0002', 'Indicação', [50, 42, 34, 26, 18, 8], { indicadaPor: ana.c.id });
  const lista = [ana, bia, mk('Carla Dias', '(11) 91111-0003', 'Passou na porta', [23]), mk('Dani Rocha', '(11) 91111-0004', 'WhatsApp', [60])];
  for (const { c, dias } of lista) {
    await db.salvar('clientes', c);
    for (const d of dias) {
      await db.salvar('atendimentos', { id: novoId(), clienteId: c.id, data: somarDias(hoje(), -d), servico: d % 2 ? 'Esmaltação' : 'Manutenção', valor: d % 2 ? 45 : 80, pagamento: 'PIX', premio: false, criadoEm: Date.now() });
    }
  }
  await db.salvar('gastos', { id: novoId(), data: hoje(), categoria: 'Esmaltes e produtos', descricao: 'Esmaltes e removedor (exemplo)', valor: 120, tipo: 'Variável', pagamento: 'PIX', situacao: 'Pago' });
  await db.salvar('gastos', { id: novoId(), data: hoje(), categoria: 'Aluguel', descricao: 'Aluguel da sala (exemplo)', valor: 600, tipo: 'Fixo', pagamento: 'PIX', situacao: 'A pagar' });
  await db.salvar('agendamentos', { id: novoId(), clienteId: ana.c.id, data: hoje(), hora: '14:00', duracao: 90, servico: 'Alongamento em gel', valor: 150, status: 'Confirmado' });
  await db.salvar('agendamentos', { id: novoId(), clienteId: lista[2].c.id, data: somarDias(hoje(), 1), hora: '10:00', duracao: 60, servico: 'Manutenção', valor: 80, status: 'Agendado' });
  aviso('Exemplos carregados. Apague quando quiser.');
}
