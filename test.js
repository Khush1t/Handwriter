// Self-check: node test.js. Draws block "letters" on a shaded page and checks they come back out.
const assert = require('assert'), Hand = require('./hand.js');
const w = 700, h = 300, px = new Uint8ClampedArray(w * h * 4);
for (let i = 0; i < w * h; i++) px.set([200 - i % w * .1, 195 - i % w * .1, 190, 255], i * 4); // uneven light
const rect = (x, y, W, H) => { for (let j = y; j < y + H; j++) for (let i = x; i < x + W; i++) px.set([25, 25, 30, 255], (j * w + i) * 4); };
const u = x => { rect(x, 60, 6, 40); rect(x + 30, 60, 6, 40); rect(x, 94, 36, 6); };
const l = (x, y = 30) => rect(x, y, 6, 70);
u(60); l(110); u(130); rect(96, 94, 20, 6); // "ulu", first two joined
l(260); u(280);                             // "lu"
[60, 110].forEach(x => { rect(x, 200, 6, 40); rect(x + 30, 200, 6, 40); rect(x, 234, 36, 6); }); // "uu"
for (let y = 5; y < 290; y++) if (y % 40 < 30) px.set([150, 147, 143, 255], (y * w + 12) * 4), px.set([150, 147, 143, 255], (y * w + 13) * 4); // faint paper edge
const m = Hand.analyse(px, w, h, 'ulu lu\nuu');
assert.deepEqual(m.words.map(x => [x.text, x.line]), [['ulu', 0], ['lu', 0], ['uu', 1]]);
const lib = Hand.letters(m);
assert.equal(lib.glyphs.map(g => g.ch).join(''), 'ululuuu');
for (const g of lib.glyphs) {
  assert(Math.abs(g.xh - 40) < 4, 'x-height ' + g.xh);
  assert(Math.abs(g.base - (g.h - 3)) < 4, 'sits on the line');
  if (g.ch === 'l') assert(g.w < 32 && g.h > 65, `l is ${g.w}x${g.h}`);
}
assert.deepEqual(Hand.missing(lib, 'full U'), ['f']); // U is borrowed from u
const a = Hand.layout(lib, 'ull\nx', { seed: 3 }), b = Hand.layout(lib, 'ull\nx', { seed: 3 });
assert.deepEqual(a, b, 'same seed, same writing');
assert.equal(a.items.filter(i => i.missing).length, 1);
assert.throws(() => Hand.analyse(px, w, h, 'one two three four five six seven'), /separate words/);
assert.throws(() => Hand.analyse(px, w, h, ' '), /Type what/);
// human look: repeated letters never match, letters do not sit on a ruler line, same seed redraws the same thing
const many = Hand.layout(lib, 'ulu ulu ulu ulu', { seed: 5 }).items, ys = many.map(i => i.y);
assert(Math.max(...ys) - Math.min(...ys) > .05, 'baseline wanders');
const g0 = lib.glyphs[0], v1 = Hand.vary(g0, 1).a, v2 = Hand.vary(g0, 2).a;
assert.deepEqual(v1, Hand.vary(g0, 1).a); assert(v1.some((v, i) => Math.abs(v - v2[i]) > 100), 'renditions differ');
const sum = a => a.reduce((x, y) => x + y, 0); assert(sum(Hand.vary(g0, 1, { tip: 1 }).a) > sum(Hand.vary(g0, 1, { tip: -1 }).a), 'bold is heavier');
// the gaps are filled for every key on the keyboard, in this hand's own stroke width, without touching real letters
const st = Hand.complete(lib), keys = Array.from({ length: 94 }, (_, i) => String.fromCharCode(33 + i)).join('');
assert.deepEqual(Hand.missing(lib, keys + '₹€£“”‘’–…'), []); assert(!lib.made.some(g => g.ch === 'u'), 'real letters stay');
assert(Math.abs(st.sw - 6 / 40) < .06, 'stroke width ' + st.sw); for (const g of lib.made) assert(g.a.some(v => v > 200) && g.adv > 0 && isFinite(g.base), g.ch);
// joined writing: a word is one glyph whose ink hangs together, for every small letter after every other
const parts = (g, min = 150) => { const seen = new Uint8Array(g.a.length); let n = 0; for (let i = 0; i < seen.length; i++) if (g.a[i] > 100 && !seen[i]) { const st = [i]; seen[i] = 1; let c = 0; while (st.length) { const p = st.pop(); c++; for (const q of [p - 1, p + 1, p - g.w, p + g.w]) if (g.a[q] > 100 && !seen[q]) { seen[q] = 1; st.push(q); } } if (c > min) n++; } return n; };
for (const a of 'abcdefghijklmnopqrstuvwxyz') { const w = [...'abcdefghklmnopqrstuvwxyz'].map(b => a + b).join('').replace(/[ij]/g, 'u').slice(0, 24), it = Hand.layout(lib, w, { seed: 9, join: true }).items; assert.equal(it.length, 1); if (st.loop || !/[gjy]/.test(w)) assert.equal(parts(it[0].g), 1, w + ' breaks'); }
assert.equal(Hand.layout(lib, 'ABC 12 no!', { seed: 1, join: true }).items.length, 7); // capitals and figures stay apart
// tracing: draw a letter from known pen strokes, and the traced path must come back along the same line
const src = Hand.complete({ glyphs: [], whole: [], space: 1 }) && (() => { const l = { glyphs: [], whole: [], space: 1 }; Hand.complete(l); return l.made; })();
for (const ch of 'aehnrtuy') { const g = { ...src.find(g => g.ch === ch) }, t = Hand.trace(g); assert(t && t.score < .5, ch + ' traced badly: ' + t?.score); }
const mine = { glyphs: src.filter(g => 'aehnrtuy'.includes(g.ch)).map(g => ({ ...g })), whole: [], space: 1 }; Hand.complete(mine);
const hw = Hand.layout(mine, 'hunter', { seed: 2, join: true }).items; assert.equal(hw.length, 1); assert(hw[0].g.w > 3 * 56, 'letters do not pile up');
// no letter looks heavier than its neighbours, yet inside a letter the line breathes the way a pressed pen does
const widths = (pen, text, join) => Hand.layout(mine, text, { seed: 6, join }).items.map(i => { const V = Hand.vary(i.g, i.v, { pen, pw: i.pw, wobble: 0 }), out = [], at = (x, y) => (V.a[y * V.w + x] || 0) > 90;
  for (const run of Hand.line(i.g)) for (let k = 6; k < run.length - 6; k += 4) { let x = Math.round(run[k][0] + V.P), y = Math.round(run[k][1] + V.P), m = 99; for (const [dx, dy] of [[1, 0], [0, 1], [.707, .707], [.707, -.707]]) { let n = 0; for (const s of [-1, 1]) for (let t = .5; t < 60 && at(Math.round(x + s * t * dx), Math.round(y + s * t * dy)); t += .5) n += .5; m = Math.min(m, n); } if (m < 99) out.push(m * Math.sqrt(i.s * i.sy)); } return out.sort((a, b) => a - b); }).filter(w => w.length > 5);
const mid = w => w[w.length >> 1], heft = widths('ball', 'hunter tray heat rut', false).map(mid).sort((a, b) => a - b), lively = w => w[w.length * .7 | 0] / w[w.length * .1 | 0];
assert(heft.at(-1) / heft[0] < 1.3, 'uneven letters ' + heft); for (const join of [false, true]) { const l = widths('ball', 'hunter tray heat rut', join).map(lively).sort((a, b) => a - b); assert(mid(l) > 1.05 && mid(l) < 1.7, 'line too flat or too blotchy ' + mid(l)); }
// dots survive being thinned to a pen line, whatever size the photo is
for (const d of [4, 6, 7, 8, 9, 11, 12, 15]) { const n = d + 6, dot = { ch: '.', w: n, h: n, base: n, xh: 50, a: new Uint8Array(n * n).map((_, i) => Math.hypot(i % n + .5 - n / 2, (i / n | 0) + .5 - n / 2) < d / 2 ? 255 : 0) }; assert.equal(Hand.line(dot).length, 1, 'dot ' + d); }
for (const ch of 'ij!?:;.') for (const g of src.filter(g => g.ch === ch)) assert.equal(parts({ ...g, a: Hand.vary({ ...g }, 1, { wobble: 0 }).a, w: Hand.vary({ ...g }, 1, { wobble: 0 }).w }, 20), parts(g, 20), ch + ' lost its dot');
for (const pen of Hand.pens) assert(Hand.vary(mine.glyphs[0], 1, { pen }).a.some(v => v > 100), pen);
const eye = src.find(g => g.ch === 'e'), again = { ...eye }; assert(Hand.line(again).length <= 3, 'thinning leaves no whiskers'); // copy has no line of its own, so it is thinned from the ink
console.log('ok');
