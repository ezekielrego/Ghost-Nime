import * as THREE from 'three';
import { BustPointData } from './pointCloud';
import {
  BUST_FRAGMENT_SHADER,
  BUST_VERTEX_SHADER,
  DUST_FRAGMENT_SHADER,
  DUST_VERTEX_SHADER,
  LIGHT_FRAGMENT_SHADER,
  LIGHT_VERTEX_SHADER,
} from './shaders';
import {
  CAMERA_FOV_DEG,
  CAMERA_TARGET_Y,
  HEAD_TRACK_RATE,
  IDLE_HEAD_RATE,
  IDLE_LIGHT_RATE,
  READY_THRESHOLD,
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

const DUST_COUNT = 900;

function detectSoftwareGl(): boolean {
  try {
    const canvas = document.createElement('canvas');
    const gl = canvas.getContext('webgl2') || canvas.getContext('webgl');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param) ?? '');
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return false;
  }
}

export interface StageEngineOptions {
  container: HTMLElement;
  bustData: BustPointData;
  reducedMotion: boolean;
  onReady: () => void;
}

export function startStageEngine({
  container,
  bustData,
  reducedMotion,
  onReady,
}: StageEngineOptions): () => void {
  const isSoftwareGl = detectSoftwareGl();
  let dpr = isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2);

  const renderer = new THREE.WebGLRenderer({
    antialias: false,
    powerPreference: 'high-performance',
  });
  renderer.setPixelRatio(dpr);
  renderer.setClearColor(0x07090d, 1);

  const canvas = renderer.domElement;
  canvas.style.width = '100%';
  canvas.style.height = '100%';
  canvas.style.display = 'block';
  container.appendChild(canvas);

  const scene = new THREE.Scene();

  let viewWidth = container.clientWidth || window.innerWidth;
  let viewHeight = container.clientHeight || window.innerHeight;
  let metrics = computeCameraMetrics(viewWidth, viewHeight);

  const camera = new THREE.PerspectiveCamera(
    CAMERA_FOV_DEG,
    viewWidth / Math.max(1, viewHeight),
    0.1,
    100,
  );
  camera.position.set(0, CAMERA_TARGET_Y, metrics.distance);
  camera.lookAt(0, CAMERA_TARGET_Y, 0);
  renderer.setSize(viewWidth, viewHeight, false);

  // 1. Bust points
  const bustGeometry = new THREE.BufferGeometry();
  bustGeometry.setAttribute(
    'position',
    new THREE.BufferAttribute(bustData.positions, 3),
  );
  bustGeometry.setAttribute(
    'aNormal',
    new THREE.BufferAttribute(bustData.normals, 3),
  );
  bustGeometry.setAttribute(
    'aPart',
    new THREE.BufferAttribute(bustData.parts, 1),
  );
  bustGeometry.setAttribute(
    'aShade',
    new THREE.BufferAttribute(bustData.shades, 2),
  );
  bustGeometry.setAttribute(
    'aRand',
    new THREE.BufferAttribute(bustData.rands, 1),
  );

  const initialLight = new THREE.Vector3(-1.4, 1.2, 1.6);

  const bustMaterial = new THREE.ShaderMaterial({
    vertexShader: BUST_VERTEX_SHADER,
    fragmentShader: BUST_FRAGMENT_SHADER,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    uniforms: {
      uTime: { value: 0 },
      uAssemble: { value: reducedMotion ? 1 : 0 },
      uSize: { value: 23 * dpr },
      uGlint: { value: -9 },
      uShine: { value: 99 },
      uHead: { value: new THREE.Vector2(0, 0) },
      uLight: { value: initialLight.clone() },
      uRingCenter: {
        value: new THREE.Vector3(
          metrics.ringCenter[0],
          metrics.ringCenter[1],
          metrics.ringCenter[2],
        ),
      },
      uRingRadius: { value: metrics.ringRadius },
      uInk: { value: new THREE.Color('#a8b8c8') },
      uBlue: { value: new THREE.Color('#ff6b00') },
      uCream: { value: new THREE.Color('#ffb366') },
    },
  });

  const bustPoints = new THREE.Points(bustGeometry, bustMaterial);
  bustPoints.frustumCulled = false;
  scene.add(bustPoints);

  // 2. Cursor light sprite (1 point)
  const lightGeometry = new THREE.BufferGeometry();
  lightGeometry.setAttribute(
    'position',
    new THREE.BufferAttribute(new Float32Array([0, 0, 0]), 3),
  );
  const lightMaterial = new THREE.ShaderMaterial({
    vertexShader: LIGHT_VERTEX_SHADER,
    fragmentShader: LIGHT_FRAGMENT_SHADER,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    uniforms: {
      uSize: { value: 240 * dpr },
      uOn: { value: reducedMotion ? 1 : 0 },
    },
  });
  const lightPoints = new THREE.Points(lightGeometry, lightMaterial);
  lightPoints.frustumCulled = false;
  lightPoints.position.copy(initialLight);
  scene.add(lightPoints);

  // 3. Dust (900 points)
  const dustPositions = new Float32Array(DUST_COUNT * 3);
  const dustRands = new Float32Array(DUST_COUNT);
  for (let i = 0; i < DUST_COUNT; i++) {
    dustPositions[i * 3] = Math.random() * 18 - 9;
    dustPositions[i * 3 + 1] = Math.random() * 12 - 6;
    dustPositions[i * 3 + 2] = Math.random() * 8 - 6;
    dustRands[i] = Math.random();
  }
  const dustGeometry = new THREE.BufferGeometry();
  dustGeometry.setAttribute(
    'position',
    new THREE.BufferAttribute(dustPositions, 3),
  );
  dustGeometry.setAttribute(
    'aRand',
    new THREE.BufferAttribute(dustRands, 1),
  );
  const dustMaterial = new THREE.ShaderMaterial({
    vertexShader: DUST_VERTEX_SHADER,
    fragmentShader: DUST_FRAGMENT_SHADER,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    uniforms: {
      uTime: { value: 0 },
      uSize: { value: 22 * dpr },
      uOn: { value: reducedMotion ? 1 : 0 },
      uInk: { value: new THREE.Color('#a8b8c8') },
    },
  });
  const dustPoints = new THREE.Points(dustGeometry, dustMaterial);
  dustPoints.frustumCulled = false;
  scene.add(dustPoints);

  if (!isSoftwareGl) {
    renderer.compile(scene, camera);
  }

  // Interaction state
  let hasPointer = false;
  let isTouch = false;
  let lastPointerMs = 0;
  let ndcX = 0;
  let ndcY = 0;

  let lightX = initialLight.x;
  let lightY = initialLight.y;
  let lightZ = initialLight.z;
  let headX = 0;
  let headY = 0;
  let lightOn = reducedMotion ? 1 : 0;
  let dustOn = reducedMotion ? 1 : 0;

  let elapsed = 0;
  let prevMs = performance.now();
  let readyFired = false;
  let disposed = false;
  let rafId = 0;
  let timerId = 0;

  if (reducedMotion) {
    readyFired = true;
    onReady();
  }

  const handleResize = () => {
    if (disposed) return;
    viewWidth = container.clientWidth || window.innerWidth;
    viewHeight = container.clientHeight || window.innerHeight;
    dpr = isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2);

    metrics = computeCameraMetrics(viewWidth, viewHeight);
    camera.aspect = viewWidth / Math.max(1, viewHeight);
    camera.position.set(0, CAMERA_TARGET_Y, metrics.distance);
    camera.lookAt(0, CAMERA_TARGET_Y, 0);
    camera.updateProjectionMatrix();

    renderer.setPixelRatio(dpr);
    renderer.setSize(viewWidth, viewHeight, false);

    bustMaterial.uniforms.uSize.value = 23 * dpr;
    bustMaterial.uniforms.uRingCenter.value.set(
      metrics.ringCenter[0],
      metrics.ringCenter[1],
      metrics.ringCenter[2],
    );
    bustMaterial.uniforms.uRingRadius.value = metrics.ringRadius;
    lightMaterial.uniforms.uSize.value = 240 * dpr;
    dustMaterial.uniforms.uSize.value = 22 * dpr;
  };

  const handlePointer = (e: PointerEvent) => {
    const w = Math.max(1, viewWidth);
    const h = Math.max(1, viewHeight);
    ndcX = (e.clientX / w) * 2 - 1;
    ndcY = -((e.clientY / h) * 2 - 1);
    hasPointer = true;
    isTouch = e.pointerType === 'touch';
    lastPointerMs = performance.now();
  };

  const handlePointerLeave = () => {
    hasPointer = false;
  };

  window.addEventListener('resize', handleResize);
  window.addEventListener('pointermove', handlePointer, { passive: true });
  window.addEventListener('pointerdown', handlePointer, { passive: true });
  document.documentElement.addEventListener('pointerleave', handlePointerLeave);
  window.addEventListener('blur', handlePointerLeave);

  function afterDraw(cb: () => void) {
    const gl = renderer.getContext() as WebGL2RenderingContext;
    if (typeof gl.fenceSync === 'function') {
      const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      gl.flush();
      const poll = () => {
        if (disposed) {
          if (sync) gl.deleteSync(sync);
          return;
        }
        const state = sync ? gl.getSyncParameter(sync, gl.SYNC_STATUS) : gl.SIGNALED;
        if (state === gl.UNSIGNALED) {
          timerId = window.setTimeout(poll, 5);
        } else {
          if (sync) gl.deleteSync(sync);
          timerId = window.setTimeout(cb, 80);
        }
      };
      timerId = window.setTimeout(poll, 5);
    } else {
      timerId = window.setTimeout(cb, 80);
    }
  }

  function tick() {
    if (disposed) return;

    const now = performance.now();
    const rawDt = Math.max(0, (now - prevMs) / 1000);
    prevMs = now;
    const dt = Math.min(rawDt, 0.05);
    const trackDt = Math.min(rawDt, 0.25);

    if (!reducedMotion) {
      elapsed += dt;
    }

    const assemble = computeAssemble(elapsed, reducedMotion);
    if (!readyFired && assemble > READY_THRESHOLD) {
      readyFired = true;
      onReady();
    }

    const shine = computeShine(elapsed, reducedMotion);
    const glint = computeGlint(
      elapsed,
      bustData.glintMinX,
      bustData.glintMaxX,
      reducedMotion,
    );

    if (reducedMotion) {
      lightOn = 1;
      dustOn = 1;
    } else {
      lightOn = dampValue(lightOn, Math.min(1, 1.6 * assemble), trackDt, 8);
      dustOn = dampValue(dustOn, 1, trackDt, 0.8);
    }

    const pointerActive =
      hasPointer && (!isTouch || now - lastPointerMs <= 1500);

    if (pointerActive) {
      const [tx, ty, tz] = rayPlaneTarget(
        ndcX,
        ndcY,
        viewWidth,
        viewHeight,
        metrics.distance,
      );
      const [thx, thy] = computePointerHeadTarget(ndcX, ndcY);

      if (reducedMotion) {
        lightX = tx;
        lightY = ty;
        lightZ = tz;
      } else if (isTouch) {
        lightX = dampValue(lightX, tx, trackDt, 24);
        lightY = dampValue(lightY, ty, trackDt, 24);
        lightZ = dampValue(lightZ, tz, trackDt, 24);
        headX = dampValue(headX, thx, trackDt, HEAD_TRACK_RATE);
        headY = dampValue(headY, thy, trackDt, HEAD_TRACK_RATE);
      } else {
        // Desktop mouse light stays locked 1:1 to cursor with zero drag
        lightX = tx;
        lightY = ty;
        lightZ = tz;
        headX = dampValue(headX, thx, trackDt, HEAD_TRACK_RATE);
        headY = dampValue(headY, thy, trackDt, HEAD_TRACK_RATE);
      }
    } else if (!reducedMotion) {
      const [ix, iy, iz] = computeIdleLightTarget(elapsed);
      const [hx, hy] = computeIdleHeadTarget(elapsed);
      lightX = dampValue(lightX, ix, trackDt, IDLE_LIGHT_RATE);
      lightY = dampValue(lightY, iy, trackDt, IDLE_LIGHT_RATE);
      lightZ = dampValue(lightZ, iz, trackDt, IDLE_LIGHT_RATE);
      headX = dampValue(headX, hx, trackDt, IDLE_HEAD_RATE);
      headY = dampValue(headY, hy, trackDt, IDLE_HEAD_RATE);
    }

    bustMaterial.uniforms.uTime.value = reducedMotion ? 0 : elapsed;
    bustMaterial.uniforms.uAssemble.value = assemble;
    bustMaterial.uniforms.uShine.value = shine;
    bustMaterial.uniforms.uGlint.value = glint;
    bustMaterial.uniforms.uHead.value.set(headX, -headY);
    bustMaterial.uniforms.uLight.value.set(lightX, lightY, lightZ);

    lightMaterial.uniforms.uOn.value = lightOn;
    lightPoints.position.set(lightX, lightY, lightZ);

    dustMaterial.uniforms.uTime.value = reducedMotion ? 0 : elapsed;
    dustMaterial.uniforms.uOn.value = dustOn;

    renderer.render(scene, camera);

    if (isSoftwareGl) {
      afterDraw(tick);
    } else {
      rafId = requestAnimationFrame(tick);
    }
  }

  tick();

  return () => {
    disposed = true;
    cancelAnimationFrame(rafId);
    window.clearTimeout(timerId);
    window.removeEventListener('resize', handleResize);
    window.removeEventListener('pointermove', handlePointer);
    window.removeEventListener('pointerdown', handlePointer);
    document.documentElement.removeEventListener('pointerleave', handlePointerLeave);
    window.removeEventListener('blur', handlePointerLeave);

    bustGeometry.dispose();
    bustMaterial.dispose();
    lightGeometry.dispose();
    lightMaterial.dispose();
    dustGeometry.dispose();
    dustMaterial.dispose();
    renderer.dispose();
    if (canvas.parentNode === container) {
      container.removeChild(canvas);
    }
  };
}
