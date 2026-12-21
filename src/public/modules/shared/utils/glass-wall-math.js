const clamp = (n, low = 0, high = 1) => Math.min(high, Math.max(low, Number.isFinite(n) ? n : low));
const dimension = n => Math.max(1, Number.isFinite(n) ? n : 1);

// Use whole refresh intervals to avoid alternating short and long steps on
// 144/165 Hz displays. Allow timestamp rounding at 100 Hz and its multiples.
export function glassFrameDelta(last, now) {
  if (last === null) return 0;
  const elapsed = now - last;
  return elapsed < 9.6 ? null : Math.min(0.05, elapsed / 1000);
}

export function createGlassPaneLayout(width, height) {
  width = dimension(width);
  height = dimension(height);
  const mobile = width <= 640;
  const columns = mobile ? [0.39] : width <= 1024 ? [0.24, 0.68] : [0.17, 0.46, 0.81];
  const rows = mobile || height > 1000 && width > 1024 ? [0.22, 0.73] : [0.36];
  const verticalSeams = columns.map(x => x * width);
  const horizontalSeams = rows.map(y => y * height);
  const xs = [0, ...verticalSeams, width];
  const ys = [0, ...horizontalSeams, height];
  const panes = [];
  for (let j = 0; j < ys.length - 1; j++) {
    for (let i = 0; i < xs.length - 1; i++) {
      const angle = 2.4 * i + 3.6 * j + 0.8;
      panes.push({
        id: `pane-${j}-${i}`, x: xs[i], y: ys[j], w: xs[i + 1] - xs[i], h: ys[j + 1] - ys[j],
        tintShift: Math.sin(angle) * 0.012, bevelStrength: 0.78 + Math.cos(angle) * 0.16,
      });
    }
  }
  return { width, height, verticalSeams, horizontalSeams, panes };
}

export function createMistField(cols = 96, rows = 60) {
  cols = Math.floor(dimension(cols));
  rows = Math.floor(dimension(rows));
  const base = new Float32Array(cols * rows);
  for (let i = 0; i < base.length; i++) {
    const x = (i % cols + 0.5) / cols - 0.5;
    const y = (Math.floor(i / cols) + 0.5) / rows - 0.5;
    const variation = Math.sin(15 * x + 4 * y) * Math.cos(18 * y - x) * 0.034;
    base[i] = clamp(0.29 + 1.65 * x * x + 1.9 * y * y + variation * 1.6);
  }
  const pixels = Uint8Array.from(base, value => Math.round(value * 255));
  return { cols, rows, data: base.slice(), base, pixels, dirty: true };
}

export function stampMistWipe(field, nx, ny, radius = 0.06, strength = 1) {
  stampMistTrail(field, nx, ny, nx, ny, radius, strength);
}

export function stampMistTrail(field, x0, y0, x1, y1, radius = 0.045, strength = 1) {
  const { cols, rows, data, base } = field;
  // Interpolate at each cell's nearest point on the stroke. Overlapping samples
  // would otherwise darken the ends and make long strokes depend on event rate.
  const aspect = field.aspect || 1;
  const ax = clamp(x0) * aspect;
  const ay = clamp(y0);
  const bx = clamp(x1) * aspect;
  const by = clamp(y1);
  const dx = bx - ax;
  const dy = by - ay;
  // Feather across each texel without widening vertical trails on tall screens.
  const r = clamp(radius);
  const rx = Math.max(r + .6 * aspect / cols, 1.15 * aspect / cols);
  const ry = Math.max(r + .6 / rows, 1.15 / rows);
  const ux = dx / rx;
  const uy = dy / ry;
  const length2 = ux * ux + uy * uy;
  const core = Math.max(0, .45 - Math.max(aspect / cols, 1 / rows) / Math.max(rx, ry));
  const amount = clamp(strength);
  const left = Math.max(0, Math.floor((Math.min(ax, bx) - rx) * cols / aspect));
  const right = Math.min(cols, Math.ceil((Math.max(ax, bx) + rx) * cols / aspect));
  const top = Math.max(0, Math.floor((Math.min(ay, by) - ry) * rows));
  const bottom = Math.min(rows, Math.ceil((Math.max(ay, by) + ry) * rows));
  for (let j = top; j < bottom; j++) {
    for (let i = left; i < right; i++) {
      const x = ((i + 0.5) * aspect / cols - ax) / rx;
      const y = ((j + 0.5) / rows - ay) / ry;
      const t = length2 ? clamp((x * ux + y * uy) / length2) : 0;
      const distance = Math.hypot(x - ux * t, y - uy * t);
      const f = clamp((1 - distance) / (1 - core));
      if (f <= 0) continue;
      const k = j * cols + i;
      // Overlapping frames must not turn a translucent film into a full wipe.
      data[k] = Math.min(data[k], base[k] * (1 - amount * f * f * (3 - 2 * f)));
      field.pixels[k] = Math.round(data[k] * 255);
    }
  }
  field.dirty = true;
}

export function stepMistCondensation(field, dt) {
  const { data, base, pixels } = field;
  const rate = -Math.expm1(-clamp(dt, 0, 10) / 2.25);
  if (!rate) return false;
  let changed = false;
  for (let i = 0; i < data.length; i++) {
    const delta = base[i] - data[i];
    if (!delta) continue;
    const previous = data[i];
    data[i] = Math.abs(delta) < 0.001 ? base[i] : clamp(previous + delta * rate);
    pixels[i] = Math.round(data[i] * 255);
    if (data[i] !== previous) changed = true;
  }
  field.dirty ||= changed;
  return changed;
}

// A local seed keeps the glass stable across remounts and independent of other effects.
function random(system) {
  system.seed = (Math.imul(system.seed, 1664525) + 1013904223) >>> 0;
  return system.seed / 4294967296;
}

const SLIDE_THRESHOLD_PX = 2.65;
const SLIDE_CAP_PX = 4.2;

function resetDrop(drop, system, respawn = false) {
  const rand = () => random(system);
  const { width, height, layout } = system;
  const seam = list => list[Math.floor(rand() * list.length)];
  const bias = rand();
  let x = rand();
  let y = rand();
  if (bias < 0.35) x = rand() < 0.5 ? x * 0.16 : 1 - x * 0.16;
  else if (bias < 0.53) x = seam(layout.verticalSeams) / width + (x - 0.5) * 0.06;
  if (respawn) y = rand() * 0.72;
  else if (rand() < 0.26) y = rand() < 0.5 ? y * 0.18 : 1 - y * 0.18;
  // Redistribute some moisture to the margins, preserving clusters along joints.
  if (x > .05 && x < .38 && y > .14 && y < .86 &&
      layout.verticalSeams.every(s => Math.abs(x * width - s) > 14) &&
      layout.horizontalSeams.every(s => Math.abs(y * height - s) > 14) && rand() < .42) {
    x = rand() < .25 ? rand() * .05 : .62 + rand() * .37;
  }
  const rPx = respawn ? 0.85 + rand() * 0.75 : 0.85 + rand() ** 2 * 1.75;
  drop.x = clamp(x, 0.008, 0.992);
  drop.y = clamp(y);
  drop.r = rPx / height;
  drop.stretch = 1 + rand() * 0.15;
  drop.phase = rand();
  drop.opacity = 0.54 + rand() * 0.36;
  drop.growth = 0.014 + rand() ** 2 * 0.088;
  drop.sliding = false;
  drop.vx = 0;
  drop.vy = 0;
  return drop;
}

export function createDropletSystem(width, height, isMobile = false) {
  const layout = createGlassPaneLayout(width, height);
  const system = {
    width: layout.width, height: layout.height, layout, isMobile, seed: 0x47a55, time: 0, hasSliding: false,
  };
  const count = Math.round(clamp(layout.width * layout.height / (isMobile ? 7500 : 5600), isMobile ? 35 : 75, isMobile ? 95 : 260));
  system.staticBeads = Array.from({ length: count }, () => resetDrop({}, system));
  system.runners = [];
  return system;
}

function sampleMist(field, x, y) {
  if (!field?.data?.length) return 1;
  const i = Math.min(field.cols - 1, Math.max(0, Math.floor(x * field.cols)));
  const j = Math.min(field.rows - 1, Math.max(0, Math.floor(y * field.rows)));
  return field.data[j * field.cols + i];
}

export function stepDropletSystem(system, dt, mistField) {
  dt = clamp(dt, 0, 0.05);
  if (!dt) return;
  system.time += dt;
  const { width, height, staticBeads, isMobile } = system;
  const aspect = width / height;
  const minR = 0.85 / height;
  const slideR = SLIDE_THRESHOLD_PX / height;
  const capR = SLIDE_CAP_PX / height;
  const maxSliders = isMobile ? 2 : 4;
  const vyEase = 1 - Math.exp(-3.8 * dt);
  const vxEase = 1 - Math.exp(-8 * dt);
  let activeSliders = 0;
  for (let i = 0; i < staticBeads.length; i++) {
    if (staticBeads[i].sliding) activeSliders++;
  }
  for (let i = 0; i < staticBeads.length; i++) {
    const bead = staticBeads[i];
    if (!bead.sliding) {
      const m = sampleMist(mistField, bead.x, bead.y);
      if (m < 0.14) {
        bead.r = Math.max(minR, bead.r - (0.35 / height) * dt);
        continue;
      }
      bead.r += (bead.growth * (0.35 + 0.65 * m) / height) * dt;
      if (bead.r >= slideR) {
        if (activeSliders < maxSliders && bead.y < 0.88) {
          bead.sliding = true;
          bead.vy = 0.018;
          bead.vx = 0;
          bead.stretch = 1.2;
          bead.opacity = 0.94;
          activeSliders++;
        } else {
          bead.r = (SLIDE_THRESHOLD_PX - 0.02) / height;
        }
      }
      continue;
    }
    const prevX = bead.x;
    const prevY = bead.y;
    const targetVy = 0.028 + bead.r * height * 0.016;
    const phase = bead.phase * 6.283;
    const drift = Math.sin(phase + prevY * 41) * 0.65 + Math.sin(phase * 2.4 + prevY * 107) * 0.35;
    bead.vy += (targetVy - bead.vy) * vyEase;
    bead.vx += (drift * bead.vy * 0.085 - bead.vx) * vxEase;
    bead.x = clamp(prevX + bead.vx * dt / aspect, 0.008, 0.992);
    bead.y = clamp(prevY + bead.vy * dt);
    bead.stretch = clamp(1.2 + bead.vy * 2.2, 1.2, 1.42);
    if (bead.y > prevY + 1e-7) {
      if (mistField) stampMistTrail(mistField, prevX, prevY, bead.x, bead.y, bead.r * 0.85, 0.78);
      for (let j = 0; j < staticBeads.length; j++) {
        const other = staticBeads[j];
        if (other === bead || other.sliding) continue;
        const reach = bead.r + other.r;
        if (other.y < prevY - reach || other.y > bead.y + reach) continue;
        const t = clamp((other.y - prevY) / (bead.y - prevY));
        const dx = (prevX + (bead.x - prevX) * t - other.x) * aspect;
        const dy = prevY + (bead.y - prevY) * t - other.y;
        if (dx * dx + dy * dy > reach * reach) continue;
        bead.r = Math.min(capR, Math.cbrt(bead.r ** 3 + other.r ** 3));
        bead.vy = Math.min(0.16, bead.vy + 0.008);
        resetDrop(other, system, true);
      }
    }
    if (bead.y >= 1) {
      resetDrop(bead, system, true);
      activeSliders = Math.max(0, activeSliders - 1);
    }
  }
  system.hasSliding = activeSliders > 0;
}

export function extractSoftPhotoTint(rgbSamples, themeMode = "light") {
  const dark = themeMode === "dark";
  const paper = dark ? [20, 23, 26] : [246, 244, 239];
  const sum = [0, 0, 0];
  let count = 0;
  for (const pixel of Array.isArray(rgbSamples) ? rgbSamples : []) {
    const rgb = [pixel?.r, pixel?.g, pixel?.b];
    if (!rgb.every(n => Number.isFinite(n) && n >= 0 && n <= 255)) continue;
    rgb.forEach((n, i) => { sum[i] += n; });
    count++;
  }
  const mean = sum.map(n => n / (count || 1));
  const gray = mean[0] * 0.213 + mean[1] * 0.715 + mean[2] * 0.072;
  const chroma = (Math.max(...mean) - Math.min(...mean)) / 255;
  const [r, g, b] = paper.map((p, i) => {
    const muted = gray + (mean[i] - gray) * 0.48;
    return clamp((p + (muted - p) * (count ? dark ? 0.13 : 0.18 : 0)) / 255);
  });
  return { r, g, b, strength: count ? 0.24 + chroma * 0.16 : 0 };
}
