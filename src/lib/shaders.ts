export const BUST_VERTEX_SHADER = /* glsl */ `
attribute vec3 aNormal;
attribute float aPart;
attribute vec2 aShade;
attribute float aRand;

uniform float uTime;
uniform float uAssemble;
uniform float uSize;
uniform float uGlint;
uniform float uShine;
uniform vec2 uHead;
uniform vec3 uLight;
uniform vec3 uRingCenter;
uniform float uRingRadius;

varying float vAlpha;
varying float vBright;
varying float vShine;
varying float vGlint;
varying float vIsLens;
varying float vIsCircuit;
varying float vDistort;

mat3 rotX(float a) {
  float c = cos(a);
  float s = sin(a);
  return mat3(
    1.0, 0.0, 0.0,
    0.0, c,   s,
    0.0, -s,  c
  );
}

mat3 rotY(float a) {
  float c = cos(a);
  float s = sin(a);
  return mat3(
    c,   0.0, -s,
    0.0, 1.0, 0.0,
    s,   0.0, c
  );
}

void main() {
  // 1. Head turn adapted to hooded hacker collar/neck pivot
  float head = smoothstep(-0.85, -0.05, position.y);
  mat3 headMat = rotY(uHead.x * (0.25 + 0.75 * head)) * rotX(uHead.y * head);
  vec3 pivot = vec3(0.0, -0.68, 0.0);
  vec3 turnedHome = headMat * (position - pivot) + pivot;
  vec3 n = normalize(headMat * aNormal);

  // 2. Subtle breathing
  vec3 home = turnedHome + n * (sin(uTime * 1.4 + aRand * 60.0) * 0.006);

  // 2b. Controlled, cinematic digital distortion across a small localized group
  float r2 = fract(sin(aRand * 91.7) * 43758.5453);
  float dPhase = uTime + 1.5;
  float dCycle = mod(dPhase, 6.8);
  float dEnv =
    smoothstep(0.0, 0.16, dCycle) *
    (1.0 - smoothstep(0.42, 0.75, dCycle)) *
    smoothstep(0.98, 1.0, uAssemble) *
    step(0.001, uTime);
  float bandY = 0.55 * sin(floor(dPhase / 6.8) * 2.3) + 0.12;
  float inBand = exp(-pow((turnedHome.y - bandY) * 8.5, 2.0));
  float subMask = smoothstep(0.68, 0.74, fract(aRand * 19.37));
  float dAmount = dEnv * inBand * subMask;
  home += vec3((r2 - 0.5) * 0.11, 0.0, 0.045) * dAmount;

  // 3. Entrance
  float t = clamp((uAssemble - aRand * 0.45) / 0.55, 0.0, 1.0);
  float e = t < 0.5
    ? 4.0 * t * t * t
    : 1.0 - pow(-2.0 * t + 2.0, 3.0) * 0.5;

  float ringAng = aRand * 6.28318530718;
  float ringR = uRingRadius * (1.0 + (r2 - 0.5) * 0.06);
  vec3 startPos = uRingCenter + vec3(sin(ringAng), cos(ringAng), 0.0) * ringR;
  vec3 arc = vec3(
    sin(aRand * 40.0 + uTime * 0.3),
    cos(aRand * 31.0),
    0.9 + r2 * 1.4
  ) * sin(e * 3.14159265359) * 0.45;
  vec3 pos = mix(startPos, home, e) + arc;

  // 4. Light terms
  vec3 worldPos = (modelMatrix * vec4(pos, 1.0)).xyz;
  vec3 toLight = uLight - worldPos;
  float distSq = dot(toLight, toLight);
  vec3 lightDir = toLight * inversesqrt(max(distSq, 0.000001));
  float lit = max(dot(n, lightDir), 0.0) / (1.0 + distSq * 0.32);

  float key = max(dot(n, normalize(vec3(-0.5, 0.6, 0.7))), 0.0);
  float backRim = max(dot(n, normalize(vec3(0.55, 0.45, -0.65))), 0.0);
  vec3 viewNormal = normalize(normalMatrix * n);
  float facing = viewNormal.z;
  float rim = pow(1.0 - abs(facing), 3.0);

  // 5. Brightness
  float b = 0.34 + key * 0.28 + lit * 1.55 + rim * 0.16 + backRim * 0.18;
  b *= mix(0.55, 1.0, smoothstep(-0.3, 0.25, facing));

  // 6. Depth (accentuates hood folds, collar seams & shadow recesses)
  float ridge = aShade.x;
  float thin = aShade.y;
  b *= ridge > 0.0 ? (1.0 + ridge * 0.72) : (1.0 + ridge * 0.52);
  b += thin * (0.26 + key * 0.3);

  // 7. Parts: circuitry (2), visor frame (3), visor lens (4)
  if (abs(aPart - 2.0) < 0.5) {
    b *= 1.18;
  } else if (aPart > 2.5) {
    b *= 0.85;
    if (aPart > 3.5) {
      b *= 0.68;
    }
  }
  b *= 0.7 + r2 * 0.5;

  // 8. Electric-orange scanning pulse across visor and circuitry
  float glint = aPart > 1.5 ? smoothstep(0.11, 0.0, abs(position.x - uGlint)) : 0.0;
  b += glint * 1.4;

  // 9. Diagonal scanning light (on turned home position)
  float band = turnedHome.y - turnedHome.x * 0.5 - uShine;
  float shine = exp(-band * band * 4.0);
  b += shine * 1.3;

  // Controlled micro-accent on momentarily displaced particles
  b += dAmount * 0.45;

  // 10. Alpha & 11. Size
  vAlpha = mix(0.75, 1.0, e);
  vBright = b;
  vShine = shine;
  vGlint = glint;
  vIsLens = aPart > 3.5 ? 1.0 : 0.0;
  vIsCircuit = abs(aPart - 2.0) < 0.5 ? 1.0 : 0.0;
  vDistort = dAmount;

  vec4 mvPos = modelViewMatrix * vec4(pos, 1.0);
  float depth = max(0.1, -mvPos.z);
  gl_Position = projectionMatrix * mvPos;
  gl_PointSize = uSize * (0.4 + r2 * r2 * 1.2) * (1.0 + shine * 0.6) / depth;
}
`;

export const BUST_FRAGMENT_SHADER = /* glsl */ `
uniform vec3 uInk;
uniform vec3 uBlue;
uniform vec3 uCream;

varying float vAlpha;
varying float vBright;
varying float vShine;
varying float vGlint;
varying float vIsLens;
varying float vIsCircuit;
varying float vDistort;

void main() {
  float r = length(gl_PointCoord - 0.5);
  if (r > 0.5) discard;

  float alpha = exp(-16.0 * r * r) * vAlpha;
  vec3 ink = uInk;
  ink = mix(ink, uBlue, clamp(vIsCircuit * 0.48, 0.0, 1.0));
  ink = mix(ink, uCream, clamp(vShine * 0.65 + vDistort * 0.4, 0.0, 1.0));
  ink = mix(ink, uBlue, vIsLens * 0.36);
  ink = mix(ink, uBlue, clamp(vGlint * 0.85, 0.0, 1.0));

  gl_FragColor = vec4(ink * vBright, alpha);
}
`;

export const LIGHT_VERTEX_SHADER = /* glsl */ `
uniform float uSize;
uniform float uOn;

void main() {
  vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
  float depth = max(0.1, -mvPos.z);
  gl_Position = projectionMatrix * mvPos;
  gl_PointSize = uSize * uOn / depth;
}
`;

export const LIGHT_FRAGMENT_SHADER = /* glsl */ `
uniform float uOn;

void main() {
  float r = length(gl_PointCoord - 0.5) * 2.0;
  if (r > 1.0) discard;

  float core = smoothstep(0.14, 0.08, r);
  float glow = exp(-4.0 * r) * 0.45 + exp(-12.0 * r) * 0.7;
  float intensity = (core + glow) * uOn;

  gl_FragColor = vec4(vec3(1.0), intensity);
}
`;

export const DUST_VERTEX_SHADER = /* glsl */ `
attribute float aRand;

uniform float uTime;
uniform float uSize;
uniform float uOn;

varying float vBright;

void main() {
  vec3 pos = position;
  float speed = 0.03 + aRand * 0.05;
  pos.y = mod(pos.y + 6.0 + uTime * speed, 12.0) - 6.0;
  pos.x += sin(uTime * 0.2 + aRand * 40.0) * 0.15;

  vBright = (0.1 + aRand * 0.18) * uOn;

  vec4 mvPos = modelViewMatrix * vec4(pos, 1.0);
  float depth = max(0.1, -mvPos.z);
  gl_Position = projectionMatrix * mvPos;
  gl_PointSize = uSize * (0.5 + aRand) / depth;
}
`;

export const DUST_FRAGMENT_SHADER = /* glsl */ `
uniform vec3 uInk;

varying float vBright;

void main() {
  float r = length(gl_PointCoord - 0.5);
  if (r > 0.5) discard;

  float alpha = exp(-16.0 * r * r);
  gl_FragColor = vec4(uInk * vBright, alpha);
}
`;
