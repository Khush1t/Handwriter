const $ = id => document.getElementById(id);
const el = (tag, props = {}, ...kids) => { const e = Object.assign(document.createElement(tag), props); e.append(...kids); return e; };
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const newSeed = () => Math.random() * 2 ** 31 | 0;
const calm = matchMedia('(prefers-reduced-motion: reduce)');
const move = (node, frames, opts) => { if (!calm.matches) motionAnimate(node, frames, opts); };
// Every handwriting has a name and its own letters. There is always at least one, even if it is still empty.
const newHand = name => ({ id: Date.now().toString(36) + Math.random().toString(36).slice(2, 6), name, glyphs: [], whole: [], space: 0 });
let hands = [newHand('Mine')], lib = hands[0]; // lib = the one in use: the selected text's, or the next text's
const filled = h => { if (h.glyphs.length && !h.made) { Hand.complete(h, h.seed); warm([...h.glyphs]); } return h; };
const warm = todo => { const g = todo.pop(); if (g) (window.requestIdleCallback || setTimeout)(() => { Hand.trace(g); warm(todo); }); }; // study the letters in idle moments, ready for joined writing
const handOf = t => filled(hands.find(h => h.id === t.hand) || hands[0]); // text whose handwriting was deleted falls back to the first
let doc = null, items = [], sel = null, zoom = 1, dirty = false;
const draft = { text: '', size: 18, color: '#1d2f8a', rot: 0, gap: 3.4, wobble: 1, pen: 'ball', tip: 0, join: 0, seed: newSeed() };

let toastT; const toast = (m, ms = 6000) => { const t = $('toast'); t.textContent = m; t.hidePopover?.(); t.showPopover?.(); /* above dialogs */ clearTimeout(toastT); toastT = setTimeout(() => t.textContent = '', ms); };
const guard = fn => async (...a) => { try { await fn(...a); } catch (e) { console.error(e); toast(e.message || 'Something went wrong.', 10000); } };

/* ---------- saved handwriting (IndexedDB) ---------- */
const db = new Promise((ok, no) => { const r = indexedDB.open('handwriter', 1); r.onupgradeneeded = () => r.result.createObjectStore('kv'); r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); });
db.catch(() => {});
const saveLib = async () => { try { const t = (await db).transaction('kv', 'readwrite'); const kv = t.objectStore('kv'); kv.put({ hands: hands.map(({ made, ...h }) => h), last: draft.hand }, 'hands'); kv.delete('lib'); await new Promise((ok, no) => { t.oncomplete = ok; t.onerror = t.onabort = () => no(t.error); }); }
  catch { toast('Your letters work now, but this browser would not save them for next time.'); } };
const loadLib = async () => { try { const kv = (await db).transaction('kv').objectStore('kv'), [now, old] = await Promise.all(['hands', 'lib'].map(k => new Promise((ok, no) => { const r = kv.get(k); r.onsuccess = () => ok(r.result); r.onerror = no; })));
  if (now?.hands.length) { hands = now.hands; draft.hand = now.last; } else if (old) hands = [{ ...newHand('Mine'), ...old }]; // saved before handwritings had names
  } catch {} lib = handOf(draft); draft.hand = lib.id; };

/* ---------- drawing ---------- */
function stamp({ a, w, h }, color) {
  const c = el('canvas', { width: w, height: h }), x = c.getContext('2d'), d = x.createImageData(w, h), [r, g, b] = [1, 3, 5].map(i => parseInt(color.slice(i, i + 2), 16));
  for (let i = 0; i < a.length; i++) if (a[i]) { const p = i * 4; d.data[p] = r; d.data[p + 1] = g; d.data[p + 2] = b; d.data[p + 3] = a[i]; }
  x.putImageData(d, 0, 0); return c;
}
let inked = new WeakMap(), inkedN = 0; // finished letters, so dragging a slider does not redraw each one from scratch
function inkedLetter(i, t) {
  if (inkedN > 4000) { inked = new WeakMap(); inkedN = 0; }
  const key = [i.v, i.pw, t.wobble, t.pen, t.tip, t.color].join(), m = inked.get(i.g) || inked.set(i.g, new Map()).get(i.g);
  if (!m.has(key)) { const v = Hand.vary(i.g, i.v, { wobble: t.wobble, pen: t.pen, tip: t.tip, pw: i.pw }), c = stamp(v, t.color); c.P = v.P; m.set(key, c); inkedN++; }
  return m.get(key);
}
function render(t, from = handOf(t)) { // -> {w, h} in points and a canvas
  const L = Hand.layout(from, t.text, { seed: t.seed, wobble: t.wobble, lineGap: t.gap, join: !!t.join }), u = t.size / 2; // small letters are half the text size
  const w = L.w * u, h = L.h * u, res = Math.min(4, 6000 / Math.max(w, h)), c = el('canvas', { width: Math.ceil(w * res), height: Math.ceil(h * res) }), x = c.getContext('2d');
  x.imageSmoothingQuality = 'high';
  for (const i of L.items) {
    x.setTransform(u * res, 0, 0, u * res, i.x * u * res, i.y * u * res);
    if (i.missing) { x.strokeStyle = x.fillStyle = '#b0261e'; x.lineWidth = .07; x.setLineDash([.18, .12]); x.strokeRect(0, -1, .85, 1); x.font = '.8px system-ui'; x.textAlign = 'center'; x.fillText(i.missing, .42, -.2); continue; }
    const c = inkedLetter(i, t); x.rotate(i.rot); x.transform(1, 0, -i.sl, 1, 0, 0); x.scale(i.s, i.sy); x.drawImage(c, -c.P, -i.g.base - c.P);
  }
  return { w, h, canvas: c };
}
function paint(it) {
  const r = render(it);
  // keep the top-left corner still while the text changes size
  if (it.w) { const a = it.rot * Math.PI / 180, dx = (r.w - it.w) / 2, dy = (r.h - it.h) / 2; it.x += dx * Math.cos(a) - dy * Math.sin(a); it.y += dx * Math.sin(a) + dy * Math.cos(a); }
  Object.assign(it, r); it.el.querySelector('canvas').replaceWith(r.canvas); it.el.setAttribute('aria-label', 'Handwritten text: ' + it.text); put(it);
}
function put(it) {
  const s = it.el.style; s.setProperty('--x', it.x); s.setProperty('--y', it.y); s.setProperty('--iw', it.w); s.setProperty('--ih', it.h); s.setProperty('--r', it.rot + 'deg');
  const p = doc.pages[it.page].el; if (it.el.parentNode !== p) p.append(it.el);
  if (it === sel) placeBar();
}

/* ---------- placed text ---------- */
const FIELDS = ['text', 'hand', 'size', 'color', 'rot', 'gap', 'wobble', 'pen', 'tip', 'join', 'seed', 'page', 'x', 'y', 'w', 'h'];
const plain = it => Object.fromEntries(FIELDS.map(f => [f, it[f]]));
let past = [], future = [], now = '[]';
const histBtns = () => { $('undo').disabled = !past.length; $('redo').disabled = !future.length; };
function commit() { const s = JSON.stringify(items.map(plain)); if (s === now) return; past.push(now); if (past.length > 100) past.shift(); future = []; now = s; dirty = items.length > 0; histBtns(); thumbs(); }
function travel(from, to) { if (!from.length) return; to.push(now); now = from.pop(); items.forEach(i => i.el.remove()); items = []; select(null); JSON.parse(now).forEach(mount); dirty = items.length > 0; histBtns(); thumbs(); }
const undo = () => travel(past, future), redo = () => travel(future, past);
$('undo').onclick = undo; $('redo').onclick = redo;

function mount(props) {
  const it = { ...props };
  it.el = el('div', { className: 'item', tabIndex: 0 }, el('canvas'), el('i')); it.el.setAttribute('role', 'group'); items.push(it); paint(it);
  it.el.addEventListener('pointerdown', e => { if (e.button || placing) return; e.stopPropagation(); e.preventDefault(); select(it); it.el.focus({ preventScroll: true }); drag(it, e, e.target.tagName === 'I'); });
  it.el.addEventListener('focus', () => select(it));
  it.el.addEventListener('dblclick', () => { $('text').focus(); $('text').select(); });
  it.el.addEventListener('keydown', e => {
    const d = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key];
    if (d) { e.preventDefault(); it.x += d[0] * (e.shiftKey ? 10 : 1); it.y += d[1] * (e.shiftKey ? 10 : 1); settle(it); commit(); it.el.focus({ preventScroll: true }); }
    else if (e.key === 'Delete' || e.key === 'Backspace') { e.preventDefault(); remove(it); }
    else if (e.key === 'Enter') { e.preventDefault(); $('text').focus(); }
    else if (e.key === 'Escape') { select(null); it.el.blur(); }
  });
  return it;
}
function drag(it, e, grow, done) {
  const r = it.el.getBoundingClientRect(), cx = r.x + r.width / 2, cy = r.y + r.height / 2, m = $('main'), sx = m.scrollLeft, sy = m.scrollTop;
  const s0 = { x: it.x, y: it.y, size: it.size, d: Math.hypot(e.clientX - cx, e.clientY - cy) };
  const go = v => {
    if (grow) { it.size = clamp(Math.round(s0.size * Math.hypot(v.clientX - cx, v.clientY - cy) / s0.d * 2) / 2, 6, 90); it.x = s0.x; it.y = s0.y; it.w = 0; paint(it); fill(); }
    else { it.x = s0.x + (v.clientX - e.clientX + m.scrollLeft - sx) / zoom; it.y = s0.y + (v.clientY - e.clientY + m.scrollTop - sy) / zoom; put(it); }
  };
  const end = v => { removeEventListener('pointermove', go); removeEventListener('pointerup', end); removeEventListener('pointercancel', end); $('bar').hidden = false; if (done && done(v) === false) return; if (!grow) settle(it); placeBar(); commit(); };
  addEventListener('pointermove', go); addEventListener('pointerup', end); addEventListener('pointercancel', end); if (!grow) $('bar').hidden = true;
}
// Hand the item to whichever page its middle is over, and never let it get lost off the paper
function settle(it) {
  const here = doc.pages[it.page].el.getBoundingClientRect(), X = here.x + it.x * zoom, Y = here.y + it.y * zoom;
  let best = it.page, bd = Infinity;
  doc.pages.forEach((p, i) => { const r = p.el.getBoundingClientRect(), d = Math.hypot(X - clamp(X, r.left, r.right), Y - clamp(Y, r.top, r.bottom)); if (d < bd) { bd = d; best = i; } });
  const p = doc.pages[best], r = p.el.getBoundingClientRect();
  it.page = best; it.x = clamp((X - r.x) / zoom, 0, p.w); it.y = clamp((Y - r.y) / zoom, 0, p.h); put(it);
}
const remove = it => { items = items.filter(i => i !== it); it.el.remove(); select(null); commit(); };
function select(it) {
  if (sel === it) return; sel?.el.classList.remove('sel'); sel = it; it?.el.classList.add('sel'); $('bar').hidden = !it; fill();
  if (it) { tab('write'); placeBar(); move($('bar'), { opacity: [0, 1] }, { duration: .12 }); }
}

/* ---------- toolbar that follows the selected text ---------- */
function placeBar() {
  if (!sel || $('bar').hidden) return; const b = $('bar'), m = $('main'), M = m.getBoundingClientRect(), r = sel.el.getBoundingClientRect(), w = b.offsetWidth;
  const top = r.top - M.top + m.scrollTop - b.offsetHeight - 14;
  b.style.top = (top > 8 ? top : r.bottom - M.top + m.scrollTop + 18) + 'px';
  b.style.left = clamp((r.left + r.right) / 2 - M.left - w / 2, 8, Math.max(8, m.clientWidth - w - 8)) + m.scrollLeft + 'px'; $('barSize').textContent = Math.round(sel.size * 2) / 2 + ' pt';
}
$('bar').onclick = e => {
  const a = e.target.closest('button')?.dataset.a, it = sel; if (!a || !it) return;
  if (a === 'delete') return remove(it);
  if (a === 'move') { setPlacing(true); return toast('Click where the text should go.'); }
  if (a === 'copy') { const c = mount({ ...plain(it), seed: newSeed() }); c.x += 16; c.y += 24; settle(c); select(c); }
  if (a === 'again') { it.seed = newSeed(); paint(it); write(it); }
  if (a === 'left' || a === 'right') { it.rot = clamp(it.rot + (a === 'left' ? -1 : 1), -180, 180); put(it); }
  if (a === 'smaller' || a === 'bigger') { it.size = clamp(it.size + (a === 'bigger' ? 1 : -1), 6, 90); paint(it); }
  fill(); commit();
};
const write = it => move(it.el.querySelector('canvas'), { clipPath: ['inset(0 100% 0 0)', 'inset(0 0% 0 0)'] }, { duration: clamp(it.text.length * .025, .25, .9) }); // ink appears left to right

/* ---------- panel ---------- */
const TABS = { write: 'tabWrite', hand: 'tabHand', pagesPanel: 'tabPages' };
function tab(name) {
  if ($(name).hidden) { move($(name), { opacity: [0, 1], transform: ['translateY(6px)', 'translateY(0px)'] }, { duration: .18 }); document.querySelector('aside').scrollTop = 0; }
  for (const [p, t] of Object.entries(TABS)) { const on = p === name; $(t).setAttribute('aria-selected', on); $(t).tabIndex = on ? 0 : -1; $(p).hidden = !on; }
  thumbs();
}
for (const [p, t] of Object.entries(TABS)) $(t).onclick = () => tab(p);
$('rail').onkeydown = e => { const d = { ArrowUp: -1, ArrowLeft: -1, ArrowDown: 1, ArrowRight: 1 }[e.key], all = Object.keys(TABS); if (!d) return; e.preventDefault(); const p = all[(all.findIndex(k => !$(k).hidden) + d + all.length) % all.length]; tab(p); $(TABS[p]).focus(); };

// Every control edits the selected text, or the next one to be placed
function fill() {
  const t = sel || draft, h = handOf(t); if (h !== lib) { lib = h; showHand(); } if ($('text').value !== t.text) $('text').value = t.text;
  $('size').value = t.size; $('sizeO').textContent = t.size + ' pt'; $('gap').value = t.gap; $('gapO').textContent = (+t.gap).toFixed(1); $('gapBox').hidden = !t.text.includes('\n');
  $('color').value = t.color; if (sel) $('barSize').textContent = Math.round(sel.size * 2) / 2 + ' pt';
  document.querySelectorAll('[data-field]').forEach(g => { let any = false; const bs = [...g.querySelectorAll('[role=radio]')]; bs.forEach(b => { const on = b.dataset.v === String(g.dataset.field === 'hand' ? lib.id : t[g.dataset.field]); any ||= on; b.setAttribute('aria-checked', on); b.tabIndex = on ? 0 : -1; }); if (!any && bs[0]) bs[0].tabIndex = 0; g.querySelector('.any')?.classList.toggle('on', !any); });
  $('textL').textContent = sel ? 'Edit this text' : 'What should it say?'; $('previewBox').hidden = !!sel; $('done').hidden = !sel;
  const m = lib.glyphs.length ? Hand.missing(lib, t.text) : [], box = $('missing'); box.hidden = !m.length;
  if (m.length) box.replaceChildren(`Your handwriting has no ${m.length > 1 ? 'samples of these' : 'sample of this'} yet. Choose one to draw it:`, el('div', {}, ...m.map(c => el('button', { textContent: c, ariaLabel: 'Draw ' + c, onclick: () => openLetter(c) }))));
  if (!sel) preview();
  styleCards(t);
}
const GRAPHITE = '#4b4d55'; let inkWas = draft.color; // a pencil starts out grey; going back to a pen brings its ink back
const picked = (f, v, t) => f !== 'pen' ? { [f]: /color|hand/.test(f) ? v : +v } : v === 'pencil' && t.pen !== 'pencil' ? { pen: v, color: GRAPHITE } : v !== 'pencil' && t.pen === 'pencil' && t.color === GRAPHITE ? { pen: v, color: inkWas } : { pen: v };
let cardsKey, libN = 0; function styleCards(t) { // each style shown in the person's own writing
  const key = [t.color, t.pen, t.tip, t.join, t.wobble, libN, lib.id].join(); if (key === cardsKey) return; cardsKey = key;
  const show = (id, text, f) => $(id).querySelectorAll('button').forEach(b => b.querySelector('i').replaceChildren(render({ ...draft, text, size: 20, seed: 11, color: t.color, pen: t.pen, tip: t.tip, join: t.join, wobble: t.wobble, ...picked(f, b.dataset.v, t) }, anyLib()).canvas));
  show('styles', 'hello', 'wobble'); show('joins', 'handmade', 'join'); show('pens', 'hello', 'pen'); show('tips', 'hello', 'tip');
}
function preview() {
  const p = $('preview'), ready = lib.glyphs.length && draft.text.trim(); p.classList.toggle('on', !!ready); $('dragHint').hidden = !ready; $('again').disabled = !ready;
  if (ready) return p.replaceChildren(Object.assign(render(draft).canvas, { style: '' }));
  p.replaceChildren(lib.glyphs.length ? 'Your handwriting appears here as you type.' : el('button', { textContent: 'Add your handwriting first', onclick: () => tab('hand') }));
}
const change = (k, v) => { const t = sel || draft; t[k] = v; if (k !== 'text') draft[k] = v; if (sel) paint(sel); fill(); };
$('text').oninput = e => change('text', e.target.value);
for (const k of ['size', 'gap']) $(k).oninput = e => change(k, +e.target.value);
$('color').oninput = e => change('color', e.target.value);
for (const k of ['text', 'color', 'size', 'gap']) $(k).addEventListener('change', () => sel && commit());
document.querySelectorAll('[data-field]').forEach(g => {
  const pick = b => { const f = g.dataset.field; if (g.closest('#hand')) select(null); /* browsing letters must not rewrite the selected text */ const t = sel || draft, to = picked(f, b.dataset.v, t); if (to.color === GRAPHITE) inkWas = t.color; for (const k in to) change(k, to[k]); if (sel) commit(); if (f === 'hand') saveLib(); };
  g.addEventListener('click', e => { const b = e.target.closest('[role=radio]'); if (b) pick(b); });
  g.addEventListener('keydown', e => { const d = { ArrowLeft: -1, ArrowUp: -1, ArrowRight: 1, ArrowDown: 1 }[e.key], bs = [...g.querySelectorAll('[role=radio]')], i = bs.indexOf(e.target); if (d && i >= 0) { e.preventDefault(); const b = bs[(i + d + bs.length) % bs.length]; pick(b); b.focus(); } });
});
const today = () => new Date().toLocaleDateString('en-GB'); // dd/mm/yyyy, as written by hand
document.querySelector('.quick').onclick = e => { const v = e.target.closest('button')?.dataset.ins, t = $('text'); if (!v) return; t.focus(); t.setRangeText(v === 'date' ? today() : v, t.selectionStart, t.selectionEnd, 'end'); change('text', t.value); if (sel) commit(); };
$('again').onclick = () => { draft.seed = newSeed(); preview(); };
$('done').onclick = () => { select(null); $('text').focus(); };

const cantPlace = () => !lib.glyphs.length ? (tab('hand'), 'Add your handwriting first.') : !draft.text.trim() ? ($('text').focus(), 'Type the text you want to write.') : '';
$('place').onclick = () => {
  const why = cantPlace(); if (why) return toast(why);
  const m = $('main').getBoundingClientRect(), page = pageNow(), p = doc.pages[page], r = p.el.getBoundingClientRect();
  const it = mount({ ...draft, page, x: p.w / 2, y: clamp(((Math.max(r.top, m.top) + Math.min(r.bottom, m.bottom)) / 2 - r.y) / zoom, 0, p.h), w: 0, h: 0 });
  placed(it); write(it);
};
function pageNow() { // the page in the middle of the window
  const m = $('main').getBoundingClientRect(), cy = m.y + m.height / 2; let page = 0, bd = Infinity;
  doc.pages.forEach((p, i) => { const r = p.el.getBoundingClientRect(), d = Math.abs(cy - clamp(cy, r.top, r.bottom)); if (d < bd) { bd = d; page = i; } });
  return page;
}
const placed = it => { draft.text = ''; draft.seed = newSeed(); select(it); commit(); it.el.focus({ preventScroll: true }); };
// Drag from the preview straight onto the paper
$('preview').onpointerdown = e => {
  if (e.button || !$('preview').classList.contains('on')) return; e.preventDefault();
  const start = v => { if (Math.hypot(v.clientX - e.clientX, v.clientY - e.clientY) < 8) return; stop();
    const p = doc.pages.findIndex(p => p.near), page = Math.max(0, p), r = doc.pages[page].el.getBoundingClientRect();
    const it = mount({ ...draft, page, x: (v.clientX - r.x) / zoom, y: (v.clientY - r.y) / zoom, w: 0, h: 0 }); it.el.style.pointerEvents = 'none'; document.body.append(ghost(it, v));
    drag(it, v, false, u => { it.el.style.pointerEvents = ''; document.querySelector('.ghost')?.remove(); const M = $('main').getBoundingClientRect();
      if (u.type !== 'pointerup' || u.clientX < M.left || u.clientX > M.right || u.clientY < M.top || u.clientY > M.bottom) { items = items.filter(i => i !== it); it.el.remove(); return $('bar').hidden = true, false; }
      settle(it); placed(it); }); };
  const stop = () => { removeEventListener('pointermove', start); removeEventListener('pointerup', stop); };
  addEventListener('pointermove', start); addEventListener('pointerup', stop);
};
function ghost(it, v) { // the paper clips at the panel's edge, so carry a copy until the pointer is over the paper
  const c = el('canvas', { className: 'ghost', width: it.canvas.width, height: it.canvas.height }); c.getContext('2d').drawImage(it.canvas, 0, 0);
  c.style = `position:fixed;z-index:9;pointer-events:none;width:${it.w * zoom}px;transform:translate(-50%,-50%)`;
  const at = u => { c.style.left = u.clientX + 'px'; c.style.top = u.clientY + 'px'; c.hidden = u.clientX > $('main').getBoundingClientRect().left + it.w * zoom / 2; if (!c.isConnected && u !== v) removeEventListener('pointermove', at); }; at(v); addEventListener('pointermove', at); return c;
}

let placing = false; const setPlacing = v => { placing = v; $('main').classList.toggle('placing', v); };
$('main').addEventListener('pointerdown', e => {
  if (e.target.closest('#bar')) return; const pg = e.target.closest('.page');
  if (placing && sel && pg) { e.preventDefault(); const r = pg.getBoundingClientRect(); sel.page = doc.pages.findIndex(p => p.el === pg); sel.x = (e.clientX - r.x) / zoom; sel.y = (e.clientY - r.y) / zoom; put(sel); commit(); $('toast').textContent = ''; }
  else if (!e.target.closest('.item')) select(null);
  setPlacing(false);
});
addEventListener('keydown', e => {
  if (e.key === 'Escape') setPlacing(false);
  if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z' && !document.activeElement.matches('textarea,input[type=text]') && !document.querySelector('dialog[open]')) { e.preventDefault(); e.shiftKey ? redo() : undo(); }
});
addEventListener('beforeunload', e => { if (dirty) e.preventDefault(); });
addEventListener('resize', placeBar);

/* ---------- page list ---------- */
function showPageNo() { if (!doc) return; const n = pageNow(); $('pageNo').textContent = `Page ${n + 1} of ${doc.pages.length}`; $('thumbs').childNodes.forEach((b, i) => i === n ? b.setAttribute('aria-current', 'true') : b.removeAttribute('aria-current')); }
let pageT; $('main').addEventListener('scroll', () => { cancelAnimationFrame(pageT); pageT = requestAnimationFrame(showPageNo); });
$('pageNo').onclick = () => tab('pagesPanel');
// ponytail: draws every thumbnail in turn; draw only the visible ones if people open very long documents
async function thumbs() {
  if (!doc || $('pagesPanel').hidden) return; const mine = doc;
  $('thumbs').replaceChildren(...doc.pages.map((p, i) => {
    const s = 280 / p.w, ink = el('canvas', { width: 280, height: Math.round(p.h * s) }), x = ink.getContext('2d'), on = items.filter(it => it.page === i); p.thumb ||= el('canvas'); ink.style.aspectRatio = p.w + '/' + p.h;
    for (const it of on) { x.setTransform(s, 0, 0, s, it.x * s, it.y * s); x.rotate(it.rot * Math.PI / 180); x.drawImage(it.canvas, -it.w / 2, -it.h / 2, it.w, it.h); }
    return el('button', { onclick: () => $('main').scrollTo({ top: p.el.offsetTop - 28, behavior: calm.matches ? 'auto' : 'smooth' }) }, el('span', {}, p.thumb, ink), el('b', { textContent: 'Page ' + (i + 1) }), on.length ? el('small', { textContent: on.length + (on.length > 1 ? ' texts' : ' text') }) : '');
  })); showPageNo();
  for (const p of mine.pages) { if (doc !== mine) return; if (!p.thumbed) { p.thumbed = true; await p.render(p.thumb, 280 / p.w).catch(() => {}); } }
}

/* ---------- documents ---------- */
const loadImage = async f => { try { return await createImageBitmap(f); } catch { throw new Error(/hei[cf]/i.test(f.name + f.type) ? 'This browser cannot read HEIC photos. Open it in Preview, choose File > Export, pick JPEG, and use that.' : 'That image could not be opened.'); } };
const A4 = 842;
const rasterPage = (src, w, h) => ({ w, h, src, render: async (c, s) => { c.width = w * s; c.height = h * s; const x = c.getContext('2d'); x.imageSmoothingQuality = 'high'; x.drawImage(src, 0, 0, c.width, c.height); } });

async function readDoc(f) {
  const n = f.name.toLowerCase();
  if (n.endsWith('.pdf') || f.type === 'application/pdf') {
    const bytes = new Uint8Array(await f.arrayBuffer());
    try { await PDFLib.PDFDocument.load(bytes, { updateMetadata: false }); } // find out now, not after the user has done the work
    catch (e) { throw new Error(/encrypt/i.test(e.message) ? 'This PDF is locked against editing. Save an unlocked copy and open that.' : 'This PDF could not be read. It may be damaged.'); }
    const pdf = await openPdf(bytes.slice()), pages = [];
    for (let i = 1; i <= pdf.numPages; i++) { const p = await pdf.getPage(i), vp = p.getViewport({ scale: 1 });
      pages.push({ w: vp.width, h: vp.height, vp, render: async (c, s) => { const v = p.getViewport({ scale: s }); c.width = Math.floor(v.width); c.height = Math.floor(v.height); await p.render({ canvas: c, viewport: v }).promise; } }); }
    return { bytes, pages };
  }
  if (n.endsWith('.docx')) return { pages: await docxPages(f) };
  if (f.type.startsWith('image/') || /\.hei[cf]$/.test(n)) {
    const b = await loadImage(f), k = Math.min(1, 5000 / Math.max(b.width, b.height)), c = el('canvas', { width: b.width * k, height: b.height * k }), x = c.getContext('2d');
    x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); x.drawImage(b, 0, 0, c.width, c.height);
    const s = A4 / Math.max(c.width, c.height); return { pages: [rasterPage(c, c.width * s, c.height * s)] };
  }
  throw new Error('That file type is not supported. Save it as a PDF and open that.');
}

// Word: lay it out as HTML, then photograph each page. ponytail: text becomes a picture and layout is approximate; exact output needs Word's own PDF export
async function docxPages(f) {
  const host = el('div', { className: 'docx-host' }), styles = el('div'); document.body.append(host); host.append(styles);
  const body = el('div'); host.append(body);
  try {
    try { await renderDocx(f, body, styles, { inWrapper: false, useBase64URL: true }); } catch { throw new Error('This Word file could not be read. Save it as a PDF and open that.'); }
    await document.fonts.ready;
    const css = [...host.querySelectorAll('style')].map(s => s.textContent).join('\n'), out = [];
    for (const sec of body.querySelectorAll('section')) {
      if (!sec.style.width) sec.style.cssText += ';width:595pt;min-height:842pt;padding:72pt'; // no page size in the file: assume A4
      const r = sec.getBoundingClientRect(), W = Math.ceil(r.width), H = Math.ceil(r.height), ph = Math.min(H, parseFloat(getComputedStyle(sec).minHeight) || H);
      const xml = new XMLSerializer().serializeToString(sec), st = new XMLSerializer().serializeToString(el('style', { textContent: css }));
      const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}"><foreignObject width="100%" height="100%"><div xmlns="http://www.w3.org/1999/xhtml">${st}${xml}</div></foreignObject></svg>`;
      const img = new Image(); img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg); await img.decode();
      for (let y = 0; y < H - ph * .03; y += ph) { const c = el('canvas', { width: W * 2.5, height: ph * 2.5 }), x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); x.scale(2.5, 2.5); x.drawImage(img, 0, -y, W, H); out.push(rasterPage(c, W * .75, ph * .75)); }
    }
    if (!out.length) throw new Error('This Word file looks empty.');
    toast('Word layout is approximate here. For an exact copy, save it as a PDF in Word and open that.', 10000);
    return out;
  } finally { host.remove(); }
}

const seen = new IntersectionObserver(es => es.forEach(e => { const p = doc?.pages.find(p => p.el === e.target); if (p) { p.near = e.isIntersecting; if (p.near) draw(p); } }), { root: null, rootMargin: '600px' });
async function draw(p) {
  const s = Math.min(zoom * devicePixelRatio, 5000 / Math.max(p.w, p.h)); if (p.at === s) return; p.at = s;
  const c = el('canvas'); try { await p.render(c, s); } catch (e) { console.error(e); p.at = 0; return toast('A page could not be drawn.'); }
  if (p.at === s) { p.el.querySelector(':scope>canvas')?.remove(); p.el.prepend(c); }
}
let zt; function setZoom(z) { const m = $('main'), k = clamp(z, .25, 5) / zoom, mid = (m.scrollTop + m.clientHeight / 2) * k; zoom *= k; m.style.setProperty('--z', zoom); m.scrollTop = mid - m.clientHeight / 2; $('zoomFit').textContent = Math.round(zoom * 100) + '%'; showPageNo(); clearTimeout(zt); zt = setTimeout(() => doc?.pages.filter(p => p.near).forEach(draw), 150); placeBar(); }
const fit = () => doc && setZoom(Math.min(1.35, ($('main').clientWidth - 56) / Math.max(...doc.pages.map(p => p.w))));
$('zoomIn').onclick = () => setZoom(zoom * 1.2); $('zoomOut').onclick = () => setZoom(zoom / 1.2); $('zoomFit').onclick = fit;

const openDoc = guard(async f => {
  if (!f || (dirty && !confirm('Open a new document? The text you placed on this one will be lost.'))) return;
  toast('Opening ' + f.name, 60000); const d = await readDoc(f);
  if ($('toast').textContent.startsWith('Opening')) $('toast').textContent = '';
  seen.disconnect(); $('pages').replaceChildren(); select(null); items = []; past = []; future = []; now = '[]'; dirty = false; histBtns();
  doc = { ...d, name: f.name.replace(/\.[^.]+$/, '') }; $('docName').textContent = f.name; document.body.classList.remove('start');
  doc.pages.forEach((p, i) => { p.el = el('div', { className: 'page' }); p.el.setAttribute('aria-label', 'Page ' + (i + 1)); p.el.style.setProperty('--w', p.w); p.el.style.setProperty('--h', p.h); $('pages').append(p.el); });
  handCards(); tab(lib.glyphs.length ? 'write' : 'hand'); fill(); fit(); $('main').scrollTop = 0; doc.pages.forEach(p => seen.observe(p.el)); if (lib.glyphs.length) $('text').focus();
});
$('blank').onclick = async () => { const d = await PDFLib.PDFDocument.create(); d.addPage([595.28, 841.89]); openDoc(new File([await d.save()], 'Blank page.pdf', { type: 'application/pdf' })); };
$('open').onclick = $('cardDoc').onclick = () => $('docFile').click();
$('docFile').onchange = e => { openDoc(e.target.files[0]); e.target.value = ''; };
addEventListener('dragover', e => { e.preventDefault(); document.body.classList.add('over'); });
addEventListener('dragleave', e => { if (!e.relatedTarget) document.body.classList.remove('over'); });
addEventListener('drop', e => { // a photo dropped on the handwriting card, tab or dialog is a sample; anything else is a document
  e.preventDefault(); document.body.classList.remove('over'); const f = e.dataTransfer.files[0]; if (f) $('photoDlg').open || e.target.closest?.('#cardHand,aside') ? startPhoto(f) : openDoc(f); });

/* ---------- export ---------- */
const png = c => new Promise(ok => c.toBlob(async b => ok(new Uint8Array(await b.arrayBuffer())), 'image/png'));
async function buildPdf() {
  const { PDFDocument, setGraphicsState, pushGraphicsState, popGraphicsState, concatTransformationMatrix, drawObject } = PDFLib;
  const out = doc.bytes ? await PDFDocument.load(doc.bytes, { updateMetadata: false }) : await PDFDocument.create();
  if (!doc.bytes) for (const p of doc.pages) { const b = await new Promise(ok => p.src.toBlob(ok, 'image/jpeg', .93)), im = await out.embedJpg(await b.arrayBuffer()); out.addPage([p.w, p.h]).drawImage(im, { x: 0, y: 0, width: p.w, height: p.h }); }
  const pages = out.getPages();
  const soak = out.context.obj({ Type: 'ExtGState', BM: 'Multiply' }); // ink darkens the paper instead of covering it
  for (const it of items) {
    if (!it.text.trim()) continue;
    const im = await out.embedPng(await png(it.canvas)), pg = pages[it.page], view = doc.pages[it.page], a = it.rot * Math.PI / 180;
    // corners on screen -> PDF space; the viewport handles page rotation and crop offsets
    const pt = (dx, dy) => { const x = it.x + dx * Math.cos(a) - dy * Math.sin(a), y = it.y + dx * Math.sin(a) + dy * Math.cos(a); return view.vp ? view.vp.convertToPdfPoint(x, y) : [x, view.h - y]; };
    const O = pt(-it.w / 2, it.h / 2), X = pt(it.w / 2, it.h / 2), Y = pt(-it.w / 2, -it.h / 2), name = pg.node.newXObject('Hand', im.ref), gs = pg.node.newExtGState('Soak', soak);
    pg.pushOperators(pushGraphicsState(), setGraphicsState(gs), concatTransformationMatrix(X[0] - O[0], X[1] - O[1], Y[0] - O[0], Y[1] - O[1], O[0], O[1]), drawObject(name), popGraphicsState());
  }
  return out.save();
}
$('save').onclick = guard(async () => {
  const bad = items.find(i => Hand.missing(handOf(i), i.text).length);
  if (bad) { select(bad); bad.el.scrollIntoView({ block: 'center' }); return toast(`This text still needs: ${Hand.missing(lib, bad.text).join(' ')}. Draw those letters or change the text.`, 10000); }
  $('save').disabled = true;
  try { const url = URL.createObjectURL(new Blob([await buildPdf()], { type: 'application/pdf' })); el('a', { href: url, download: doc.name + ' (handwritten).pdf' }).click(); setTimeout(() => URL.revokeObjectURL(url), 60000); dirty = false; toast('Saved to your downloads.'); }
  finally { $('save').disabled = false; }
});

/* ---------- learn letters from a photo ---------- */
let photo, box, model, photoTo; // photoTo: 'new', or nothing for the handwriting in use
const startPhoto = guard(async (f, to) => {
  if (!f) return; photo = await loadImage(f); box = null;
  const c = $('photo'), k = Math.min(1, 1400 / Math.max(photo.width, photo.height)); c.width = photo.width * k; c.height = photo.height * k;
  const x = c.getContext('2d', { willReadFrequently: true }); x.drawImage(photo, 0, 0, c.width, c.height);
  box = Hand.guess(x.getImageData(0, 0, c.width, c.height).data, c.width, c.height) || { x: 0, y: 0, w: 1, h: 1 };
  const known = hands.filter(h => h.glyphs.length); $('saveTo').replaceChildren(...known.map(h => new Option(h.name, h.id)), new Option('A new handwriting', 'new'));
  $('saveTo').value = to === 'new' || !known.includes(lib) ? 'new' : lib.id; $('saveToBox').hidden = !known.length; $('handName').value = ''; $('saveTo').onchange();
  $('says').value = ''; $('readErr').textContent = ''; step(1); drawPhoto(); if (!$('photoDlg').open) $('photoDlg').showModal(); ($('nameBox').hidden ? $('says') : $('handName')).focus({ preventScroll: true });
});
$('saveTo').onchange = () => { $('nameBox').hidden = $('saveTo').value !== 'new'; };
const taken = (name, but) => hands.some(h => h !== but && h.glyphs.length && h.name.toLowerCase() === name.toLowerCase());
const step = n => { $('step1').hidden = n !== 1; $('step2').hidden = n !== 2; document.querySelectorAll('.steps li').forEach((l, i) => i === n - 1 ? l.setAttribute('aria-current', 'step') : l.removeAttribute('aria-current')); };
function drawPhoto() {
  const c = $('photo'), x = c.getContext('2d'), [a, b, w, h] = [box.x * c.width, box.y * c.height, box.w * c.width, box.h * c.height];
  x.drawImage(photo, 0, 0, c.width, c.height); x.fillStyle = 'rgb(24 32 43/.55)'; x.beginPath(); x.rect(0, 0, c.width, c.height); x.rect(a, b, w, h); x.fill('evenodd');
  x.strokeStyle = '#7f97f5'; x.lineWidth = Math.max(3, c.width / 250); x.strokeRect(a, b, w, h);
}
$('photo').onpointerdown = e => {
  const c = $('photo'), at = v => { const r = c.getBoundingClientRect(); return [clamp((v.clientX - r.x) / r.width, 0, 1), clamp((v.clientY - r.y) / r.height, 0, 1)]; }, s = at(e), old = box;
  c.setPointerCapture(e.pointerId);
  c.onpointermove = v => { const p = at(v); box = { x: Math.min(s[0], p[0]), y: Math.min(s[1], p[1]), w: Math.abs(p[0] - s[0]), h: Math.abs(p[1] - s[1]) }; drawPhoto(); };
  c.onlostpointercapture = () => { c.onpointermove = null; if (box.w < .02 || box.h < .01) box = old; drawPhoto(); };
};
$('whole').onclick = () => { box = { x: 0, y: 0, w: 1, h: 1 }; drawPhoto(); };
const askPhoto = to => { photoTo = to; $('photoFile').click(); };
$('addPhoto').onclick = $('cardHand').onclick = () => askPhoto(); document.querySelectorAll('.new-hand').forEach(b => b.onclick = () => askPhoto('new'));
$('photoFile').onchange = e => { startPhoto(e.target.files[0], photoTo); e.target.value = ''; };
$('read').onclick = () => {
  try {
    const name = $('handName').value.trim(); if ($('saveTo').value === 'new') { if (!name) { $('handName').focus(); throw new Error('Give this handwriting a name.'); } if (taken(name)) { $('handName').focus(); throw new Error(`You already have a handwriting called ${name}. Choose another name.`); } }
    const sw = box.w * photo.width, sh = box.h * photo.height, k = clamp(1600 / Math.max(sw, sh), .1, 2);
    const c = el('canvas', { width: Math.round(sw * k), height: Math.round(sh * k) }), x = c.getContext('2d'); x.imageSmoothingQuality = 'high';
    x.drawImage(photo, box.x * photo.width, box.y * photo.height, sw, sh, 0, 0, c.width, c.height);
    model = Hand.analyse(x.getImageData(0, 0, c.width, c.height).data, c.width, c.height, $('says').value);
    $('readErr').textContent = ''; $('review').replaceChildren(...model.words.map(wordView)); step(2);
  } catch (e) { $('readErr').textContent = e.message; }
};
const SHEET = `The quick brown fox jumps over the lazy dog
A B C D E F G H I J K L M
N O P Q R S T U V W X Y Z
0 1 2 3 4 5 6 7 8 9
. , ? ! - / ( ) &`;
$('sheetText').textContent = SHEET; $('useSheet').onclick = () => { $('says').value = SHEET; };
const PAL = [[196, 36, 28], [31, 63, 191], [10, 120, 62], [178, 88, 0]];
function wordView(wd) {
  const s = Math.min(1, 760 / wd.w), c = el('canvas', { width: wd.w, height: wd.h }), labs = el('div', { className: 'labs' }), inkBox = el('div', { className: 'ink' }, c), v = el('div', { className: 'word' }, inkBox), chars = [...wd.text];
  c.style.width = wd.w * s + 'px';
  const cuts = chars.slice(1).map((_, i) => { const b = el('button', { className: 'cut' }); b.setAttribute('role', 'slider'); b.setAttribute('aria-label', `Line between ${chars[i]} and ${chars[i + 1]}`); b.style.height = wd.h * s + 'px';
    const set = x => { wd.cuts[i + 1] = Math.round(clamp(x, wd.cuts[i] + 3, wd.cuts[i + 2] - 3)); show(); };
    b.onpointerdown = e => { b.setPointerCapture(e.pointerId); b.onpointermove = m => set((m.clientX - c.getBoundingClientRect().x) / s); b.onlostpointercapture = () => b.onpointermove = null; };
    b.onkeydown = e => { const d = { ArrowLeft: -2, ArrowRight: 2 }[e.key]; if (d) { e.preventDefault(); set(wd.cuts[i + 1] + d); } };
    return b; });
  const show = () => {
    const own = Hand.owners(wd), x = c.getContext('2d'), d = x.createImageData(wd.w, wd.h);
    for (let i = 0; i < own.length; i++) if (own[i] >= 0) d.data.set([...PAL[own[i] % 4], wd.a[i] * 255], i * 4);
    x.putImageData(d, 0, 0);
    cuts.forEach((b, i) => { b.style.left = wd.cuts[i + 1] * s + 'px'; b.setAttribute('aria-valuenow', wd.cuts[i + 1]); b.setAttribute('aria-valuemin', 0); b.setAttribute('aria-valuemax', wd.w); });
    labs.replaceChildren(...chars.map((ch, i) => { const l = el('span', { className: 'lab', textContent: ch }); l.style.left = (wd.cuts[i] + wd.cuts[i + 1]) / 2 * s + 'px'; l.style.color = `rgb(${PAL[i % 4]})`; return l; }));
  };
  const skip = el('button', { className: 'link', textContent: 'Skip this word' }); skip.onclick = () => { wd.skip = !wd.skip; v.classList.toggle('skip', wd.skip); skip.textContent = wd.skip ? 'Use this word' : 'Skip this word'; };
  inkBox.append(...cuts); v.append(labs, skip); show(); return v;
}
$('back').onclick = () => step(1);
$('keep').onclick = guard(async () => {
  const words = model.words.filter(w => !w.skip); if (!words.length) return toast('Every word is skipped, so there is nothing to save.');
  const got = Hand.letters({ ...model, words });
  let to = hands.find(h => h.id === $('saveTo').value); if (!to) hands.push(to = newHand($('handName').value.trim()));
  to.glyphs.push(...got.glyphs); to.whole.push(...got.whole); to.space = got.space || to.space;
  hands = hands.filter(h => h.glyphs.length); // drops the empty one a first photo replaces
  draft.hand = to.id; if (sel && handOf(sel) !== to) select(null); lib = to;
  $('photoDlg').close(); libChanged(); if (doc) tab('write'); toast(`Saved ${got.glyphs.length} letter samples to ${to.name}. Every other character was made to match them.`); await saveLib();
});
document.querySelectorAll('[data-close]').forEach(b => b.onclick = () => b.closest('dialog').close());

/* ---------- letter grid and drawing pad ---------- */
const GROUPS = { 'Small letters': 'abcdefghijklmnopqrstuvwxyz', Capitals: 'ABCDEFGHIJKLMNOPQRSTUVWXYZ', Numbers: '0123456789', 'Signs and symbols': Hand.all.filter(c => !/[a-zA-Z0-9]/.test(c)).join('') };
const demo = { glyphs: [], whole: [], space: 1.1 }; Hand.complete(demo); // a stand-in hand until the person adds their own
const anyLib = () => lib.glyphs.length ? lib : demo;
const thumb = (g, unit = 13) => { const c = stamp(g, '#141b36'); c.style.height = g.h / g.xh * unit + 'px'; return c; }; // all letters at one scale
function handCards() { // each name written in its own hand. ponytail: works out every handwriting at once, about 0.2 s each; do it on view if people keep dozens
  if (document.body.classList.contains('start')) return;
  document.querySelectorAll('[data-field=hand]').forEach(g => g.replaceChildren(...hands.filter(h => h.glyphs.length || hands.length > 1).map(h => { filled(h); const t = h.name.length > 12 || Hand.missing(h, h.name).length ? 'hello' : h.name;
    const b = el('button', { title: h.name }, el('i', {}, h.glyphs.length ? render({ ...draft, text: t, size: 20, seed: 11, wobble: 1, pen: 'ball', tip: 0, join: 0, color: '#141b36' }, h).canvas : 'Empty'), el('span', { textContent: h.name })); b.setAttribute('role', 'radio'); b.dataset.v = h.id; return b; })));
}
function libChanged() { // the letters of the handwriting in use changed
  lib.made = null; filled(lib); showHand(); handCards(); items.forEach(paint); fill();
}
function showHand() {
  libN++;
  const known = Object.values(GROUPS).join(''), extra = [...new Set(lib.glyphs.map(g => g.ch))].filter(c => !known.includes(c)).join('');
  let real = 0, total = 0; $('letters').replaceChildren(...Object.entries({ ...GROUPS, ...(extra && { Other: extra }) }).map(([name, set]) => {
    const cells = [...set].map(ch => { const { list, made, k } = Hand.variants(lib, ch), has = list.length > 0; total++; if (has && !made) real++;
      const b = el('button', { className: !has ? '' : made ? 'has made' : 'has', title: !has ? `Draw ${ch}` : made ? `${ch}: made to match. Draw a real one` : `${ch}: real sample. See samples or draw another`, onclick: () => openLetter(ch) }, has ? thumb(list[0], 13 * k) : ch); b.setAttribute('aria-label', `${ch}, ${!has ? 'missing' : made ? 'made to match' : 'real sample'}`); return b; });
    return el('div', { className: 'lets' }, el('h2', {}, name), el('div', {}, ...cells)); }));
  const any = lib.glyphs.length > 0, all = hands.filter(h => h.glyphs.length).length;
  $('handsBox').hidden = !all; $('rename').value = lib.name;
  $('libHint').textContent = any ? 'Choose any letter to see it or draw your own version.' : 'Photograph a few lines you wrote on plain paper. The app learns how you write, then makes every other letter, number and sign to match.';
  $('nReal').textContent = real; $('nMade').textContent = total - real;
  $('sheet').open = !any; for (const id of ['wipe', 'legend', 'specimen', 'remake']) $(id).hidden = !any;
  if (any) $('specimen').replaceChildren(render({ ...draft, text: 'The quick brown fox\njumps over 13 lazy dogs!', size: 20, gap: 3, join: 0, pen: 'ball', tip: 0, color: '#1d2f8a', seed: 5 }, lib).canvas);
  $('cardHandT').textContent = all > 1 ? `${all} handwritings are ready` : all ? 'Your handwriting is ready' : 'Add your handwriting'; $('cardHandS').textContent = all ? 'Add another photo, or someone else’s writing.' : 'One photo of a few written lines is enough.';
  if (document.body.classList.contains('start')) hero();
}
function hero() { // the start screen writes itself, in the person's own hand once it is known
  const show = (host, text, size, seed, delay, tip = 0) => { const c = render({ ...draft, text, size, seed, wobble: 1, pen: 'ball', tip, color: '#1d2f8a' }, anyLib()); c.canvas.style.cssText = `width:${c.w}px`; host.querySelector('canvas')?.remove(); host.append(c.canvas); move(c.canvas, { clipPath: ['inset(0 100% 0 0)', 'inset(0 0% 0 0)'] }, { duration: clamp(text.length * .045, .3, 1.2), delay }); };
  show($('own'), 'your own handwriting', 46, 24, .1, .7);
  document.querySelectorAll('[data-write]').forEach((d, i) => show(d, d.dataset.write === 'date' ? today() : d.dataset.write, 21, 40 + i, .9 + i * .55));
}
$('remake').onclick = () => { lib.seed = newSeed() % 9999; libChanged(); saveLib(); toast('Made-to-match letters drawn again. The real ones did not change.'); };
$('rename').onchange = () => { // Enter or leaving the box
  const name = $('rename').value.trim(); if (!name || taken(name, lib)) { $('rename').value = lib.name; return toast(name ? `You already have a handwriting called ${name}.` : 'A handwriting needs a name.'); }
  lib.name = $('rename').value = name; handCards(); fill(); saveLib();
};
$('wipe').onclick = () => {
  const gone = lib, used = items.filter(i => handOf(i) === gone), next = hands.find(h => h !== gone) || newHand('Mine');
  if (!confirm(`Delete the handwriting “${gone.name}” and all its letters? You would need to add its photos again.` + (used.length ? `\n\n${used.length} placed text${used.length > 1 ? 's use' : ' uses'} it and will ${next.glyphs.length ? `change to “${next.name}”` : 'be removed'}.` : ''))) return;
  hands = hands.filter(h => h !== gone); if (!hands.length) hands = [next]; draft.hand = next.id; select(null);
  if (next.glyphs.length) used.forEach(i => i.hand = next.id); else { used.forEach(i => i.el.remove()); items = items.filter(i => !used.includes(i)); }
  lib = next; libChanged(); past = []; future = []; now = JSON.stringify(items.map(plain)); histBtns(); thumbs(); saveLib(); // undo cannot bring a deleted handwriting back
};

const pad = $('pad'), px = pad.getContext('2d', { willReadFrequently: true }), BASE = 400, XH = 180; let ink = [], padCh;
function drawPad(guides = true) {
  px.clearRect(0, 0, 600, 600); px.lineCap = px.lineJoin = 'round';
  if (guides) { px.strokeStyle = '#b4c0f0'; px.lineWidth = 2; for (const y of [BASE, BASE - XH]) { px.beginPath(); px.moveTo(0, y); px.lineTo(600, y); px.stroke(); } }
  px.strokeStyle = '#161c2b';
  for (const s of ink) { let w = 34; // a quick stroke is a thinner one, as with a real pen
    s.forEach((p, i) => { const q = s[i - 1] || [p[0] - .1, p[1], p[2] - 16], v = Math.hypot(p[0] - q[0], p[1] - q[1]) / Math.max(4, p[2] - q[2]); w += (clamp(38 - v * 5, 22, 38) - w) * .25;
      px.lineWidth = w; px.beginPath(); px.moveTo(q[0], q[1]); px.lineTo(p[0], p[1]); px.stroke(); }); }
}
pad.onpointerdown = e => { const at = v => { const r = pad.getBoundingClientRect(); return [(v.clientX - r.x) / r.width * 600, (v.clientY - r.y) / r.height * 600, v.timeStamp]; }, s = [at(e)]; ink.push(s); pad.setPointerCapture(e.pointerId); drawPad();
  pad.onpointermove = v => { const c = v.getCoalescedEvents?.() || []; for (const u of c.length ? c : [v]) s.push(at(u)); drawPad(); }; pad.onlostpointercapture = () => pad.onpointermove = null; };
$('padClear').onclick = () => { ink = []; drawPad(); };
function openLetter(ch) {
  padCh = ch; ink = []; drawPad(); $('lt').textContent = /[a-z]/i.test(ch) ? `Letter ${ch}` : `Character ${ch}`;
  const own = lib.glyphs.filter(g => g.ch === ch), made = own.length ? [] : Hand.variants(lib, ch).list;
  $('varsT').textContent = own.length ? 'Real samples' : made.length ? 'Made to match the real letters. Draw below to replace it.' : 'No sample yet.';
  $('vars').replaceChildren(...made.map(g => el('div', {}, thumb(g, 22))), ...lib.glyphs.filter(g => g.ch === ch).map(g => el('div', {}, thumb(g, 22), el('button', { className: 'link danger', textContent: 'Remove', onclick: () => { lib.glyphs = lib.glyphs.filter(o => o !== g); libChanged(); saveLib(); openLetter(ch); } }))));
  if (!$('letterDlg').open) $('letterDlg').showModal();
}
$('padSave').onclick = guard(async () => {
  if (!ink.length) return toast('Draw the letter first.');
  drawPad(false); const d = px.getImageData(0, 0, 600, 600).data; let x0 = 600, x1 = 0, y0 = 600, y1 = 0;
  for (let i = 0; i < 360000; i++) if (d[i * 4 + 3]) { const x = i % 600, y = i / 600 | 0; x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
  // store at the same scale as a photo sample, about 60 px per small letter
  const f = 3, w = Math.ceil((x1 - x0 + 1) / f), h = Math.ceil((y1 - y0 + 1) / f), a = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { let s = 0; for (let j = 0; j < f; j++) for (let i = 0; i < f; i++) { const X = x0 + x * f + i, Y = y0 + y * f + j; if (X < 600 && Y < 600) s += d[(Y * 600 + X) * 4 + 3]; } a[y * w + x] = s / (f * f); }
  lib.glyphs.push({ ch: padCh, drawn: true, q: 0, w, h, a, base: (BASE - y0) / f, xh: XH / f, lb: XH / f * .1, adv: w + XH / f * .2 });
  $('letterDlg').close(); libChanged(); await saveLib();
});

loadLib().then(libChanged);
