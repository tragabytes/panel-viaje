// Cabecera de las maquetas de la spec 007: el pueblo manda; fuera "ES", la comunidad y los habitantes.
function cabecera007(lugar, provincia, vel, limite) {
  document.getElementById('cab').innerHTML =
    `<div class="cab-lugar">${lugar}<i>${provincia}</i></div>` +
    `<div class="cab-vel"><b>${vel}</b><i>${limite ? '/ ' + limite : 'km/h'}</i></div>`;
}
function puntos007(n) {
  document.getElementById('puntos').innerHTML = [0, 1, 2, 3].map((i) => `<span${i === n ? ' class="on"' : ''}></span>`).join('');
}
const NUBE = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"><path d="M7 18h10a4 4 0 0 0 .6-7.95A6 6 0 0 0 6.2 11.1 3.5 3.5 0 0 0 7 18z"/></svg>';
const LUNA = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"><path d="M19.5 14.5A8 8 0 0 1 9.5 4.5a8 8 0 1 0 10 10z"/></svg>';
