'use strict';
// A Melhor História Já Contada, versão web. As regras de leitura são as mesmas do aplicativo Android.

const TOTAL = 238, MINIMO = 180000, ITERACOES = 600000, NARRADO = -1;
const BLOQUEIO = 'Você entendeu o que Deus disse ser o necessário';
const ETAPAS = ['ABERTURA', 'MAPA', 'CONTEXTO', 'TEXTO'];
const app = document.getElementById('app');
const $ = (s, r = app) => r.querySelector(s);
const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);

// ---------- Armazenamento ----------
const ler = (k, padrao) => { try { return { ...padrao, ...JSON.parse(localStorage.getItem(k)) }; } catch { return { ...padrao }; } };
const gravar = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* navegação privada */ } };

const estado = ler('estado', { indice: 0, etapa: 'ABERTURA', lido: 0, versiculo: 0 });
const ajustes = ler('ajustes', { letra: 22, numeros: true, referencias: false, tema: 'SISTEMA', ritmo: 0.8 });
const visto = ler('visto', { introducao: false, instalar: false });
let acesso = ler('acesso', { codigo: '', chave: '' });
let dados, capitulos, livros, cidades, formas, videosProntos = 0;
let aba = 'LEITURA', aoSair = null;

const terminou = () => estado.indice >= TOTAL;
const podeAvancar = () => !terminou() && estado.etapa === 'TEXTO' && estado.lido >= MINIMO;
const salvar = () => gravar('estado', estado);
const irPara = etapa => { if (terminou()) return; if (etapa === 'TEXTO' && estado.versiculo === NARRADO) estado.versiculo = 0; estado.etapa = etapa; salvar(); mostrar(); };
function proximo() {
  if (!podeAvancar()) return;
  Object.assign(estado, { indice: estado.indice + 1, etapa: 'ABERTURA', lido: 0, versiculo: 0 });
  salvar(); guardarVideos(); mostrar();
}

// ---------- Acesso ao conteúdo ----------
const base64 = b => btoa(String.fromCharCode(...new Uint8Array(b)));
const bytes = s => Uint8Array.from(atob(s), c => c.charCodeAt(0));
const arrumarCodigo = s => (s.toLowerCase().replace(/[^a-z0-9]/g, '').match(/.{1,4}/g) || []).join('-');

// Arquivo: 16 bytes de sal, 12 de vetor inicial e o conteúdo em AES-GCM.
async function abrirConteudo(codigo, chaveSalva) {
  const r = await fetch('conteudo.bin');
  if (!r.ok) throw new Error('rede');
  const b = new Uint8Array(await r.arrayBuffer());
  let bruta = chaveSalva && bytes(chaveSalva);
  if (!bruta) {
    const senha = await crypto.subtle.importKey('raw', new TextEncoder().encode(codigo), 'PBKDF2', false, ['deriveBits']);
    bruta = await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: b.slice(0, 16), iterations: ITERACOES }, senha, 256);
  }
  const chave = await crypto.subtle.importKey('raw', bruta, 'AES-GCM', false, ['decrypt']);
  let claro;
  try { claro = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: b.slice(16, 28) }, chave, b.slice(28)); } catch { throw new Error('codigo'); }
  dados = JSON.parse(new TextDecoder().decode(claro));
  acesso = { codigo, chave: base64(bruta) }; gravar('acesso', acesso);
  capitulos = []; livros = [];
  for (const l of dados.biblia) {
    const de = capitulos.length;
    l.capitulos.forEach((versiculos, n) => capitulos.push({ livro: l.nome, numero: n + 1, titulo: `${l.nome} ${n + 1}`, versiculos, local: dados.locais[capitulos.length] }));
    livros.push({ nome: l.nome, de, ate: capitulos.length });
  }
  cidades = [...new Map(capitulos.map(c => [c.local.nome, c.local])).values()];
  const caminho = (linhas, fechar) => {
    const p = new Path2D();
    for (const l of linhas) { p.moveTo(l[0] * FATOR, -l[1]); for (let i = 2; i < l.length; i += 2) p.lineTo(l[i] * FATOR, -l[i + 1]); if (fechar) p.closePath(); }
    return p;
  };
  formas = { terra: caminho(dados.mapa.terra, true), lagos: caminho(dados.mapa.lagos, true), rios: caminho(dados.mapa.rios, false) };
}

// ---------- Mapa ----------
const FATOR = Math.cos(33 * Math.PI / 180);
const AGUAS = [['Mar Mediterrâneo', 33.2, 33, 1.8, 9], ['Mar Mediterrâneo', 19, 34.6, 6, 30], ['Mar Egeu', 25, 38.6, 3, 12], ['Mar da Galileia', 35.59, 32.8, 0, 1.7], ['Mar Morto', 35.49, 31.5, 0, 3], ['Mar Negro', 34, 43.2, 4, 30]];
const MAPA_CLARO = { mar: '#BFD3E8', terra: '#F3EEE2', costa: '#7D97B5', texto: '#2A3A50', agua: '#4A6C93', pino: '#B45309' };
const MAPA_ESCURO = { mar: '#0E1C30', terra: '#263D5C', costa: '#55749B', texto: '#DCE5F2', agua: '#8AA6C8', pino: '#F09A4F' };

/** `vista` é a altura visível, em graus de latitude. Devolve a função que desliga o mapa. */
function mapa(tela, local, cores, { interativo = true, vista = local.vista, alvoY = 0.5 } = {}) {
  const g = tela.getContext('2d'), alvo = [local.lon * FATOR, -local.lat], centro = [...alvo];
  const parado = !interativo || matchMedia('(prefers-reduced-motion: reduce)').matches;
  let v = parado ? vista : Math.min(vista * 6, 16), pulso = parado ? 1 : 0, L = 0, A = 0, animando = !parado, vivo = true;
  const inicio = performance.now();

  function desenhar() {
    const e = A / v, mx = L / 2, my = A * alvoY, em = (lon, lat) => [(lon * FATOR - centro[0]) * e + mx, (-lat - centro[1]) * e + my];
    g.save(); g.fillStyle = cores.mar; g.fillRect(0, 0, L, A);
    g.translate(mx, my); g.scale(e, e); g.translate(-centro[0], -centro[1]);
    g.lineJoin = g.lineCap = 'round'; g.strokeStyle = cores.costa;
    g.fillStyle = cores.terra; g.fill(formas.terra); g.lineWidth = 1.2 / e; g.stroke(formas.terra);
    g.lineWidth = 1.4 / e; g.stroke(formas.rios);
    g.fillStyle = cores.mar; g.fill(formas.lagos); g.lineWidth = 1.2 / e; g.stroke(formas.lagos);
    g.restore();
    const [px, py] = em(local.lon, local.lat);
    if (interativo) rotulos(em, px, py);
    if (local.aprox) { g.globalAlpha = 0.22; g.fillStyle = cores.pino; g.beginPath(); g.arc(px, py, 38 * pulso, 0, 7); g.fill(); g.globalAlpha = 1; }
    const r = 9 * (0.4 + 0.6 * pulso), ty = py - 24 * pulso;
    g.fillStyle = cores.pino; g.beginPath(); g.moveTo(px, py); g.quadraticCurveTo(px - r * 1.15, ty + r * 1.1, px - r, ty);
    g.arc(px, ty, r, Math.PI, 0); g.quadraticCurveTo(px + r * 1.15, ty + r * 1.1, px, py); g.fill();
    g.fillStyle = cores.terra; g.beginPath(); g.arc(px, ty, r * 0.38, 0, 7); g.fill();
  }

  function rotulos(em, px, py) {
    const ocupados = [], livre = (r, m = 0) => ocupados.every(o => o[2] <= r[0] - m || o[0] >= r[2] + m || o[3] <= r[1] - m || o[1] >= r[3] + m);
    g.textBaseline = 'middle'; g.font = '600 17px Literata, Georgia, serif';
    const w = g.measureText(local.nome).width, x = Math.max(8, Math.min(px - w / 2, L - w - 8));
    ocupados.push([x, py + 14, x + w, py + 38], [px - 22, py - 22, px + 22, py + 22]);
    g.fillStyle = cores.texto; g.fillText(local.nome, x, py + 26);
    g.fillStyle = cores.agua; g.font = 'italic 13px Literata, Georgia, serif';
    for (const [nome, lon, lat, de, ate] of AGUAS) {
      if (v < de || v > ate) continue;
      const [cx, cy] = em(lon, lat), m = g.measureText(nome).width, r = [cx - m / 2, cy - 9, cx + m / 2, cy + 9];
      if (r[0] > 0 && r[2] < L && livre(r)) { ocupados.push(r); g.fillText(nome, r[0], cy); }
    }
    g.fillStyle = cores.texto; g.font = '12px -apple-system, system-ui, sans-serif';
    for (const c of cidades) {
      if (c.nome === local.nome || c.aprox || c.vista < v / 9 || c.nome.includes(',')) continue;
      const [cx, cy] = em(c.lon, c.lat), r = [cx + 7, cy - 8, cx + 7 + g.measureText(c.nome).width, cy + 8];
      if (cx < 0 || cx > L || cy < 0 || cy > A || r[2] > L || !livre(r, 3)) continue;
      ocupados.push(r); g.beginPath(); g.arc(cx, cy, 2.5, 0, 7); g.fill(); g.fillText(c.nome, r[0], cy);
    }
  }

  function quadro(agora) {
    if (!vivo) return;
    if (animando) {
      const t = Math.max(0, Math.min((agora - inicio - 300) / 2200, 1)), s = t < 0.5 ? 4 * t ** 3 : 1 - (2 - 2 * t) ** 3 / 2, de = Math.min(vista * 6, 16);
      v = de + (vista - de) * s; pulso = Math.max(0, Math.min((agora - inicio - 2500) / 500, 1));
      if (pulso === 1) animando = false;
    }
    desenhar();
    if (animando) requestAnimationFrame(quadro);
  }
  const olho = new ResizeObserver(() => {
    const d = Math.min(devicePixelRatio || 1, 3); L = tela.clientWidth; A = tela.clientHeight;
    tela.width = L * d; tela.height = A * d; g.setTransform(d, 0, 0, d, 0, 0); if (L && !animando) desenhar();
  });
  olho.observe(tela); if (animando) requestAnimationFrame(quadro);
  document.fonts.ready.then(() => vivo && !animando && L && desenhar());

  if (interativo) {
    const dedos = new Map();
    const media = () => { const p = [...dedos.values()], x = p.reduce((s, d) => s + d[0], 0) / p.length, y = p.reduce((s, d) => s + d[1], 0) / p.length; return [x, y, p.length > 1 ? Math.hypot(p[0][0] - p[1][0], p[0][1] - p[1][1]) : 0]; };
    // Mantém sob os dedos o mesmo ponto do mapa.
    const mover = (a, b, escala) => {
      const novo = Math.max(0.25, Math.min(v / escala, 18)), mx = L / 2, my = A * alvoY;
      const x = centro[0] + (a[0] - mx) * v / A - (b[0] - mx) * novo / A, y = centro[1] + (a[1] - my) * v / A - (b[1] - my) * novo / A;
      centro[0] = Math.max(8 * FATOR, Math.min(x, 47 * FATOR)); centro[1] = Math.max(-45, Math.min(y, -28));
      v = novo; pulso = 1; animando = false; requestAnimationFrame(() => vivo && desenhar());
    };
    const lugar = e => { const r = tela.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
    tela.onpointerdown = e => { tela.setPointerCapture(e.pointerId); dedos.set(e.pointerId, lugar(e)); };
    tela.onpointermove = e => { if (!dedos.has(e.pointerId)) return; const a = media(); dedos.set(e.pointerId, lugar(e)); const b = media(); mover(a, b, a[2] && b[2] ? b[2] / a[2] : 1); };
    tela.onpointerup = tela.onpointercancel = e => dedos.delete(e.pointerId);
    tela.onwheel = e => { e.preventDefault(); const p = lugar(e); mover(p, p, Math.exp(-e.deltaY / 400)); };
  }
  return () => { vivo = false; olho.disconnect(); };
}

// ---------- Vídeos ----------
const enderecoVideo = i => `videos/${String(i + 1).padStart(3, '0')}.mp4`;
let videoPronto = { i: -1, url: '' };

/** Guarda o vídeo atual e os quatro seguintes no aparelho, e apaga os que já passaram. */
async function guardarVideos() {
  if (!('caches' in window) || terminou()) return;
  try {
    const caixa = await caches.open('videos'), de = estado.indice, ate = Math.min(de + 5, videosProntos);
    for (const k of await caixa.keys()) if (parseInt(k.url.slice(-7), 10) - 1 < de) await caixa.delete(k);
    for (let i = de; i < ate; i++) if (!await caixa.match(enderecoVideo(i))) { const r = await fetch(enderecoVideo(i)); if (r.status === 200) await caixa.put(enderecoVideo(i), r); }
  } catch { /* sem internet ou sem espaço: o vídeo toca direto da rede */ }
}
/** Deixa o endereço pronto antes do toque, porque o iPhone só toca com som dentro do toque. */
async function prepararVideo(i) {
  if (videoPronto.i === i) return;
  if (videoPronto.url) URL.revokeObjectURL(videoPronto.url);
  videoPronto = { i, url: '' };
  try {
    const r = await (await caches.open('videos')).match(enderecoVideo(i));
    if (r) { const url = URL.createObjectURL(await r.blob()); if (videoPronto.i === i) videoPronto.url = url; else URL.revokeObjectURL(url); }
  } catch { /* usa a rede */ }
}

// ---------- Leitura em voz alta ----------
// Referências cruzadas do tradutor, como (Is 7, 14) ou (cf. Sl 117, 22-23).
const semReferencias = v => v.replace(/\s*\((?:cf\.?\s*)?(?:[1-4]\s?)?[A-Z][a-z]{0,3}\.?\s\d+(?:,\s?\d+)?[^()]*\)/g, '');
const narrador = {
  rodada: 0, fala: null, relogio: 0,
  ler(versiculos, aoMudar, aoFalhar) {
    this.parar();
    const voz = window.speechSynthesis, r = this.rodada;
    if (estado.versiculo === NARRADO) return;
    if (!voz) return aoFalhar();
    const falar = i => {
      if (r !== this.rodada) return;
      if (i >= versiculos.length) { estado.versiculo = NARRADO; salvar(); return aoMudar(null); }
      const f = this.fala = new SpeechSynthesisUtterance(semReferencias(versiculos[i]));
      const vozes = voz.getVoices().filter(x => /^pt/i.test(x.lang)), br = vozes.filter(x => /br/i.test(x.lang));
      f.lang = 'pt-BR'; f.voice = br.find(x => x.default) || br[0] || vozes[0] || null; f.rate = ajustes.ritmo;
      f.onstart = () => { if (r !== this.rodada) return; clearTimeout(this.relogio); estado.versiculo = i; salvar(); aoMudar(i); };
      f.onend = () => { if (r === this.rodada) { clearTimeout(this.relogio); this.relogio = setTimeout(() => falar(i + 1), 450); } };
      f.onerror = () => { if (r === this.rodada) { this.parar(); aoMudar(null); aoFalhar(); } };
      this.relogio = setTimeout(() => { if (r === this.rodada) { this.parar(); aoMudar(null); aoFalhar(); } }, 6000);
      voz.speak(f);
    };
    falar(estado.versiculo);
  },
  parar() { this.rodada++; clearTimeout(this.relogio); this.fala = null; const v = window.speechSynthesis; if (v && (v.speaking || v.pending)) v.cancel(); },
};

let trava = null;
async function telaLigada(ligar) {
  try { if (ligar) trava = await navigator.wakeLock.request('screen'); else { await trava?.release(); trava = null; } } catch { /* aparelho sem suporte */ }
}

// ---------- Peças ----------
const ICONES = {
  livro: 'M12,6C9.5,4.3 6,4 3,4.6V18.6C6,18 9.5,18.3 12,20C14.5,18.3 18,18 21,18.6V4.6C18,4 14.5,4.3 12,6ZM11,17.3C9.2,16.6 7,16.3 5,16.4V6.3C7.2,6.2 9.4,6.7 11,7.7ZM19,16.4C17,16.3 14.8,16.6 13,17.3V7.7C14.6,6.7 16.8,6.2 19,6.3Z',
  caminho: 'M4,5H8V9H4ZM10,6H20V8H10ZM4,10.5H8V14.5H4ZM10,11.5H20V13.5H10ZM4,16H8V20H4ZM10,17H20V19H10Z',
  ajustes: 'M3,6H13V8H3ZM17,6H21V8H17ZM14,4H16V10H14ZM3,11H7V13H3ZM11,11H21V13H11ZM8,9H10V15H8ZM3,16H13V18H3ZM17,16H21V18H17ZM14,14H16V20H14Z',
  voltar: 'M20,11H7.8L13.4,5.4L12,4L4,12L12,20L13.4,18.6L7.8,13H20Z', tocar: 'M8,5V19L19,12Z',
  cadeado: 'M12,2C9.2,2 7,4.2 7,7V10H5V21H19V10H17V7C17,4.2 14.8,2 12,2ZM9,10V7C9,5.3 10.3,4 12,4C13.7,4 15,5.3 15,7V10Z',
  mapa: 'M12,2C8.1,2 5,5.1 5,9C5,14.2 12,22 12,22C12,22 19,14.2 19,9C19,5.1 15.9,2 12,2ZM12,11.5A2.5,2.5 0 1 1 12,6.5A2.5,2.5 0 0 1 12,11.5Z',
};
const icone = (n, t = 24) => `<svg viewBox="0 0 24 24" width="${t}" height="${t}" aria-hidden="true"><path fill-rule="evenodd" d="${ICONES[n]}"/></svg>`;
const EMAIL = '<svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><path fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" d="M5,5H19A2,2 0 0 1 21,7V17A2,2 0 0 1 19,19H5A2,2 0 0 1 3,17V7A2,2 0 0 1 5,5ZM3.5,7L12,13L20.5,7"/></svg>';
const topo = (titulo, n) => `<header class="topo"><div><button data-voltar aria-label="Voltar">${icone('voltar')}</button><h2>${esc(titulo)}</h2></div><p class="etapas" role="img" aria-label="Etapa ${n} de 3">${[1, 2, 3].map(i => `<i class="${i <= n ? 'feita' : ''}"></i>`).join('')}</p></header>`;
const paragrafos = l => l.map(p => `<p>${esc(p)}</p>`).join('');
const linhaIntroducao = `<button class="cartao" data-introducao>${icone('livro')}<span><b>Introdução</b><small>Leia de novo quando quiser</small></span></button>`;

const escuro = () => ajustes.tema === 'ESCURO' || (ajustes.tema === 'SISTEMA' && matchMedia('(prefers-color-scheme: dark)').matches);
function pintar(html, { cheia = false } = {}) {
  aoSair?.(); aoSair = null;
  app.className = `${escuro() ? 'escuro' : ''} ${cheia ? 'noturna' : 'tira'}`; app.innerHTML = html;
}
function comAbas(html, opcoes) {
  pintar(`${html}<nav class="abas">${[['LEITURA', 'Leitura', 'livro'], ['CAMINHO', 'Caminho', 'caminho'], ['AJUSTES', 'Ajustes', 'ajustes']]
    .map(([id, nome, i]) => `<button data-aba="${id}" ${aba === id ? 'aria-current="page"' : ''}><span>${icone(i)}</span>${nome}</button>`).join('')}</nav>`, opcoes);
  app.querySelectorAll('[data-aba]').forEach(b => b.onclick = () => { aba = b.dataset.aba; mostrar(); });
  const intro = $('[data-introducao]'); if (intro) intro.onclick = () => telaIntroducao('Fechar', mostrar);
}

// ---------- Entrada ----------
function telaCodigo(erro = '', valor = '') {
  pintar(`<div class="rola entrada"><div class="ilustra" style="background-image:url(intro_1.webp)"></div><form class="folha"><h1>A Melhor História Já Contada</h1>
    <p><label for="codigo">Digite o código de acesso que veio com o seu convite.</label></p>
    <input id="codigo" autocomplete="off" autocapitalize="none" autocorrect="off" spellcheck="false" maxlength="20" placeholder="xxxx-xxxx-xxxx" value="${esc(valor)}">
    <p class="erro" role="alert">${esc(erro)}</p><button class="principal">Entrar</button></form></div>`, { cheia: true });
  $('form').onsubmit = e => { e.preventDefault(); entrar(arrumarCodigo($('#codigo').value)); };
}
async function entrar(codigo, chave) {
  if (!codigo) return telaCodigo();
  const b = $('.principal'); if (b) { b.disabled = true; b.textContent = 'Abrindo'; }
  try { await abrirConteudo(codigo, chave); } catch (e) {
    if (chave && e.message === 'codigo') return entrar(codigo);
    return telaCodigo(e.message === 'codigo' ? 'Código não reconhecido. Confira e tente de novo.' : 'Não foi possível abrir. Verifique a internet e tente de novo.', codigo);
  }
  // O código fica no endereço porque o iPhone separa os dados do Safari dos dados do ícone na Tela de Início.
  if (!instalado()) history.replaceState(null, '', `#${codigo}`);
  try { videosProntos = (await (await fetch('videos.json')).json()).total; } catch { videosProntos = 0; }
  navigator.storage?.persist?.().catch(() => {});
  guardarVideos();
  if (ehIphone() && !instalado() && !visto.instalar) telaInstalar(); else depoisDeEntrar();
}
const depoisDeEntrar = () => visto.introducao ? mostrar()
  : telaIntroducao(estado.indice || estado.lido ? 'Continuar a leitura' : 'Começar a leitura', () => { visto.introducao = true; gravar('visto', visto); mostrar(); });
const instalado = () => navigator.standalone === true || matchMedia('(display-mode: standalone)').matches;
const ehIphone = () => /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);

function telaInstalar() {
  const passos = [['Toque em Compartilhar', 'É o quadrado com uma seta para cima, na barra do Safari. Se não aparecer, toque nos três pontos.'], ['Escolha Adicionar à Tela de Início', 'Role a lista até encontrar essa opção e confirme em Adicionar.'], ['Abra pelo ícone novo', 'Se ele pedir o código, digite o que veio no convite.']];
  pintar(`<div class="rola"><div class="ilustra" style="background-image:url(intro_2.webp)"></div><div class="folha"><h1>Coloque na Tela de Início</h1>
    <p>Assim o aplicativo abre em tela cheia e guarda a sua leitura. Faça isso antes de começar, porque o progresso feito no Safari não passa para o ícone.</p>
    ${passos.map(([t, x], i) => `<div class="passo"><span>${i + 1}</span><div><b>${t}</b><small>${x}</small></div></div>`).join('')}</div></div>
    <div class="rodape"><button class="contorno">Ler aqui no Safari mesmo</button></div>`, { cheia: true });
  $('.contorno').onclick = () => { visto.instalar = true; gravar('visto', visto); depoisDeEntrar(); };
}

// ---------- Introdução e mensagem final ----------
function telaIntroducao(botao, aoTerminar) {
  const t = dados.textos, fim = t.introducao.length - 1;
  pintar(`<div class="paginas">${t.introducao.map((p, i) => `<section aria-label="Tela ${i + 1} de ${fim + 1}"><div class="ilustra" style="background-image:url(${p.imagem}.webp)"></div><div class="folha"><h1>${esc(p.titulo)}</h1>
    ${paragrafos(p.antes)}${p.passos.map(x => `<div class="passo"><span>${icone(x.icone, 22)}</span><div><b>${esc(x.titulo)}</b><small>${esc(x.texto)}</small></div></div>`).join('')}${paragrafos(p.depois)}
    ${i === fim ? `<p class="assina">${esc(t.assinatura)}</p>` : ''}</div></section>`).join('')}</div>
    <div class="pontos" aria-hidden="true">${t.introducao.map(() => '<i></i>').join('')}</div><div class="rodape"><button class="principal"></button></div>`, { cheia: true });
  const p = $('.paginas'), b = $('.principal'); let n = -1;
  const marcar = () => {
    const novo = Math.round(p.scrollLeft / p.clientWidth) || 0; if (novo === n) return;
    n = novo; app.querySelectorAll('.pontos i').forEach((x, i) => x.classList.toggle('aqui', i === n)); b.textContent = n < fim ? 'Continuar' : botao;
  };
  p.onscroll = marcar; marcar();
  b.onclick = () => n < fim ? p.scrollTo({ left: (n + 1) * p.clientWidth, behavior: 'smooth' }) : aoTerminar();
}

function telaConclusao() {
  const t = dados.textos, f = t.final;
  comAbas(`<div class="rola"><div class="ilustra" style="background-image:url(${f.imagem}.webp)"></div><div class="folha"><h1>${esc(f.titulo)}</h1>${paragrafos(f.paragrafos)}<p class="assina">${esc(t.assinatura)}</p>
    <div class="presente"><h2>${esc(f.presenteTitulo)}</h2><span>${esc(f.presenteTexto)}</span><button class="principal" data-presente>Enviar de presente</button><span role="status"></span></div></div></div>`, { cheia: true });
  $('[data-presente]').onclick = async () => {
    const texto = `${t.presente}\n\n${t.presenteLink}\n\n${location.origin}${location.pathname}#${acesso.codigo}\n\nCódigo de acesso: ${acesso.codigo}`;
    try { if (navigator.share) await navigator.share({ text: texto }); else { await navigator.clipboard.writeText(texto); $('[role=status]').textContent = 'Mensagem copiada. Cole na conversa com a pessoa.'; } }
    catch (e) { if (e.name !== 'AbortError') $('[role=status]').textContent = 'Não foi possível abrir o envio. Tente de novo.'; }
  };
}

// ---------- Leitura ----------
function telaAbertura() {
  const c = capitulos[estado.indice], comecou = estado.lido > 0;
  comAbas(`<div class="abertura"><canvas aria-hidden="true"></canvas><div class="frente"><h1>${esc(c.livro)}</h1><p class="cap">Capítulo ${c.numero}</p>
    <div class="barra"><i style="width:${estado.indice / TOTAL * 100}%"></i></div><small>Leitura ${estado.indice + 1} de ${TOTAL}</small><button class="principal">${comecou ? 'Continuar' : 'Começar'}</button></div></div>`, { cheia: true });
  const fechar = mapa($('canvas'), c.local, MAPA_ESCURO, { interativo: false, vista: c.local.vista * 1.6, alvoY: 0.3 }); aoSair = fechar;
  $('.principal').onclick = () => irPara(comecou ? 'TEXTO' : 'MAPA');
}

function telaMapa() {
  const c = capitulos[estado.indice], l = c.local;
  pintar(`${topo(c.titulo, 1)}<canvas class="mapa" role="img" aria-label="Mapa com marcador em ${esc(l.nome)}"></canvas>
    <div class="sobre-mapa"><h3>${esc(l.nome)}</h3>${l.aprox ? '<span class="aprox">Local aproximado</span>' : ''}${l.nota ? `<p>${esc(l.nota)}</p>` : ''}<button class="principal">Ver o contexto</button></div>`);
  aoSair = mapa($('canvas'), l, escuro() ? MAPA_ESCURO : MAPA_CLARO);
  prepararVideo(estado.indice);
  $('[data-voltar]').onclick = () => irPara('ABERTURA'); $('.principal').onclick = () => irPara('CONTEXTO');
}

function telaContexto() {
  const i = estado.indice, c = capitulos[i], tem = i < videosProntos;
  const aviso = (t, x, b = '') => `<div class="aviso"><h3>${t}</h3><p>${x}</p>${b}</div>`;
  pintar(`${topo(c.titulo, 2)}<div class="palco">${tem ? `<video playsinline preload="auto"></video><button class="controle" aria-label="Pausar ou assistir"><span>${icone('tocar', 36)}</span></button>`
    : aviso('O vídeo deste capítulo ainda não foi publicado', 'Você pode seguir para a leitura.')}</div><div class="pe"><button class="principal">Ler o capítulo</button></div>`);
  $('[data-voltar]').onclick = () => irPara('MAPA'); $('.principal').onclick = () => irPara('TEXTO');
  if (!tem) return;
  const v = $('video'), sinal = $('.controle span');
  v.onplay = () => { sinal.hidden = true; telaLigada(true); }; v.onpause = v.onended = () => { sinal.hidden = false; telaLigada(false); };
  v.onerror = () => { $('.palco').innerHTML = aviso('Não foi possível abrir o vídeo', 'Verifique a internet ou siga para a leitura.', '<button class="texto-botao">Tentar de novo</button>'); $('.palco button').onclick = mostrar; };
  $('.controle').onclick = () => v.paused ? v.play().catch(() => {}) : v.pause();
  v.src = (videoPronto.i === i && videoPronto.url) || enderecoVideo(i); v.play().catch(() => {});
  const oculto = () => document.hidden && v.pause(); document.addEventListener('visibilitychange', oculto);
  aoSair = () => { document.removeEventListener('visibilitychange', oculto); v.onplay = v.onpause = v.onended = v.onerror = null; v.pause(); v.removeAttribute('src'); v.load(); telaLigada(false); };
}

function telaTexto() {
  const i = estado.indice, c = capitulos[i];
  pintar(`${topo(c.titulo, 3)}<div class="faixa" role="status" hidden><span></span><button class="texto-botao">Ouvir</button></div>
    <div class="rola capitulo" style="font-size:${ajustes.letra}px"><h1>${esc(c.titulo)}</h1>${c.versiculos.map((v, n) => `<p>${ajustes.numeros ? `<sup>${n + 1}</sup>` : ''}${esc(ajustes.referencias ? v : semReferencias(v))}</p>`).join('')}</div>
    <div class="pe"><button class="principal"></button></div>`);
  const corpo = $('.capitulo'), versos = corpo.querySelectorAll('p'), b = $('.principal'), faixa = $('.faixa');
  let seguir = true, antes = performance.now(), salvo = estado.lido;

  const botao = () => { const s = Math.ceil((MINIMO - estado.lido) / 1000), pode = podeAvancar(); b.disabled = !pode; b.textContent = !pode ? `Próximo em ${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}` : i === TOTAL - 1 ? 'Concluir' : 'Próximo'; };
  const destacar = n => {
    corpo.querySelector('.lendo')?.classList.remove('lendo'); if (n === null) return;
    const p = versos[n], r = p.getBoundingClientRect(), t = corpo.getBoundingClientRect(); p.classList.add('lendo');
    // O texto acompanha a voz até a pessoa rolar por conta própria, e volta quando a voz chega ao trecho visível.
    if (!seguir) seguir = r.bottom > t.top && r.top < t.bottom;
    if (seguir && n > 0) corpo.scrollTo({ top: corpo.scrollTop + r.top - t.top - 70, behavior: 'smooth' });
  };
  const ouvir = () => { faixa.hidden = true; narrador.ler(c.versiculos, destacar, () => { $('span', faixa).textContent = 'A leitura em voz alta não começou.'; faixa.hidden = false; }); };
  corpo.ontouchmove = corpo.onwheel = () => { seguir = false; };
  $('button', faixa).onclick = ouvir; $('[data-voltar]').onclick = () => irPara('CONTEXTO'); b.onclick = proximo;

  // Conta só com esta tela visível. O relógio usado não muda com a hora do celular.
  const relogio = setInterval(() => {
    const agora = performance.now(); if (!document.hidden) estado.lido = Math.min(estado.lido + Math.min(agora - antes, 1000), MINIMO); antes = agora;
    if (estado.lido - salvo >= 5000 || (estado.lido === MINIMO && salvo !== MINIMO)) { salvo = estado.lido; salvar(); }
    botao();
  }, 250);
  const visivel = () => { if (document.hidden) { narrador.parar(); destacar(null); salvar(); } else { antes = performance.now(); telaLigada(true); ouvir(); } };
  document.addEventListener('visibilitychange', visivel);
  aoSair = () => { clearInterval(relogio); document.removeEventListener('visibilitychange', visivel); narrador.parar(); telaLigada(false); salvar(); };
  botao(); telaLigada(true); ouvir();
}

// ---------- Caminho e Ajustes ----------
function telaCaminho() {
  comAbas(`<div class="rola lista">${linhaIntroducao}${livros.map(l => {
    const total = l.ate - l.de, lidos = Math.max(0, Math.min(estado.indice - l.de, total));
    return `<section><div class="livro"><h2>${esc(l.nome)}</h2><small>${lidos} de ${total}</small></div><div class="grade">${capitulos.slice(l.de, l.ate).map((c, k) => {
      const n = l.de + k;
      if (n < estado.indice) return `<button class="concluido" aria-label="${esc(c.titulo)}, concluído, bloqueado">${c.numero}${icone('cadeado', 12)}</button>`;
      return `<span class="${n === estado.indice ? 'atual' : ''}" role="img" aria-label="${esc(c.titulo)}, ${n === estado.indice ? 'leitura atual' : 'ainda fechado'}">${c.numero}</span>`;
    }).join('')}</div></section>`;
  }).join('')}</div>`);
  app.querySelectorAll('.concluido').forEach(b => b.onclick = () => {
    app.insertAdjacentHTML('beforeend', `<div class="caixa" role="dialog" aria-modal="true"><div><p>${BLOQUEIO}</p><button class="texto-botao">Fechar</button></div></div>`);
    const caixa = $('.caixa'); caixa.onclick = e => { if (e.target === caixa || e.target.closest('button')) { caixa.remove(); b.focus(); } }; $('button', caixa).focus();
  });
  const l = livros.findIndex(x => estado.indice >= x.de && estado.indice < x.ate); if (l > 0) $('.lista').scrollTop = app.querySelectorAll('.lista section')[l].offsetTop - 60;
}

function telaAjustes() {
  const chave = (k, t, x) => `<button class="chave" role="switch" data-chave="${k}" aria-checked="${ajustes[k]}"><span><b>${t}</b>${x ? `<small>${x}</small>` : ''}</span><i></i></button>`;
  const rolagem = aba === 'AJUSTES' ? $('.lista')?.scrollTop || 0 : 0;
  comAbas(`<div class="rola lista"><h1>Ajustes</h1>
    <div class="ajuste"><label for="letra">Tamanho da letra</label><p class="serifa amostra" style="font-size:${ajustes.letra}px;font-weight:400;margin-top:8px">No princípio era o Verbo</p><input type="range" id="letra" min="18" max="36" step="2" value="${ajustes.letra}"></div>
    <div class="ajuste"><label for="ritmo">Ritmo da narração</label><input type="range" id="ritmo" min="0.6" max="1.1" step="0.1" value="${ajustes.ritmo}"><div class="pontas"><span>Lento</span><span>Normal</span></div></div>
    ${chave('numeros', 'Números dos versículos')}${chave('referencias', 'Referências a outros livros', 'Como “(Is 7, 14)” no meio do texto')}
    <div class="ajuste"><span class="rotulo">Aparência</span><div class="segmentos">${[['SISTEMA', 'Celular'], ['CLARO', 'Clara'], ['ESCURO', 'Escura']].map(([k, n]) => `<button data-tema="${k}" aria-pressed="${ajustes.tema === k}">${n}</button>`).join('')}</div></div>
    ${linhaIntroducao}
    <div class="credito"><div class="marca"><img src="logo_rr${escuro() ? '_escuro' : ''}.webp" alt="Logo RR INTEGRA"><span><b>RR INTEGRA – Consultoria Estratégica</b>Responsável: Rafael Pereira</span></div>
    <a href="mailto:rrintegraconsultoria@gmail.com">${EMAIL}rrintegraconsultoria@gmail.com</a>
    <p>A Melhor História Já Contada, versão web 1.0\n\nTexto: tradução do Pe. Manuel de Matos Soares, com grafia atualizada. Digitalizações: bibliacatolica/biblia (CC0) e Avelentis/biblia (CC BY 4.0).\nLugares: OpenBible.info, Bible Geocoding Data (CC BY 4.0). Mapa: Natural Earth.\nLetra: Literata (SIL OFL). Voz dos vídeos: Piper, Faber (CC0).</p></div></div>`);
  const mudar = (k, v) => { ajustes[k] = v; gravar('ajustes', ajustes); };
  $('#letra').oninput = e => { mudar('letra', +e.target.value); $('.amostra').style.fontSize = `${ajustes.letra}px`; };
  $('#ritmo').oninput = e => mudar('ritmo', +e.target.value);
  app.querySelectorAll('[data-chave]').forEach(b => b.onclick = () => { mudar(b.dataset.chave, !ajustes[b.dataset.chave]); b.setAttribute('aria-checked', ajustes[b.dataset.chave]); });
  app.querySelectorAll('[data-tema]').forEach(b => b.onclick = () => { mudar('tema', b.dataset.tema); telaAjustes(); });
  $('.lista').scrollTop = rolagem;
}

function mostrar() {
  if (aba === 'CAMINHO') return telaCaminho();
  if (aba === 'AJUSTES') return telaAjustes();
  if (terminou()) return telaConclusao();
  ({ ABERTURA: telaAbertura, MAPA: telaMapa, CONTEXTO: telaContexto, TEXTO: telaTexto })[estado.etapa]();
}

// ---------- Início ----------
if (!ETAPAS.includes(estado.etapa) || !Number.isInteger(estado.indice) || estado.indice < 0) Object.assign(estado, { indice: 0, etapa: 'ABERTURA', lido: 0, versiculo: 0 });
// Ao reabrir no meio da leitura, volta à abertura: o iPhone só libera a voz depois de um toque.
if (!terminou()) estado.etapa = 'ABERTURA';
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
const doEndereco = arrumarCodigo(decodeURIComponent(location.hash.slice(1)));
app.className = 'noturna';
if (acesso.codigo && (!doEndereco || doEndereco === acesso.codigo)) entrar(acesso.codigo, acesso.chave); else entrar(doEndereco);
