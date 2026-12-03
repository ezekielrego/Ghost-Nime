import assert from 'node:assert/strict';
import test from 'node:test';
import {
  PART_BUST,
  PART_CIRCUIT,
  PART_VISOR_FRAME,
  PART_VISOR_LENS,
  TOTAL_DOTS,
  VISOR_HALF_WIDTH,
  buildBustPointData,
  buildFaceHeightMap,
  computeShadeAttributes,
  fitVisorCurve,
  generateVisorDots,
  isCircuitryCandidate,
  thinBustCandidates,
  toWorldSpace,
  visorLowEdge,
  visorTopEdge,
} from './pointCloud';

function makeRng(seed = 42): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

test('isCircuitryCandidate classifies temple, neck, collar, and shoulder traces', () => {
  // Temple trace beside visor
  assert.equal(isCircuitryCandidate(0.165, 0.355, 0.14, 0.6), true);
  // Neck conduit trace
  assert.equal(isCircuitryCandidate(0.085, 0.06, 0.11, 0.8), true);
  // Shoulder yoke trace
  assert.equal(isCircuitryCandidate(0.28, -0.245, 0.18, 0.7), true);
  // Plain cheek / hood crown should not be circuitry
  assert.equal(isCircuitryCandidate(0.0, 0.8, 0.05, 0.5), false);
  assert.equal(isCircuitryCandidate(0.05, 0.25, 0.2, 0.9), false);
});

test('cybernetic visor edges have brow sweep, nose notch, and tapered wings', () => {
  const centerLow = visorLowEdge(0);
  const midLow = visorLowEdge(0.08);
  const endLow = visorLowEdge(VISOR_HALF_WIDTH);
  assert.ok(centerLow > midLow, 'nose notch raises center lower edge');
  assert.ok(endLow > midLow, 'outer wings taper upward');

  const centerTop = visorTopEdge(0);
  const endTop = visorTopEdge(VISOR_HALF_WIDTH);
  assert.ok(endTop > centerTop, 'cybernetic brow sweeps gently upward toward temples');
});

test('buildFaceHeightMap excludes overhanging hood and fits cybernetic visor cleanly', () => {
  const rng = makeRng(1);
  const candidates = [];
  // Face points inside hood opening
  for (let x = -0.17; x <= 0.17; x += 0.01) {
    for (let y = 0.22; y <= 0.4; y += 0.01) {
      candidates.push({
        x,
        y,
        z: 0.24 - 1.5 * x * x,
        nx: 0,
        ny: 0,
        nz: 1,
      });
    }
  }
  // Overhanging hood rim points that must be ignored by face height map
  candidates.push({ x: 0, y: 0.45, z: 0.33, nx: 0, ny: 0, nz: 1 });
  candidates.push({ x: 0.26, y: 0.34, z: 0.31, nx: 0, ny: 0, nz: 1 });

  const map = buildFaceHeightMap(candidates);
  const fit = fitVisorCurve(map);
  assert.ok(Math.abs(fit.front - (0.24 + 0.024)) < 0.01);
  assert.ok(fit.wrap > 0);

  const visorDots = generateVisorDots(fit, rng);
  // 950 top + 420 bottom + 140 ends + 1440 lens + 160 arms = 3110
  assert.equal(visorDots.length, 3110);
  const frames = visorDots.filter((d) => d.part === PART_VISOR_FRAME).length;
  const lenses = visorDots.filter((d) => d.part === PART_VISOR_LENS).length;
  assert.equal(frames, 1670);
  assert.equal(lenses, 1440);

  for (const d of visorDots) {
    const nLen = Math.hypot(d.nx, d.ny, d.nz);
    assert.ok(Math.abs(nLen - 1) < 1e-4);
  }
});

test('thinBustCandidates caps dense voxels so sparse areas survive', () => {
  const rng = makeRng(7);
  const candidates = [];
  for (let i = 0; i < 1000; i++) {
    candidates.push({ x: 0.005, y: 0.005, z: 0.005, nx: 0, ny: 0, nz: 1 });
  }
  for (let i = 0; i < 100; i++) {
    candidates.push({ x: i * 0.05 + 0.2, y: 0, z: 0, nx: 0, ny: 0, nz: 1 });
  }
  const thinned = thinBustCandidates(candidates, 120, rng);
  assert.equal(thinned.length, 120);
  const sparseKept = thinned.filter((d) => d.x >= 0.2).length;
  assert.ok(sparseKept > 30);
});

test('computeShadeAttributes detects fold ridges and creases', () => {
  const dots = [
    { x: 0, y: 0, z: 0.02, nx: 0, ny: 0, nz: 1, part: PART_BUST },
    { x: 0, y: 0, z: -0.02, nx: 0, ny: 0, nz: 1, part: PART_BUST },
    { x: 0.5, y: 0.5, z: 0.5, nx: 0, ny: 0, nz: 1, part: PART_BUST },
  ];
  const halfCandidates = [];
  for (let i = 0; i < 40; i++) {
    halfCandidates.push({
      x: (i % 5) * 0.005 - 0.01,
      y: Math.floor(i / 5) * 0.003 - 0.01,
      z: 0,
      nx: 0,
      ny: 0,
      nz: 1,
    });
  }
  const shades = computeShadeAttributes(dots, halfCandidates);
  assert.ok(shades[0] > 0);
  assert.ok(shades[2] < 0);
  assert.equal(shades[5], 1);
});

test('buildBustPointData outputs 66,000 dots with circuitry and visor parts', () => {
  const rng = makeRng(99);
  const candidates = [];
  for (let i = 0; i < 12000; i++) {
    const isCircuit = i % 15 === 0;
    candidates.push({
      x: isCircuit ? 0.165 : (rng() - 0.5) * 0.8,
      y: isCircuit ? 0.355 : (rng() - 0.5) * 1.4,
      z: isCircuit ? 0.14 : (rng() - 0.5) * 0.6,
      nx: 0,
      ny: 0,
      nz: 1,
    });
  }

  const data = buildBustPointData(candidates, rng);
  assert.equal(data.count, TOTAL_DOTS);
  assert.equal(data.positions.length, TOTAL_DOTS * 3);
  assert.equal(data.normals.length, TOTAL_DOTS * 3);
  assert.equal(data.parts.length, TOTAL_DOTS);
  assert.equal(data.shades.length, TOTAL_DOTS * 2);
  assert.equal(data.rands.length, TOTAL_DOTS);

  let hasCircuit = false;
  let hasVisor = false;
  for (let i = 0; i < data.count; i++) {
    if (data.parts[i] === PART_CIRCUIT) hasCircuit = true;
    if (data.parts[i] === PART_VISOR_LENS) hasVisor = true;
  }
  assert.equal(hasCircuit, true);
  assert.equal(hasVisor, true);
  assert.ok(data.glintMinX < data.glintMaxX);

  const [wx, wy, wz] = toWorldSpace(0, 0.72, 0);
  assert.equal(wx, 0);
  assert.ok(Math.abs(wy - (0.72 * 2.9 - 0.25)) < 1e-6);
  assert.equal(wz, 0);
});
