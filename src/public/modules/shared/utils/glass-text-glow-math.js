export const GLASS_TEXT_LIGHT_RADIUS = 108;
export const GLASS_TEXT_LIGHT_PEAK_ALPHA = 0.68;
export const GLASS_TEXT_TRAIL_TTL_MS = 820;
export const GLASS_TEXT_TRAIL_SPACING_PX = 20;
export const GLASS_TEXT_TRAIL_MAX_POINTS = 16;
export const GLASS_TEXT_TRAIL_PEAK_ALPHA = 0.22;

const HALO_BLEED_PX = 48;

function roundCoord(value) {
  return Math.round(value * 2) / 2;
}

function roundAlpha(value) {
  return Math.round(Math.min(1, Math.max(0, value)) * 1000) / 1000;
}

export function rectIntersectsBounds(rect, bounds) {
  if (!rect || !bounds) return false;
  if (rect.width <= 0 || rect.height <= 0) return false;
  return (
    rect.right >= bounds.minX
    && rect.left <= bounds.maxX
    && rect.bottom >= bounds.minY
    && rect.top <= bounds.maxY
  );
}

export function computeLightsBoundingBox(lights) {
  if (!Array.isArray(lights) || lights.length === 0) return null;
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (let i = 0; i < lights.length; i += 1) {
    const light = lights[i];
    if (!light || light.radius <= 0 || light.alpha <= 0) continue;
    if (light.x - light.radius < minX) minX = light.x - light.radius;
    if (light.y - light.radius < minY) minY = light.y - light.radius;
    if (light.x + light.radius > maxX) maxX = light.x + light.radius;
    if (light.y + light.radius > maxY) maxY = light.y + light.radius;
  }
  if (!Number.isFinite(minX)) return null;
  return { minX, minY, maxX, maxY };
}

export function shouldSpawnTrailPoint(lastPoint, x, y, minSpacing = GLASS_TEXT_TRAIL_SPACING_PX) {
  if (!lastPoint) return true;
  const dx = x - lastPoint.x;
  const dy = y - lastPoint.y;
  return dx * dx + dy * dy >= minSpacing * minSpacing;
}

export function interpolateTrailSteps(fromPoint, toX, toY, spacing = GLASS_TEXT_TRAIL_SPACING_PX, maxSteps = 4) {
  if (!fromPoint) return [{ x: toX, y: toY }];
  const dx = toX - fromPoint.x;
  const dy = toY - fromPoint.y;
  const dist = Math.hypot(dx, dy);
  if (dist < spacing) return [];
  const count = Math.min(maxSteps, Math.max(1, Math.floor(dist / spacing)));
  const points = [];
  for (let i = 1; i <= count; i += 1) {
    const t = i / count;
    points.push({
      x: fromPoint.x + dx * t,
      y: fromPoint.y + dy * t,
    });
  }
  return points;
}

export function buildActiveLightField(lightPos, presence, trailPoints, now, options = {}) {
  const baseRadius = options.radius ?? GLASS_TEXT_LIGHT_RADIUS;
  const peakAlpha = options.peakAlpha ?? GLASS_TEXT_LIGHT_PEAK_ALPHA;
  const ttlMs = options.ttlMs ?? GLASS_TEXT_TRAIL_TTL_MS;
  const lights = [];

  if (lightPos && presence > 0.008) {
    const clampedPresence = Math.min(1, Math.max(0, presence));
    lights.push({
      x: lightPos.x,
      y: lightPos.y,
      radius: baseRadius * (0.9 + 0.1 * clampedPresence),
      alpha: peakAlpha * clampedPresence,
      isPrimary: true,
    });
  }

  if (Array.isArray(trailPoints) && trailPoints.length > 0 && ttlMs > 0) {
    for (let i = 0; i < trailPoints.length; i += 1) {
      const point = trailPoints[i];
      const age = now - point.bornAt;
      if (age < 0 || age >= ttlMs) continue;
      const progress = age / ttlMs;
      const life = 1 - progress;
      const alpha = (point.peakAlpha ?? GLASS_TEXT_TRAIL_PEAK_ALPHA) * Math.pow(life, 2.2);
      if (alpha <= 0.01) continue;
      const spread = 0.84 + 0.34 * progress;
      lights.push({
        x: point.x,
        y: point.y,
        radius: (point.radius ?? baseRadius) * spread,
        alpha,
        isPrimary: false,
      });
    }
  }

  return lights;
}

export function buildLightMaskImage(lights) {
  if (!Array.isArray(lights) || lights.length === 0) return "none";
  const gradients = [];

  for (let i = 0; i < lights.length; i += 1) {
    const light = lights[i];
    if (!light || light.radius <= 0 || light.alpha <= 0.008) continue;
    const x = roundCoord(light.x);
    const y = roundCoord(light.y);
    const r = roundCoord(light.radius);
    const a0 = roundAlpha(light.alpha);

    if (light.isPrimary) {
      const a1 = roundAlpha(light.alpha * 0.74);
      const a2 = roundAlpha(light.alpha * 0.4);
      const a3 = roundAlpha(light.alpha * 0.12);
      gradients.push(
        `radial-gradient(circle ${r}px at ${x}px ${y}px, rgba(0,0,0,${a0}) 0%, rgba(0,0,0,${a1}) 24%, rgba(0,0,0,${a2}) 50%, rgba(0,0,0,${a3}) 76%, transparent 100%)`,
      );
    } else {
      const a1 = roundAlpha(light.alpha * 0.52);
      const a2 = roundAlpha(light.alpha * 0.16);
      gradients.push(
        `radial-gradient(circle ${r}px at ${x}px ${y}px, rgba(0,0,0,${a0}) 0%, rgba(0,0,0,${a1}) 36%, rgba(0,0,0,${a2}) 68%, transparent 100%)`,
      );
    }
  }

  return gradients.length > 0 ? gradients.join(", ") : "none";
}

export function computeClipInset(targetRect, clipRect, bleedPx = HALO_BLEED_PX) {
  if (!targetRect || !clipRect) return null;
  if (
    targetRect.right <= clipRect.left
    || targetRect.left >= clipRect.right
    || targetRect.bottom <= clipRect.top
    || targetRect.top >= clipRect.bottom
  ) {
    return "hidden";
  }

  const top = Math.max(-bleedPx, clipRect.top - targetRect.top);
  const right = Math.max(-bleedPx, targetRect.right - clipRect.right);
  const bottom = Math.max(-bleedPx, targetRect.bottom - clipRect.bottom);
  const left = Math.max(-bleedPx, clipRect.left - targetRect.left);

  if (top <= -bleedPx && right <= -bleedPx && bottom <= -bleedPx && left <= -bleedPx) {
    return null;
  }

  return `inset(${roundCoord(top)}px ${roundCoord(right)}px ${roundCoord(bottom)}px ${roundCoord(left)}px)`;
}
