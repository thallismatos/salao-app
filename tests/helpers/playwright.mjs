// Carrega o Playwright sem caminho fixo: pacote instalado (npm i -D playwright), PLAYWRIGHT_MODULE ou o caminho antigo do ambiente.
export async function carregarPlaywright() {
  const candidatos = ['playwright', process.env.PLAYWRIGHT_MODULE, '/opt/npm-tools/node_modules/playwright/index.mjs'].filter(Boolean);
  for (const c of candidatos) {
    try { return await import(c); } catch { /* tenta o próximo */ }
  }
  throw new Error('Playwright não encontrado. Instale com "npm i -D playwright && npx playwright install chromium" ou defina PLAYWRIGHT_MODULE.');
}
