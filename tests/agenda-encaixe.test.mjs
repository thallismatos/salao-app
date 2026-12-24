import { test } from 'node:test';
import assert from 'node:assert/strict';
import { criarServidor } from '../server/server.js';

test('encaixe autorizado pode mudar de status sem travar a sincronização', async () => {
  const srv = criarServidor({ dadosDir: ':memory:', limites: false, silencioso: true });
  await new Promise((r) => srv.listen(0, r));
  const api = async (rota, corpo, token) => {
    const r = await fetch(`http://localhost:${srv.address().port}${rota}`, { method: 'POST', headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}) }, body: JSON.stringify(corpo) });
    return { status: r.status, ...(await r.json()) };
  };
  try {
    const { token } = await api('/api/cadastro', { email: 'x@ex.com', senha: 'senha-segura-1', salao: 'Studio Teste', aceite: true });
    let rev = 0;
    const enviar = (id, extra) => api('/api/sync', { desde: 0, mudancas: [{ tipo: 'agendamentos', id, dados: { id, data: '2030-01-10', duracao: 60, status: 'Agendado', ...extra }, atualizado: ++rev, apagado: false }] }, token);
    assert.equal((await enviar('g1', { hora: '10:00' })).status, 200);
    assert.equal((await enviar('g2', { hora: '10:30', conflitoAutorizado: true })).status, 200);
    for (const status of ['Confirmado', 'Concluído']) assert.equal((await enviar('g2', { hora: '10:30', status })).status, 200, status);
    assert.equal((await enviar('g2', { hora: '10:30', status: 'Cancelado', cancelamentoConfirmado: true, cancelamentoMotivo: 'Outro', cancelamentoResponsavel: 'Dona' })).status, 400);
    assert.equal((await enviar('g1', { hora: '10:00', status: 'Cancelado', cancelamentoConfirmado: true, cancelamentoMotivo: 'Solicitação da cliente', cancelamentoResponsavel: 'Dona' })).status, 200);
    assert.equal((await enviar('g1', { hora: '10:00' })).status, 409, 'reativar sobre outro horário ainda exige autorização');
    assert.equal((await enviar('g2', { hora: '11:00' })).status, 200);
    assert.equal((await enviar('g3', { hora: '11:15' })).status, 409, 'choque novo continua bloqueado');
  } finally { srv.closeAllConnections(); await new Promise((r) => srv.close(r)); }
});
