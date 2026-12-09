const MAX_RIPPLES_PER_SURFACE = 4;
const MAX_ACTIVE_SURFACES = 4;
const MAX_CACHED_TEXTURES = 6;
const IDLE_TEXTURE_RELEASE_MS = 12000;
const MAX_RENDER_DIM = 1440;

const VERTEX_SHADER_SOURCE = `
attribute vec2 a_pos;
varying vec2 v_canvasUv;

void main() {
  v_canvasUv = vec2(a_pos.x * 0.5 + 0.5, 0.5 - a_pos.y * 0.5);
  gl_Position = vec4(a_pos, 0.0, 1.0);
}
`;

// Smooth Retina-sharp analytic clear-water refraction (zero grid faceting, zero plastic emboss)
const FRAGMENT_SHADER_SOURCE = `
precision highp float;

varying vec2 v_canvasUv;

uniform sampler2D u_image;
uniform vec2 u_canvasSize;
uniform vec4 u_subRect;
uniform vec4 u_uvRect;
uniform vec2 u_texSize;
uniform vec3 u_colorFilter;
uniform float u_refractPx;
uniform int u_rippleCount;
uniform vec4 u_ripplePos[${MAX_RIPPLES_PER_SURFACE}];
uniform vec4 u_rippleMeta[${MAX_RIPPLES_PER_SURFACE}];
uniform vec4 u_rippleVar[${MAX_RIPPLES_PER_SURFACE}];

const float TWO_PI = 6.28318530718;

vec3 applyColorFilter(vec3 color, vec3 filterParams) {
  float brightness = filterParams.x;
  float saturation = filterParams.y;
  float contrast = filterParams.z;
  vec3 outColor = color * brightness;
  if (abs(saturation - 1.0) > 0.002) {
    float luma = dot(outColor, vec3(0.2126, 0.7152, 0.0722));
    outColor = mix(vec3(luma), outColor, saturation);
  }
  if (abs(contrast - 1.0) > 0.002) {
    outColor = (outColor - 0.5) * contrast + 0.5;
  }
  return clamp(outColor, 0.0, 1.0);
}

void main() {
  vec2 px = u_subRect.xy + v_canvasUv * u_subRect.zw;
  vec2 totalGrad = vec2(0.0);

  for (int i = 0; i < ${MAX_RIPPLES_PER_SURFACE}; i++) {
    if (i >= u_rippleCount) break;

    vec2 origin = u_ripplePos[i].xy;
    vec2 entryDir = u_ripplePos[i].zw;
    float normT = u_rippleMeta[i].x;
    float maxR = u_rippleMeta[i].y;
    float strength = u_rippleMeta[i].z;
    float powerCurve = u_rippleMeta[i].w;

    float seed = u_rippleVar[i].x;
    float waveScale = u_rippleVar[i].y;
    float secondaryRatio = u_rippleVar[i].z;
    float aniso = u_rippleVar[i].w;

    if (normT <= 0.0 || normT >= 1.0) continue;

    vec2 delta = px - origin;
    float rRaw = length(delta);
    vec2 radial = rRaw > 0.001 ? delta / rRaw : entryDir;
    vec2 tangent = vec2(-radial.y, radial.x);
    float theta = rRaw > 0.001 ? atan(delta.y, delta.x) : 0.0;

    // Gentle anisotropic stroke elongation along entry direction
    vec2 perpDir = vec2(-entryDir.y, entryDir.x);
    float along = dot(delta, entryDir);
    float across = dot(delta, perpDir);
    vec2 stretched = entryDir * (along / aniso) + perpDir * (across * aniso);
    float rBase = length(stretched);

    // Smooth low-frequency angular harmonics for organic non-circular water contour
    float rMask = smoothstep(0.0, 14.0 * waveScale, rRaw);
    float warp =
      0.068 * sin(2.0 * theta + seed) +
      0.046 * cos(3.0 * theta - seed * 1.37) +
      0.024 * sin(5.0 * theta + seed * 2.13);
    float dWarp =
      0.136 * cos(2.0 * theta + seed) -
      0.138 * sin(3.0 * theta - seed * 1.37) +
      0.120 * cos(5.0 * theta + seed * 2.13);

    float r = rBase * (1.0 + warp * rMask);
    vec2 waveNormalDir = normalize(radial + tangent * (dWarp * rMask * 0.42));

    // Organic amplitude variation around the wave ring
    float lobeMod = 1.0 + (
      0.18 * sin(2.0 * theta + seed * 1.73) +
      0.11 * cos(3.0 * theta + seed * 0.61)
    ) * rMask;

    // Lively clear-water initial break decelerating organically to rest
    float frontR = maxR * (1.0 - pow(1.0 - normT, powerCurve));
    float forwardPush = 0.14 + 0.24 * clamp((aniso - 0.96) * 3.6, 0.0, 1.0);
    float dirBias = 1.0 + forwardPush * dot(radial, entryDir);
    float attack = smoothstep(0.0, 0.035, normT);
    float decay = pow(1.0 - normT, 1.85);
    float amp = strength * dirBias * lobeMod * attack * decay;

    // Primary smooth liquid swell (multiply by waveScale so wider waves keep equal slope)
    float u1 = r - frontR;
    float sigma1 = (10.5 + 13.0 * normT) * waveScale;
    float invSigma1Sq = 1.0 / (sigma1 * sigma1);
    float env1 = exp(-0.5 * u1 * u1 * invSigma1Sq);
    float lambda1 = (22.0 + 14.0 * normT) * waveScale;
    float k1 = TWO_PI / lambda1;
    float phase1 = k1 * u1 - 0.9;
    float slope1 = amp * waveScale * env1 * (-k1 * sin(phase1) - u1 * invSigma1Sq * cos(phase1));

    // Delicate trailing capillary ripple with randomized prominence & spacing
    float u2 = r - frontR * (0.58 + 0.08 * fract(seed * 0.3183));
    float sigma2 = (8.0 + 10.0 * normT) * waveScale;
    float invSigma2Sq = 1.0 / (sigma2 * sigma2);
    float env2 = exp(-0.5 * u2 * u2 * invSigma2Sq);
    float lambda2 = (14.5 + 9.0 * normT) * waveScale;
    float k2 = TWO_PI / lambda2;
    float phase2 = k2 * u2 + seed * 0.25;
    float amp2 = amp * secondaryRatio * smoothstep(0.05, 0.22, normT);
    float slope2 = amp2 * waveScale * env2 * (-k2 * sin(phase2) - u2 * invSigma2Sq * cos(phase2));

    totalGrad += waveNormalDir * (slope1 + slope2);
  }

  float slopeMag = length(totalGrad);
  if (slopeMag < 0.002) {
    gl_FragColor = vec4(0.0);
    return;
  }

  float edgeDist = min(min(px.x, u_canvasSize.x - px.x), min(px.y, u_canvasSize.y - px.y));
  float edgeFade = smoothstep(0.0, 3.5, edgeDist);

  // Pure optical Snell-law refraction scaled proportionally to photo display size
  vec2 refractPx = -totalGrad * u_refractPx * edgeFade;
  vec2 fullCanvasUv = px / max(u_canvasSize, vec2(1.0));
  vec2 pxToUv = u_uvRect.zw / max(u_canvasSize, vec2(1.0));
  vec2 refractUv = refractPx * pxToUv;
  vec2 baseUv = u_uvRect.xy + fullCanvasUv * u_uvRect.zw;

  vec2 halfTexel = 0.5 / max(u_texSize, vec2(1.0));
  vec2 uvMin = halfTexel;
  vec2 uvMax = 1.0 - halfTexel;

  // Barely perceptible water dispersion for crisp optical clarity
  vec2 uvR = clamp(baseUv + refractUv * 0.975, uvMin, uvMax);
  vec2 uvG = clamp(baseUv + refractUv, uvMin, uvMax);
  vec2 uvB = clamp(baseUv + refractUv * 1.025, uvMin, uvMax);

  vec3 color = vec3(
    texture2D(u_image, uvR).r,
    texture2D(u_image, uvG).g,
    texture2D(u_image, uvB).b
  );

  color = applyColorFilter(color, u_colorFilter);

  // Whisper-subtle clear-water crest glint scaled with image brightness
  vec2 lightDir = normalize(vec2(-0.55, -0.83));
  float glint = pow(max(0.0, dot(-totalGrad * 2.1, lightDir)), 3.6) * 0.05;
  color = clamp(
    color + vec3(1.0, 0.992, 0.98) * min(glint, 0.026) * u_colorFilter.x * edgeFade,
    0.0,
    1.0
  );

  float alpha = smoothstep(0.002, 0.024, slopeMag);
  gl_FragColor = vec4(color * alpha, alpha);
}
`;

function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value));
}

function randomRange(min, max) {
  return min + Math.random() * (max - min);
}

function compileShader(gl, type, source) {
  const shader = gl.createShader(type);
  if (!shader) return null;
  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
    gl.deleteShader(shader);
    return null;
  }
  return shader;
}

function createProgram(gl) {
  const vs = compileShader(gl, gl.VERTEX_SHADER, VERTEX_SHADER_SOURCE);
  const fs = compileShader(gl, gl.FRAGMENT_SHADER, FRAGMENT_SHADER_SOURCE);
  if (!vs || !fs) {
    if (vs) gl.deleteShader(vs);
    if (fs) gl.deleteShader(fs);
    return null;
  }
  const program = gl.createProgram();
  if (!program) {
    gl.deleteShader(vs);
    gl.deleteShader(fs);
    return null;
  }
  gl.attachShader(program, vs);
  gl.attachShader(program, fs);
  gl.linkProgram(program);
  gl.deleteShader(vs);
  gl.deleteShader(fs);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    gl.deleteProgram(program);
    return null;
  }
  return program;
}

function parseObjectPositionAxis(token, freeSpace) {
  if (!token) return freeSpace * 0.5;
  if (token.endsWith("%")) {
    const pct = parseFloat(token);
    return Number.isFinite(pct) ? freeSpace * (pct / 100) : freeSpace * 0.5;
  }
  if (token.endsWith("px")) {
    const px = parseFloat(token);
    return Number.isFinite(px) ? px : freeSpace * 0.5;
  }
  return freeSpace * 0.5;
}

function parseTransformScale(transformValue) {
  if (!transformValue || transformValue === "none") {
    return { scaleX: 1, scaleY: 1 };
  }
  if (transformValue.startsWith("matrix3d(")) {
    const nums = transformValue.slice(9, -1).split(",").map(Number);
    if (nums.length === 16) {
      return {
        scaleX: Math.hypot(nums[0], nums[1], nums[2]) || 1,
        scaleY: Math.hypot(nums[4], nums[5], nums[6]) || 1,
      };
    }
  } else if (transformValue.startsWith("matrix(")) {
    const nums = transformValue.slice(7, -1).split(",").map(Number);
    if (nums.length === 6) {
      return {
        scaleX: Math.hypot(nums[0], nums[1]) || 1,
        scaleY: Math.hypot(nums[2], nums[3]) || 1,
      };
    }
  }
  return { scaleX: 1, scaleY: 1 };
}

const BRIGHTNESS_FILTER_RE = /brightness\(([^)]+)\)/;
const SATURATE_FILTER_RE = /saturate\(([^)]+)\)/;
const CONTRAST_FILTER_RE = /contrast\(([^)]+)\)/;

function parseFilterParam(filterValue, regex) {
  if (!filterValue || filterValue === "none") return 1;
  const match = regex.exec(filterValue);
  if (!match) return 1;
  const raw = match[1].trim();
  const value = parseFloat(raw);
  if (!Number.isFinite(value)) return 1;
  return raw.endsWith("%") ? value / 100 : value;
}

function parseColorFilter(filterValue) {
  return {
    brightness: parseFilterParam(filterValue, BRIGHTNESS_FILTER_RE),
    saturation: parseFilterParam(filterValue, SATURATE_FILTER_RE),
    contrast: parseFilterParam(filterValue, CONTRAST_FILTER_RE),
  };
}

function measureImagePaintedBox(img) {
  const imgW = img.offsetWidth;
  const imgH = img.offsetHeight;
  const natW = img.naturalWidth;
  const natH = img.naturalHeight;
  if (imgW <= 0 || imgH <= 0 || natW <= 0 || natH <= 0) return null;

  const computed = window.getComputedStyle(img);
  const objectFit = computed.objectFit || "fill";
  let paintedW = imgW;
  let paintedH = imgH;

  if (objectFit === "cover") {
    const scale = Math.max(imgW / natW, imgH / natH);
    paintedW = natW * scale;
    paintedH = natH * scale;
  } else if (objectFit === "contain" || objectFit === "scale-down") {
    const containScale = Math.min(imgW / natW, imgH / natH);
    const scale = objectFit === "scale-down" ? Math.min(1, containScale) : containScale;
    paintedW = natW * scale;
    paintedH = natH * scale;
  } else if (objectFit === "none") {
    paintedW = natW;
    paintedH = natH;
  }

  const posTokens = (computed.objectPosition || "50% 50%").trim().split(/\s+/);
  const paintedOffsetX = parseObjectPositionAxis(posTokens[0], imgW - paintedW);
  const paintedOffsetY = parseObjectPositionAxis(posTokens[1] || posTokens[0], imgH - paintedH);

  const visLeft = Math.max(0, paintedOffsetX);
  const visTop = Math.max(0, paintedOffsetY);
  const visRight = Math.min(imgW, paintedOffsetX + paintedW);
  const visBottom = Math.min(imgH, paintedOffsetY + paintedH);
  const boxW = visRight - visLeft;
  const boxH = visBottom - visTop;
  if (boxW < 4 || boxH < 4) return null;

  const { scaleX, scaleY } = parseTransformScale(computed.transform);
  const colorFilter = parseColorFilter(computed.filter);
  const opacityRaw = parseFloat(computed.opacity);
  const opacity = Number.isFinite(opacityRaw) ? opacityRaw : 1;
  const clipPath = computed.clipPath && computed.clipPath !== "none" ? computed.clipPath : "";

  const originX = imgW * 0.5;
  const originY = imgH * 0.5;
  const uOffset = ((visLeft - originX) / scaleX + originX - paintedOffsetX) / paintedW;
  const vOffset = ((visTop - originY) / scaleY + originY - paintedOffsetY) / paintedH;
  const uScale = boxW / (scaleX * paintedW);
  const vScale = boxH / (scaleY * paintedH);

  return {
    boxLeft: img.offsetLeft + visLeft,
    boxTop: img.offsetTop + visTop,
    boxW,
    boxH,
    uOffset,
    vOffset,
    uScale,
    vScale,
    brightness: colorFilter.brightness,
    saturation: colorFilter.saturation,
    contrast: colorFilter.contrast,
    opacity,
    clipPath,
  };
}

export function createPhotoWaterRippleEngine() {
  let glCanvas = null;
  let gl = null;
  let program = null;
  let vertexBuffer = null;
  let uniforms = null;
  let contextUnavailable = false;
  let frameId = null;
  let idleReleaseTimer = null;

  const textureCache = new Map();
  const activeSurfaces = new Map();

  const ripplePosArray = new Float32Array(MAX_RIPPLES_PER_SURFACE * 4);
  const rippleMetaArray = new Float32Array(MAX_RIPPLES_PER_SURFACE * 4);
  const rippleVarArray = new Float32Array(MAX_RIPPLES_PER_SURFACE * 4);

  const cancelIdleTextureRelease = () => {
    if (idleReleaseTimer !== null) {
      window.clearTimeout(idleReleaseTimer);
      idleReleaseTimer = null;
    }
  };

  const releaseCachedTextures = () => {
    cancelIdleTextureRelease();
    if (gl && !gl.isContextLost()) {
      for (const entry of textureCache.values()) {
        if (entry.texture) gl.deleteTexture(entry.texture);
      }
    }
    textureCache.clear();
    if (glCanvas && (glCanvas.width > 256 || glCanvas.height > 256)) {
      glCanvas.width = 256;
      glCanvas.height = 256;
    }
  };

  const scheduleIdleTextureRelease = () => {
    cancelIdleTextureRelease();
    if (textureCache.size === 0 || activeSurfaces.size > 0) return;
    idleReleaseTimer = window.setTimeout(() => {
      idleReleaseTimer = null;
      if (activeSurfaces.size === 0) {
        releaseCachedTextures();
      }
    }, IDLE_TEXTURE_RELEASE_MS);
  };

  const handleContextLost = (event) => {
    event.preventDefault();
    textureCache.clear();
    clearAll();
  };

  const handleContextRestored = () => {
    program = null;
    vertexBuffer = null;
    uniforms = null;
    initGLResources();
  };

  const initGLResources = () => {
    if (!gl || gl.isContextLost()) return false;
    program = createProgram(gl);
    if (!program) return false;

    vertexBuffer = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, vertexBuffer);
    gl.bufferData(
      gl.ARRAY_BUFFER,
      new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]),
      gl.STATIC_DRAW,
    );

    const posLoc = gl.getAttribLocation(program, "a_pos");
    gl.enableVertexAttribArray(posLoc);
    gl.vertexAttribPointer(posLoc, 2, gl.FLOAT, false, 0, 0);

    uniforms = {
      image: gl.getUniformLocation(program, "u_image"),
      canvasSize: gl.getUniformLocation(program, "u_canvasSize"),
      subRect: gl.getUniformLocation(program, "u_subRect"),
      uvRect: gl.getUniformLocation(program, "u_uvRect"),
      texSize: gl.getUniformLocation(program, "u_texSize"),
      colorFilter: gl.getUniformLocation(program, "u_colorFilter"),
      refractPx: gl.getUniformLocation(program, "u_refractPx"),
      rippleCount: gl.getUniformLocation(program, "u_rippleCount"),
      ripplePos: gl.getUniformLocation(program, "u_ripplePos"),
      rippleMeta: gl.getUniformLocation(program, "u_rippleMeta"),
      rippleVar: gl.getUniformLocation(program, "u_rippleVar"),
    };

    gl.useProgram(program);
    gl.uniform1i(uniforms.image, 0);
    gl.disable(gl.DEPTH_TEST);
    gl.disable(gl.BLEND);
    return true;
  };

  const ensureGL = () => {
    if (contextUnavailable) return false;
    if (gl && program && !gl.isContextLost()) return true;
    if (typeof document === "undefined") {
      contextUnavailable = true;
      return false;
    }

    if (!glCanvas) {
      glCanvas = document.createElement("canvas");
      glCanvas.width = 256;
      glCanvas.height = 256;
      glCanvas.addEventListener("webglcontextlost", handleContextLost, false);
      glCanvas.addEventListener("webglcontextrestored", handleContextRestored, false);
    }

    if (!gl) {
      gl = glCanvas.getContext("webgl", {
        alpha: true,
        antialias: false,
        depth: false,
        stencil: false,
        premultipliedAlpha: true,
        preserveDrawingBuffer: false,
        powerPreference: "default",
      });
      if (!gl) {
        contextUnavailable = true;
        return false;
      }
    }

    if (!initGLResources()) {
      contextUnavailable = true;
      return false;
    }

    return true;
  };

  const getOrUploadTexture = (img) => {
    const key = img.currentSrc || img.src;
    if (!key) return null;

    const existing = textureCache.get(key);
    if (existing) {
      textureCache.delete(key);
      textureCache.set(key, existing);
      return existing;
    }

    const texture = gl.createTexture();
    if (!texture) return null;

    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, texture);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);

    try {
      gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, 0);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, img);
    } catch {
      gl.deleteTexture(texture);
      return null;
    }

    const entry = {
      texture,
      width: img.naturalWidth,
      height: img.naturalHeight,
    };
    textureCache.set(key, entry);

    while (textureCache.size > MAX_CACHED_TEXTURES) {
      const oldestKey = textureCache.keys().next().value;
      const oldest = textureCache.get(oldestKey);
      textureCache.delete(oldestKey);
      if (oldest?.texture && gl && !gl.isContextLost()) {
        gl.deleteTexture(oldest.texture);
      }
    }

    return entry;
  };

  const removeSurface = (img) => {
    const surface = activeSurfaces.get(img);
    if (!surface) return;
    if (surface.canvas.parentNode) {
      surface.canvas.parentNode.removeChild(surface.canvas);
    }
    activeSurfaces.delete(img);
  };

  const ensureSurface = (img, host, metrics) => {
    let surface = activeSurfaces.get(img);
    if (surface && surface.canvas.isConnected && surface.host === host) {
      return surface;
    }
    if (surface) removeSurface(img);

    while (activeSurfaces.size >= MAX_ACTIVE_SURFACES) {
      const oldestImg = activeSurfaces.keys().next().value;
      removeSurface(oldestImg);
    }

    const canvas = document.createElement("canvas");
    canvas.className = "photo-water-ripple";
    canvas.setAttribute("aria-hidden", "true");
    canvas.style.position = "absolute";
    canvas.style.pointerEvents = "none";
    canvas.style.zIndex = "2";
    canvas.style.display = "block";
    canvas.style.left = `${metrics.boxLeft}px`;
    canvas.style.top = `${metrics.boxTop}px`;
    canvas.style.width = `${metrics.boxW}px`;
    canvas.style.height = `${metrics.boxH}px`;
    if (metrics.clipPath) {
      canvas.style.clipPath = metrics.clipPath;
    }

    const ctx2d = canvas.getContext("2d", { alpha: true });
    if (!ctx2d) return null;

    host.appendChild(canvas);

    surface = {
      img,
      host,
      canvas,
      ctx2d,
      ripples: [],
      lastStyle: {
        left: metrics.boxLeft,
        top: metrics.boxTop,
        width: metrics.boxW,
        height: metrics.boxH,
        clipPath: metrics.clipPath,
      },
      lastDirtyPx: null,
    };
    activeSurfaces.set(img, surface);
    return surface;
  };

  const syncSurfaceCanvasGeometry = (surface, metrics, dpr) => {
    const maxDim = Math.max(metrics.boxW, metrics.boxH, 1);
    const renderScale = Math.min(dpr, MAX_RENDER_DIM / maxDim);
    const targetW = Math.max(1, Math.round(metrics.boxW * renderScale));
    const targetH = Math.max(1, Math.round(metrics.boxH * renderScale));

    const prev = surface.lastStyle;
    if (Math.abs(prev.left - metrics.boxLeft) > 0.25) {
      surface.canvas.style.left = `${metrics.boxLeft}px`;
      prev.left = metrics.boxLeft;
    }
    if (Math.abs(prev.top - metrics.boxTop) > 0.25) {
      surface.canvas.style.top = `${metrics.boxTop}px`;
      prev.top = metrics.boxTop;
    }
    if (Math.abs(prev.width - metrics.boxW) > 0.25) {
      surface.canvas.style.width = `${metrics.boxW}px`;
      prev.width = metrics.boxW;
    }
    if (Math.abs(prev.height - metrics.boxH) > 0.25) {
      surface.canvas.style.height = `${metrics.boxH}px`;
      prev.height = metrics.boxH;
    }
    if (prev.clipPath !== metrics.clipPath) {
      surface.canvas.style.clipPath = metrics.clipPath;
      prev.clipPath = metrics.clipPath;
    }

    if (surface.canvas.width !== targetW || surface.canvas.height !== targetH) {
      surface.canvas.width = targetW;
      surface.canvas.height = targetH;
      surface.lastDirtyPx = null;
    }

    return { targetW, targetH };
  };

  const renderSurface = (surface, img, metrics, now, dpr) => {
    const texEntry = getOrUploadTexture(img);
    if (!texEntry) return false;

    const { targetW, targetH } = syncSurfaceCanvasGeometry(surface, metrics, dpr);
    const rippleCount = Math.min(MAX_RIPPLES_PER_SURFACE, surface.ripples.length);

    let minCssX = metrics.boxW;
    let minCssY = metrics.boxH;
    let maxCssX = 0;
    let maxCssY = 0;

    for (let index = 0; index < rippleCount; index += 1) {
      const ripple = surface.ripples[index];
      const normT = clamp((now - ripple.startTime) / ripple.durationMs, 0.001, 1);
      const ox = ripple.originXRatio * metrics.boxW;
      const oy = ripple.originYRatio * metrics.boxH;
      const offset = index * 4;
      ripplePosArray[offset] = ox;
      ripplePosArray[offset + 1] = oy;
      ripplePosArray[offset + 2] = ripple.dirX;
      ripplePosArray[offset + 3] = ripple.dirY;

      rippleMetaArray[offset] = normT;
      rippleMetaArray[offset + 1] = ripple.maxRadius;
      rippleMetaArray[offset + 2] = ripple.strength;
      rippleMetaArray[offset + 3] = ripple.powerCurve;

      rippleVarArray[offset] = ripple.seed;
      rippleVarArray[offset + 1] = ripple.waveScale;
      rippleVarArray[offset + 2] = ripple.secondaryRatio;
      rippleVarArray[offset + 3] = ripple.aniso;

      // Conservative tight bounding box around the active wave packet
      const frontR = ripple.maxRadius * (1 - Math.pow(1 - normT, ripple.powerCurve));
      const sigma1 = (10.5 + 13.0 * normT) * ripple.waveScale;
      const extent = (frontR + 3.4 * sigma1) * Math.max(1.16, ripple.aniso * 1.16) + 14;
      if (ox - extent < minCssX) minCssX = ox - extent;
      if (oy - extent < minCssY) minCssY = oy - extent;
      if (ox + extent > maxCssX) maxCssX = ox + extent;
      if (oy + extent > maxCssY) maxCssY = oy + extent;
    }

    const clampedMinX = Math.max(0, minCssX);
    const clampedMinY = Math.max(0, minCssY);
    const clampedMaxX = Math.min(metrics.boxW, maxCssX);
    const clampedMaxY = Math.min(metrics.boxH, maxCssY);

    const scaleX = targetW / metrics.boxW;
    const scaleY = targetH / metrics.boxH;
    const px0 = Math.max(0, Math.floor(clampedMinX * scaleX));
    const py0 = Math.max(0, Math.floor(clampedMinY * scaleY));
    const px1 = Math.min(targetW, Math.ceil(clampedMaxX * scaleX));
    const py1 = Math.min(targetH, Math.ceil(clampedMaxY * scaleY));
    const dirtyW = px1 - px0;
    const dirtyH = py1 - py0;

    if (surface.lastDirtyPx) {
      const prev = surface.lastDirtyPx;
      surface.ctx2d.clearRect(prev.x, prev.y, prev.w, prev.h);
      surface.lastDirtyPx = null;
    }

    if (dirtyW <= 0 || dirtyH <= 0) {
      return true;
    }

    if (glCanvas.width < dirtyW || glCanvas.height < dirtyH) {
      glCanvas.width = Math.max(glCanvas.width, dirtyW);
      glCanvas.height = Math.max(glCanvas.height, dirtyH);
    }

    const subCssX = px0 / scaleX;
    const subCssY = py0 / scaleY;
    const subCssW = dirtyW / scaleX;
    const subCssH = dirtyH / scaleY;

    const viewportY = glCanvas.height - dirtyH;
    gl.viewport(0, viewportY, dirtyW, dirtyH);
    gl.enable(gl.SCISSOR_TEST);
    gl.scissor(0, viewportY, dirtyW, dirtyH);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.disable(gl.SCISSOR_TEST);

    gl.useProgram(program);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, texEntry.texture);
    gl.bindBuffer(gl.ARRAY_BUFFER, vertexBuffer);

    const minDim = Math.min(metrics.boxW, metrics.boxH);
    const sizeNorm = clamp((minDim - 110) / 530, 0, 1);
    const refractPx = 10.5 + sizeNorm * 19.0;

    gl.uniform2f(uniforms.canvasSize, metrics.boxW, metrics.boxH);
    gl.uniform4f(uniforms.subRect, subCssX, subCssY, subCssW, subCssH);
    gl.uniform4f(uniforms.uvRect, metrics.uOffset, metrics.vOffset, metrics.uScale, metrics.vScale);
    gl.uniform2f(uniforms.texSize, texEntry.width, texEntry.height);
    gl.uniform3f(uniforms.colorFilter, metrics.brightness, metrics.saturation, metrics.contrast);
    gl.uniform1f(uniforms.refractPx, refractPx);
    gl.uniform1i(uniforms.rippleCount, rippleCount);
    gl.uniform4fv(uniforms.ripplePos, ripplePosArray);
    gl.uniform4fv(uniforms.rippleMeta, rippleMetaArray);
    gl.uniform4fv(uniforms.rippleVar, rippleVarArray);

    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);

    surface.ctx2d.drawImage(
      glCanvas,
      0,
      0,
      dirtyW,
      dirtyH,
      px0,
      py0,
      dirtyW,
      dirtyH,
    );
    surface.lastDirtyPx = { x: px0, y: py0, w: dirtyW, h: dirtyH };
    return true;
  };

  const renderFrame = (now) => {
    if (
      activeSurfaces.size === 0
      || document.documentElement.classList.contains("lightbox-open")
      || !ensureGL()
    ) {
      if (document.documentElement.classList.contains("lightbox-open")) {
        clearAll();
      }
      frameId = null;
      return;
    }

    const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
    const toRemove = [];
    const renderBatch = [];

    // Phase 1: pure DOM / style reads across all active surfaces (avoids read/write layout thrashing)
    for (const [img, surface] of activeSurfaces.entries()) {
      if (
        !img.isConnected
        || !surface.canvas.isConnected
        || !img.complete
        || img.naturalWidth <= 0
      ) {
        toRemove.push(img);
        continue;
      }

      for (let index = surface.ripples.length - 1; index >= 0; index -= 1) {
        const ripple = surface.ripples[index];
        if (now - ripple.startTime >= ripple.durationMs) {
          surface.ripples.splice(index, 1);
        }
      }

      if (surface.ripples.length === 0) {
        toRemove.push(img);
        continue;
      }

      const metrics = measureImagePaintedBox(img);
      if (!metrics) {
        toRemove.push(img);
        continue;
      }

      renderBatch.push({ img, surface, metrics });
    }

    // Phase 2: WebGL shading + partial 2D blit
    for (let index = 0; index < renderBatch.length; index += 1) {
      const entry = renderBatch[index];
      if (!renderSurface(entry.surface, entry.img, entry.metrics, now, dpr)) {
        toRemove.push(entry.img);
      }
    }

    for (let index = 0; index < toRemove.length; index += 1) {
      removeSurface(toRemove[index]);
    }

    if (activeSurfaces.size > 0) {
      frameId = window.requestAnimationFrame(renderFrame);
    } else {
      frameId = null;
      scheduleIdleTextureRelease();
    }
  };

  const ensureLoop = () => {
    if (frameId === null && activeSurfaces.size > 0) {
      frameId = window.requestAnimationFrame(renderFrame);
    }
  };

  const triggerRipple = (element, hitClientX, hitClientY, vx, vy, now) => {
    if (!element?.isConnected) return;
    if (document.documentElement.classList.contains("lightbox-open")) return;
    const img = element.tagName === "IMG" ? element : element.querySelector?.("img");
    if (!img || !img.complete || img.naturalWidth <= 0 || img.naturalHeight <= 0) return;
    if (img.closest?.(".lightbox, [data-no-water-ripple]")) return;

    const host = img.closest?.(".deferred-image-shell") || img.parentElement;
    if (!host) return;
    if (host.classList.contains("is-placeholder-visible") && !img.classList.contains("is-loaded")) return;
    if (window.getComputedStyle(host).position === "static") return;

    if (!ensureGL()) return;
    cancelIdleTextureRelease();
    const metrics = measureImagePaintedBox(img);
    if (!metrics || metrics.opacity <= 0.05) return;

    const surface = ensureSurface(img, host, metrics);
    if (!surface) return;

    const cRect = surface.canvas.getBoundingClientRect();
    if (cRect.width <= 0 || cRect.height <= 0) return;

    const speed = Math.hypot(vx, vy);
    let dirX = 0;
    let dirY = 1;
    if (speed > 5) {
      dirX = vx / speed;
      dirY = vy / speed;
    } else {
      const centerX = cRect.left + cRect.width * 0.5;
      const centerY = cRect.top + cRect.height * 0.5;
      const toCenterLen = Math.hypot(centerX - hitClientX, centerY - hitClientY) || 1;
      dirX = (centerX - hitClientX) / toCenterLen;
      dirY = (centerY - hitClientY) / toCenterLen;
    }

    // Slight organic angle drift so repeated entries along the same edge still vary naturally
    const speedNorm = speed > 60
      ? clamp(Math.pow((speed - 60) / 2400, 0.72), 0, 1)
      : 0;

    const driftAngle = randomRange(-0.22, 0.22) * (1 - speedNorm * 0.35);
    const cosDrift = Math.cos(driftAngle);
    const sinDrift = Math.sin(driftAngle);
    const driftedDirX = dirX * cosDrift - dirY * sinDrift;
    const driftedDirY = dirX * sinDrift + dirY * cosDrift;

    const minDim = Math.min(metrics.boxW, metrics.boxH);
    const sizeNorm = clamp((minDim - 110) / 530, 0, 1);

    const rawLocalX = ((hitClientX - cRect.left) / cRect.width) * metrics.boxW;
    const rawLocalY = ((hitClientY - cRect.top) / cRect.height) * metrics.boxH;
    const perpX = -driftedDirY;
    const perpY = driftedDirX;
    const jitterScale = 0.45 + sizeNorm * 0.65;
    const lateralJitter = randomRange(-2.2, 2.2) * jitterScale;
    const inwardPush = (1.6 + speedNorm * 4.6) * jitterScale * randomRange(0.85, 1.15);
    const localX = clamp(
      rawLocalX + driftedDirX * inwardPush + perpX * lateralJitter,
      2,
      Math.max(2, metrics.boxW - 2),
    );
    const localY = clamp(
      rawLocalY + driftedDirY * inwardPush + perpY * lateralJitter,
      2,
      Math.max(2, metrics.boxH - 2),
    );

    const radiusScale = 0.42 + sizeNorm * 1.06;
    const baseRadius = (52 + speedNorm * 58) * radiusScale;
    const maxRadius = clamp(baseRadius * randomRange(0.88, 1.14), 22, 178);
    const durationMs = (620 + sizeNorm * 340 + speedNorm * 220) * randomRange(0.92, 1.08);
    const baseStrength = 0.46 + speedNorm * 0.64;
    const strength = baseStrength * randomRange(0.88, 1.12);
    const powerCurve = (2.05 + speedNorm * 1.10) * randomRange(0.94, 1.06);
    const seed = Math.random() * Math.PI * 2;
    const sizeWaveScale = 0.56 + sizeNorm * 0.78;
    const waveScale = sizeWaveScale * (0.88 + speedNorm * 0.24) * randomRange(0.90, 1.12);
    const secondaryRatio = clamp((0.18 + speedNorm * 0.26) * randomRange(0.82, 1.18), 0.14, 0.52);
    const aniso = (0.98 + speedNorm * 0.18) * randomRange(0.95, 1.06);

    if (surface.ripples.length >= MAX_RIPPLES_PER_SURFACE) {
      surface.ripples.shift();
    }

    // Start slightly into attack (24ms pre-roll) so the very first frame already breaks cleanly
    surface.ripples.push({
      originXRatio: localX / metrics.boxW,
      originYRatio: localY / metrics.boxH,
      dirX: driftedDirX,
      dirY: driftedDirY,
      maxRadius,
      durationMs,
      strength,
      powerCurve,
      seed,
      waveScale,
      secondaryRatio,
      aniso,
      startTime: now - 24,
    });

    const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
    if (!renderSurface(surface, img, metrics, now, dpr)) {
      removeSurface(img);
      return;
    }

    ensureLoop();
  };

  const warmUp = () => {
    ensureGL();
  };

  const clearAll = () => {
    if (frameId !== null) {
      window.cancelAnimationFrame(frameId);
      frameId = null;
    }
    for (const img of Array.from(activeSurfaces.keys())) {
      removeSurface(img);
    }
    scheduleIdleTextureRelease();
  };

  const dispose = () => {
    cancelIdleTextureRelease();
    clearAll();
    releaseCachedTextures();
    if (gl && !gl.isContextLost()) {
      if (vertexBuffer) gl.deleteBuffer(vertexBuffer);
      if (program) gl.deleteProgram(program);
    }
    if (glCanvas) {
      glCanvas.removeEventListener("webglcontextlost", handleContextLost, false);
      glCanvas.removeEventListener("webglcontextrestored", handleContextRestored, false);
    }
    gl = null;
    glCanvas = null;
    program = null;
    vertexBuffer = null;
    uniforms = null;
  };

  return {
    warmUp,
    triggerRipple,
    clearAll,
    dispose,
  };
}
