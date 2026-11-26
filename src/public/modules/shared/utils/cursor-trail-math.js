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
