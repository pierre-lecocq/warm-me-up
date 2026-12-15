export const DEFAULTS = Object.freeze({ count: 3, color: "#2684ff", opacity: 0.88, volume: 1, sizeVariation: 10 });
export const TARGET_DIAMETER = 40;
export const GAP = 12;

export function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value));
}

export function sanitizeVolume(value) {
  return Number.isFinite(value) ? clamp(value, 0, 1) : DEFAULTS.volume;
}

export function sanitizeSettings(value) {
  const input = value && typeof value === "object" ? value : {};
  const settings = {
    count: Number.isInteger(input.count) ? clamp(input.count, 1, 10) : DEFAULTS.count,
    color: typeof input.color === "string" && /^#[0-9a-f]{6}$/i.test(input.color)
      ? input.color : DEFAULTS.color,
    opacity: Number.isFinite(input.opacity) ? clamp(input.opacity, 0.2, 1) : DEFAULTS.opacity,
    volume: sanitizeVolume(input.volume),
    sizeVariation: Number.isFinite(input.sizeVariation)
      ? clamp(Math.round(input.sizeVariation / 10) * 10, 10, 50) : DEFAULTS.sizeVariation,
  };
  if (input.rect && ["x", "y", "width", "height"].every((key) => Number.isFinite(input.rect[key]))) {
    settings.rect = { ...input.rect };
  }
  return settings;
}

export function minimumSize(viewport) {
  return {
    width: Math.max(320, viewport.width / 4),
    height: Math.max(320, viewport.height / 4),
  };
}

export function fitRect(rect, viewport) {
  const min = minimumSize(viewport);
  const width = clamp(rect?.width ?? viewport.width / 2, Math.min(min.width, viewport.width), viewport.width);
  const height = clamp(rect?.height ?? viewport.height / 2, Math.min(min.height, viewport.height), viewport.height);
  return {
    width,
    height,
    x: clamp(rect?.x ?? viewport.width - width - 16, 0, viewport.width - width),
    y: clamp(rect?.y ?? 16, 0, viewport.height - height),
  };
}

export function fits(target, others, width, height) {
  const radius = target.diameter / 2;
  return target.x - radius >= GAP && target.y - radius >= GAP
    && target.x + radius <= width - GAP && target.y + radius <= height - GAP
    && others.every((other) =>
      Math.hypot(target.x - other.x, target.y - other.y) >= (target.diameter + other.diameter) / 2 + GAP);
}

export function createTarget(others, width, height, sizeVariation = DEFAULTS.sizeVariation, random = Math.random) {
  const diameter = TARGET_DIAMETER * (1 + (random() * 2 - 1) * sizeVariation / 100);
  const radius = diameter / 2;
  for (let attempt = 0; attempt < 120; attempt++) {
    const target = {
      diameter,
      x: GAP + radius + random() * (width - 2 * (GAP + radius)),
      y: GAP + radius + random() * (height - 2 * (GAP + radius)),
    };
    if (fits(target, others, width, height)) return target;
  }
  // A bounded scan handles crowded layouts without moving unclicked targets.
  for (let y = GAP + radius; y <= height - GAP - radius; y += 2) {
    for (let x = GAP + radius; x <= width - GAP - radius; x += 2) {
      const target = { x, y, diameter };
      if (fits(target, others, width, height)) return target;
    }
  }
  throw new Error("Not enough space for targets. Enlarge the trainer or browser window.");
}

export function createScore() {
  return { hits: 0, misses: 0, startedAt: null, pausedAt: null };
}

export function pauseScore(score, now) {
  if (score.startedAt === null || score.pausedAt !== null) return score;
  return { ...score, pausedAt: now };
}

export function recordShot(score, hit, now) {
  return {
    hits: score.hits + Number(hit),
    misses: score.misses + Number(!hit),
    startedAt: score.startedAt === null ? (hit ? now : null)
      : score.startedAt + (score.pausedAt === null ? 0 : now - score.pausedAt),
    pausedAt: null,
  };
}

export function scoreMetrics(score, now) {
  const elapsed = score.startedAt === null ? 0
    : Math.max(0, ((score.pausedAt ?? now) - score.startedAt) / 1000);
  const shots = score.hits + score.misses;
  return {
    elapsed,
    speed: elapsed > 0 ? Math.max(0, score.hits - 1) / elapsed : 0,
    accuracy: shots > 0 ? score.hits / shots * 100 : null,
  };
}
