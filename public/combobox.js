// Componente "combobox" (campo com busca + lista), no estilo dos frameworks de UI atuais, em JavaScript puro.
// Uso:  const cb = combobox({ id, rotulo, itens, valor, estrito, vazio, placeholder });
//       tela.innerHTML = `... ${cb.html} ...`;  cb.ligar();  cb.valor()  // texto escolhido ('' = nada / todos)
// - Livre (padrão): quem digita um nome que não está na lista pode usá-lo ("Usar ‘texto’").
// - Estrito (estrito: true): só vale um item da lista; texto solto volta para o último valor. `vazio` é o rótulo de "sem filtro".
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const norm = (s) => String(s ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

export function combobox({ id, rotulo = '', itens = [], valor = '', estrito = false, vazio = '', placeholder = 'Digite para buscar…', onChange = null }) {
  const lista = [...new Set(itens.filter(Boolean))];
  let atual = valor || '';
  let ativo = -1, opcoes = [], digitou = false;
  const el = () => document.getElementById(id);
  const wrap = () => el().closest('.cb');
  const ul = () => wrap().querySelector('.cb-lista');

  const html = `${rotulo ? `<label for="${id}">${esc(rotulo)}</label>` : ''}
    <div class="cb"><input id="${id}" class="cb-in" type="text" role="combobox" aria-expanded="false" aria-controls="${id}_lb" aria-autocomplete="list" autocomplete="off" autocapitalize="off" spellcheck="false" maxlength="60" placeholder="${esc(vazio || placeholder)}" value="${esc(atual)}">
      <button class="cb-x" type="button" tabindex="-1" aria-label="Limpar" hidden>×</button>
      <span class="cb-seta" aria-hidden="true"></span>
      <ul class="cb-lista" id="${id}_lb" role="listbox" hidden></ul></div>`;

  function calcular() {
    const q = digitou ? norm(el().value.trim()) : '';
    opcoes = lista.filter(n => !q || norm(n).includes(q)).map(n => ({ v: n, t: n }));
    const txt = el().value.trim();
    if (estrito && !q) opcoes.unshift({ v: '', t: vazio || 'Todos', vazio: true });
    if (!estrito && txt && !lista.some(n => norm(n) === norm(txt))) opcoes.push({ v: txt, t: `Usar “${txt}”`, novo: true });
  }
  function desenhar() {
    calcular();
    const q = digitou ? el().value.trim() : '';
    const marca = (t) => {
      if (!q) return esc(t);
      const i = norm(t).indexOf(norm(q));
      return i < 0 ? esc(t) : `${esc(t.slice(0, i))}<mark>${esc(t.slice(i, i + q.length))}</mark>${esc(t.slice(i + q.length))}`;
    };
    ul().innerHTML = opcoes.length
      ? opcoes.map((o, i) => `<li role="option" id="${id}_o${i}" data-i="${i}" aria-selected="${o.v === atual && !o.novo}" class="${o.vazio ? 'cb-vazio' : ''}${o.novo ? ' cb-novo' : ''}">${o.novo ? esc(o.t) : o.vazio ? esc(o.t) : marca(o.t)}</li>`).join('')
      : '<li class="cb-nada" role="presentation">Nenhum deck encontrado</li>';
    const i = opcoes.findIndex(o => o.v === atual && !o.novo);
    realcar(digitou ? (opcoes.length ? 0 : -1) : i);
  }
  function realcar(i) {
    ativo = i;
    ul().querySelectorAll('li[role=option]').forEach((li, k) => li.classList.toggle('ativo', k === i));
    const li = ul().querySelector(`#${id}_o${i}`);
    if (li) { el().setAttribute('aria-activedescendant', li.id); li.scrollIntoView({ block: 'nearest' }); }
    else el().removeAttribute('aria-activedescendant');
  }
  function abrir() { digitou = digitou && document.activeElement === el(); desenhar(); ul().hidden = false; el().setAttribute('aria-expanded', 'true'); }
  function fechar() { ul().hidden = true; el().setAttribute('aria-expanded', 'false'); digitou = false; }
  function definir(v, avisar = true) {
    const mudou = v !== atual;
    atual = v; el().value = v; fechar(); botaoX();
    if (mudou && avisar && onChange) onChange(v);
  }
  const botaoX = () => { wrap().querySelector('.cb-x').hidden = !el().value; };

  function ligar() {
    const inp = el(), w = wrap();
    inp.addEventListener('focus', () => { inp.select(); abrir(); });
    inp.addEventListener('click', () => { if (ul().hidden) abrir(); });
    inp.addEventListener('input', () => { digitou = true; botaoX(); desenhar(); ul().hidden = false; inp.setAttribute('aria-expanded', 'true'); });
    inp.addEventListener('keydown', (e) => {
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        e.preventDefault();
        if (ul().hidden) { abrir(); return; }
        if (opcoes.length) realcar((ativo + (e.key === 'ArrowDown' ? 1 : -1) + opcoes.length) % opcoes.length);
      } else if (e.key === 'Enter') {
        if (!ul().hidden && opcoes[ativo]) { e.preventDefault(); definir(opcoes[ativo].v); }
      } else if (e.key === 'Escape') { if (!ul().hidden) { e.preventDefault(); inp.value = atual; botaoX(); fechar(); } }
    });
    inp.addEventListener('blur', () => {
      const txt = inp.value.trim();
      if (estrito) {
        const achou = lista.find(n => norm(n) === norm(txt));
        definir(txt === '' ? '' : achou || atual);
      } else definir(txt);
    });
    // pointerdown + preventDefault: escolhe sem o campo perder o foco (funciona no toque e no mouse)
    ul().addEventListener('pointerdown', (e) => {
      const li = e.target.closest('li[role=option]'); if (!li) return;
      e.preventDefault(); definir(opcoes[Number(li.dataset.i)].v); inp.blur();
    });
    w.querySelector('.cb-x').addEventListener('pointerdown', (e) => { e.preventDefault(); definir(''); inp.focus(); });
    botaoX();
  }

  return { html, ligar, valor: () => (estrito ? atual : el().value.trim()), definir: (v) => definir(v, false) };
}
