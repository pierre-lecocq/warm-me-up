import { test } from "node:test";
import assert from "node:assert/strict";
import {
  DEFAULTS, GAP, sanitizeSettings, fitRect, minimumSize, createTarget,
  fits, createScore, recordShot, scoreMetrics,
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
    { count: 5, color: DEFAULTS.color, opacity: 0.2, volume: 1 });
  assert.deepEqual(sanitizeSettings({
    count: 2.5, color: "#aAbBcC", opacity: NaN, rect: { x: Infinity, y: 1, width: 10, height: 20 },
  }), { count: 3, color: "#aAbBcC", opacity: DEFAULTS.opacity, volume: 1 });
});

test("volume preserves mute and intermediate values and constrains invalid saved values", () => {
  for (const [input, expected] of [[0, 0], [0.35, 0.35], [1, 1], [-1, 0], [2, 1], [NaN, 1], ["0", 1]]) {
    assert.equal(sanitizeSettings({ volume: input }).volume, expected);
  }
});

test("initial geometry occupies a quarter of a normal viewport area", () => {
  const rect = fitRect(undefined, { width: 1280, height: 800 });
  assert.equal(rect.width, 640);
  assert.equal(rect.height, 400);
});

test("restored and resized geometry stays inside the viewport and respects minimum size", () => {
  const viewport = { width: 1200, height: 800 };
  assert.deepEqual(
    fitRect({ x: 2000, y: -100, width: 12, height: 2000 }, viewport),
    { x: 880, y: 0, width: 320, height: 800 },
  );
  const tiny = { width: 200, height: 180 };
  assert.deepEqual(fitRect(undefined, tiny), { x: 0, y: 0, width: 200, height: 180 });
  assert.deepEqual(minimumSize({ width: 2000, height: 1600 }), { width: 500, height: 400 });
});

test("five targets stay separated from each other and edges through repeated replacements", () => {
  for (let seed = 0; seed < 30; seed++) {
    const random = seededRandom(seed);
    const targets = [];
    for (let index = 0; index < 5; index++) targets.push(createTarget(targets, 318, 214, random));
    for (let shot = 0; shot < 150; shot++) {
      const index = Math.floor(random() * 5);
      const others = targets.filter((_, position) => position !== index);
      const unchanged = structuredClone(others);
      targets[index] = createTarget(others, 318, 214, random);
      assert.deepEqual(others, unchanged);
      for (const [position, target] of targets.entries()) {
        assert.ok(target.diameter >= 32 && target.diameter <= 40);
        assert.ok(fits(target, targets.filter((_, i) => i !== position), 318, 214));
      }
    }
  }
});

test("placement has a bounded fallback when randomness repeatedly selects an occupied point", () => {
  const first = createTarget([], 318, 214, () => 0.5);
  const second = createTarget([first], 318, 214, () => 0.5);
  assert.ok(fits(second, [first], 318, 214));
  assert.throws(() => createTarget([], GAP, GAP, () => 0.5), /Not enough space/);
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
