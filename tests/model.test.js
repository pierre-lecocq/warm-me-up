import { test } from "node:test";
import assert from "node:assert/strict";
import {
  DEFAULTS, GAP, sanitizeSettings, fitRect, createTarget,
  fits, createScore, pauseScore, recordShot, scoreMetrics,
} from "../src/model.js";

function seededRandom(seed) {
  return () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 2 ** 32;
  };
}

test("preferences reject malformed persisted values and constrain supported settings", () => {
  assert.deepEqual(sanitizeSettings(null), DEFAULTS);
  assert.deepEqual(sanitizeSettings({ count: 100, color: "<script>", opacity: -5 }),
    { ...DEFAULTS, count: 10, opacity: 0.2 });
  assert.deepEqual(sanitizeSettings({
    count: 2.5, color: "#aAbBcC", opacity: NaN, rect: { x: Infinity, y: 1, width: 10, height: 20 },
  }), { ...DEFAULTS, color: "#aAbBcC" });
});

test("opacity rounds legacy preferences to supported ten-percent steps", () => {
  for (const [input, expected] of [
    [0.2, 0.2], [0.88, 0.9], [0.55, 0.6], [0.34, 0.3],
    [1, 1], [-1, 0.2], [2, 1], [NaN, 0.9], ["0.5", 0.9],
  ]) {
    assert.equal(sanitizeSettings({ opacity: input }).opacity, expected);
  }
});

test("sphere counts accept every integer from one to ten and constrain saved values", () => {
  for (let count = 1; count <= 10; count++) {
    assert.equal(sanitizeSettings({ count }).count, count);
  }
  for (const [count, expected] of [[0, 1], [11, 10], [2.5, 3], ["10", 3], [NaN, 3]]) {
    assert.equal(sanitizeSettings({ count }).count, expected);
  }
});

test("initial geometry defaults to 800x600", () => {
  const rect = fitRect(undefined, { width: 1280, height: 800 });
  assert.deepEqual(rect, { x: 464, y: 16, width: 800, height: 600 });
});

test("size variation sanitizes saved values to supported ten-percent steps", () => {
  for (const [input, expected] of [
    [10, 10], [20, 20], [30, 30], [40, 40], [50, 50],
    [0, 10], [100, 50], [24, 20], [NaN, 10], ["50", 10],
  ]) {
    assert.equal(sanitizeSettings({ sizeVariation: input }).sizeVariation, expected);
  }
});

test("target diameters vary symmetrically around 40px at every slider step", () => {
  for (const variation of [10, 20, 30, 40, 50]) {
    for (const sample of [0, 0.5, 1]) {
      let first = true;
      const random = () => {
        if (!first) return 0.5;
        first = false;
        return sample;
      };
      const target = createTarget([], 318, 214, variation, random);
      assert.equal(target.diameter, 40 * (1 + (sample * 2 - 1) * variation / 100));
      assert.ok(fits(target, [], 318, 214));
    }
  }
});

test("window size preferences constrain invalid saved values", () => {
  for (const [windowSize, expected] of [[0, 1], [5, 4], [2.5, 2], ["2", 2], [NaN, 2]]) {
    assert.equal(sanitizeSettings({ windowSize }).windowSize, expected);
  }
});

test("window presets keep exact dimensions while clamping only the position", () => {
  const viewport = { width: 1200, height: 800 };
  for (const [index, [width, height]] of [[480, 320], [800, 600], [1024, 768], [1280, 960]].entries()) {
    const windowSize = index + 1;
    assert.equal(sanitizeSettings({ windowSize }).windowSize, windowSize);
    assert.deepEqual(
      fitRect({ x: 2000, y: -100, width: 12, height: 2000 }, viewport, windowSize),
      { x: Math.max(0, viewport.width - width), y: 0, width, height },
    );
    assert.deepEqual(fitRect(undefined, { width: 200, height: 180 }, windowSize),
      { x: 0, y: 0, width, height });
  }
});

test("five targets stay separated from each other and edges through repeated replacements", () => {
  for (let seed = 0; seed < 30; seed++) {
    const random = seededRandom(seed);
    const targets = [];
    const variation = (seed % 5 + 1) * 10;
    for (let index = 0; index < 5; index++) targets.push(createTarget(targets, 318, 214, variation, random));
    for (let shot = 0; shot < 150; shot++) {
      const index = Math.floor(random() * 5);
      const others = targets.filter((_, position) => position !== index);
      const unchanged = structuredClone(others);
      targets[index] = createTarget(others, 318, 214, variation, random);
      assert.deepEqual(others, unchanged);
      for (const [position, target] of targets.entries()) {
        assert.ok(target.diameter >= 40 * (1 - variation / 100)
          && target.diameter <= 40 * (1 + variation / 100));
        assert.ok(fits(target, targets.filter((_, i) => i !== position), 318, 214));
      }
    }
  }
});

test("placement has a bounded fallback when randomness repeatedly selects an occupied point", () => {
  const first = createTarget([], 318, 214, 50, () => 0.5);
  const second = createTarget([first], 318, 214, 50, () => 0.5);
  assert.ok(fits(second, [first], 318, 214));
  assert.throws(() => createTarget([], GAP, GAP, 50, () => 0.5), /Not enough space/);
});

test("ten targets fit and remain separated through replacements at maximum size variation", () => {
  const random = seededRandom(42);
  const targets = [];
  for (let index = 0; index < 10; index++) targets.push(createTarget(targets, 638, 294, 50, random));
  for (let shot = 0; shot < 100; shot++) {
    const index = shot % 10;
    targets[index] = createTarget(targets.filter((_, i) => i !== index), 638, 294, 50, random);
    for (const [position, target] of targets.entries()) {
      assert.ok(fits(target, targets.filter((_, i) => i !== position), 638, 294));
    }
  }
});

test("misses affect accuracy without starting the clock; opening hit does not inflate speed", () => {
  let score = recordShot(createScore(), false, 500);
  assert.deepEqual(scoreMetrics(score, 1000), { elapsed: 0, speed: 0, accuracy: 0 });
  score = recordShot(score, true, 1000);
  assert.deepEqual(scoreMetrics(score, 1000), { elapsed: 0, speed: 0, accuracy: 50 });
  score = recordShot(score, true, 1500);
  const metrics = scoreMetrics(score, 2000);
  assert.equal(metrics.elapsed, 1);
  assert.equal(metrics.speed, 1);
  assert.ok(Math.abs(metrics.accuracy - 200 / 3) < 1e-10);
  assert.deepEqual(scoreMetrics(createScore(), 5000), { elapsed: 0, speed: 0, accuracy: null });
});

test("settings pauses preserve scores and exclude idle time until the next hit or miss", () => {
  let score = recordShot(createScore(), true, 1000);
  score = recordShot(score, true, 1500);
  score = pauseScore(score, 2000);
  const frozen = { elapsed: 1, speed: 1, accuracy: 100 };
  assert.deepEqual(scoreMetrics(score, 9000), frozen);
  assert.strictEqual(pauseScore(score, 8000), score);
  score = recordShot(score, false, 10000);
  assert.equal(score.hits, 2);
  assert.equal(score.misses, 1);
  assert.equal(scoreMetrics(score, 11000).elapsed, 2);
  assert.equal(scoreMetrics(score, 11000).speed, 0.5);
  score = pauseScore(score, 11000);
  score = recordShot(score, true, 20000);
  assert.deepEqual(scoreMetrics(score, 21000), { elapsed: 3, speed: 2 / 3, accuracy: 75 });
});

test("entering settings before the opening hit does not start the clock", () => {
  const score = createScore();
  assert.strictEqual(pauseScore(score, 1000), score);
  const miss = recordShot(score, false, 2000);
  assert.deepEqual(scoreMetrics(miss, 3000), { elapsed: 0, speed: 0, accuracy: 0 });
  const hit = recordShot(miss, true, 4000);
  assert.deepEqual(scoreMetrics(hit, 5000), { elapsed: 1, speed: 0, accuracy: 50 });
});
