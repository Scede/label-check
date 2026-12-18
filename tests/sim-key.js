// Simulates phone camera frames of die-cut pieces and checks the scattered
// key reader. Run: node tests/sim-key.js
const K = require('../key.js');
const D2R = Math.PI / 180;



let seed = (Date.now() % 100000) + 11;
const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
const gauss = () => Math.sqrt(-2 * Math.log(rnd() + 1e-12)) * Math.cos(2 * Math.PI * rnd());
const hash = (a, b) => { let h = (Math.imul(a | 0, 73856093) ^ Math.imul(b | 0, 19349663)) >>> 0; h = Math.imul(h ^ (h >>> 13), 1274126177) >>> 0; return (h & 0xffff) / 0xffff; };
// Test keys are made fresh each run, so no real key is ever written here.
function randomKey() {
  let ks = [], tries = 0;
  while (ks.length < 8) {
    if (++tries > 5000) { ks = []; tries = 0; }
    const t = 6 + rnd() * 8, d = rnd() * 360, v = [t * Math.cos(d * D2R), t * Math.sin(d * D2R)];
    if (ks.every(([t2, d2]) => Math.hypot(v[0] - t2 * Math.cos(d2 * D2R), v[1] - t2 * Math.sin(d2 * D2R)) > 7.5)) ks.push([t, d]);
  }
  return ks;
}
const KEYSET = randomKey(), OTHER = randomKey();
const keyVec = ([t, d]) => [t * Math.cos(d * D2R), t * Math.sin(d * D2R)];

function makePiece(kind, o = {}) {
  const keys = (o.keys || (kind === 'wrongkeys' ? OTHER : KEYSET)).map(keyVec);
  const withKeys = ['genuine', 'clone', 'wrongkeys'].includes(kind);
  const notch = withKeys;
  const amp = o.amp ?? 18, P = [7, 11, 9];
  return {
    kind, w: o.size?.[0] ?? 30, h: o.size?.[1] ?? 30, yaw: o.yaw ?? 0, cut: o.cut ?? [0, 0], keyFrac: o.keyFrac ?? 0.05,
    sigma: kind === 'clone' ? 1.4 : 1.0,
    keys: withKeys ? keys : [],
    designTilt(u, v) { // wallpaper slope field, degrees
      let gx = amp * (Math.cos(2 * Math.PI * u / P[0]) + 0.6 * Math.cos(2 * Math.PI * (u + v) / P[2]));
      let gy = amp * (Math.cos(2 * Math.PI * v / P[1]) + 0.6 * Math.cos(2 * Math.PI * (u + v) / P[2]));
      if (notch) for (const [kx, ky] of keys) { const dx = gx - kx, dy = gy - ky, r = Math.hypot(dx, dy); if (r < 6) { const s = 6 / Math.max(r, 1e-3); gx = kx + dx * s; gy = ky + dy * s; } }
      return [gx, gy];
    },
    albedo(u, v) { return 0.35 + 0.3 * hash(Math.floor(u * 2), Math.floor(v * 2)); },
  };
}

function lobe(hx, hy, nx, ny, s) { const d2 = (hx - nx) ** 2 + (hy - ny) ** 2; return Math.exp(-d2 / (2 * s * s)); }

// Render one frame (portrait w x h) of the piece lying flat at the origin.
function render(piece, ori, cam, view, gw, gh = gw) {
  const w = cam.w, h = cam.h, f = (w / 2) / Math.tan(cam.trueFov * D2R / 2);
  const R = K.rotation(ori.alpha, ori.beta, ori.gamma);
  const fw = [-R[2], -R[5], -R[8]]; // camera forward in earth coords
  const dist = cam.dist;
  const P = [cam.aim[0] - dist * fw[0], cam.aim[1] - dist * fw[1], cam.aim[2] - dist * fw[2]];
  // torch offset ~10 mm along phone x
  const T = [P[0] + 10 * R[0], P[1] + 10 * R[3], P[2] + 10 * R[6]];
  const out = new Float32Array(gw * gh);
  const cy = Math.cos(-piece.yaw * D2R), sy = Math.sin(-piece.yaw * D2R);
  for (let j = 0; j < gh; j++) for (let i = 0; i < gw; i++) {
    const x = view.x0 + (i + 0.5) * view.step, y = view.y0 + (j + 0.5) * view.step, o = j * gw + i;
    const dx = (x - w / 2) / f, dy = -(y - h / 2) / f, dz = -1;
    const ex = R[0] * dx + R[1] * dy + R[2] * dz, ey = R[3] * dx + R[4] * dy + R[5] * dz, ez = R[6] * dx + R[7] * dy + R[8] * dz;
    if (ez >= 0) { out[o] = 0.1; continue; }
    const t = -P[2] / ez, X = P[0] + t * ex, Y = P[1] + t * ey;
    // piece coordinates
    const lx = cy * X - sy * Y, ly = sy * X + cy * Y;
    if (Math.abs(lx) > piece.w / 2 || Math.abs(ly) > piece.h / 2) { out[o] = 0.25 * (0.9 + 0.2 * hash(X * 3, Y * 3)); continue; }
    const u = lx + piece.cut[0], v = ly + piece.cut[1];
    const alb = piece.albedo(u, v);
    if (piece.kind === 'print') { out[o] = alb; continue; }
    // half vector between directions to camera and torch, in piece frame
    let Vx = P[0] - X, Vy = P[1] - Y, Vz = P[2]; let n = Math.hypot(Vx, Vy, Vz); Vx /= n; Vy /= n; Vz /= n;
    let Lx = T[0] - X, Ly = T[1] - Y, Lz = T[2]; n = Math.hypot(Lx, Ly, Lz); Lx /= n; Ly /= n; Lz /= n;
    let Hx = Vx + Lx, Hy = Vy + Ly, Hz = Vz + Lz;
    const hx0 = cy * Hx - sy * Hy, hy0 = sy * Hx + cy * Hy;
    const hx = Math.atan2(hx0, Hz) / D2R, hy = Math.atan2(hy0, Hz) / D2R;
    const S = 100, s = piece.sigma;
    let spec = 0;
    if (piece.kind === 'foil') {
      for (let k = 0; k < 6; k++) { const nx = (hash(u * 4 + k, v * 4) * 2 - 1) * 25, ny = (hash(u * 4, v * 4 + 7 * k) * 2 - 1) * 25; spec += 0.08 * lobe(hx, hy, nx, ny, 1); }
    } else {
      const fk = piece.keys.length ? piece.keyFrac / piece.keys.length : 0;
      piece.keys.forEach(([kx, ky], k) => { spec += fk * (0.4 + 1.2 * hash(u * 2 + 31 * k, v * 2)) * lobe(hx, hy, kx, ky, s); });
      const [gx, gy] = piece.designTilt(u, v), sd = 2, st = Math.hypot(s, sd);
      spec += (1 - fk * piece.keys.length) * (s * s / (st * st)) * lobe(hx, hy, gx, gy, st);
    }
    out[o] = alb * 0.5 + S * spec;
  }
  // auto exposure, clipping, noise
  const sorted = Array.from(out).sort((a, b) => a - b);
  const gain = 200 / Math.max(0.2, sorted[Math.floor(sorted.length * 0.95)]) * (0.85 + 0.3 * rnd());
  const g8 = new Uint8Array(gw * gh);
  for (let i = 0; i < gw * gh; i++) g8[i] = Math.max(0, Math.min(255, Math.round(out[i] * gain + 2 * gauss())));
  return g8;
}

function scan(piece, opt = {}) {
  const cam = { w: 720, h: 960, trueFov: opt.trueFov ?? 66, dist: opt.dist ?? 120, aim: [0, 0, 0] };
  // The user sizes the box to sit inside the piece: 70% of its short side.
  const fpx = (cam.w / 2) / Math.tan(66 * D2R / 2);
  const side = Math.min(piece.w, piece.h) * 0.7 / cam.dist * fpx, gw = 40;
  const view = { imgW: cam.w, imgH: cam.h, x0: cam.w / 2 - side / 2, y0: cam.h / 2 - side / 2, step: side / gw, fovH: 66 };
  const map = K.newMap();
  const steps = opt.steps ?? 90, rad = opt.rad ?? 14, sens = opt.sensorNoise ?? 1;
  for (let i = 0; i < steps; i++) {
    const a = i / steps * 2 * Math.PI, r = rad * Math.min(1, i / 10);
    const ori = { alpha: 3 * Math.sin(a / 2) + (opt.alpha0 ?? 0), beta: r * Math.sin(a), gamma: r * Math.cos(a) };
    cam.aim = [(rnd() - 0.5) * 4, (rnd() - 0.5) * 4, 0];
    const g = render(piece, ori, cam, view, gw);
    K.addFrame(map, g, gw, gw, view, { alpha: ori.alpha + sens * gauss(), beta: ori.beta + sens * gauss(), gamma: ori.gamma + sens * gauss() }, 66);
  }
  return K.verifyKey(map, { 'test key': KEYSET });
}

module.exports = { makePiece, render, scan, KEYSET };

if (require.main === module) {
  const cases = [
    ['genuine 30x30 mm', () => makePiece('genuine')],
    ['genuine small 12x18 mm, turned 37 deg, odd cut', () => makePiece('genuine', { size: [12, 18], yaw: 37, cut: [13.3, -5.1] })],
    ['genuine large 60x40 mm, turned 200 deg', () => makePiece('genuine', { size: [60, 40], yaw: 200, cut: [-40, 22] })],
    ['genuine, key mirrors only 3%', () => makePiece('genuine', { keyFrac: 0.03 })],
    ['clone moulded from a real piece', () => makePiece('clone')],
    ['flat print / photocopy', () => makePiece('print')],
    ['look-alike micromirror design, no key', () => makePiece('lookalike')],
    ['holographic foil / glitter', () => makePiece('foil')],
    ['micromirror with a different key', () => makePiece('wrongkeys')],
  ];
  const extra = [
    ['genuine, phone camera FOV 60 (app assumes 66)', () => makePiece('genuine'), { trueFov: 60 }],
    ['genuine, phone camera FOV 74 (app assumes 66)', () => makePiece('genuine'), { trueFov: 74 }],
    ['genuine, noisier tilt sensor (2 deg)', () => makePiece('genuine'), { sensorNoise: 2 }],
    ['genuine, held close (70 mm)', () => makePiece('genuine'), { dist: 70 }],
    ['genuine, held flat only (no tilting)', () => makePiece('genuine'), { rad: 0 }],
  ];
  const runs = +(process.env.RUNS || 4);
  for (const [name, mk, opt] of [...cases, ...extra]) {
    const v = {}; const det = [];
    for (let r = 0; r < runs; r++) {
      const res = scan(mk(), Object.assign({ alpha0: rnd() * 360 }, opt || {}));
      v[res.verdict] = (v[res.verdict] || 0) + 1;
      det.push(`${res.pass}/${res.keys || 8} err ${(res.meanErr ?? 0).toFixed(2)} x${res.extra ?? '-'}, seen ${Math.round(res.cover * 100)}%`);
    }
    console.log(name.padEnd(50), JSON.stringify(v).padEnd(28), det.join(' | '));
  }
}
