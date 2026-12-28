// Leitura única das variáveis de ambiente de produção. O servidor e o comando "verificar-config" usam a mesma regra,
// então um valor que o verificador aprova é o mesmo que o servidor entende.
export function lerConfiguracao(env = process.env) {
  const erros = [];
  const booleano = (nome) => {
    const bruto = env[nome];
    if (bruto === undefined || String(bruto).trim() === '') return false;
    const v = String(bruto).trim().toLowerCase();
    if (v === 'true' || v === '1') return true;
    if (v === 'false' || v === '0') return false;
    erros.push(`${nome} precisa ser true ou false (recebido "${bruto}")`);
    return false;
  };
  let chave = null;
  if (env.SALAO_CHAVE) {
    if (/^[0-9a-fA-F]{64}$/.test(env.SALAO_CHAVE)) chave = env.SALAO_CHAVE;
    else erros.push('SALAO_CHAVE precisa ter 64 caracteres hexadecimais (gere com: node scripts/admin.mjs gerar-chave)');
  }
  let confiarProxy = 0;
  if (env.TRUST_PROXY !== undefined && String(env.TRUST_PROXY).trim() !== '') {
    if (/^\d{1,2}$/.test(String(env.TRUST_PROXY).trim())) confiarProxy = Number(String(env.TRUST_PROXY).trim());
    else erros.push(`TRUST_PROXY precisa ser o número de proxies na frente do app, como 1 (recebido "${env.TRUST_PROXY}")`);
  }
  return { chave, forcarHttps: booleano('FORCE_HTTPS'), confiarProxy, erros };
}

/** Para o servidor: configuração inválida impede a inicialização, em vez de ser ignorada em silêncio. */
export function configuracaoOuErro(env = process.env) {
  const c = lerConfiguracao(env);
  if (c.erros.length) throw new Error('Configuração inválida:\n- ' + c.erros.join('\n- '));
  return c;
}


/** Impede persistência de dados pessoais sem criptografia no ambiente de produção. */
export function exigirChaveEmProducao({ ambiente = process.env.NODE_ENV, dadosDir, chave }) {
  if (ambiente === 'production' && dadosDir !== ':memory:' && !chave) {
    throw new Error('Produção bloqueada: defina SALAO_CHAVE (64 caracteres hexadecimais) para criptografar os dados pessoais.');
  }
}
