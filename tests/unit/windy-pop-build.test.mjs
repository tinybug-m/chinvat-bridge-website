// Windy Pup's geometry (src/components/windy-pop/build.ts, parts.ts): the speed-ups must not move a single vertex.
import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import { test } from "node:test";

// The dog's modules import each other without extensions, as the bundler allows; let Node find them.
registerHooks({
  resolve(specifier, context, next) {
    try {
      return next(specifier, context);
    } catch (error) {
      if (specifier.startsWith(".") && !/\.[cm]?[jt]s$/.test(specifier)) return next(`${specifier}.ts`, context);
      throw error;
    }
  },
});

const { surfaceNets } = await import("../../src/components/windy-pop/build.ts");
const { BODY_BOUNDS, HEAD_BOUNDS, bodySdf, headSdf } = await import("../../src/components/windy-pop/anatomy.ts");
const { PART_ORDER, WIDTH, dogArrays } = await import("../../src/components/windy-pop/parts.ts");

test("the narrow band meshes exactly what evaluating every grid point does", () => {
  for (const h of [0.025, 0.032])
    for (const [sdf, bounds] of [
      [headSdf, HEAD_BOUNDS],
      [bodySdf, BODY_BOUNDS],
    ]) {
      const band = surfaceNets(sdf, bounds.min, bounds.max, h);
      const full = surfaceNets(sdf, bounds.min, bounds.max, h, false);
      assert.ok(band.positions.length > 1000);
      assert.deepEqual(band, full);
    }
});

test("the shared arrays are whole and the same on every build", () => {
  const a = dogArrays(0.5);
  const b = dogArrays(0.5);
  assert.equal(a.seed, b.seed);
  for (const name of PART_ORDER) {
    const part = a.parts[name];
    for (const group of [part.lines, part.points, part.volume]) {
      const vertices = group.position.length / 3;
      assert.ok(vertices > 0, `${name} has vertices`);
      for (const [attribute, array] of Object.entries(group)) {
        assert.equal(array.length, vertices * WIDTH[attribute], `${name}.${attribute}`);
        assert.ok(array.every(Number.isFinite), `${name}.${attribute} is finite`);
      }
    }
    assert.ok(Math.max(...part.index) < part.volume.position.length / 3, `${name} indices in range`);
    assert.deepEqual(part.points.aStart, b.parts[name].points.aStart);
  }
});
