'use strict';
// Abre os arquivos cifrados: 16 bytes de sal, 12 de vetor inicial e o conteúdo em AES-GCM.
const ITERACOES = 600000;
const base64 = b => btoa(String.fromCharCode(...new Uint8Array(b)));
const bytes = s => Uint8Array.from(atob(s), c => c.charCodeAt(0));
const arrumarCodigo = s => (s.toLowerCase().replace(/[^a-z0-9]/g, '').match(/.{1,4}/g) || []).join('-');
const codigoDoEndereco = () => { try { return arrumarCodigo(decodeURIComponent(location.hash.slice(1))); } catch { return ''; } };

/** Falha com 'rede' ou 'codigo'. */
async function decifrar(endereco, codigo, chaveSalva) {
  const r = await fetch(endereco).catch(() => null);
  if (!r?.ok) throw new Error('rede');
  const b = new Uint8Array(await r.arrayBuffer());
  let bruta = chaveSalva && bytes(chaveSalva);
  if (!bruta) {
    const senha = await crypto.subtle.importKey('raw', new TextEncoder().encode(codigo), 'PBKDF2', false, ['deriveBits']);
    bruta = await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: b.slice(0, 16), iterations: ITERACOES }, senha, 256);
  }
  const chave = await crypto.subtle.importKey('raw', bruta, 'AES-GCM', false, ['decrypt']);
  try { return { claro: await crypto.subtle.decrypt({ name: 'AES-GCM', iv: b.slice(16, 28) }, chave, b.slice(28)), chave: base64(bruta) }; } catch { throw new Error('codigo'); }
}
