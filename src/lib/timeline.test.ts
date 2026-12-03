import assert from 'node:assert/strict';
import test from 'node:test';
import {
  HEAD_TRACK_RATE,
  computeAssemble,
  computeCameraMetrics,
  computeGlint,
  computeIdleHeadTarget,
  computeIdleLightTarget,
  computePointerHeadTarget,
  computeShine,
  dampValue,
  rayPlaneTarget,
} from './timeline';

test('computeCameraMetrics matches 1440x900 and narrow 375x844 framing', () => {
  const desktop = computeCameraMetrics(1440, 900);
  assert.ok(Math.abs(desktop.distance - 8.7703) < 0.01);
  assert.deepEqual(desktop.ringCenter, [0, -0.15, 0]);
  // 92px out of 900px height * 4.7 world height
  const expectedRingWorld = (92 / 900) * 4.7;
  assert.ok(Math.abs(desktop.ringRadius - expectedRingWorld) < 1e-4);

  const mobile = computeCameraMetrics(375, 844);
  assert.ok(mobile.distance > desktop.distance, 'narrow screen pulls camera back');
});

test('rayPlaneTarget projects center NDC to camera look center on z=2.6', () => {
  const m = computeCameraMetrics(1440, 900);
  const center = rayPlaneTarget(0, 0, 1440, 900, m.distance);
  assert.ok(Math.abs(center[0]) < 1e-6);
  assert.ok(Math.abs(center[1] - -0.15) < 1e-6);
  assert.equal(center[2], 2.6);

  const topRight = rayPlaneTarget(1, 1, 1440, 900, m.distance);
  assert.ok(topRight[0] > 0);
  assert.ok(topRight[1] > -0.15);
});

test('timeline curves for assemble, shine, and glint behave per spec', () => {
  assert.equal(computeAssemble(0, false), 0);
  assert.equal(computeAssemble(1.3, false), 0.5);
  assert.equal(computeAssemble(3.0, false), 1);
  assert.equal(computeAssemble(0, true), 1);

  assert.equal(computeShine(1.0, false), 99);
  assert.ok(Math.abs(computeShine(2.34, false) - 2.8) < 1e-6);
  assert.ok(Math.abs(computeShine(4.54, false) - -4.6) < 1e-5);
  assert.equal(computeShine(5.0, false), 99);
  assert.equal(computeShine(3.0, true), 99);

  assert.equal(computeGlint(3.0, -0.6, 0.8, false), -9);
  assert.ok(Math.abs(computeGlint(4.6, -0.6, 0.8, false) - -0.75) < 1e-6);
  assert.ok(Math.abs(computeGlint(5.05, -0.6, 0.8, false) - 0.1) < 1e-5);
  assert.ok(computeGlint(5.49, -0.6, 0.8, false) > 0.9);
  assert.equal(computeGlint(6.0, -0.6, 0.8, false), -9);
  // Repeats every 4.2s
  assert.ok(Math.abs(computeGlint(8.8, -0.6, 0.8, false) - -0.75) < 1e-5);
  assert.equal(computeGlint(4.8, -0.6, 0.8, true), -9);
});

test('exponential damping and idle orbit targets', () => {
  const next = dampValue(0, 10, 0.05, 5);
  assert.ok(next > 0 && next < 10);

  const l = computeIdleLightTarget(0);
  assert.deepEqual(l, [0, 1.3, 2.6]);
  const h = computeIdleHeadTarget(0);
  assert.deepEqual(h, [0, 0.12]);

  const [phx, phy] = computePointerHeadTarget(1, -0.5);
  assert.ok(Math.abs(phx - 0.52) < 1e-6);
  assert.ok(Math.abs(phy - -0.1) < 1e-6);
  const fastTrack = dampValue(0, phx, 0.1, HEAD_TRACK_RATE);
  assert.ok(fastTrack / phx > 0.75, 'head tracking reaches >75% within 100ms');
});
