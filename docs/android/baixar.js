'use strict';
const campo = document.getElementById('codigo'), botao = document.querySelector('.principal'), aviso = document.querySelector('.erro');
campo.value = codigoDoEndereco();
document.getElementById('iphone').href = `../${location.hash}`;
document.querySelector('form').onsubmit = async e => {
  e.preventDefault();
  const codigo = arrumarCodigo(campo.value), texto = botao.textContent;
  if (!codigo) { aviso.textContent = 'Digite o código que veio no convite.'; return; }
  botao.disabled = true; botao.textContent = 'Preparando o arquivo'; aviso.textContent = '';
  try {
    const { claro } = await decifrar('aplicativo.bin', codigo);
    const url = URL.createObjectURL(new Blob([claro], { type: 'application/vnd.android.package-archive' }));
    Object.assign(document.createElement('a'), { href: url, download: 'A-Melhor-Historia-Ja-Contada.apk' }).click();
    setTimeout(() => URL.revokeObjectURL(url), 60000);
    aviso.textContent = 'Download iniciado. Abra o arquivo para instalar.';
  } catch (x) {
    aviso.textContent = x.message === 'codigo' ? 'Código não reconhecido. Confira e tente de novo.' : 'Não foi possível baixar. Verifique a internet e tente de novo.';
  }
  botao.disabled = false; botao.textContent = texto;
};
