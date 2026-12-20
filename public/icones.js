// Ícones das conquistas (SVG, sem imagens externas), no estilo do logo: escudo escuro, coroa de chamas e símbolo branco.
// A borda mostra o nível: 1 vermelha, 2 branca, 3 dourada. Só recebe chaves que vêm do nosso servidor; o texto do rótulo passa por esc().

const COR = { 1: '#e3262b', 2: '#f3f3f3', 3: '#ffb020' };
const BR = '#f3f3f3', VM = '#e3262b', FG = '#ff5a1f', OU = '#ffb020', PT = '#0b0b0d';
const traco = `fill="none" stroke="${BR}" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"`;

// Chama única centrada em (32,38); `x` desloca e `s` escala.
const chama = (x = 0, s = 1, cor = FG) => `<g transform="translate(${32 + x} 38) scale(${s}) translate(-32 -38)">
  <path d="M32 22C30 30 24 32 24 40C24 45 28 48 32 48C36 48 40 45 40 40C40 35 37 33 36 29C35 31 34 32 33 32C34 29 33 26 32 22Z" fill="${cor}" stroke="${BR}" stroke-width="2" stroke-linejoin="round"/>
  <path d="M32 36C30.5 39 29 40 29 43C29 45 30.5 46 32 46C33.5 46 35 45 35 43C35 40 33.5 39 32 36Z" fill="${OU}"/></g>`;

const GLIFOS = {
  cartas: (n) => n >= 2
    ? `<g ${traco} fill="${PT}"><rect x="24" y="26" width="14" height="20" rx="2" transform="rotate(-16 31 46)"/><rect x="26" y="26" width="14" height="20" rx="2" transform="rotate(14 33 46)"/></g><circle cx="33" cy="36" r="2.4" fill="${VM}"/>`
    : `<rect x="25" y="25" width="14" height="21" rx="2" ${traco} fill="${PT}"/><circle cx="32" cy="35.5" r="2.6" fill="${VM}"/>`,
  caveira: () => `<path d="M21.5 36C21.5 28 26.5 23.5 32 23.5C37.5 23.5 42.5 28 42.5 36C42.5 40 40.5 42 38.5 43V47.5H25.5V43C23.5 42 21.5 40 21.5 36Z" fill="${BR}"/>
    <circle cx="27" cy="36" r="3.2" fill="${PT}"/><circle cx="37" cy="36" r="3.2" fill="${PT}"/><path d="M32 39.5L30.4 43H33.6Z" fill="${PT}"/>
    <path d="M29 44.5V47.5M32 44.5V47.5M35 44.5V47.5" stroke="${PT}" stroke-width="1.3"/>`,
  fogo: () => chama(0, 1.1),
  chamas: (n) => n >= 3 ? chama(-9, 0.62) + chama(9, 0.62) + chama(0, 0.95) : n === 2 ? chama(-6.5, 0.8) + chama(6.5, 0.8) : chama(0, 0.95),
  monitor: () => `<rect x="20.5" y="25" width="23" height="16" rx="2" ${traco} fill="${PT}"/><path d="M32 41V45M26 46H38" ${traco}/>
    <path d="M33.5 27.5L29 34H33L31 39.5L36.5 32.5H32.5Z" fill="${FG}"/>`,
  gota: () => `<path d="M32 23C32 23 24 32.5 24 39C24 43.8 27.6 47.5 32 47.5C36.4 47.5 40 43.8 40 39C40 32.5 32 23 32 23Z" fill="${VM}" stroke="${BR}" stroke-width="2.2" stroke-linejoin="round"/>
    <path d="M28.5 39C28.5 41.2 29.8 43 31.8 43.6" ${traco} stroke-width="1.8" opacity=".85"/>`,
  virada: () => `<path d="M26 47V35C26 30 29 28 32 28C35 28 38 30 38 35V38" ${traco}/><path d="M33 33L38 39L43 33" ${traco} stroke="${FG}"/>`,
  doiszero: () => `<text x="32" y="46" text-anchor="middle" font-family="Anton,Impact,sans-serif" font-size="19" fill="${BR}" letter-spacing="1">2-0</text>`,
  coroa: () => `<path d="M21.5 45L20.5 29L27.5 35.5L32 25.5L36.5 35.5L43.5 29L42.5 45Z" fill="${OU}" stroke="${BR}" stroke-width="2.2" stroke-linejoin="round"/>
    <path d="M23 45H41" stroke="${BR}" stroke-width="2.6" stroke-linecap="round"/>`,
  bandeira: () => `<path d="M25.5 24V49" ${traco}/><path d="M27 25H42L38 31L42 37H27Z" fill="${VM}" stroke="${BR}" stroke-width="2" stroke-linejoin="round"/>`,
  alvo: () => `<circle cx="32" cy="37" r="11" ${traco}/><circle cx="32" cy="37" r="5.5" ${traco}/><circle cx="32" cy="37" r="1.8" fill="${VM}"/>
    <path d="M32 22V27M32 47V52M17 37H22M42 37H47" ${traco} stroke-width="2.2"/>`,
  trofeu: () => `<path d="M25 25H39V32C39 37.5 36 41 32 41C28 41 25 37.5 25 32Z" fill="${OU}" stroke="${BR}" stroke-width="2.2" stroke-linejoin="round"/>
    <path d="M25 27H21.5C21.5 33 23.5 35.5 26.5 35.5M39 27H42.5C42.5 33 40.5 35.5 37.5 35.5" ${traco} stroke-width="2.2"/>
    <path d="M32 41V45M26.5 46.5H37.5" ${traco}/>`,
  top8: () => `<text x="32" y="47.5" text-anchor="middle" font-family="Anton,Impact,sans-serif" font-size="24" fill="${BR}">8</text>
    <path d="M25 23H39" stroke="${VM}" stroke-width="3" stroke-linecap="round"/>`,
  subida: () => `<path d="M32 47V28M23.5 36L32 27.5L40.5 36" ${traco} stroke-width="3"/><path d="M24 48H40" stroke="${VM}" stroke-width="3" stroke-linecap="round"/>`,
  livro: () => `<path d="M20.5 27C26 25 30 26 32 29C34 26 38 25 43.5 27V45.5C38 43.5 34 44.5 32 47.5C30 44.5 26 43.5 20.5 45.5Z" ${traco} fill="${PT}"/>
    <path d="M32 29V47" ${traco} stroke-width="2"/><path d="M24.5 32C27 31.3 29 31.5 30 32.5M24.5 37C27 36.3 29 36.5 30 37.5" stroke="${VM}" stroke-width="1.8" stroke-linecap="round" fill="none"/>`,
  capitao: () => `<path d="M32 21L33.3 24.2H36.7L34 26.2L35 29.4L32 27.5L29 29.4L30 26.2L27.3 24.2H30.7Z M22.5 25.5L23.4 27.7H25.7L23.9 29L24.5 31.2L22.5 29.9L20.5 31.2L21.1 29L19.3 27.7H21.6Z M41.5 25.5L42.4 27.7H44.7L42.9 29L43.5 31.2L41.5 29.9L39.5 31.2L40.1 29L38.3 27.7H40.6Z" fill="${OU}"/>
    <rect x="19.5" y="33.5" width="25" height="15" rx="2.5" fill="${BR}" stroke="${PT}" stroke-width="1.5"/>
    <text x="32" y="46.2" text-anchor="middle" font-family="Anton,Impact,sans-serif" font-size="17" fill="${VM}">C</text>`,
  foguete: () => `<path d="M27 40L21.5 46.5V39.5L27 34.5Z M37 40L42.5 46.5V39.5L37 34.5Z" fill="${VM}" stroke="${BR}" stroke-width="1.6" stroke-linejoin="round"/>
    <path d="M32 20C37.5 25.5 38.5 33 37.5 41H26.5C25.5 33 26.5 25.5 32 20Z" fill="${BR}" stroke="${PT}" stroke-width="1.2" stroke-linejoin="round"/>
    <path d="M32 20C34.2 22 35.6 24.2 36.4 26.6H27.6C28.4 24.2 29.8 22 32 20Z" fill="${VM}"/>
    <circle cx="32" cy="32" r="3.2" fill="${PT}" stroke="${VM}" stroke-width="1.6"/>
    <path d="M29.2 42.5C28.6 46.2 30.8 48.4 32 51C33.2 48.4 35.4 46.2 34.8 42.5Z" fill="${FG}" stroke="${OU}" stroke-width="1"/>`,
  // Vida de time
  bolo: () => `<path d="M24 38.5H40L37.5 47.5H26.5Z" fill="${PT}" stroke="${BR}" stroke-width="2.2" stroke-linejoin="round"/>
    <path d="M29 41V45.5M32 41V45.5M35 41V45.5" stroke="${VM}" stroke-width="1.6" stroke-linecap="round"/>
    <path d="M23 38.5C22.5 33 26.5 30 32 29C37.5 30 41.5 33 41 38.5Z" fill="${BR}"/>
    <path d="M26.5 35C29 33.2 31 33.2 33 34.5" stroke="${VM}" stroke-width="1.8" stroke-linecap="round" fill="none"/>
    <circle cx="32" cy="26.5" r="2.7" fill="${VM}" stroke="${BR}" stroke-width="1.4"/><path d="M32 24C32.5 22.5 34 22 35 22.5" ${traco} stroke-width="1.6"/>`,
  espeto: () => `<path d="M32 21.5V49" ${traco} stroke-width="2"/>
    <ellipse cx="32" cy="29.5" rx="7.5" ry="3.8" fill="${VM}" stroke="${BR}" stroke-width="2"/>
    <ellipse cx="32" cy="37" rx="7.5" ry="3.8" fill="${FG}" stroke="${BR}" stroke-width="2"/>
    <ellipse cx="32" cy="44.5" rx="7.5" ry="3.8" fill="${VM}" stroke="${BR}" stroke-width="2"/>
    <path d="M32 18.5L30.4 22H33.6Z" fill="${BR}"/>`,
  avental: () => `<path d="M27 25C27 19.5 37 19.5 37 25" ${traco} stroke-width="2"/>
    <path d="M27 25H37V34L41.5 36.5V48.5H22.5V36.5L27 34Z" fill="${PT}" stroke="${BR}" stroke-width="2.3" stroke-linejoin="round"/>
    <rect x="27.5" y="39.5" width="9" height="5.5" rx="1" fill="${VM}"/>
    <path d="M32 27.5V34" stroke="${BR}" stroke-width="1.8" stroke-linecap="round"/>`,
  copo: () => `<path d="M24.5 33H39.5L38.2 47.5H25.8Z" fill="#5bb8ff"/>
    <path d="M23.5 25.5H40.5L38.6 48H25.4Z" fill="none" stroke="${BR}" stroke-width="2.4" stroke-linejoin="round"/>
    <path d="M32 18.5C32 18.5 29.2 21.8 29.2 23.8C29.2 25.4 30.4 26.5 32 26.5C33.6 26.5 34.8 25.4 34.8 23.8C34.8 21.8 32 18.5 32 18.5Z" fill="#5bb8ff" stroke="${BR}" stroke-width="1.2"/>
    <path d="M20.5 49.5L43.5 24" stroke="${PT}" stroke-width="6.5" stroke-linecap="round"/>
    <path d="M20.5 49.5L43.5 24" stroke="${VM}" stroke-width="3.4" stroke-linecap="round"/>`,
  festa: () => `<path d="M19.5 28.5Q32 22 44.5 28.5" ${traco} stroke-width="1.6"/>
    <path d="M22 26.2L24.8 30.8L27.6 25.2Z M29.6 24.4L32.4 29.2L35 24.2Z M37 24.8L39.5 29.5L42 26.5Z" fill="${OU}" stroke="${PT}" stroke-width=".8"/>
    <path d="M21.5 39L32 31L42.5 39V49H21.5Z" fill="${PT}" stroke="${BR}" stroke-width="2.4" stroke-linejoin="round"/>
    <path d="M29 49V42.5H35V49" fill="${VM}" stroke="${BR}" stroke-width="1.8" stroke-linejoin="round"/>`,
};

// Escudo com coroa de chamas. `px` é o tamanho (largura); `rotulo` (opcional) vai embaixo, como "CLM".
export function icone(chave, nivel = 1, rotulo = '', px = 64) {
  const g = (GLIFOS[chave] || GLIFOS.cartas)(nivel);
  const cor = COR[nivel] || COR[1];
  const chamaCor = nivel === 3 ? FG : VM;
  const rot = rotulo ? `<text x="32" y="58.5" text-anchor="middle" font-family="Anton,Impact,sans-serif" font-size="8.5" fill="${cor}" letter-spacing=".6">${String(rotulo).replace(/[<>&"']/g, '')}</text>` : '';
  return `<svg class="ico" width="${px}" height="${Math.round(px * 68 / 64)}" viewBox="0 0 64 68" role="img" aria-hidden="true" focusable="false">
    <g fill="${chamaCor}"><path d="M26 17C23 11 30 9 29 1C37 6 40 12 38 17Z"/><path d="M13 22C11 16 17 14 16 8C22 12 25 17 22 22Z"/><path d="M51 22C53 16 47 14 48 8C42 12 39 17 42 22Z"/></g>
    <path d="M32 11L54 19V37C54 50 45 59 32 64C19 59 10 50 10 37V19Z" fill="${PT}" stroke="${cor}" stroke-width="3" stroke-linejoin="round"/>
    <path d="M32 15.5L49.5 22V37C49.5 47.5 42.5 55 32 59.5C21.5 55 14.5 47.5 14.5 37V22Z" fill="none" stroke="${VM}" stroke-width="1" opacity=".55"/>
    ${g}${rot}</svg>`;
}
