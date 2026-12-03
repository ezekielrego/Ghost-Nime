import fs from 'node:fs';
import path from 'node:path';
import * as THREE from 'three';
import { GLTFExporter } from 'three/addons/exporters/GLTFExporter.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

if (typeof globalThis.FileReader === 'undefined') {
  class NodeFileReader {
    result: ArrayBuffer | string | null = null;
    onloadend: (() => void) | null = null;
    onload: (() => void) | null = null;
    onerror: ((err: unknown) => void) | null = null;

    readAsArrayBuffer(blob: Blob) {
      blob
        .arrayBuffer()
        .then((buf) => {
          this.result = buf;
          this.onload?.();
          this.onloadend?.();
        })
        .catch((err) => {
          this.onerror?.(err);
        });
    }

    readAsDataURL(blob: Blob) {
      blob
        .arrayBuffer()
        .then((buf) => {
          const b64 = Buffer.from(buf).toString('base64');
          this.result = `data:${blob.type || 'application/octet-stream'};base64,${b64}`;
          this.onload?.();
          this.onloadend?.();
        })
        .catch((err) => {
          this.onerror?.(err);
        });
    }
  }
  (globalThis as unknown as { FileReader: typeof NodeFileReader }).FileReader =
    NodeFileReader;
}

function buildParametricSurface(
  uSegs: number,
  vSegs: number,
  evalPoint: (u: number, v: number) => [number, number, number],
  flipWinding = false,
): THREE.BufferGeometry {
  const cols = uSegs + 1;
  const rows = vSegs + 1;
  const positions = new Float32Array(cols * rows * 3);
  const indices: number[] = [];

  for (let j = 0; j < rows; j++) {
    const v = j / vSegs;
    for (let i = 0; i < cols; i++) {
      const u = i / uSegs;
      const [x, y, z] = evalPoint(u, v);
      const idx = (j * cols + i) * 3;
      positions[idx] = x;
      positions[idx + 1] = y;
      positions[idx + 2] = z;
    }
  }

  for (let j = 0; j < vSegs; j++) {
    for (let i = 0; i < uSegs; i++) {
      const a = j * cols + i;
      const b = a + 1;
      const c = a + cols;
      const d = c + 1;
      if (flipWinding) {
        indices.push(a, b, c);
        indices.push(b, d, c);
      } else {
        indices.push(a, c, b);
        indices.push(b, c, d);
      }
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

/**
 * 1. Sculpted Classical Human Face, Jawline & Recessed Neck
 */
function createFaceAndNeck(): THREE.BufferGeometry {
  const face = buildParametricSurface(88, 80, (u, v) => {
    const theta = (u - 0.5) * Math.PI * 1.15;
    const sinT = Math.sin(theta);
    const cosT = Math.cos(theta);
    const front = Math.max(0, cosT);
    const absSin = Math.abs(sinT);

    // y: 0.455 (forehead under hood brow) down to 0.115 (chin)
    let y = 0.455 - v * 0.34;

    const lowerT = smoothstep(0.28, 1.0, v);
    const chinT = smoothstep(0.76, 1.0, v);
    const jawHold = smoothstep(0.26, 0.85, absSin);

    const rx =
      0.186 * (1 - lowerT * (0.21 - 0.11 * jawHold)) * (1 - chinT * 0.3);
    const rz = 0.208 * (1 - lowerT * 0.16) * (1 - chinT * 0.14);

    let x = rx * sinT;
    let z = 0.032 + rz * cosT;

    // Brow ridge & supraorbital arch
    const browY = Math.exp(-Math.pow((y - 0.392) / 0.03, 2));
    const browX = Math.exp(-Math.pow(sinT / 0.65, 2));
    z += front * browY * browX * 0.017;

    // Smooth orbital hollows beneath brow
    const eyeY = Math.exp(-Math.pow((y - 0.34) / 0.028, 2));
    const eyeX = Math.exp(-Math.pow((absSin - 0.34) / 0.18, 2));
    z -= front * eyeY * eyeX * 0.016;

    // Sculpted human nose bridge, tip & subtle alar base
    const noseTip = Math.exp(-Math.pow((y - 0.242) / 0.024, 2)) * 0.048;
    const noseBridge = Math.exp(-Math.pow((y - 0.308) / 0.048, 2)) * 0.029;
    const noseW = Math.exp(-Math.pow(sinT / 0.135, 2));
    const alarWing =
      Math.exp(-Math.pow((y - 0.238) / 0.017, 2)) *
      Math.exp(-Math.pow((absSin - 0.14) / 0.055, 2)) *
      0.016;
    z += front * ((noseTip + noseBridge) * noseW + alarWing);

    // Zygomatic cheekbones + hollow cheek planes below
    const cheekY = Math.exp(-Math.pow((y - 0.28) / 0.042, 2));
    const cheekX = Math.exp(-Math.pow((absSin - 0.54) / 0.25, 2));
    z += front * cheekY * cheekX * 0.026;
    x += Math.sign(sinT) * cheekY * cheekX * 0.011;

    const cheekHollowY = Math.exp(-Math.pow((y - 0.218) / 0.036, 2));
    const cheekHollowX = Math.exp(-Math.pow((absSin - 0.48) / 0.2, 2));
    z -= front * cheekHollowY * cheekHollowX * 0.01;

    // Smooth sculptural mouth/lip mound (featureless, clay-like)
    const upperLipY = Math.exp(-Math.pow((y - 0.198) / 0.016, 2));
    const lowerLipY = Math.exp(-Math.pow((y - 0.175) / 0.015, 2));
    const lipX = Math.exp(-Math.pow(sinT / 0.26, 2));
    z += front * (upperLipY * 0.016 + lowerLipY * 0.014) * lipX;

    // Mental crease & defined human chin
    const labioY = Math.exp(-Math.pow((y - 0.156) / 0.013, 2));
    z -= front * labioY * lipX * 0.008;

    const chinY = Math.exp(-Math.pow((y - 0.13) / 0.025, 2));
    const chinX = Math.exp(-Math.pow(sinT / 0.28, 2));
    z += front * chinY * chinX * 0.032;

    // Crisp jawline edge ridge & under-chin undercut
    if (v > 0.87) {
      const tuck = (v - 0.87) / 0.13;
      z -= front * tuck * 0.068;
      y -= front * tuck * 0.012;
    }

    return [x, y, z];
  });

  // Natural anatomical human neck + inner neoprene gaiter ring
  const neck = buildParametricSurface(64, 32, (u, v) => {
    const theta = u * Math.PI * 2;
    const sinT = Math.sin(theta);
    const cosT = Math.cos(theta);
    const front = Math.max(0, cosT);
    const absSin = Math.abs(sinT);

    const y = 0.17 - v * 0.365;
    const trapFlare = smoothstep(0.42, 1.0, v);
    const rx = 0.132 + trapFlare * 0.072;
    const rz = 0.128 + trapFlare * 0.044;

    const zCenter = THREE.MathUtils.lerp(0.016, -0.008, v);
    const tendonX = 0.26 + (1 - v) * 0.3;
    const tendon = Math.exp(-Math.pow((absSin - tendonX) / 0.17, 2));
    const zTendon = front * tendon * Math.sin(v * Math.PI) * 0.011;

    // Subtle neck gaiter ridge near lower neck
    const gaiterRidge = Math.exp(-Math.pow((v - 0.56) / 0.065, 2)) * 0.008;

    return [
      (rx + gaiterRidge) * sinT,
      y,
      zCenter + (rz + gaiterRidge) * cosT + zTendon,
    ];
  });

  return mergeGeometries([face, neck], false);
}

/**
 * 2. Multi-Panel Oversized Tactical Hood with asymmetric heavyweight fabric drape
 */
function createTacticalHood(): THREE.BufferGeometry {
  const hood = buildParametricSurface(
    120,
    104,
    (u, v) => {
      const ang = (u - 0.5) * Math.PI * 1.16;
      const sinA = Math.sin(ang);
      const cosA = Math.cos(ang);
      const absSin = Math.abs(sinA);
      const topBrow = Math.max(0, cosA);

      // Subtle organic asymmetry in front lip & drape
      const asym = Math.sin(u * Math.PI * 3.0 + 0.65) * 0.008;
      const sideTuck = smoothstep(0.55, 1.0, absSin);

      const rimX =
        sinA * (0.218 + 0.014 * Math.sin(absSin * Math.PI) - sideTuck * 0.028) +
        asym * 0.5;
      const rimY =
        0.215 + cosA * 0.235 - smoothstep(0.7, 1.0, absSin) * 0.02 + asym * 0.4;
      const rimZ =
        0.168 + topBrow * 0.115 - sideTuck * 0.045;

      const backX = sinA * (0.194 - sideTuck * 0.022);
      const backY = -0.145 + topBrow * 0.025;
      const backZ = -0.25 + absSin * 0.175;

      if (v < 0.095) {
        // Double-layered beveled front hood cuff
        const t = v / 0.095;
        const innerTuck = (1 - t) * 0.046;
        const lipBead = Math.sin(t * Math.PI) * 0.005;
        return [
          rimX * (1 - (1 - t) * 0.06) + sinA * lipBead,
          rimY + (1 - t) * 0.014 * topBrow,
          rimZ - innerTuck + lipBead,
        ];
      }

      const s = (v - 0.095) / 0.905;
      const crownArch = Math.sin(Math.pow(s, 0.78) * Math.PI);
      const drop = Math.pow(s, 1.45);

      const baseX =
        THREE.MathUtils.lerp(rimX, backX, s) + sinA * crownArch * 0.072;
      const baseY =
        THREE.MathUtils.lerp(rimY, backY, drop) +
        crownArch * (0.155 + 0.08 * topBrow);
      const baseZ =
        THREE.MathUtils.lerp(rimZ, backZ, Math.pow(s, 0.85)) -
        crownArch * 0.025 * absSin;

      // Multi-frequency asymmetric fabric folds & pleats
      const foldEnv =
        Math.sin(s * Math.PI) * (0.35 + 0.65 * smoothstep(0.08, 0.5, absSin));
      const fold1 = Math.sin(u * Math.PI * 10 + s * 5.2 + 0.4) * 0.016;
      const fold2 = Math.cos(u * Math.PI * 19 - s * 7.2 - 0.3) * 0.008;
      const sideDrape =
        smoothstep(0.28, 0.88, absSin) *
        Math.sin(s * Math.PI * 4.6 + Math.sign(sinA) * 0.8 + 0.3) *
        0.015;
      const bunchedCowl =
        smoothstep(0.58, 0.98, s) *
        Math.sin(s * Math.PI * 6.0 + u * 8.0 + 0.5) *
        0.015;

      // 3-panel dorsal tactical hood seams (center + twin parallel stitch ridges)
      const centerSeam =
        Math.exp(-Math.pow((u - 0.5) / 0.022, 2)) * Math.sin(s * Math.PI) * 0.012;
      const sidePanelSeam =
        (Math.exp(-Math.pow((u - 0.35) / 0.018, 2)) +
          Math.exp(-Math.pow((u - 0.65) / 0.018, 2))) *
        Math.sin(s * Math.PI) *
        0.01;
      const crossSeam = Math.exp(-Math.pow((s - 0.34) / 0.018, 2)) * 0.011;

      const radial =
        (fold1 + fold2) * foldEnv +
        sideDrape +
        bunchedCowl +
        centerSeam +
        sidePanelSeam +
        crossSeam;

      return [
        baseX + sinA * radial,
        baseY + topBrow * radial * 0.75,
        baseZ - Math.pow(s, 0.8) * radial * 0.5,
      ];
    },
    true,
  );

  // Draped cowl scarf folds nestled inside the high jacket collar
  const cowl = buildParametricSurface(
    84,
    26,
    (u, v) => {
      const ang = (u - 0.5) * Math.PI * 2;
      const sinA = Math.sin(ang);
      const cosA = Math.cos(ang);

      const y = -0.01 - v * 0.18 - Math.max(0, cosA) * 0.035 * v;
      const rx = 0.182 + v * 0.056;
      const rz = 0.175 + v * 0.04;

      const fold =
        Math.sin(ang * 5 + v * 7.2 + 0.4) * 0.012 * Math.sin(v * Math.PI) +
        Math.cos(ang * 11 - v * 4.5) * 0.006;

      return [(rx + fold) * sinA, y, (rz + fold) * cosA];
    },
    false,
  );

  return mergeGeometries([hood, cowl], false);
}

/**
 * 3. Architectural Techwear Jacket: curved deltoid shoulders, layered collar,
 *    diagonal asymmetric storm-flap, and sculpted shoulder panel seams.
 */
function createTechJacket(): THREE.BufferGeometry {
  const collar = buildParametricSurface(
    92,
    32,
    (u, v) => {
      const ang = (u - 0.5) * Math.PI * 2;
      const sinA = Math.sin(ang);
      const cosA = Math.cos(ang);

      // Asymmetric diagonal tactical collar overlap at front
      const asymShift = 0.08;
      const frontNotch =
        Math.exp(-Math.pow((ang - asymShift) / 0.44, 2)) * 0.145;
      const topY = 0.055 - frontNotch - Math.max(0, -cosA) * 0.022;
      const botY = -0.19;

      let y: number;
      let radialOffset = 0;

      if (v < 0.24) {
        const t = v / 0.24;
        y = THREE.MathUtils.lerp(topY - 0.065, topY, t);
        radialOffset = -0.016 * (1 - t);
      } else {
        const t = (v - 0.24) / 0.76;
        y = THREE.MathUtils.lerp(topY, botY, t);
        radialOffset =
          Math.sin(t * Math.PI) * 0.009 +
          Math.exp(-Math.pow((t - 0.12) / 0.06, 2)) * 0.009;
      }

      const flare = smoothstep(botY, 0.055, y) * 0.026;
      const rx = 0.192 + flare + radialOffset;
      const rz = 0.18 + flare + radialOffset;

      return [rx * sinA, y, rz * cosA];
    },
    false,
  );

  const torso = buildParametricSurface(
    120,
    88,
    (u, v) => {
      const ang = (u - 0.5) * Math.PI * 2;
      const sinA = Math.sin(ang);
      const cosA = Math.cos(ang);
      const absSin = Math.abs(sinA);
      const front = Math.max(0, cosA);
      const back = Math.max(0, -cosA);

      // Broad horizontal athletic shoulder expansion with smoothly rounded deltoid-to-arm profile
      const shoulderExpand = 1 - Math.exp(-Math.pow(v / 0.16, 1.35));
      const waistTaper = smoothstep(0.48, 1.0, v) * 0.045;
      const rx = 0.205 + shoulderExpand * 0.625 - waistTaper;

      const chestDepth = 1 - Math.exp(-Math.pow(v / 0.19, 1.4));
      const ribTaper = smoothstep(0.44, 1.0, v) * 0.045;
      const rz = 0.182 + chestDepth * 0.16 - ribTaper;

      // High, broad clavicle shelf rounding organically over the deltoid shoulder cap
      const y =
        -0.135 -
        0.105 * Math.tanh(v / 0.17) -
        0.76 * Math.pow(v, 1.18);
      const trapSlope = absSin * 0.022 * (1 - v);
      const deltoidRound = Math.pow(absSin, 2.6) * (1 - v * 0.5) * 0.042;
      const py = y - trapSlope - deltoidRound;

      let px = rx * sinA;
      let pz = rz * cosA;

      // Anatomical pectorals & sternum contour across upper chest
      const pecV = Math.exp(-Math.pow((v - 0.35) / 0.18, 2));
      const pecX =
        smoothstep(0.06, 0.24, absSin) * (1 - smoothstep(0.48, 0.68, absSin));
      const pecSwell = front * pecV * pecX * 0.036;
      const sternumIndent =
        front * Math.exp(-Math.pow(sinA / 0.085, 2)) * pecV * 0.014;

      // Armhole / deltoid-to-torso separation & smooth upper-arm fullness
      const armholeCrease =
        Math.exp(-Math.pow((absSin - 0.67) / 0.055, 2)) *
        smoothstep(0.14, 0.45, v) *
        0.022;
      const deltoidCap =
        Math.exp(-Math.pow((v - 0.38) / 0.26, 2)) *
        smoothstep(0.68, 0.96, absSin) *
        0.024;
      const scapula =
        back *
        Math.exp(-Math.pow((v - 0.3) / 0.18, 2)) *
        Math.exp(-Math.pow((absSin - 0.38) / 0.24, 2)) *
        0.024;

      // Layered techwear raglan shoulder armor & yoke panels
      const yokeLine = 0.18 + 0.07 * absSin;
      const yokeStep = smoothstep(yokeLine - 0.018, yokeLine + 0.018, v);
      const yokeSeam = Math.exp(-Math.pow((v - yokeLine) / 0.015, 2)) * 0.016;

      // Asymmetric diagonal storm-flap closure across front chest
      const flapEdgeX = -0.02 + v * 0.12;
      const onFlap =
        cosA > 0.45 ? smoothstep(flapEdgeX + 0.025, flapEdgeX - 0.025, px) : 0;
      const flapSeam =
        cosA > 0.45
          ? Math.exp(-Math.pow((px - flapEdgeX) / 0.014, 2)) * 0.014
          : 0;
      const flapStep = onFlap * 0.014 * smoothstep(0.03, 0.18, v);

      // Diagonal raglan sleeve seam following the armhole contour
      const raglanSeam =
        Math.exp(-Math.pow((absSin - (0.44 + v * 0.26)) / 0.024, 2)) *
        smoothstep(0.04, 0.24, v) *
        0.015;

      // Chest/clavicle tactical pocket welt
      const pocketWelt =
        cosA > 0.6 && px > 0.14 && px < 0.38
          ? Math.exp(-Math.pow((v - 0.42) / 0.014, 2)) * 0.012
          : 0;

      // Fabric tension folds at underarm / lower torso
      const tensionFolds =
        smoothstep(0.28, 0.94, v) *
        Math.sin(v * 22 + absSin * 7 + 0.5) *
        0.011 *
        absSin;

      const radialBody =
        deltoidCap +
        scapula +
        yokeSeam +
        raglanSeam +
        pocketWelt +
        tensionFolds +
        (1 - yokeStep) * 0.008 -
        armholeCrease;
      px += sinA * radialBody;
      pz += cosA * radialBody + pecSwell - sternumIndent + flapStep + flapSeam;

      return [px, py, pz];
    },
    false,
  );

  return mergeGeometries([collar, torso], false);
}

async function main() {
  const faceNeck = createFaceAndNeck();
  const hood = createTacticalHood();
  const jacket = createTechJacket();

  const merged = mergeGeometries([faceNeck, hood, jacket], false);
  merged.computeBoundingBox();

  const mesh = new THREE.Mesh(merged, new THREE.MeshStandardMaterial());
  mesh.name = 'GhostHackerBust';

  const scene = new THREE.Scene();
  scene.add(mesh);

  const exporter = new GLTFExporter();
  const glb = (await exporter.parseAsync(scene, {
    binary: true,
  })) as ArrayBuffer;

  const outDir = path.resolve(process.cwd(), 'public/models');
  fs.mkdirSync(outDir, { recursive: true });
  const outPath = path.join(outDir, 'ghost.glb');
  fs.writeFileSync(outPath, Buffer.from(glb));

  const box = merged.boundingBox!;
  const posAttr = merged.getAttribute('position');
  const idxAttr = merged.getIndex();
  console.log(
    JSON.stringify({
      outPath,
      bytes: glb.byteLength,
      vertices: posAttr.count,
      triangles: (idxAttr ? idxAttr.count : posAttr.count) / 3,
      min: box.min.toArray().map((n) => Number(n.toFixed(3))),
      max: box.max.toArray().map((n) => Number(n.toFixed(3))),
    }),
  );

  faceNeck.dispose();
  hood.dispose();
  jacket.dispose();
  merged.dispose();
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
