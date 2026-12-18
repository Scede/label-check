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
