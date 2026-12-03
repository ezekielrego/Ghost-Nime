export const CAMERA_FOV_DEG = 30;
export const CAMERA_TARGET_Y = -0.15;
export const TAN_HALF_FOV = Math.tan(((CAMERA_FOV_DEG / 2) * Math.PI) / 180);
export const LIGHT_PLANE_Z = 2.6;
export const RING_PIXEL_RADIUS = 92;

export const ASSEMBLE_DURATION = 2.6;
export const READY_THRESHOLD = 0.55;
export const SHINE_START = 2.34;
export const SHINE_DURATION = 2.2;
export const GLINT_START = 4.6;
export const GLINT_PERIOD = 4.2;
export const GLINT_DURATION = 0.9;

export interface CameraMetrics {
  distance: number;
  ringRadius: number;
  ringCenter: [number, number, number];
}

export function computeCameraMetrics(width: number, height: number): CameraMetrics {
  const safeW = Math.max(1, width);
  const safeH = Math.max(1, height);
  const aspect = safeW / safeH;

  const distance = Math.max(2.35 / TAN_HALF_FOV, 1.7 / (TAN_HALF_FOV * aspect));
  const pixelWorldSize = (2 * distance * TAN_HALF_FOV) / safeH;
  const ringRadius = RING_PIXEL_RADIUS * pixelWorldSize;

  return {
    distance,
    ringRadius,
    ringCenter: [0, CAMERA_TARGET_Y, 0],
  };
}

export function rayPlaneTarget(
  ndcX: number,
  ndcY: number,
  width: number,
  height: number,
  cameraDistance: number,
): [number, number, number] {
  const aspect = Math.max(1, width) / Math.max(1, height);
  const dz = Math.max(0.1, cameraDistance - LIGHT_PLANE_Z);
  const halfH = dz * TAN_HALF_FOV;
  const halfW = halfH * aspect;
  return [ndcX * halfW, CAMERA_TARGET_Y + ndcY * halfH, LIGHT_PLANE_Z];
}

export function expEaseFactor(dt: number, rate: number): number {
  return 1 - Math.exp(-dt * rate);
}

export function dampValue(current: number, target: number, dt: number, rate: number): number {
  return current + (target - current) * expEaseFactor(dt, rate);
}

export function computeAssemble(t: number, reducedMotion: boolean): number {
  if (reducedMotion) return 1;
  return Math.max(0, Math.min(1, t / ASSEMBLE_DURATION));
}

export function computeShine(t: number, reducedMotion: boolean): number {
  if (reducedMotion) return 99;
  if (t < SHINE_START || t > SHINE_START + SHINE_DURATION) return 99;
  const s = (t - SHINE_START) / SHINE_DURATION;
  const eased = 1 - (1 - s) * (1 - s);
  return 2.8 - eased * 7.4;
}

export function computeGlint(
  t: number,
  glintMinX: number,
  glintMaxX: number,
  reducedMotion: boolean,
): number {
  if (reducedMotion || t < GLINT_START) return -9;
  const cycle = (t - GLINT_START) % GLINT_PERIOD;
  if (cycle > GLINT_DURATION) return -9;
  const p = cycle / GLINT_DURATION;
  const startX = glintMinX - 0.15;
  const endX = glintMaxX + 0.15;
  return startX + (endX - startX) * p;
}

export const HEAD_TRACK_RATE = 16;
export const IDLE_HEAD_RATE = 2.5;
export const IDLE_LIGHT_RATE = 5;

export function computePointerHeadTarget(ndcX: number, ndcY: number): [number, number] {
  return [0.52 * ndcX, 0.2 * ndcY];
}

export function computeIdleLightTarget(t: number): [number, number, number] {
  return [1.9 * Math.sin(0.45 * t), 0.5 + 0.8 * Math.cos(0.33 * t), LIGHT_PLANE_Z];
}

export function computeIdleHeadTarget(t: number): [number, number] {
  return [0.35 * Math.sin(0.45 * t), 0.12 * Math.cos(0.33 * t)];
}
