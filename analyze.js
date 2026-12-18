// Label check maths. No camera code here, so it can be tested on its own.
// A frame is an array of GRID*GRID average brightness values (0-255) taken
// from the box on screen. A genuine micromirror label throws the torch light
// back in sharp, patterned flashes as the phone tilts, so parts of the label
// get much brighter or darker compared with the rest. A flat print or
// photocopy barely changes its pattern.
(function (root) {
  const DEFAULTS = {
    cellSwing: 0.35,   // how much a cell must change (relative to the label average) to count as "flashing"
    activeGenuine: 0.15, // share of cells that must flash for "genuine"
    activeUnclear: 0.07, // share for "unclear, try again"
    glintGenuine: 1.8, // brightest cells must reach this many times the typical cell
    minFrames: 20,
    minLight: 12,
  };

  function pct(sorted, p) {
    const i = Math.min(sorted.length - 1, Math.max(0, Math.round(p * (sorted.length - 1))));
    return sorted[i];
  }

  function analyze(frames, opts) {
    const o = Object.assign({}, DEFAULTS, opts || {});
    if (!frames || frames.length < o.minFrames) {
      return { verdict: 'retry', reason: 'Not enough camera frames. Hold the phone steady over the label and try again.' };
    }
    const n = frames[0].length;
    const means = frames.map(f => { let s = 0; for (let i = 0; i < n; i++) s += f[i]; return s / n; });
    const avgLight = means.reduce((a, b) => a + b, 0) / means.length;
    if (avgLight < o.minLight) {
      return { verdict: 'retry', reason: 'Too dark. Make sure the torch is on and the label fills the box.', avgLight };
    }
    // Relative pattern: each cell divided by the frame average. This cancels the
    // camera's automatic brightness changes.
    const rel = frames.map((f, t) => { const m = means[t] || 1; return Array.from(f, v => v / m); });
    const swings = new Array(n);
    for (let c = 0; c < n; c++) {
      const s = rel.map(r => r[c]).sort((a, b) => a - b);
      swings[c] = pct(s, 0.95) - pct(s, 0.05);
    }
    const active = swings.filter(s => s > o.cellSwing).length / n;
    let glint = 0;
    for (const f of frames) {
      const s = Array.from(f).sort((a, b) => a - b);
      const med = Math.max(1, pct(s, 0.5));
      glint = Math.max(glint, pct(s, 0.95) / med);
    }
    let verdict;
    if (active >= o.activeGenuine && glint >= o.glintGenuine) verdict = 'genuine';
    else if (active >= o.activeUnclear) verdict = 'unclear';
    else verdict = 'fail';
    return { verdict, active, glint, avgLight, swings, frames: frames.length };
  }

  const api = { analyze, DEFAULTS };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.LabelCheck = api;
})(typeof self !== 'undefined' ? self : this);

// ---------------------------------------------------------------------------
// Hidden mirror code
// A square patch of CODE_N x CODE_N cells. The four corner cells are flat
// (tilt 0) and act as reference marks. Every other cell's mirrors are all
// tilted the same way, to one of 8 directions (SYMBOLS), each TILT degrees
// from flat. With the torch beside the camera, a cell flashes when the phone
// looks at it along its mirrors' tilt, so the phone angle at which each cell
// flashes reveals its symbol.
(function (root) {
  const CODE_N = 6;
  const TILT = 15; // degrees from flat
  const SYMBOLS = Array.from({ length: 8 }, (_, k) => {
    const a = k * Math.PI / 4;
    return [Math.round(TILT * Math.cos(a) * 100) / 100, Math.round(TILT * Math.sin(a) * 100) / 100];
  });
  const CORNERS = [0, CODE_N - 1, CODE_N * (CODE_N - 1), CODE_N * CODE_N - 1];
  const DATA = Array.from({ length: CODE_N * CODE_N }, (_, i) => i).filter(i => !CORNERS.includes(i));

  const BIN = 2, RANGE = 26, NB = Math.round(2 * RANGE / BIN) + 1;
  const binOf = v => Math.round((Math.max(-RANGE, Math.min(RANGE, v)) + RANGE) / BIN);

  // Turn a design name into a code (32 symbols, 0-7). Real codes will come
  // from the design software; this is for demos and tests.
  function codeFromName(name) {
    let h = 2166136261;
    const out = [];
    for (let i = 0; out.length < DATA.length; i++) {
      h ^= name.charCodeAt(i % name.length) + i; h = Math.imul(h, 16777619) >>> 0;
      out.push(h % 8);
    }
    return out;
  }

  // Tilt (x, y in degrees) of every cell for a code, corners flat.
  function tiltsForCode(code) {
    const t = Array.from({ length: CODE_N * CODE_N }, () => [0, 0]);
    DATA.forEach((cell, k) => { t[cell] = SYMBOLS[code[k]].slice(); });
    return t;
  }

  // samples: [{ax, ay, cells}] where ax, ay = viewing angle in degrees
  // (from the tilt sensor) and cells = brightness of each code cell.
  function readCode(samples) {
    const nc = CODE_N * CODE_N;
    const sum = Array.from({ length: nc }, () => new Float32Array(NB * NB));
    const hits = new Uint16Array(NB * NB);
    for (const s of samples) {
      const sorted = Array.from(s.cells).sort((a, b) => a - b);
      const med = Math.max(1, sorted[Math.floor(sorted.length / 2)]);
      const b = binOf(s.ay) * NB + binOf(s.ax);
      hits[b]++;
      for (let c = 0; c < nc; c++) {
        const r = s.cells[c] / med;
        sum[c][b] += r;
      }
    }
    // Average brightness of each cell at each phone angle, lightly smoothed
    // over neighbouring angles to soften tilt-sensor jitter.
    const grid = sum.map(g => {
      const out = new Float32Array(NB * NB);
      for (let y = 0; y < NB; y++) for (let x = 0; x < NB; x++) {
        let s = 0, n = 0;
        for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
          const yy = y + dy, xx = x + dx;
          if (yy < 0 || xx < 0 || yy >= NB || xx >= NB) continue;
          const b = yy * NB + xx, w = (dx || dy) ? 0.5 : 1;
          if (hits[b]) { s += w * g[b] / hits[b]; n += w; }
        }
        if (n) out[y * NB + x] = s / n;
      }
      return out;
    });
    const visited = [];
    for (let b = 0; b < NB * NB; b++) if (hits[b]) visited.push(b);
    const peaks = grid.map(g => {
      let best = -1, bv = 0;
      const vals = visited.map(b => g[b]).sort((a, b) => a - b);
      const base = vals.length ? Math.max(0.2, vals[Math.floor(vals.length / 2)]) : 1;
      for (const b of visited) if (g[b] > bv) { bv = g[b]; best = b; }
      if (best < 0) return null;
      // Weighted centre of the peak for sub-bin accuracy.
      const by = Math.floor(best / NB), bx = best % NB;
      let sw = 0, sx = 0, sy = 0;
      for (const b of visited) {
        const y = Math.floor(b / NB), x = b % NB;
        if (Math.abs(x - bx) <= 2 && Math.abs(y - by) <= 2 && g[b] > base + 0.6 * (bv - base)) {
          const w = g[b] - base; sw += w; sx += w * x; sy += w * y;
        }
      }
      return { ax: (sx / sw) * BIN - RANGE, ay: (sy / sw) * BIN - RANGE, strength: bv / base };
    });
    return { peaks, visited: visited.map(b => [(b % NB) * BIN - RANGE, Math.floor(b / NB) * BIN - RANGE]) };
  }

  // Share of the 8 code directions the phone has passed close to.
  function coverage(visited) {
    return SYMBOLS.filter(([x, y]) => visited.some(([vx, vy]) => Math.hypot(vx - x, vy - y) <= 3)).length / SYMBOLS.length;
  }

  // Compare what was read with the known codes.
  function verifyCode(samples, known, opts) {
    const o = Object.assign({ minStrength: 2.2, snap: 5.5, minMatch: 0.7, maxWrong: 0.25, failWrong: 0.4, minCover: 0.75 }, opts || {});
    const { peaks, visited } = readCode(samples);
    const cover = coverage(visited);
    const cornersOk = CORNERS.map(c => peaks[c]).filter(p => p && p.strength >= o.minStrength);
    if (cornersOk.length < 2) {
      return { verdict: cover < o.minCover ? 'incomplete' : 'fail', reason: 'nomarks', cover };
    }
    // The corner marks should flash looking straight down; any offset is the
    // label or phone not being level, so remove it.
    const offX = cornersOk.reduce((a, p) => a + p.ax, 0) / cornersOk.length;
    const offY = cornersOk.reduce((a, p) => a + p.ay, 0) / cornersOk.length;
    // The label may sit in the box turned by a quarter turn, or a few degrees
    // off square. Try each quarter turn plus small twists and keep the best.
    const N = CODE_N;
    const screenCell = (i, k, f) => { // label cell i -> screen cell after k quarter turns (f: mirrored)
      let x = i % N, y = Math.floor(i / N);
      if (f) x = N - 1 - x;
      for (let j = 0; j < k; j++) { const t = x; x = N - 1 - y; y = t; }
      return y * N + x;
    };
    let bestName = null, bestRes = null, bestRead = null, bestTurn = null;
    // Mirrored versions are tried too, in case the phone's tilt sensor and the
    // design software count angles in opposite directions.
    for (const f of [false, true]) for (let k = 0; k < 4; k++) for (const twist of [0, 3, -3, 6, -6, 9, -9, 12, -12]) {
      const a = -(k * 90 + twist) * Math.PI / 180, ca = Math.cos(a), sa = Math.sin(a);
      const read = DATA.map(c => {
        const p = peaks[screenCell(c, k, f)];
        if (!p || p.strength < o.minStrength) return -1;
        const x0 = (p.ax - offX) * (f ? -1 : 1), y0 = p.ay - offY;
        const x = x0 * ca - y0 * sa, y = x0 * sa + y0 * ca;
        let best = -1, bd = 1e9;
        SYMBOLS.forEach(([sx, sy], j) => { const d = Math.hypot(x - sx, y - sy); if (d < bd) { bd = d; best = j; } });
        return bd <= o.snap ? best : -2; // -2: flashed, but at no code angle
      });
      for (const [name, code] of Object.entries(known)) {
        let ok = 0, wrong = 0;
        read.forEach((s, j) => { if (s === code[j]) ok++; else if (s !== -1) wrong++; });
        if (!bestRes || ok - wrong > bestRes.ok - bestRes.wrong) {
          bestName = name; bestRes = { ok, wrong }; bestRead = read; bestTurn = k * 90 + twist;
        }
      }
    }
    const read = bestRead;
    const n = DATA.length;
    const unread = read.filter(s => s === -1).length;
    const res = { cover, read, turn: bestTurn, design: bestName, match: bestRes.ok / n, wrong: bestRes.wrong / n, unread: unread / n, offset: [offX, offY] };
    // A random or copied-by-eye pattern matches about 1 cell in 8, so even
    // 70% matching is far beyond chance (odds well under 1 in a billion).
    if (res.match >= o.minMatch && res.wrong <= o.maxWrong) res.verdict = 'genuine';
    else if (res.wrong > o.failWrong) res.verdict = 'fail';
    else if (cover < o.minCover) res.verdict = 'incomplete';
    else res.verdict = res.match < 0.4 ? 'fail' : 'unclear';
    return res;
  }

  const api = { CODE_N, TILT, SYMBOLS, CORNERS, DATA, codeFromName, tiltsForCode, readCode, verifyCode, coverage };
  if (typeof module !== 'undefined' && module.exports) Object.assign(module.exports, api);
  else Object.assign(root.LabelCheck, api);
})(typeof self !== 'undefined' ? self : this);
