import { dataCivilISO, validadeCivilISO } from '../public/shared/domain/datas.js';
// Banco de dados do servidor (SQLite embutido no Node 22: node:sqlite).
import { DatabaseSync } from 'node:sqlite';
import { createHash } from 'node:crypto';
import { criarCifra } from './cripto.js';

import { TIPOS, TIPOS_ACRESCIMO, ocultarParaEquipe, protegerCamposDaDona } from './store/politicas.js';
export { TIPOS };
const ID_OK = /^[A-Za-z0-9_-]{1,40}$/;
const LIMITE_DADOS = 20_000; // bytes por registro
const LIMITE_FOTO = 160_000; // fotos (JPEG em base64) são maiores
const LIMITE_PAGINA_BYTES = 3_000_000; // tamanho aproximado de cada resposta de sincronização
export const MAX_MUDANCAS = 500;
const PAGINA = 2000;
const METODOS_RECEBIMENTO = new Set(['PIX', 'Dinheiro', 'Débito', 'Crédito', 'Transferência', 'Outro']);

/**
 * A abertura também aplica migrações e pode gravar no banco. O chamador deve usar `fechar()`
 * ao terminar. Em caso de falha na configuração, a conexão é fechada antes de propagar o erro.
 */
export function abrirBanco(caminho, { chave = null, fusoHorario = 'America/Sao_Paulo' } = {}) {
  const cifra = criarCifra(chave);
  const db = new DatabaseSync(caminho);
  try {
    return configurarBanco(db, cifra, fusoHorario);
  } catch (e) {
    db.close();
    throw e;
  }
}

function configurarBanco(db, cifra, fusoHorario) {
  const q = (sql) => db.prepare(sql);
  const ler = (r) => JSON.parse(cifra.decifrar(r.dados));
  const TOKENS = ['clientes', 'presentes', 'agendamentos', 'atendimentos'];
  /** Os tokens dos links públicos são armazenados como hash SHA-256. */
  const hashToken = (t) => 'h1:' + createHash('sha256').update('salao-token:' + t).digest('hex');
  // Instale o busy handler antes de solicitar WAL: processos que abrem o mesmo
  // arquivo simultaneamente precisam aguardar o lock transitório de inicialização.
  db.exec('PRAGMA busy_timeout = 5000;');
  db.exec('PRAGMA journal_mode = WAL;');
  db.exec(`
    PRAGMA foreign_keys = ON;
    CREATE TABLE IF NOT EXISTS usuarios (
      id INTEGER PRIMARY KEY,
      email TEXT UNIQUE NOT NULL,
      senha TEXT NOT NULL,
      slug TEXT UNIQUE NOT NULL,
      salao TEXT NOT NULL,
      rev INTEGER NOT NULL DEFAULT 0,
      criado_em TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS sessoes (
      hash TEXT PRIMARY KEY,
      usuario_id INTEGER NOT NULL REFERENCES usuarios(id) ON DELETE CASCADE,
      expira INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS registros (
      usuario_id INTEGER NOT NULL REFERENCES usuarios(id) ON DELETE CASCADE,
      tipo TEXT NOT NULL,
      id TEXT NOT NULL,
      dados TEXT NOT NULL,
      atualizado INTEGER NOT NULL,
      rev INTEGER NOT NULL,
      apagado INTEGER NOT NULL DEFAULT 0,
      PRIMARY KEY (usuario_id, tipo, id)
    );
    CREATE INDEX IF NOT EXISTS idx_registros_rev ON registros (usuario_id, rev);
    DROP INDEX IF EXISTS idx_clientes_token;
    DROP INDEX IF EXISTS idx_presentes_token;
    CREATE TABLE IF NOT EXISTS auditoria (
      id INTEGER PRIMARY KEY,
      usuario_id INTEGER NOT NULL REFERENCES usuarios(id) ON DELETE CASCADE,
      em TEXT NOT NULL,
      evento TEXT NOT NULL,
      ip TEXT,
      detalhe TEXT
    );
    CREATE INDEX IF NOT EXISTS idx_auditoria ON auditoria (usuario_id, id);
    CREATE TABLE IF NOT EXISTS funcionarios (
      id INTEGER PRIMARY KEY,
      usuario_id INTEGER NOT NULL REFERENCES usuarios(id) ON DELETE CASCADE,
      nome TEXT NOT NULL,
      email TEXT UNIQUE NOT NULL,
      senha TEXT NOT NULL,
      ativo INTEGER NOT NULL DEFAULT 1,
      trocar_senha INTEGER NOT NULL DEFAULT 1,
      criado_em TEXT NOT NULL,
      ultimo_acesso TEXT
    );
    CREATE INDEX IF NOT EXISTS idx_funcionarios ON funcionarios (usuario_id);
  `);
  // Migrações incrementais: só pula uma coluna quando ela realmente existe.
  // Qualquer outro erro de schema deve interromper a inicialização, não ser ocultado.
  db.exec('BEGIN IMMEDIATE');
  try {
    for (const [tabela, coluna, alter] of [
      ['usuarios', 'codigo', 'ALTER TABLE usuarios ADD COLUMN codigo TEXT'],
      ['usuarios', 'aceite_em', 'ALTER TABLE usuarios ADD COLUMN aceite_em TEXT'],
      ['usuarios', 'aceite_versao', 'ALTER TABLE usuarios ADD COLUMN aceite_versao TEXT'],
      ['registros', 'token', 'ALTER TABLE registros ADD COLUMN token TEXT'],
      ['usuarios', 'totp_segredo', 'ALTER TABLE usuarios ADD COLUMN totp_segredo TEXT'],
      ['usuarios', 'totp_ativo', 'ALTER TABLE usuarios ADD COLUMN totp_ativo INTEGER NOT NULL DEFAULT 0'],
      ['usuarios', 'totp_reserva', 'ALTER TABLE usuarios ADD COLUMN totp_reserva TEXT'],
      ['usuarios', 'totp_ultimo', 'ALTER TABLE usuarios ADD COLUMN totp_ultimo INTEGER NOT NULL DEFAULT 0'],
      ['sessoes', 'funcionario_id', 'ALTER TABLE sessoes ADD COLUMN funcionario_id INTEGER REFERENCES funcionarios(id) ON DELETE CASCADE'],
    ]) {
      const existentes = db.prepare(`PRAGMA table_info(${tabela})`).all();
      if (!existentes.some((item) => item.name === coluna)) db.exec(alter);
    }
    db.exec("CREATE INDEX IF NOT EXISTS idx_registros_token ON registros (tipo, token) WHERE token IS NOT NULL");
    db.exec('COMMIT');
  } catch (e) {
    db.exec('ROLLBACK');
    throw e;
  }

  // Segredos TOTP criados antes da ativação da chave também precisam ser protegidos.
  // A migração é transacional e idempotente: só cifra valores legados sem o prefixo v1.
  if (cifra.ativa) {
    const totpLegados = q("SELECT id, totp_segredo FROM usuarios WHERE totp_segredo IS NOT NULL AND totp_segredo NOT LIKE 'v1:%'").all();
    if (totpLegados.length) {
      db.exec('BEGIN IMMEDIATE');
      try {
        for (const u of totpLegados) {
          q('UPDATE usuarios SET totp_segredo = ? WHERE id = ? AND totp_segredo = ?')
            .run(cifra.cifrar(u.totp_segredo), u.id, u.totp_segredo);
        }
        db.exec('COMMIT');
      } catch (e) {
        db.exec('ROLLBACK');
        throw e;
      }
    }
  }

  // Uma única vez: reenvia as regras aos aparelhos, para a equipe trocar a cópia antiga (com meta e comissão) pela filtrada.
  db.exec('BEGIN IMMEDIATE');
  try {
    if (q('PRAGMA user_version').get().user_version < 1) {
      for (const r of q("SELECT usuario_id FROM registros WHERE tipo = 'config' AND id = 'regras' AND apagado = 0").all()) {
        const { rev } = q('UPDATE usuarios SET rev = rev + 1 WHERE id = ? RETURNING rev').get(r.usuario_id);
        q("UPDATE registros SET rev = ?, atualizado = atualizado + 1 WHERE usuario_id = ? AND tipo = 'config' AND id = 'regras'").run(rev, r.usuario_id);
      }
      db.exec('PRAGMA user_version = 1');
    }
    if (q('PRAGMA user_version').get().user_version < 2) {
      for (const c of ['aparelho TEXT', 'criada INTEGER', 'ultimo_uso INTEGER']) { try { db.exec(`ALTER TABLE sessoes ADD COLUMN ${c}`); } catch (e) { if (!/duplicate column/i.test(e.message)) throw e; } }
      db.exec('PRAGMA user_version = 2');
    }
    db.exec('COMMIT');
  } catch (e) { db.exec('ROLLBACK'); throw e; }

  // Migrações de privacidade formam uma única unidade: ou todas as lápides,
  // cifras e hashes são aplicados, ou nenhuma alteração fica persistida.
  db.exec('BEGIN IMMEDIATE');
  try {
    q("UPDATE registros SET dados = '{}', token = NULL WHERE apagado = 1 AND dados != '{}'").run();
    for (const r of q("SELECT usuario_id, tipo, id, dados FROM registros WHERE apagado = 0 AND (token IS NULL AND tipo IN ('clientes','presentes') OR (? = 1 AND dados NOT LIKE 'v1:%'))").all(cifra.ativa ? 1 : 0)) {
      const d = JSON.parse(cifra.decifrar(r.dados));
      q('UPDATE registros SET dados = ?, token = ? WHERE usuario_id = ? AND tipo = ? AND id = ?')
        .run(cifra.cifrar(JSON.stringify(d)), TOKENS.includes(r.tipo) && d.token ? hashToken(d.token) : null, r.usuario_id, r.tipo, r.id);
    }
    // Bancos antigos guardavam o token em texto puro: converte para hash.
    for (const r of q("SELECT usuario_id, tipo, id, token FROM registros WHERE token IS NOT NULL AND token NOT LIKE 'h1:%'").all()) {
      q('UPDATE registros SET token = ? WHERE usuario_id = ? AND tipo = ? AND id = ?').run(hashToken(r.token), r.usuario_id, r.tipo, r.id);
    }
    db.exec('COMMIT');
  } catch (e) {
    db.exec('ROLLBACK');
    throw e;
  }

  /** Campos que só o servidor/a titular podem definir: o app do salão não pode desfazê-los sem querer. */
  function preservarDoServidor(m, existente) {
    if (m.tipo !== 'clientes' || !existente) return;
    const c = m.dados.consentimento;
    const antigo = existente.consentimento;
    if (antigo?.revogadoEm) m.dados.consentimento = { ...(c || antigo), revogadoEm: antigo.revogadoEm };
    if (existente.pedidos?.length) {
      const pedidos = Array.isArray(m.dados.pedidos) ? m.dados.pedidos : [];
      const tem = new Set(pedidos.map((p) => p.id));
      m.dados.pedidos = [...pedidos, ...existente.pedidos.filter((p) => !tem.has(p.id))].slice(-20);
    }
  }

  function hojeNoFuso() {
    const partes = Object.fromEntries(new Intl.DateTimeFormat('en-CA', {
      timeZone: fusoHorario, year: 'numeric', month: '2-digit', day: '2-digit',
    }).formatToParts(new Date()).filter((p) => p.type !== 'literal').map((p) => [p.type, p.value]));
    return `${partes.year}-${partes.month}-${partes.day}`;
  }

  function instanteLocal(data, hora) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(data || '') || !/^([01]\d|2[0-3]):[0-5]\d$/.test(hora || '')) return null;
    const [ano, mes, dia] = data.split('-').map(Number);
    const [h, min] = hora.split(':').map(Number);
    const desejado = Date.UTC(ano, mes - 1, dia, h, min, 0);
    const formato = new Intl.DateTimeFormat('en-US', {
      timeZone: fusoHorario, year: 'numeric', month: '2-digit', day: '2-digit',
      hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23',
    });
    let resultado = desejado;
    for (let i = 0; i < 3; i++) {
      const partes = Object.fromEntries(formato.formatToParts(new Date(resultado)).filter((p) => p.type !== 'literal').map((p) => [p.type, p.value]));
      const visto = Date.UTC(Number(partes.year), Number(partes.month) - 1, Number(partes.day), Number(partes.hour), Number(partes.minute), Number(partes.second));
      const ajuste = desejado - visto;
      if (ajuste === 0) break;
      resultado += ajuste;
    }
    return resultado;
  }

  function gravar(usuarioId, m, porEquipe = false) {
    // Protege o histórico de pacotes dentro da mesma transação de escrita.
    // A interface também bloqueia essas operações, mas a regra real é do servidor.
    if (m.tipo === 'clientes') {
      const existente = q("SELECT dados, apagado FROM registros WHERE usuario_id = ? AND tipo = 'clientes' AND id = ?").get(usuarioId, m.id);
      if (existente && !existente.apagado) {
        const anterior = ler(existente);
        const contratos = q("SELECT dados FROM registros WHERE usuario_id = ? AND tipo = 'contratosPacote' AND apagado = 0").all(usuarioId).map(ler);
        const consumos = q("SELECT dados FROM registros WHERE usuario_id = ? AND tipo = 'consumosPacote' AND apagado = 0").all(usuarioId).map(ler);
        const estornos = q("SELECT dados FROM registros WHERE usuario_id = ? AND tipo = 'estornosPacote' AND apagado = 0").all(usuarioId).map(ler);
        const temHistorico = contratos.some((p) => p.clienteId === m.id)
          || consumos.some((x) => x.clienteId === m.id)
          || estornos.some((x) => x.clienteId === m.id);
        if (m.apagado && ((anterior.pacotes || []).length || temHistorico)) {
          throw new Error('cliente possui histórico de pacotes; exclusão bloqueada para preservar contratos, consumos e estornos');
        }
        if (!m.apagado) {
          const idsNovos = new Set((m.dados.pacotes || []).map((p) => p.id));
          for (const legado of anterior.pacotes || []) {
            if (idsNovos.has(legado.id)) continue;
            const migrado = contratos.some((p) => p.clienteId === m.id && p.migradoDe === legado.id);
            const consumido = (Number(legado.usadas) || 0) > 0
              || consumos.some((x) => x.pacoteId === legado.id && x.clienteId === m.id);
            if (migrado || consumido) {
              throw new Error('pacote legado possui histórico ou contrato migrado; remoção bloqueada');
            }
          }
        }
      }
    }
    if (m.tipo === 'contratosPacote') {
      if (m.apagado) throw new Error('contrato de pacote não pode ser excluído; encerre-o preservando o histórico');
      const atualContrato = q("SELECT dados, apagado FROM registros WHERE usuario_id = ? AND tipo = 'contratosPacote' AND id = ?").get(usuarioId, m.id);
      if (atualContrato && !atualContrato.apagado) {
        const anterior = ler(atualContrato);
        const possuiConsumo = q("SELECT dados FROM registros WHERE usuario_id = ? AND tipo = 'consumosPacote' AND apagado = 0").all(usuarioId)
          .some((r) => ler(r).pacoteId === m.id);
        if (possuiConsumo && ['clienteId', 'total', 'usadasMigradas', 'preco', 'contratadoEm', 'migradoDe'].some((campo) => anterior[campo] !== m.dados[campo])) {
          throw new Error('dados de identidade e quantidade do contrato não podem mudar após consumo de sessões');
        }
      }
    }
        // O servidor deriva os vínculos e a autoria do estorno dentro da mesma transação.
    // O aparelho só informa o consumo e o motivo; os demais campos nunca são confiáveis.
    if (m.tipo === 'estornosPacote') {
      const d = m.dados;
      if (m.apagado || typeof d.consumoId !== 'string' || typeof d.motivo !== 'string' || d.motivo.trim().length < 3) {
        throw new Error('estorno de pacote inválido');
      }
      const mesmoId = q("SELECT * FROM registros WHERE usuario_id = ? AND tipo = 'estornosPacote' AND id = ?").get(usuarioId, m.id);
      if (mesmoId) {
        if (mesmoId.apagado) throw new Error('ID de estorno já utilizado por um registro encerrado');
        const canonico = ler(mesmoId);
        if (canonico.consumoId !== d.consumoId || canonico.motivo !== d.motivo) {
          throw new Error('conflito de idempotência: este ID já pertence a outro conteúdo');
        }
        if ((d.pacoteId && d.pacoteId !== canonico.pacoteId) || (d.clienteId && d.clienteId !== canonico.clienteId)) {
          throw new Error('estorno não corresponde aos vínculos originais');
        }
        return false;
      }
      const linhaConsumo = q("SELECT dados FROM registros WHERE usuario_id = ? AND tipo = 'consumosPacote' AND id = ? AND apagado = 0").get(usuarioId, d.consumoId);
      if (!linhaConsumo) throw new Error('consumo original não encontrado');
      const consumo = ler(linhaConsumo);
      if (!['consumo', 'conclusao', 'falta_decidida'].includes(consumo.tipo || 'conclusao')) throw new Error('tipo de consumo não pode ser estornado');
      if (typeof consumo.pacoteId !== 'string' || typeof consumo.clienteId !== 'string') throw new Error('consumo sem vínculo íntegro');
      if (d.pacoteId && d.pacoteId !== consumo.pacoteId) throw new Error('estorno não pertence ao pacote do consumo');
      if (d.clienteId && d.clienteId !== consumo.clienteId) throw new Error('estorno não pertence à cliente do consumo');
      const linhaPacote = q("SELECT dados FROM registros WHERE usuario_id = ? AND tipo = 'contratosPacote' AND id = ? AND apagado = 0").get(usuarioId, consumo.pacoteId);
      if (!linhaPacote) throw new Error('contrato do consumo não encontrado');
      const pacote = ler(linhaPacote);
      if (pacote.clienteId !== consumo.clienteId) throw new Error('cliente do consumo não corresponde ao contrato');
      const jaEstornado = q("SELECT dados FROM registros WHERE usuario_id = ? AND tipo = 'estornosPacote' AND apagado = 0").all(usuarioId)
        .some((r) => ler(r).consumoId === d.consumoId);
      if (jaEstornado) throw new Error('este consumo já foi estornado');
      m = { ...m, dados: {
        ...d,
        pacoteId: consumo.pacoteId,
        clienteId: consumo.clienteId,
        registradoEm: new Date().toISOString(),
        responsavel: porEquipe ? 'funcionaria' : 'dona',
      } };
    }
// IDs append-only são idempotentes apenas quando o conteúdo reenviado é igual.
    // Reutilização com payload diferente é conflito explícito, nunca um descarte silencioso.
    if (TIPOS_ACRESCIMO.has(m.tipo)) {
      const existenteAppend = q('SELECT * FROM registros WHERE usuario_id = ? AND tipo = ? AND id = ?').get(usuarioId, m.tipo, m.id);
      if (existenteAppend) {
        if (existenteAppend.apagado) throw new Error('conflito de idempotência: ID append-only já encerrado');
        const canonico = ler(existenteAppend);
        const ordenar = (v) => Array.isArray(v) ? v.map(ordenar) : (v && typeof v === 'object' ? Object.fromEntries(Object.keys(v).sort().map((k) => [k, ordenar(v[k])])) : v);
        if (JSON.stringify(ordenar(canonico)) !== JSON.stringify(ordenar(m.dados))) {
          throw new Error('conflito de idempotência: este ID já pertence a outro conteúdo');
        }
        return false;
      }
    }
    // Só aceita se for mais novo que o que já existe (último a editar vence).
    const atual = q('SELECT atualizado, dados, apagado FROM registros WHERE usuario_id = ? AND tipo = ? AND id = ?').get(usuarioId, m.tipo, m.id);
    if (atual && atual.atualizado >= m.atualizado) return false;
    if (atual && TIPOS_ACRESCIMO.has(m.tipo)) return false;
    const tipoMudanca = m.apagado ? 'apagado' : (atual && !atual.apagado ? 'alterado' : 'novo');
    if (!m.apagado && m.tipo === 'agendamentos') {
      const antes = atual && !atual.apagado ? ler(atual) : null;
      const novo = m.dados;
      if (antes?.status === 'Concluído' && novo.status === 'Cancelado') throw new Error('Atendimento concluído não pode ser cancelado sem correção autorizada');
      if (novo.status === 'Cancelado') {
        if (novo.canceladoPor !== 'expirou' && (!novo.cancelamentoConfirmado || !novo.cancelamentoMotivo?.trim() || !novo.cancelamentoResponsavel)) {
          throw new Error('Cancelamento administrativo exige confirmação, motivo e responsável');
        }
        const instante = instanteLocal(novo.data, novo.hora);
        if (instante !== null) {
          const diferenca = instante - Date.now();
          const limite = 24 * 60 * 60 * 1000;
          const categoria = diferenca === limite ? 'no_limite_exato' : diferenca < limite ? 'menos_de_24h' : 'mais_de_24h';
          novo.cancelamentoAntecedencia = {
            categoria,
            diferencaMs: diferenca,
            calculadoEm: new Date().toISOString(),
          };
        }
        if (novo.sinalRecebidoEm && novo.sinal > 0 && !novo.sinalDecisao) {
          novo.sinalEstado = 'aguardando_decisao';
          novo.cancelamentoFinanceiro = { estado: 'aguardando_decisao', decisaoEm: null, motivo: null };
        }
      }
      if (novo.status === 'Concluído' && antes?.status === 'Faltou') throw new Error('Transição Faltou -> Concluído exige correção autorizada');
      if (antes?.status === 'Cancelado' && novo.status === 'Concluído') throw new Error('Cancelado não pode virar Concluído');
    }
    if (atual && !atual.apagado && !m.apagado && !m.titular) preservarDoServidor(m, ler(atual));
    if (porEquipe && !m.apagado) protegerCamposDaDona(m, atual && !atual.apagado ? ler(atual) : null);
    const rev = q('UPDATE usuarios SET rev = rev + 1 WHERE id = ? RETURNING rev').get(usuarioId).rev;
    // Registro apagado fica só como "lápide" (id + data), sem nenhum dado pessoal.
    const dados = m.apagado ? '{}' : cifra.cifrar(JSON.stringify(m.dados));
    const token = !m.apagado && TOKENS.includes(m.tipo) && typeof m.dados.token === 'string' ? hashToken(m.dados.token) : null;
    q(`INSERT INTO registros (usuario_id, tipo, id, dados, atualizado, rev, apagado, token) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT (usuario_id, tipo, id) DO UPDATE SET dados = excluded.dados, atualizado = excluded.atualizado, rev = excluded.rev, apagado = excluded.apagado, token = excluded.token`)
      .run(usuarioId, m.tipo, m.id, dados, m.atualizado, rev, m.apagado ? 1 : 0, token);
    if (!m.apagado && m.tipo === 'agendamentos') {
      const antes = atual && !atual.apagado ? ler(atual) : null;
      if (m.dados.status === 'Cancelado' && antes?.status !== 'Cancelado') {
        q("INSERT INTO auditoria (usuario_id, em, evento, detalhe) VALUES (?, ?, 'agendamento_cancelado', ?)").run(
          usuarioId, new Date().toISOString(),
          JSON.stringify({
            id: m.id, dataAntes: antes?.data || null, horaAntes: antes?.hora || null,
            motivo: m.dados.cancelamentoMotivo || null,
            responsavel: m.dados.cancelamentoResponsavel || (porEquipe ? 'funcionaria' : 'dona'),
            antecedencia: m.dados.cancelamentoAntecedencia?.categoria || null,
            sinalEstado: m.dados.sinalEstado || null,
          }),
        );
      }
      if (Array.isArray(m.dados.reagendamentos) && m.dados.reagendamentos.length && (antes?.reagendamentos?.length || 0) < m.dados.reagendamentos.length) {
        const ultima = m.dados.reagendamentos[m.dados.reagendamentos.length - 1];
        q("INSERT INTO auditoria (usuario_id, em, evento, detalhe) VALUES (?, ?, 'agendamento_reagendado', ?)").run(
          usuarioId, new Date().toISOString(),
          JSON.stringify({ id: m.id, de: ultima.de, para: ultima.para, responsavel: ultima.responsavel, em: ultima.em }),
        );
      }
    }
    if (m.tipo === 'recebimentos') {
      const atendimentoId = typeof m.dados.atendimentoId === 'string' ? m.dados.atendimentoId : null;
      const agendamentoId = typeof m.dados.agendamentoId === 'string' ? m.dados.agendamentoId : null;
      const antes = q("SELECT dados FROM registros WHERE usuario_id = ? AND tipo = 'recebimentos' AND id != ? AND apagado = 0").all(usuarioId, m.id)
        .map((r) => ler(r))
        .filter((r) => atendimentoId ? r.atendimentoId === atendimentoId : agendamentoId ? r.agendamentoId === agendamentoId : false)
        .reduce((s, r) => s + (Number(r.valor) || 0), 0);
      const depois = antes + (Number(m.dados.valor) || 0);
      q("INSERT INTO auditoria (usuario_id, em, evento, detalhe) VALUES (?, ?, 'recebimento_registrado', ?)")
        .run(usuarioId, new Date().toISOString(), JSON.stringify({
          id: m.id, vinculo: m.dados.atendimentoId ? `atendimento:${m.dados.atendimentoId}` : `agendamento:${m.dados.agendamentoId}`,
          metodo: m.dados.metodo, dataReal: m.dados.data, valorAntes: antes, valor: m.dados.valor, valorDepois: depois,
          responsavel: porEquipe ? 'funcionaria' : 'dona',
        }));
    }
    if (m.tipo === 'contratosPacote') {
      q("INSERT INTO auditoria (usuario_id, em, evento, detalhe) VALUES (?, ?, 'pacote_contrato_alterado', ?)").run(
        usuarioId, new Date().toISOString(),
        JSON.stringify({ id: m.id, clienteId: m.dados.clienteId, total: m.dados.total, validadeAnterior: m.dados.validadeAnterior || null, validadeNova: m.dados.validadeEm || m.dados.validade || null, estadoVencimento: m.dados.estadoVencimento || null, responsavel: m.dados.criadoPor || m.dados.decisaoVencimento?.responsavel || (porEquipe ? 'funcionaria' : 'dona') }),
      );
    }
    if (m.tipo === 'consumosPacote') {
      q("INSERT INTO auditoria (usuario_id, em, evento, detalhe) VALUES (?, ?, 'pacote_consumido', ?)").run(
        usuarioId, new Date().toISOString(),
        JSON.stringify({ id: m.id, pacoteId: m.dados.pacoteId, atendimentoId: m.dados.atendimentoId, agendamentoId: m.dados.agendamentoId || null, tipo: m.dados.tipo, responsavel: m.dados.responsavel || (porEquipe ? 'funcionaria' : 'dona') }),
      );
    }
    if (m.tipo === 'estornosPacote') {
      q("INSERT INTO auditoria (usuario_id, em, evento, detalhe) VALUES (?, ?, 'pacote_consumo_estornado', ?)").run(
        usuarioId, new Date().toISOString(),
        JSON.stringify({ id: m.id, consumoId: m.dados.consumoId, motivo: m.dados.motivo, responsavel: m.dados.responsavel || (porEquipe ? 'funcionaria' : 'dona') }),
      );
    }
    if (m.tipo === 'intencoesRenovacao') {
      q("INSERT INTO auditoria (usuario_id, em, evento, detalhe) VALUES (?, ?, 'pacote_intencao_renovacao', ?)").run(
        usuarioId, new Date().toISOString(),
        JSON.stringify({ id: m.id, pacoteId: m.dados.pacoteId, estado: m.dados.estado, observacao: m.dados.observacao || '', responsavel: m.dados.responsavel || (porEquipe ? 'funcionaria' : 'dona') }),
      );
    }
    if (m.tipo === 'estornos') {
      const antes = q("SELECT dados FROM registros WHERE usuario_id = ? AND tipo = 'estornos' AND id != ? AND apagado = 0").all(usuarioId, m.id)
        .map((r) => ler(r))
        .filter((r) => r.recebimentoId === m.dados.recebimentoId)
        .reduce((s, r) => s + (Number(r.valor) || 0), 0);
      const depois = antes + (Number(m.dados.valor) || 0);
      q("INSERT INTO auditoria (usuario_id, em, evento, detalhe) VALUES (?, ?, 'estorno_registrado', ?)")
        .run(usuarioId, new Date().toISOString(), JSON.stringify({
          id: m.id, recebimentoId: m.dados.recebimentoId, motivo: m.dados.motivo,
          valorAntes: antes, valor: m.dados.valor, valorDepois: depois,
          responsavel: porEquipe ? 'funcionaria' : 'dona',
        }));
    }
    return tipoMudanca;
  }

  /**
   * O registro recusado e os do mesmo lote que apontam para ele. Só registros que ainda não existem no
   * servidor arrastam os dependentes: a edição recusada de uma cliente antiga não segura o resto dela.
   */
  function comDependentes(usuarioId, recusado, lote) {
    const CAMPO = { clientes: 'clienteId', atendimentos: 'atendimentoId', agendamentos: 'agendamentoId', contratosPacote: 'pacoteId', consumosPacote: 'consumoId', recebimentos: 'recebimentoId' };
    const fora = new Set(lote.filter((m) => m === recusado));
    for (const pai of fora) {
      const campo = CAMPO[pai.tipo];
      if (!campo || q('SELECT 1 FROM registros WHERE usuario_id = ? AND tipo = ? AND id = ?').get(usuarioId, pai.tipo, pai.id)) continue;
      for (const m of lote) if (m.dados?.[campo] === pai.id) fora.add(m);
    }
    return fora;
  }

  function validar(usuarioId, m, mudancasDoLote = []) {
    if (!m || typeof m !== 'object') return 'registro inválido';
    if (!TIPOS.includes(m.tipo)) return 'tipo desconhecido';
    if (typeof m.id !== 'string' || !ID_OK.test(m.id)) return 'id inválido';
    if (m.tipo === 'config' && m.id !== 'regras') return 'config inválida';
    if (!Number.isFinite(m.atualizado) || m.atualizado <= 0) return 'data de atualização inválida';
    if (!m.dados || typeof m.dados !== 'object' || Array.isArray(m.dados)) return 'dados inválidos';
    if (JSON.stringify(m.dados).length > (m.tipo === 'fotos' ? LIMITE_FOTO : LIMITE_DADOS)) return 'registro grande demais';
    if (!m.apagado && m.tipo === 'gastos') {
      const d = m.dados;
      if (!Number.isFinite(d.valor) || d.valor <= 0 || d.valor > 1_000_000) return 'valor de gasto inválido';
      if (typeof d.data !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(d.data)) return 'data de gasto inválida';
      if (d.situacao != null && !['Pago', 'A pagar'].includes(d.situacao)) return 'situação de gasto inválida';
      if (d.tipo != null && !['Variável', 'Fixo'].includes(d.tipo)) return 'tipo de gasto inválido';
    }
    if (!m.apagado && m.tipo === 'vendas') {
      const d = m.dados;
      if (!Number.isFinite(d.valor) || d.valor <= 0 || d.valor > 1_000_000) return 'valor de venda inválido';
      if (typeof d.data !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(d.data)) return 'data de venda inválida';
      if (d.qtd != null && (!Number.isFinite(d.qtd) || d.qtd <= 0 || d.qtd > 1_000_000)) return 'quantidade de venda inválida';
      if (d.produtoId != null && (typeof d.produtoId !== 'string' || !d.produtoId)) return 'produto da venda inválido';
    }
    if (m.tipo === 'atendimentos') {
      const linhaAtual = q("SELECT dados FROM registros WHERE usuario_id = ? AND tipo = 'atendimentos' AND id = ? AND apagado = 0").get(usuarioId, m.id);
      const atual = linhaAtual ? ler(linhaAtual) : null;
      const recebimentosServidor = q("SELECT id, dados FROM registros WHERE usuario_id = ? AND tipo = 'recebimentos' AND apagado = 0").all(usuarioId)
        .map((r) => ({ id: r.id, ...ler(r) }));
      const recebimentosAtendimento = recebimentosServidor.filter((r) => r.atendimentoId === m.id);
      const recebimentosLote = mudancasDoLote.filter((x) => x.tipo === 'recebimentos' && !x.apagado && x.dados?.atendimentoId === m.id).map((x) => ({ id: x.id, ...x.dados }));
      const todosRecebimentos = new Map([...recebimentosAtendimento, ...recebimentosLote].map((r) => [r.id, r]));
      const agendamentoId = atual?.agendamentoId || m.dados?.agendamentoId;
      const sinalVinculado = agendamentoId
        ? recebimentosServidor.some((r) => r.agendamentoId === agendamentoId)
          || mudancasDoLote.some((x) => x.tipo === 'recebimentos' && !x.apagado && x.dados?.agendamentoId === agendamentoId)
        : false;

      if (m.apagado) {
        if (todosRecebimentos.size || sinalVinculado) return 'atendimento com recebimentos ou sinal vinculado não pode ser excluído; preserve o histórico financeiro';
        const consumosExistentes = q("SELECT dados FROM registros WHERE usuario_id = ? AND tipo = 'consumosPacote' AND apagado = 0").all(usuarioId)
          .some((r) => ler(r).atendimentoId === m.id);
        const consumoNoLote = mudancasDoLote.some((x) => x.tipo === 'consumosPacote' && !x.apagado && x.dados?.atendimentoId === m.id);
        if (consumosExistentes || consumoNoLote) return 'atendimento com consumo de pacote não pode ser excluído; preserve o histórico do pacote';
        const agendaVinculada = !!agendamentoId || q("SELECT dados FROM registros WHERE usuario_id = ? AND tipo = 'agendamentos' AND apagado = 0").all(usuarioId)
          .some((r) => ler(r).atendimentoId === m.id)
          || mudancasDoLote.some((x) => x.tipo === 'agendamentos' && !x.apagado && x.dados?.atendimentoId === m.id);
        if (agendaVinculada) return 'atendimento vinculado à agenda não pode ser excluído; preserve o histórico';
      } else {
        const temConsumoPacote = q("SELECT dados FROM registros WHERE usuario_id = ? AND tipo = 'consumosPacote' AND apagado = 0").all(usuarioId)
          .some((r) => ler(r).atendimentoId === m.id)
          || mudancasDoLote.some((x) => x.tipo === 'consumosPacote' && !x.apagado && x.dados?.atendimentoId === m.id);
        const temAgendaVinculada = !!atual?.agendamentoId
          || q("SELECT dados FROM registros WHERE usuario_id = ? AND tipo = 'agendamentos' AND apagado = 0").all(usuarioId).some((r) => ler(r).atendimentoId === m.id)
          || mudancasDoLote.some((x) => x.tipo === 'agendamentos' && !x.apagado && x.dados?.atendimentoId === m.id);
        if (atual && (recebimentosAtendimento.length || sinalVinculado || temConsumoPacote || temAgendaVinculada)) {
          const imutaveis = ['clienteId', 'data', 'servico', 'itens', 'valor', 'pagamento', 'premio', 'creditoUsado', 'giftId', 'giftValor', 'pagamentoRestante', 'sinalAbatido', 'pacoteId', 'agendamentoId', 'profissionalId', 'consumo'];
          for (const campo of imutaveis) {
            if (JSON.stringify(atual[campo] ?? null) !== JSON.stringify(m.dados[campo] ?? null)) {
              return 'atendimento com vínculo financeiro ou de agenda não permite alterar os dados do serviço';
            }
          }
        }
        // Recebimentos novos do lote são validados individualmente. Eles não podem fazer o
        // atendimento pai ser recusado; apenas recebimentos já persistidos limitam uma edição.
        const idsRecebimentos = new Set(recebimentosAtendimento.map((r) => r.id));
        const estornosExistentes = q("SELECT id, dados FROM registros WHERE usuario_id = ? AND tipo = 'estornos' AND apagado = 0").all(usuarioId)
          .map((r) => ({ id: r.id, ...ler(r) }));
        const estornosLote = mudancasDoLote.filter((x) => x.tipo === 'estornos' && !x.apagado).map((x) => ({ id: x.id, ...x.dados }));
        const todosEstornos = new Map([...estornosExistentes, ...estornosLote].map((e) => [e.id, e]));
        const estornado = [...todosEstornos.values()]
          .filter((e) => idsRecebimentos.has(e.recebimentoId))
          .reduce((s, e) => s + (Number(e.valor) || 0), 0);
        const recebido = recebimentosAtendimento.reduce((s, r) => s + (Number(r.valor) || 0), 0);
        const d = m.dados;
        const devido = Math.max(0, Math.round(((Number(d.valor) || 0) - (Number(d.creditoUsado) || 0) - (Number(d.giftValor) || (d.pagamento === 'Gift card' ? Number(d.valor) || 0 : 0)) - (Number(d.sinalAbatido) || 0)) * 100) / 100);
        if (Math.round((recebido - estornado) * 100) > Math.round(devido * 100)) return 'valor do atendimento inferior ao total já recebido';
      }
    }
    if (m.tipo === 'recebimentos' || m.tipo === 'estornos') {
      if (m.apagado) return 'registro financeiro só de acréscimo não pode ser apagado';
      const d = m.dados;
      if (!Number.isFinite(d.valor) || d.valor <= 0 || d.valor > 1_000_000) return 'valor financeiro inválido';
      if (Math.abs(d.valor * 100 - Math.round(d.valor * 100)) > 0.0001) return 'valor financeiro inválido';
      if (typeof d.data !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(d.data)) return 'data financeira inválida';
    }
    if (m.tipo === 'recebimentos') {
      const d = m.dados;
      if (!METODOS_RECEBIMENTO.has(d.metodo)) return 'forma de pagamento inválida';
      if (typeof d.atendimentoId !== 'string' && typeof d.agendamentoId !== 'string') return 'recebimento sem vínculo';
      if (d.atendimentoId) {
        const linha = q("SELECT dados FROM registros WHERE usuario_id = ? AND tipo = 'atendimentos' AND id = ? AND apagado = 0").get(usuarioId, d.atendimentoId);
        const novoAtendimento = mudancasDoLote.find((x) => x.tipo === 'atendimentos' && x.id === d.atendimentoId && !x.apagado);
        if (!linha && !novoAtendimento) return 'atendimento do recebimento não encontrado';
        const a = linha ? ler(linha) : novoAtendimento.dados;
        const devido = Math.max(0, Math.round(((a.valor || 0) - (a.creditoUsado || 0) - (a.giftValor || (a.pagamento === 'Gift card' ? a.valor || 0 : 0)) - (a.sinalAbatido || 0)) * 100) / 100);
        const recebimentosExistentes = q("SELECT id, dados FROM registros WHERE usuario_id = ? AND tipo = 'recebimentos' AND apagado = 0").all(usuarioId)
          .map((r) => ({ id: r.id, ...ler(r) }));
        const recebimentosAtendimento = recebimentosExistentes.filter((r) => r.atendimentoId === d.atendimentoId);
        const recebido = recebimentosAtendimento.reduce((s, r) => s + r.valor, 0);
        const estornado = q("SELECT dados FROM registros WHERE usuario_id = ? AND tipo = 'estornos' AND apagado = 0").all(usuarioId)
          .map((r) => ler(r))
          .filter((r) => r.atendimentoId === d.atendimentoId)
          .reduce((s, r) => s + r.valor, 0);
        const idsNoLote = new Set(recebimentosExistentes.map((r) => r.id));
        let noLote = 0;
        for (const x of mudancasDoLote) {
          if (x.tipo === 'recebimentos' && !x.apagado && x.dados?.atendimentoId === d.atendimentoId && !idsNoLote.has(x.id)) {
            idsNoLote.add(x.id);
            noLote += Number(x.dados?.valor) || 0;
          }
        }
        if (Math.round((recebido - estornado + noLote) * 100) > Math.round(devido * 100)) return 'recebimento maior que o saldo do atendimento';
      }
      if (d.agendamentoId) {
        const linha = q("SELECT dados FROM registros WHERE usuario_id = ? AND tipo = 'agendamentos' AND id = ? AND apagado = 0").get(usuarioId, d.agendamentoId);
        const novoAgendamento = mudancasDoLote.find((x) => x.tipo === 'agendamentos' && x.id === d.agendamentoId && !x.apagado);
        if (!linha && !novoAgendamento) return 'agendamento do recebimento não encontrado';
        // Recebimentos de saldo também podem apontar para o agendamento; só o sinal
        // usa o limite do sinal e participa da deduplicação financeira.
        if (d.origem === 'sinal-agendamento') {
          const ag = linha ? ler(linha) : novoAgendamento.dados;
          const devido = Math.max(0, Number(ag.sinal) || 0);
          const recebimentosExistentes = q("SELECT id, dados FROM registros WHERE usuario_id = ? AND tipo = 'recebimentos' AND apagado = 0").all(usuarioId)
            .map((r) => ({ id: r.id, ...ler(r) }));
          const recebimentosSinal = recebimentosExistentes.filter((r) => r.agendamentoId === d.agendamentoId && r.origem === 'sinal-agendamento');
          const recebido = recebimentosSinal.reduce((s, r) => s + r.valor, 0);
          const idsNoLote = new Set(recebimentosExistentes.map((r) => r.id));
          let noLote = 0;
          for (const x of mudancasDoLote) {
            if (x.tipo === 'recebimentos' && !x.apagado && x.dados?.agendamentoId === d.agendamentoId
              && x.dados?.origem === 'sinal-agendamento' && !idsNoLote.has(x.id)) {
              idsNoLote.add(x.id);
              noLote += Number(x.dados?.valor) || 0;
            }
          }
          if (Math.round((recebido + noLote) * 100) > Math.round(devido * 100)) return 'recebimento maior que o sinal do agendamento';
        }
      }
    }
    if (m.tipo === 'estornos') {
      const d = m.dados;
      if (typeof d.recebimentoId !== 'string') return 'estorno sem recebimento original';
      if (typeof d.motivo !== 'string' || d.motivo.trim().length < 3) return 'motivo do estorno obrigatório';
      const original = q("SELECT dados FROM registros WHERE usuario_id = ? AND tipo = 'recebimentos' AND id = ? AND apagado = 0").get(usuarioId, d.recebimentoId);
      const novoRecebimento = mudancasDoLote.find((x) => x.tipo === 'recebimentos' && x.id === d.recebimentoId && !x.apagado);
      if (!original && !novoRecebimento) return 'recebimento original não encontrado';
      const recebido = original ? ler(original) : novoRecebimento.dados;
      if (d.atendimentoId && recebido.atendimentoId !== d.atendimentoId) return 'estorno não pertence ao atendimento';
      if (d.agendamentoId && recebido.agendamentoId !== d.agendamentoId) return 'estorno não pertence ao agendamento';
      const estornosExistentes = q("SELECT id, dados FROM registros WHERE usuario_id = ? AND tipo = 'estornos' AND apagado = 0").all(usuarioId)
        .map((r) => ({ ...ler(r), id: r.id }));
      const estornado = estornosExistentes
        .filter((r) => r.recebimentoId === d.recebimentoId)
        .reduce((s, r) => s + r.valor, 0);
      const idsNoLote = new Set(estornosExistentes.map((r) => r.id));
      let noLote = 0;
      for (const x of mudancasDoLote) {
        if (x.tipo === 'estornos' && !x.apagado && x.dados?.recebimentoId === d.recebimentoId && !idsNoLote.has(x.id)) {
          idsNoLote.add(x.id);
          noLote += Number(x.dados?.valor) || 0;
        }
      }
      if (Math.round((estornado + noLote) * 100) > Math.round(recebido.valor * 100)) return 'estorno maior que o recebimento original';
    }
    if (TIPOS_ACRESCIMO.has(m.tipo) && ['contratosPacote', 'consumosPacote', 'estornosPacote', 'intencoesRenovacao'].includes(m.tipo)) {
      const d = m.dados;
      if (typeof d.clienteId !== 'string' || !d.clienteId) return 'pacote sem cliente';
    }
    if (m.tipo === 'contratosPacote') {
      const d = m.dados;
      if (!['4', '6'].includes(String(d.total)) && !(Number(d.total) >= 1 && Number(d.total) <= 60)) return 'quantidade de pacote inválida';
      if (!Number.isFinite(d.preco) || (d.preco < 0) || (!d.migradoDe && d.preco <= 0)) return 'preço do pacote inválido';
      if (!dataCivilISO(d.contratadoEm) || !validadeCivilISO(d)) return 'datas do pacote inválidas';
      const usadasMigradas = d.usadasMigradas == null ? 0 : Number(d.usadasMigradas);
      if (!Number.isInteger(usadasMigradas) || usadasMigradas < 0 || usadasMigradas > Number(d.total)) return 'sessões migradas inválidas';
    }
    if (m.tipo === 'consumosPacote') {
      const d = m.dados;
      const tipo = d.tipo === 'consumo' ? 'conclusao' : (d.tipo || 'conclusao');
      if (typeof d.pacoteId !== 'string' || !d.pacoteId) return 'consumo de pacote sem vínculo';
      if (!['conclusao', 'falta_decidida'].includes(tipo)) return 'tipo de consumo inválido';
      const campoVinculo = tipo === 'conclusao' ? 'atendimentoId' : 'agendamentoId';
      if (typeof d[campoVinculo] !== 'string' || !d[campoVinculo]) return 'consumo de pacote sem vínculo';
      const contrato = q("SELECT dados FROM registros WHERE usuario_id = ? AND tipo = 'contratosPacote' AND id = ? AND apagado = 0").get(usuarioId, d.pacoteId);
      const novoContrato = mudancasDoLote.find((x) => x.tipo === 'contratosPacote' && x.id === d.pacoteId && !x.apagado);
      if (!contrato && !novoContrato) return 'pacote do consumo não encontrado';
      const p = contrato ? ler(contrato) : novoContrato.dados;
      if (p.clienteId !== d.clienteId) return 'cliente do consumo não corresponde ao contrato';
      const tipoVinculo = tipo === 'conclusao' ? 'atendimentos' : 'agendamentos';
      const linhaVinculo = q('SELECT dados, atualizado, apagado FROM registros WHERE usuario_id = ? AND tipo = ? AND id = ?')
        .get(usuarioId, tipoVinculo, d[campoVinculo]);
      const alteracaoVinculo = mudancasDoLote.filter((x) => x.tipo === tipoVinculo && x.id === d[campoVinculo])
        .sort((a, b) => b.atualizado - a.atualizado)[0];
      const vinculo = alteracaoVinculo && (!linhaVinculo || alteracaoVinculo.atualizado > linhaVinculo.atualizado)
        ? (alteracaoVinculo.apagado ? null : alteracaoVinculo.dados)
        : (linhaVinculo && !linhaVinculo.apagado ? ler(linhaVinculo) : null);
      if (!vinculo) return tipo === 'conclusao' ? 'atendimento do consumo não encontrado' : 'agendamento da falta não encontrado';
      if (vinculo.clienteId !== d.clienteId) return 'cliente do consumo não corresponde ao vínculo';
      if (tipo === 'conclusao' && vinculo.pacoteId && vinculo.pacoteId !== d.pacoteId && p.migradoDe !== vinculo.pacoteId) {
        return 'pacote do consumo não corresponde ao atendimento';
      }
      if (tipo === 'falta_decidida' && (vinculo.status !== 'Faltou' || vinculo.pacoteFaltaPacoteId !== d.pacoteId)) {
        return 'falta não corresponde ao pacote ou ao status do agendamento';
      }
      const todosConsumos = q("SELECT id, dados FROM registros WHERE usuario_id = ? AND tipo = 'consumosPacote' AND apagado = 0")
        .all(usuarioId).map((r) => ({ ...ler(r), id: r.id }));
      const consumosLote = mudancasDoLote.filter((x) => x.tipo === 'consumosPacote' && !x.apagado)
        .map((x) => ({ ...x.dados, id: x.id }));
      const tipoIgual = (x) => (x.tipo === 'consumo' ? 'conclusao' : (x.tipo || 'conclusao')) === tipo;
      if ([...todosConsumos, ...consumosLote].some((x) => x.id !== m.id && tipoIgual(x) && x[campoVinculo] === d[campoVinculo])) {
        return tipo === 'conclusao' ? 'este atendimento já consumiu um pacote' : 'esta falta já consumiu um pacote';
      }
      const validade = validadeCivilISO(p);
      if (validade && !p.validadeAnterior && validade < hojeNoFuso() && p.estadoVencimento !== 'estendido') return 'pacote vencido aguarda decisão da dona';
      const gravados = q("SELECT id, dados FROM registros WHERE usuario_id = ? AND tipo = 'consumosPacote' AND apagado = 0").all(usuarioId)
        .map((r) => ({ ...ler(r), id: r.id })).filter((r) => r.pacoteId === d.pacoteId && r.tipo !== 'estorno');
      const estornos = q("SELECT dados FROM registros WHERE usuario_id = ? AND tipo = 'estornosPacote' AND apagado = 0").all(usuarioId).map((r) => ler(r)).filter((r) => r.pacoteId === d.pacoteId);
      const doLote = mudancasDoLote.filter((x) => x.tipo === 'consumosPacote' && x.dados?.pacoteId === d.pacoteId);
      // Cada consumo conta uma vez, mesmo repetido no lote ou já gravado. O total já inclui o que está sendo validado.
      const usados = new Set([...gravados.map((r) => r.id), ...doLote.map((x) => x.id)]).size;
      if ((Number(p.usadasMigradas) || 0) + usados - estornos.length > (Number(p.total) || 0)) return 'pacote sem sessão disponível';
    }
    if (m.tipo === 'estornosPacote') {
      const d = m.dados;
      if (typeof d.consumoId !== 'string' || typeof d.motivo !== 'string' || d.motivo.trim().length < 3) return 'estorno de pacote inválido';
      const consumo = q("SELECT dados FROM registros WHERE usuario_id = ? AND tipo = 'consumosPacote' AND id = ? AND apagado = 0").get(usuarioId, d.consumoId);
      if (!consumo) return 'consumo original não encontrado';
      const original = ler(consumo);
      if (typeof d.pacoteId !== 'string' || d.pacoteId !== original.pacoteId) return 'estorno não pertence ao pacote original';
      if (d.clienteId && d.clienteId !== original.clienteId) return 'estorno não pertence à cliente do consumo';
      const existentes = q("SELECT id, dados FROM registros WHERE usuario_id = ? AND tipo = 'estornosPacote' AND apagado = 0").all(usuarioId)
        .map((r) => ({ id: r.id, ...ler(r) }));
      const duplicadoNoLote = mudancasDoLote.some((x) => x.tipo === 'estornosPacote' && x.dados?.consumoId === d.consumoId && x.id !== m.id);
      if (existentes.some((x) => x.consumoId === d.consumoId && x.id !== m.id) || duplicadoNoLote) return 'consumo já estornado';
    }
    if (m.tipo === 'intencoesRenovacao') {
      const d = m.dados;
      const estados = ['ainda_nao_consultada', 'vai_renovar', 'nao_vai_renovar', 'pensando', 'renovacao_realizada'];
      if (!estados.includes(d.estado)) return 'estado de renovação inválido';
    }
    return null;
  }

  const linha = (r) => ({ tipo: r.tipo, id: r.id, dados: r.apagado ? {} : ler(r), atualizado: r.atualizado, apagado: !!r.apagado, rev: r.rev });

  return {
    db,
    fechar: () => db.close(),

    criarUsuario({ email, senha, slug, salao }) {
      const r = q('INSERT INTO usuarios (email, senha, slug, salao, criado_em) VALUES (?, ?, ?, ?, ?) RETURNING id')
        .get(email, senha, slug, salao, new Date().toISOString());
      return r.id;
    },
    usuarioPorEmail: (email) => q('SELECT * FROM usuarios WHERE email = ?').get(email),
    usuarioPorSlug: (slug) => q('SELECT * FROM usuarios WHERE slug = ?').get(slug),
    usuarioPorId: (id) => q('SELECT * FROM usuarios WHERE id = ?').get(id),
    slugLivre: (slug) => !q('SELECT 1 AS x FROM usuarios WHERE slug = ?').get(slug),

    criarSessao(hash, usuarioId, expira, funcionarioId = null, aparelho = '') {
      q('DELETE FROM sessoes WHERE expira < ?').run(Date.now());
      const agora = Date.now();
      q('INSERT INTO sessoes (hash, usuario_id, expira, funcionario_id, aparelho, criada, ultimo_uso) VALUES (?, ?, ?, ?, ?, ?, ?)').run(hash, usuarioId, expira, funcionarioId, String(aparelho).slice(0, 60), agora, agora);
    },
    /** Aparelhos conectados da dona (ou de uma funcionária). O `id` é o número interno da linha, sem expor o hash. */
    aparelhos(usuarioId, funcionarioId = null) {
      const base = 'SELECT rowid AS id, hash, aparelho, criada, ultimo_uso FROM sessoes WHERE usuario_id = ? AND expira > ? AND ';
      return funcionarioId ? q(base + 'funcionario_id = ? ORDER BY ultimo_uso DESC').all(usuarioId, Date.now(), funcionarioId) : q(base + 'funcionario_id IS NULL ORDER BY ultimo_uso DESC').all(usuarioId, Date.now());
    },
    apagarAparelho(usuarioId, funcionarioId, id) {
      return funcionarioId ? q('DELETE FROM sessoes WHERE rowid = ? AND usuario_id = ? AND funcionario_id = ?').run(id, usuarioId, funcionarioId).changes
        : q('DELETE FROM sessoes WHERE rowid = ? AND usuario_id = ? AND funcionario_id IS NULL').run(id, usuarioId).changes;
    },
    tocarSessao(hash) { q('UPDATE sessoes SET ultimo_uso = ? WHERE hash = ? AND (ultimo_uso IS NULL OR ultimo_uso < ?)').run(Date.now(), hash, Date.now() - 600_000); },
    /** Dona ou funcionária: os dados são sempre os da conta (usuario_id); `func` identifica a funcionária, se for o caso. */
    usuarioDaSessao(hash) {
      const r = q('SELECT u.*, s.funcionario_id AS func_id FROM sessoes s JOIN usuarios u ON u.id = s.usuario_id WHERE s.hash = ? AND s.expira > ?').get(hash, Date.now());
      if (!r) return null;
      if (!r.func_id) return { ...r, func: null };
      const f = q('SELECT * FROM funcionarios WHERE id = ? AND usuario_id = ? AND ativo = 1').get(r.func_id, r.id);
      return f ? { ...r, func: f } : null;
    },
    funcionarioPorEmail: (email) => q('SELECT * FROM funcionarios WHERE email = ?').get(email),
    funcionarios: (usuarioId) => q('SELECT id, nome, email, ativo, trocar_senha, criado_em, ultimo_acesso FROM funcionarios WHERE usuario_id = ? ORDER BY nome').all(usuarioId),
    funcionario: (usuarioId, id) => q('SELECT * FROM funcionarios WHERE id = ? AND usuario_id = ?').get(id, usuarioId),
    criarFuncionario: (usuarioId, { nome, email, senha }) => q('INSERT INTO funcionarios (usuario_id, nome, email, senha, criado_em) VALUES (?, ?, ?, ?, ?) RETURNING id').get(usuarioId, nome, email, senha, new Date().toISOString()).id,
    definirSenhaFuncionario: (id, senha, trocar) => q('UPDATE funcionarios SET senha = ?, trocar_senha = ? WHERE id = ?').run(senha, trocar ? 1 : 0, id),
    ativarFuncionario(id, ativo) { q('UPDATE funcionarios SET ativo = ? WHERE id = ?').run(ativo ? 1 : 0, id); if (!ativo) q('DELETE FROM sessoes WHERE funcionario_id = ?').run(id); },
    excluirFuncionario: (id) => q('DELETE FROM funcionarios WHERE id = ?').run(id),
    acessoFuncionario: (id) => q('UPDATE funcionarios SET ultimo_acesso = ? WHERE id = ?').run(new Date().toISOString(), id),
    apagarSessoesFuncionario: (id, manterHash = null) => q('DELETE FROM sessoes WHERE funcionario_id = ? AND hash IS NOT ?').run(id, manterHash),
    apagarSessao: (hash) => q('DELETE FROM sessoes WHERE hash = ?').run(hash),
    apagarSessoesDe(usuarioId, manterHash = null) {
      q('DELETE FROM sessoes WHERE usuario_id = ? AND funcionario_id IS NULL AND hash IS NOT ?').run(usuarioId, manterHash);
    },
    /* ----- verificação em dois fatores ----- */
    totpGuardarPendente: (id, segredo) => q('UPDATE usuarios SET totp_segredo = ?, totp_ativo = 0, totp_ultimo = 0 WHERE id = ?').run(cifra.cifrar(segredo), id),
    totpSegredo: (u) => (u.totp_segredo ? cifra.decifrar(u.totp_segredo) : null),
    totpAtivar: (id, reservaHashes, passo) => q('UPDATE usuarios SET totp_ativo = 1, totp_reserva = ?, totp_ultimo = ? WHERE id = ?').run(JSON.stringify(reservaHashes), passo, id),
    totpDesativar: (id) => q('UPDATE usuarios SET totp_ativo = 0, totp_segredo = NULL, totp_reserva = NULL, totp_ultimo = 0 WHERE id = ?').run(id),
    totpUsarPasso: (id, passo) => q('UPDATE usuarios SET totp_ultimo = ? WHERE id = ?').run(passo, id),
    /** Consome um código de reserva (uso único). */
    totpUsarReserva(id, hash) {
      const u = q('SELECT totp_reserva FROM usuarios WHERE id = ?').get(id);
      const lista = JSON.parse(u?.totp_reserva || '[]');
      if (!lista.includes(hash)) return false;
      q('UPDATE usuarios SET totp_reserva = ? WHERE id = ?').run(JSON.stringify(lista.filter((x) => x !== hash)), id);
      return true;
    },
    totpReservasRestantes: (u) => JSON.parse(u.totp_reserva || '[]').length,
    trocarSenha: (usuarioId, senha) => q('UPDATE usuarios SET senha = ? WHERE id = ?').run(senha, usuarioId),
    guardarCodigo: (usuarioId, codigo) => q('UPDATE usuarios SET codigo = ? WHERE id = ?').run(codigo, usuarioId),

    /**
     * `rev` é o cursor da página devolvida. Enquanto `mais` for true, repita a leitura a partir dele.
     * Por padrão, um erro reverte o lote. Com `parcial`, a tentativa é refeita sem o item inválido
     * e os itens ligados a registros ainda inexistentes. `recusados` conta mudanças filtradas pela permissão da equipe.
     */
    sincronizar(usuarioId, desde, mudancas, permissao = null, { parcial = false } = {}) {
      if (mudancas.length > MAX_MUDANCAS) throw new Error('mudanças demais de uma vez');
      // Funcionária: só lê/escreve os tipos permitidos e não apaga cliente nem atendimento (as mudanças proibidas são ignoradas).
      let recusados = 0;
      if (permissao) {
        mudancas = mudancas.filter((m) => {
          const ok = permissao.escrita.includes(m.tipo) && !(m.apagado && permissao.naoApagar.includes(m.tipo));
          if (!ok) recusados++;
          return ok;
        });
      }
      const tentar = (mudancas) => {
      for (const m of mudancas) {
        if (TIPOS_ACRESCIMO.has(m.tipo)) {
          const existente = q('SELECT 1 FROM registros WHERE usuario_id = ? AND tipo = ? AND id = ?').get(usuarioId, m.tipo, m.id);
          if (existente) continue;
        }
        const e = validar(usuarioId, m, mudancas);
        if (e) throw Object.assign(new Error(e), { item: m });
      }
      const tiposLeitura = permissao ? permissao.leitura : TIPOS;
      db.exec('BEGIN IMMEDIATE');
      try {
        // Revalida o lote já sob o lock de escrita: evita que outro processo altere
        // saldos, sessões, vínculos ou regras entre a validação preliminar e o commit.
        for (const m of mudancas) {
          if (TIPOS_ACRESCIMO.has(m.tipo) && q('SELECT 1 FROM registros WHERE usuario_id = ? AND tipo = ? AND id = ?').get(usuarioId, m.tipo, m.id)) continue;
          const erroValidacao = validar(usuarioId, m, mudancas);
          if (erroValidacao) throw Object.assign(new Error(erroValidacao), { item: m });
        }
        let aceitos = 0;
        const resumo = {};
        const canonicos = [];
        for (let m of mudancas) {
          const original = m;
          try {
          if (m.tipo === 'agendamentos' && !m.apagado) {
            const existente = q('SELECT atualizado, apagado, dados FROM registros WHERE usuario_id = ? AND tipo = ? AND id = ?').get(usuarioId, m.tipo, m.id);
            // Mudanças antigas/duplicadas não devem gerar conflito nem bloquear o lote.
            if (!existente || m.atualizado > existente.atualizado) {
              const novo = m.dados;
              // Só reavalia o choque quando o horário passa a ser ocupado de outra forma:
              // mudar o status de um encaixe já autorizado não pede nova autorização.
              const livre = (s) => ['Cancelado', 'Faltou'].includes(s);
              const antes = existente && !existente.apagado ? ler(existente) : null;
              const mudouHorario = !antes || livre(antes.status)
                || ['data', 'hora', 'duracao', 'profissionalId'].some((c) => String(antes[c] ?? '') !== String(novo[c] ?? ''));
              const ativos = q("SELECT dados FROM registros WHERE usuario_id = ? AND tipo = 'agendamentos' AND apagado = 0").all(usuarioId).map(ler);
              const inicio = (hora) => { const [h, min] = String(hora || '').split(':').map(Number); return h * 60 + min; };
              const ini = inicio(novo.hora), fim = ini + (Number(novo.duracao) || 60);
              const choque = ativos.find((a) => a.id !== m.id && a.data === novo.data && !['Cancelado', 'Faltou'].includes(a.status)
                && !(novo.profissionalId && a.profissionalId && novo.profissionalId !== a.profissionalId)
                && ini < inicio(a.hora) + (Number(a.duracao) || 60) && inicio(a.hora) < fim);
              if (choque && mudouHorario && !livre(novo.status) && novo.conflitoAutorizado !== true) {
                const erro = new Error(`Conflito de agenda: o horário ${novo.hora} se sobrepõe a outro agendamento. Atualize a agenda e confirme o conflito, se for intencional.`);
                erro.codigo = 'CONFLITO_AGENDA';
                erro.extra = {
                  conflito: { tipo: 'agendamentos', id: m.id, data: novo.data, hora: novo.hora, profissionalId: novo.profissionalId || null },
                  conflitandoCom: { id: choque.id, data: choque.data, hora: choque.hora, profissionalId: choque.profissionalId || null },
                };
                throw erro;
              }
            }
            // A autorização é de uso único: nunca é persistida no registro.
            if (Object.hasOwn(m.dados, 'conflitoAutorizado')) {
              const { conflitoAutorizado, ...dados } = m.dados;
              m = { ...m, dados };
            }
          }
          const r = gravar(usuarioId, m, !!permissao);
          if (r) {
            aceitos++;
            const k = (resumo[m.tipo] ||= { novo: 0, alterado: 0, apagado: 0 });
            k[r]++;
          } else if (TIPOS_ACRESCIMO.has(m.tipo)) {
            // Reenvio idempotente: retorna a versão persistida, sem contabilizar nova gravação.
            const existenteAppend = q('SELECT * FROM registros WHERE usuario_id = ? AND tipo = ? AND id = ?').get(usuarioId, m.tipo, m.id);
            if (existenteAppend && !existenteAppend.apagado) canonicos.push(linha(existenteAppend));
          }
          } catch (e) {
            // Falha do próprio banco não é culpa do registro: derruba o pedido inteiro.
            if (e.code !== 'ERR_SQLITE_ERROR') e.item = original;
            throw e;
          }
        }
        const linhas = db.prepare(`SELECT * FROM registros WHERE usuario_id = ? AND rev > ? AND tipo IN (${tiposLeitura.map(() => '?').join(',')}) ORDER BY rev LIMIT ?`).all(usuarioId, desde, ...tiposLeitura, PAGINA + 1);
        db.exec('COMMIT');
        let corte = Math.min(linhas.length, PAGINA), bytes = 0;
        for (let i = 0; i < corte; i++) { bytes += (linhas[i].dados || '').length; if (bytes > LIMITE_PAGINA_BYTES && i > 0) { corte = i; break; } }
        const mais = linhas.length > corte;
        const lote = linhas.slice(0, corte).map(linha);
        if (permissao) for (const m of lote) if (m.tipo === 'config' && !m.apagado) m.dados = ocultarParaEquipe(m.dados);
        const rev = mais ? lote[lote.length - 1].rev : q('SELECT rev FROM usuarios WHERE id = ?').get(usuarioId).rev;
        return { rev, mais, aceitos, recusados, resumo, canonicos, mudancas: lote };
      } catch (e) {
        db.exec('ROLLBACK');
        throw e;
      }
      };

      // Cada tentativa é uma transação inteira. No modo parcial, o registro recusado (e o que depende dele)
      // sai do lote e o restante é tentado de novo.
      const rejeitados = [];
      let restantes = mudancas;
      for (;;) {
        try {
          return { ...tentar(restantes), rejeitados };
        } catch (e) {
          if (!parcial || !e.item) throw e;
          const fora = comDependentes(usuarioId, e.item, restantes);
          for (const m of fora) rejeitados.push({ tipo: m.tipo, id: m.id, erro: e.message, ...(e.codigo ? { codigo: e.codigo, extra: e.extra } : {}) });
          restantes = restantes.filter((m) => !fora.has(m));
        }
      }
    },

    /**
     * Reserva ou remarca um horário dentro de uma transação de escrita.
     * O callback recebe os agendamentos atuais já lidos após BEGIN IMMEDIATE;
     * assim duas requisições concorrentes não conseguem validar o mesmo slot.
     */
    gravarAgendamentoSeLivre(usuarioId, agendamento, verificarDisponibilidade) {
      db.exec('BEGIN IMMEDIATE');
      try {
        const atuais = q("SELECT dados FROM registros WHERE usuario_id = ? AND tipo = 'agendamentos' AND apagado = 0").all(usuarioId).map(ler);
        if (!verificarDisponibilidade(atuais)) {
          db.exec('ROLLBACK');
          return false;
        }
        const existente = q("SELECT atualizado FROM registros WHERE usuario_id = ? AND tipo = 'agendamentos' AND id = ?").get(usuarioId, agendamento.id);
        const m = { tipo: 'agendamentos', id: agendamento.id, dados: agendamento, atualizado: Math.max(Date.now(), (existente?.atualizado || 0) + 1), apagado: false };
        const erro = validar(usuarioId, m);
        if (erro) throw new Error(erro);
        gravar(usuarioId, m);
        db.exec('COMMIT');
        return true;
      } catch (err) {
        db.exec('ROLLBACK');
        throw err;
      }
    },

    /** Gravação feita pelo próprio servidor (cadastro pelo QR do salão). */
    gravarDoServidor(usuarioId, tipo, id, dados, { titular = false } = {}) {
      db.exec('BEGIN IMMEDIATE');
      try {
        const atual = q('SELECT atualizado FROM registros WHERE usuario_id = ? AND tipo = ? AND id = ?').get(usuarioId, tipo, id);
        // A gravação do servidor precisa vencer sempre. Se um aparelho mandou uma data no futuro (relógio adiantado), passa à frente dela;
        // senão a revogação de mensagens, a confirmação de horário etc. seriam descartadas em silêncio.
        const m = { tipo, id, dados, atualizado: Math.max(Date.now(), (atual?.atualizado || 0) + 1), apagado: false, titular };
        const e = validar(usuarioId, m);
        if (e) throw new Error(e);
        if (gravar(usuarioId, m) === false) throw new Error('A gravação do servidor não foi aceita');
        db.exec('COMMIT');
      } catch (err) { db.exec('ROLLBACK'); throw err; }
    },

    lista(usuarioId, tipo) {
      return q('SELECT dados FROM registros WHERE usuario_id = ? AND tipo = ? AND apagado = 0').all(usuarioId, tipo).map(ler);
    },
    registroPorToken(tipo, token) {
      const r = q('SELECT usuario_id, dados FROM registros WHERE tipo = ? AND apagado = 0 AND token = ?').get(tipo, hashToken(String(token)));
      return r ? { usuarioId: r.usuario_id, dados: ler(r) } : null;
    },

    /* ----- privacidade e operação ----- */
    cifraAtiva: cifra.ativa,
    aceitar: (usuarioId, versao) => q('UPDATE usuarios SET aceite_em = ?, aceite_versao = ? WHERE id = ?').run(new Date().toISOString(), versao, usuarioId),
    /** Exclui a conta e, por cascata, todos os registros, sessões e o histórico dela. */
    excluirUsuario: (usuarioId) => q('DELETE FROM usuarios WHERE id = ?').run(usuarioId),
    auditar(usuarioId, evento, ip = null, detalhe = null) {
      q('INSERT INTO auditoria (usuario_id, em, evento, ip, detalhe) VALUES (?, ?, ?, ?, ?)').run(usuarioId, new Date().toISOString(), evento, ip, detalhe);
    },
    auditoriaDe: (usuarioId, n = 40) => q('SELECT em, evento, ip, detalhe FROM auditoria WHERE usuario_id = ? ORDER BY id DESC LIMIT ?').all(usuarioId, n),
    /** Retenção: lápides com mais de `diasLapide`, histórico com mais de `diasAuditoria` e sessões vencidas. */
    expurgar({ diasLapide = 90, diasAuditoria = 180 } = {}) {
      const lapides = q('DELETE FROM registros WHERE apagado = 1 AND atualizado < ?').run(Date.now() - diasLapide * 86400_000).changes;
      const audit = q('DELETE FROM auditoria WHERE em < ?').run(new Date(Date.now() - diasAuditoria * 86400_000).toISOString()).changes;
      const sessoes = q('DELETE FROM sessoes WHERE expira < ?').run(Date.now()).changes;
      return { lapides, audit, sessoes };
    },
    /** Cópia consistente do banco (já com os dados pessoais criptografados, se houver chave). */
    copiarPara(destino) { q('VACUUM INTO ?').run(destino); },
    exportarConta(usuarioId) {
      const u = q('SELECT email, slug, salao, criado_em, aceite_em, aceite_versao FROM usuarios WHERE id = ?').get(usuarioId);
      const registros = q('SELECT tipo, id, dados, atualizado FROM registros WHERE usuario_id = ? AND apagado = 0').all(usuarioId).map((r) => ({ tipo: r.tipo, id: r.id, atualizado: r.atualizado, dados: ler(r) }));
      return { conta: u, registros, auditoria: q('SELECT em, evento, ip, detalhe FROM auditoria WHERE usuario_id = ? ORDER BY id').all(usuarioId) };
    },
  };
}
