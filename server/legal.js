// Páginas legais servidas pelo próprio app (/privacidade, /termos, /cookies). Os dados da empresa vêm de variáveis de ambiente.
export const VERSAO_LEGAL = '2026-12-22';

const esc = (t) => String(t).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

const PAGINAS = {
  privacidade: { titulo: 'Política de Privacidade', corpo: (e) => `
<p class="muted">Versão ${VERSAO_LEGAL}. Vale para o aplicativo Meu Salão e para as páginas públicas das clientes (cartão fidelidade, gift card, cadastro pelo QR e recibo do atendimento).</p>

<h2>1. Quem é quem</h2>
<p><strong>Salões (quem usa o app).</strong> Para os dados da conta do salão (e-mail, nome do salão, histórico de acessos), a controladora é ${e.nome}${e.cnpj ? ` (CNPJ ${e.cnpj})` : ''}.</p>
<p><strong>Clientes dos salões.</strong> Para os dados das clientes (nome, telefone, histórico de atendimentos, cartão fidelidade), a <strong>controladora é o salão</strong>, que decide para que usá-los. ${e.nome} atua como <strong>operadora</strong>: guarda e processa esses dados por conta e conforme as instruções do salão.</p>
<p>Contato sobre privacidade${e.encarregado ? ` (encarregado/a: ${e.encarregado})` : ''}: <a href="mailto:${e.email}">${e.email}</a>.</p>

<h2>2. Quais dados tratamos e para quê</h2>
<table>
<tr><th>Dado</th><th>Para quê</th><th>Base legal (LGPD, art. 7º)</th></tr>
<tr><td>Salão: e-mail, senha (guardada só como hash), nome do salão, aceite dos termos</td><td>Criar e proteger a conta, fornecer o app</td><td>Execução de contrato (V)</td></tr>
<tr><td>Funcionárias: nome, e-mail e senha (em hash), criados pela dona do salão; data do último acesso</td><td>Dar acesso limitado ao app para quem trabalha no salão</td><td>Execução de contrato (V) e legítimo interesse (IX)</td></tr>
<tr><td>Salão e equipe: aparelhos conectados (tipo de aparelho e navegador, data de entrada e do último uso)</td><td>Mostrar onde a conta está aberta e permitir desconectar um aparelho</td><td>Legítimo interesse (IX)</td></tr>
<tr><td>Salão: endereço IP truncado e data de acessos e alterações de segurança</td><td>Segurança e prevenção a fraude, mostrar a atividade da conta</td><td>Legítimo interesse (IX)</td></tr>
<tr><td>Cliente: primeiro nome, serviços, valores e forma de pagamento na página de recibo, aberta por quem tiver o link</td><td>Comprovar o atendimento</td><td>Execução de contrato entre cliente e salão (V)</td></tr>
<tr><td>Cliente: nome, telefone/WhatsApp, origem do cadastro, observações do salão</td><td>Agenda, atendimento, cartão fidelidade, cashback, indicação</td><td>Execução de contrato entre cliente e salão (V)</td></tr>
<tr><td>Cliente: histórico de atendimentos e valores</td><td>Fidelidade, crédito, controle financeiro do salão; guarda de registros financeiros</td><td>Execução de contrato (V) e obrigação legal/regulatória (II)</td></tr>
<tr><td>Cliente: consentimento (data, canal, versão do texto) </td><td>Enviar mensagens de lembrete e promoção por WhatsApp</td><td>Consentimento (I)</td></tr>
<tr><td>Cliente, opcional: cuidados de saúde (por exemplo, alergias ou sensibilidade da pele e das unhas) e a data em que ela concordou com esse registro</td><td>Atender com segurança, escolhendo produtos e técnicas adequados</td><td>Consentimento específico para dado sensível (art. 11, I)</td></tr>
<tr><td>Cliente, opcional: dia e mês do aniversário (sem o ano)</td><td>Oferecer o mimo de aniversário no mês e avisar a cliente</td><td>Consentimento (I), pode ser retirado a qualquer momento</td></tr>
<tr><td>Cliente, opcional: fotos de referência e de antes e depois na ficha, com data e legenda</td><td>Repetir o trabalho, comparar resultados e mostrar o histórico para a própria cliente</td><td>Execução de contrato (V)</td></tr>
</table>
<p>O único dado sensível que o app comporta é o campo <strong>opcional de cuidados de saúde</strong> da ficha da cliente (por exemplo, alergias). O salão só pode preenchê-lo se a cliente concordar, e esse acordo fica registrado com a data. A cliente pode pedir a correção ou a exclusão desse registro a qualquer momento. Não coletamos biometria, não coletamos dados de crianças de propósito e não vendemos dados. Não usamos inteligência artificial para decidir nada sobre você nem para criar perfis.</p>

<h2>3. Com quem compartilhamos</h2>
<p>Só com quem precisa para o app funcionar: a hospedagem do servidor e, se você tocar no botão, o WhatsApp (as mensagens são enviadas por você, a partir do seu aparelho). Não há anúncios nem ferramentas de rastreamento de terceiros. Se algum dado for armazenado fora do Brasil pela hospedagem, isso será informado e feito com as garantias da LGPD (arts. 33 a 36).</p>

<h2>4. Por quanto tempo guardamos</h2>
<ul>
<li>Conta do salão e dados das clientes: enquanto a conta existir. Ao excluir a conta, tudo é apagado do servidor (cópias de segurança deixam de existir em até 14 dias).</li>
<li>Cliente excluída pelo salão: nome, telefone e demais dados somem do servidor na hora; resta só um marcador sem dados, apagado em 90 dias.</li>
<li>Registros financeiros dos atendimentos: guardados sem identificar a cliente quando ela é excluída, para o salão cumprir obrigações contábeis e fiscais.</li>
<li>Histórico de segurança da conta: 180 dias.</li>
<li>Clientes sem nenhuma visita há mais de 24 meses: o app avisa o salão para revisar e excluir.</li>
</ul>

<h2>5. Seus direitos (LGPD, art. 18)</h2>
<p>Você pode pedir: confirmação de que tratamos seus dados, acesso, correção, anonimização ou exclusão, portabilidade, informação sobre compartilhamento e a revogação do consentimento. <strong>Clientes</strong> podem revogar o consentimento para mensagens pelo cartão fidelidade e solicitar acesso, correção ou exclusão por meio de um pedido ao salão. Para proteger os dados, a cópia é fornecida após confirmação da titularidade. O salão recebe o pedido dentro do app. Para confirmação e acesso, a resposta simplificada é imediata ou a declaração completa é fornecida em até 15 dias contados do pedido, conforme o art. 19 da LGPD. Os demais pedidos seguem os prazos aplicáveis. Se preferir, escreva para ${e.email}. Você também pode reclamar à Autoridade Nacional de Proteção de Dados (ANPD).</p>
<p><strong>Salões</strong> podem exportar tudo (Mais &gt; Conta e backup), trocar a senha, ver a atividade da conta e <strong>excluir a conta e todos os dados</strong> (Mais &gt; Privacidade).</p>

<h2>6. Como protegemos</h2>
<p>Conexão criptografada (HTTPS), senhas com hash forte (scrypt), dados pessoais das clientes criptografados no servidor quando a chave está ativa, limite de tentativas, cabeçalhos de segurança, cópias de segurança automáticas e histórico de segurança. Nenhum sistema é 100% seguro; se houver um incidente que possa causar risco ou dano relevante, comunicaremos os salões afetados e a ANPD nos prazos da lei.</p>

<h2>7. Cookies e armazenamento no aparelho</h2>
<p>Veja a <a href="/cookies">Política de Cookies</a>. Resumo: não usamos cookies nem rastreadores; guardamos dados no aparelho para o app funcionar sem internet e, nas páginas públicas, apenas o código do cartão da cliente para reconhecê-la quando ela volta.</p>

<h2>8. Mudanças</h2>
<p>Se esta política mudar de forma relevante, o app pede um novo aceite. A versão vigente e a data aparecem no topo desta página.</p>` },

  termos: { titulo: 'Termos de Uso', corpo: (e) => `
<p class="muted">Versão ${VERSAO_LEGAL}.</p>
<h2>1. Quem oferece o serviço</h2>
<p>O Meu Salão é oferecido por ${e.nome}${e.cnpj ? `, CNPJ ${e.cnpj}` : ''}, contato <a href="mailto:${e.email}">${e.email}</a> (“nós”). Ao criar a conta você (“salão”) aceita estes termos e a <a href="/privacidade">Política de Privacidade</a>.</p>
<h2>2. O que o app faz</h2>
<p>Agenda, cadastro de clientes, registro de atendimentos e gastos, resumo financeiro, cartão fidelidade com QR, gift card, indicação, cashback, lembretes de retorno, catálogo de serviços, despesas fixas, recibo do atendimento, comissão da equipe com venda de produtos e previsão de caixa. As mensagens de WhatsApp são abertas no seu aparelho e enviadas por você: não enviamos mensagens em seu nome.</p>
<h2>3. Sua conta</h2>
<ul>
<li>Você é responsável por guardar a senha e o <strong>código de recuperação</strong>. Sem eles não conseguimos devolver o acesso.</li>
<li>Você garante que tem o direito de cadastrar os dados das suas clientes e que vai pedir o consentimento delas antes de enviar mensagens.</li>
<li>Você é a controladora dos dados das suas clientes e deve atender os pedidos delas (acesso, correção, exclusão, parar mensagens) pelo app.</li>
<li>Não use o app para spam, para enviar mensagens a quem pediu para parar, para fraude ou para violar direitos de terceiros.</li>
</ul>
<h2>4. Preços e cobrança</h2>
<p>${e.cobranca || 'No momento o app é oferecido sem cobrança.'} Se um dia houver planos pagos, os preços, o que está incluso, a periodicidade e a forma de pagamento serão mostrados com clareza antes da contratação, sem taxas escondidas, e qualquer mudança de preço será avisada com antecedência de pelo menos 30 dias.</p>
<h2>5. Cancelamento e reembolso</h2>
<p>Você pode cancelar a qualquer momento, sem multa, em Mais &gt; Privacidade &gt; Excluir conta, ou pelo e-mail de contato. Em caso de contratação paga à distância, vale o direito de arrependimento de 7 dias (art. 49 do Código de Defesa do Consumidor), com devolução integral. Antes de excluir, exporte o seu backup.</p>
<h2>6. Disponibilidade e responsabilidade</h2>
<p>Fazemos cópias de segurança e cuidamos da estabilidade, mas o serviço pode ter interrupções. Os números do app (resumo financeiro, impostos, comissões) são um apoio de gestão e não substituem contador. Na extensão permitida pela lei, não respondemos por lucros cessantes, e nossa responsabilidade se limita ao que o salão pagou nos últimos 12 meses, sem afastar direitos do consumidor previstos em lei.</p>
<h2>7. Propriedade e licença</h2>
<p>O software é protegido por direitos autorais. Concedemos ao salão uma licença de uso limitada, não exclusiva e intransferível, enquanto a conta existir. Os dados cadastrados continuam sendo do salão.</p>
<h2>8. Mudanças e encerramento</h2>
<p>Podemos atualizar estes termos; mudanças relevantes pedem novo aceite. Podemos suspender contas que violem estes termos, avisando o motivo sempre que possível.</p>
<h2>9. Lei e foro</h2>
<p>Lei brasileira. Para consumidores, vale o foro do domicílio do consumidor.</p>` },

  cookies: { titulo: 'Política de Cookies e Armazenamento', corpo: () => `
<p class="muted">Versão ${VERSAO_LEGAL}.</p>
<h2>Cookies</h2>
<p><strong>O Meu Salão não usa cookies</strong> e não usa rastreadores, pixels de publicidade ou ferramentas de análise de terceiros. Por isso não há banner de cookies para aceitar.</p>
<h2>O que guardamos no seu aparelho</h2>
<table>
<tr><th>Item</th><th>Onde</th><th>Para quê</th><th>Até quando</th></tr>
<tr><td>Sessão de login</td><td>Armazenamento local (localStorage)</td><td>Manter você conectada</td><td>Até sair da conta ou 90 dias</td></tr>
<tr><td>Cópia dos dados do salão</td><td>Banco do navegador (IndexedDB)</td><td>Funcionar sem internet e ser rápido</td><td>Até “Sair e limpar este aparelho”</td></tr>
<tr><td>Código do cartão da cliente</td><td>Armazenamento local (localStorage), só nas páginas públicas do cartão e do cadastro pelo QR</td><td>Abrir o cartão dela de novo, sem pedir o cadastro outra vez</td><td>Até ela limpar os dados do navegador</td></tr>
<tr><td>Arquivos do app</td><td>Cache do navegador (service worker)</td><td>Abrir o app sem internet</td><td>Atualizado a cada versão</td></tr>
</table>
<p>As páginas públicas da cliente (cartão, gift card, cadastro, recibo) não usam cookies nem rastreadores e não são colocadas em cache. Elas guardam apenas o código do cartão (linha acima), que dá acesso ao cartão daquela cliente naquele aparelho.</p>
<p>Em aparelho compartilhado ou emprestado, a cliente deve limpar os dados do navegador depois de usar o cartão; a dona e as funcionárias devem usar “Sair e limpar este aparelho”.</p>` },
};

PAGINAS.legal = { titulo: 'Documentos legais', corpo: () => `
<ul class="lista">
<li><a class="item" href="/privacidade"><span class="cresce"><strong>Política de Privacidade</strong><span class="sub">Quais dados, para quê, por quanto tempo e seus direitos</span></span></a></li>
<li><a class="item" href="/termos"><span class="cresce"><strong>Termos de Uso</strong><span class="sub">Regras do serviço, cobrança e cancelamento</span></span></a></li>
<li><a class="item" href="/cookies"><span class="cresce"><strong>Política de Cookies</strong><span class="sub">O que fica guardado no seu aparelho</span></span></a></li>
</ul>` };

/** Monta a página completa. Campos da empresa vazios aparecem como lembrete visível de preenchimento. */
export function paginaLegal(nome, empresa = {}) {
  const p = PAGINAS[nome];
  const falta = (v, rotulo) => (v ? esc(v) : `<mark>[preencher: ${rotulo}]</mark>`);
  const e = { nome: falta(empresa.nome, 'nome da empresa'), cnpj: empresa.cnpj ? esc(empresa.cnpj) : '', email: empresa.email ? esc(empresa.email) : '[preencher: e-mail de contato]', encarregado: empresa.encarregado ? esc(empresa.encarregado) : '', cobranca: '' };
  const aviso = empresa.revisado ? '' : '<p class="recado">Rascunho: este texto ainda não foi revisado por advogado(a).</p>';
  return `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${p.titulo} · Meu Salão</title><meta name="robots" content="noindex"><link rel="stylesheet" href="/src/styles.css"></head>
<body data-modo="publico"><main class="legal"><p><a class="voltar" href="/">‹ Voltar ao app</a></p><h1 class="titulo-grande">${p.titulo}</h1>${aviso}${p.corpo(e)}<p class="muted pequeno"><a href="/legal">Todos os documentos</a></p></main></body></html>`;
}
