export const TOTAL_DOTS = 66000;
export const CANDIDATE_COUNT = TOTAL_DOTS * 5; // 330,000
export const VOXEL_SIZE_PORTRAIT = 0.0175;
export const VOXEL_SIZE_TORSO = 0.0265;
export const VOXEL_HEADROOM = 1.8;
export const SHADE_RADIUS = 0.03;

export const WORLD_SCALE = 2.9;
export const WORLD_Y_OFFSET = -0.25;

export const VISOR_HALF_WIDTH = 0.188;
export const VISOR_CLEARANCE = 0.024;

export const PART_BUST = 1;
export const PART_CIRCUIT = 2;
export const PART_VISOR_FRAME = 3;
export const PART_VISOR_LENS = 4;

export interface CandidatePoint {
  x: number;
  y: number;
  z: number;
  nx: number;
  ny: number;
  nz: number;
}

export interface DotPoint extends CandidatePoint {
  part: number;
}

export interface BustPointData {
  count: number;
  positions: Float32Array;
  normals: Float32Array;
  parts: Float32Array;
  shades: Float32Array;
  rands: Float32Array;
  glintMinX: number;
  glintMaxX: number;
}

export interface FaceHeightMap {
  cells: Map<number, number>;
  cellSize: number;
}

export interface VisorFit {
  front: number;
  wrap: number;
}

/**
 * Classifies surface candidates along crisp 45-degree chamfered circuitry channels
 * around the temples, neck, collar lapels, and clavicle/shoulder yoke panels.
 */
export function isCircuitryCandidate(
  x: number,
  y: number,
  z: number,
  nz = 1,
): boolean {
  if (z < -0.02 || nz < 0.0) return false;
  const ax = Math.abs(x);

  // 1. Temple & side-visor neural interface traces + terminal node
  if (y >= 0.28 && y <= 0.40 && ax >= 0.14 && ax <= 0.205 && z >= 0.03) {
    const diagTrace = Math.abs(y - (0.345 + 0.24 * (ax - 0.14))) < 0.0042;
    const lowerTrace = Math.abs(y - 0.305) < 0.0036;
    const templeNode = Math.hypot(ax - 0.165, y - 0.355) < 0.0085;
    if (diagTrace || lowerTrace || templeNode) return true;
  }

  // 2. Neck cybernetic neural conduits descending behind jaw toward gaiter
  if (y >= -0.05 && y <= 0.15 && ax >= 0.055 && ax <= 0.125 && z >= 0.02) {
    const conduitX = 0.07 + (0.14 - y) * 0.15;
    const verticalTrace = Math.abs(ax - conduitX) < 0.004;
    const crossNode =
      (Math.abs(y - 0.075) < 0.0035 || Math.abs(y - 0.005) < 0.0035) &&
      ax >= 0.068 &&
      ax <= 0.105;
    if (verticalTrace || crossNode) return true;
  }

  // 3. Technical jacket collar lapel micro-trace
  if (y >= -0.10 && y <= 0.065 && ax >= 0.055 && ax <= 0.235 && z >= 0.05) {
    const collarRimY = 0.05 - 0.14 * Math.exp(-Math.pow((x - 0.015) / 0.12, 2));
    if (Math.abs(y - collarRimY) < 0.0045) return true;
  }

  // 4. Clavicle & shoulder yoke 45-degree chamfered PCB pathways + micro-vias
  if (y >= -0.46 && y <= -0.17 && ax >= 0.18 && ax <= 0.72 && z >= 0.02) {
    const traceY =
      ax < 0.42
        ? -0.212 - (ax - 0.18) * 0.14
        : -(0.246 + (ax - 0.42) * 0.42);
    const subTraceY =
      ax < 0.46
        ? -0.256 - (ax - 0.18) * 0.12
        : -(0.29 + (ax - 0.46) * 0.38);
    const onMainTrace = Math.abs(y - traceY) < 0.0046;
    const onSubTrace = ax >= 0.22 && ax <= 0.62 && Math.abs(y - subTraceY) < 0.004;
    const onNode =
      Math.hypot(ax - 0.28, y + 0.245) < 0.009 ||
      Math.hypot(ax - 0.56, y + 0.305) < 0.0095;
    if (onMainTrace || onSubTrace || onNode) return true;
  }

  // 5. Asymmetric storm-flap placket hairline trace
  if (y >= -0.74 && y <= -0.20 && z >= 0.16) {
    const vApprox = (-0.135 - y) / 0.845;
    const flapEdgeX = -0.02 + vApprox * 0.12;
    if (Math.abs(x - flapEdgeX) < 0.0042) return true;
  }

  return false;
}

/**
 * Sleek cybernetic visor top rail: angular temple sweep with central telemetry notch.
 */
export function visorTopEdge(x: number): number {
  const ratio = Math.abs(x) / VISOR_HALF_WIDTH;
  const templeSweep = 0.012 * Math.pow(ratio, 1.55);
  const browNotch = 0.007 * Math.exp(-Math.pow(x / 0.042, 2));
  return 0.368 + templeSweep - browNotch;
}

/**
 * Sleek cybernetic visor lower edge: sharp nose-bridge cutout and faceted outer taper.
 */
export function visorLowEdge(x: number): number {
  const nose = x / 0.029;
  const ratio = Math.abs(x) / VISOR_HALF_WIDTH;
  return 0.289 + 0.036 * Math.exp(-(nose * nose)) + 0.032 * Math.pow(ratio, 3.0);
}

function pack2DCell(ix: number, iy: number): number {
  return (ix + 512) * 2048 + (iy + 512);
}

export function buildFaceHeightMap(candidates: CandidatePoint[]): FaceHeightMap {
  const cellSize = 0.01;
  const cells = new Map<number, number>();

  for (let i = 0; i < candidates.length; i++) {
    const c = candidates[i];
    if (c.nz < 0.25) continue;
    if (c.x < -0.18 || c.x > 0.18 || c.y < 0.22 || c.y > 0.39) continue;
    if (c.z > 0.275) continue;
    const ix = Math.floor(c.x / cellSize);
    const iy = Math.floor(c.y / cellSize);
    const key = pack2DCell(ix, iy);
    const prev = cells.get(key);
    if (prev === undefined || c.z > prev) {
      cells.set(key, c.z);
    }
  }

  return { cells, cellSize };
}

export function queryFaceHeight(map: FaceHeightMap, x: number, y: number): number {
  const ix = Math.floor(x / map.cellSize);
  const iy = Math.floor(y / map.cellSize);
  let best = -Infinity;

  for (let dx = -1; dx <= 1; dx++) {
    for (let dy = -1; dy <= 1; dy++) {
      const val = map.cells.get(pack2DCell(ix + dx, iy + dy));
      if (val !== undefined && val > best) {
        best = val;
      }
    }
  }

  return best;
}

export function fitVisorCurve(map: FaceHeightMap): VisorFit {
  let maxBridge = -Infinity;
  for (let x = -0.06; x <= 0.0601; x += 0.005) {
    for (let y = 0.29; y <= 0.3601; y += 0.005) {
      const h = queryFaceHeight(map, x, y);
      if (h > maxBridge) maxBridge = h;
    }
  }

  const front =
    (Number.isFinite(maxBridge) ? maxBridge : 0.245) + VISOR_CLEARANCE;

  let wrap = Infinity;
  let foundNeed = false;

  for (let x = -VISOR_HALF_WIDTH; x <= VISOR_HALF_WIDTH + 1e-6; x += 0.01) {
    if (Math.abs(x) < 0.05) continue;
    const low = visorLowEdge(x);
    const top = visorTopEdge(x);
    let need = -Infinity;
    for (let y = low; y <= top + 1e-6; y += 0.005) {
      const h = queryFaceHeight(map, x, y);
      if (h > need) need = h;
    }
    if (Number.isFinite(need)) {
      foundNeed = true;
      const candidateWrap = (front - need - 0.7 * VISOR_CLEARANCE) / (x * x);
      if (candidateWrap < wrap) {
        wrap = candidateWrap;
      }
    }
  }

  if (!foundNeed || !Number.isFinite(wrap) || wrap <= 0) {
    wrap = 2.6;
  }

  return { front, wrap };
}

function normalize3(x: number, y: number, z: number): [number, number, number] {
  const len = Math.hypot(x, y, z) || 1;
  return [x / len, y / len, z / len];
}

export function generateVisorDots(fit: VisorFit, rng: () => number): DotPoint[] {
  const dots: DotPoint[] = [];
  const W = VISOR_HALF_WIDTH;
  const visorZ = (x: number) => fit.front - fit.wrap * x * x;

  // 700 along outer chamfered upper titanium brow rail
  for (let i = 0; i < 700; i++) {
    const x = (rng() * 2 - 1) * W;
    const top = visorTopEdge(x);
    const u = rng();
    const y = top - u * u * 0.008 + (rng() - 0.5) * 0.0008;
    const z = visorZ(x) + 0.005 + (rng() - 0.5) * 0.001;
    const [nx, ny, nz] = normalize3(2 * fit.wrap * x, 0.12, 1);
    dots.push({ x, y, z, nx, ny, nz, part: PART_VISOR_FRAME });
  }

  // 250 along inner parallel brow bevel rail (architectural double-rail gap)
  for (let i = 0; i < 250; i++) {
    const x = (rng() * 2 - 1) * (W * 0.94);
    const y = visorTopEdge(x) - 0.012 + (rng() - 0.5) * 0.0008;
    const z = visorZ(x) + 0.0035 + (rng() - 0.5) * 0.0008;
    const [nx, ny, nz] = normalize3(2 * fit.wrap * x, 0.06, 1);
    dots.push({ x, y, z, nx, ny, nz, part: PART_VISOR_FRAME });
  }

  // 420 along the angular lower edge
  for (let i = 0; i < 420; i++) {
    const x = (rng() * 2 - 1) * W;
    const y = visorLowEdge(x) + (rng() - 0.5) * 0.0014;
    const z = visorZ(x) + 0.0028 + (rng() - 0.5) * 0.001;
    const [nx, ny, nz] = normalize3(2 * fit.wrap * x, -0.08, 1);
    dots.push({ x, y, z, nx, ny, nz, part: PART_VISOR_FRAME });
  }

  // 70 at each outer temple housing bracket (total 140)
  for (const side of [-1, 1]) {
    const endX = side * W;
    const low = visorLowEdge(endX);
    const top = visorTopEdge(endX);
    for (let i = 0; i < 70; i++) {
      const x = endX + (rng() - 0.5) * 0.0032;
      const y = low + rng() * (top - low);
      const z = visorZ(x) + 0.0038 + (rng() - 0.5) * 0.0012;
      const [nx, ny, nz] = normalize3(2 * fit.wrap * x, 0, 1);
      dots.push({ x, y, z, nx, ny, nz, part: PART_VISOR_FRAME });
    }
  }

  // 1,440 optical shield lens dots with fine horizontal optical micro-bands (part 4)
  const minLow = 0.289;
  const maxTop = 0.38;
  let lensCount = 0;
  let guard = 0;
  while (lensCount < 1440 && guard < 30000) {
    guard++;
    const x = (rng() * 2 - 1) * W;
    let y = minLow + rng() * (maxTop - minLow);
    if (lensCount % 3 === 0) {
      const band = Math.floor(rng() * 5);
      y = 0.302 + band * 0.0145 + (rng() - 0.5) * 0.0018;
    }
    if (y >= visorLowEdge(x) && y <= visorTopEdge(x)) {
      const z = visorZ(x) + (rng() - 0.5) * 0.0012;
      const [nx, ny, nz] = normalize3(2 * fit.wrap * x, 0, 1);
      dots.push({ x, y, z, nx, ny, nz, part: PART_VISOR_LENS });
      lensCount++;
    }
  }

  // 80 per side for sleek temple neural arms (total 160)
  for (const side of [-1, 1]) {
    const endX = side * W;
    const baseTop = visorTopEdge(endX);
    const baseZ = visorZ(endX);
    for (let i = 0; i < 80; i++) {
      const t = rng();
      const x = side * (W + 0.011 * t) + (rng() - 0.5) * 0.0018;
      const y = baseTop - 0.011 - 0.005 * t + (rng() - 0.5) * 0.0022;
      const z = baseZ - 0.135 * t + (rng() - 0.5) * 0.0018;
      const [nx, ny, nz] = normalize3(side * 0.9, 0, 0.4);
      dots.push({ x, y, z, nx, ny, nz, part: PART_VISOR_FRAME });
    }
  }

  return dots;
}

function pack3DCell(ix: number, iy: number, iz: number, regionFlag: number): number {
  return (((ix + 512) * 1024 + (iy + 512)) * 1024 + (iz + 512)) * 2 + regionFlag;
}

/**
 * Regional voxel thinning: uses a finer voxel grid (0.0175) in the portrait region
 * (face, hood folds, collar) and a slightly coarser grid (0.0265) across the lower
 * torso so facial features and hood edges stay sharp and dense.
 */
export function thinBustCandidates(
  bustCandidates: CandidatePoint[],
  neededCount: number,
  rng: () => number,
): DotPoint[] {
  if (neededCount <= 0 || bustCandidates.length === 0) return [];

  const cellCounts = new Map<number, number>();
  const candKeys = new Float64Array(bustCandidates.length);

  for (let i = 0; i < bustCandidates.length; i++) {
    const c = bustCandidates[i];
    const isPortrait = c.y >= -0.22 ? 1 : 0;
    const vSize = isPortrait ? VOXEL_SIZE_PORTRAIT : VOXEL_SIZE_TORSO;
    const key = pack3DCell(
      Math.floor(c.x / vSize),
      Math.floor(c.y / vSize),
      Math.floor(c.z / vSize),
      isPortrait,
    );
    candKeys[i] = key;
    cellCounts.set(key, (cellCounts.get(key) ?? 0) + 1);
  }

  const counts = Array.from(cellCounts.values());
  let maxCount = 0;
  for (let i = 0; i < counts.length; i++) {
    if (counts[i] > maxCount) maxCount = counts[i];
  }

  const target = VOXEL_HEADROOM * neededCount;
  let lo = 1;
  let hi = Math.max(1, maxCount);
  let cap = hi;

  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    let sum = 0;
    for (let i = 0; i < counts.length; i++) {
      sum += counts[i] < mid ? counts[i] : mid;
    }
    if (sum >= target) {
      cap = mid;
      hi = mid - 1;
    } else {
      lo = mid + 1;
    }
  }

  const keptSoFar = new Map<number, number>();
  const pool: DotPoint[] = [];

  for (let i = 0; i < bustCandidates.length; i++) {
    const key = candKeys[i];
    const seen = keptSoFar.get(key) ?? 0;
    if (seen < cap) {
      keptSoFar.set(key, seen + 1);
      const c = bustCandidates[i];
      pool.push({
        x: c.x,
        y: c.y,
        z: c.z,
        nx: c.nx,
        ny: c.ny,
        nz: c.nz,
        part: PART_BUST,
      });
    }
  }

  for (let i = pool.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    const tmp = pool[i];
    pool[i] = pool[j];
    pool[j] = tmp;
  }

  if (pool.length >= neededCount) {
    return pool.slice(0, neededCount);
  }

  const result = pool.slice();
  let idx = 0;
  while (result.length < neededCount && bustCandidates.length > 0) {
    const c = bustCandidates[idx % bustCandidates.length];
    result.push({
      x: c.x,
      y: c.y,
      z: c.z,
      nx: c.nx,
      ny: c.ny,
      nz: c.nz,
      part: PART_BUST,
    });
    idx++;
  }
  return result;
}

export function computeShadeAttributes(
  dots: DotPoint[],
  halfCandidates: CandidatePoint[],
): Float32Array {
  const n = dots.length;
  const shades = new Float32Array(n * 2);
  if (n === 0 || halfCandidates.length === 0) return shades;

  const R = SHADE_RADIUS;
  const R2 = R * R;

  const cellHeads = new Map<number, number>();
  const nextIndex = new Int32Array(halfCandidates.length);

  for (let i = 0; i < halfCandidates.length; i++) {
    const c = halfCandidates[i];
    const key = pack3DCell(
      Math.floor(c.x / R),
      Math.floor(c.y / R),
      Math.floor(c.z / R),
      0,
    );
    const prevHead = cellHeads.get(key);
    nextIndex[i] = prevHead === undefined ? -1 : prevHead;
    cellHeads.set(key, i);
  }

  const rawRidges = new Float32Array(n);
  const absRidges = new Float32Array(n);
  const counts = new Int32Array(n);
  const sortedCounts = new Int32Array(n);

  for (let i = 0; i < n; i++) {
    const d = dots[i];
    const cx = Math.floor(d.x / R);
    const cy = Math.floor(d.y / R);
    const cz = Math.floor(d.z / R);

    let sumDx = 0;
    let sumDy = 0;
    let sumDz = 0;
    let count = 0;

    for (let ox = -1; ox <= 1; ox++) {
      for (let oy = -1; oy <= 1; oy++) {
        for (let oz = -1; oz <= 1; oz++) {
          let idx = cellHeads.get(pack3DCell(cx + ox, cy + oy, cz + oz, 0));
          while (idx !== undefined && idx !== -1) {
            const c = halfCandidates[idx];
            const dx = c.x - d.x;
            const dy = c.y - d.y;
            const dz = c.z - d.z;
            if (dx * dx + dy * dy + dz * dz < R2) {
              sumDx += dx;
              sumDy += dy;
              sumDz += dz;
              count++;
            }
            idx = nextIndex[idx];
          }
        }
      }
    }

    counts[i] = count;
    sortedCounts[i] = count;
    if (count > 0) {
      const avgDx = sumDx / count;
      const avgDy = sumDy / count;
      const avgDz = sumDz / count;
      const ridge = -(avgDx * d.nx + avgDy * d.ny + avgDz * d.nz) / R;
      rawRidges[i] = ridge;
      absRidges[i] = Math.abs(ridge);
    } else {
      rawRidges[i] = 0;
      absRidges[i] = 0;
    }
  }

  absRidges.sort();
  sortedCounts.sort();

  const p90Index = Math.min(n - 1, Math.floor(n * 0.9));
  const p90 = absRidges[p90Index] || 1;
  const medianCount = sortedCounts[n >> 1] || 1;
  const thinDenom = 0.55 * medianCount;

  for (let i = 0; i < n; i++) {
    const ridgeNorm = Math.max(-1, Math.min(1, rawRidges[i] / p90));
    const thinNorm = Math.max(0, Math.min(1, 1 - counts[i] / thinDenom));
    shades[i * 2] = ridgeNorm;
    shades[i * 2 + 1] = thinNorm;
  }

  return shades;
}

export function toWorldSpace(x: number, y: number, z: number): [number, number, number] {
  return [x * WORLD_SCALE, y * WORLD_SCALE + WORLD_Y_OFFSET, z * WORLD_SCALE];
}

export function buildBustPointData(
  candidates: CandidatePoint[],
  rng: () => number = Math.random,
): BustPointData {
  const heightMap = buildFaceHeightMap(candidates);
  const fit = fitVisorCurve(heightMap);
  const visorDots = generateVisorDots(fit, rng);

  const circuitCandidates: CandidatePoint[] = [];
  const bustCandidates: CandidatePoint[] = [];

  for (let i = 0; i < candidates.length; i++) {
    const c = candidates[i];
    if (isCircuitryCandidate(c.x, c.y, c.z, c.nz)) {
      circuitCandidates.push(c);
    } else {
      bustCandidates.push(c);
    }
  }

  // Keep up to 2,200 crisp circuitry dots lifted slightly along surface normal
  const maxCircuit = Math.min(2200, Math.floor(circuitCandidates.length * 0.85));
  const circuitDots: DotPoint[] = new Array(maxCircuit);
  for (let i = 0; i < maxCircuit; i++) {
    const c = circuitCandidates[i];
    circuitDots[i] = {
      x: c.x + c.nx * 0.003,
      y: c.y + c.ny * 0.003,
      z: c.z + c.nz * 0.003,
      nx: c.nx,
      ny: c.ny,
      nz: c.nz,
      part: PART_CIRCUIT,
    };
  }

  const bustNeeded = Math.max(0, TOTAL_DOTS - visorDots.length - circuitDots.length);
  const bustDots = thinBustCandidates(bustCandidates, bustNeeded, rng);

  const allDots: DotPoint[] = [...bustDots, ...circuitDots, ...visorDots].slice(
    0,
    TOTAL_DOTS,
  );
  const halfCandidates = candidates.slice(0, candidates.length >> 1);
  const shades = computeShadeAttributes(allDots, halfCandidates);

  const count = allDots.length;
  const positions = new Float32Array(count * 3);
  const normals = new Float32Array(count * 3);
  const parts = new Float32Array(count);
  const rands = new Float32Array(count);

  let glintMinX = Infinity;
  let glintMaxX = -Infinity;

  for (let i = 0; i < count; i++) {
    const d = allDots[i];
    const [wx, wy, wz] = toWorldSpace(d.x, d.y, d.z);
    positions[i * 3] = wx;
    positions[i * 3 + 1] = wy;
    positions[i * 3 + 2] = wz;

    normals[i * 3] = d.nx;
    normals[i * 3 + 1] = d.ny;
    normals[i * 3 + 2] = d.nz;

    parts[i] = d.part;
    rands[i] = rng();

    if (d.part > 1.5) {
      if (wx < glintMinX) glintMinX = wx;
      if (wx > glintMaxX) glintMaxX = wx;
    }
  }

  if (!Number.isFinite(glintMinX)) {
    glintMinX = -0.8;
    glintMaxX = 0.8;
  }

  return {
    count,
    positions,
    normals,
    parts,
    shades,
    rands,
    glintMinX,
    glintMaxX,
  };
}
