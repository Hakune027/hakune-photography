function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value));
}

export function easeOutExpo(progress) {
  if (progress <= 0) return 0;
  if (progress >= 1) return 1;
  return 1 - Math.pow(2, -10 * progress);
}

export function stepSpringPoint(state, targetX, targetY, dtSeconds, omega = 44, zeta = 0.9) {
  const clampedDt = clamp(Number.isFinite(dtSeconds) ? dtSeconds : 0.016, 0.001, 0.04);
  const subSteps = Math.max(1, Math.ceil(clampedDt / 0.008));
  const stepDt = clampedDt / subSteps;

  let { x, y, vx = 0, vy = 0 } = state;
  const twoZetaOmega = 2 * zeta * omega;
  const omegaSq = omega * omega;

  for (let index = 0; index < subSteps; index += 1) {
    const ax = (targetX - x) * omegaSq - vx * twoZetaOmega;
    const ay = (targetY - y) * omegaSq - vy * twoZetaOmega;
    vx += ax * stepDt;
    vy += ay * stepDt;
    x += vx * stepDt;
    y += vy * stepDt;
  }

  return {
    x,
    y,
    vx,
    vy,
    speed: Math.hypot(vx, vy),
  };
}

export function sampleTrailPath(startPoint, points, distanceAccumulator, getSpawnStep, maxSpawns = 8) {
  let prevX = startPoint.x;
  let prevY = startPoint.y;
  let accumulator = Math.max(0, Number.isFinite(distanceAccumulator) ? distanceAccumulator : 0);

  if (!Array.isArray(points) || points.length === 0) {
    return {
      spawns: [],
      distanceAccumulator: accumulator,
      endPoint: { x: prevX, y: prevY },
    };
  }

  let totalDistance = 0;
  let runX = prevX;
  let runY = prevY;
  for (let index = 0; index < points.length; index += 1) {
    const pt = points[index];
    totalDistance += Math.hypot(pt.x - runX, pt.y - runY);
    runX = pt.x;
    runY = pt.y;
  }

  const minBatchStep = maxSpawns > 0 && totalDistance > 0
    ? totalDistance / maxSpawns
    : 0;

  const spawns = [];

  for (let index = 0; index < points.length; index += 1) {
    const pt = points[index];
    const segDx = pt.x - prevX;
    const segDy = pt.y - prevY;
    const segLen = Math.hypot(segDx, segDy);
    if (segLen < 0.01) continue;

    const ux = segDx / segLen;
    const uy = segDy / segLen;
    const rawStep = typeof getSpawnStep === "function" ? getSpawnStep(pt.speed || 0) : 24;
    const spawnStep = Math.max(8, rawStep, minBatchStep);

    let traveled = 0;
    let remaining = Math.max(0, spawnStep - accumulator);

    if (remaining > segLen) {
      accumulator += segLen;
    } else {
      while (traveled + remaining <= segLen + 1e-6) {
        traveled += remaining;
        if (spawns.length < maxSpawns) {
          spawns.push({
            x: prevX + ux * traveled,
            y: prevY + uy * traveled,
            vx: pt.vx || 0,
            vy: pt.vy || 0,
            speed: pt.speed || 0,
          });
        }
        accumulator = 0;
        remaining = spawnStep;
      }
      accumulator = Math.max(0, segLen - traveled);
    }

    prevX = pt.x;
    prevY = pt.y;
  }

  return {
    spawns,
    distanceAccumulator: accumulator,
    endPoint: { x: prevX, y: prevY },
  };
}

export function resolveRectBoundaryCrossing(x0, y0, x1, y1, rect, entering) {
  if (!rect || rect.right <= rect.left || rect.bottom <= rect.top) {
    return { x: x1, y: y1 };
  }

  const dx = x1 - x0;
  const dy = y1 - y0;
  let t0 = 0;
  let t1 = 1;

  const clipEdge = (p, q) => {
    if (Math.abs(p) < 1e-6) return q >= 0;
    const r = q / p;
    if (p < 0) {
      if (r > t1) return false;
      if (r > t0) t0 = r;
    } else {
      if (r < t0) return false;
      if (r < t1) t1 = r;
    }
    return true;
  };

  const intersects =
    clipEdge(-dx, x0 - rect.left)
    && clipEdge(dx, rect.right - x0)
    && clipEdge(-dy, y0 - rect.top)
    && clipEdge(dy, rect.bottom - y0);

  if (intersects) {
    const t = entering ? t0 : t1;
    return {
      x: clamp(x0 + dx * t, rect.left, rect.right),
      y: clamp(y0 + dy * t, rect.top, rect.bottom),
    };
  }

  const cx = clamp(x1, rect.left, rect.right);
  const cy = clamp(y1, rect.top, rect.bottom);
  const distLeft = Math.abs(cx - rect.left);
  const distRight = Math.abs(rect.right - cx);
  const distTop = Math.abs(cy - rect.top);
  const distBottom = Math.abs(rect.bottom - cy);
  const minDist = Math.min(distLeft, distRight, distTop, distBottom);

  if (minDist === distLeft) return { x: rect.left, y: cy };
  if (minDist === distRight) return { x: rect.right, y: cy };
  if (minDist === distTop) return { x: cx, y: rect.top };
  return { x: cx, y: rect.bottom };
}

export function findRectCrossingSegment(prevX, prevY, points, rect, entering) {
  if (!rect || rect.right <= rect.left || rect.bottom <= rect.top) return null;
  if (!Array.isArray(points) || points.length === 0) return null;

  const isInside = (x, y) => x >= rect.left && x <= rect.right && y >= rect.top && y <= rect.bottom;
  let runX = prevX;
  let runY = prevY;
  let runInside = isInside(runX, runY);

  for (let index = 0; index < points.length; index += 1) {
    const pt = points[index];
    const nextInside = isInside(pt.x, pt.y);
    if (runInside !== entering && nextInside === entering) {
      return {
        x0: runX,
        y0: runY,
        x1: pt.x,
        y1: pt.y,
      };
    }
    runX = pt.x;
    runY = pt.y;
    runInside = nextInside;
  }

  return null;
}
