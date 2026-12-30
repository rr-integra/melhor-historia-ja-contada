// Guarda o aplicativo no aparelho para abrir sem internet. montar.py preenche a versão e a lista.
const VERSAO = 'b295b02a8611', ARQUIVOS = ["./", "app.js", "cifra.js", "conteudo.bin", "estilo.css", "final_.webp", "icone.png", "intro_1.webp", "intro_2.webp", "intro_3.webp", "literata.woff2", "logo_rr.webp", "logo_rr_escuro.webp", "videos.json"];
self.addEventListener('install', e => e.waitUntil(caches.open(VERSAO).then(c => c.addAll(ARQUIVOS.map(a => new Request(a, { cache: 'reload' })))).then(() => self.skipWaiting())));
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(l => Promise.all(l.filter(k => k !== VERSAO && k !== 'videos').map(k => caches.delete(k)))).then(() => self.clients.claim())));
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== location.origin || /\/(videos|android)\//.test(u.pathname)) return;
  // A lista de vídeos muda a cada pacote: tenta a rede antes.
  if (u.pathname.endsWith('/videos.json')) {
    e.respondWith(fetch(e.request, { cache: 'no-cache' }).then(r => { const copia = r.clone(); if (r.ok) e.waitUntil(caches.open(VERSAO).then(c => c.put('videos.json', copia))); return r; }).catch(() => caches.match('videos.json')));
    return;
  }
  e.respondWith(caches.open(VERSAO).then(c => c.match(e.request.mode === 'navigate' ? './' : e.request, { ignoreSearch: true })).then(r => r || fetch(e.request)));
});
