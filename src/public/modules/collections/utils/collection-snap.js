export function normalizeWheelDeltaY(deltaY, deltaMode = 0, viewportHeight = 800) {
  if (!Number.isFinite(deltaY)) return 0;
  if (deltaMode === 1) return deltaY * 40;
  if (deltaMode === 2) return deltaY * viewportHeight;
  return deltaY;
}

export function nearestSnapIndex(targets, scrollY) {
  if (!Array.isArray(targets) || targets.length === 0) return -1;
  let bestIndex = 0;
  let bestDist = Math.abs(scrollY - targets[0]);
  for (let i = 1; i < targets.length; i += 1) {
    const dist = Math.abs(scrollY - targets[i]);
    if (dist < bestDist) {
      bestDist = dist;
      bestIndex = i;
    }
  }
  return bestIndex;
}

export function createNativeWheelTracker(horizonMs = 240, travelMultiplier = 1.2) {
  let estimatedY = null;
  let lastAt = 0;
  let lastDir = 0;

  const computeNext = (now, scrollY, normalizedDeltaY) => {
    const dir = normalizedDeltaY > 0 ? 1 : (normalizedDeltaY < 0 ? -1 : 0);
    if (dir === 0) return scrollY;
    let baseY = scrollY;
    if (estimatedY !== null && now - lastAt <= horizonMs && dir === lastDir) {
      baseY = dir > 0 ? Math.max(estimatedY, scrollY) : Math.min(estimatedY, scrollY);
    }
    return baseY + normalizedDeltaY * travelMultiplier;
  };

  return {
    project(now, scrollY, normalizedDeltaY) {
      return computeNext(now, scrollY, normalizedDeltaY);
    },
    record(now, scrollY, normalizedDeltaY) {
      const dir = normalizedDeltaY > 0 ? 1 : (normalizedDeltaY < 0 ? -1 : 0);
      if (dir === 0) return scrollY;
      estimatedY = computeNext(now, scrollY, normalizedDeltaY);
      lastAt = now;
      lastDir = dir;
      return estimatedY;
    },
    reset() {
      estimatedY = null;
      lastAt = 0;
      lastDir = 0;
    },
  };
}

export function resolveCollectionWheelStep({
  scrollY,
  deltaY,
  projectedScrollY = scrollY + deltaY,
  targets,
  listEndScrollY,
  sectionTopScrollY = 0,
  maxScrollY = Infinity,
  availHeight = 800,
}) {
  if (!Array.isArray(targets) || targets.length === 0) return null;
  if (!Number.isFinite(deltaY) || Math.abs(deltaY) < 4) return null;

  const n = targets.length;
  const firstTarget = targets[0];
  const lastTarget = targets[n - 1];
  const settleTolerance = 28;
  const entryCatchMargin = Math.min(availHeight * 0.32, 260);
  const maxLookahead = Math.min(availHeight * 0.34, 280);

  // 1. Above the first collection stage
  if (scrollY < firstTarget - 12) {
    if (deltaY > 0) {
      const rawProjected = Number.isFinite(projectedScrollY) ? projectedScrollY : scrollY + deltaY;
      const furthestY = Math.min(scrollY + maxLookahead, Math.max(scrollY, rawProjected));
      if (furthestY >= firstTarget - entryCatchMargin || rawProjected >= firstTarget) {
        return { targetScrollY: firstTarget, mode: "item", index: 0 };
      }
    }
    return null;
  }

  // 2. Below the last collection stage (e.g. inside RecentWorks / Footer)
  if (scrollY > lastTarget + 12) {
    if (deltaY < 0) {
      const rawProjected = Number.isFinite(projectedScrollY) ? projectedScrollY : scrollY + deltaY;
      const furthestY = Math.max(scrollY - maxLookahead, Math.min(scrollY, rawProjected));
      if (furthestY <= lastTarget + entryCatchMargin || rawProjected <= lastTarget) {
        return { targetScrollY: lastTarget, mode: "item", index: n - 1 };
      }
    }
    return null;
  }

  // 3. Engaged inside the collection stages — advance strictly one stage per gesture
  if (deltaY > 0) {
    for (let i = 0; i < n; i += 1) {
      if (targets[i] > scrollY + settleTolerance) {
        return { targetScrollY: targets[i], mode: "item", index: i };
      }
    }
    if (maxScrollY > lastTarget + settleTolerance) {
      return {
        targetScrollY: Math.min(maxScrollY, Math.round(listEndScrollY)),
        mode: "exit-bottom",
        index: -1,
      };
    }
    return null;
  }

  for (let i = n - 1; i >= 0; i -= 1) {
    if (targets[i] < scrollY - settleTolerance) {
      return { targetScrollY: targets[i], mode: "item", index: i };
    }
  }
  if (firstTarget - sectionTopScrollY > settleTolerance) {
    return {
      targetScrollY: Math.max(0, Math.round(sectionTopScrollY)),
      mode: "exit-top",
      index: -1,
    };
  }
  if (scrollY > 8) {
    return { targetScrollY: 0, mode: "exit-top", index: -1 };
  }
  return null;
}

export function createWheelStepGate(lockDurationMs = 560) {
  let lockedUntil = 0;
  let inertiaCapUntil = 0;
  let lastWheelAt = 0;
  let lastAbsDelta = 0;
  let lastDirection = 0;
  let lastMode = "idle";

  return {
    evaluate(now, deltaY) {
      const absDelta = Math.abs(deltaY);
      const direction = deltaY > 0 ? 1 : -1;
      const gapMs = now - lastWheelAt;
      const prevAbsDelta = lastAbsDelta;
      const prevDirection = lastDirection;
      lastWheelAt = now;
      lastAbsDelta = absDelta;
      lastDirection = direction;

      if (now < lockedUntil) {
        return "absorb";
      }

      // After exiting the snap list, let subsequent momentum flow into adjacent sections
      if (lastMode === "exit-top" || lastMode === "exit-bottom") {
        lastMode = "idle";
        return "ready";
      }

      // Absorb ONLY small, decaying trackpad inertia tails briefly after unlock;
      // never trap continuous physical mouse wheel notches (which fire constant deltaY >= 40).
      if (
        lastMode === "item"
        && now < inertiaCapUntil
        && direction === prevDirection
        && gapMs < 80
        && absDelta < 35
        && absDelta <= prevAbsDelta
      ) {
        return "absorb";
      }

      lastMode = "idle";
      return "ready";
    },
    commit(now, deltaY, mode, customLockMs) {
      const duration = Number.isFinite(customLockMs) ? customLockMs : lockDurationMs;
      lockedUntil = now + duration;
      inertiaCapUntil = lockedUntil + 220;
      lastWheelAt = now;
      lastAbsDelta = Math.abs(deltaY);
      lastDirection = deltaY > 0 ? 1 : -1;
      lastMode = mode;
    },
    isLocked(now) {
      return now < lockedUntil;
    },
    reset() {
      lockedUntil = 0;
      inertiaCapUntil = 0;
      lastMode = "idle";
    },
  };
}
