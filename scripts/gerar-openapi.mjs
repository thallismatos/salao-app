// Contratos HTTP extraídos dos handlers em server/. Execute com --check para conferir o arquivo.
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const str = (example, extra = {}) => ({ type: 'string', example, ...extra });
const num = (example, extra = {}) => ({ type: 'integer', example, ...extra });
const valor = (example) => ({ type: 'number', example });
const bool = (example = true) => ({ type: 'boolean', example });
const obj = (properties, required = Object.keys(properties)) => ({ type: 'object', properties, required });
const arr = (items, example = []) => ({ type: 'array', items, example });
const nullable = (schema) => ({ ...schema, type: [schema.type, 'null'] });
const email = str('ana@exemplo.com', { maxLength: 120, description: 'Normalizado com trim e minúsculas no cadastro.' });
const senha = str('senha-segura-123', { minLength: 8, maxLength: 200, format: 'password' });
const codigo = str('123456', { description: 'Código TOTP ou de reserva, conforme a operação.' });
const ok = obj({ ok: bool() });
const dono = obj({ papel: str('dona'), email, slug: str('studio-ana'), salao: str('Studio Ana'), temCodigo: bool(), aceiteOk: bool(), cifrado: bool(), doisFatores: bool(false), reservasRestantes: num(0) }, ['papel', 'email', 'slug', 'salao', 'aceiteOk']);
const funcionaria = obj({ papel: str('funcionaria'), nome: str('Ana Lima'), email, slug: str('studio-ana'), salao: str('Studio Ana'), temCodigo: bool(false), aceiteOk: bool(), precisaTrocarSenha: bool(false) });
const usuario = { anyOf: [dono, funcionaria] };
const sessao = obj({ token: str('sessao-ficticia'), usuario });
const sessaoCodigo = obj({ token: str('sessao-ficticia'), usuario, codigoRecuperacao: str('ABCDE-FGHIJ-KLMNO-PQRST') });
const json = (schema) => ({ 'application/json': { schema } });
const paths = {};
const bearer = [{ bearerAuth: [] }];
const metricas = [{ metricasToken: [] }];
const erro = obj({ erro: str('Rota não encontrada') });
const comuns = {
  400: 'JSON inválido ou dados recusados pela operação.', 401: 'Sessão ou credenciais inválidas.',
  403: 'Operação não autorizada.', 404: 'Recurso não encontrado.', 405: 'Método não permitido pelo handler.',
  409: 'Conflito com o estado atual.', 413: 'Pedido maior que o limite de bytes.',
  429: 'Limite de tentativas ou requisições excedido.', 500: 'Erro interno.', 503: 'Banco indisponível.',
};
const param = (name, schema, description, where = 'path') => ({ name, in: where, required: where === 'path', schema, description });
const token = param('token', str('abcdeabcdeabcdea'), 'Segredo do link público. Cartão e horário aceitam [a-z2-9] de 10 a 40 caracteres.');
const slug = param('slug', str('studio-ana'), 'Slug do salão.');
const id = param('id', num(1), 'Identificador numérico da funcionária.');
function add(method, path, description, response, options = {}) {
  const { status = 200, body, auth = false, errors = {}, parameters = [], limit, contentType = 'application/json' } = options;
  const responses = { [status]: { description: 'Sucesso.', content: { [contentType]: { schema: response } } } };
  for (const [code, detail] of Object.entries({ ...(body ? { 400: comuns[400], 413: comuns[413] } : {}), 500: comuns[500], ...errors })) {
    responses[code] = { description: detail || comuns[code], content: json(erro) };
  }
  const operation = { description: description + (limit ? ` Limite de taxa ${limit}.` : ''), security: auth === 'metricas' ? metricas : auth ? bearer : [], responses };
  if (parameters.length) operation.parameters = parameters;
  if (body) operation.requestBody = { required: true, content: json(body) };
  (paths[path] ||= {})[method] = operation;
}
const E = (...codes) => Object.fromEntries(codes.map((c) => [c, comuns[c]]));
const privada = { auth: true, errors: E(401) };
const donoOpts = { auth: true, errors: E(401, 403) };
const entrada = (body, errors, limit, extra = {}) => ({ body, errors: E(...errors), limit, ...extra });
add('get', '/api/saude', 'Verifica o SQLite com SELECT 1.', ok, { errors: E(503) });
add('get', '/api/eu', 'Retorna o perfil da sessão.', usuario, privada);
add('get', '/api/aparelhos', 'Lista sessões do usuário ou funcionária.', obj({ aparelhos: arr(obj({ id: num(1), aparelho: str('Chrome em Windows'), criada: nullable(num(1772366400000)), ultimoUso: nullable(num(1772366400000)), atual: bool() })) }), privada);
add('post', '/api/aparelhos/sair', 'Revoga outro aparelho da mesma conta. O aparelho atual deve usar sair.', ok, { ...privada, body: obj({ id: num(2) }), errors: E(400, 401, 404, 413) });
add('post', '/api/cadastro', 'Cria uma conta de salão e abre sessão. Pode estar fechado por ALLOW_SIGNUP.', sessaoCodigo, entrada(obj({ email, senha, salao: str('Studio Ana', { minLength: 2, maxLength: 60 }), aceite: bool() }), [400, 403, 409, 413, 429], '5 por IP/hora', { status: 201 }));
add('post', '/api/entrar', 'Autentica dona ou funcionária. Para dona com 2FA, a resposta 401 pode incluir precisa2fa.', sessao, entrada(obj({ email, senha, codigo }, ['email', 'senha']), [401, 413, 429], '10 por IP/minuto, com bloqueio adicional por conta'));
add('post', '/api/sair', 'Revoga o bearer se fornecido. Sem token também retorna sucesso.', ok);
add('post', '/api/recuperar', 'Recupera a conta com código de recuperação e, se ativo, segundo fator. Gera novo código e sessão.', sessaoCodigo, entrada(obj({ email, codigo: str('ABCDE-FGHIJ-KLMNO-PQRST'), novaSenha: senha, codigo2fa: codigo }, ['email', 'codigo', 'novaSenha']), [400, 401, 413, 429], '5 por IP/hora, com bloqueio adicional por conta'));
add('post', '/api/senha', 'Troca a senha da sessão e revoga as demais sessões do mesmo usuário.', ok, { ...privada, body: obj({ atual: senha, nova: senha }), errors: E(400, 401, 413, 429), limit: '5 por usuário/10 minutos' });
add('post', '/api/sair-todos', 'Revoga as demais sessões e preserva a atual.', ok, privada);
add('post', '/api/codigo-recuperacao', 'Dona gera novo código após confirmar senha.', obj({ codigoRecuperacao: str('ABCDE-FGHIJ-KLMNO-PQRST') }), { ...donoOpts, body: obj({ senha }), errors: E(401, 403, 413, 429), limit: '5 por usuário/10 minutos' });
add('post', '/api/aceite', 'Registra aceite da versão legal para a dona. Para funcionária retorna sucesso sem gravar aceite.', ok, privada);
add('get', '/api/auditoria', 'Lista até 40 eventos da conta da dona.', obj({ eventos: arr(obj({ em: str('2026-03-01T12:00:00.000Z'), evento: str('login'), ip: str('127.0.0.0'), detalhe: nullable(str('')) }), []) }), donoOpts);
add('post', '/api/excluir-conta', 'Exclui a conta da dona após confirmar senha.', ok, { ...donoOpts, body: obj({ senha }), errors: E(401, 403, 413, 429), limit: '5 por usuário/10 minutos' });
add('get', '/api/metricas', 'Contadores do processo. Token inválido ou não configurado retorna 404.', obj({ requisicoes: num(10), erros5xx: num(0), erros4xx: num(1), limitados: num(0), loginsFalhos: num(0), bloqueios: num(0), em: str('2026-03-01T12:00:00.000Z'), criptografia: bool() }), { auth: 'metricas', errors: E(404) });
add('post', '/api/2fa/iniciar', 'Cria segredo pendente de TOTP para a dona após confirmação da senha.', obj({ segredo: str('JBSWY3DPEHPK3PXP'), uri: str('otpauth://totp/Meu%20Sal%C3%A3o:ana%40exemplo.com?secret=JBSWY3DPEHPK3PXP') }), { ...donoOpts, body: obj({ senha }), errors: E(400, 401, 403, 413, 429), limit: '5 por usuário/10 minutos' });
add('post', '/api/2fa/ativar', 'Ativa o TOTP pendente e retorna códigos de reserva.', obj({ codigosReserva: arr(str('ABCDE-FGHIJ'), ['ABCDE-FGHIJ']) }), { ...donoOpts, body: obj({ codigo }), errors: E(400, 401, 403, 413, 429), limit: '8 por usuário/10 minutos' });
add('post', '/api/2fa/desativar', 'Desativa TOTP após senha e segundo fator se ativo.', ok, { ...donoOpts, body: obj({ senha, codigo }, ['senha']), errors: E(401, 403, 413, 429), limit: '5 por usuário/10 minutos' });
const membro = obj({ id: num(1), nome: str('Ana Lima'), email, ativo: bool(), aguardaTrocaDeSenha: bool(), ultimoAcesso: nullable(str('2026-03-01T12:00:00.000Z')) });
add('get', '/api/equipe', 'Lista funcionárias da dona.', obj({ equipe: arr(membro) }), donoOpts);
add('post', '/api/equipe', 'Cria funcionária. Máximo de 10 por salão.', obj({ id: num(1) }), { ...donoOpts, status: 201, body: obj({ nome: str('Ana Lima', { minLength: 2, maxLength: 60 }), email, senha }), errors: E(400, 401, 403, 409, 413, 429), limit: '20 por usuário/hora' });
for (const [acao, body, descricao] of [
  ['ativo', obj({ ativo: bool() }), 'Ativa somente quando ativo é true.'],
  ['senha', obj({ senha }), 'Redefine a senha e revoga as sessões da funcionária.'],
  ['excluir', obj({}, []), 'Exclui a funcionária.'],
]) add('post', `/api/equipe/{id}/${acao}`, descricao, ok, { ...donoOpts, parameters: [id], body, errors: E(400, 401, 403, 404, 413, 429), limit: '60 por usuário/hora' });
const mudanca = obj({ tipo: str('clientes'), id: str('cliente-1'), dados: { type: 'object', additionalProperties: true, example: { id: 'cliente-1', nome: 'Ana Lima' } }, atualizado: num(1772366400000), apagado: bool(false), rev: num(1) }, ['tipo', 'id', 'dados', 'atualizado', 'apagado']);
add('post', '/api/sync', 'Sincroniza mudanças. Tipos e regras são validados pelo store. aceitaParcial=true permite rejeições individuais. A resposta omite o resumo interno.', obj({ rev: num(0), mais: bool(false), aceitos: num(0), recusados: num(0), canonicos: arr(mudanca), mudancas: arr(mudanca), rejeitados: arr(obj({ tipo: str('clientes'), id: str('cliente-1'), erro: str('Registro inválido') }, ['tipo', 'id', 'erro'])) }), { ...privada, body: obj({ desde: num(0, { minimum: 0 }), mudancas: arr(mudanca), aceitaParcial: bool(false) }, ['desde', 'mudancas']), errors: { ...E(400, 401, 403, 409, 413, 429), 409: 'Conflito de agenda, pode incluir campos adicionais de conflito.' }, limit: '120 por usuário/minuto' });

const pub = (parameters, errors, limit, extra = {}) => ({ parameters, errors: E(...errors), limit, ...extra });
const data = str('2026-03-02', { description: 'Data local no formato AAAA-MM-DD.' });
const hora = str('14:00', { description: 'Horário local no formato HH:mm.' });
const servico = str('Corte');
const cartao = obj({ salao: str('Studio Ana'), whatsapp: str('5511999991234'), nome: str('Ana'), codigo: str('SALAO:cliente-1'), ref: nullable(str('abcdeabcdeabcdea')), visitasPremio: num(10), premio: str('Corte'), carimbos: num(2), faltam: num(8), premioLiberado: bool(false), visitas: num(2), cashbackPct: valor(5), bonusIndicacao: valor(1), historico: arr(obj({ data, servico, premio: bool(false) })), proximo: nullable(obj({ data, hora, servico, quando: str('amanhã') })), slug: str('studio-ana'), mensagensAtivas: bool(), pedidos: arr(obj({ tipo: str('acesso'), em: str('2026-03-01T12:00:00.000Z'), atendido: bool(false) })) });
add('get', '/api/publico/cartao/{token}', 'Consulta cartão pelo segredo do link.', cartao, pub([token], [404, 429], '90 por IP/minuto, compartilhado com outras consultas públicas'));
add('get', '/api/publico/presente/{token}', 'Consulta saldo e validade do presente.', obj({ salao: str('Studio Ana'), whatsapp: str('5511999991234'), codigo: str('P123'), para: str('Ana'), de: str('Lia'), mensagem: str('Parabéns'), valor: num(100), saldo: num(100), status: str('Ativo'), validade: nullable(data) }), pub([token], [404, 429], '90 por IP/minuto, compartilhado com outras consultas públicas'));
const online = obj({ servicos: arr(obj({ nome: servico, duracao: num(60), preco: nullable(num(80)) })), politica: str('Avise com 24 horas de antecedência.'), maxDias: num(30), dias: arr(num(1), [1]), whatsapp: str('5511999991234'), endereco: str('Rua das Flores, 10'), pix: nullable(obj({ chave: str('studio@exemplo.com'), nome: str('Studio Ana'), cidade: str('São Paulo'), sinalPct: num(20), prazoH: num(24) })) });
add('get', '/api/publico/salao/{slug}', 'Dados públicos do salão e opções de agendamento, se ativas.', obj({ salao: str('Studio Ana'), premio: str('Corte'), visitasPremio: num(10), cashbackPct: num(5), bonusIndicacao: num(1), portfolio: arr(obj({ id: str('foto-1'), legenda: str('Corte') })), online: nullable(online) }), pub([slug], [404, 429], '90 por IP/minuto, compartilhado com outras consultas públicas'));
add('get', '/api/publico/foto/{slug}/{id}', 'Retorna JPEG apenas de foto pública do portfólio com online ativo.', { type: 'string', format: 'binary' }, pub([slug, param('id', str('foto-1', { pattern: '^[A-Za-z0-9_-]{1,40}$' }), 'ID da foto.')], [404, 429], '240 por IP/minuto', { contentType: 'image/jpeg' }));
add('get', '/api/publico/recibo/{token}', 'Consulta recibo. O token aceita 12 a 64 caracteres alfanuméricos, _ e -.', obj({ whatsapp: str('5511999991234'), fidelidade: obj({ atual: num(2), meta: num(10), liberado: bool(false), premio: str('Corte') }), salao: str('Studio Ana'), nome: str('Ana'), data, itens: arr(obj({ servico, valor: num(80) })), credito: num(0), gift: num(0), sinal: num(0), total: num(80), pagamento: str('PIX'), fiado: bool(false) }), pub([token], [404, 429], '60 por IP/minuto'));
add('get', '/api/publico/horarios/{slug}', 'Consulta horários livres para serviço e data.', obj({ horarios: arr(hora, ['14:00', '15:00']) }), pub([slug, param('servico', servico, 'Nome do serviço.', 'query'), param('data', data, 'Data local.', 'query')], [404, 429], '120 por IP/minuto'));
add('post', '/api/publico/agendar/{slug}', 'Registra pedido sujeito à disponibilidade e aprovação do salão.', ok, pub([slug], [400, 403, 404, 409, 413, 429], '6 por IP/hora e 100 por salão/dia; até 3 pedidos pendentes por telefone', { status: 201, body: obj({ nome: str('Ana Lima', { minLength: 2, maxLength: 80 }), telefone: str('11999991234'), servico, data, hora, consentimento: bool(), obs: str('Prefiro pela tarde', { maxLength: 200 }), ciente: bool() }, ['nome', 'telefone', 'servico', 'data', 'hora', 'consentimento']) }));
const horario = obj({ salao: str('Studio Ana'), whatsapp: str('5511999991234'), endereco: str('Rua das Flores, 10'), servico, data, hora, duracao: num(60), valor: valor(80), sinal: valor(0), sinalRecebidoEm: nullable(num(1772366400000)), pix: nullable(obj({ chave: str('studio@exemplo.com'), nome: str('Studio Ana'), cidade: str('São Paulo') })), expiraEm: nullable(num(1772366400000)), politica: str('Avise com 24 horas de antecedência.'), acoes: obj({ confirmar: bool(), cancelar: bool(false), remarcar: bool(false), prazoH: num(2), foraDoPrazo: bool(false) }), slug: str('studio-ana') });
add('get', '/api/publico/horario/{token}', 'Consulta horário pelo segredo do link.', horario, pub([token], [404, 429], '60 por IP/hora'));
add('post', '/api/publico/horario/{token}/confirmar', 'Confirma horário quando permitido.', obj({ ok: bool(), status: str('Confirmado'), data, hora }), pub([token], [404, 409, 429], '60 por IP/hora e 200 por salão/dia'));
function blocked(method, path, status, description) {
  const operation = { description, security: [], parameters: [token], responses: { [status]: { description, content: json(erro) }, 404: { description: 'Token inválido ou não encontrado.', content: json(erro) }, 429: { description: comuns[429], content: json(erro) }, 500: { description: comuns[500], content: json(erro) } } };
  (paths[path] ||= {})[method] = operation;
}
for (const action of ['cancelar', 'remarcar']) blocked('post', `/api/publico/horario/{token}/${action}`, 403, 'A equipe deve cancelar ou reagendar. O link público não executa esta ação.');
blocked('get', '/api/publico/horario/{token}/horarios', 403, 'Consulta de horários para remarcação é bloqueada neste link.');
for (const action of ['confirmar', 'cancelar', 'remarcar']) blocked('get', `/api/publico/horario/{token}/${action}`, 405, 'Método não permitido para esta ação.');
blocked('post', '/api/publico/horario/{token}', 405, 'Método não permitido para consulta do horário.');
blocked('post', '/api/publico/horario/{token}/horarios', 405, 'Método não permitido para esta ação.');
add('post', '/api/publico/parar/{token}', 'Revoga consentimento. voltar=true é recusado.', obj({ ok: bool(), mensagensAtivas: bool(false) }), pub([token], [403, 404, 413, 429], '20 por IP/hora', { body: obj({ voltar: bool(false) }, []) }));
add('post', '/api/publico/pedido/{token}', 'Registra pedido da titular. Até cinco pedidos em aberto.', ok, pub([token], [400, 404, 413, 429], '20 por IP/hora', { status: 201, body: obj({ tipo: str('acesso', { enum: ['acesso', 'correcao', 'exclusao', 'outro'] }), msg: str('Solicito uma cópia.', { maxLength: 300 }) }, ['tipo']) }));
blocked('get', '/api/publico/meus-dados/{token}', 403, 'Exportação pelo link é bloqueada. Solicite os dados diretamente ao salão.');
add('post', '/api/publico/entrar/{slug}', 'Cria cartão com consentimento ou informa que o telefone já está cadastrado.', obj({ token: str('abcdeabcdeabcdea') }), pub([slug], [400, 404, 413, 429], '8 por IP/hora e 200 por salão/dia', { status: 201, body: obj({ nome: str('Ana Lima', { minLength: 2, maxLength: 80 }), telefone: str('11999991234'), consentimento: bool(), ref: str('abcdeabcdeabcdea') }, ['nome', 'telefone', 'consentimento']) }));
// O cadastro público existente responde 200 quando o telefone já está cadastrado.
paths['/api/publico/entrar/{slug}'].post.responses[200] = { description: 'Telefone já cadastrado.', content: json(obj({ jaTem: bool() })) };
paths['/api/sair'].post.security = [{}, ...bearer];
for (const path of ['/api/cadastro', '/api/entrar', '/api/recuperar']) {
  paths[path].post.parameters = [param('User-Agent', str('Mozilla/5.0'), 'Usado para identificar o aparelho da sessão.', 'header')];
}
const limitesCorpo = {
  '/api/aparelhos/sair': 200, '/api/cadastro': 10_000, '/api/entrar': 10_000,
  '/api/recuperar': 10_000, '/api/senha': 10_000, '/api/codigo-recuperacao': 10_000,
  '/api/excluir-conta': 10_000, '/api/2fa/iniciar': 2_000, '/api/2fa/ativar': 2_000,
  '/api/2fa/desativar': 2_000, '/api/equipe': 5_000, '/api/equipe/{id}/ativo': 2_000,
  '/api/equipe/{id}/senha': 2_000, '/api/equipe/{id}/excluir': 2_000, '/api/sync': 1_000_000,
  '/api/publico/agendar/{slug}': 5_000, '/api/publico/parar/{token}': 2_000,
  '/api/publico/pedido/{token}': 2_000, '/api/publico/entrar/{slug}': 5_000,
};
for (const [path, bytes] of Object.entries(limitesCorpo)) paths[path].post['x-max-body-bytes'] = bytes;
paths['/api/sync'].post.requestBody.content['application/json'].schema.properties.mudancas.maxItems = 500;
paths['/api/equipe/{id}/excluir'].post.requestBody.required = false;

// Exemplos de erros observáveis nos handlers. Um status pode ter várias causas.
const mensagens = {
  'POST /api/cadastro': { 400: 'É preciso aceitar os Termos de Uso e a Política de Privacidade', 403: 'Novos cadastros estão fechados neste servidor', 409: 'Já existe uma conta com esse e-mail' },
  'POST /api/entrar': { 401: 'E-mail ou senha incorretos' },
  'POST /api/recuperar': { 400: 'A senha precisa ter pelo menos 8 caracteres', 401: 'E-mail ou código de recuperação incorretos' },
  'POST /api/senha': { 401: 'A senha atual está incorreta' },
  'POST /api/codigo-recuperacao': { 401: 'A senha está incorreta' },
  'POST /api/excluir-conta': { 401: 'A senha está incorreta' },
  'POST /api/2fa/iniciar': { 400: 'A verificação em dois fatores já está ativa', 401: 'A senha está incorreta' },
  'POST /api/2fa/ativar': { 400: 'Código incorreto. Confira a hora do celular e tente de novo.' },
  'POST /api/2fa/desativar': { 401: 'Código incorreto ou já usado' },
  'POST /api/equipe': { 400: 'Limite de 10 funcionárias por salão', 409: 'Já existe uma conta com esse e-mail' },
  'POST /api/aparelhos/sair': { 400: 'Aparelho inválido', 404: 'Aparelho não encontrado' },
  'POST /api/sync': { 400: 'Pedido de sincronização inválido', 403: 'Troque a senha inicial para continuar', 409: 'Conflito de agenda: o horário 14:00 se sobrepõe a outro agendamento.' },
  'GET /api/saude': { 503: 'Banco indisponível' },
  'GET /api/metricas': { 404: 'Rota não encontrada' },
  'POST /api/publico/agendar/{slug}': { 400: 'Informe seu nome', 403: 'Não foi possível pedir este horário pelo link. Fale com o salão pelo WhatsApp.', 404: 'Salão não encontrado', 409: 'Esse horário acabou de ser ocupado. Escolha outro.', 429: 'Você já tem pedidos aguardando resposta do salão.' },
  'GET /api/publico/cartao/{token}': { 404: 'Cartão não encontrado' },
  'GET /api/publico/presente/{token}': { 404: 'Presente não encontrado' },
  'GET /api/publico/salao/{slug}': { 404: 'Salão não encontrado' },
  'GET /api/publico/foto/{slug}/{id}': { 404: 'Foto não encontrada' },
  'GET /api/publico/recibo/{token}': { 404: 'Recibo não encontrado' },
  'GET /api/publico/horarios/{slug}': { 404: 'Salão não encontrado' },
  'GET /api/publico/horario/{token}': { 404: 'Horário não encontrado' },
  'POST /api/publico/horario/{token}/confirmar': { 404: 'Horário não encontrado', 409: 'Este horário não precisa de confirmação' },
  'POST /api/publico/parar/{token}': { 403: 'Para voltar a receber mensagens, confirme diretamente com o salão.', 404: 'Cartão não encontrado' },
  'POST /api/publico/pedido/{token}': { 400: 'Escolha o tipo do pedido', 404: 'Cartão não encontrado', 429: 'Você já tem pedidos em aberto. O salão vai responder.' },
  'POST /api/publico/entrar/{slug}': { 400: 'Informe seu nome', 404: 'Salão não encontrado' },
  'GET /api/publico/meus-dados/{token}': { 403: 'Por segurança, solicite uma cópia dos seus dados diretamente ao salão.' },
  'GET /api/publico/horario/{token}/horarios': { 403: 'Cancelamento e reagendamento não são feitos pelo link da cliente' },
  'POST /api/publico/horario/{token}/cancelar': { 403: 'Cancelamento e reagendamento só podem ser feitos pela equipe' },
  'POST /api/publico/horario/{token}/remarcar': { 403: 'Cancelamento e reagendamento só podem ser feitos pela equipe' },
};
const padraoErro = { 400: 'JSON inválido', 401: 'Entre na sua conta para continuar', 403: 'Só a dona do salão pode fazer isso', 404: 'Rota não encontrada', 405: 'Método não permitido', 409: 'Conflito de agenda', 413: 'Pedido grande demais', 429: 'Muitas tentativas. Espere um pouco e tente de novo.', 500: 'Erro interno', 503: 'Banco indisponível' };
function amostra(schema) {
  if ('example' in schema) return schema.example;
  if (schema.anyOf) return amostra(schema.anyOf[0]);
  if (schema.type === 'object') return Object.fromEntries((schema.required || []).map((k) => [k, amostra(schema.properties[k])]));
  return null;
}
for (const [path, methods] of Object.entries(paths)) for (const [method, op] of Object.entries(methods)) {
  op.operationId = `${method}_${path.replace(/[^a-zA-Z0-9]+/g, '_').replace(/_$/, '')}`;
  if (op.requestBody) {
    const media = op.requestBody.content['application/json'];
    media.example = amostra(media.schema);
  }
  for (const [status, response] of Object.entries(op.responses)) {
    const media = response.content?.['application/json'];
    if (!media) continue;
    if (Number(status) >= 400) {
      const mensagem = mensagens[`${method.toUpperCase()} ${path}`]?.[status] || padraoErro[status];
      media.example = { erro: mensagem };
      response.description += ` Exemplo de mensagem: ${mensagem}.`;
    } else media.example = amostra(media.schema);
  }
}
// Valores monetários e percentuais podem conter casas decimais.
function ajustarNumeros(schema) {
  if (!schema || typeof schema !== 'object') return;
  for (const [key, value] of Object.entries(schema.properties || {})) {
    if (['valor', 'saldo', 'total', 'credito', 'gift', 'sinal', 'preco', 'cashbackPct', 'bonusIndicacao', 'sinalPct'].includes(key) && value.type === 'integer') value.type = 'number';
    if (key === 'whatsapp' && value.type === 'string') value.type = ['string', 'null'];
    ajustarNumeros(value);
  }
  if (schema.items) ajustarNumeros(schema.items);
  for (const item of schema.anyOf || []) ajustarNumeros(item);
}
for (const methods of Object.values(paths)) for (const op of Object.values(methods)) {
  if (op.requestBody) ajustarNumeros(op.requestBody.content['application/json'].schema);
  for (const response of Object.values(op.responses)) for (const media of Object.values(response.content || {})) ajustarNumeros(media.schema);
}
// Extrai mensagens literais dos blocos de cada handler para os exemplos de erro.
const fontes = Object.fromEntries(['server.js', 'contas-equipe.js', 'sincronizacao.js', 'paginas-publicas.js'].map((f) => [f, readFileSync(new URL(`../server/${f}`, import.meta.url), 'utf8').split(/\r?\n/)]));
function bloco(arquivo, inicio, proximo) {
  const linhas = fontes[arquivo];
  const de = linhas.findIndex(inicio);
  if (de < 0) return null;
  let ate = linhas.findIndex((l, i) => i > de && proximo(l));
  if (ate < 0) ate = linhas.length;
  return { arquivo, linha: de + 1, codigo: linhas.slice(de, ate).join('\n') };
}
function fonteOperacao(method, path) {
  const verbo = method.toUpperCase();
  if (path.startsWith('/api/publico/')) {
    const nome = path.split('/')[3];
    const inicio = (l) => l.includes('publico') && l.includes('exec(rota)');
    return bloco('paginas-publicas.js', (l) => inicio(l) && (l.split('publico')[1]?.match(/[a-z-]+/)?.[0] === (nome === 'pedido' ? 'parar' : nome)), inicio);
  }
  if (path.startsWith('/api/equipe/{id}/')) return bloco('contas-equipe.js', (l) => l.includes('m0 = /^POST'), (l) => l.includes('return false;'));
  const conta = bloco('contas-equipe.js', (l) => l.includes(`rota === '${verbo} ${path}'`), (l) => l.includes('rota ===') || l.includes('m0 = /^POST') || l.includes('return false;'));
  if (conta) return conta;
  if (path === '/api/sync') return { arquivo: 'sincronizacao.js', linha: fontes['sincronizacao.js'].findIndex((l) => l.includes("'/api/sync'")) + 1, codigo: fontes['sincronizacao.js'].join('\n') };
  return bloco('server.js', (l) => (l.includes(`.on('${verbo}', '${path}'`) || (l.includes(`req.method === '${verbo}'`) && l.includes(`'${path}'`))), (l) => l.includes(".on('") || l.includes('if (req.method') || l.includes('async function api'));
}
for (const [path, methods] of Object.entries(paths)) for (const [method, op] of Object.entries(methods)) {
  const fonte = fonteOperacao(method, path);
  if (!fonte || fonte.linha < 1) throw new Error(`Handler não localizado para ${method} ${path}`);
  op['x-source'] = `server/${fonte.arquivo}:${fonte.linha}`;
  for (const [status, resposta] of Object.entries(op.responses)) {
    if (Number(status) < 400) continue;
    const media = resposta.content?.['application/json'];
    if (!media) continue;
    let literais = [...fonte.codigo.matchAll(/new ErroHttp\((\d+), '([^']*)'/g)].filter((m) => m[1] === status).map((m) => m[2]);
    if (path.includes('/horario/{token}/confirmar') && method === 'post') literais = literais.filter((s) => s.includes('confirmação'));
    if (path.includes('/publico/parar/')) literais = literais.filter((s) => !s.includes('tipo do pedido') && !s.includes('pedidos em aberto'));
    if (path.includes('/publico/pedido/')) literais = literais.filter((s) => !s.includes('voltar a receber'));
    const mensagensErro = [...new Set([media.example?.erro, ...literais].filter(Boolean))];
    if (mensagensErro.length > 1) {
      delete media.example;
      media.examples = Object.fromEntries(mensagensErro.map((erro, i) => {
        const precisa2fa = status === '401' && ((path === '/api/entrar' && erro !== 'E-mail ou senha incorretos') || (path === '/api/recuperar' && erro.startsWith('Esta conta usa')));
        return [`caso${i + 1}`, { value: { erro, ...(precisa2fa ? { precisa2fa: true } : {}) } }];
      }));
    }
  }
}
const extraErro = (fields, exemplo) => ({ type: 'object', properties: { erro: str('Erro'), ...fields }, required: ['erro'], example: exemplo });
paths['/api/entrar'].post.responses[401].content['application/json'].schema = extraErro({ precisa2fa: bool() }, { erro: 'Digite o código do app autenticador', precisa2fa: true });
paths['/api/recuperar'].post.responses[401].content['application/json'].schema = extraErro({ precisa2fa: bool() }, { erro: 'Esta conta usa verificação em dois fatores: informe também o código do app ou um código de reserva', precisa2fa: true });
paths['/api/sync'].post.responses[409].content['application/json'].schema = extraErro({
  conflito: obj({ tipo: str('agendamentos'), id: str('agenda-1'), data: str('2026-03-02'), hora: str('14:00'), profissionalId: nullable(str('prof-1')) }),
  conflitandoCom: obj({ id: str('agenda-2'), data: str('2026-03-02'), hora: str('14:00'), profissionalId: nullable(str('prof-1')) }),
}, { erro: 'Conflito de agenda' });

const spec = {
  openapi: '3.1.0', info: { title: 'API Meu Salão', version: '4.2.0', description: 'Contrato HTTP dos handlers em server/. Erros retornam JSON com erro e, em alguns casos, campos adicionais. Corpos JSON são lidos independentemente de Content-Type. Limites de bytes são aplicados ao corpo. HTTPS pode produzir redirecionamento 308 antes do handler quando FORCE_HTTPS está ativo; /api/saude é exceção. A resposta JSON usa Cache-Control: no-store. O servidor pode aplicar gzip se aceito e o corpo exceder 1024 bytes.' },
  paths, components: { securitySchemes: { bearerAuth: { type: 'http', scheme: 'bearer', description: 'Token de sessão retornado por entrar ou cadastro.' }, metricasToken: { type: 'apiKey', in: 'header', name: 'X-Metricas-Token' } } },
};
const destino = fileURLToPath(new URL('../docs/openapi.json', import.meta.url));
const conteudo = JSON.stringify(spec, null, 2) + '\n';
if (process.argv.includes('--check')) {
  if (readFileSync(destino, 'utf8').replace(/\r\n/g, '\n') !== conteudo) { console.error('docs/openapi.json desatualizado. Execute node scripts/gerar-openapi.mjs.'); process.exitCode = 1; }
  else console.log('OpenAPI atualizado.');
} else {
  writeFileSync(destino, conteudo);
  console.log('OpenAPI gerado em docs/openapi.json.');
}
