// Nomes oficiais dos decks de oponente (em inglês). Cada nome oficial lista as grafias que viram ele.
// Maiúsculas, hífens e espaços não importam: "mono-red madness" já vira "Mono Red Madness".
// Para padronizar mais um deck, acrescente uma linha aqui.
const OFICIAIS = {
  'GW Auras': ['Auras Hexproof'],
  'Azorius Familiars': ['UW Familiars', 'UW Familiar', 'Familiars'],
  'BG Turbo Fog': ['BG Fog'],
  'UG Turbo Fog': ['UG Turbofog', 'Simic Fog'],
  'BG Gardens': ['Golgari Gardens'],
  'Mono Black Sacrifice': ['Black Sacrifice', 'MonoB Sacrifice'],
  'Selesnya Bogles': ['Bogles'],
  'Boros Synthesizer': ['Boros / Mardu Synthesizer'],
  'BW Glintblade': ['Glintblade / Orzhov Blade'],
  'Cascade Tron': ['Tron Cascata'],
  'Cycling Storm': ['Cycle Storm'],
  'Dimir Terror': ['UB Terror'],
  'Dimir Faeries': ['UB Faerie', 'UB Faeries', 'Dimir Faerie'],
  'Mono Blue Faeries': ['Mono Blue Fae', 'MonoU Faerie', 'MonoU Faeries', 'Mono U Faeries'],
  'Mono Blue Terror': ['Mono U Terror', 'MonoU Terror'],
  'Izzet Control': ['UR Control'],
  'Mono Red Madness': ['MonoR Madness'],
  'Mono Red Rally': ['MonoR Rally'],
  'White Weenie': ['Mono White Aggro', 'Mono White Weenie'],
  'White Heroic': ['Mono White Heroic'],
  'Ruby Storm': ['Gruul Ruby Storm', 'Gruul Storm', 'Ruby Storm (RG Storm)'],
  'Gruul Ponza': ['RG Eldrazi / Ponza'],
  'Spy Walls': ['Spy Walls Combo', 'Spy Combo'],
  'Flicker Tron': ['Tron Flicker'],
  'Monster Tron': ['Tron Monsters'],
};

const chave = (s) => String(s).toLowerCase().replace(/[-_]/g, ' ').replace(/\s+/g, ' ').trim();

const MAPA = new Map();
for (const [oficial, apelidos] of Object.entries(OFICIAIS)) {
  MAPA.set(chave(oficial), oficial);
  for (const a of apelidos) MAPA.set(chave(a), oficial);
}

// Devolve o nome oficial. Nome desconhecido volta como veio (só sem espaços sobrando).
// Variações entre parênteses são preservadas: "UB Faerie (lista tradicional)" -> "Dimir Faeries (lista tradicional)".
export function nomeOficial(nome) {
  // "(mirror)" é o mesmo deck jogado contra si mesmo: o nome é o do próprio deck.
  const n = String(nome ?? '').replace(/\s+/g, ' ').replace(/\s*\(mirror\)\s*$/i, '').trim();
  if (!n) return n;
  const direto = MAPA.get(chave(n));
  if (direto) return direto;
  const m = n.match(/^(.*\S)\s*(\(.*\))$/);
  if (m) {
    const base = MAPA.get(chave(m[1]));
    if (base) return `${base} ${m[2]}`;
  }
  return n;
}
