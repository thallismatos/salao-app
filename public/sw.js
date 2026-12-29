// Guarda o app para abrir sem internet. Rede primeiro (sempre a versão nova), cache se estiver offline.
const VERSAO = 'salao-v70';
const BASE = [
  '/', '/index.html', '/publico.html', '/manifest.webmanifest', '/icons/icon-192.png', '/icons/icon-512.png',
  '/src/app.js', '/src/servicos/persistencia.js', '/src/servicos/sincronizacao.js', '/src/ui.js', '/src/estado.js', '/src/sync.js', '/src/sync-retry.js', '/src/db.js', '/src/domain.js', '/shared/recusa.js', '/shared/domain.js', '/shared/domain/agenda.js', '/shared/domain/clientes.js', '/shared/domain/datas.js', '/shared/domain/estoque.js', '/shared/domain/financeiro.js', '/shared/domain/formatacao.js', '/shared/domain/identificadores.js', '/src/domain/agenda.js', '/src/domain/clientes.js', '/src/domain/datas.js', '/src/domain/estoque.js', '/src/domain/financeiro.js', '/src/domain/formatacao.js', '/src/domain/identificadores.js', '/src/qr.js', '/src/styles.css',
  '/src/views/servicos.js', '/src/views/agenda.js', '/src/views/atender.js', '/src/views/auth.js', '/src/views/clientes.js', '/src/exportacao-cliente.js', '/src/views/exemplos.js',
  '/src/views/financeiro.js', '/src/views/inicio.js', '/src/views/mais.js', '/src/views/mes.js', '/src/views/privacidade.js', '/src/views/equipe.js', '/src/views/estoque.js', '/src/views/caixa.js', '/src/views/importar.js', '/src/contatos.js', '/src/views/ficha.js', '/src/views/online.js', '/src/views/relatorio.js', '/src/views/alertas.js', '/src/views/lembretes.js', '/src/views/espera.js', '/src/views/portfolio.js', '/src/views/comecar.js', '/src/acess.js', '/src/busca.js',
];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(VERSAO).then((c) => c.addAll(BASE)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== VERSAO).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});

self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  // Nunca guardar chamadas da API nem páginas públicas da cliente (dados pessoais).
  if (e.request.method !== 'GET' || url.origin !== location.origin || url.pathname.startsWith('/api/') || /^\/(c|g|m|r|entrar|agendar)\//.test(url.pathname)) return;
  e.respondWith(
    fetch(e.request).then((r) => {
      if (r.ok) { const copia = r.clone(); caches.open(VERSAO).then((c) => c.put(e.request, copia)); }
      return r;
    }).catch(() => caches.match(e.request).then((g) => g || caches.match('/index.html'))),
  );
});
