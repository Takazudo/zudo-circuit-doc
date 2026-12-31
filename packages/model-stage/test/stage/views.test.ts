import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { resolveBackdrop } from "../../src/stage/backdrops.ts";
import { anglesOf, directionOf, fitHeight, mixPose, stageViews } from "../../src/stage/views.ts";

const near = (actual: number, expected: number): void => assert.ok(Math.abs(actual - expected) < 1e-3, `${actual} is not ${expected}`);

describe("camera", () => {
  it("fits a tall box by its height and a wide one by its width", () => {
    const front = { azimuth: 0, elevation: 0 };
    near(fitHeight({ min: [-10, -50, 0], max: [10, 50, 0] }, front, 2, "orthographic", 28), 100);
    near(fitHeight({ min: [-100, -5, 0], max: [100, 5, 0] }, front, 2, "orthographic", 28), 100);
    // Perspective has to stand back from the nearer face.
    assert.ok(fitHeight({ min: [-10, -50, -20], max: [10, 50, 20] }, front, 2, "perspective", 28) > 100);
  });

  it("turns the short way round and converts angles both ways", () => {
    const pose = (azimuth: number) => ({ target: [0, 0, 0], azimuth, elevation: 0, height: 10 }) as const;
    near(mixPose(pose(3), pose(-3), 0.5).azimuth, Math.PI);
    const [x, y, z] = directionOf(anglesOf([1, 2, 3]));
    near(x / z, 1 / 3);
    near(y / z, 2 / 3);
  });

  it("lets a definition replace a standard view and add its own", () => {
    const views = stageViews({ views: [{ id: "front", label: "Face", direction: [0, 0, 2] }, { id: "rear", label: "Rear", direction: [0, 1, -1] }] });
    assert.equal(views.find((view) => view.id === "front")?.label, "Face");
    assert.equal(views.at(-1)?.id, "rear");
  });
});

describe("backdrops", () => {
  it("follows the page until a reader picks one, and judges a custom colour's tone", () => {
    assert.equal(resolveBackdrop("auto", "dark").tone, "dark");
    assert.equal(resolveBackdrop("auto", "light").tone, "light");
    assert.equal(resolveBackdrop("paper", "dark").id, "paper");
    assert.equal(resolveBackdrop("#102030", "light").tone, "dark");
    assert.equal(resolveBackdrop("#f0e0a0", "dark").tone, "light");
  });
});

it("reserves measured label space in the remaining viewport for both projections", () => {
  const box = { min: [-1, -1, 0], max: [1, 1, 0] } as const;
  const room = { canvasHeight: 400, width: 200, height: 300, points: [{ offset: [60, 0, 0] as const, width: 80, height: 24 }] };
  for (const projection of ["orthographic", "perspective"] as const) {
    near(fitHeight(box, { azimuth: 0, elevation: 0 }, 1, projection, 28, room), 400);
  }
});
