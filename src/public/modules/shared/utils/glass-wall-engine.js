import {
  createDropletSystem, createMistField, extractSoftPhotoTint, glassFrameDelta, stampMistTrail,
  stepDropletSystem, stepMistCondensation,
} from "./glass-wall-math.js";

const PHOTO_LIMIT = 8;
const MAX_CAR_LAMPS = 10;
const TILE = 32;
const SLOTS = 4;
const photoSelector = [
  "[data-photo-id] img", ".work-card__image img", ".recent-card img", ".archive-card img",
  ".hero__image img", ".collection-overview__image img", ".about-page__portrait img",
].join(", ");

// Normalized center, radius in viewport heights, parallax factor.
const lights = [
  [.046,.43,.032,.34], [.122,.65,.022,.25], [.19,.48,.01,.14], [.234,.53,.016,.14],
  [.32,.36,.026,.25], [.41,.63,.012,.14], [.51,.56,.009,.14], [.588,.52,.015,.25],
  [.66,.72,.037,.34], [.704,.45,.019,.25], [.78,.32,.012,.14], [.816,.59,.018,.25],
  [.855,.62,.035,.34], [.94,.49,.024,.25], [.97,.26,.046,.34], [.078,.81,.041,.34],
];

// Precomputed lamp base colors and shimmer parameters for the 16 nocturnal bokeh lights.
const LIGHT_META = lights.map(([, , , depth], i) => {
  const rgb = (i === 11 || i === 3) ? [0.88, 0.30, 0.24]
    : i % 3 === 1 ? [0.46, 0.80, 0.96]
    : i % 4 === 0 ? [1.0, 0.66, 0.32]
    : [1.0, 0.80, 0.56];
  const gain = 0.64 + depth;
  return {
    r: rgb[0] * gain,
    g: rgb[1] * gain,
    b: rgb[2] * gain,
    freq: 1.4 + (i % 5) * 0.37,
    phase: i * 2.1,
    hex: (i === 11 || i === 3) ? "#e04d3d"
      : i % 3 === 1 ? "#75ccf5"
      : i % 4 === 0 ? "#ffa852"
      : "#ffcc8f",
  };
});

const fract = n => n - Math.floor(n);
function glslHash(px, py) {
  let qx = fract(px * 0.1031);
  let qy = fract(py * 0.1030);
  let qz = fract(px * 0.0973);
  const d = qx * (qy + 33.33) + qy * (qz + 33.33) + qz * (qx + 33.33);
  qx += d;
  qy += d;
  qz += d;
  return fract((qx + qy) * qz);
}

const CAR_SLOTS = Array.from({ length: 5 }, (_, car) => ({
  id: car,
  speed: 0.008 + 0.011 * glslHash(car, 2.7),
  phase: glslHash(car, 9.3) * 7.0,
}));

const smoothstep = (e0, e1, x) => {
  const t = Math.min(1, Math.max(0, (x - e0) / (e1 - e0)));
  return t * t * (3 - 2 * t);
};

const vertex = `#version 300 es
out vec2 uv;
void main() {
  vec2 p = vec2(gl_VertexID == 1 ? 2.0 : 0.0, gl_VertexID == 2 ? 2.0 : 0.0);
  uv = vec2(p.x, 1.0 - p.y);
  gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0);
}`;

const NOISE_GLSL = `
float hash(vec2 p) {
  vec3 q = fract(p.xyx * vec3(.1031, .1030, .0973));
  q += dot(q, q.yzx + 33.33);
  return fract((q.x + q.y) * q.z);
}
float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f*f*(3.0-2.0*f);
  return mix(mix(hash(i), hash(i+vec2(1.0,0.0)), f.x),
             mix(hash(i+vec2(0.0,1.0)), hash(i+1.0), f.x), f.y);
}
float fbm(vec2 p) {
  float value = 0.55 * noise(p);
  value += 0.30 * noise(p * 2.13 + vec2(11.7, 5.3));
  value += 0.15 * noise(p * 4.41 + vec2(3.1, 17.9));
  return value;
}`;

// Pass 1: Low-resolution nocturnal exterior rendered into the mipmapped FBO.
const worldFragment = `#version 300 es
precision highp float;
in vec2 uv;
out vec4 color;
uniform vec2 size, eye;
uniform float clockTime, scrollOffset;
uniform vec4 lights[16];
uniform vec3 lightCols[16];
uniform int carLampCount, photoCount;
uniform vec4 carPos[${MAX_CAR_LAMPS}], carColor[${MAX_CAR_LAMPS}];
uniform vec4 frames[${PHOTO_LIMIT}], photoTint[${PHOTO_LIMIT}];
uniform float photoClarity[${PHOTO_LIMIT}];
${NOISE_GLSL}

vec3 bounce(vec2 p, vec2 aspect, out float clarity) {
  vec3 tint = vec3(0.0);
  clarity = 0.0;
  vec2 echoShift = vec2(.016, .082) + eye * .022;
  for (int i = 0; i < photoCount; i++) {
    vec4 rect = frames[i];
    vec2 delta = p - rect.xy;
    vec2 outside = max(abs(delta) - rect.zw, 0.0) * aspect;
    vec2 echo = max(abs(delta - echoShift) - rect.zw, 0.0) * aspect * vec2(12.0, 4.0);
    vec4 pt = photoTint[i];
    float glow = exp(-dot(outside, outside) * pt.w);
    tint += pt.rgb * (glow + 0.52 * exp(-dot(echo, echo)));
    clarity = max(clarity, glow * photoClarity[i]);
  }
  return clamp(tint, vec3(-.20), vec3(.20));
}

float rain(vec2 p, float scale, float speed, float seed) {
  float slant = mix(.11, .16, seed);
  p.x += p.y * slant;
  vec2 scaled = p * vec2(size.y / scale, size.y / (scale * 3.8));
  float col = floor(scaled.x);
  float colPhase = hash(vec2(col, seed * 17.3 + 4.1));
  float colSpeed = .78 + .44 * hash(vec2(col + 13.7, seed * 9.7 + 2.3));
  scaled.y -= clockTime * speed * colSpeed * .56 + colPhase * 11.3;
  vec2 cell = vec2(col, floor(scaled.y));
  if (hash(cell + vec2(seed * 3.1, seed * 7.4)) < .56) return 0.0;
  vec2 local = vec2(fract(scaled.x), fract(scaled.y));
  float xCenter = .14 + .72 * hash(cell + vec2(19.3, seed * 5.9));
  float len = .18 + .26 * hash(cell + vec2(seed * 11.1, 27.9));
  float yCenter = .22 + .56 * hash(cell + vec2(31.7, 14.3 + seed * 8.2));
  float yRel = (local.y - yCenter) / len + .5;
  if (yRel < 0.0 || yRel > 1.0) return 0.0;
  float widthPx = (1.1 + .7 * hash(cell + vec2(7.1, 41.3 + seed))) / scale;
  float crossMask = 1.0 - smoothstep(0.0, widthPx, abs(local.x - xCenter));
  float taper = smoothstep(0.0, .82, yRel) * (1.0 - smoothstep(.86, 1.0, yRel));
  float alpha = .22 + .78 * hash(cell + vec2(seed * 23.1, 5.7));
  return crossMask * taper * alpha;
}

void main() {
  vec2 p = uv;
  vec2 aspect = vec2(size.x / size.y, 1.0);
  vec2 shift = vec2(.12, .075) * eye + vec2(0.0, .34 * scrollOffset);
  vec2 farUV = p * aspect + shift * .12;
  vec2 clouds = farUV * vec2(3.0, 5.0) + vec2(clockTime * .013, 0.0);
  float cloud = fbm(clouds);
  float y = farUV.y + .09 * (cloud - .5);
  float horizon = smoothstep(.05, .58, y);
  vec3 c = mix(vec3(7.0, 11.0, 18.0), vec3(26.0, 38.0, 52.0), horizon);
  c = mix(c, vec3(8.0, 13.0, 20.0), smoothstep(.60, .96, y));
  c += (cloud - .48) * 14.0;
  c += smoothstep(.54, .86, cloud) * vec3(8.0, 10.0, 14.0);
  // Low rain clouds catching subtle warm-cool city sky-bounce near the horizon.
  float skyBounce = smoothstep(.32, .58, y) * (1.0 - smoothstep(.58, .78, y));
  if (skyBounce > 0.0) {
    float warmCloud = smoothstep(.35, .78, fbm(clouds * 0.85 + vec2(4.2, 1.9)));
    c += skyBounce * mix(vec3(6.0, 11.0, 17.0), vec3(15.0, 13.0, 12.0), warmCloud) * (.55 + .45 * cloud);
  }
  // Low ridge and courtyard mist bank.
  float bank = 1.0 - smoothstep(0.0, .13, abs(y - .59));
  if (bank > 0.0) {
    float ridge = .53 + .044 * noise(vec2(farUV.x * 4.0, 3.0)) + .009 * noise(vec2(farUV.x * 21.0, 7.0));
    c -= vec3(4.2, 3.64, 3.08) * smoothstep(ridge - .038, ridge + .038, farUV.y) * bank;
    c += vec3(2.88, 3.20, 3.52) * bank;
  }
  // Distant nocturnal skyline silhouette and soft out-of-focus lit windows.
  if (farUV.y > 0.42 && farUV.y < 0.69) {
    float bx = farUV.x * 16.0;
    float bid = floor(bx);
    float bLocal = fract(bx);
    float bSeed = hash(vec2(bid, 13.7));
    float bSeed2 = hash(vec2(bid + 5.1, 29.3));
    float roofY = 0.44 + 0.14 * bSeed;
    float subGap = step(0.06, bLocal) * step(bLocal, 0.94);
    float bHeight = mix(0.57, roofY, subGap);
    float inBuilding = smoothstep(bHeight - 0.014, bHeight + 0.014, farUV.y)
                     * (1.0 - smoothstep(0.60, 0.68, farUV.y));
    vec3 bColor = vec3(5.0, 9.0, 14.0) + vec3(3.0, 4.0, 5.0) * bSeed2;
    c = mix(c, bColor, inBuilding * 0.72);
    if (inBuilding > 0.05) {
      vec2 winGrid = vec2(farUV.x * 140.0, farUV.y * 190.0);
      vec2 wCell = floor(winGrid);
      vec2 wLocal = fract(winGrid);
      float wRand = hash(wCell + vec2(bid * 3.7, 7.1));
      if (wRand > 0.84) {
        float wMask = smoothstep(0.84, 0.99, wRand);
        vec2 wd = (wLocal - 0.5) * vec2(1.0, 1.35);
        float wGlow = exp(-dot(wd, wd) * 9.5);
        float wTone = hash(wCell + vec2(41.3, 19.7));
        vec3 wColor = mix(vec3(255.0, 198.0, 128.0), vec3(168.0, 214.0, 240.0), smoothstep(0.65, 0.92, wTone));
        float hazeAtten = 0.42 + 0.58 * (1.0 - smoothstep(0.50, 0.65, farUV.y));
        c += wColor * wMask * wGlow * inBuilding * hazeAtten * 0.14;
      }
    }
  }
  vec2 mid = p * aspect + shift * .32;
  float roof = .595 + .016 * noise(vec2(mid.x * 7.0, 1.0)) - .004 * cos(mid.x * 19.0);
  float eave = 1.0 - smoothstep(0.0, .031, abs(mid.y - roof));
  float hall = smoothstep(roof - .021, roof + .048, mid.y) * (1.0 - smoothstep(.66, .86, mid.y));
  c -= (eave * .42 + hall * .64) * vec3(5.28, 4.62, 3.96) * (1.0 - .58 * cloud);
  float span = .29 + .09 * mid.x;
  float column = abs(fract(log(span / .29) * 11.11 + .16) - .5);
  float post = 1.0 - smoothstep(.017, .079, column);
  float screen = 1.0 - smoothstep(.065, .26, column);
  c -= (post * .76 + screen * .44) * vec3(6.2, 5.2, 4.4) * (.55 + .45 * hall);
  c += vec3(4.2, 4.76, 5.04) * smoothstep(.35, .92, noise(vec2((mid.x - .46 * mid.y) * 5.0 + clockTime * .018, 4.0)));
  c /= 255.0;

  // Nocturnal bokeh lights and lazily-rippled wet-road vertical reflections.
  float roadRipple = -1.0;
  for (int i = 0; i < 16; i++) {
    vec4 orb = lights[i];
    vec2 dp = (p - orb.xy) * aspect + shift * orb.w;
    vec2 q = dp / orb.z;
    float d2 = dot(q, q);
    if (d2 <= 9.0) {
      float d = sqrt(d2);
      float core = 1.0 - smoothstep(0.0, 1.05, d);
      float ring = .32 * smoothstep(.42, .88, d) * (1.0 - smoothstep(.88, 1.12, d));
      float bloom = .28 * exp(-d2 * .34);
      c += lightCols[i] * .31 * (core * .76 + ring + bloom);
    }
    if (orb.y > 0.36 && p.y > orb.y + 0.04) {
      float w = max(.012, orb.z * 1.15);
      float rx = abs(dp.x) / w;
      if (rx < 3.2) {
        if (roadRipple < 0.0) {
          roadRipple = 0.65 + 0.35 * noise(vec2(p.x * 24.0, p.y * 90.0 + clockTime * 0.5));
        }
        float dy = p.y - (orb.y + 0.04);
        float streak = exp(-rx * rx * 1.4) * exp(-dy * 4.2) * smoothstep(0.0, 0.055, dy);
        c += lightCols[i] * streak * roadRipple * 0.14;
      }
    }
  }

  // Side-profile distant embankment vehicles (per-frame positions hoisted to CPU).
  float carRipple = -1.0;
  for (int k = 0; k < carLampCount; k++) {
    vec4 cp = carPos[k];
    vec4 cc = carColor[k];
    vec2 dp = (p - cp.xy) * aspect + shift * cp.z;
    vec2 dq = dp * cp.w;
    if (cc.w != 0.0 && dq.x * cc.w > 0.0) dq.x /= 1.45;
    float cd2 = dot(dq, dq);
    if (cd2 < 12.0) {
      c += cc.rgb * (0.72 * exp(-cd2 * 0.85) + 0.28 * exp(-cd2 * 0.22));
    }
    if (p.y > cp.y + 0.014) {
      float rx = abs(dp.x) * (cp.w / 1.45);
      if (rx < 3.0) {
        if (carRipple < 0.0) {
          carRipple = 0.65 + 0.35 * noise(vec2(p.x * 26.0, p.y * 96.0 + clockTime * 0.6));
        }
        float dy = p.y - (cp.y + 0.014);
        float ref = exp(-rx * rx * 1.5) * exp(-dy * 6.5) * smoothstep(0.0, 0.03, dy);
        c += cc.rgb * ref * carRipple * 0.55;
      }
    }
  }

  vec2 outside = p * aspect + shift * .42;
  float rainMask = 0.42 * rain(outside, 26.0, 4.2, 0.42)
                 + 0.78 * rain(outside + vec2(0.11, 0.07), 40.0, 6.6, 0.18)
                 + 0.92 * rain(outside + vec2(0.37, 0.19), 68.0, 9.2, 0.73);
  if (rainMask > 0.0) {
    float luma = dot(c, vec3(0.299, 0.587, 0.114));
    vec3 nightRainCol = mix(vec3(0.62, 0.74, 0.86), c + vec3(0.28, 0.34, 0.42), 0.55) * (0.14 + 1.65 * luma);
    c += nightRainCol * rainMask;
  }

  float clarity;
  c += bounce(p, aspect, clarity);
  color = vec4(c, clarity);
}`;

// Pass 2: Full-resolution architectural glass wall, mist, micro-beads, and refracting droplets.
const glassFragment = `#version 300 es
precision highp float;
precision highp sampler2D;
in vec2 uv;
out vec4 color;
uniform vec2 size, invSize, eye;
uniform float worldScale;
uniform sampler2D exterior, fogMap, drops;
uniform vec3 vertical;
uniform vec2 horizontal;
uniform vec2 panes[12];
uniform int columns;
${NOISE_GLSL}
vec2 hash2(vec2 p) {
  vec3 q = fract(p.xyx * vec3(.1031, .1030, .0973));
  q += dot(q, q.yzx + 33.33);
  return fract((q.xx + q.yz) * q.zy);
}

vec3 frostedView(vec2 center, float mist, vec3 clearColor) {
  if (mist < .04) return clearColor;
  float radius = mist * min(32.0, size.y * .038) * 1.24;
  float lod = max(0.0, log2(max(1.0, radius * .54 * worldScale)));
  vec2 r = radius * invSize;
  vec3 sum = textureLod(exterior, center, lod).rgb * .20;
  sum += .10 * textureLod(exterior, center + vec2( 0.9239,  0.3827) * r * .55, lod).rgb;
  sum += .10 * textureLod(exterior, center + vec2( 0.3827,  0.9239) * r, lod).rgb;
  sum += .10 * textureLod(exterior, center + vec2(-0.3827,  0.9239) * r * .55, lod).rgb;
  sum += .10 * textureLod(exterior, center + vec2(-0.9239,  0.3827) * r, lod).rgb;
  sum += .10 * textureLod(exterior, center + vec2(-0.9239, -0.3827) * r * .55, lod).rgb;
  sum += .10 * textureLod(exterior, center + vec2(-0.3827, -0.9239) * r, lod).rgb;
  sum += .10 * textureLod(exterior, center + vec2( 0.3827, -0.9239) * r * .55, lod).rgb;
  sum += .10 * textureLod(exterior, center + vec2( 0.9239, -0.3827) * r, lod).rgb;
  return sum;
}

float nearest(float a, float b) { return abs(a) < abs(b) ? a : b; }
vec3 architecture(vec2 px, out vec2 offset, out float contact) {
  vec3 dx = px.x - vertical;
  vec2 dy = px.y - horizontal;
  int col = int(dx.x > 0.0) + int(dx.y > 0.0) + int(dx.z > 0.0);
  int row = int(dy.x > 0.0) + int(dy.y > 0.0);
  vec2 plate = panes[row * columns + col];
  float shift = plate.x;
  vec2 seam = vec2(nearest(dx.x, nearest(dx.y, dx.z)), nearest(dy.x, dy.y));
  vec2 bend = sign(seam) * 7.0 * (1.0 - smoothstep(vec2(0.0), vec2(4.0), abs(seam)));
  offset = (shift * vec2(174.0, -123.0) + bend) * invSize;

  float d = nearest(seam.x, seam.y);
  float ad = abs(d);
  contact = mix(.24, 1.0, smoothstep(.45, 2.25, ad));
  float edge = 1.0 - smoothstep(1.3, 3.8, ad);
  float shade = 1.0 - smoothstep(.1, 1.24, abs(d + 1.65));
  float glint = 1.0 - smoothstep(.08, 1.18, abs(d - 1.95));
  return vec3(.74, .91, 1.0) * shift
       + plate.y * (edge * vec3(0.02916, 0.03564, 0.03888) + glint * vec3(0.0972, 0.1188, 0.1296) - shade * .062);
}

vec3 microBeads(vec3 glass, vec2 center, vec2 px, float mist, float contact, float invAspectX) {
  float mask = smoothstep(0.14, 0.48, mist);
  if (mask < 0.01) return glass;
  float cellSize = 34.0;
  vec2 grid = px / cellSize;
  vec2 cell = floor(grid);
  vec2 rnd = hash2(cell + 11.7);
  if (rnd.x > 0.24) return glass;
  vec2 jitter = hash2(cell + vec2(29.0, 20.8));
  float radius = mix(1.6, 4.2, rnd.y * rnd.y);
  float stretch = mix(1.05, 1.22, hash(cell + vec2(15.4, 41.1)));
  float margin = (radius * stretch + 1.0) / cellSize;
  vec2 localCenter = mix(vec2(margin), vec2(1.0 - margin), jitter);
  vec2 q = (fract(grid) - localCenter) * cellSize / vec2(radius, radius * stretch);
  float r = length(q);
  if (r > 1.38) return glass;
  float shadow = (1.0 - smoothstep(0.72, 1.28, length(q - vec2(0.14, 0.24)))) * mask * contact;
  glass *= 1.0 - 0.13 * shadow;
  float aa = min(0.5, 0.7 / radius);
  float coverage = (1.0 - smoothstep(1.0 - aa, 1.0 + aa, r)) * mask * contact;
  if (coverage <= 0.0) return glass;
  vec3 normal = normalize(vec3(q, sqrt(max(0.02, 1.0 - min(1.0, r * r)))));
  vec2 refractOffset = vec2(-normal.x * invAspectX, normal.y) * 0.044;
  vec2 refractUv = clamp(center + refractOffset, vec2(0.002), vec2(0.998));
  vec3 lens = textureLod(exterior, refractUv, 0.0).rgb;
  vec3 pivot = vec3(0.075, 0.113, 0.16);
  lens = (lens - pivot) * 1.42 + pivot;
  float rim = smoothstep(0.60, 1.0, r) * (0.42 - 0.14 * q.y);
  float focus = (1.0 - smoothstep(0.04, 0.26, abs(r - 0.74))) * smoothstep(0.18, 0.76, q.y);
  float spark = 1.0 - smoothstep(0.04, 0.20 + aa * 0.5, length(q + vec2(0.31, 0.45) - eye * 0.06));
  lens = mix(lens, vec3(0.012, 0.028, 0.052), rim * 0.55);
  lens += mix(vec3(0.82, 0.92, 1.0), lens * 1.45 + 0.18, 0.5) * (focus * 0.30);
  lens += vec3(0.88, 0.95, 1.0) * (spark * 0.58 + 0.03 * q.y / max(1.0, r));
  return mix(glass, lens, coverage * 0.68);
}

vec3 wetGlass(vec3 glass, vec2 center, vec2 px, float mist, float contact) {
  float invAspectX = size.y * invSize.x;
  if (mist > 0.13) {
    glass = microBeads(glass, center, px, mist, contact, invAspectX);
  }
  ivec2 tile = ivec2(px / ${TILE}.0);
  tile.x *= ${SLOTS};
  float restMistMask = smoothstep(0.08, 0.34, mist);
  for (int i = 0; i < ${SLOTS}; i++) {
    vec4 bead = texelFetch(drops, tile + ivec2(i, 0), 0);
    if (bead.z <= 0.0) break;
    float stretch = 1.0 + floor(bead.w) / 4096.0;
    vec2 q = (px - bead.xy) / vec2(bead.z, bead.z * stretch);
    float detail = smoothstep(1.35, 2.75, bead.z);
    float pull = detail * (.45 + .55 * smoothstep(1.06, 1.42, stretch));
    float tail = max(0.0, -q.y);
    q.x *= 1.0 + pull * (.36 * tail * tail - .13 * smoothstep(-.32, .65, q.y));
    float r = length(q);
    if (r > 1.58) continue;
    float isSliding = smoothstep(1.165, 1.195, stretch);
    float mistMask = mix(restMistMask, 1.0, isSliding);
    float opacity = fract(bead.w) * 2.0 * contact * mistMask;
    if (opacity < 0.01) continue;
    float shadow = 1.0 - smoothstep(.74, 1.34, length(q - vec2(.16, .25)));
    glass *= 1.0 - .20 * shadow * opacity * mix(.18, .90, detail);
    float aa = min(.48, .54 / bead.z);
    float coverage = 1.0 - smoothstep(1.0 - aa, 1.0 + aa, r);
    if (coverage <= 0.0) continue;
    vec2 gravQ = vec2(q.x, q.y * (1.0 - 0.14 * max(0.0, q.y)));
    vec3 normal = normalize(vec3(gravQ, sqrt(max(0.02, 1.0 - min(1.0, r * r)))));
    float refractScale = mix(0.028, 0.085, detail);
    vec2 refractDir = vec2(-normal.x * invAspectX, normal.y);
    vec2 refractUv = clamp(center + refractDir * refractScale, vec2(0.002), vec2(0.998));
    vec3 lens;
    if (detail > 0.35) {
      vec2 disp = refractDir * (0.0025 * detail);
      lens = vec3(
        textureLod(exterior, clamp(refractUv + disp, vec2(0.002), vec2(0.998)), 0.0).r,
        textureLod(exterior, refractUv, 0.0).g,
        textureLod(exterior, clamp(refractUv - disp, vec2(0.002), vec2(0.998)), 0.0).b
      );
    } else {
      lens = textureLod(exterior, refractUv, 0.0).rgb;
    }
    float rim = smoothstep(.58, 1.0, r) * (.38 - .15 * q.y) * .48;
    float focus = (1.0 - smoothstep(.02, .22, abs(r - .75))) * smoothstep(.20, .74, q.y);
    float spark = 1.0 - smoothstep(.04, .175 + aa * .5, length(q + vec2(.31, .46) - eye * .085));
    vec3 pivot = vec3(.075, .113, .16);
    lens = (lens - pivot) * 1.46 + pivot;
    lens = mix(glass, lens, .12 + .88 * detail);
    lens = mix(lens, vec3(.010, .026, .050), rim * (.12 + .88 * detail));
    vec3 causticTint = mix(vec3(.84, .94, 1.0), lens * 1.45 + 0.25, 0.55);
    lens += causticTint * (focus * .46 * detail);
    lens += vec3(.88, .95, 1.0) * (spark * mix(.20, .96, detail) + .045 * q.y / max(1.0, r) * detail);
    glass = mix(glass, lens, coverage * opacity);
  }
  return glass;
}

void main() {
  vec2 px = uv * size, offset;
  float contact;
  vec3 surface = architecture(px, offset, contact);
  vec2 center = uv + offset;
  center.y = 1.0 - center.y;
  vec4 outside = textureLod(exterior, center, 0.0);
  float clarity = outside.a;
  vec2 dew = vec2(noise(px * .14), noise(px * .31)) - .5;
  vec2 p = uv + dew * 1.6 * invSize;
  float mistRaw = texture(fogMap, p).r * (1.0 - .88 * clarity);
  float mist = mistRaw > 0.005 ? clamp(mistRaw * (0.82 + 0.32 * fbm(px * 0.0085)), 0.0, 1.0) : 0.0;
  vec3 glass = frostedView(center, mist, outside.rgb);
  float outsideLuma = dot(glass, vec3(0.299, 0.587, 0.114));
  if (mist > 0.0) {
    float frost = .54 * hash(floor(gl_FragCoord.xy)) + .29 * noise(px * .38) + .17 * noise(px * .09);
    vec3 nightVeil = glass * 0.82 + vec3(0.048, 0.072, 0.102);
    glass = mix(glass, nightVeil, mist * .46);
    glass += mist * (.018 + .065 * outsideLuma) * (frost - .5);
  }
  glass += surface;
  if (clarity > 0.0) {
    float clarityGlow = 0.052 * (1.0 - 0.45 * smoothstep(0.18, 0.52, outsideLuma));
    glass += vec3(.53, .84, 1.0) * clarityGlow * clarity;
  }
  float diag = uv.x * 0.65 + uv.y * 0.35 - 0.1 * eye.x;
  float sheen = smoothstep(0.15, 0.55, diag) * (1.0 - smoothstep(0.55, 0.95, diag));
  glass += vec3(0.014, 0.022, 0.032) * sheen;
  vec2 vc = uv - 0.5;
  float vig = 1.0 - 0.22 * smoothstep(0.26, 0.78, length(vc * vec2(1.05, 1.15)));
  glass *= vig;
  color = vec4(clamp(wetGlass(glass, center, px, mist, contact), 0.0, 1.0), 1.0);
}`;

// Store only the lenses intersecting each tile, prioritizing sliding drops first.
// This bounds fragment work independently of the total number of beads.
function packDrops(grid, system) {
  const { width, height, staticBeads, hasSliding } = system;
  const { data, cols, rows } = grid;
  data.fill(0);
  const startPass = hasSliding ? 0 : 1;
  for (let pass = startPass; pass < 2; pass++) {
    const wantSliding = pass === 0;
    for (let b = 0; b < staticBeads.length; b++) {
      const drop = staticBeads[b];
      if (hasSliding && drop.sliding !== wantSliding) continue;
      const x = drop.x * width;
      const y = drop.y * height;
      const r = drop.r * height;
      const extent = r * drop.stretch * 1.65;
      const right = Math.min(cols - 1, Math.floor((x + extent) / TILE));
      const bottom = Math.min(rows - 1, Math.floor((y + extent) / TILE));
      for (let j = Math.max(0, Math.floor((y - extent) / TILE)); j <= bottom; j++) {
        for (let i = Math.max(0, Math.floor((x - extent) / TILE)); i <= right; i++) {
          let k = (j * cols + i) * SLOTS * 4;
          for (let slot = 0; slot < SLOTS; slot++, k += 4) {
            if (data[k + 2]) continue;
            data[k] = x;
            data[k + 1] = y;
            data[k + 2] = r;
            // One RGBA texel per bead. Half-scale opacity cannot carry into stretch.
            data[k + 3] = Math.round((drop.stretch - 1) * 4096) + drop.opacity * .5;
            break;
          }
        }
      }
    }
  }
}

function updateCarLamps(time, carPos, carColor) {
  let count = 0;
  for (let c = 0; c < CAR_SLOTS.length; c++) {
    const slot = CAR_SLOTS[c];
    const fc = slot.id;
    const travel = time * slot.speed + slot.phase;
    const cycle = Math.floor(travel);
    const prog = travel - cycle;
    if (glslHash(fc, cycle * 1.7 + 3.1) < 0.20) continue;
    const goingRight = glslHash(fc + 19.1, cycle * 3.1) > 0.48;
    const u = prog * 1.76 - 0.38;
    const cx = goingRight ? u : 1.0 - u;
    if (cx < -0.22 || cx > 1.22) continue;
    const laneT = glslHash(fc + 7.3, cycle * 2.3);
    const cy = 0.585 + laneT * 0.019;
    const depth = 0.13 + laneT * 0.03;
    const rad = 0.0075 + laneT * 0.004;
    const carAmp = 0.13 + laneT * 0.08;
    const dir = goingRight ? 1.0 : -1.0;
    const halfLen = 0.0055 + laneT * 0.003;
    const temp = glslHash(fc + 31.7, cycle);
    // Headlight
    let o = count * 4;
    carPos[o] = cx + dir * halfLen;
    carPos[o + 1] = cy;
    carPos[o + 2] = depth;
    carPos[o + 3] = 1.0 / rad;
    carColor[o] = (1.0 - 0.12 * temp) * carAmp;
    carColor[o + 1] = (0.84 + 0.10 * temp) * carAmp;
    carColor[o + 2] = (0.60 + 0.40 * temp) * carAmp;
    carColor[o + 3] = dir;
    count++;
    // Taillight
    o = count * 4;
    const tAmp = carAmp * 0.58;
    carPos[o] = cx - dir * halfLen;
    carPos[o + 1] = cy;
    carPos[o + 2] = depth;
    carPos[o + 3] = 1.0 / (rad * 0.78);
    carColor[o] = (0.92 + 0.08 * temp) * tAmp;
    carColor[o + 1] = (0.20 + 0.08 * temp) * tAmp;
    carColor[o + 2] = (0.16 + 0.06 * temp) * tAmp;
    carColor[o + 3] = 0.0;
    count++;
  }
  return count;
}

function createWebGL(gl) {
  const programs = [];
  const textures = [];
  const worldFbo = gl.createFramebuffer();
  const dispose = () => {
    gl.useProgram(null);
    textures.forEach(t => gl.deleteTexture(t));
    gl.deleteFramebuffer(worldFbo);
    programs.forEach(p => gl.deleteProgram(p));
  };
  function compile(type, source) {
    const shader = gl.createShader(type);
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
      const log = gl.getShaderInfoLog(shader);
      gl.deleteShader(shader);
      throw new Error(log);
    }
    return shader;
  }
  function link(vertShader, fragSource) {
    const program = gl.createProgram();
    programs.push(program);
    const fragShader = compile(gl.FRAGMENT_SHADER, fragSource);
    try {
      gl.attachShader(program, vertShader);
      gl.attachShader(program, fragShader);
      gl.linkProgram(program);
      if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(program));
    } finally {
      gl.deleteShader(fragShader);
    }
    return program;
  }
  function createTexture(unit, filter) {
    const handle = gl.createTexture();
    textures.push(handle);
    gl.activeTexture(gl.TEXTURE0 + unit);
    gl.bindTexture(gl.TEXTURE_2D, handle);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, filter);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, filter);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    return handle;
  }

  let worldProgram, glassProgram, exterior, worldWidth, worldHeight;
  const wu = {};
  const gu = {};
  try {
    const vertShader = compile(gl.VERTEX_SHADER, vertex);
    try {
      worldProgram = link(vertShader, worldFragment);
      glassProgram = link(vertShader, glassFragment);
    } finally {
      gl.deleteShader(vertShader);
    }
    for (const name of [
      "size", "eye", "clockTime", "scrollOffset", "lights", "lightCols",
      "carLampCount", "carPos", "carColor", "photoCount", "frames", "photoTint", "photoClarity",
    ]) {
      wu[name] = gl.getUniformLocation(worldProgram, name);
    }
    for (const name of [
      "size", "invSize", "eye", "worldScale", "exterior", "fogMap", "drops",
      "vertical", "horizontal", "columns", "panes",
    ]) {
      gu[name] = gl.getUniformLocation(glassProgram, name);
    }
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    createTexture(0, gl.LINEAR);
    createTexture(1, gl.NEAREST);
    exterior = createTexture(2, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);

    gl.useProgram(worldProgram);
    gl.uniform4fv(wu.lights, lights.flat());

    gl.useProgram(glassProgram);
    gl.uniform1i(gu.fogMap, 0);
    gl.uniform1i(gu.drops, 1);
    gl.uniform1i(gu.exterior, 2);
  } catch (error) {
    dispose();
    throw error;
  }

  const frames = new Float32Array(PHOTO_LIMIT * 4);
  const photoTint = new Float32Array(PHOTO_LIMIT * 4);
  const photoClarity = new Float32Array(PHOTO_LIMIT);
  const lightCols = new Float32Array(16 * 3);
  const carPos = new Float32Array(MAX_CAR_LAMPS * 4);
  const carColor = new Float32Array(MAX_CAR_LAMPS * 4);
  let grid, dropsElapsed = Infinity;

  function resize({ system, mist }) {
    const { width, height, layout } = system;
    const cols = Math.ceil(width / TILE);
    const rows = Math.ceil(height / TILE);
    grid = { cols, rows, data: new Float32Array(cols * rows * SLOTS * 4) };
    const scale = Math.min(0.55, 720 / Math.max(width, height));
    worldWidth = Math.max(1, Math.round(width * scale));
    worldHeight = Math.max(1, Math.round(height * scale));
    gl.activeTexture(gl.TEXTURE2);
    gl.bindTexture(gl.TEXTURE_2D, exterior);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, worldWidth, worldHeight, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    gl.bindFramebuffer(gl.FRAMEBUFFER, worldFbo);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, exterior, 0);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);

    gl.useProgram(worldProgram);
    gl.uniform2f(wu.size, width, height);

    gl.useProgram(glassProgram);
    gl.uniform2f(gu.size, width, height);
    gl.uniform2f(gu.invSize, 1 / width, 1 / height);
    gl.uniform1f(gu.worldScale, worldHeight / height);
    const { verticalSeams, horizontalSeams, panes } = layout;
    gl.uniform3f(gu.vertical, verticalSeams[0], verticalSeams[1] ?? 1e6, verticalSeams[2] ?? 1e6);
    gl.uniform2f(gu.horizontal, horizontalSeams[0], horizontalSeams[1] ?? 1e6);
    gl.uniform1i(gu.columns, verticalSeams.length + 1);
    gl.uniform2fv(gu.panes, panes.flatMap(p => [p.tintShift, p.bevelStrength]));

    gl.activeTexture(gl.TEXTURE0);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, mist.cols, mist.rows, 0, gl.RED, gl.UNSIGNED_BYTE, null);
    gl.activeTexture(gl.TEXTURE1);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA32F, cols * SLOTS, rows, 0, gl.RGBA, gl.FLOAT, null);
    packDrops(grid, system);
    gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, cols * SLOTS, rows, gl.RGBA, gl.FLOAT, grid.data);
    dropsElapsed = 0;
    mist.dirty = true;
  }

  function draw({ system, mist, photos, eye, scrollOffset }, dt) {
    if (mist.dirty) {
      gl.activeTexture(gl.TEXTURE0);
      gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, mist.cols, mist.rows, gl.RED, gl.UNSIGNED_BYTE, mist.pixels);
      mist.dirty = false;
    }
    // Sliding drops update every frame; resting condensation growth updates at ~12.5 Hz.
    dropsElapsed += dt;
    if (system.hasSliding || dropsElapsed >= 0.08) {
      packDrops(grid, system);
      gl.activeTexture(gl.TEXTURE1);
      gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, grid.cols * SLOTS, grid.rows, gl.RGBA, gl.FLOAT, grid.data);
      dropsElapsed = 0;
    }

    const aspectX = system.width / system.height;
    for (let i = 0; i < photos.length; i++) {
      const { rect, tint, hover } = photos[i];
      const o = i * 4;
      frames[o] = rect[0];
      frames[o + 1] = rect[1];
      frames[o + 2] = rect[2];
      frames[o + 3] = rect[3];
      const cardSpan = Math.min(0.55, Math.max(0.06, Math.min(rect[2] * aspectX, rect[3]) * 2.0));
      const spread = Math.min(0.115, Math.max(0.045, cardSpan * 0.32)) * (0.84 + 0.42 * hover);
      const dR = tint[0] - 0.078;
      const dG = tint[1] - 0.090;
      const dB = tint[2] - 0.102;
      const tintLuma = Math.max(0, 0.299 * dR + 0.587 * dG + 0.114 * dB);
      const brightDamp = 1 / (1 + tintLuma * 1.6);
      const sizeGain = 0.85 + 0.15 * smoothstep(0.08, 0.35, cardSpan);
      const weightScale = tint[3] * (2.35 + 1.05 * hover) * brightDamp * sizeGain;
      photoTint[o] = dR * weightScale;
      photoTint[o + 1] = dG * weightScale;
      photoTint[o + 2] = dB * weightScale;
      photoTint[o + 3] = 1 / (spread * spread);
      photoClarity[i] = hover * Math.min(1, tint[3] * 4);
    }

    const time = system.time;
    for (let i = 0; i < 16; i++) {
      const m = LIGHT_META[i];
      const shimmer = 0.93 + 0.07 * Math.sin(time * m.freq + m.phase);
      const o = i * 3;
      lightCols[o] = m.r * shimmer;
      lightCols[o + 1] = m.g * shimmer;
      lightCols[o + 2] = m.b * shimmer;
    }
    const carLampCount = updateCarLamps(time, carPos, carColor);

    // Pass 1: Render exterior world into FBO.
    gl.activeTexture(gl.TEXTURE2);
    gl.bindTexture(gl.TEXTURE_2D, null);
    gl.useProgram(worldProgram);
    gl.uniform1i(wu.photoCount, photos.length);
    if (photos.length > 0) {
      gl.uniform4fv(wu.frames, frames, 0, photos.length * 4);
      gl.uniform4fv(wu.photoTint, photoTint, 0, photos.length * 4);
      gl.uniform1fv(wu.photoClarity, photoClarity, 0, photos.length);
    }
    gl.uniform3fv(wu.lightCols, lightCols);
    gl.uniform1i(wu.carLampCount, carLampCount);
    if (carLampCount > 0) {
      gl.uniform4fv(wu.carPos, carPos, 0, carLampCount * 4);
      gl.uniform4fv(wu.carColor, carColor, 0, carLampCount * 4);
    }
    gl.uniform1f(wu.clockTime, time);
    gl.uniform2fv(wu.eye, eye);
    gl.uniform1f(wu.scrollOffset, scrollOffset);
    gl.bindFramebuffer(gl.FRAMEBUFFER, worldFbo);
    gl.viewport(0, 0, worldWidth, worldHeight);
    gl.drawArrays(gl.TRIANGLES, 0, 3);

    // Pass 2: Generate mipmaps and render full-res wet glass.
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.activeTexture(gl.TEXTURE2);
    gl.bindTexture(gl.TEXTURE_2D, exterior);
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.useProgram(glassProgram);
    gl.uniform2fv(gu.eye, eye);
    gl.viewport(0, 0, gl.drawingBufferWidth, gl.drawingBufferHeight);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }
  return { resize, draw, dispose };
}

function createCanvasRenderer(ctx) {
  const layer = document.createElement("canvas");
  const fog = layer.getContext("2d");
  const haze = document.createElement("canvas").getContext("2d");
  let pixels;
  function resize({ system, mist }) {
    haze.canvas.width = layer.width = mist.cols;
    haze.canvas.height = layer.height = mist.rows;
    pixels = fog.createImageData(mist.cols, mist.rows);
    ctx.setTransform(ctx.canvas.width / system.width, 0, 0, ctx.canvas.height / system.height, 0, 0);
  }
  function draw({ system, mist, photos, eye, scrollOffset }) {
    const { width, height, layout } = system;
    const shiftX = eye[0] * height * .12;
    const shiftY = (.075 * eye[1] + scrollOffset * .34) * height;
    const sky = ctx.createLinearGradient(0, -shiftY * .12, 0, height - shiftY * .12);
    sky.addColorStop(0, "#070b12");
    sky.addColorStop(.38, "#111a26");
    sky.addColorStop(.61, "#1a2736");
    sky.addColorStop(1, "#080e16");
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, width, height);
    const horizon = height * .53 - shiftY * .12;
    ctx.fillStyle = "#03070c66";
    ctx.beginPath();
    ctx.moveTo(0, horizon);
    ctx.lineTo(width * .34 - shiftX * .12, horizon - height * .055);
    ctx.lineTo(width, horizon + height * .045);
    ctx.lineTo(width, horizon + height * .17);
    ctx.lineTo(0, horizon + height * .17);
    ctx.fill();
    ctx.fillStyle = "#060b12a8";
    const bw = width / 14;
    for (let i = 0; i < 14; i++) {
      const hSeed = Math.abs(Math.sin(i * 12.9898 + 4.1414));
      const bh = height * (0.045 + hSeed * 0.085);
      const bx = i * bw - shiftX * 0.08;
      ctx.fillRect(bx, horizon + height * 0.07 - bh, bw * 0.9, bh + height * 0.06);
    }
    const span = height * .29;
    for (let x = -.32 * shiftX; x < width + span; x += span) {
      const post = ctx.createLinearGradient(x - span * .14, 0, x + span * .14, 0);
      post.addColorStop(0, "transparent");
      post.addColorStop(.5, "#05091266");
      post.addColorStop(1, "transparent");
      ctx.fillStyle = post;
      ctx.fillRect(x - span * .14, 0, span * .28, height);
    }
    for (let i = 0; i < lights.length; i++) {
      const [u, v, radius, depth] = lights[i];
      const x = u * width - shiftX * depth;
      const y = v * height - shiftY * depth;
      const r = radius * height * 1.55;
      const hue = LIGHT_META[i].hex;
      const light = ctx.createRadialGradient(x, y, 0, x, y, r);
      light.addColorStop(0, hue + "99");
      light.addColorStop(.47, hue + "72");
      light.addColorStop(1, hue + "00");
      ctx.fillStyle = light;
      ctx.fillRect(x - r, y - r, 2 * r, 2 * r);
      if (v > 0.36) {
        const refH = height * 0.28;
        const refW = r * 0.65;
        const ref = ctx.createLinearGradient(x, y + r * 0.2, x, y + r * 0.2 + refH);
        ref.addColorStop(0, hue + "26");
        ref.addColorStop(1, hue + "00");
        ctx.fillStyle = ref;
        ctx.fillRect(x - refW * 0.5, y + r * 0.2, refW, refH);
      }
    }
    for (let c = 0; c < 4; c++) {
      const slot = CAR_SLOTS[c];
      const travel = system.time * slot.speed + slot.phase;
      const cycle = Math.floor(travel);
      const prog = travel - cycle;
      if (glslHash(c, cycle * 1.7 + 3.1) < 0.2) continue;
      const laneT = glslHash(c + 7.3, cycle * 2.3);
      const depth = 0.13 + laneT * 0.03;
      const cy = (0.585 + laneT * 0.019) * height - shiftY * depth;
      const halfLen = (0.0055 + laneT * 0.003) * height;
      const r = (0.0075 + laneT * 0.004) * height * 2.4;
      const goingRight = glslHash(c + 19.1, cycle * 3.1) > 0.48;
      const dir = goingRight ? 1 : -1;
      const u = prog * 1.76 - 0.38;
      const cx = (goingRight ? u : 1 - u) * width - shiftX * depth;
      const temp = glslHash(c + 31.7, cycle);
      const headHex = temp > 0.5 ? "#e0f0ff" : "#ffd699";
      const tailHex = temp > 0.5 ? "#ff4738" : "#eb3329";
      for (let lamp = 0; lamp < 2; lamp++) {
        const isHead = lamp === 0;
        const lx = cx + (isHead ? dir : -dir) * halfLen;
        const lr = isHead ? r : r * 0.78;
        const hex = isHead ? headHex : tailHex;
        const glow = ctx.createRadialGradient(lx, cy, 0, lx, cy, lr);
        glow.addColorStop(0, hex + (isHead ? "99" : "66"));
        glow.addColorStop(0.45, hex + (isHead ? "40" : "29"));
        glow.addColorStop(1, hex + "00");
        ctx.fillStyle = glow;
        ctx.fillRect(lx - lr, cy - lr, lr * 2, lr * 2);
        const refH = height * 0.14;
        const refW = lr * 0.65;
        const ref = ctx.createLinearGradient(lx, cy + lr * 0.25, lx, cy + lr * 0.25 + refH);
        ref.addColorStop(0, hex + (isHead ? "24" : "18"));
        ref.addColorStop(1, hex + "00");
        ctx.fillStyle = ref;
        ctx.fillRect(lx - refW * 0.5, cy + lr * 0.25, refW, refH);
      }
    }
    ctx.beginPath();
    for (let i = 0; i < 240; i++) {
      const h = (i * 0.6180339) % 1;
      const h2 = (i * 0.381966 + 0.17) % 1;
      const len = 14 + h2 * 26;
      const spd = 0.34 + h * 0.56;
      const fall = h2 * 3.7 + system.time * spd - .42 * shiftY / height;
      const y = ((fall % 1) + 1) % 1 * (height + len) - len;
      const x = ((i * 239.73 + h * 83 - y * (.11 + h2 * .05) - shiftX * .42) % width + width) % width;
      ctx.moveTo(x, y);
      ctx.lineTo(x - len * (.11 + h2 * .05), y + len);
    }
    ctx.strokeStyle = "#e4f7ff2e";
    ctx.stroke();

    // Downsample the exterior, then punch the clear trails through its frosted copy.
    if (mist.dirty) {
      for (let i = 0; i < mist.data.length; i++) {
        pixels.data[i * 4 + 3] = 255 * (1 - Math.min(1, mist.data[i] * 1.75));
      }
      fog.putImageData(pixels, 0, 0);
      mist.dirty = false;
    }
    haze.drawImage(ctx.canvas, 0, 0, mist.cols, mist.rows);
    haze.fillStyle = "#1c2a3a30";
    haze.fillRect(0, 0, mist.cols, mist.rows);
    haze.globalCompositeOperation = "destination-out";
    haze.drawImage(layer, 0, 0);
    haze.globalCompositeOperation = "source-over";
    ctx.save();
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = "high";
    ctx.filter = "blur(2px)";
    ctx.drawImage(haze.canvas, 0, 0, width, height);
    ctx.restore();
    for (const pane of layout.panes) {
      const { x, y, w, h, tintShift, bevelStrength } = pane;
      const start = x + eye[0] * w * 0.15;
      const sheen = ctx.createLinearGradient(start, y, start + w, y + h * 0.25);
      sheen.addColorStop(0, `rgba(195,217,232,${0.033 + tintShift * 2})`);
      sheen.addColorStop(1, "rgba(195,217,232,0)");
      ctx.fillStyle = sheen;
      ctx.fillRect(x, y, w, h);
      ctx.globalAlpha = bevelStrength;
      ctx.fillStyle = "#69daca33";
      if (x) ctx.fillRect(x - 2, y, 5, h);
      if (y) ctx.fillRect(x, y - 2, w, 5);
      ctx.fillStyle = "rgba(20,34,40,.29)";
      if (x) ctx.fillRect(Math.round(x) - 1, y, 1, h);
      if (y) ctx.fillRect(x, Math.round(y) - 1, w, 1);
      ctx.fillStyle = "rgba(220,232,245,.09)";
      if (x) ctx.fillRect(Math.round(x), y, 1, h);
      if (y) ctx.fillRect(x, Math.round(y), w, 1);
      ctx.globalAlpha = 1;
    }
    for (const { rect, tint, hover } of photos) {
      const x = rect[0] * width;
      const y = rect[1] * height;
      const cardR = Math.max(rect[2] * width, rect[3] * height);
      const pad = Math.min(height * 0.15, Math.max(30, cardR * 0.55));
      const radius = cardR + pad;
      const glow = ctx.createRadialGradient(x, y, 0, x, y, radius);
      const rgb = `${Math.round(tint[0] * 255)},${Math.round(tint[1] * 255)},${Math.round(tint[2] * 255)}`;
      glow.addColorStop(0, `rgba(${rgb},${tint[3] * (0.95 + 0.85 * hover)})`);
      glow.addColorStop(1, `rgba(${rgb},0)`);
      ctx.fillStyle = glow;
      ctx.fillRect(x - radius, y - radius, radius * 2, radius * 2);
    }
    for (let i = 0; i < system.staticBeads.length; i++) {
      const drop = system.staticBeads[i];
      let alpha = drop.opacity;
      if (!drop.sliding) {
        const mi = Math.min(mist.cols - 1, Math.max(0, Math.floor(drop.x * mist.cols)));
        const mj = Math.min(mist.rows - 1, Math.max(0, Math.floor(drop.y * mist.rows)));
        const m = mist.data[mj * mist.cols + mi];
        const t = Math.max(0, Math.min(1, (m - 0.08) / 0.26));
        alpha *= t * t * (3 - 2 * t);
        if (alpha < 0.01) continue;
      }
      const x = drop.x * width;
      const y = drop.y * height;
      const r = drop.r * height;
      const h = r * drop.stretch;
      ctx.globalAlpha = alpha;
      const lens = ctx.createLinearGradient(x, y - h, x, y + h);
      lens.addColorStop(0, "rgba(10,24,39,.55)");
      lens.addColorStop(0.52, "rgba(100,134,154,.04)");
      lens.addColorStop(0.8, "rgba(245,251,255,.55)");
      lens.addColorStop(1, "rgba(18,33,49,.22)");
      ctx.fillStyle = lens;
      ctx.beginPath();
      ctx.ellipse(x, y, r, h, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "rgba(255,255,255,.94)";
      ctx.beginPath();
      ctx.arc(x - r * 0.35, y - h * 0.45, r * 0.2, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  }
  return { resize, draw, dispose() { haze.canvas.width = layer.width = layer.height = 0; } };
}

function createPhotoSampler() {
  const surface = document.createElement("canvas");
  surface.width = surface.height = 12;
  const ctx = surface.getContext("2d", { willReadFrequently: true });
  const cache = new WeakMap();
  return (image) => {
    const src = image.currentSrc || image.src;
    let entry = cache.get(image);
    if (!entry || entry.src !== src) {
      const samples = [];
      try {
        ctx.clearRect(0, 0, 12, 12);
        ctx.drawImage(image, 0, 0, 12, 12);
        const { data } = ctx.getImageData(0, 0, 12, 12);
        for (let i = 0; i < data.length; i += 4) {
          if (data[i + 3] > 127) samples.push({ r: data[i], g: data[i + 1], b: data[i + 2] });
        }
      } catch {
        // Reset the origin-clean flag before sampling the next photograph.
        surface.width = 12;
      }
      entry = { src, tint: extractSoftPhotoTint(samples, "dark") };
      cache.set(image, entry);
    }
    return entry.tint;
  };
}

function scanPhotos(scene, sample) {
  const { width, height } = scene.system;
  const visible = [];
  for (const image of document.querySelectorAll(photoSelector)) {
    if (!image.complete || !image.naturalWidth) continue;
    const r = image.getBoundingClientRect();
    if (!r.width || !r.height || r.bottom <= 0 || r.right <= 0 || r.top >= height || r.left >= width) continue;
    const { r: red, g, b, strength } = sample(image);
    if (!strength) continue;
    const rect = [(r.left + r.width / 2) / width, (r.top + r.height / 2) / height,
      r.width / (2 * width), r.height / (2 * height)];
    const photo = scene.photos.find(p => p.image === image) ??
      { image, rect: rect.slice(), tint: [red, g, b, 0], hover: 0 };
    photo.targetRect = rect;
    photo.targetTint = [red, g, b, strength];
    visible.push(photo);
    if (visible.length === PHOTO_LIMIT) break;
  }
  for (const old of scene.photos) {
    if (!visible.includes(old) && old.tint[3] > 0.001 && visible.length < PHOTO_LIMIT) {
      old.targetTint[3] = 0;
      visible.push(old);
    }
  }
  scene.photos = visible;
}

function easePhotos({ photos, pointer, system }, dt) {
  const rate = 1 - Math.exp(-dt * 12);
  for (let p = 0; p < photos.length; p++) {
    const photo = photos[p];
    const { rect, tint, targetRect, targetTint } = photo;
    for (let i = 0; i < 4; i++) {
      rect[i] = targetRect[i];
      tint[i] += (targetTint[i] - tint[i]) * rate;
    }
    const x = Math.max(0, Math.abs(pointer.nx - rect[0]) - rect[2]) * system.width;
    const y = Math.max(0, Math.abs(pointer.ny - rect[1]) - rect[3]) * system.height;
    const pad = Math.min(40, Math.max(12, Math.min(rect[2] * system.width, rect[3] * system.height) * 0.25));
    const proximity = pointer.active ? Math.max(0, 1 - Math.hypot(x, y) / pad) : 0;
    photo.hover += (proximity - photo.hover) * rate;
  }
}

export function createGlassWallEngine({ canvas, initialOptions = {}, onState }) {
  const options = { ...initialOptions };
  const pointer = { nx: 0.5, ny: 0.5, active: false };
  const scene = { pointer, eye: [0, 0], scrollOffset: 0, photos: [] };
  const coarse = window.matchMedia?.("(pointer: coarse)");
  const events = new AbortController();
  const passive = { passive: true, signal: events.signal };
  let sample = createPhotoSampler();
  let renderer, backup, gl, observer;
  let firstDraw = true;
  let raf = null, last = null, lastScan = -Infinity;
  let mistElapsed = 0;
  let resizePending = true, scanPending = true, destroyed = false, lost = false;
  let targetX = 0.5, targetY = 0.5;
  let cachedScrollY = window.scrollY || 0;
  let syncedScrollY = cachedScrollY;
  let cachedScrollRange = Math.max(1, document.documentElement.scrollHeight - window.innerHeight);

  function updateScrollMetrics() {
    cachedScrollY = window.scrollY || 0;
    const viewportHeight = scene.system?.height || window.innerHeight;
    cachedScrollRange = Math.max(1, document.documentElement.scrollHeight - viewportHeight);
  }
  function handleScroll() {
    cachedScrollY = window.scrollY || 0;
    scanPending = true;
  }

  function setup() {
    firstDraw = true;
    try {
      gl = canvas.getContext("webgl2", {
        alpha: false, depth: false, stencil: false, antialias: false, powerPreference: "high-performance",
      });
      if (gl) renderer = createWebGL(gl);
    } catch (error) {
      console.warn("Glass wall WebGL unavailable", error);
    }
    if (!renderer) {
      // A canvas which already owns a GL context cannot switch to 2D.
      if (gl) {
        backup = canvas.cloneNode(false);
        canvas.after(backup);
      }
      const ctx = (backup || canvas).getContext("2d", { alpha: false });
      if (ctx) renderer = createCanvasRenderer(ctx);
    }
    if (!renderer) onState?.("static");
    resizePending = true;
  }

  function resize() {
    const width = canvas.clientWidth || window.innerWidth;
    const height = canvas.clientHeight || window.innerHeight;
    const dpr = Math.min(window.devicePixelRatio || 1, width >= 1400 ? 1.25 : 1.5);
    const mobile = width <= 760 || Boolean(coarse?.matches);
    const surface = backup || canvas;
    resizePending = false;
    if (scene.system?.width === width && scene.system.height === height &&
        scene.system.isMobile === mobile && surface.width === Math.round(width * dpr) &&
        surface.height === Math.round(height * dpr)) return;
    surface.width = Math.round(width * dpr);
    surface.height = Math.round(height * dpr);
    scene.system = createDropletSystem(width, height, mobile);
    scene.mist = createMistField(mobile ? 144 : 240, mobile ? 90 : 150);
    mistElapsed = 0;
    scene.mist.aspect = scene.system.width / scene.system.height;
    renderer.resize(scene);
    updateScrollMetrics();
    scanPending = true;
  }

  function idle() {
    return destroyed || lost || !renderer || options.paused || document.hidden;
  }
  function sync() {
    if (idle()) {
      if (raf !== null) cancelAnimationFrame(raf);
      raf = last = null;
      pointer.active = false;
    } else if (raf === null) {
      raf = requestAnimationFrame(frame);
    }
  }
  function frame(now) {
    raf = null;
    if (idle()) return;
    const dt = glassFrameDelta(last, now);
    if (dt === null) return sync();
    last = now;
    if (resizePending) resize();
    cachedScrollY = window.scrollY || 0;
    if (cachedScrollY !== syncedScrollY && scene.system) {
      const dyNorm = (cachedScrollY - syncedScrollY) / scene.system.height;
      syncedScrollY = cachedScrollY;
      for (let i = 0; i < scene.photos.length; i++) {
        scene.photos[i].rect[1] -= dyNorm;
        scene.photos[i].targetRect[1] -= dyNorm;
      }
    }
    if ((scanPending && now - lastScan >= 60) || now - lastScan >= 3000) {
      updateScrollMetrics();
      syncedScrollY = cachedScrollY;
      scanPhotos(scene, sample);
      scanPending = false;
      lastScan = now;
    }
    const rate = 1 - Math.exp(-dt * 17);
    pointer.nx += (targetX - pointer.nx) * rate;
    pointer.ny += (targetY - pointer.ny) * rate;
    const damping = 1 - Math.exp(-dt * 5);
    scene.scrollOffset = Math.max(0, Math.min(1, cachedScrollY / cachedScrollRange));
    scene.eye[0] += (2 * targetX - 1 - scene.eye[0]) * damping;
    scene.eye[1] += (2 * targetY - 1 - scene.eye[1]) * damping;
    easePhotos(scene, dt);
    mistElapsed += dt;
    if (mistElapsed >= 1 / 30 - 0.0002) {
      stepMistCondensation(scene.mist, mistElapsed);
      mistElapsed = 0;
    }
    stepDropletSystem(scene.system, dt, scene.mist);
    renderer.draw(scene, dt);
    if (firstDraw) {
      firstDraw = false;
      onState?.("ready");
    }
    sync();
  }

  function move(event) {
    if (idle() || !scene.system || event.isPrimary === false) return;
    const x = Math.max(0, Math.min(1, event.clientX / scene.system.width));
    const y = Math.max(0, Math.min(1, event.clientY / scene.system.height));
    if (!pointer.active || event.type === "pointerdown") {
      targetX = pointer.nx = x;
      targetY = pointer.ny = y;
    }
    pointer.active = true;
    stampMistTrail(scene.mist, targetX, targetY, x, y, event.pointerType === "touch" ? 0.072 : 0.061, 1);
    targetX = x;
    targetY = y;
  }
  function leave() {
    pointer.active = false;
    targetX = targetY = 0.5;
  }
  function requestScan() { scanPending = true; }
  function requestResize() { resizePending = true; }
  function refreshSurfaces() {
    requestScan();
  }
  function updateOptions(opts) {
    Object.assign(options, opts);
    requestScan();
    sync();
  }
  function destroy() {
    if (destroyed) return;
    destroyed = true;
    sync();
    events.abort();
    observer?.disconnect();
    renderer?.dispose();
    backup?.remove();
    scene.photos = [];
    scene.system = scene.mist = null;
    renderer = backup = gl = observer = sample = canvas = null;
  }

  canvas.addEventListener("webglcontextlost", event => {
    event.preventDefault();
    if (backup) return;
    lost = true;
    onState?.("static");
    sync();
    renderer = null;
    scene.system = scene.mist = null;
  }, { signal: events.signal });
  canvas.addEventListener("webglcontextrestored", () => {
    if (!lost) return;
    lost = false;
    setup();
    sync();
  }, passive);
  window.addEventListener("pointermove", move, passive);
  window.addEventListener("pointerdown", move, passive);
  window.addEventListener("pointerleave", leave, passive);
  document.documentElement.addEventListener("pointerleave", leave, passive);
  window.addEventListener("pointercancel", leave, passive);
  window.addEventListener("pointerup", e => { if (e.pointerType === "touch") leave(); }, passive);
  window.addEventListener("scroll", handleScroll, { ...passive, capture: true });
  document.addEventListener("load", requestScan, { ...passive, capture: true });
  window.addEventListener("resize", requestResize, passive);
  coarse?.addEventListener?.("change", requestResize, passive);
  document.addEventListener("visibilitychange", sync, passive);
  if (typeof ResizeObserver !== "undefined") {
    observer = new ResizeObserver(requestResize);
    observer.observe(canvas);
  }
  setup();
  sync();
  return { updateOptions, refreshSurfaces, destroy };
}
