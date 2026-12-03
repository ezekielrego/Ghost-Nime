import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshSurfaceSampler } from 'three/addons/math/MeshSurfaceSampler.js';
import {
  BustPointData,
  CANDIDATE_COUNT,
  CandidatePoint,
  buildBustPointData,
} from './pointCloud';

export const BUST_MODEL_URL = '/models/ghost.glb';

const FALLBACK_TOTAL_BYTES = 1_050_000;

export async function fetchAndBuildBust(
  onProgress: (progress: number) => void,
  signal?: AbortSignal,
): Promise<BustPointData> {
  const response = await fetch(BUST_MODEL_URL, { signal });
  if (!response.ok) {
    throw new Error(`Failed to fetch model (${response.status})`);
  }

  const contentLengthHeader = response.headers.get('content-length');
  const contentLength = contentLengthHeader ? Number(contentLengthHeader) : 0;

  let buffer: ArrayBuffer;

  if (response.body) {
    const reader = response.body.getReader();
    const chunks: Uint8Array[] = [];
    let received = 0;

    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (value) {
        chunks.push(value);
        received += value.byteLength;
        const progress =
          contentLength > 0
            ? Math.min(1, received / contentLength)
            : Math.min(0.95, received / FALLBACK_TOTAL_BYTES);
        onProgress(progress);
      }
    }

    const merged = new Uint8Array(received);
    let offset = 0;
    for (let i = 0; i < chunks.length; i++) {
      merged.set(chunks[i], offset);
      offset += chunks[i].byteLength;
    }
    buffer = merged.buffer;
  } else {
    buffer = await response.arrayBuffer();
    onProgress(0.95);
  }

  if (signal?.aborted) {
    throw new DOMException('Aborted', 'AbortError');
  }

  const gltfLoader = new GLTFLoader();
  const gltf = await new Promise<{ scene: THREE.Group }>((resolve, reject) => {
    gltfLoader.parse(
      buffer,
      '',
      (result) => resolve(result),
      (err) => reject(err instanceof Error ? err : new Error(String(err))),
    );
  });

  gltf.scene.updateMatrixWorld(true);

  let firstMesh: THREE.Mesh | null = null;
  gltf.scene.traverse((obj) => {
    if (!firstMesh && (obj as THREE.Mesh).isMesh) {
      firstMesh = obj as THREE.Mesh;
    }
  });

  if (!firstMesh) {
    throw new Error('No mesh found in bust model');
  }

  const sourceMesh = firstMesh as THREE.Mesh;
  const clonedGeo = sourceMesh.geometry.clone();
  clonedGeo.applyMatrix4(sourceMesh.matrixWorld);
  if (!clonedGeo.getAttribute('normal')) {
    clonedGeo.computeVertexNormals();
  }

  const samplerMesh = new THREE.Mesh(clonedGeo);
  const sampler = new MeshSurfaceSampler(samplerMesh).build();

  const pos = new THREE.Vector3();
  const norm = new THREE.Vector3();
  const candidates: CandidatePoint[] = new Array(CANDIDATE_COUNT);

  for (let i = 0; i < CANDIDATE_COUNT; i++) {
    sampler.sample(pos, norm);
    candidates[i] = {
      x: pos.x,
      y: pos.y,
      z: pos.z,
      nx: norm.x,
      ny: norm.y,
      nz: norm.z,
    };
  }

  clonedGeo.dispose();

  return buildBustPointData(candidates);
}
