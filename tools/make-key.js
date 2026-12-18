// Makes a new random key: 8 directions, tilt 6-14 degrees, at least 7.5 degrees apart.
// Usage: node tools/make-key.js  (prints JSON; keep it private)
const { randomInt } = require('crypto');
const r = () => randomInt(0, 1e9) / 1e9;
let ks = [], tries = 0;
while (ks.length < 8) {
  if (++tries > 5000) { ks = []; tries = 0; }
  const t = 6 + r() * 8, d = r() * 360, v = [t * Math.cos(d * Math.PI / 180), t * Math.sin(d * Math.PI / 180)];
  if (ks.every(([t2, d2]) => Math.hypot(v[0] - t2 * Math.cos(d2 * Math.PI / 180), v[1] - t2 * Math.sin(d2 * Math.PI / 180)) > 7.5)) ks.push([+t.toFixed(1), Math.round(d)]);
}
console.log(JSON.stringify(ks));
