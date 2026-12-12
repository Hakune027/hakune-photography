import {
  DEFAULT_SEASONAL_ATMOSPHERE,
  isSeasonalEffect,
  normalizeSeasonalAtmosphere,
  resolveSolarTermSeason,
} from "../../../../shared/seasonal-atmosphere-settings.js";

const MAX_GPU_SURFACES = 24;
const FIELD_BINS = 256;

function hash2(ix, iy) {
  const n = Math.sin(ix * 127.1 + iy * 311.7) * 43758.5453123;
  return n - Math.floor(n);
}

function noise2D(x, y) {
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const fx = x - ix;
  const fy = y - iy;
  const ux = fx * fx * (3 - 2 * fx);
  const uy = fy * fy * (3 - 2 * fy);
  const a = hash2(ix, iy);
  const b = hash2(ix + 1, iy);
  const c = hash2(ix, iy + 1);
  const d = hash2(ix + 1, iy + 1);
  return a + (b - a) * ux + (c - a) * uy + (a - b - c + d) * ux * uy;
}

function compileGLProgram(gl, vsSrc, fsSrc) {
  const mk = (type, src) => {
    const s = gl.createShader(type);
    gl.shaderSource(s, src);
    gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) return null;
    return s;
  };
  const vs = mk(gl.VERTEX_SHADER, vsSrc);
  const fs = mk(gl.FRAGMENT_SHADER, fsSrc);
  if (!vs || !fs) return null;
  const prog = gl.createProgram();
  gl.attachShader(prog, vs);
  gl.attachShader(prog, fs);
  gl.linkProgram(prog);
  if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) return null;
  return prog;
}

function mkCanvas(w, h) {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  return c;
}

class DomEdgeWebGLEngine {
  constructor(canvas) {
    this.canvas = canvas;
    this.gl = canvas.getContext("webgl", { alpha: true, antialias: true, premultipliedAlpha: true });
    this.ok = Boolean(this.gl);
    this.fieldPixels = new Uint8Array(FIELD_BINS * MAX_GPU_SURFACES * 4);
    this.rectData = new Float32Array(MAX_GPU_SURFACES * 4);
    this.hasDrawn = false;
    if (this.ok) this.init();
  }

  init() {
    const gl = this.gl;
    const vs = `
      attribute vec2 a_pos;
      varying vec2 v_uv;
      void main() {
        v_uv = a_pos * 0.5 + 0.5;
        gl_Position = vec4(a_pos, 0.0, 1.0);
      }
    `;

    const fs = `
      precision highp float;
      varying vec2 v_uv;

      uniform sampler2D u_field;
      uniform vec2 u_viewport;
      uniform vec4 u_rects[${MAX_GPU_SURFACES}];
      uniform int u_count;
      uniform float u_time;
      uniform float u_dark;
      uniform float u_maxSnow;
      uniform vec2 u_mouse;

      float hash12(vec2 p) {
        vec3 p3 = fract(vec3(p.xyx) * 0.1031);
        p3 += dot(p3, p3.yzx + 33.33);
        return fract((p3.x + p3.y) * p3.z);
      }

      float vnoise(vec2 p) {
        vec2 i = floor(p);
        vec2 f = fract(p);
        vec2 u = f * f * (3.0 - 2.0 * f);
        return mix(
          mix(hash12(i), hash12(i + vec2(1.0, 0.0)), u.x),
          mix(hash12(i + vec2(0.0, 1.0)), hash12(i + vec2(1.0, 1.0)), u.x),
          u.y
        );
      }

      float fbm(vec2 p) {
        float v = 0.0;
        float a = 0.52;
        mat2 m = mat2(0.8, 0.6, -0.6, 0.8);
        for (int i = 0; i < 4; i++) {
          v += a * vnoise(p);
          p = m * p * 2.08;
          a *= 0.48;
        }
        return v;
      }

      vec4 sampleSurface(float u, float rowIdx) {
        float v = (rowIdx + 0.5) / ${MAX_GPU_SURFACES.toFixed(1)};
        return texture2D(u_field, vec2(clamp(u, 0.002, 0.998), v));
      }

      vec4 blendOver(vec4 dst, vec4 src) {
        return vec4(src.rgb + dst.rgb * (1.0 - src.a), src.a + dst.a * (1.0 - src.a));
      }

      void main() {
        vec2 px = vec2(v_uv.x * u_viewport.x, (1.0 - v_uv.y) * u_viewport.y);
        vec4 accum = vec4(0.0);

        for (int i = 0; i < ${MAX_GPU_SURFACES}; i++) {
          if (i >= u_count) break;
          vec4 r = u_rects[i];
          if (px.x < r.x - 4.0 || px.x > r.x + r.z + 4.0) continue;
          float dy = px.y - r.y;
          if (dy < -(u_maxSnow + 12.0) || dy > 16.0) continue;

          float u = (px.x - r.x) / max(1.0, r.z);
          float rowIdx = float(i);
          vec4 data = sampleSurface(u, rowIdx);

          float sideMask = smoothstep(0.0, 7.0, px.x - r.x) * smoothstep(0.0, 7.0, (r.x + r.z) - px.x);
          float localX = px.x - r.x;

          // A. 3D 逐像素法线光照粉雪堆积
          float snowRaw = data.r * sideMask;
          if (snowRaw > 0.008) {
            float macroBump = fbm(vec2(localX * 0.045 + rowIdx * 7.3, 1.4));
            float microBump = fbm(vec2(localX * 0.22 + rowIdx * 3.1, dy * 0.22 + 2.7));
            float powderGrain = vnoise(vec2(localX * 0.85, dy * 0.85 + rowIdx * 13.0));

            float snowH = snowRaw * u_maxSnow * (0.76 + 0.44 * macroBump);
            float bottomLip = min(2.2, snowH * 0.16) * (0.45 + 0.55 * fbm(vec2(localX * 0.14 + rowIdx * 5.0, 9.2)));

            if (dy > 0.0 && dy < 12.0) {
              float shadowDepth = clamp(snowH / max(6.0, u_maxSnow * 0.65), 0.0, 1.0);
              float ao = exp(-dy * (0.3 - shadowDepth * 0.08)) * shadowDepth * (u_dark > 0.5 ? 0.5 : 0.24);
              accum = blendOver(accum, vec4(vec3(0.03, 0.05, 0.09) * ao, ao));
            }

            float topBoundary = min(-0.5, -snowH + (microBump - 0.5) * min(2.2, snowH * 0.65) + (powderGrain - 0.5) * min(1.0, snowH * 0.35));
            float botBoundary = bottomLip + (powderGrain - 0.5) * min(0.7, snowH * 0.25);

            float topAlpha = smoothstep(topBoundary - 1.5, topBoundary + 1.3, dy);
            float botAlpha = 1.0 - smoothstep(botBoundary - 1.1, botBoundary + 1.1, dy);
            float snowMask = topAlpha * botAlpha;

            if (snowMask > 0.005) {
              float vSnow = clamp((botBoundary - dy) / max(1.5, botBoundary - topBoundary), 0.0, 1.0);
              float du = 2.0 / max(1.0, r.z);
              float hL = sampleSurface(u - du, rowIdx).r * u_maxSnow;
              float hR = sampleSurface(u + du, rowIdx).r * u_maxSnow;
              float slopeX = (hR - hL) * 0.28 + (fbm(vec2((localX + 1.5) * 0.18, dy * 0.18)) - microBump) * 1.3;
              float slopeY = (0.48 - vSnow) * 1.45 + (fbm(vec2(localX * 0.18, (dy + 1.5) * 0.18)) - microBump) * 1.15;
              vec3 N = normalize(vec3(slopeX, slopeY, 1.0));
              vec3 L = normalize(vec3(-0.32, -0.78, 0.54));
              float diff = clamp(dot(N, L) * 0.65 + 0.35, 0.0, 1.0);

              vec3 shadowCol = u_dark > 0.5 ? vec3(0.56, 0.65, 0.78) : vec3(0.75, 0.81, 0.89);
              vec3 midCol = u_dark > 0.5 ? vec3(0.84, 0.89, 0.96) : vec3(0.92, 0.95, 0.98);
              vec3 litCol = vec3(0.995, 0.997, 1.0);

              vec3 snowCol = mix(shadowCol, midCol, smoothstep(0.12, 0.68, diff));
              snowCol = mix(snowCol, litCol, smoothstep(0.62, 0.98, diff * (0.65 + 0.35 * vSnow)));
              snowCol *= mix(0.86, 1.0, smoothstep(0.0, 0.28, vSnow));
              snowCol += (powderGrain - 0.5) * 0.042;

              vec2 cell = floor(vec2(localX, dy) * 0.65);
              float spRnd = hash12(cell + rowIdx * 19.3);
              float mouseShift = (u_mouse.x - px.x) * 0.015 + (u_mouse.y - px.y) * 0.01;
              float sparkle = smoothstep(0.965, 1.0, spRnd) *
                              pow(0.5 + 0.5 * sin(u_time * 3.2 + spRnd * 80.0 + mouseShift), 8.0) *
                              smoothstep(0.25, 0.85, diff);
              snowCol += vec3(0.55, 0.68, 0.85) * sparkle;

              float a = clamp(snowMask * (0.94 + 0.06 * vSnow), 0.0, 1.0);
              accum = blendOver(accum, vec4(clamp(snowCol, 0.0, 1.0) * a, a));
            }
          }

          // B. 雨天 1D 浅水波湿润液面
          float wet = data.g * sideMask;
          float ripple = (data.b - 0.5) * 2.0;
          float flash = data.a * sideMask;

          if ((wet > 0.01 || abs(ripple) > 0.02 || flash > 0.02) && dy > -5.5 && dy < 7.0) {
            float du = 1.5 / max(1.0, r.z);
            float ripL = (sampleSurface(u - du, rowIdx).b - 0.5) * 2.0;
            float ripR = (sampleSurface(u + du, rowIdx).b - 0.5) * 2.0;
            float waveSlope = (ripR - ripL) * 3.2;

            float puddlePatch = smoothstep(0.22, 0.78, fbm(vec2(localX * 0.075 + rowIdx * 4.1, 3.7)));
            float filmH = u_dark > 0.5
              ? ((0.30 + wet * 1.15 * (0.40 + 0.60 * puddlePatch)) + ripple * 1.15)
              : ((0.28 + wet * 1.05 * (0.42 + 0.58 * puddlePatch)) + ripple * 1.1);

            float meniscus = smoothstep(-filmH - 0.65, -filmH + 0.5, dy) * (1.0 - smoothstep(0.42, 1.55, dy));
            if (meniscus > 0.005) {
              float centerSpec = smoothstep(1.25, 0.0, abs(dy + filmH * 0.35));
              float glint = clamp(abs(waveSlope) * 0.48 + flash * 0.7, 0.0, 0.96);
              vec3 waterBase = u_dark > 0.5 ? vec3(0.56, 0.68, 0.79) : vec3(0.68, 0.78, 0.87);
              vec3 waterSpec = u_dark > 0.5 ? vec3(0.95, 0.98, 1.0) : vec3(0.99, 1.0, 1.0);
              vec3 wCol = mix(waterBase, waterSpec, clamp(centerSpec * 0.62 + glint * 0.6, 0.0, 1.0));
              float wa = meniscus * clamp(
                wet * (u_dark > 0.5 ? 0.25 : 0.28) + abs(ripple) * (u_dark > 0.5 ? 0.22 : 0.22) + flash * 0.32,
                0.0,
                0.42
              );
              accum = blendOver(accum, vec4(wCol * wa, wa));
            }

            if (dy > 0.0 && dy < (u_dark > 0.5 ? 3.0 : 2.6)) {
              float rimA = exp(-dy * (u_dark > 0.5 ? 0.95 : 1.05)) * wet * (0.3 + 0.7 * puddlePatch) * (u_dark > 0.5 ? 0.12 : 0.065);
              vec3 rimCol = u_dark > 0.5 ? vec3(0.06, 0.09, 0.14) : vec3(0.56, 0.66, 0.76);
              accum = blendOver(accum, vec4(rimCol * rimA, rimA));
            }

            if (flash > 0.02 && abs(dy) < 2.0) {
              float fA = exp(-abs(dy) * 1.45) * flash * (u_dark > 0.5 ? 0.38 : 0.52);
              vec3 fCol = u_dark > 0.5 ? vec3(0.92, 0.97, 1.0) : vec3(0.98, 0.995, 1.0);
              accum = blendOver(accum, vec4(fCol * fA, fA));
            }
          }
        }

        if (accum.a < 0.003) discard;
        gl_FragColor = accum;
      }
    `;

    this.prog = compileGLProgram(gl, vs, fs);
    if (!this.prog) {
      this.ok = false;
      return;
    }
    gl.useProgram(this.prog);

    this.buf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, this.buf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, -1, 1, 1, -1, 1, 1]), gl.STATIC_DRAW);
    const loc = gl.getAttribLocation(this.prog, "a_pos");
    gl.enableVertexAttribArray(loc);
    gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);

    this.u = {
      viewport: gl.getUniformLocation(this.prog, "u_viewport"),
      rects: gl.getUniformLocation(this.prog, "u_rects[0]"),
      count: gl.getUniformLocation(this.prog, "u_count"),
      time: gl.getUniformLocation(this.prog, "u_time"),
      dark: gl.getUniformLocation(this.prog, "u_dark"),
      maxSnow: gl.getUniformLocation(this.prog, "u_maxSnow"),
      mouse: gl.getUniformLocation(this.prog, "u_mouse"),
    };

    this.fieldTex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, this.fieldTex);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, FIELD_BINS, MAX_GPU_SURFACES, 0, gl.RGBA, gl.UNSIGNED_BYTE, this.fieldPixels);

    this.resize(window.innerWidth, window.innerHeight, 1);
  }

  resize(width, height, dpr) {
    if (!this.ok) return;
    const glDpr = Math.min(dpr, width > 1600 ? 1.25 : 1.5);
    const w = Math.max(1, Math.round(width * glDpr));
    const h = Math.max(1, Math.round(height * glDpr));
    if (this.canvas.width !== w || this.canvas.height !== h) {
      this.canvas.width = w;
      this.canvas.height = h;
    }
  }

  render(sec, state, visibleSurfaces) {
    if (!this.ok) return;
    const gl = this.gl;
    let count = 0;

    for (let k = 0; k < visibleSurfaces.length && count < MAX_GPU_SURFACES; k++) {
      const s = visibleSurfaces[k];
      if (!s.hasSnow && !s.hasWet) continue;
      const row = count++;
      this.rectData[row * 4 + 0] = s.rect.left;
      this.rectData[row * 4 + 1] = s.surfaceY;
      this.rectData[row * 4 + 2] = s.rect.width;
      this.rectData[row * 4 + 3] = s.rect.height;

      const base = row * FIELD_BINS * 4;
      for (let i = 0; i < FIELD_BINS; i++) {
        const p = base + i * 4;
        this.fieldPixels[p + 0] = Math.min(255, Math.max(0, Math.round(s.snow[i] * 255)));
        this.fieldPixels[p + 1] = Math.min(255, Math.max(0, Math.round(s.wet[i] * 255)));
        this.fieldPixels[p + 2] = Math.min(255, Math.max(0, Math.round(128 + s.wave[i] * 127)));
        this.fieldPixels[p + 3] = Math.min(255, Math.max(0, Math.round(s.flash[i] * 255)));
      }
    }

    if (count === 0) {
      if (this.hasDrawn) {
        gl.viewport(0, 0, this.canvas.width, this.canvas.height);
        gl.clearColor(0, 0, 0, 0);
        gl.clear(gl.COLOR_BUFFER_BIT);
        this.hasDrawn = false;
      }
      return;
    }

    gl.viewport(0, 0, this.canvas.width, this.canvas.height);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
    this.hasDrawn = true;

    gl.useProgram(this.prog);
    gl.bindTexture(gl.TEXTURE_2D, this.fieldTex);
    gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, FIELD_BINS, count, gl.RGBA, gl.UNSIGNED_BYTE, this.fieldPixels.subarray(0, count * FIELD_BINS * 4));

    gl.uniform2f(this.u.viewport, state.width, state.height);
    gl.uniform4fv(this.u.rects, this.rectData);
    gl.uniform1i(this.u.count, count);
    gl.uniform1f(this.u.time, sec);
    gl.uniform1f(this.u.dark, state.themeMode === "dark" ? 1.0 : 0.0);
    gl.uniform1f(this.u.maxSnow, state.settings.maxSnowHeight);
    gl.uniform2f(this.u.mouse, state.mouse.x, state.mouse.y);
    gl.drawArrays(gl.TRIANGLES, 0, 6);
  }

  destroy() {
    if (!this.ok) return;
    const gl = this.gl;
    if (this.fieldTex) gl.deleteTexture(this.fieldTex);
    if (this.buf) gl.deleteBuffer(this.buf);
    if (this.prog) gl.deleteProgram(this.prog);
    this.ok = false;
  }
}

function bakeSprites() {
  const sp = {};

  function bakeSnow(size, mode, isDark) {
    const c = mkCanvas(size, size);
    const g = c.getContext("2d");
    const cx = size / 2;
    if (mode === "bokeh") {
      const rg = g.createRadialGradient(cx, cx, 0, cx, cx, cx * 0.94);
      rg.addColorStop(0, isDark ? "rgba(255,255,255,0.48)" : "rgba(255,255,255,0.82)");
      rg.addColorStop(0.58, isDark ? "rgba(232,242,255,0.26)" : "rgba(224,234,244,0.4)");
      rg.addColorStop(0.84, isDark ? "rgba(218,234,255,0.12)" : "rgba(162,178,196,0.14)");
      rg.addColorStop(1, "rgba(218,234,255,0)");
      g.fillStyle = rg;
      g.beginPath();
      g.arc(cx, cx, cx * 0.94, 0, Math.PI * 2);
      g.fill();
    } else if (mode === "fluff") {
      for (let k = 0; k < 6; k++) {
        const a = (k / 6) * Math.PI * 2 + 0.4;
        const ox = cx + Math.cos(a) * size * 0.1;
        const oy = cx + Math.sin(a) * size * 0.1;
        const rr = size * (0.26 + (k % 2) * 0.06);
        const rg = g.createRadialGradient(ox, oy, 0, ox, oy, rr);
        rg.addColorStop(0, isDark ? "rgba(255,255,255,0.9)" : "rgba(255,255,255,0.98)");
        rg.addColorStop(0.58, isDark ? "rgba(230,242,255,0.42)" : "rgba(208,221,234,0.58)");
        rg.addColorStop(1, "rgba(180,198,216,0)");
        g.fillStyle = rg;
        g.beginPath();
        g.arc(ox, oy, rr, 0, Math.PI * 2);
        g.fill();
      }
    } else {
      g.translate(cx, cx);
      g.strokeStyle = isDark ? "rgba(248,252,255,0.86)" : "rgba(134,154,174,0.72)";
      g.lineWidth = Math.max(1, size * 0.036);
      g.lineCap = "round";
      for (let a = 0; a < 6; a++) {
        g.save();
        g.rotate((a * Math.PI) / 3);
        g.beginPath();
        g.moveTo(0, 0); g.lineTo(0, -size * 0.39);
        g.moveTo(0, -size * 0.17); g.lineTo(size * 0.11, -size * 0.27);
        g.moveTo(0, -size * 0.17); g.lineTo(-size * 0.11, -size * 0.27);
        g.moveTo(0, -size * 0.28); g.lineTo(size * 0.08, -size * 0.35);
        g.moveTo(0, -size * 0.28); g.lineTo(-size * 0.08, -size * 0.35);
        g.stroke();
        g.restore();
      }
      const core = g.createRadialGradient(0, 0, 0, 0, 0, size * 0.2);
      core.addColorStop(0, "rgba(255,255,255,0.95)");
      core.addColorStop(1, "rgba(255,255,255,0)");
      g.fillStyle = core;
      g.beginPath();
      g.arc(0, 0, size * 0.2, 0, Math.PI * 2);
      g.fill();
    }
    return c;
  }

  sp.snowDark = { bokeh: bakeSnow(72, "bokeh", true), fluff: bakeSnow(44, "fluff", true), crystal: bakeSnow(48, "crystal", true) };
  sp.snowLight = { bokeh: bakeSnow(72, "bokeh", false), fluff: bakeSnow(44, "fluff", false), crystal: bakeSnow(48, "crystal", false) };

  function bakeSnowShards(isDark) {
    return [0, 1, 2].map((seed) => {
      const c = mkCanvas(32, 32);
      const g = c.getContext("2d");
      g.translate(16, 16);
      const blobs = 3 + (seed % 3);
      for (let k = 0; k < blobs; k++) {
        const ang = (k / blobs) * Math.PI * 2 + seed * 1.1;
        const dist = 1.6 + ((k + seed) % 2) * 2.2;
        const ox = Math.cos(ang) * dist;
        const oy = Math.sin(ang) * dist;
        const rx = 3.2 + ((k * 3 + seed) % 3) * 1.1;
        const ry = 2.4 + ((k + seed) % 2) * 1.2;
        const rg = g.createRadialGradient(ox - 0.8, oy - 0.8, 0.2, ox, oy, rx * 1.25);
        if (isDark) {
          rg.addColorStop(0, "rgba(255, 255, 255, 0.94)");
          rg.addColorStop(0.55, "rgba(226, 238, 252, 0.68)");
          rg.addColorStop(1, "rgba(196, 216, 238, 0)");
        } else {
          rg.addColorStop(0, "rgba(255, 255, 255, 0.98)");
          rg.addColorStop(0.52, "rgba(220, 230, 242, 0.78)");
          rg.addColorStop(0.82, "rgba(156, 174, 194, 0.28)");
          rg.addColorStop(1, "rgba(156, 174, 194, 0)");
        }
        g.save();
        g.translate(ox, oy);
        g.rotate(ang);
        g.fillStyle = rg;
        g.beginPath();
        g.ellipse(0, 0, rx, ry, 0, 0, Math.PI * 2);
        g.fill();
        g.restore();
      }
      return c;
    });
  }
  sp.snowShardsDark = bakeSnowShards(true);
  sp.snowShardsLight = bakeSnowShards(false);

  // 春日：樱花瓣 + 新绿嫩叶
  sp.sakura = [0, 1, 2].map((v) => {
    const c = mkCanvas(128, 128);
    const g = c.getContext("2d");
    g.translate(64, 64);
    const grad = g.createLinearGradient(-16, 44, 16, -46);
    if (v === 0) {
      grad.addColorStop(0, "rgba(226, 138, 164, 0.95)");
      grad.addColorStop(0.45, "rgba(248, 202, 216, 0.93)");
      grad.addColorStop(1, "rgba(255, 246, 249, 0.96)");
    } else if (v === 1) {
      grad.addColorStop(0, "rgba(212, 118, 148, 0.94)");
      grad.addColorStop(0.5, "rgba(242, 184, 204, 0.92)");
      grad.addColorStop(1, "rgba(255, 238, 244, 0.95)");
    } else {
      grad.addColorStop(0, "rgba(238, 174, 192, 0.92)");
      grad.addColorStop(1, "rgba(255, 250, 252, 0.97)");
    }
    g.fillStyle = grad;
    g.beginPath();
    g.moveTo(0, 42);
    g.bezierCurveTo(36, 28, 44, -12, 18, -42);
    g.quadraticCurveTo(6, -30, 0, -22);
    g.quadraticCurveTo(-6, -30, -18, -42);
    g.bezierCurveTo(-44, -12, -36, 28, 0, 42);
    g.closePath();
    g.fill();
    g.save();
    g.clip();
    const curveShade = g.createLinearGradient(-40, 0, 40, 0);
    curveShade.addColorStop(0, "rgba(182, 102, 128, 0.18)");
    curveShade.addColorStop(0.35, "rgba(255, 255, 255, 0.24)");
    curveShade.addColorStop(0.7, "rgba(212, 132, 158, 0.12)");
    curveShade.addColorStop(1, "rgba(255, 255, 255, 0.26)");
    g.fillStyle = curveShade;
    g.fillRect(-50, -50, 100, 100);
    g.strokeStyle = "rgba(204, 118, 146, 0.28)";
    g.lineWidth = 1.2;
    for (const spread of [-0.4, -0.22, -0.07, 0.07, 0.22, 0.4]) {
      g.beginPath();
      g.moveTo(0, 38);
      g.quadraticCurveTo(spread * 48, 0, spread * 66, -32);
      g.stroke();
    }
    g.restore();
    return c;
  });

  sp.springLeaf = (() => {
    const c = mkCanvas(96, 96);
    const g = c.getContext("2d");
    g.translate(48, 48);
    const grad = g.createLinearGradient(-16, 28, 16, -32);
    grad.addColorStop(0, "rgba(118, 158, 76, 0.92)");
    grad.addColorStop(0.55, "rgba(158, 194, 98, 0.92)");
    grad.addColorStop(1, "rgba(202, 224, 136, 0.94)");
    g.fillStyle = grad;
    g.beginPath();
    g.moveTo(0, 26);
    g.bezierCurveTo(20, 12, 18, -14, 0, -32);
    g.bezierCurveTo(-18, -14, -20, 12, 0, 26);
    g.closePath();
    g.fill();
    g.strokeStyle = "rgba(86, 122, 52, 0.42)";
    g.lineWidth = 1.0;
    g.beginPath();
    g.moveTo(0, 28);
    g.lineTo(0, -26);
    g.stroke();
    return c;
  })();

  // 盛夏：修长青翠竹叶 + 清冷蓝紫阳花
  sp.bamboo = [
    { c1: "#2d5c42", c2: "#4b855d", c3: "#82b47c", vein: "rgba(218, 240, 206, 0.42)" },
    { c1: "#3a6e4c", c2: "#629c6a", c3: "#99c78c", vein: "rgba(228, 246, 214, 0.45)" },
  ].map((spec) => {
    const c = mkCanvas(128, 128);
    const g = c.getContext("2d");
    g.translate(64, 64);
    g.rotate(-0.22);
    const grad = g.createLinearGradient(-46, 8, 52, -10);
    grad.addColorStop(0, spec.c1);
    grad.addColorStop(0.55, spec.c2);
    grad.addColorStop(1, spec.c3);
    g.fillStyle = grad;
    g.beginPath();
    g.moveTo(-50, 5);
    g.bezierCurveTo(-22, -15, 18, -14, 54, -4);
    g.bezierCurveTo(18, 12, -20, 15, -50, 5);
    g.closePath();
    g.fill();
    g.save();
    g.clip();
    const fold = g.createLinearGradient(0, -16, 0, 16);
    fold.addColorStop(0, "rgba(240, 255, 232, 0.22)");
    fold.addColorStop(0.48, "rgba(255, 255, 255, 0.04)");
    fold.addColorStop(0.52, "rgba(18, 42, 28, 0.16)");
    fold.addColorStop(1, "rgba(18, 42, 28, 0.04)");
    g.fillStyle = fold;
    g.fillRect(-60, -24, 120, 48);
    g.strokeStyle = spec.vein;
    g.lineWidth = 1.25;
    g.beginPath();
    g.moveTo(-50, 5);
    g.quadraticCurveTo(2, -1, 52, -4);
    g.stroke();
    g.restore();
    g.strokeStyle = spec.c1;
    g.lineWidth = 1.4;
    g.beginPath();
    g.moveTo(-50, 5);
    g.lineTo(-57, 7);
    g.stroke();
    return c;
  });

  sp.hydrangea = [
    { full: true, c1: "#6f9fd0", c2: "#a8cceb", c3: "#e4f0fb", core: "#e8f2fc" },
    { full: true, c1: "#8f84c4", c2: "#c2bae8", c3: "#ece9fa", core: "#f2effc" },
    { full: false, c1: "#7bb2b8", c2: "#b4d9dc", c3: "#e7f5f5", core: "#eef8f8" },
  ].map((spec) => {
    const c = mkCanvas(128, 128);
    const g = c.getContext("2d");
    g.translate(64, 64);
    if (spec.full) {
      for (let i = 0; i < 4; i++) {
        g.save();
        g.rotate((i * Math.PI) / 2 + 0.18);
        const grad = g.createRadialGradient(0, -16, 2, 0, -22, 26);
        grad.addColorStop(0, spec.c1);
        grad.addColorStop(0.55, spec.c2);
        grad.addColorStop(1, spec.c3);
        g.fillStyle = grad;
        g.beginPath();
        g.moveTo(0, -2);
        g.bezierCurveTo(18, -8, 22, -32, 0, -40);
        g.bezierCurveTo(-22, -32, -18, -8, 0, -2);
        g.closePath();
        g.fill();
        g.strokeStyle = "rgba(255, 255, 255, 0.35)";
        g.lineWidth = 0.9;
        g.stroke();
        g.restore();
      }
      g.fillStyle = spec.core;
      g.beginPath();
      g.arc(0, 0, 4.2, 0, Math.PI * 2);
      g.fill();
      g.fillStyle = spec.c1;
      g.beginPath();
      g.arc(0, 0, 2.0, 0, Math.PI * 2);
      g.fill();
    } else {
      const grad = g.createRadialGradient(-4, 10, 4, 0, -8, 44);
      grad.addColorStop(0, spec.c1);
      grad.addColorStop(0.55, spec.c2);
      grad.addColorStop(1, spec.c3);
      g.fillStyle = grad;
      g.beginPath();
      g.moveTo(0, 34);
      g.bezierCurveTo(32, 20, 36, -18, 0, -36);
      g.bezierCurveTo(-36, -18, -32, 20, 0, 34);
      g.closePath();
      g.fill();
      g.strokeStyle = "rgba(255, 255, 255, 0.42)";
      g.lineWidth = 1.1;
      g.stroke();
    }
    return c;
  });

  // 深秋：红枫 + 银杏 + 碎金桂花 + 芦苇飞絮
  sp.autumn = [
    { type: "maple", c1: "#7f1e14", c2: "#c23e24", c3: "#e27d38", vein: "rgba(64, 14, 8, 0.48)" },
    { type: "maple", c1: "#982d1a", c2: "#d65928", c3: "#eb9e42", vein: "rgba(76, 22, 10, 0.44)" },
    { type: "ginkgo", c1: "#a87018", c2: "#dda434", c3: "#f4d062", vein: "rgba(112, 72, 12, 0.36)" },
    { type: "ginkgo", c1: "#905e14", c2: "#c89a2e", c3: "#e8c454", vein: "rgba(98, 64, 10, 0.38)" },
  ].map((spec) => {
    const c = mkCanvas(128, 128);
    const g = c.getContext("2d");
    g.translate(64, 68);
    const grad = g.createRadialGradient(-8, 6, 4, 0, -10, 56);
    grad.addColorStop(0, spec.c1);
    grad.addColorStop(0.55, spec.c2);
    grad.addColorStop(1, spec.c3);
    g.fillStyle = grad;
    if (spec.type === "ginkgo") {
      g.beginPath();
      g.moveTo(0, 24);
      g.quadraticCurveTo(-52, -4, -38, -36);
      g.quadraticCurveTo(-20, -50, -5, -30);
      g.lineTo(0, -16);
      g.lineTo(5, -30);
      g.quadraticCurveTo(20, -50, 38, -36);
      g.quadraticCurveTo(52, -4, 0, 24);
      g.closePath();
      g.fill();
      g.save();
      g.clip();
      const gloss = g.createLinearGradient(-46, -20, 46, 10);
      gloss.addColorStop(0, "rgba(0,0,0,0.14)");
      gloss.addColorStop(0.45, "rgba(255,248,210,0.22)");
      gloss.addColorStop(1, "rgba(0,0,0,0.16)");
      g.fillStyle = gloss;
      g.fillRect(-60, -60, 120, 100);
      g.strokeStyle = spec.vein;
      g.lineWidth = 1.1;
      for (let a = -0.82; a <= 0.82; a += 0.14) {
        g.beginPath();
        g.moveTo(0, 20);
        g.lineTo(Math.sin(a) * 46, 18 - Math.cos(a) * 52);
        g.stroke();
      }
      g.restore();
    } else {
      g.beginPath();
      g.moveTo(0, 22);
      g.lineTo(-24, 26); g.lineTo(-18, 10);
      g.lineTo(-48, 8); g.lineTo(-26, -8);
      g.lineTo(-42, -34); g.lineTo(-14, -20);
      g.lineTo(0, -52);
      g.lineTo(14, -20); g.lineTo(42, -34);
      g.lineTo(26, -8); g.lineTo(48, 8);
      g.lineTo(18, 10); g.lineTo(24, 26);
      g.closePath();
      g.fill();
      g.save();
      g.clip();
      const gloss = g.createLinearGradient(-46, -40, 46, 20);
      gloss.addColorStop(0, "rgba(255,230,190,0.22)");
      gloss.addColorStop(0.5, "rgba(0,0,0,0)");
      gloss.addColorStop(1, "rgba(30,8,4,0.26)");
      g.fillStyle = gloss;
      g.fillRect(-60, -60, 120, 110);
      g.strokeStyle = spec.vein;
      g.lineWidth = 1.4;
      for (const [tx, ty] of [[0, -46], [-36, -28], [36, -28], [-38, 4], [38, 4]]) {
        g.beginPath(); g.moveTo(0, 18); g.lineTo(tx, ty); g.stroke();
      }
      g.restore();
    }
    g.strokeStyle = spec.vein;
    g.lineWidth = 2.0;
    g.beginPath();
    g.moveTo(0, 20);
    g.quadraticCurveTo(3, 34, -4, 46);
    g.stroke();
    return c;
  });

  sp.osmanthus = [0, 1].map((v) => {
    const c = mkCanvas(48, 48);
    const g = c.getContext("2d");
    g.translate(24, 24);
    g.fillStyle = v === 0 ? "#e8b948" : "#f2cf6c";
    for (let i = 0; i < 4; i++) {
      g.save();
      g.rotate((i * Math.PI) / 2 + 0.25);
      g.beginPath();
      g.ellipse(0, -7, 4.4, 6.2, 0, 0, Math.PI * 2);
      g.fill();
      g.restore();
    }
    g.fillStyle = v === 0 ? "#b87c1e" : "#cc9028";
    g.beginPath();
    g.arc(0, 0, 2.4, 0, Math.PI * 2);
    g.fill();
    return c;
  });

  function bakeReedFluff(isDark) {
    const c = mkCanvas(72, 72);
    const g = c.getContext("2d");
    g.translate(36, 36);
    g.strokeStyle = isDark ? "rgba(236, 226, 206, 0.62)" : "rgba(138, 124, 104, 0.56)";
    g.lineWidth = 0.75;
    for (let i = -5; i <= 5; i++) {
      const ang = i * 0.24 - 0.35;
      const len = 14 + (5 - Math.abs(i)) * 1.6;
      g.beginPath();
      g.moveTo(-6, 4);
      g.quadraticCurveTo(Math.cos(ang) * len * 0.4, Math.sin(ang) * len * 0.4, Math.cos(ang) * len, Math.sin(ang) * len);
      g.stroke();
    }
    g.fillStyle = isDark ? "rgba(222, 204, 174, 0.85)" : "rgba(134, 114, 88, 0.8)";
    g.beginPath();
    g.ellipse(-7, 4.5, 3.0, 1.3, -0.35, 0, Math.PI * 2);
    g.fill();
    return c;
  }
  sp.reedDark = bakeReedFluff(true);
  sp.reedLight = bakeReedFluff(false);

  return sp;
}

class SurfacePhysics {
  constructor() {
    this.surfaces = [];
    this.visible = [];
    this.surfaceMap = new WeakMap();
    this.savedFields = new Map();
    this.nextId = 0;
    this.navEl = null;
    this.filterEl = null;
    this.routeKey = "";
  }

  makeSurfaceKey(el, edge, counts, routeKey) {
    const scope = el.getRootNode() !== document ? "music" : (routeKey || "default");
    const ident = el.getAttribute("data-photo-id")
      || el.closest?.("[data-photo-id]")?.getAttribute("data-photo-id")
      || el.id
      || (typeof el.className === "string" ? el.className.replace(/\bis-visible\b/g, "").trim() : el.tagName);
    const base = `${scope}::${ident}::${edge}`;
    const idx = counts.get(base) || 0;
    counts.set(base, idx + 1);
    return `${base}::${idx}`;
  }

  scan(clearOld = false, routeKey = this.routeKey) {
    if (routeKey !== undefined) this.routeKey = routeKey;
    // 切换页面前把已有积雪/水膜状态按路由+元素键缓存，切回原页时无缝恢复
    for (const s of this.surfaces) {
      if (s.key && (s.hasSnow || s.hasWet || s.snowSeeded || s.rested.length > 0)) {
        this.savedFields.set(s.key, s);
      }
    }
    if (this.savedFields.size > 240) {
      const excess = this.savedFields.size - 240;
      let removed = 0;
      for (const k of this.savedFields.keys()) {
        this.savedFields.delete(k);
        if (++removed >= excess) break;
      }
    }
    if (clearOld) {
      this.surfaces = [];
      this.visible = [];
      this.surfaceMap = new WeakMap();
    }
    this.navEl = document.querySelector(".archive-nav");
    this.filterEl = document.querySelector(".archive-filter");
    const musicHost = document.querySelector(".music-box-host:not([hidden])");
    const nodes = musicHost?.shadowRoot
      ? Array.from(musicHost.shadowRoot.querySelectorAll("[data-weather-surface]"))
      : Array.from(document.querySelectorAll("[data-weather-surface]"));
    const nextList = [];
    const keyCounts = new Map();
    for (const el of nodes) {
      const edge = el.getAttribute("data-weather-surface") === "bottom" ? "bottom" : "top";
      const key = this.makeSurfaceKey(el, edge, keyCounts, this.routeKey);
      let item = this.surfaceMap.get(el);
      if (!item) {
        const cached = this.savedFields.get(key);
        const initRect = el.getBoundingClientRect();
        if (cached) {
          item = {
            ...cached,
            el,
            key,
            edge,
            revealEl: el.closest?.(".reveal") || null,
            hiddenHost: el.closest?.("[hidden]") || null,
            rect: { left: initRect.left, right: initRect.right, top: initRect.top, bottom: initRect.bottom, width: initRect.width, height: initRect.height },
            settlingSnow: [],
          };
        } else {
          const id = this.nextId++;
          const driftBias = new Float32Array(FIELD_BINS);
          for (let i = 0; i < FIELD_BINS; i++) {
            const t = i / (FIELD_BINS - 1);
            const n = noise2D(t * 5.2 + id * 3.7, 1.9) * 0.65 + noise2D(t * 14.0 + id * 9.1, 4.3) * 0.35;
            driftBias[i] = 0.45 + n * 0.95;
          }
          item = {
            id,
            key,
            el,
            revealEl: el.closest?.(".reveal") || null,
            hiddenHost: el.closest?.("[hidden]") || null,
            edge,
            rect: { left: initRect.left, right: initRect.right, top: initRect.top, bottom: initRect.bottom, width: initRect.width, height: initRect.height },
            surfaceY: 0,
            visible: false,
            hasSnow: false,
            hasWet: false,
            snowSeeded: false,
            snow: new Float32Array(FIELD_BINS),
            driftBias,
            wet: new Float32Array(FIELD_BINS),
            wave: new Float32Array(FIELD_BINS),
            wavePrev: new Float32Array(FIELD_BINS),
            waveNext: new Float32Array(FIELD_BINS),
            flash: new Float32Array(FIELD_BINS),
            rested: [],
            settlingSnow: [],
          };
        }
        this.surfaceMap.set(el, item);
      } else {
        item.key = key;
        item.revealEl = el.closest?.(".reveal") || null;
        item.hiddenHost = el.closest?.("[hidden]") || null;
      }
      nextList.push(item);
    }
    this.surfaces = nextList;
    this.sync();
  }

  sync(viewportWidth = window.innerWidth, viewportHeight = window.innerHeight, offsetX = 0, offsetY = 0) {
    const vh = viewportHeight;
    const vw = viewportWidth;
    let topClipY = 44;
    if (this.navEl && this.navEl.isConnected) {
      const nr = this.navEl.getBoundingClientRect();
      if (nr.height > 0) topClipY = Math.max(topClipY, nr.bottom - offsetY + 2);
    }
    if (this.filterEl && this.filterEl.isConnected) {
      const fr = this.filterEl.getBoundingClientRect();
      if (fr.height > 0 && fr.top - offsetY <= topClipY + 6) {
        topClipY = Math.max(topClipY, fr.bottom - offsetY + 2);
      }
    }
    this.visible.length = 0;
    for (const s of this.surfaces) {
      if (!s.el.isConnected) {
        s.visible = false;
        continue;
      }
      if (s.el.hidden || (s.hiddenHost && s.hiddenHost.hidden)) {
        s.visible = false;
        continue;
      }
      if (s.revealEl && !s.revealEl.classList.contains("is-visible")) {
        s.visible = false;
        continue;
      }
      const raw = s.el.getBoundingClientRect();
      const left = raw.left - offsetX;
      const right = raw.right - offsetX;
      const top = raw.top - offsetY;
      const bottom = raw.bottom - offsetY;
      const rect = s.rect;
      rect.left = left;
      rect.right = right;
      rect.top = top;
      rect.bottom = bottom;
      rect.width = raw.width;
      rect.height = raw.height;
      s.surfaceY = s.edge === "bottom" ? bottom : top;
      // 动态避开顶部导航栏与吸顶筛选栏遮挡区，防止滚入其下方时雪堆/水线穿模
      s.visible = s.surfaceY > topClipY && s.surfaceY < vh + 40 && right > -40 && left < vw + 40 && raw.width > 24 && raw.height >= 0.5;
      if (s.visible) this.visible.push(s);
    }
  }

  seedInitialSnow() {
    for (const s of this.surfaces) {
      if (s.snowSeeded) continue;
      s.snowSeeded = true;
      if (s.hasSnow) continue;
      const width = s.rect?.width || 240;
      const patches = Math.max(3, Math.min(11, Math.round(width / 72) + (Math.random() < 0.5 ? 2 : 1)));
      for (let k = 0; k < patches; k++) {
        const u = 0.06 + Math.random() * 0.88;
        const amount = 0.22 + Math.random() * 0.28;
        this.addSnow(s, u, amount);
      }
    }
  }

  addSnow(s, u, amount) {
    const c = Math.round(u * (FIELD_BINS - 1));
    const rad = 6;
    for (let off = -rad; off <= rad; off++) {
      const idx = c + off;
      if (idx < 1 || idx >= FIELD_BINS - 1) continue;
      const edge = Math.min(1, idx / 8, (FIELD_BINS - 1 - idx) / 8);
      const w = Math.exp(-(off * off) / 8.5) * edge * s.driftBias[idx];
      s.snow[idx] = Math.min(0.96, s.snow[idx] + amount * w);
    }
    s.hasSnow = true;
  }

  addRainHit(s, u, strength) {
    const c = Math.max(2, Math.min(FIELD_BINS - 3, Math.round(u * (FIELD_BINS - 1))));
    for (let off = -4; off <= 4; off++) {
      const idx = c + off;
      if (idx < 0 || idx >= FIELD_BINS) continue;
      const w = Math.exp(-(off * off) / 5.0);
      s.wet[idx] = Math.min(1, s.wet[idx] + 0.12 * w * strength);
      if (Math.abs(off) <= 2) {
        s.wave[idx] = Math.min(1, s.wave[idx] + 0.36 * w * strength);
        s.flash[idx] = Math.min(1, s.flash[idx] + 0.55 * w);
      }
    }
    s.hasWet = true;
  }

  step(dt, isSnow, isRain) {
    const melt = isSnow ? 0.0008 : 0.14;
    const dry = isRain ? 0.035 : 0.28;
    const reposeLimit = 0.042;

    for (const s of this.surfaces) {
      if (s.hasSnow) {
        const snow = s.snow;
        let snowActive = s.settlingSnow.length > 0;
        for (let i = 1; i < FIELD_BINS - 1; i++) {
          const h = snow[i];
          if (h <= 0.00005) continue;
          const dL = h - snow[i - 1];
          const dR = h - snow[i + 1];
          if (dL > reposeLimit) {
            const flow = (dL - reposeLimit) * 0.28;
            snow[i] -= flow;
            snow[i - 1] += flow;
          }
          if (dR > reposeLimit) {
            const flow = (dR - reposeLimit) * 0.28;
            snow[i] -= flow;
            snow[i + 1] += flow;
          }
          snow[i] = Math.max(0, snow[i] - melt * dt);
          if (snow[i] > 0.00005) snowActive = true;
        }
        snow[0] *= 0.85;
        snow[FIELD_BINS - 1] *= 0.85;
        if (!snowActive) {
          snow.fill(0);
          s.hasSnow = false;
        }
      }

      if (s.hasWet) {
        const w = s.wave;
        const wp = s.wavePrev;
        const wn = s.waveNext;
        let waveActive = false;
        let wetActive = false;
        for (let i = 1; i < FIELD_BINS - 1; i++) {
          const next = (w[i - 1] + w[i + 1]) * 0.495 - wp[i] * 0.94;
          wn[i] = Math.max(-1, Math.min(1, next * 0.92));
          if (Math.abs(wn[i]) > 0.004) waveActive = true;
          s.wet[i] = Math.max(0, s.wet[i] - dry * dt);
          s.flash[i] = Math.max(0, s.flash[i] - dt * 11.0);
          if (s.wet[i] > 0.004 || s.flash[i] > 0.004) wetActive = true;
        }
        if (waveActive) {
          wp.set(w);
          w.set(wn);
        } else {
          w.fill(0);
          wp.fill(0);
        }
        if (!waveActive && !wetActive) {
          s.wet.fill(0);
          s.flash.fill(0);
          s.hasWet = false;
        }
      }

      for (let i = s.settlingSnow.length - 1; i >= 0; i--) {
        const fl = s.settlingSnow[i];
        fl.life += dt;
        const u = Math.min(0.99, Math.max(0.01, fl.localX / Math.max(1, s.rect.width)));
        const idx = Math.min(FIELD_BINS - 2, Math.max(1, Math.round(u * (FIELD_BINS - 1))));
        const slope = (s.snow[idx + 1] - s.snow[idx - 1]) * 45;
        fl.vx = fl.vx * Math.exp(-8.5 * dt) - slope * dt;
        fl.localX += fl.vx * dt;
        fl.rot += fl.vx * 0.08 * dt;
        const chunk = (fl.depositTotal / fl.maxLife) * dt;
        this.addSnow(s, fl.localX / Math.max(1, s.rect.width), chunk);
        if (fl.life >= fl.maxLife || fl.localX < 2 || fl.localX > s.rect.width - 2) {
          s.settlingSnow.splice(i, 1);
        }
      }
    }
  }

  brushSnow(mx, my, vx, vy, maxSnowHeight, onKick) {
    if (Math.hypot(vx, vy) < 1.2) return;
    for (const s of this.visible) {
      const r = s.rect;
      if (mx < r.left - 24 || mx > r.right + 24 || Math.abs(my - s.surfaceY) > Math.max(28, maxSnowHeight + 14)) continue;
      const u = (mx - r.left) / Math.max(1, r.width);
      const c = Math.round(u * (FIELD_BINS - 1));
      const start = Math.max(0, c - 10);
      const end = Math.min(FIELD_BINS - 1, c + 10);
      // Stop flakes already settling in the swept area from depositing snow again.
      for (let i = s.settlingSnow.length - 1; i >= 0; i--) {
        const idx = Math.round(s.settlingSnow[i].localX / Math.max(1, r.width) * (FIELD_BINS - 1));
        if (idx >= start && idx <= end) s.settlingSnow.splice(i, 1);
      }
      for (let idx = start; idx <= end; idx++) {
        const depth = s.snow[idx];
        s.snow[idx] = 0;
        if (depth > 0.04 && Math.random() < 0.62) {
          const px = r.left + (idx / (FIELD_BINS - 1)) * r.width;
          const py = s.surfaceY - depth * 0.48 * maxSnowHeight;
          onKick(px, py, vx, vy, depth * 0.52);
        }
      }
    }
  }
}

function detectViewportChapterWeather(currentChapterWeather = "") {
  const sections = document.querySelectorAll("section[data-exhibit-weather]");
  if (!sections.length) return "";
  const vh = window.innerHeight;
  const enterTop = vh * 0.48;
  const enterBottom = vh * 0.42;
  const keepTop = vh * 0.64;
  const keepBottom = vh * 0.26;

  for (const section of sections) {
    const weather = String(section.getAttribute("data-exhibit-weather") || "").trim();
    if (!weather || weather === "inherit") continue;
    const rect = section.getBoundingClientRect();
    if (rect.top <= enterTop && rect.bottom >= enterBottom) return weather;
  }

  // 迟滞区：已处于章节特辑天气时，仅在离开更宽缓冲带后再切回，避免滚动边缘反复跳变
  if (currentChapterWeather) {
    for (const section of sections) {
      const weather = String(section.getAttribute("data-exhibit-weather") || "").trim();
      if (weather !== currentChapterWeather) continue;
      const rect = section.getBoundingClientRect();
      if (rect.top <= keepTop && rect.bottom >= keepBottom) return weather;
    }
  }
  return "";
}

export function createSeasonalAtmosphereEngine({ edgeCanvas, overlayCanvas, initialOptions = {} }) {
  const ctx = overlayCanvas.getContext("2d");
  const edgeWebGL = new DomEdgeWebGLEngine(edgeCanvas);
  const sprites = bakeSprites();
  const surfacePhy = new SurfacePhysics();

  const state = {
    mode: initialOptions.mode || "auto",
    activeEffect: "snow",
    themeMode: initialOptions.themeMode || "light",
    settings: normalizeSeasonalAtmosphere(initialOptions.settings || DEFAULT_SEASONAL_ATMOSPHERE),
    paused: Boolean(initialOptions.paused),
    width: window.innerWidth,
    height: window.innerHeight,
    dpr: Math.min(window.devicePixelRatio || 1, window.innerWidth < 768 ? 1.5 : 2),
    mouse: { x: -999, y: -999, vx: 0, vy: 0, active: false },
  };

  let particles = [];
  let secondary = [];
  let rafId = null;
  let lastTs = performance.now();
  let destroyed = false;
  let scanTimer = null;
  let needsScan = false;
  let activeChapterWeather = "";
  let transitionAge = 99;
  let spawnBudget = 0;
  let wasMusicVisible = false;
  let activeSyncUntil = performance.now() + 1800;
  let lastSyncAt = 0;
  let lastCanvasLeft = 0;
  let lastCanvasTop = 0;
  let lastScrollX = window.scrollX;
  let lastScrollY = window.scrollY;
  let skipSyncFrames = 0;

  function bumpActiveSync(durationMs = 1400) {
    activeSyncUntil = Math.max(activeSyncUntil, performance.now() + durationMs);
  }

  function resolveEffectiveEffect() {
    if (state.mode === "off") {
      activeChapterWeather = "";
      return "none";
    }
    if (isSeasonalEffect(state.mode)) {
      activeChapterWeather = "";
      return state.mode;
    }
    if (state.settings.chapterOverride) {
      const chapterWeather = detectViewportChapterWeather(activeChapterWeather);
      activeChapterWeather = chapterWeather;
      if (chapterWeather === "none") return "none";
      if (isSeasonalEffect(chapterWeather)) return chapterWeather;
    } else {
      activeChapterWeather = "";
    }
    return resolveSolarTermSeason().effect;
  }

  function resizeAll() {
    const rect = overlayCanvas.getBoundingClientRect();
    const nextWidth = Math.max(1, rect.width || window.innerWidth);
    const nextHeight = Math.max(1, rect.height || window.innerHeight);
    const nextDpr = Math.min(window.devicePixelRatio || 1, nextWidth < 768 ? 1.5 : 2);
    state.width = nextWidth;
    state.height = nextHeight;
    state.dpr = nextDpr;
    const pixelW = Math.max(1, Math.round(nextWidth * nextDpr));
    const pixelH = Math.max(1, Math.round(nextHeight * nextDpr));
    if (overlayCanvas.width !== pixelW || overlayCanvas.height !== pixelH) {
      overlayCanvas.width = pixelW;
      overlayCanvas.height = pixelH;
    }
    ctx.setTransform(pixelW / nextWidth, 0, 0, pixelH / nextHeight, 0, 0);
    edgeWebGL.resize(nextWidth, nextHeight, nextDpr);
    lastCanvasLeft = rect.left;
    lastCanvasTop = rect.top;
    lastSyncAt = performance.now();
    surfacePhy.sync(nextWidth, nextHeight, rect.left, rect.top);
  }

  function desiredCount() {
    if (state.activeEffect === "none") return 0;
    const isCompact = state.width < 768;
    const area = Math.min(1.25, (state.width * state.height) / (1280 * 800));
    const map = { snow: 115, rain: 165, sakura: 42, autumn: 40, summer: 30 };
    const base = (map[state.activeEffect] || 80) * (isCompact ? 0.55 : 1);
    return Math.max(8, Math.round(base * area * state.settings.intensity));
  }

  function makeParticle(randomY = false) {
    const w = state.width;
    const h = state.height;
    const e = state.activeEffect;

    if (e === "snow") {
      const roll = Math.random();
      let layer = "fluff";
      let depth = 0.25 + Math.random() * 0.55;
      let size = 6 + depth * 10;
      if (roll > 0.88) {
        layer = "bokeh";
        depth = 0.85 + Math.random() * 0.32;
        size = 16 + Math.random() * 20;
      } else if (roll > 0.74) {
        layer = "crystal";
        depth = 0.55 + Math.random() * 0.35;
        size = 9 + Math.random() * 8;
      }
      return {
        kind: "snow",
        layer,
        depth,
        size,
        x: Math.random() * (w + 220) - 110,
        y: randomY ? Math.random() * h : -size - Math.random() * 50,
        vy: 26 + depth * 50,
        rot: Math.random() * Math.PI * 2,
        spin: (Math.random() - 0.5) * 1.0,
        seed: Math.random() * 100,
        alpha: layer === "bokeh" ? 0.28 + Math.random() * 0.2 : 0.42 + depth * 0.45,
      };
    }

    if (e === "rain") {
      const depth = Math.random();
      return {
        kind: "rain",
        depth,
        x: Math.random() * (w + 320) - 160,
        y: randomY ? Math.random() * h : -40 - Math.random() * 140,
        prevX: 0,
        prevY: 0,
        vy: 650 + depth * 300,
        len: 16 + depth * 22,
        width: 0.45 + depth * 0.56,
        alpha: 0.13 + depth * 0.28,
      };
    }

    if (e === "sakura") {
      const depth = Math.random();
      const roll = Math.random();
      let subtype = "petal";
      let variant = Math.floor(Math.random() * 3);
      let size = 12 + depth * 11;
      let vy = 26 + depth * 28;
      if (roll > 0.82) {
        subtype = "springLeaf";
        size = 14 + depth * 10;
        vy = 30 + depth * 26;
      }
      return {
        kind: "sakura",
        subtype,
        variant,
        depth,
        size,
        canRest: true,
        x: Math.random() * (w + 220) - 110,
        y: randomY ? Math.random() * h : -36 - Math.random() * 80,
        vy,
        angle: Math.random() * Math.PI * 2,
        spin: (Math.random() - 0.5) * 1.9,
        flip: Math.random() * Math.PI * 2,
        flipSpeed: 1.2 + Math.random() * 1.7,
        seed: Math.random() * 100,
        alpha: 0.58 + depth * 0.32,
      };
    }

    if (e === "autumn") {
      const depth = Math.random();
      const roll = Math.random();
      let subtype = "leaf";
      let variant = Math.floor(Math.random() * 4);
      let size = 17 + depth * 14;
      let vy = 34 + depth * 30;
      let canRest = true;
      if (roll > 0.88) {
        subtype = "reed";
        size = 14 + depth * 11;
        vy = 10 + depth * 12;
        canRest = false;
      } else if (roll > 0.68) {
        subtype = "osmanthus";
        variant = Math.floor(Math.random() * 2);
        size = 6.5 + depth * 5;
        vy = 22 + depth * 22;
      }
      return {
        kind: "autumn",
        subtype,
        variant,
        depth,
        size,
        canRest,
        x: Math.random() * (w + 220) - 110,
        y: randomY ? Math.random() * h : -36 - Math.random() * 80,
        vy,
        angle: Math.random() * Math.PI * 2,
        spin: subtype === "reed" ? (Math.random() - 0.5) * 0.5 : (Math.random() - 0.5) * 2.0,
        flip: Math.random() * Math.PI * 2,
        flipSpeed: subtype === "reed" ? 0.3 : 1.2 + Math.random() * 1.8,
        seed: Math.random() * 100,
        alpha: 0.66 + depth * 0.28,
      };
    }

    // summer: 竹叶 + 紫阳花
    const depth = Math.random();
    const isBamboo = Math.random() < 0.65;
    return {
      kind: "summer",
      subtype: isBamboo ? "bamboo" : "hydrangea",
      variant: Math.floor(Math.random() * (isBamboo ? 2 : 3)),
      depth,
      size: isBamboo ? (22 + depth * 16) : (12 + depth * 10),
      canRest: true,
      x: Math.random() * (w + 240) - 120,
      y: randomY ? Math.random() * h : -36 - Math.random() * 80,
      vy: isBamboo ? (24 + depth * 26) : (22 + depth * 24),
      angle: isBamboo ? (Math.random() - 0.5) * 0.9 : Math.random() * Math.PI * 2,
      spin: isBamboo ? (Math.random() - 0.5) * 1.1 : (Math.random() - 0.5) * 1.7,
      flip: Math.random() * Math.PI * 2,
      flipSpeed: isBamboo ? (0.9 + Math.random() * 1.1) : (1.1 + Math.random() * 1.5),
      seed: Math.random() * 100,
      alpha: 0.65 + depth * 0.28,
    };
  }

  function resetParticles(randomY = false) {
    particles = [];
    const n = desiredCount();
    for (let i = 0; i < n; i++) particles.push(makeParticle(randomY));
  }

  function spawnRealRainSplash(x, y, depth, windBias, surface) {
    if (secondary.length > 360) return;
    secondary.push({
      kind: "impactCore",
      x,
      y: y - 0.5,
      rx: 1.8 + depth * 2.4,
      ry: 0.75 + depth * 1.0,
      life: 0,
      maxLife: 0.04 + Math.random() * 0.02,
    });

    const skew = (Math.random() - 0.5) * 0.45 + windBias * 0.22;
    const primaryN = 2 + Math.floor(Math.random() * 2);
    for (let i = 0; i < primaryN; i++) {
      const ang = -Math.PI * (0.14 + Math.random() * 0.72) + skew;
      const spd = 42 + Math.random() * 86 * (0.65 + depth * 0.55);
      secondary.push({
        kind: "droplet",
        x: x + (Math.random() - 0.5) * 2,
        y: y - 0.6,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd,
        drag: 0.975,
        r: 0.5 + Math.random() * 0.5,
        alpha: 0.48 + Math.random() * 0.34,
        surface,
        life: 0,
        maxLife: 0.18 + Math.random() * 0.16,
      });
    }

    const microN = 2 + Math.floor(Math.random() * 3);
    for (let i = 0; i < microN; i++) {
      const ang = -Math.PI * (0.08 + Math.random() * 0.84) + skew * 0.6;
      const spd = 24 + Math.random() * 58;
      secondary.push({
        kind: "droplet",
        x: x + (Math.random() - 0.5) * 2.5,
        y: y - 0.4,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd,
        drag: 0.9,
        r: 0.32 + Math.random() * 0.32,
        alpha: 0.28 + Math.random() * 0.3,
        surface,
        life: 0,
        maxLife: 0.12 + Math.random() * 0.12,
      });
    }
  }

  function spawnSnowKick(x, y, mvx, mvy, taken) {
    if (secondary.length > 520) return;
    const speed = Math.min(34, Math.hypot(mvx, mvy));
    const boost = 0.75 + (speed / 28) * 1.45;
    const count = taken > 0.12 ? 3 : 2;
    for (let i = 0; i < count; i++) {
      const roll = Math.random();
      const tier = roll < 0.32 ? "fine" : roll < 0.78 ? "mid" : "flake";
      const baseVx = Math.max(-320, Math.min(320, mvx * (tier === "fine" ? 9.5 : 13.5)));
      const spread = (Math.random() - 0.5) * 1.5;
      secondary.push({
        kind: "snowShard",
        variant: Math.floor(Math.random() * 3),
        isFine: tier === "fine",
        x: x + (Math.random() - 0.5) * 8,
        y: y + (Math.random() - 0.5) * 5,
        vx: baseVx * (0.55 + Math.random() * 0.65) + Math.sin(spread) * 85 * boost,
        vy: Math.max(-145, Math.min(35, mvy * 3.8)) - (tier === "fine" ? 38 : 62) * boost * (0.5 + Math.random() * 0.75),
        size: tier === "fine" ? (3.5 + Math.random() * 3.5) : tier === "mid" ? (6.5 + Math.random() * 5.0) : (10.5 + Math.random() * 5.5),
        angle: Math.random() * Math.PI * 2,
        spin: (Math.random() - 0.5) * (tier === "fine" ? 4.5 : 7.5),
        drag: tier === "fine" ? 0.935 : 0.962,
        gravity: tier === "fine" ? 58 : tier === "mid" ? 135 : 175,
        seed: Math.random() * 100,
        alpha: tier === "fine" ? (0.62 + Math.random() * 0.3) : (0.84 + Math.random() * 0.16),
        life: 0,
        maxLife: tier === "fine" ? (1.0 + Math.random() * 0.75) : (0.85 + Math.random() * 0.65),
      });
    }
  }

  function getSeasonalSprite(kind, subtype, variant, isDark) {
    if (kind === "sakura") {
      if (subtype === "springLeaf") return sprites.springLeaf;
      return sprites.sakura[variant % sprites.sakura.length];
    }
    if (kind === "summer") {
      if (subtype === "bamboo") return sprites.bamboo[variant % sprites.bamboo.length];
      return sprites.hydrangea[variant % sprites.hydrangea.length];
    }
    if (subtype === "osmanthus") return sprites.osmanthus[variant % sprites.osmanthus.length];
    if (subtype === "reed") return isDark ? sprites.reedDark : sprites.reedLight;
    return sprites.autumn[variant % sprites.autumn.length];
  }

  function syncWeatherState() {
    const root = document.documentElement;
    if (!root) return;
    const active = !state.paused && state.activeEffect !== "none";
    if (active) root.dataset.weatherActive = "true";
    else delete root.dataset.weatherActive;
  }

  function syncActiveEffect(initial = false) {
    const nextEffect = resolveEffectiveEffect();
    if (nextEffect !== state.activeEffect || initial) {
      state.activeEffect = nextEffect;
      if (initial) {
        transitionAge = 99;
        spawnBudget = 0;
        if (nextEffect === "none") {
          particles = [];
        } else {
          resetParticles(true);
        }
      } else {
        // 章节/天气切换时平滑淡出旧粒子，并按自然稳态流速从顶部渐入新粒子，避免第一批堆积成团
        for (const p of particles) {
          p.exiting = true;
          if (p.exitFade === undefined) p.exitFade = 1;
        }
        transitionAge = 0;
        spawnBudget = 0;
      }
    }
    if (state.activeEffect === "snow") {
      surfacePhy.seedInitialSnow();
    }
    syncWeatherState();
  }

  function steadySpawnRate(want) {
    const avgVyMap = { snow: 52, rain: 760, sakura: 42, autumn: 42, summer: 36 };
    const avgVy = avgVyMap[state.activeEffect] || 60;
    return (want * avgVy) / Math.max(480, state.height);
  }

  function update(dt, nowSec) {
    syncActiveEffect(false);
    transitionAge = Math.min(99, transitionAge + dt);
    const want = desiredCount();
    let activeCount = 0;
    for (let i = 0; i < particles.length; i++) {
      if (!particles[i].exiting) activeCount++;
    }
    if (activeCount < want) {
      // 切换前 1.2s 内从 35% 线性渐强到 100% 稳态速率，保证顶部不会出现密集粒子带
      const easeIn = Math.min(1, 0.35 + (transitionAge / 1.2) * 0.65);
      spawnBudget += steadySpawnRate(want) * easeIn * dt;
      const toAdd = Math.min(want - activeCount, Math.floor(spawnBudget));
      if (toAdd > 0) {
        spawnBudget -= toAdd;
        for (let k = 0; k < toAdd; k++) particles.push(makeParticle(false));
      }
    } else {
      spawnBudget = 0;
      if (activeCount > want) {
        let excess = activeCount - want;
        for (let i = particles.length - 1; i >= 0 && excess > 0; i--) {
          if (!particles[i].exiting) {
            particles[i].exiting = true;
            particles[i].exitFade = 1;
            excess--;
          }
        }
      }
    }

    const w = state.width;
    const h = state.height;
    const isSnow = state.activeEffect === "snow";
    const isRain = state.activeEffect === "rain";
    const gust = Math.sin(nowSec * 0.45) * 0.35 + (noise2D(nowSec * 0.25, 3.1) - 0.5) * 0.6;
    const windPx = (state.settings.wind + gust * 0.45) * 110;
    const maxSnow = state.settings.maxSnowHeight;

    surfacePhy.step(dt, isSnow, isRain);
    if (state.mouse.active && state.settings.brushEnabled) {
      surfacePhy.brushSnow(state.mouse.x, state.mouse.y, state.mouse.vx, state.mouse.vy, maxSnow, spawnSnowKick);
    }

    // 停驻花瓣/叶片物理状态机（零弹跳滑停）
    for (const s of surfacePhy.surfaces) {
      for (let i = s.rested.length - 1; i >= 0; i--) {
        const it = s.rested[i];
        it.life += dt;
        it.vx = it.vx * Math.exp(-5.8 * dt);
        if (Math.abs(state.settings.wind) > 0.75) it.vx += windPx * 0.12 * dt;
        it.localX += it.vx * dt;

        it.spin *= Math.exp(-5.5 * dt);
        const flutter = Math.sin(nowSec * 2.6 + it.wiggleSeed) * (0.02 + Math.abs(gust) * 0.035);
        it.angle += it.spin * dt;
        it.displayAngle = it.angle + flutter;

        const curTilt = Math.max(0.24, Math.abs(Math.cos(it.flip)));
        it.flipSpeed *= Math.exp(-4.8 * dt);
        it.flip += it.flipSpeed * dt;
        const settleLerp = 1 - Math.exp(-4.8 * dt);
        it.tiltY = it.tiltY === null ? curTilt : it.tiltY + (it.targetTilt - it.tiltY) * settleLerp;
        it.contact = Math.min(1, it.contact + dt * 3.2);

        const wx = s.rect.left + it.localX;
        const wy = s.surfaceY + it.offsetY;
        const dMouse = (state.mouse.active && state.settings.brushEnabled) ? Math.hypot(wx - state.mouse.x, wy - state.mouse.y) : 999;
        const wrong = it.kind !== state.activeEffect;
        const slippedOff = it.localX < -2 || it.localX > s.rect.width + 2;
        const blownAway = dMouse < 48 || it.life > it.maxLife || (Math.abs(state.settings.wind) > 1.15 && Math.random() < dt * 0.45);
        if (wrong) it.life += dt * 4.5;

        if (slippedOff || blownAway) {
          if (s.visible && secondary.length < 300) {
            secondary.push({
              kind: "lifted",
              subKind: it.kind,
              subtype: it.subtype,
              variant: it.variant,
              size: it.size,
              x: wx,
              y: wy,
              vx: slippedOff ? it.vx + (it.localX < 0 ? -18 : 18) : (dMouse < 48 ? state.mouse.vx * 8.5 : windPx * 0.9) + (Math.random() - 0.5) * 42,
              vy: slippedOff ? 18 : -34 - Math.random() * 52,
              angle: it.displayAngle,
              spin: (Math.random() - 0.5) * 4.0,
              life: 0,
              maxLife: 1.25 + Math.random() * 0.5,
            });
          }
          s.rested.splice(i, 1);
        }
      }
    }

    for (let i = particles.length - 1; i >= 0; i--) {
      const p = particles[i];
      if (p.exiting) {
        p.exitFade = (p.exitFade ?? 1) - dt * 0.82;
        if (p.exitFade <= 0.01) {
          particles.splice(i, 1);
          continue;
        }
      }
      if (p.kind === "snow") {
        const n = noise2D(p.x * 0.0045 + nowSec * 0.22, p.y * 0.0045 + p.seed);
        const turbX = (n - 0.5) * 90;
        let pushX = 0;
        if (state.mouse.active && state.settings.brushEnabled) {
          const dx = p.x - state.mouse.x;
          const dy = p.y - state.mouse.y;
          const d2 = dx * dx + dy * dy;
          if (d2 < 8100 && d2 > 1) pushX = (dx / Math.sqrt(d2)) * 48 + state.mouse.vx * 2.2;
        }
        const prevY = p.y;
        const curVx = windPx * (0.42 + p.depth * 0.32) + turbX + pushX;
        p.x += curVx * dt;
        p.y += p.vy * dt;
        p.rot += p.spin * dt;

        let landed = false;
        if (!p.exiting && p.layer !== "bokeh" && p.depth > 0.20) {
          for (const s of surfacePhy.visible) {
            const r = s.rect;
            if (p.x >= r.left + 4 && p.x <= r.right - 4) {
              const u = (p.x - r.left) / Math.max(1, r.width);
              const idx = Math.min(FIELD_BINS - 1, Math.max(0, Math.round(u * (FIELD_BINS - 1))));
              const topY = s.surfaceY - s.snow[idx] * maxSnow;
              if (prevY <= topY + 6 && p.y >= topY) {
                const narrowScale = Math.min(1, r.width / 200);
                const deposit = (0.09 + p.depth * 0.078) * (0.6 + 0.4 * narrowScale);
                if (s.settlingSnow.length < 72) {
                  s.settlingSnow.push({
                    layer: p.layer,
                    size: p.size,
                    localX: p.x - r.left,
                    vx: curVx * 0.35,
                    rot: p.rot,
                    alpha: p.alpha,
                    depositTotal: deposit,
                    life: 0,
                    maxLife: 0.65 + Math.random() * 0.4,
                  });
                } else {
                  surfacePhy.addSnow(s, u, deposit);
                }
                landed = true;
                break;
              }
            }
          }
        }
        if (landed || p.y > h + 30 || p.x < -160 || p.x > w + 160) {
          if (p.exiting) particles.splice(i, 1);
          else particles[i] = makeParticle(false);
        }
      } else if (p.kind === "rain") {
        p.prevX = p.x;
        p.prevY = p.y;
        const vx = windPx * 1.05;
        p.x += vx * dt;
        p.y += p.vy * dt;

        let hit = false;
        if (!p.exiting) {
          for (const s of surfacePhy.visible) {
            const r = s.rect;
            if (p.prevY <= s.surfaceY && p.y >= s.surfaceY) {
              const t = (s.surfaceY - p.prevY) / Math.max(0.001, p.y - p.prevY);
              const hitX = p.prevX + (p.x - p.prevX) * t;
              if (hitX >= r.left && hitX <= r.right) {
                const u = (hitX - r.left) / Math.max(1, r.width);
                surfacePhy.addRainHit(s, u, 0.6 + p.depth * 0.55);
                spawnRealRainSplash(hitX, s.surfaceY, p.depth, state.settings.wind, s);
                hit = true;
                break;
              }
            }
          }
        }
        if (!hit && p.y >= h - 2) {
          if (!p.exiting && Math.random() < 0.16) spawnRealRainSplash(p.x, h - 1, p.depth * 0.65, state.settings.wind, null);
          hit = true;
        }
        if (hit || p.x < -240 || p.x > w + 240) {
          if (p.exiting) particles.splice(i, 1);
          else particles[i] = makeParticle(false);
        }
      } else if (p.kind === "sakura" || p.kind === "autumn" || p.kind === "summer") {
        const isFluff = p.subtype === "reed";
        const isBamboo = p.subtype === "bamboo";
        const n = noise2D(p.x * 0.004 + nowSec * 0.28, p.y * 0.004 + p.seed);
        const turbX = (n - 0.5) * (isFluff ? 160 : isBamboo ? 140 : 125);
        const turbY = (noise2D(p.y * 0.005, nowSec * 0.35 + p.seed) - 0.5) * (isFluff ? 48 : 24);
        const prevY = p.y;
        const curVx = windPx * (isFluff ? 1.25 : isBamboo ? 1.15 : 0.85) + turbX;
        const curVy = isFluff ? p.vy + turbY : Math.max(14, p.vy + turbY);
        p.x += curVx * dt;
        p.y += curVy * dt;
        p.angle += p.spin * dt;
        p.flip += p.flipSpeed * dt;

        let landed = false;
        if (!p.exiting && p.canRest) {
          for (const s of surfacePhy.visible) {
            if (s.rested.length >= 20) continue;
            const r = s.rect;
            if (p.x >= r.left + 8 && p.x <= r.right - 8 && prevY <= s.surfaceY + 4 && p.y >= s.surfaceY) {
              if (Math.random() < (isBamboo ? 0.36 : 0.42)) {
                s.rested.push({
                  kind: p.kind,
                  subtype: p.subtype,
                  variant: p.variant,
                  size: p.size,
                  localX: p.x - r.left,
                  vx: curVx * 0.55,
                  offsetY: -2.2 + Math.random() * 3.0,
                  contact: 0.25,
                  angle: p.angle,
                  displayAngle: p.angle,
                  spin: p.spin * 0.6,
                  flip: p.flip,
                  flipSpeed: p.flipSpeed * 0.35,
                  tiltY: Math.max(0.24, Math.abs(Math.cos(p.flip))),
                  targetTilt: isBamboo ? (0.48 + Math.random() * 0.24) : (0.38 + Math.random() * 0.28),
                  wiggleSeed: Math.random() * 100,
                  life: 0,
                  maxLife: 9 + Math.random() * 9,
                });
                landed = true;
                break;
              }
            }
          }
        }
        if (landed || p.y > h + 44 || p.y < -90 || p.x < -180 || p.x > w + 180) {
          if (p.exiting) particles.splice(i, 1);
          else particles[i] = makeParticle(false);
        }
      }
    }

    for (let i = secondary.length - 1; i >= 0; i--) {
      const sp = secondary[i];
      sp.life += dt;
      if (sp.life >= sp.maxLife) {
        secondary.splice(i, 1);
        continue;
      }
      if (sp.kind === "droplet") {
        sp.vx *= sp.drag;
        sp.vy = sp.vy * sp.drag + 520 * dt;
        sp.x += sp.vx * dt;
        sp.y += sp.vy * dt;
        if (sp.vy > 0 && sp.surface && sp.surface.visible) {
          const r = sp.surface.rect;
          if (sp.y >= sp.surface.surfaceY && sp.x >= r.left && sp.x <= r.right) {
            secondary.splice(i, 1);
            continue;
          }
        }
      } else if (sp.kind === "snowShard") {
        const turb = (noise2D(sp.x * 0.009 + nowSec * 0.6, sp.y * 0.009 + sp.seed) - 0.5) * (sp.isFine ? 120 : 65);
        sp.vx = sp.vx * sp.drag + (windPx * (sp.isFine ? 0.55 : 0.28) + turb) * dt;
        sp.vy = sp.vy * sp.drag + sp.gravity * dt;
        sp.x += sp.vx * dt;
        sp.y += sp.vy * dt;
        sp.angle += sp.spin * dt;
        sp.spin *= 0.985;
      } else if (sp.kind === "lifted") {
        sp.vy += 68 * dt;
        sp.vx += windPx * 0.35 * dt;
        sp.x += sp.vx * dt;
        sp.y += sp.vy * dt;
        sp.angle += sp.spin * dt;
      }
    }

    state.mouse.vx *= 0.78;
    state.mouse.vy *= 0.78;
  }

  function renderOverlay() {
    ctx.clearRect(0, 0, state.width, state.height);
    const isDark = state.themeMode === "dark";
    const snowSet = isDark ? sprites.snowDark : sprites.snowLight;
    const maxSnow = state.settings.maxSnowHeight;

    for (const s of surfacePhy.visible) {
      const r = s.rect;

      for (const fl of s.settlingSnow) {
        const t = fl.life / fl.maxLife;
        const u = Math.min(0.99, Math.max(0.01, fl.localX / Math.max(1, r.width)));
        const idx = Math.min(FIELD_BINS - 1, Math.max(0, Math.round(u * (FIELD_BINS - 1))));
        const snowY = s.surfaceY - s.snow[idx] * maxSnow + t * 2.5;
        const img = snowSet[fl.layer];
        ctx.save();
        ctx.translate(r.left + fl.localX, snowY);
        ctx.rotate(fl.rot);
        ctx.scale(1 + t * 0.28, Math.max(0.28, 1 - t * 0.68));
        ctx.globalAlpha = fl.alpha * (1 - t * t);
        ctx.drawImage(img, -fl.size / 2, -fl.size / 2, fl.size, fl.size);
        ctx.restore();
      }

      for (const it of s.rested) {
        const fade = it.life > it.maxLife - 1.2 ? Math.max(0, (it.maxLife - it.life) / 1.2) : 1;
        const img = getSeasonalSprite(it.kind, it.subtype, it.variant, isDark);
        ctx.save();
        ctx.translate(r.left + it.localX, s.surfaceY + it.offsetY);
        ctx.rotate(it.displayAngle);
        ctx.scale(1, it.tiltY);
        ctx.globalAlpha = 0.96 * fade;
        ctx.shadowColor = `rgba(12, 10, 9, ${0.4 * it.contact})`;
        ctx.shadowBlur = 4.5 - it.contact * 1.5;
        ctx.shadowOffsetY = 2.2;
        ctx.drawImage(img, -it.size / 2, -it.size / 2, it.size, it.size);
        ctx.restore();
      }
    }

    for (const p of particles) {
      const fadeMul = p.exiting ? Math.max(0, p.exitFade ?? 1) : 1;
      if (fadeMul <= 0.01) continue;
      if (p.kind === "snow") {
        const img = snowSet[p.layer];
        ctx.save();
        ctx.globalAlpha = p.alpha * fadeMul;
        ctx.translate(p.x, p.y);
        if (p.layer === "crystal") ctx.rotate(p.rot);
        ctx.drawImage(img, -p.size / 2, -p.size / 2, p.size, p.size);
        ctx.restore();
      } else if (p.kind === "rain") {
        const windTilt = state.settings.wind * 0.13;
        const tx = p.x - p.len * windTilt;
        const ty = p.y - p.len;
        const ra = p.alpha * fadeMul;
        const grad = ctx.createLinearGradient(tx, ty, p.x, p.y);
        if (isDark) {
          grad.addColorStop(0, "rgba(195, 220, 242, 0)");
          grad.addColorStop(0.72, `rgba(205, 228, 248, ${ra * 0.62})`);
          grad.addColorStop(1, `rgba(236, 246, 255, ${ra})`);
        } else {
          grad.addColorStop(0, "rgba(76, 96, 116, 0)");
          grad.addColorStop(0.72, `rgba(72, 92, 112, ${ra * 0.58})`);
          grad.addColorStop(1, `rgba(52, 70, 90, ${ra * 0.92})`);
        }
        ctx.strokeStyle = grad;
        ctx.lineWidth = p.width;
        ctx.beginPath();
        ctx.moveTo(tx, ty);
        ctx.lineTo(p.x, p.y);
        ctx.stroke();
      } else if (p.kind === "sakura" || p.kind === "autumn" || p.kind === "summer") {
        const img = getSeasonalSprite(p.kind, p.subtype, p.variant, isDark);
        const isFluff = p.subtype === "reed";
        const flipScale = isFluff ? 1 : Math.cos(p.flip);
        ctx.save();
        ctx.translate(p.x, p.y);
        ctx.rotate(p.angle);
        if (!isFluff) ctx.scale(1, Math.max(0.24, Math.abs(flipScale)));
        ctx.globalAlpha = p.alpha * fadeMul * (isFluff ? 0.92 : (0.78 + 0.22 * Math.abs(flipScale)));
        ctx.drawImage(img, -p.size / 2, -p.size / 2, p.size, p.size);
        ctx.restore();
      }
    }

    for (const sp of secondary) {
      const t = sp.life / sp.maxLife;
      const fade = 1 - t;
      if (sp.kind === "impactCore") {
        const grow = 0.65 + t * 0.85;
        const rx = sp.rx * grow;
        const ry = sp.ry * (1.0 - t * 0.35);
        const alpha = Math.pow(fade, 1.3) * (isDark ? 0.58 : 0.42);
        ctx.save();
        ctx.translate(sp.x, sp.y);
        const rg = ctx.createRadialGradient(0, 0, 0, 0, 0, rx);
        rg.addColorStop(0, isDark ? `rgba(242, 250, 255, ${alpha})` : `rgba(255, 255, 255, ${alpha})`);
        rg.addColorStop(0.6, isDark ? `rgba(196, 224, 246, ${alpha * 0.35})` : `rgba(110, 138, 162, ${alpha * 0.3})`);
        rg.addColorStop(1, "rgba(196, 224, 246, 0)");
        ctx.fillStyle = rg;
        ctx.scale(1, Math.max(0.25, ry / Math.max(0.1, rx)));
        ctx.beginPath();
        ctx.arc(0, 0, rx, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      } else if (sp.kind === "droplet") {
        const tx = sp.x - sp.vx * 0.015;
        const ty = sp.y - sp.vy * 0.015;
        const a = fade * sp.alpha;
        ctx.save();
        const g = ctx.createLinearGradient(tx, ty, sp.x, sp.y);
        if (isDark) {
          g.addColorStop(0, "rgba(210, 234, 252, 0)");
          g.addColorStop(1, `rgba(232, 246, 255, ${a})`);
        } else {
          g.addColorStop(0, "rgba(74, 98, 120, 0)");
          g.addColorStop(1, `rgba(68, 92, 114, ${a * 0.88})`);
        }
        ctx.strokeStyle = g;
        ctx.lineWidth = sp.r;
        ctx.lineCap = "round";
        ctx.beginPath();
        ctx.moveTo(tx, ty);
        ctx.lineTo(sp.x, sp.y);
        ctx.stroke();
        ctx.restore();
      } else if (sp.kind === "snowShard") {
        const shardSet = isDark ? sprites.snowShardsDark : sprites.snowShardsLight;
        const img = shardSet[sp.variant];
        const fadeIn = Math.min(1, t * 8.0);
        const alpha = fadeIn * Math.pow(fade, 1.15) * sp.alpha;
        ctx.save();
        ctx.translate(sp.x, sp.y);
        ctx.rotate(sp.angle);
        ctx.globalAlpha = alpha;
        ctx.drawImage(img, -sp.size / 2, -sp.size / 2, sp.size, sp.size);
        ctx.restore();
      } else if (sp.kind === "lifted") {
        const img = getSeasonalSprite(sp.subKind, sp.subtype, sp.variant, isDark);
        ctx.save();
        ctx.translate(sp.x, sp.y);
        ctx.rotate(sp.angle);
        ctx.scale(1, Math.max(0.26, Math.abs(Math.cos(sp.life * 5.5))));
        ctx.globalAlpha = fade * 0.95;
        ctx.drawImage(img, -sp.size / 2, -sp.size / 2, sp.size, sp.size);
        ctx.restore();
      }
    }
  }

  function frame(now) {
    if (destroyed) return;
    const dt = Math.min(0.05, (now - lastTs) / 1000);
    lastTs = now;
    const sec = now / 1000;

    if (!state.paused && document.visibilityState !== "hidden") {
      const musicHost = document.querySelector(".music-box-host:not([hidden])");
      const isMusicVisible = Boolean(musicHost);
      if (isMusicVisible !== wasMusicVisible) {
        wasMusicVisible = isMusicVisible;
        bumpActiveSync(1600);
        edgeCanvas.classList.add("is-entering");
        if (scanTimer) window.clearTimeout(scanTimer);
        scanTimer = window.setTimeout(() => {
          if (destroyed) return;
          bumpActiveSync(1400);
          surfacePhy.scan(true);
          if (state.activeEffect === "snow") surfacePhy.seedInitialSnow();
          edgeCanvas.classList.remove("is-entering");
        }, isMusicVisible ? 380 : 280);
      } else if (needsScan || (isMusicVisible && musicHost.shadowRoot && surfacePhy.surfaces.length === 0)) {
        needsScan = false;
        bumpActiveSync(1400);
        surfacePhy.scan(false);
        if (state.activeEffect === "snow") surfacePhy.seedInitialSnow();
      }
      const curScrollX = window.scrollX;
      const curScrollY = window.scrollY;
      const scrolled = curScrollX !== lastScrollX || curScrollY !== lastScrollY;
      if (scrolled) {
        lastScrollX = curScrollX;
        lastScrollY = curScrollY;
        bumpActiveSync(1000);
      }
      if (skipSyncFrames > 0) {
        skipSyncFrames--;
      } else if (scrolled || now <= activeSyncUntil || (now - lastSyncAt >= 260)) {
        lastSyncAt = now;
        const canvasRect = overlayCanvas.getBoundingClientRect();
        if (
          (canvasRect.width > 0 && Math.abs(canvasRect.width - state.width) > 0.5)
          || (canvasRect.height > 0 && Math.abs(canvasRect.height - state.height) > 0.5)
        ) {
          resizeAll();
        } else {
          lastCanvasLeft = canvasRect.left;
          lastCanvasTop = canvasRect.top;
          surfacePhy.sync(state.width, state.height, lastCanvasLeft, lastCanvasTop);
        }
      }
      update(dt, sec);
      edgeWebGL.render(sec, state, surfacePhy.visible);
      renderOverlay();
    } else if (state.paused) {
      ctx.clearRect(0, 0, state.width, state.height);
      edgeWebGL.render(sec, state, []);
    }
    rafId = window.requestAnimationFrame(frame);
  }

  const handleScroll = () => {
    bumpActiveSync(1000);
  };
  const handleWheel = () => bumpActiveSync(1000);
  const handleResize = () => {
    bumpActiveSync(1200);
    resizeAll();
  };
  const handlePointerDown = (e) => {
    bumpActiveSync(1000);
    state.mouse.x = e.clientX;
    state.mouse.y = e.clientY;
    state.mouse.vx = 0;
    state.mouse.vy = 0;
    state.mouse.active = true;
  };
  const handlePointerMove = (e) => {
    if (state.mouse.active) {
      state.mouse.vx = e.clientX - state.mouse.x;
      state.mouse.vy = e.clientY - state.mouse.y;
    }
    state.mouse.x = e.clientX;
    state.mouse.y = e.clientY;
    state.mouse.active = true;
  };
  const handlePointerEnd = (e) => {
    bumpActiveSync(900);
    if (e.pointerType !== "mouse") {
      state.mouse.active = false;
      state.mouse.vx = 0;
      state.mouse.vy = 0;
    }
  };
  const handlePointerLeave = () => {
    state.mouse.active = false;
    state.mouse.vx = 0;
    state.mouse.vy = 0;
  };

  let domObserver = null;
  if (typeof MutationObserver !== "undefined" && document.body) {
    domObserver = new MutationObserver(() => {
      needsScan = true;
    });
    domObserver.observe(document.body, { childList: true, subtree: true });
  }

  window.addEventListener("scroll", handleScroll, { passive: true });
  window.addEventListener("wheel", handleWheel, { passive: true });
  window.addEventListener("resize", handleResize);
  window.addEventListener("pointerdown", handlePointerDown, { passive: true });
  window.addEventListener("pointermove", handlePointerMove, { passive: true });
  window.addEventListener("pointerup", handlePointerEnd, { passive: true });
  window.addEventListener("pointercancel", handlePointerEnd, { passive: true });
  window.addEventListener("pointerleave", handlePointerLeave);

  resizeAll();
  surfacePhy.scan(true, initialOptions.routeKey || "");
  syncActiveEffect(true);
  rafId = window.requestAnimationFrame(frame);

  return {
    updateOptions(next = {}) {
      if (next.mode !== undefined) state.mode = next.mode;
      if (next.themeMode !== undefined && next.themeMode !== state.themeMode) {
        state.themeMode = next.themeMode;
        skipSyncFrames = 2;
      }
      if (next.settings !== undefined) state.settings = normalizeSeasonalAtmosphere(next.settings);
      if (next.paused !== undefined) state.paused = Boolean(next.paused);
      syncActiveEffect(false);
    },
    refreshSurfaces(routeKey = "") {
      bumpActiveSync(1800);
      edgeCanvas.classList.add("is-entering");
      secondary = [];
      if (scanTimer) window.clearTimeout(scanTimer);
      // 等待页面转场与卡片入场动画显露后再扫描、撒雪并淡入边缘层，避免积雪比 DOM 先出现
      scanTimer = window.setTimeout(() => {
        if (!destroyed) {
          bumpActiveSync(1400);
          surfacePhy.scan(false, routeKey);
          if (state.activeEffect === "snow") surfacePhy.seedInitialSnow();
          edgeCanvas.classList.remove("is-entering");
        }
      }, 460);
    },
    destroy() {
      destroyed = true;
      edgeCanvas.classList.remove("is-entering");
      delete document.documentElement?.dataset?.weatherActive;
      if (rafId !== null) window.cancelAnimationFrame(rafId);
      if (scanTimer) window.clearTimeout(scanTimer);
      if (domObserver) domObserver.disconnect();
      window.removeEventListener("scroll", handleScroll);
      window.removeEventListener("wheel", handleWheel);
      window.removeEventListener("resize", handleResize);
      window.removeEventListener("pointerdown", handlePointerDown);
      window.removeEventListener("pointermove", handlePointerMove);
      window.removeEventListener("pointerup", handlePointerEnd);
      window.removeEventListener("pointercancel", handlePointerEnd);
      window.removeEventListener("pointerleave", handlePointerLeave);
      edgeWebGL.destroy();
    },
  };
}
