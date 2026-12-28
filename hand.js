/* Handwriting engine: photo pixels + known text -> letters -> new text. No DOM in here. */
const Hand = (() => {
  const { FORMS: F, CURSIVE: C, PLAIN: SP, ALSO: ALT, TAILS: TAIL } = typeof module !== 'undefined' ? require('./forms.js') : { FORMS, CURSIVE, PLAIN, ALSO, TAILS };
  const DESC = 'gjpqy,;', XH = 'acemnorsuvwxz', NOBASE = DESC + `Q'"-*^~`;
  const SAME_SHAPE = 'cosuvwxz'; // capitals that are just a bigger lowercase
  const WIDTH = { i: .5, j: .6, l: .45, t: .85, f: .8, r: .8, s: .8, I: .5, '1': .5, m: 1.7, w: 1.5, M: 1.8, W: 1.9,
    '.': .3, ',': .35, "'": .3, ':': .3, ';': .35, '!': .35, '-': .7 };
  const width = c => WIDTH[c] || (/[A-Z&@%]/.test(c) ? 1.35 : 1);
  const median = a => a.length ? [...a].sort((x, y) => x - y)[a.length >> 1] : 0;
  // what phones and Macs type by themselves -> what a pen writes
  const plainText = t => t.replace(/[\u2018\u2019\u201A]/g, "'").replace(/[\u201C\u201D\u201E]/g, '"').replace(/[\u2010-\u2015\u2212]/g, '-').replace(/\u2026/g, '...').replace(/\u00A0/g, ' ');
  const words = t => t.trim().split(/\s+/).filter(Boolean);

  function rng(seed) { // mulberry32
    return () => { seed = seed + 0x6D2B79F5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed);
      t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
  }

  // RGBA -> ink opacity 0..1, with shadows and paper tint divided out
  function inkMap(rgba, w, h) {
    const L = new Float32Array(w * h), r = Math.max(12, Math.round(Math.max(w, h) / 30));
    for (let i = 0; i < L.length; i++) L[i] = .4 * rgba[i * 4] + .45 * rgba[i * 4 + 1] + .15 * rgba[i * 4 + 2] + 1;
    const boxMean = keep => {
      const S = new Float64Array((w + 1) * (h + 1)), N = new Float64Array((w + 1) * (h + 1));
      for (let y = 0; y < h; y++) for (let x = 0, s = 0, n = 0; x < w; x++) {
        const i = y * w + x, j = (y + 1) * (w + 1) + x + 1;
        if (keep(i)) { s += L[i]; n++; }
        S[j] = S[j - w - 1] + s; N[j] = N[j - w - 1] + n;
      }
      const out = new Float32Array(w * h);
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
        const a = Math.max(0, y - r) * (w + 1), b = Math.min(h, y + r + 1) * (w + 1), c = Math.max(0, x - r), d = Math.min(w, x + r + 1);
        const n = N[b + d] - N[a + d] - N[b + c] + N[a + c];
        out[y * w + x] = n ? (S[b + d] - S[a + d] - S[b + c] + S[a + c]) / n : L[y * w + x];
      }
      return out;
    };
    const m = boxMean(() => true), bg = boxMean(i => L[i] > m[i] * .95);
    const ink = new Float32Array(w * h), hist = new Float64Array(256);
    for (let i = 0; i < ink.length; i++) { ink[i] = Math.max(0, 1 - L[i] / bg[i]); if (ink[i] > .04) hist[Math.min(255, ink[i] * 256 | 0)]++; }
    // Otsu threshold between paper noise and pen
    let tot = 0, sum = 0; hist.forEach((n, i) => { tot += n; sum += n * i; });
    let w0 = 0, s0 = 0, best = -1, T = 64;
    for (let i = 0; i < 256; i++) {
      w0 += hist[i]; s0 += i * hist[i];
      if (!w0 || w0 === tot) continue;
      const v = w0 * (tot - w0) * (s0 / w0 - (sum - s0) / (tot - w0)) ** 2;
      if (v > best) { best = v; T = i; }
    }
    const t = Math.max(.1, T / 256);
    for (let i = 0; i < ink.length; i++) { const v = Math.min(1, Math.max(0, (ink[i] - .55 * t) / (.9 * t))); ink[i] = v * v * (3 - 2 * v); }
    return ink;
  }

  // Straighten a sloping line by sliding columns up or down
  function slope(a, w, h) {
    const pts = [];
    for (let i = 0; i < a.length; i += 3) if (a[i] > .5) pts.push(i % w - w / 2, i / w | 0);
    let best = -1, k = 0;
    for (let d = -10; d <= 10; d += .25) {
      const s = Math.tan(d * Math.PI / 180), H = new Float64Array(3 * h + w);
      for (let i = 0; i < pts.length; i += 2) H[Math.round(pts[i + 1] - pts[i] * s) + h + (w >> 1)]++;
      let v = 0; for (const n of H) v += n * n;
      if (v > best) { best = v; k = s; }
    }
    return k;
  }
  function unslope(a, w, h, k) {
    const out = new Float32Array(a.length);
    for (let x = 0; x < w; x++) {
      const o = (x - w / 2) * k, f = Math.floor(o), u = o - f;
      for (let y = 0; y < h; y++) {
        const p = y + f, A = p >= 0 && p < h ? a[p * w + x] : 0, B = p + 1 >= 0 && p + 1 < h ? a[(p + 1) * w + x] : 0;
        out[y * w + x] = A * (1 - u) + B * u;
      }
    }
    return out;
  }

  function components(a, w, h, th = .5) {
    const lab = new Int32Array(w * h), list = [null], st = [];
    for (let s = 0; s < a.length; s++) {
      if (a[s] <= th || lab[s]) continue;
      const id = list.length, c = { id, n: 0, x0: w, x1: 0, y0: h, y1: 0, sy: 0, m: 0 };
      lab[s] = id; st.push(s);
      while (st.length) {
        const p = st.pop(), x = p % w, y = p / w | 0;
        c.n++; c.m += a[p]; c.sy += y; c.x0 = Math.min(c.x0, x); c.x1 = Math.max(c.x1, x); c.y0 = Math.min(c.y0, y); c.y1 = Math.max(c.y1, y);
        for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
          const X = x + dx, Y = y + dy, q = Y * w + X;
          if (X >= 0 && X < w && Y >= 0 && Y < h && !lab[q] && a[q] > th) { lab[q] = id; st.push(q); }
        }
      }
      list.push(c);
    }
    return { lab, list };
  }

  // Paper edges and shadows are fainter than pen. Keep a faint mark only when it lines up with a real stroke (the dot of an i).
  const penOnly = cs => { const strong = cs.filter(c => c.m > .78 * c.n); return cs.filter(c => c.m > .78 * c.n || strong.some(s => { const t = 2 * (c.x1 - c.x0 + 1); return c.x0 - t <= s.x1 && c.x1 + t >= s.x0; })); };

  /* Find lines, words and letters. `text` is what the photo says; that is what makes this reliable without OCR. */
  function analyse(rgba, w, h, text) {
    const typed = text.split('\n').map(words).filter(l => l.length);
    if (!typed.length) throw new Error('Type what the photo says first.');
    const raw = inkMap(rgba, w, h), k = slope(raw, w, h), a = unslope(raw, w, h, k), { lab, list } = components(a, w, h);

    // stroke width ~ 2 * area / outline
    let area = 0, edge = 0;
    for (let i = w; i < a.length - w; i++) if (a[i] > .5) { area++; if (a[i - 1] <= .5 || a[i + 1] <= .5 || a[i - w] <= .5 || a[i + w] <= .5) edge++; }
    const sw = Math.max(1.5, 2 * area / (edge || 1));
    const comps = penOnly(list.slice(1).filter(c => c.n >= .45 * sw * sw &&
      !((c.x0 < 2 || c.y0 < 2 || c.x1 > w - 3 || c.y1 > h - 3) && (c.x1 - c.x0 > w * .3 || c.y1 - c.y0 > h * .3)))); // and nothing long that runs off the box
    if (!comps.length) throw new Error('No writing found in the box. Try a clearer photo or adjust the box.');

    // lines
    const top = Math.min(...comps.map(c => c.y0)), H = Math.max(...comps.map(c => c.y1)) - top + 1;
    const ok = new Uint8Array(list.length); comps.forEach(c => ok[c.id] = 1);
    const prof = new Float64Array(H); for (let i = 0; i < a.length; i++) if (ok[lab[i]] && lab[i]) prof[(i / w | 0) - top] += a[i];
    const smooth = r => prof.map((_, y) => { let s = 0; for (let d = -r; d <= r; d++) s += prof[y + d] || 0; return s; });
    const peaks = (p, n, gap) => { const got = [], q = p.slice();
      while (got.length < n) { let b = 0; for (let i = 1; i < H; i++) if (q[i] > q[b]) b = i; if (q[b] <= 0) break;
        got.push(b); for (let i = Math.max(0, b - gap | 0); i < Math.min(H, b + gap); i++) q[i] = 0; }
      return got.sort((x, y) => x - y); };
    let nLines = typed.length;
    if (nLines === 1) { const p = smooth(Math.round(sw * 1.5)), m = Math.max(...p); let on = false; nLines = 0;
      for (const v of p) { if (!on && v > m * .45) { nLines++; on = true; } else if (on && v < m * .15) on = false; } }
    const total = typed.flat().length; nLines = Math.min(nLines, total);
    const centre = peaks(smooth(Math.max(1, Math.round(H / nLines / 10))), nLines, H / nLines * .5);
    const lines = centre.map(() => []);
    for (const c of comps) { const y = c.sy / c.n - top; let b = 0; centre.forEach((p, i) => { if (Math.abs(p - y) < Math.abs(centre[b] - y)) b = i; }); lines[b].push(c); }

    // words: the widest gaps are the spaces, and we know how many spaces there are
    const runs = lines.map(cs => { const r = [];
      for (const c of cs.sort((p, q) => p.x0 - q.x0)) { const l = r[r.length - 1];
        if (l && c.x0 <= l.x1 + 1) { l.x1 = Math.max(l.x1, c.x1); l.cs.push(c); } else r.push({ x0: c.x0, x1: c.x1, cs: [c] }); }
      return r; });
    const gaps = runs.map((r, li) => r.slice(1).map((q, i) => ({ li, i: i + 1, g: q.x0 - r[i].x1 })));
    const pick = (g, n) => [...g].sort((x, y) => y.g - x.g).slice(0, n);
    const sameLines = typed.length === lines.length;
    const splits = sameLines ? gaps.flatMap((g, i) => pick(g, typed[i].length - 1)) : pick(gaps.flat(), total - lines.length);
    const found = [];
    runs.forEach((r, li) => { let cur = null;
      r.forEach((q, i) => { if (!cur || splits.some(s => s.li === li && s.i === i)) found.push(cur = { li, x0: q.x0, x1: q.x1, cs: [] }); cur.x1 = q.x1; cur.cs.push(...q.cs); }); });
    if (found.length !== total) throw new Error(`Found ${found.length} separate words but you typed ${total}. Check the text matches the photo line by line, and that the box covers only the writing.`);

    // give soft edge pixels to the stroke beside them
    for (let k = 0; k < 2; k++) { const src = lab.slice();
      for (let i = w + 1; i < a.length - w - 1; i++) if (!src[i] && a[i] > .02) lab[i] = src[i - 1] || src[i + 1] || src[i - w] || src[i + w] || 0; }

    const flat = typed.flat();
    // the writing line, judged from words without tails; ink below it is a tail
    const tail = new RegExp(`[${DESC}]`), floors = lines.map((_, li) => median(found.map((f, i) => f.li === li && !tail.test(flat[i]) ? Math.max(...f.cs.map(c => c.y1)) + 1 : 0).filter(Boolean)) || Infinity);
    const out = found.map((f, i) => {
      const P = 3, x0 = Math.max(0, f.x0 - P), y0 = Math.max(0, Math.min(...f.cs.map(c => c.y0)) - P);
      const W = Math.min(w, f.x1 + P + 1) - x0, Hh = Math.min(h, Math.max(...f.cs.map(c => c.y1)) + P + 1) - y0;
      const mine = new Set(f.cs.map(c => c.id)), A = new Float32Array(W * Hh);
      for (let y = 0; y < Hh; y++) for (let x = 0; x < W; x++) { const p = (y + y0) * w + x + x0; if (mine.has(lab[p])) A[y * W + x] = a[p]; }
      const word = { text: flat[i], floor: Math.min(Hh, Math.max(1, floors[f.li] - y0)), line: f.li, x: x0, y: y0, w: W, h: Hh, a: A, sw };
      word.seams = seams(word); word.cuts = autoCuts(word); return word;
    });
    return { words: out, sw, space: median(splits.map(s => s.g)) };
  }

  // For every column, the least-inky top-to-bottom path near it. Lets a cut slip around a y's tail.
  function seams({ a, w, h, sw, floor }) {
    const R = Math.max(3, Math.round(sw * 3)), B = 2 * R + 1, cost = new Float32Array(w), left = new Float64Array(w + 1), path = [];
    const row = new Float64Array((w + 1) * h); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) row[y * (w + 1) + x + 1] = row[y * (w + 1) + x] + a[y * w + x];
    const drift = .1 / R; // per row: going round a tail is cheap, sliding a whole cut sideways is not
    for (let c = 0; c < w; c++) {
      let prev = new Float32Array(B); const from = new Int8Array(B * h);
      for (let y = 0; y < h; y++) { const cur = new Float32Array(B);
        for (let b = 0; b < B; b++) { const x = c + b - R; let m = prev[b], d = 0;
          if (b && prev[b - 1] + .02 < m) { m = prev[b - 1] + .02; d = -1; } if (b < B - 1 && prev[b + 1] + .02 < m) { m = prev[b + 1] + .02; d = 1; }
          from[y * B + b] = d; cur[b] = m + (x < 0 || x >= w ? 0 : a[y * w + x]) + Math.abs(b - R) * drift; }
        prev = cur; }
      let b = 0; for (let i = 1; i < B; i++) if (prev[i] < prev[b]) b = i;
      cost[c] = prev[b]; const p = new Int16Array(h);
      for (let y = h - 1; y >= 0; y--) { p[y] = c + b - R; b += from[y * B + b]; }
      path[c] = p; for (let y = 0; y < floor; y++) left[c] += row[y * (w + 1) + Math.max(0, Math.min(w, p[y]))]; // ink to the left of this cut
    }
    left[0] = 0; for (let y = 0; y < floor; y++) left[w] += row[y * (w + 1) + w];
    return { cost, path, left };
  }

  // Choose the cuts that cross the least ink while keeping each letter a believable width
  function autoCuts({ text, w, h, sw, floor, seams: { cost, left } }) {
    const n = text.length, ex = [...text].map(width), unit = w / ex.reduce((s, v) => s + v, 0);
        const exInk = [...text].map((c, i) => ex[i] * (floor === h && 'gjy'.includes(c) ? 1.4 : 1)), inkUnit = left[w] / exInk.reduce((s, v) => s + v, 0); // tails carry extra ink
    let prev = new Float64Array(w + 1).fill(Infinity); prev[0] = 0; const back = [];
    for (let i = 0; i < n; i++) {
      const cur = new Float64Array(w + 1).fill(Infinity), bk = new Int32Array(w + 1), e = ex[i] * unit;
      for (let x = i === n - 1 ? w : 1; x <= w; x++) {
        const lo = Math.max(0, Math.floor(x - e * 2.4)), hi = Math.floor(x - e * .35);
        for (let p = lo; p <= hi; p++) { const v = prev[p] + 1.2 * Math.log((x - p) / e) ** 2 + .5 * Math.log((Math.max(0, left[x] - left[p]) + 1) / (exInk[i] * inkUnit)) ** 2; if (v < cur[x]) { cur[x] = v; bk[x] = p; } }
        if (x < w) cur[x] += cost[x] / sw;
      }
      back.push(bk); prev = cur;
    }
    if (prev[w] === Infinity) { let s = 0; return [0, ...ex.map(e => Math.round(s += e * unit))]; }
    const cuts = [w]; for (let i = n - 1; i >= 0; i--) cuts.unshift(back[i][cuts[0]]);
    return cuts;
  }

  // Which letter each pixel of a word belongs to (-1 = none)
  function owners(word) {
    const { a, w, h, floor: line, cuts, seams: { path }, text } = word, n = text.length, own = new Int8Array(w * h).fill(-1);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (a[y * w + x] > .02) { let i = 0; while (i < n - 1 && x >= path[Math.min(w - 1, cuts[i + 1])][y]) i++; own[y * w + x] = i; }
    // a stroke that is mostly inside one letter goes to it whole (t crossbars, y tails)
    const { lab, list } = components(a, w, h, .02), tally = list.map(() => new Int32Array(n));
    for (let i = 0; i < lab.length; i++) if (lab[i]) tally[lab[i]][own[i]]++;
    // (unless that would leave the other letter with almost nothing: joined pairs like "ty" must stay cut)
    const ink = new Int32Array(n); for (const o of own) if (o >= 0) ink[o]++;
    const whole = tally.map((t, i) => { if (!i) return -1; const m = Math.max(...t), k = t.indexOf(m);
      return m > .7 * list[i].n && t.every((v, j) => j === k || v < .4 * ink[j]) ? k : -1; });
    for (let i = 0; i < lab.length; i++) if (lab[i] && whole[lab[i]] >= 0) own[i] = whole[lab[i]];
    // loose pieces sliced off a neighbour go back to it (they touch its ink; an i's dot does not)
    for (let k = 0; k < n; k++) {
      const { lab, list } = components(Float32Array.from(own, o => o === k ? 1 : 0), w, h), floor = DESC.includes(text[k]) ? h : line;
      const above = list.map(() => 0); lab.forEach((l, i) => { if (i < floor * w) above[l]++; }); above[0] = 0; // ink below the line cannot be this letter
      const big = Math.max(...above), to = list.map(() => -1);
      for (let y = 0; y < h; y++) for (let x = 1; x < w - 1; x++) { const i = y * w + x; if (!lab[i] || above[lab[i]] >= .6 * big) continue;
        for (const o of [own[i - 1], own[i + 1]]) if (o >= 0 && o !== k) to[lab[i]] = o; }
      lab.forEach((l, i) => { if (l && to[l] >= 0) own[i] = to[l]; });
    }
    return own;
  }

  function crop({ a, w, h }, test) {
    let x0 = w, x1 = -1, y0 = h, y1 = -1;
    for (let i = 0; i < a.length; i++) if (a[i] > .25 && test(i)) { const x = i % w, y = i / w | 0; x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
    if (x1 < 0) return null;
    const bottom = y1, topY = y0; x0 = Math.max(0, x0 - 2); y0 = Math.max(0, y0 - 2); x1 = Math.min(w - 1, x1 + 2); y1 = Math.min(h - 1, y1 + 2);
    const W = x1 - x0 + 1, H = y1 - y0 + 1, out = new Uint8Array(W * H);
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const i = (y + y0) * w + x + x0; if (test(i)) out[y * W + x] = a[i] * 255; }
    return { x0, y0, w: W, h: H, a: out, bottom, top: topY };
  }

  /* Glyph: {ch, w, h, a, base, xh, lb, adv}. base = writing line inside the bitmap, xh = height of a small letter,
     lb/adv = space before the ink and total width, all in the bitmap's own pixels. */
  function letters(model) {
    const cells = [], owned = model.words.map(owners);
    model.words.forEach((wd, wi) => [...wd.text].forEach((ch, i) => { const g = crop(wd, p => owned[wi][p] === i);
      if (g) cells.push({ ch, wi, i, line: wd.line, g, last: i === wd.text.length - 1, first: !i, L: wd.cuts[i], R: wd.cuts[i + 1], cx: wd.x + g.x0 + g.w / 2, bot: wd.y + g.bottom, top: wd.y + g.top,
        cutL: i ? wd.seams.cost[wd.cuts[i]] / wd.sw : 0, cutR: i < wd.text.length - 1 ? wd.seams.cost[wd.cuts[i + 1]] / wd.sw : 0 }); }));
    const fit = {};
    for (const li of new Set(cells.map(c => c.line))) {
      const b = cells.filter(c => c.line === li && !NOBASE.includes(c.ch)), sl = [];
      for (const p of b) for (const q of b) if (q.cx - p.cx > 40) sl.push((q.bot - p.bot) / (q.cx - p.cx));
      const k = median(sl), y = median(b.map(c => c.bot - k * c.cx)), at = x => y + k * x;
      fit[li] = { at: b.length ? at : () => Math.max(...cells.filter(c => c.line === li).map(c => c.bot)),
        xs: cells.filter(c => c.line === li && XH.includes(c.ch)).map(c => at(c.cx) - c.top),
        tall: b.filter(c => !XH.includes(c.ch) && !'i.!:'.includes(c.ch)).map(c => (at(c.cx) - c.top) / 1.7) };
    }
    const all = Object.values(fit), anyX = median(all.flatMap(f => f.xs)) || median(all.flatMap(f => f.tall)) || 30;
    const xhOf = li => Math.max(4, fit[li].xs.length > 2 ? median(fit[li].xs) : anyX);
    const cut = c => { const xh = xhOf(c.line), pad = xh * .1, { g } = c;
      const lb = c.first ? pad : Math.max(-.25 * xh, Math.min(.35 * xh, g.x0 + 2 - c.L)), rb = c.last ? pad : Math.max(-.25 * xh, Math.min(.35 * xh, c.R - (g.x0 + g.w - 2)));
      return { ch: c.ch, q: c.cutL + c.cutR, w: g.w, h: g.h, a: g.a, base: fit[c.line].at(c.cx) - model.words[c.wi].y - g.y0, xh, lb: lb - 2, adv: lb + g.w - 4 + rb }; };
    const glyphs = cells.map(cut), whole = [];
    // letters this person runs together ("th", "ty") are kept as pairs, joins included
    cells.forEach((c, k) => { const d = cells[k + 1]; if (!d || d.wi !== c.wi || d.i !== c.i + 1 || c.cutR < .5 || !/[A-Za-z]{2}/.test(c.ch + d.ch)) return;
      const wd = model.words[c.wi], g = crop(wd, p => owned[c.wi][p] === c.i || owned[c.wi][p] === d.i);
      whole.push({ ...cut({ ch: c.ch + d.ch, wi: c.wi, line: c.line, g, first: c.first, last: d.last, L: c.L, R: d.R, cutL: c.cutL, cutR: d.cutR, cx: (c.cx + d.cx) / 2 }), pair: true }); });
    return { glyphs, whole, space: model.space ? Math.max(.7, Math.min(1.5, .8 * model.space / anyX)) : 0 };
  }

  // q = how much ink the cuts went through; use the cleanest samples of a letter when there is a choice
  const cleanest = list => { const s = [...list].sort((a, b) => (a.q || 0) - (b.q || 0)), good = s.filter(g => (g.q || 0) < .5); return good.length > 2 ? good : s.slice(0, 3); };
  const variants = (lib, ch) => {
    const own = cleanest(lib.glyphs.filter(g => g.ch === ch)); if (own.length) return { list: own, k: 1 };
    const lo = ch.toLowerCase(), up = ch.toUpperCase(), other = ch === lo ? up : lo;
    if (other !== ch && !(ch === 'U' && lib.made?.length) && SAME_SHAPE.includes(lo)) { const o = cleanest(lib.glyphs.filter(g => g.ch === other)); if (o.length) return { list: o, k: ch === up ? Math.max(1.3, Math.min(2.1, 1.66 / median(o.map(g => (g.base - 2) / g.xh)))) : .65 }; }
    return { list: (lib.made || []).filter(g => g.ch === ch), k: 1, made: true };
  };
  const missing = (lib, text) => [...new Set(plainText(text).replace(/\s/g, ''))].filter(c => !variants(lib, c).list.length);

  const wave = rnd => { const p = rnd() * 6.3, q = rnd() * 6.3, r = rnd() * 6.3; return x => .5 * Math.sin(x * .55 + p) + .33 * Math.sin(x * 1.23 + q) + .17 * Math.sin(x * 2.9 + r); };

  // Where a glyph's ink starts and ends at each height, in small-letter heights, so letters can be set by the gap one sees between them
  const sides = new WeakMap(), side = g => sides.get(g) || sides.set(g, (() => { const L = Array(24).fill(9), R = Array(24).fill(-9);
    for (const run of line(g)) for (const [x, y] of run) { const b = Math.round((g.base - y) / g.xh * 10) + 4; for (let k = Math.max(0, b - 1); k <= Math.min(23, b + 1); k++) { L[k] = Math.min(L[k], x / g.xh); R[k] = Math.max(R[k], x / g.xh); } } return { L, R }; })()).get(g);

  /* Place glyphs for `text` the way a hand does: the line climbs and wanders, size and slant drift, gaps are uneven,
     and now and then a letter is simply off. Units: 1 = height of a small letter. wobble 0 = ruler-straight, 1 = normal. */
  function layout(lib, text, { seed = 1, wobble = 1, lineGap = 3.4, join = false } = {}) {
    const rnd = rng(seed), j = () => (rnd() + rnd() - 1) * wobble, items = [], used = new Map(); let y = 2.4, W = 0;
    // spread the samples around: least-used first, so neighbours differ
    const choose = list => { const least = Math.min(...list.map(g => used.get(g) || 0)), c = list.filter(g => (used.get(g) || 0) === least), g = c[rnd() * c.length | 0]; used.set(g, least + 1); return g; };
    text = plainText(text); const climb = .006 + j() * .008; let margin = 0;
    text.split('\n').forEach((line, li) => {
      let x = .2 + (li ? margin += j() * .22 + .03 * wobble : 0) + (li ? Math.abs(j()) * .35 : 0); const x0 = x;
      const rise = climb * wobble + j() * .012, drift = wave(rnd), size = wave(rnd), slant = wave(rnd);
      const base = X => y - rise * (X - x0) + .085 * wobble * drift(X * .8);
      let lean = 0, lift = 0, last = null;
      const put = (g, k) => {
        const odd = rnd() < .08 ? 2.2 : 1, s = k / g.xh * (1 + .07 * wobble * size(x * .7) + j() * .06 * odd), sx = s * (1 + j() * .06), sl = .07 * wobble * slant(x * .5) + lean + j() * .05 * odd;
        const { L, R } = side(g), kx = sx * g.xh, lo = Math.min(...L) * kx; if (last) { let gap = 9; for (let b = 0; b < 24; b++) gap = Math.min(gap, L[b] * kx - last.R[b]); // tuck it up to the one before, but never far under it, and leave commas and stops in the clear
          x = Math.max(.3 + j() * .11 * odd - gap, last.end + (/^\w/.test(g.ch) ? -.3 : .1) - lo) - g.lb * sx; }
        const at = x + g.lb * sx; last = { R: R.map(v => v * kx + at), end: Math.max(...R) * kx + at };
        items.push({ g, k, v: rnd() * 2 ** 31 | 0, x: x + g.lb * sx, y: base(x) + lift + j() * .06 * odd, s: sx, sy: s, sl, rot: j() * .03 - rise, pw: (lib.style?.sw || .17) / Math.sqrt(sx * s) }); x += g.adv * sx + j() * .09 * odd; };
      for (const tok of line.split(/(\s)/)) {
        if (/^\s$/.test(tok)) { x += (lib.space || 1.2) * Math.max(.55, 1 + j() * .38) * (tok === '\t' ? 3 : 1); continue; }
        lean = j() * .05; lift = j() * .05; last = null;
        if (join && lib.style) { for (const run of tok.match(/[A-Z]?[a-z]+|./gsu)) { if (/^[A-Za-z][a-z]+$/.test(run)) put(joined(lib, run, rnd() * 2 ** 31 | 0, wobble), 1);
          else { const { list, k } = variants(lib, run); if (list.length) put(choose(list), k); else { last = null; items.push({ missing: run, x: x + .08, y: base(x) }); x += 1.05; } } } continue; }
        const cs = [...tok];
        for (let i = 0; i < cs.length; i++) {
          const pairs = i + 1 < cs.length ? lib.whole.filter(g => g.pair && g.ch === cs[i] + cs[i + 1]) : [];
          if (pairs.length && rnd() < .7) { put(choose(pairs), 1); i++; continue; }
          const { list, k } = variants(lib, cs[i]); if (list.length) put(choose(list), k); else { last = null; items.push({ missing: cs[i], x: x + .08, y: base(x) }); x += 1.05; }
        }
      }
      W = Math.max(W, x); y += lineGap * (1 + j() * .09);
    });
    let l = 0, t = 0, r = W + .2, b = y - lineGap + 1.2; // grow the box for long tails and tall loops
    for (const i of items) if (i.g) { const up = i.g.base * i.sy, dn = (i.g.h - i.g.base) * i.sy, w = i.g.w * i.s, m = .18 + Math.abs(i.sl) * Math.max(up, dn) + Math.abs(i.rot) * w;
      l = Math.min(l, i.x - m); r = Math.max(r, i.x + w + m); t = Math.min(t, i.y - up - m); b = Math.max(b, i.y + dn + m); }
    items.forEach(i => { i.x -= l; i.y -= t; });
    return { items, w: r - l, h: b - t };
  }

  function thick(g) { // usual stroke width in pixels
    let area = 0, edge = 0; const { w, h, a } = g, at = (x, y) => x < 0 || y < 0 || x >= w || y >= h ? 0 : a[y * w + x];
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (at(x, y) > 127) { area++; if (at(x - 1, y) < 128 || at(x + 1, y) < 128 || at(x, y - 1) < 128 || at(x, y + 1) < 128) edge++; }
    return 2 * area / (edge || 1);
  }

  /* The line the pen's centre followed: a list of runs of points about a pixel apart. Letters written here bring their own;
     for a photographed one the ink is thinned down to its middle. run.a / run.b: the pen really started / stopped there.
     run.w: how hard the pen was pressed at each point, 1 = usual for that letter. */
  const lines = new WeakMap(), line = g => {
    if (!lines.has(g)) { // an e whose eye is clogged with ink thins to a c: follow the pen path instead
      const t = /^[abdegopq]$/.test(g.ch) && hole(g, 0, g.h) < .012 && trace(g);
      lines.set(g, t && t.score < 1.2 ? t.strokes.map(st => curveOf(st.map((p, i) => i && p[0] === st[i - 1][0] && p[1] === st[i - 1][1] ? null : [p[0] * g.xh, g.base - p[1] * g.xh]).map((p, i, l) => p || l[i - 1]), 1)) : thin(g)); }
    return lines.get(g); };
  const ease = (l, m) => l.map((_, i) => { let v = 0, c = 0; for (let k = Math.max(0, i - m); k <= Math.min(l.length - 1, i + m); k++) { v += l[k]; c++; } return v / c; }); // running average
  function thin(g) {
    const W = g.w + 4, H = g.h + 4, on = new Uint8Array(W * H), at = (x, y) => x < 0 || y < 0 || x >= g.w || y >= g.h ? 0 : g.a[y * g.w + x], sw = thick(g);
    for (let y = 0; y < g.h; y++) for (let x = 0; x < g.w; x++) { on[(y + 2) * W + x + 2] = 4 * at(x, y) + at(x - 1, y) + at(x + 1, y) + at(x, y - 1) + at(x, y + 1) > 1150 ? 1 : 0; }
    const full = on.slice(), room = (x, y) => { for (let r = 1; r < sw * 1.5; r += .5) for (let k = 0; k < 16; k++) if (!full[Math.round(y + 2 - .5 + r * Math.sin(k * .3927)) * W + Math.round(x + 2 - .5 + r * Math.cos(k * .3927))]) return r; return sw; }; // half the stroke's width here
    const R = [-W, 1 - W, 1, W + 1, W, W - 1, -1, -W - 1]; // the eight neighbours, clockwise from the top
    for (let more = true; more;) { more = false; for (const pass of [0, 1]) { const off = []; // Zhang-Suen thinning
      for (let i = W; i < on.length - W; i++) if (on[i]) { const n = R.map(d => on[i + d]), k = n.reduce((p, q) => p + q); if (k < 2 || k > 6) continue; let turns = 0; for (let j = 0; j < 8; j++) if (!n[j] && n[(j + 1) % 8]) turns++;
        if (turns === 1 && (pass ? !(n[0] && n[2] && n[6]) && !(n[0] && n[4] && n[6]) : !(n[0] && n[2] && n[4]) && !(n[2] && n[4] && n[6]))) off.push(i); }
      for (const i of off) on[i] = 0; more ||= off.length > 0; } }
    const seen = new Uint8Array(on.length); // a round dot can thin away to nothing: keep its middle
    for (let i = 0; i < full.length; i++) if (full[i] && !seen[i]) { const blob = [i]; seen[i] = 1; let x = 0, y = 0, left = 0; for (const p of blob) { x += p % W; y += p / W | 0; left += on[p]; for (const d of R) if (full[p + d] && !seen[p + d]) { seen[p + d] = 1; blob.push(p + d); } } if (!left && blob.length > 3) on[Math.round(y / blob.length) * W + Math.round(x / blob.length)] = 1; }
    const next = i => R.filter((d, j) => on[i + d] && !(j % 2 && (on[i + R[j - 1]] || on[i + R[(j + 1) % 8]]))).map(d => i + d); // no diagonal where a square step does it
    const walk = () => { const runs = [], used = new Set(), key = (a, b) => a < b ? a + '_' + b : b + '_' + a;
      const go = (i, n) => { const run = [i]; let p = i; used.add(key(i, n)); for (;;) { run.push(n); const m = next(n); if (m.length !== 2 || n === i) break; const q = m[0] === p ? m[1] : m[0]; if (used.has(key(n, q))) break; used.add(key(n, q)); p = n; n = q; } runs.push(run); };
      const all = []; for (let i = 0; i < on.length; i++) if (on[i]) all.push(i);
      for (const i of all) { const n = next(i); if (!n.length) runs.push([i]); else if (n.length !== 2) for (const q of n) if (!used.has(key(i, q))) go(i, q); }
      for (const i of all) for (const q of next(i)) if (!used.has(key(i, q))) go(i, q); // closed rings
      return runs; };
    const deg = i => next(i).length;
    for (let k = 0; k < 3; k++) { let cut = 0; for (const run of walk()) { const p = deg(run[0]), q = deg(run[run.length - 1]); if (run.length < sw * .75 && Math.min(p, q) === 1 && Math.max(p, q) > 2) { run.forEach(i => { if (deg(i) < 3) on[i] = 0; }); cut++; } } if (!cut) break; } // whiskers left by thinning
    const runs = walk().map(run => { const P = run.map(i => [i % W - 2 + .5, (i / W | 0) - 2 + .5]), n = P.length, ring = n > 3 && run[0] === run[n - 1], reach = Math.round(Math.max(2, Math.min(sw * .7, n / 10)));
      let Q = P; for (let pass = 0; pass < 2; pass++) Q = Q.map((_, i) => { const m = ring ? reach : Math.min(reach, i, n - 1 - i); let x = 0, y = 0; for (let k = -m; k <= m; k++) { const p = Q[ring ? (i + k + n - 1) % (n - 1) : i + k]; x += p[0]; y += p[1]; } return [x / (2 * m + 1), y / (2 * m + 1)]; });
      Q.a = !ring && deg(run[0]) < 2; Q.b = !ring && deg(run[n - 1]) < 2; Q.w = ease(Q.map(p => room(p[0], p[1])), Math.round(sw * .5)); return Q; });
    const usual = median(runs.flatMap(q => q.w)) || 1; for (const q of runs) q.w = q.w.map(v => Math.max(.62, Math.min(1.28, v / usual))); return runs; // where strokes cross the ink is wider than the pen
  }

  /* The pens. w: width against the writer's own; hand: how much the writer's pressure shows in the width; press: and in the darkness;
     nib(angle): how the width changes with direction (only fountain and brush do); ends: width left at the very tip; dark: how strong the ink is;
     grain: paper showing through; soft: how blurred the edge is; pool: extra ink where the pen stops. */
  const PENS = {
    ball: { w: .93, hand: .85, press: .5, dark: .9, grain: .16, soft: 1.2 },
    gel: { w: .95, hand: .5, press: .1, dark: 1, grain: .02, soft: 1.1 },
    fountain: { w: .95, hand: .8, press: .5, nib: a => .4 + .9 * Math.abs(Math.sin(a + .75)), dark: .86, grain: .05, soft: 1.1, pool: .14 },
    felt: { w: 1.2, hand: .3, press: .1, dark: .88, grain: .06, soft: 1.4 },
    brush: { w: 1.2, hand: .8, ends: .3, press: .15, nib: a => .35 + .95 * Math.abs(Math.sin(a + .6)) ** 1.5, dark: .97, grain: .04, soft: 1.1 },
    pencil: { w: .9, hand: .6, press: .9, dark: 1.05, grain: .65, soft: 1.8 },
  };
  /* One fresh rendition of a glyph: its line bent a little, then drawn with a pen. No two are alike.
     Returns opacity 0..255 with a P-pixel border. pw: the writer's own pen width in this glyph's pixels; tip: -1 fine .. 1 bold. */
  function vary(g, seed, { wobble = 1, tip = 0, pen = 'ball', pw = .17 * g.xh } = {}) {
    const N = PENS[pen], rnd = rng(seed), u = 1 / g.xh, f = Array.from({ length: 8 }, () => rnd() * 6.3), amp = .036 * g.xh * wobble, shake = .010 * g.xh * wobble;
    const r0 = Math.max(.6, pw * N.w * 1.6 ** tip / 2), P = Math.ceil(.12 * g.xh + r0 * 1.5) + 3, W = g.w + 2 * P, H = g.h + 2 * P, even = 1 - .06 * wobble * rnd(), deep = new Float32Array(W * H).fill(-9), dark = new Float32Array(W * H);
    for (const run of line(g)) {
      const Q = run.map(([x, y]) => { const X = x * u, Y = y * u; return [x + P - amp * (Math.sin(Y * 2.6 + f[0]) + .5 * Math.sin(X * 3.1 + f[1])) - shake * Math.sin(Y * 9 + X * 4 + f[2]), y + P - amp * (Math.sin(X * 2.4 + f[3]) + .5 * Math.sin(Y * 3.3 + f[4])) - shake * Math.sin(X * 10 - Y * 3 + f[5])]; });
      const n = Q.length, D = [0]; for (let i = 1; i < n; i++) D[i] = D[i - 1] + Math.hypot(Q[i][0] - Q[i - 1][0], Q[i][1] - Q[i - 1][1]);
      const way = i => { const p = Q[Math.max(0, i - 3)], q = Q[Math.min(n - 1, i + 3)]; return Math.atan2(q[1] - p[1], q[0] - p[0]); }, m = Math.max(2, Math.round(.13 * g.xh)), dot = n < 3 || D[n - 1] < .3 * pw;
      const nib = N.nib && !dot && ease(Q.map((_, i) => N.nib(way(i))), m), lift = .5 + .35 * rnd(), long = (.22 + .3 * rnd()) * g.xh;
      // pressure: read from the real ink, or made the way a hand presses: heavier going down, firm on landing, trailing off as it lifts
      const press = run.w || ease(Q.map((_, i) => { const togo = D[n - 1] - D[i], down = Math.sin(way(i)); return (1 + .2 * down) * (D[i] < .12 * g.xh ? 1.1 : 1) * (run.b === false || togo > long ? 1 : lift + (1 - lift) * togo / long); }), Math.max(1, m >> 1));
      Q.forEach(([cx, cy], i) => {
        const far = D[i] * u, p = press[i] * (1 + wobble * (.055 * Math.sin(far * 1.7 + f[6]) + .04 * Math.sin(far * 4.3 + f[7]) + .02 * Math.sin(far * 13 + f[0])));
        const r = r0 * (dot ? 1.15 : (nib ? nib[i] : 1) * p ** N.hand * (N.ends ? N.ends + (1 - N.ends) * Math.sin(1.57 * Math.min(1, (run.a === false ? 99 : D[i]) / (3 * r0), (run.b === false ? 99 : D[n - 1] - D[i]) / (4 * r0))) : 1)), stop = Math.max(0, 1 - Math.min(D[i], D[n - 1] - D[i]) / (2 * r0)), tone = N.dark * (1 - N.press * Math.max(-.12, Math.min(.5, 1.02 - p))) * even + (N.pool && !dot ? N.pool * stop : 0);
        for (let y = Math.max(0, Math.floor(cy - r - 2)); y <= Math.min(H - 1, cy + r + 2); y++) for (let x = Math.max(0, Math.floor(cx - r - 2)); x <= Math.min(W - 1, cx + r + 2); x++) { const d = r - Math.hypot(x + .5 - cx, y + .5 - cy), q = y * W + x; if (d > deep[q]) { deep[q] = d; dark[q] = tone; } }
      });
    }
    const out = new Uint8Array(W * H), fleck = new Float32Array(1024).map(() => rnd()), cell = Math.max(1, .026 * g.xh), F1 = (x, y) => fleck[(x * 7 + y * 131) & 1023];
    for (let i = 0; i < out.length; i++) { const c = Math.min(1, deep[i] / N.soft + .5); if (c <= 0) continue;
      const x = (i % W) / cell, y = (i / W | 0) / cell, a = x | 0, b = y | 0, p = x - a, q = y - b, v = N.grain && (F1(a, b) * (1 - p) + F1(a + 1, b) * p) * (1 - q) + (F1(a, b + 1) * (1 - p) + F1(a + 1, b + 1) * p) * q;
      out[i] = 255 * c * Math.max(0, Math.min(1, dark[i] * (1 - N.grain * v))); }
    return { a: out, w: W, h: H, P };
  }

  // How much paper is enclosed by ink between two rows, in small-letter squares
  function hole(g, from, to) {
    const { w, h, a } = g, seen = new Uint8Array(w * h), st = []; for (let i = 0; i < a.length; i++) { const x = i % w, y = i / w | 0; if ((!x || !y || x === w - 1 || y === h - 1) && a[i] < 90) { seen[i] = 1; st.push(i); } }
    while (st.length) { const p = st.pop(), x = p % w; for (const q of [x && p - 1, x < w - 1 && p + 1, p - w, p + w]) if (q > 0 && q < a.length && !seen[q] && a[q] < 90) { seen[q] = 1; st.push(q); } }
    let n = 0; for (let i = Math.max(0, Math.round(from)) * w; i < Math.min(a.length, Math.round(to) * w); i++) if (!seen[i] && a[i] < 90) n++; return n / (g.xh * g.xh);
  }
  // What makes this hand recognisable, measured from the real samples. Everything is relative to a small letter's height.
  function style(lib) {
    const S = { sw: .17, asc: 1, cap: 1, desc: 1, wide: 1, slant: .08, loop: false, space: lib.space }, seen = lib.glyphs.filter(g => !g.drawn), G = seen.length ? seen : lib.glyphs, of = set => G.filter(g => set.includes(g.ch));
    const med = (l, f, or, lo, hi) => l.length ? Math.max(lo, Math.min(hi, median(l.map(f)))) : or;
    S.sw = med(of('adehinorstu'), g => thick(g) / g.xh, S.sw, .06, .34);
    S.asc = med(of('hdbkl'), g => (g.base - 2) / g.xh / 1.85, 1, .75, 1.35);
    S.cap = med(of('ABDEFHIKLMNPRTXYZ'), g => (g.base - 2) / g.xh / 1.7, S.asc, .75, 1.35);
    S.desc = med(of('gyjpq'), g => (g.h - 2 - g.base) / g.xh / 1.1, 1, .6, 1.9);
    const formW = ch => { const x = F[ch].split(/[ |]/).map(p => +p.split(',')[0]); return Math.max(...x) - Math.min(...x); };
    S.wide = med(of('aehnoucd'), g => (g.w - 4) / g.xh / (formW(g.ch) + S.sw), 1, .7, 1.5);
    // slant: the shear that makes upright strokes stand straightest
    const lean = g => { let best = -1, k = 0; for (let s = -.35; s <= .6; s += .05) { const H = new Float64Array(g.w * 3 + g.h * 2); for (let i = 0; i < g.a.length; i++) if (g.a[i] > 127) H[Math.round(i % g.w - (g.base - (i / g.w | 0)) * s) + g.w + g.h]++; let v = 0; for (const n of H) v += n * n; if (v > best) { best = v; k = s; } } return k; };
    S.slant = med(of('hdltiTIfkb'), lean, S.slant, -.3, .5);
    // does the tail close into a loop? look for paper enclosed by ink under the line
    S.loop = of('gyj').some(g => hole(g, g.base, g.h) > .02);
    S.hoop = !of('hlbkf').length || of('hlbkf').some(g => hole(g, 0, g.base - 1.1 * g.xh) > .015); // loops on tall letters too?
    return S;
  }

  // The pen strokes of one character, bent to the measured style, as points in pixels. The writing line is y = 0.
  const X = 56; // height of a small letter in made letters
  function strokesOf(form, ch, S, rnd) {
    const j = () => rnd() + rnd() - 1, digit = /[0-9]/.test(ch), top = /[a-z]/.test(ch) ? S.asc : S.cap;
    const kx = S.wide * (1 + j() * .06) * (/[A-Z]/.test(ch) ? .97 : 1), ky = 1 + j() * .04, lean = S.slant + j() * .04;
    return form.replace('{tail}', S.loop ? TAIL.loop : TAIL.hook).split('|').map(st => { let last = '', out = null; const ox = j() * .025, oy = j() * .025;
      return st.split(' ').map(p => { if (p === last) return out; last = p; let [x, y] = p.split(',').map(Number); x += j() * .032 + ox; y += j() * .032 + oy;
        y = y > 1 ? 1 + (y - 1) * (top * (digit ? 1.62 : 1.7) - 1) / .7 * (/[a-z]/.test(ch) ? (1.85 * S.asc - 1) / .85 / ((1.7 * S.asc - 1) / .7) : 1) : y < 0 ? y * (/[gjy]/.test(ch) ? S.desc : Math.min(S.desc, 1.15)) : y; y *= ky;
        return out = [(x * kx + y * lean) * X, -y * X]; }); });
  }
  function curveOf(P, step) { // Catmull-Rom through the points; a point listed twice breaks the curve
    const curve = []; if (P.length === 1) return [P[0]];
    for (let i = 0; i < P.length - 1; i++) { const b = P[i], c = P[i + 1]; if (b === c) continue; const a = i && P[i - 1] !== b ? P[i - 1] : [2 * b[0] - c[0], 2 * b[1] - c[1]], d = i + 2 < P.length && P[i + 2] !== c ? P[i + 2] : [2 * c[0] - b[0], 2 * c[1] - b[1]];
      const n = Math.max(3, Math.ceil(Math.hypot(c[0] - b[0], c[1] - b[1]) / step));
      for (let k = 0; k < n; k++) { const t = k / n, f = q => .5 * (2 * b[q] + (c[q] - a[q]) * t + (2 * a[q] - 5 * b[q] + 4 * c[q] - d[q]) * t * t + (3 * b[q] - a[q] - 3 * c[q] + d[q]) * t * t * t); curve.push([f(0), f(1)]); } }
    curve.push(P[P.length - 1]); return curve;
  }
  // Ink a list of runs with an even pen; vary() adds the character of a real one
  function dab(runs, sw, w, h, x0, y0) {
    const a = new Uint8Array(w * h), r = sw / 2;
    for (const run of runs) for (const [cx, cy] of run) for (let y = Math.max(0, Math.floor(cy - y0 - r - 1)); y <= Math.min(h - 1, cy - y0 + r + 1); y++) for (let x = Math.max(0, Math.floor(cx - x0 - r - 1)); x <= Math.min(w - 1, cx - x0 + r + 1); x++) a[y * w + x] = Math.max(a[y * w + x], 255 * Math.max(0, Math.min(1, r + .5 - Math.hypot(x + .5 - cx + x0, y + .5 - cy + y0))));
    return a;
  }
  function inkUp(runs, sw, o) { // runs in pixels, writing line at y = 0 -> a glyph that knows its own pen line
    const all = runs.flat(), M = Math.ceil(sw) + 3, lo = k => all.reduce((m, p) => Math.min(m, p[k]), 1e9), hi = k => all.reduce((m, p) => Math.max(m, p[k]), -1e9);
    const x0 = Math.floor(lo(0) - M), y0 = Math.floor(lo(1) - M), w = Math.ceil(hi(0) + M) - x0, h = Math.ceil(hi(1) + M) - y0, g = { ...o, q: 0, w, h, a: dab(runs, sw, w, h, x0, y0), base: -y0, xh: X };
    lines.set(g, runs.map(run => Object.assign(run.map(p => [p[0] - x0, p[1] - y0]), { a: run.a, b: run.b }))); return g;
  }
  // Write one character in the measured style. Same shape of result as a photographed letter.
  function make(ch, S, seed) {
    const sw = S.sw * X, g = inkUp(strokesOf(F[ch], ch, S, rng(seed)).map(P => curveOf(P, 1)), sw, { ch, made: true });
    const pad = X * (/[a-zA-Z0-9]/.test(ch) ? .1 : .14), M = Math.ceil(sw) + 3, ink = g.w - 2 * M + sw; // bearings measured from the ink itself
    return Object.assign(g, { lb: pad - M + sw / 2, adv: ink + 2 * pad });
  }
  // Fill every gap: three slightly different versions of each character there is no real sample for
  function complete(lib, seed = 7) {
    const S = style(lib), have = new Set(lib.glyphs.map(g => g.ch)); lib.made = [];
    Object.keys(F).forEach((ch, n) => { if (!have.has(ch)) for (let v = 0; v < 3; v++) lib.made.push(make(ch, S, seed * 7919 + n * 31 + v)); });
    lib.style = S; return S;
  }

  /* Find the pen path behind a real letter: take the ways the letter is usually written, bend each until it runs down the
     middle of the ink, and keep the best. Points are in small-letter heights, y up from the writing line. Null if nothing fits. */
  const paths = new WeakMap(); // kept in memory only, so saved handwriting never holds an old trace
  function trace(g) { if (!paths.has(g)) paths.set(g, follow(g)); return paths.get(g); }
  function follow(g) {
    if (!/^[a-z]$/.test(g.ch)) return null;
    const Z = 24, k = Z / g.xh, w = Math.ceil(g.w * k) + 16, h = Math.ceil(g.h * k) + 16, inside = new Uint8Array(w * h), half = thick(g) * k / 2, ink = [];
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const X = (x - 8 + .5) / k | 0, Y = (y - 8 + .5) / k | 0; if (x >= 8 && y >= 8 && X < g.w && Y < g.h && g.a[Y * g.w + X] > 110) { inside[y * w + x] = 1; ink.push([x, y]); } }
    if (ink.length < 20) return null;
    const far = v => { const D = new Float32Array(w * h).fill(99); for (let i = 0; i < D.length; i++) if (inside[i] === v) D[i] = 0; // distance to the nearest pixel of that kind
      const go = (i, o, c) => { if (D[o] + c < D[i]) D[i] = D[o] + c; };
      for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) { const i = y * w + x; go(i, i - 1, 1); go(i, i - w, 1); go(i, i - w - 1, 1.41); go(i, i - w + 1, 1.41); }
      for (let y = h - 2; y; y--) for (let x = w - 2; x; x--) { const i = y * w + x; go(i, i + 1, 1); go(i, i + w, 1); go(i, i + w + 1, 1.41); go(i, i + w - 1, 1.41); } return D; };
    const out = far(1), deep = far(0), box = P => { let a = 1e9, b = -1e9, c = 1e9, d = -1e9; for (const [x, y] of P) { a = Math.min(a, x); b = Math.max(b, x); c = Math.min(c, y); d = Math.max(d, y); } return [a, b, c, d]; }, I = box(ink);
    let best = null;
    [F[g.ch], ...(ALT[g.ch] || [])].flatMap(f => f.includes('{') ? [f.replace('{tail}', TAIL.loop), f.replace('{tail}', TAIL.hook)] : [f]).forEach(form => {
      const pts = [], strokes = form.split('|').map(st => { let last, out; return st.split(' ').map(p => { if (p === last) return out; last = p; const [x, y] = p.split(',').map(Number); pts.push(out = [x, -y]); return out; }); });
      const B = box(pts), sx = (I[1] - I[0] - 2 * half) / (B[1] - B[0]), sy = (I[3] - I[2] - 2 * half) / (B[3] - B[2]); const line = g.base * k + 8, tail = B[3] > .5 && I[3] > line + Z * .4; // letters with a tail: fit what is above and below the writing line separately
      const part = low => { const q = box(pts.filter(p => p[1] > .15 === low)), n = box(ink.filter(p => p[1] > line + 3 === low)); return p => n[0] + half + (p[0] - q[0]) / (q[1] - q[0]) * (n[1] - n[0] - 2 * half); }, across = tail && [part(false), part(true)];
      for (const p of pts) { p[0] = across ? across[+(p[1] > .15)](p) : I[0] + half + (p[0] - B[0]) * sx; p[1] = !tail ? I[2] + half + (p[1] - B[2]) * sy : p[1] > 0 ? line + p[1] / B[3] * (I[3] - half - line) : line + p[1] / -B[2] * (line - I[2] - half); }
      const home = pts.map(p => [...p]);
      const cost = () => { const c = strokes.flatMap(st => curveOf(st, 2)); let miss = 0, stray = 0, bend = 0;
        for (const [x, y] of ink) { let m = 1e9; for (const p of c) { const d = (p[0] - x) ** 2 + (p[1] - y) ** 2; if (d < m) m = d; } miss += Math.min(60, Math.max(0, Math.sqrt(m) - half) ** 2); }
        for (const [x, y] of c) { const i = Math.max(0, Math.min(h - 1, Math.round(y))) * w + Math.max(0, Math.min(w - 1, Math.round(x))); stray += Math.min(40, Math.max(0, half * .9 - (deep[i] - out[i])) ** 2); }
        for (let i = 1; i < pts.length; i++) bend += (pts[i][0] - home[i][0] - pts[i - 1][0] + home[i - 1][0]) ** 2 + (pts[i][1] - home[i][1] - pts[i - 1][1] + home[i - 1][1]) ** 2;
        return miss / ink.length + stray / c.length + .012 * bend / pts.length; };
      let now = cost();
      for (const d of [4, 3, 2, 1.2, .7, .4]) for (let round = 0; round < 3; round++) { const before = now; for (const p of pts) for (const [dx, dy] of [[d, 0], [-d, 0], [0, d], [0, -d]]) { p[0] += dx; p[1] += dy; const c = cost(); if (c < now) now = c; else { p[0] -= dx; p[1] -= dy; } } if (before - now < .01) break; }
      if (!best || now < best.score) best = { score: now, strokes: strokes.map(st => st.map(p => [(p[0] - 8) / Z, (g.base * k + 8 - p[1]) / Z])) };
    });
    return best;
  }

  /* Joined writing: one word as one unbroken pen line, returned as a single glyph.
     Small letters follow the traced pen path of a real sample where there is one, and a joined shape in the same style
     where there is not. Real capitals are kept and run into the word. */
  const TALL = 'hlbkft', joins = new WeakMap();
  const traces = (lib, ch) => { const all = lib.glyphs.filter(g => g.ch === ch).sort((a, b) => (a.q || 0) - (b.q || 0)).slice(0, 8).map(trace).filter(t => t && t.score < 1.2).sort((a, b) => a.score - b.score), good = all.filter(t => t.score < .25); return good.length ? good : all.slice(0, 1); };
  const reach = strokes => { const xs = strokes.flatMap(st => st.length > 1 ? curveOf(st, .05) : []).filter(p => p[1] > -.1 && p[1] < 1.15).map(p => p[0]); return [Math.min(...xs), Math.max(...xs)]; }; // how wide a letter is at reading height
  const copy = (st, f) => { let last, out; return st.map(p => last && p[0] === last[0] && p[1] === last[1] ? out : (last = p, out = f(p))); }; // a repeated point stays one object: it marks a corner
  function written(lib, ch, joinIn, joinOut, last, rnd) { // one real letter as strokes, with the pen arriving and leaving
    const all = traces(lib, ch); if (!all.length) return null;
    const fresh = all.filter(t => t !== last[ch]), t = last[ch] = (fresh.length ? fresh : all)[rnd() * (fresh.length || all.length) | 0], j = () => (rnd() + rnd() - 1) * .02;
    const [body, ...rest] = t.strokes.map(st => copy(st, p => [p[0] + j(), p[1] + j()])), span = reach([body, ...rest]), P = body[0], out = [...body];
    if (joinIn) {
      if ('acdgqs'.includes(ch)) out.unshift([body[2][0] + .02, body[2][1]], [body[1][0], body[1][1] + .02], P); // over the top of the bowl, then back
      else if (ch === 'o') out.unshift([body[1][0] + .02, body[1][1]], P);
      else if (TALL.includes(ch)) { const y = ch === 't' ? .5 : .68, q = body[1], k = (P[1] - y) / (P[1] - q[1] || 1); out.unshift([P[0] + (q[0] - P[0]) * Math.min(1.2, k) - .03, y], P); } // meet the stem, run up it
      else if (ch !== 'e') out.unshift(P);
    }
    let E = out[out.length - 1], high = false, stop = false; const B = out[out.length - 2];
    if (joinOut) {
      if (ch === 'o') { out.push([E[0] + .14, E[1] - .15], [E[0] + .42, E[1] - .1]); high = true; }
      else if ('sbpz'.includes(ch) && E[0] < .35) { const x = Math.max(...out.map(p => p[0])); out.push(E, [E[0] + (x - E[0]) * .55, -.04], [x + .16, .16]); }
      else if ('gjyq'.includes(ch)) { if (E[1] > -.45 && E[1] > B[1]) out.push([Math.max(...body.slice(0, 7).map(p => p[0])) + .22, Math.max(.1, E[1] + .15)]); else stop = true; }
      else if (E[1] > .55) { high = true; out.push([E[0] + .1, E[1] - .06]); }
      else if (E[1] > .13 && E[1] < B[1] && 'adhimnu'.includes(ch)) out.push([E[0] + .03, .07], [E[0] + .13, .01], [E[0] + .3, .15]); // the photo cut the leg short: finish it
      else if (E[1] > .13 || (E[0] - B[0] > .12 && E[1] > -.1)) out.push([E[0] + .16, Math.max(E[1] + .06, .12)]);
      else { const y = Math.max(.05, Math.min(.12, E[1])); out[out.length - 1] = [E[0] + .01, y + .05]; out.push([E[0] + .11, .01], [E[0] + .27, .15]); }
    }
    return { strokes: [out, ...rest], high, stop, span };
  }
  function edge(g, lo, hi, side) { // the ink furthest left (-1) or right (1) between two heights, a little inside the stroke
    let best = null; for (let y = Math.max(0, Math.round(g.base - hi * g.xh)); y <= Math.min(g.h - 1, g.base - lo * g.xh); y++) for (let n = 0; n < g.w; n++) { const x = side < 0 ? n : g.w - 1 - n; if (g.a[y * g.w + x] > 127) { if (!best || (best[0] - x) * side < 0) best = [x, y]; break; } }
    return best && [best[0] - side * thick(g) * .4, best[1]];
  }
  function joined(lib, word, seed, wobble) {
    const mine = joins.get(lib.made) || joins.set(lib.made, new Map()).get(lib.made), key = [word, seed, wobble].join(); if (mine.has(key)) return mine.get(key); if (mine.size > 500) mine.clear();
    const S = lib.style, rnd = rng(seed), j = () => (rnd() + rnd() - 1) * wobble, sw = S.sw * X * .8, strokes = [], capitals = [], last = {}; let pen = [], x = 0, right = -1e9, high = false, join = false;
    const lift = () => { if (pen.length > 1) strokes.push(pen); pen = []; };
    const cs = [...word];
    for (let i = 0; i < cs.length; i++) {
      const dy = j() * .05 * X, size = 1 + j() * .07;
      if (/[A-Z]/.test(cs[i])) { // a finished capital: start the line from where it ends
        const { list, k } = variants(lib, cs[i]), g = list[rnd() * list.length | 0], f = X * k / g.xh * size, sl = j() * .05, ox = -(edge(g, 0, 1.6, -1)?.[0] || 0) * f, at = p => [p[0] * f + (g.base - p[1]) * f * sl + ox, (p[1] - g.base) * f + dy]; join = 'ACEHKLMNRUXZ'.includes(cs[i]);
        for (const run of line(g)) capitals.push(Object.assign(run.map(at), { a: run.a, b: run.b }));
        if (join) { const R = at(edge(g, -.05, .4, 1) || [g.w - 2, g.base]); x = R[0] + .24 * X; pen = [R, [x, Math.min(R[1] + .02 * X, -.08 * X)]]; }
        else x = at(edge(g, 0, TALL.includes(cs[i + 1]) ? 1.6 : .95, 1) || [g.w, 0])[0]; // a small letter tucks in under the bar of a T
        continue;
      }
      const ch = cs[i], real = written(lib, ch, join, i < cs.length - 1, last, rnd); let st;
      if (real) st = real.strokes.map(q => copy(q, p => [p[0] * X * size, -p[1] * X * size + dy]));
      else { st = strokesOf((!S.hoop && SP[ch]) || C[ch], ch, S, rnd).map(q => { let was, out; return q.map(p => p === was ? out : (was = p, out = [p[0] * size, p[1] * size + dy])); });
        const y = 'gj'.includes(ch) && traces(lib, 'y')[0]; // g and j end the way this person ends a y
        if (y) { const Y = y.strokes[0], from = Y.findIndex((p, n) => n > 2 && p[0] === Y[n - 1][0] && p[1] === Y[n - 1][1]), at = st[0].findIndex((p, n) => n && p === st[0][n - 1]), q = ch === 'g' ? st[0].findLastIndex((p, n) => n && p === st[0][n - 1]) : at;
          if (from > 0 && q > 0) { const T = Y[from], K = st[0][q]; st[0] = [...st[0].slice(0, q + 1), ...Y.slice(from + 1).map(p => [K[0] + (p[0] - T[0]) * X, K[1] - (p[1] - T[1]) * X])]; if (i < cs.length - 1) { const E = st[0][st[0].length - 1]; if (E[1] < .45 * X) st[0].push([K[0] + .22 * X, Math.min(-.1 * X, E[1] - .15 * X)]); } } } }
      const main = st[0], left = Math.min(main[0][0], real && !join ? Math.min(...main.filter(p => p[1] < 0).map(p => p[0])) : 1e9);
      const rise = join && real ? high ? .2 : 'acdgqso'.includes(ch) ? .14 : ch === 'e' ? .1 : TALL.includes(ch) ? .16 : .24 : join ? .04 : .1; // room for the pen to climb
      const span = real ? real.span.map(v => v * X * size) : reach(st.map(q => q.map(p => [p[0] / X, -p[1] / X]))).map(v => v * X);
      const ox = Math.max(x + rise * X * (1 + j() * .4) - left, join && real ? right + .1 * X - span[0] : -1e9), place = q => { let was, out; return q.map(p => p === was ? out : (was = p, out = [p[0] + ox, p[1]])); };
      const pts = place(main); if (high && join && !real) pts[0][1] = Math.min(pts[0][1], -.7 * X); if (!join) lift(); pen.push(...pts); strokes.push(...st.slice(1).map(place));
      right = ox + span[1]; x = pts[pts.length - 1][0]; high = real ? real.high : 'bovw'.includes(ch); join = true;
      if (real ? real.stop : 'gjy'.includes(ch) && !S.loop) { join = false; lift(); x = Math.max(...pts.map(p => p[0])); }
    }
    lift(); const o = inkUp([...strokes.map(P => curveOf(P, 1)), ...capitals], sw, { ch: word }), w = o.w, l = edge(o, 0, 1.1, -1)?.[0] ?? 0, e = edge(o, 0, 1.1, 1)?.[0] ?? w; o.lb = .1 * X - l; o.adv = e - l + .2 * X; // tails may hang under the neighbours
    mine.set(key, o); return o;
  }

  // First guess at where the writing is in a photo: the inkiest cluster of letter-sized marks
  function guess(rgba, w, h) {
    const { list } = components(inkMap(rgba, w, h), w, h);
    const cs = penOnly(list.slice(1)).filter(c => { const H = c.y1 - c.y0 + 1, W = c.x1 - c.x0 + 1;
      return H > 7 && H < h * .25 && W < w * .5 && c.n < .6 * W * H + 30 && c.x0 > 2 && c.y0 > 2 && c.x1 < w - 3 && c.y1 < h - 3; });
    if (!cs.length) return null;
    const hs = cs.map(c => c.y1 - c.y0).sort((p, q) => p - q), near = 2 * hs[hs.length * .8 | 0], g = cs.map((_, i) => i), root = i => g[i] === i ? i : g[i] = root(g[i]);
    if (cs.length > 3000) return null;
    cs.forEach((a, i) => { for (let j = 0; j < i; j++) { const b = cs[j];
      if (Math.max(a.x0 - b.x1, b.x0 - a.x1) < near && Math.max(a.y0 - b.y1, b.y0 - a.y1) < near) g[root(i)] = root(j); } });
    const box = {}; cs.forEach((c, i) => { const b = box[root(i)] ||= { n: 0, k: 0, x0: w, y0: h, x1: 0, y1: 0 };
      b.n += c.n; b.k++; b.x0 = Math.min(b.x0, c.x0); b.y0 = Math.min(b.y0, c.y0); b.x1 = Math.max(b.x1, c.x1); b.y1 = Math.max(b.y1, c.y1); });
    const b = Object.values(box).sort((p, q) => q.k * q.n - p.k * p.n)[0], P = near * .5;
    const x = Math.max(0, b.x0 - P), y = Math.max(0, b.y0 - P);
    return { x: x / w, y: y / h, w: (Math.min(w, b.x1 + P) - x) / w, h: (Math.min(h, b.y1 + P) - y) / h };
  }

  return { all: Object.keys(F), style, complete, guess, analyse, letters, layout, vary, line, pens: Object.keys(PENS), missing, variants, owners, components, inkMap, trace };
})();
if (typeof module !== 'undefined') module.exports = Hand;
