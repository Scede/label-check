// Scattered hidden mirror key.
//
// A few percent of the mirrors, scattered evenly over the whole design, are
// tilted to a handful of secret "key" angles. The design's own mirrors are
// kept a few degrees away from those angles (a "quiet zone"). Because the key
// mirrors are everywhere, any die-cut piece of any size, cut anywhere and
// turned any way, carries the full key.
//
// With the torch beside the camera, a mirror flashes back into the camera
// when it points straight at the camera. For each camera pixel we know, from
// the phone's tilt sensor and the camera's field of view, which mirror
// direction would point at the camera. So every frame tells us how bright
// the label is for many mirror directions at once. Over a short scan we build
// a map: mirror direction -> typical brightness. A genuine piece shows a
// bright spot at each key direction, surrounded by a dark quiet zone.
(function (root) {
  const RANGE = 30;          // map covers mirror tilts up to +-30 degrees
  const BIN = 1;             // map resolution, degrees
  const NB = 2 * RANGE / BIN + 1;
  const LEVELS = 48;         // brightness histogram levels per map cell (log scale)
  const LMIN = Math.log(0.05), LMAX = Math.log(50);

  const D2R = Math.PI / 180;

  // Device orientation (degrees, W3C order Z-X'-Y'') -> rotation matrix
  // taking phone coordinates to earth coordinates.
  function rotation(alpha, beta, gamma) {
    const a = alpha * D2R, b = beta * D2R, g = gamma * D2R;
    const ca = Math.cos(a), sa = Math.sin(a), cb = Math.cos(b), sb = Math.sin(b), cg = Math.cos(g), sg = Math.sin(g);
    // R = Rz(a) * Rx(b) * Ry(g)
    return [
      ca * cg - sa * sb * sg, -sa * cb, ca * sg + sa * sb * cg,
      sa * cg + ca * sb * sg, ca * cb, sa * sg - ca * sb * cg,
      -cb * sg, sb, cb * cg,
    ];
  }

  function newMap() {
    return { hist: new Uint32Array(NB * NB * LEVELS), count: new Uint32Array(NB * NB), frames: 0 };
  }

  // Add one camera frame to the map.
  // gray: Uint8Array (gw x gh) of brightness, sampled from a square box that
  // lies inside the piece. view: {imgW, imgH, x0, y0, step, fovH} says where
  // that box sits in the full camera image (pixels) and the camera's
  // horizontal field of view in degrees for imgW (portrait: the short side).
  // o: device orientation {alpha, beta, gamma} in degrees.
  function addFrame(map, gray, gw, gh, view, o) {
    const R = rotation(o.alpha || 0, o.beta, o.gamma);
    const f = (view.imgW / 2) / Math.tan(view.fovH * D2R / 2);
    const cx = view.imgW / 2, cy = view.imgH / 2;
    // Normalise by a low percentile of the box so camera auto-exposure and
    // torch strength cancel out, while the key glow (which only covers part
    // of the box at a time) does not.
    const vals = Array.from(gray).sort((p, q) => p - q);
    const ref = Math.max(2, vals[Math.floor(vals.length * 0.3)]);
    for (let j = 0; j < gh; j++) {
      for (let i = 0; i < gw; i++) {
        const x = view.x0 + (i + 0.5) * view.step, y = view.y0 + (j + 0.5) * view.step;
        // Ray from the camera through this pixel, in phone coordinates
        // (rear camera looks along -z; image y runs down = phone -y).
        const dx = (x - cx) / f, dy = -(y - cy) / f, dz = -1;
        const ex = R[0] * dx + R[1] * dy + R[2] * dz;
        const ey = R[3] * dx + R[4] * dy + R[5] * dz;
        const ez = R[6] * dx + R[7] * dy + R[8] * dz;
        if (ez >= -0.05) continue; // ray not heading down to the table
        // A mirror flashes back to the camera when it faces back along the ray.
        const tx = Math.atan2(-ex, -ez) / D2R, ty = Math.atan2(-ey, -ez) / D2R;
        const bx = Math.round((tx + RANGE) / BIN), by = Math.round((ty + RANGE) / BIN);
        if (bx < 0 || by < 0 || bx >= NB || by >= NB) continue;
        const v = Math.max(0.05, gray[j * gw + i] / ref);
        let l = Math.floor((Math.log(v) - LMIN) / (LMAX - LMIN) * LEVELS);
        l = l < 0 ? 0 : l >= LEVELS ? LEVELS - 1 : l;
        const cell = by * NB + bx;
        map.hist[cell * LEVELS + l]++;
        map.count[cell]++;
      }
    }
    map.frames++;
  }

  // Typical brightness of each map cell: a high-ish percentile, so the key
  // glow (present at every spot of the label) counts, while bright flashes of
  // the design (present at only a few spots) don't dominate.
  function summarise(map, q) {
    q = q || 0.6;
    const out = new Float32Array(NB * NB).fill(NaN);
    for (let c = 0; c < NB * NB; c++) {
      const n = map.count[c];
      if (n < 20) continue;
      if (q === 'mean') {   // average brightness: counts a sparse key glow in full
        let sum = 0;
        for (let l = 0; l < LEVELS; l++) sum += map.hist[c * LEVELS + l] * Math.exp(LMIN + (l + 0.5) / LEVELS * (LMAX - LMIN));
        out[c] = sum / n;
        continue;
      }
      let acc = 0, target = n * q;
      for (let l = 0; l < LEVELS; l++) {
        acc += map.hist[c * LEVELS + l];
        if (acc >= target) { out[c] = Math.exp(LMIN + (l + 0.5) / LEVELS * (LMAX - LMIN)); break; }
      }
    }
    return out;
  }

  // Light blur over neighbouring directions to calm tilt-sensor jitter.
  function smooth(img) {
    const out = new Float32Array(NB * NB).fill(NaN);
    for (let y = 0; y < NB; y++) for (let x = 0; x < NB; x++) {
      if (isNaN(img[y * NB + x])) continue;
      let s = 0, n = 0;
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        const yy = y + dy, xx = x + dx;
        if (yy < 0 || xx < 0 || yy >= NB || xx >= NB) continue;
        const v = img[yy * NB + xx];
        if (isNaN(v)) continue;
        const w = (dx || dy) ? ((dx && dy) ? 0.25 : 0.5) : 1;
        s += w * v; n += w;
      }
      out[y * NB + x] = s / n;
    }
    return out;
  }

  function at(img, tx, ty) {
    const bx = Math.round((tx + RANGE) / BIN), by = Math.round((ty + RANGE) / BIN);
    if (bx < 0 || by < 0 || bx >= NB || by >= NB) return NaN;
    return img[by * NB + bx];
  }

  // Smooth (bilinear) lookup between map cells.
  function atSmooth(img, tx, ty) {
    const fx = (tx + RANGE) / BIN, fy = (ty + RANGE) / BIN;
    const x0 = Math.floor(fx), y0 = Math.floor(fy), ax = fx - x0, ay = fy - y0;
    if (x0 < 0 || y0 < 0 || x0 + 1 >= NB || y0 + 1 >= NB) return NaN;
    const v00 = img[y0 * NB + x0], v10 = img[y0 * NB + x0 + 1], v01 = img[(y0 + 1) * NB + x0], v11 = img[(y0 + 1) * NB + x0 + 1];
    if (isNaN(v00) || isNaN(v10) || isNaN(v01) || isNaN(v11)) return at(img, tx, ty);
    return (v00 * (1 - ax) + v10 * ax) * (1 - ay) + (v01 * (1 - ax) + v11 * ax) * ay;
  }

  // Brightness at a key direction (best of a small neighbourhood) versus the
  // quiet zone around it.
  function keyScore(img, kx, ky, opt) {
    let peak = NaN;
    for (let dy = -opt.peakR; dy <= opt.peakR; dy += BIN) for (let dx = -opt.peakR; dx <= opt.peakR; dx += BIN) {
      if (dx * dx + dy * dy > opt.peakR * opt.peakR) continue;
      const v = at(img, kx + dx, ky + dy);
      if (!isNaN(v) && !(v <= peak)) peak = v;
    }
    const ring = [];
    for (let dy = -opt.ringR1; dy <= opt.ringR1; dy += BIN) for (let dx = -opt.ringR1; dx <= opt.ringR1; dx += BIN) {
      const r = Math.hypot(dx, dy);
      if (r < opt.ringR0 || r > opt.ringR1) continue;
      const v = at(img, kx + dx, ky + dy);
      if (!isNaN(v)) ring.push(v);
    }
    if (isNaN(peak) || ring.length < 8) return null;
    ring.sort((p, q) => p - q);
    return peak / ring[Math.floor((ring.length - 1) * (opt.ringQ ?? 0.5))];
  }

  const DEFAULT_OPTS = { q: 0.75, peakR: 0, ringR0: 3, ringR1: 5.5, minScore: 1.3, maxShift: 4.5, tol: 1.5, maxExtra: 2, maxErr: 0.9, nms: 3, darkRing: 2.0, floorQ: 0.1 };

  // Key score for every map cell at once: how much brighter that direction
  // is than the quiet zone around it.
  function scoreMap(img, o) {
    const q = new Float32Array(NB * NB).fill(NaN);
    for (let by = 0; by < NB; by++) for (let bx = 0; bx < NB; bx++) {
      if (isNaN(img[by * NB + bx])) continue;
      const tx = bx * BIN - RANGE, ty = by * BIN - RANGE;
      const s = keyScore(img, tx, ty, o);
      if (s !== null) q[by * NB + bx] = s;
    }
    return q;
  }

  // Find the bright spots in the score map: local peaks, with their centre
  // worked out to a fraction of a degree.
  function findSpots(q, minScore, nms) {
    const spots = [];
    for (let by = 1; by < NB - 1; by++) for (let bx = 1; bx < NB - 1; bx++) {
      const v = q[by * NB + bx];
      if (!(v >= minScore)) continue;
      let isMax = true, sw = 0, sx = 0, sy = 0;
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        const n = q[(by + dy) * NB + bx + dx];
        if ((dx || dy) && n > v) isMax = false;
        if (n > 1) { const w = n - 1; sw += w; sx += w * dx; sy += w * dy; }
      }
      if (!isMax) continue;
      spots.push({ x: (bx + sx / sw) * BIN - RANGE, y: (by + sy / sw) * BIN - RANGE, score: v });
    }
    // Keep only the strongest peak within a few degrees (one spot, one peak).
    spots.sort((p, r) => r.score - p.score);
    const kept = [];
    for (const sp of spots) if (kept.every(k => Math.hypot(k.x - sp.x, k.y - sp.y) > nms)) kept.push(sp);
    return kept;
  }

  // How many keys land on a spot, for one placement of the key pattern.
  function matchCount(pts, sx, sy, spots, tol) {
    let n = 0, err = 0;
    const used = new Set();
    for (const [x, y] of pts) {
      let bd = tol, bi = -1;
      spots.forEach((s, i) => { const d = Math.hypot(s.x - x - sx, s.y - y - sy); if (d <= bd) { bd = d; bi = i; } });
      if (bi >= 0) { n++; err += bd; used.add(bi); }
    }
    return { n, err, used };
  }

  // keysets: {name: [[tiltDegrees, directionDegrees], ...]}
  // Finds the bright spots, then tries every turn of the piece and a small
  // overall shift (the torch sits a little to one side of the camera, which
  // moves every flash by the same couple of degrees) to see how many key
  // directions land on a spot, and whether there are spots that don't belong.
  function verifyKey(map, keysets, opts) {
    const o = Object.assign({}, DEFAULT_OPTS, opts || {});
    const img = smooth(summarise(map, o.q));
    const q = scoreMap(img, o);
    // A key flash sits in a quiet zone: the ring around it is about as dark
    // as the darkest part of the map. Peaks inside the bright artwork have
    // a bright ring and are not candidates, however sharp they look.
    const lit = Array.from(img).filter(v => !isNaN(v)).sort((p, r) => p - r);
    const floor = lit.length ? Math.max(lit[Math.floor(lit.length * o.floorQ)], 1e-6) : 1;
    const spots = findSpots(q, o.minScore, o.nms).filter(sp => {
      const peak = at(img, sp.x, sp.y);
      return !(o.darkRing > 0) || isNaN(peak) || peak / sp.score <= o.darkRing * floor;
    });
    // How much of the area where keys can sit has been seen.
    let seen = 0, total = 0;
    for (const keys of Object.values(keysets)) for (const [t] of keys) for (let a = 0; a < 360; a += 10) {
      total++; if (!isNaN(at(img, t * Math.cos(a * D2R), t * Math.sin(a * D2R)))) seen++;
    }
    const cover = total ? seen / total : 0;
    let best = null;
    const consider = (name, keys, flip, rot, sx, sy, tol) => {
      const pts = keys.map(([t, d]) => { const a = (flip * d + rot) * D2R; return [t * Math.cos(a), t * Math.sin(a)]; });
      const m = matchCount(pts, sx, sy, spots, tol);
      if (!best || m.n > best.n || (m.n === best.n && m.err < best.err)) best = { name, keys, flip, rot, shift: [sx, sy], n: m.n, err: m.err, used: m.used };
    };
    for (const [name, keys] of Object.entries(keysets)) {
      // coarse search
      for (const flip of (o.flips || [1])) for (let rot = 0; rot < 360; rot += 2)
        for (let sy = -o.maxShift; sy <= o.maxShift; sy += 0.5) for (let sx = -o.maxShift; sx <= o.maxShift; sx += 0.5)
          consider(name, keys, flip, rot, sx, sy, o.tol * 1.6);
    }
    if (best) {
      // fine search around the best coarse placement, with the strict tolerance
      const c = best; best = null;
      for (let rot = c.rot - 2; rot <= c.rot + 2; rot += 0.5)
        for (let sy = c.shift[1] - 0.5; sy <= c.shift[1] + 0.5; sy += 0.125) for (let sx = c.shift[0] - 0.5; sx <= c.shift[0] + 0.5; sx += 0.125)
          consider(c.name, c.keys, c.flip, rot, sx, sy, o.tol);
    }
    const res = { cover, frames: map.frames, spots: spots.length, img };
    if (!best || map.frames < 5) return Object.assign(res, { verdict: map.frames < 5 ? 'retry' : 'fail', pass: 0 });
    const K = best.keys.length;
    // Strong spots that are not part of the key count against a pass.
    const matched = spots.filter((sp, i) => best.used.has(i)).map(sp => sp.score).sort((p, r) => p - r);
    const typical = matched.length ? matched[Math.floor(matched.length / 2)] : Infinity;
    const extra = spots.filter((sp, i) => !best.used.has(i) && sp.score >= 0.75 * typical).length;
    const meanErr = best.n ? best.err / best.n : 99;
    Object.assign(res, { design: best.name, rot: best.rot, flip: best.flip, shift: best.shift, pass: best.n, keys: K, extra, meanErr });
    if (best.n >= K - 1 && extra <= o.maxExtra && meanErr <= o.maxErr) res.verdict = 'genuine';
    else if (cover < 0.9) res.verdict = 'incomplete';
    else if (best.n >= Math.ceil(K * 0.6)) res.verdict = 'unclear';
    else res.verdict = 'fail';
    return res;
  }

  // Share of mirror directions out to `radius` degrees seen so far.
  function coverage(map, radius) {
    let seen = 0, total = 0;
    for (let by = 0; by < NB; by++) for (let bx = 0; bx < NB; bx++) {
      const tx = bx * BIN - RANGE, ty = by * BIN - RANGE;
      if (tx * tx + ty * ty > radius * radius) continue;
      total++; if (map.count[by * NB + bx] >= 20) seen++;
    }
    return seen / total;
  }

  const api = { coverage, RANGE, BIN, NB, rotation, newMap, addFrame, summarise, scoreMap, verifyKey, keyScore, DEFAULT_OPTS };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.MirrorKey = api;
})(typeof self !== 'undefined' ? self : this);
