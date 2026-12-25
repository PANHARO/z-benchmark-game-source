import {
  Group,
  Vector3,
  Color,
  Vector2,
  CylinderGeometry,
  ShaderMaterial,
  DoubleSide,
  Mesh,
  PlaneGeometry,
  RingGeometry,
  MeshBasicMaterial,
  AdditiveBlending,
  CatmullRomCurve3,
  TubeGeometry,
  BufferGeometry,
  BufferAttribute,
  Points,
} from 'three'
import { clamp, lerp } from './settings.js'

const SPINE_NODES = 16,
  FUNNEL_VERT = `
  uniform float uTime;
  uniform float uHeight;
  uniform float uBaseRadius;
  uniform float uTopRadius;
  uniform float uSwirlSpeed;
  uniform float uRadiusMult;
  uniform float uSurge;
  uniform float uDissipation;
  uniform vec2 uSpine[${SPINE_NODES}];

  varying vec2 vUv;
  varying float vHeightNorm;
  varying vec3 vNormalWorld;
  varying vec3 vViewDir;

  vec2 sampleSpine(float hNorm) {
    float idx = clamp(hNorm, 0.0, 1.0) * float(${SPINE_NODES - 1});
    int i0 = int(floor(idx));
    int i1 = min(i0 + 1, ${SPINE_NODES - 1});
    float f = fract(idx);
    return mix(uSpine[i0], uSpine[i1], f);
  }

  void main() {
    vUv = uv;
    float h = clamp(position.y, 0.0, 1.0);
    vHeightNorm = h;

    // Sculpted classic supercell trumpet profile: defined base collar -> sweeping flare into mesocyclone
    float profile = mix(uBaseRadius, uTopRadius, pow(h, 1.48));
    profile += exp(-h * 10.0) * uBaseRadius * 0.48;
    profile += smoothstep(0.74, 1.0, h) * uTopRadius * 0.38;
    profile *= (1.0 - uDissipation * (0.76 - h * 0.32));
    profile *= uRadiusMult;

    float angle = atan(position.z, position.x);
    float spiralWave =
      sin(angle * 3.0 + h * 16.0 - uTime * uSwirlSpeed * 1.2) * 0.11 +
      cos(angle * 5.0 - h * 24.0 + uTime * uSwirlSpeed * 0.9) * 0.055;
    float r = profile * (1.0 + spiralWave * (0.7 + uSurge * 0.45));

    vec2 spineOff = sampleSpine(h);
    float sway = sin(h * 6.5 - uTime * 3.0) * (0.32 + h * 1.05) * (1.0 - uDissipation * 0.4);
    float swayZ = cos(h * 5.8 - uTime * 2.5) * (0.28 + h * 0.85) * (1.0 - uDissipation * 0.4);

    vec3 displaced = vec3(
      cos(angle) * r + spineOff.x + sway,
      h * uHeight,
      sin(angle) * r + spineOff.y + swayZ
    );

    // Perturbed radial normal so directional sunlight sculpts billowing helical cloud ridges!
    float ridgeGrad = cos(angle * 3.0 + h * 16.0 - uTime * uSwirlSpeed * 1.2) * 0.35;
    vec3 approxNorm = normalize(vec3(cos(angle) - sin(angle) * ridgeGrad, -0.25 - h * 0.25, sin(angle) + cos(angle) * ridgeGrad));
    vec4 wp = modelMatrix * vec4(displaced, 1.0);
    vNormalWorld = normalize(mat3(modelMatrix) * approxNorm);
    vViewDir = normalize(cameraPosition - wp.xyz);

    gl_Position = projectionMatrix * viewMatrix * wp;
  }
`,
  FUNNEL_FRAG = `
  uniform float uTime;
  uniform float uStorm;
  uniform float uLightning;
  uniform float uSurge;
  uniform float uOpacityScale;
  uniform float uSwirlSpeed;
  uniform float uDissipation;

  varying vec2 vUv;
  varying float vHeightNorm;
  varying vec3 vNormalWorld;
  varying vec3 vViewDir;

  float hash(vec2 p) {
    return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
  }

  float noise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    return mix(
      mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x),
      mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x),
      f.y
    );
  }

  float fbm(vec2 p) {
    float v = 0.0;
    float a = 0.5;
    for (int i = 0; i < 4; i++) {
      v += a * noise(p);
      p = p * 2.04 + vec2(17.1, 31.7);
      a *= 0.5;
    }
    return v;
  }

  void main() {
    // High-contrast spiraling cloud bands rushing counter-clockwise & upward
    float twist = vUv.x * 6.2831853 + vHeightNorm * 9.5 - uTime * uSwirlSpeed * 0.65;
    vec2 p1 = vec2(cos(twist) * 1.55, sin(twist) * 1.55) + vec2(0.0, vHeightNorm * 5.8 - uTime * 2.0);
    vec2 p2 = vec2(cos(twist * 2.0) * 2.1, sin(twist * 2.0) * 2.1) + vec2(4.2, vHeightNorm * 10.5 - uTime * 3.1);

    float n1 = fbm(p1);
    float n2 = fbm(p2);
    float streaks = smoothstep(0.24, 0.84, n1 * 0.58 + n2 * 0.42);
    float fineBand = sin(vHeightNorm * 34.0 + vUv.x * 12.566 - uTime * uSwirlSpeed * 1.4) * 0.5 + 0.5;

    // Soft volumetric Fresnel silhouette
    vec3 N = normalize(vNormalWorld);
    vec3 V = normalize(vViewDir);
    float ndv = abs(dot(N, V));
    float edgeSoft = pow(clamp(ndv, 0.0, 1.0), 0.68);

    // Sculpted sunlight vs deep storm shadow contrast across the funnel!
    vec3 sunDir = normalize(vec3(0.55, 0.72, 0.42));
    float diff = clamp(dot(N, sunDir) * 0.55 + 0.48, 0.0, 1.0);

    vec3 dustBaseLight = vec3(0.76, 0.70, 0.62);
    vec3 dustBaseDark  = vec3(0.38, 0.34, 0.30);
    vec3 vaporSun      = mix(vec3(0.95, 0.97, 1.0), vec3(0.52, 0.60, 0.67), uStorm);
    vec3 vaporShadow   = mix(vec3(0.38, 0.46, 0.56), vec3(0.12, 0.18, 0.24), uStorm);

    vec3 upperCol = mix(vaporShadow, vaporSun, clamp(diff * 0.72 + streaks * 0.38 + fineBand * 0.1, 0.0, 1.0));
    vec3 baseCol  = mix(dustBaseDark, dustBaseLight, clamp(diff * 0.7 + streaks * 0.3, 0.0, 1.0));
    vec3 col = mix(baseCol, upperCol, smoothstep(0.0, 0.22, vHeightNorm));

    // Crisp sunlit rim highlight + Surge cyan energy + sheet lightning glow
    float rim = pow(1.0 - clamp(ndv, 0.0, 1.0), 2.2);
    col += mix(vec3(0.9, 0.95, 1.0), vec3(0.42, 0.78, 0.95), uStorm) * rim * 0.28;
    col += vec3(0.35, 0.85, 1.0) * rim * uSurge * 0.85;
    col += vec3(0.70, 0.90, 1.0) * (0.35 + streaks * 0.9) * uLightning * 0.9;

    float bottomFade = smoothstep(0.0, 0.045, vHeightNorm);
    float topFade = smoothstep(1.0, 0.86, vHeightNorm);
    float dissCut = smoothstep(uDissipation * 0.95, uDissipation * 0.95 + 0.14, vHeightNorm);
    float alpha = (0.48 + streaks * 0.52) * edgeSoft * bottomFade * topFade * dissCut * uOpacityScale * (1.0 - uDissipation * 0.72);

    if (alpha < 0.015) discard;
    gl_FragColor = vec4(col, clamp(alpha, 0.0, 0.95));
  }
`,
  DUST_COLLAR_VERT = `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`,
  DUST_COLLAR_FRAG = `
  uniform float uTime;
  uniform float uStorm;
  uniform float uSurge;
  uniform float uDissipation;
  uniform vec3 uRingColor;
  varying vec2 vUv;

  float hash(vec2 p) {
    return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
  }
  float noise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    return mix(
      mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x),
      mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x),
      f.y
    );
  }

  void main() {
    vec2 p = (vUv - 0.5) * 2.0;
    float r = length(p);
    if (r > 1.0) discard;

    float ang = atan(p.y, p.x);
    // Spiraling ground wind streaks + subtle grounded storm shadow under the funnel
    float swirl = ang + r * 4.8 - uTime * (4.2 + uSurge * 3.5);
    float n = noise(vec2(cos(swirl), sin(swirl)) * (2.6 + r * 2.2) + vec2(uTime * 0.5));
    float streaks = smoothstep(0.32, 0.85, n);

    // Soft dark ground contact shadow right under core
    float coreShadow = exp(-r * r * 5.2) * 0.42;
    // Billowing tan/silver dust swirl collar around mid-radius
    float dustRing = exp(-pow((r - 0.36) * 4.2, 2.0)) * (0.28 + streaks * 0.38);
    // Sleek crisp suction-radius indicator ring at outer perimeter (r ~ 0.94)
    float outerRing = exp(-pow((r - 0.94) * 32.0, 2.0)) * (0.48 + 0.32 * sin(ang * 8.0 - uTime * 6.0) * 0.5 + 0.16);

    vec3 dustCol = mix(vec3(0.84, 0.81, 0.76), vec3(0.48, 0.52, 0.56), uStorm);
    vec3 col = mix(vec3(0.08, 0.12, 0.18), dustCol, clamp(dustRing * 2.2, 0.0, 1.0));
    col = mix(col, uRingColor, clamp(outerRing * 1.6, 0.0, 1.0));

    float alpha = clamp(coreShadow + dustRing + outerRing * (0.75 + uSurge * 0.35), 0.0, 0.85) * (1.0 - uDissipation);
    if (alpha < 0.01) discard;
    gl_FragColor = vec4(col, alpha);
  }
`,
  WALL_CLOUD_VERT = `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`,
  WALL_CLOUD_FRAG = `
  uniform float uTime;
  uniform float uStorm;
  uniform float uLightning;
  uniform float uDissipation;
  varying vec2 vUv;

  float hash(vec2 p) {
    return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
  }
  float noise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    return mix(
      mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x),
      mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x),
      f.y
    );
  }
  float fbm(vec2 p) {
    float v = 0.0;
    float a = 0.5;
    for (int i = 0; i < 4; i++) {
      v += a * noise(p);
      p = p * 2.02 + vec2(11.3, 23.7);
      a *= 0.5;
    }
    return v;
  }

  void main() {
    vec2 centered = (vUv - 0.5) * 2.0;
    float r = length(centered);
    if (r > 1.0) discard;

    float ang = atan(centered.y, centered.x);
    float spiral = ang + r * 3.8 - uTime * (1.05 + uStorm * 1.15);
    vec2 suv = vec2(cos(spiral), sin(spiral)) * r * 2.6 + vec2(uTime * 0.15);

    float n = fbm(suv);
    float radialMask = smoothstep(1.0, 0.2, r);
    float alpha = radialMask * smoothstep(0.18, 0.78, n + (1.0 - r) * 0.45) * (1.0 - uDissipation);

    vec3 colOuter = mix(vec3(0.76, 0.82, 0.88), vec3(0.22, 0.30, 0.36), uStorm);
    vec3 colInner = mix(vec3(0.36, 0.44, 0.52), vec3(0.08, 0.12, 0.16), uStorm);
    vec3 col = mix(colInner, colOuter, r * 0.68 + n * 0.35);
    col += vec3(0.70, 0.88, 1.0) * uLightning * (1.0 - r * 0.5);

    gl_FragColor = vec4(col, clamp(alpha * 0.88, 0.0, 0.94));
  }
`,
  RIBBON_VERT = `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`,
  RIBBON_FRAG = `
  uniform float uTime;
  uniform float uSurge;
  uniform float uDissipation;
  varying vec2 vUv;
  void main() {
    // Taper smoothly to zero at both tips of each wind streamer
    float ends = smoothstep(0.0, 0.22, vUv.x) * smoothstep(1.0, 0.72, vUv.x);
    float pulse = 0.65 + 0.35 * sin(vUv.x * 12.0 - uTime * 8.0);
    vec3 col = mix(vec3(0.88, 0.94, 1.0), vec3(0.45, 0.92, 1.0), uSurge);
    float a = ends * pulse * (0.20 + uSurge * 0.24) * (1.0 - uDissipation);
    if (a < 0.01) discard;
    gl_FragColor = vec4(col, a);
  }
`,
  PARTICLE_VERT = `
  attribute float aAngle;
  attribute float aHeight;
  attribute float aRadiusOffset;
  attribute float aSpeed;
  attribute float aSize;
  attribute float aKind; // 0 = wispy vapor mist, 1 = crisp airborne debris speck / leaf
  attribute vec3 aColor;

  uniform float uTime;
  uniform float uHeight;
  uniform float uBaseRadius;
  uniform float uTopRadius;
  uniform float uSurge;
  uniform float uDissipation;
  uniform vec2 uSpine[${SPINE_NODES}];

  varying vec3 vColor;
  varying float vAlpha;
  varying float vKind;

  vec2 sampleSpine(float hNorm) {
    float idx = clamp(hNorm, 0.0, 1.0) * float(${SPINE_NODES - 1});
    int i0 = int(floor(idx));
    int i1 = min(i0 + 1, ${SPINE_NODES - 1});
    return mix(uSpine[i0], uSpine[i1], fract(idx));
  }

  void main() {
    float h = fract(aHeight + uTime * (0.14 + aSpeed * 0.20 + uSurge * 0.16));
    float profile = mix(uBaseRadius, uTopRadius, pow(h, 1.48));
    float skirt = exp(-h * 8.5) * uBaseRadius * 1.25;
    float r = (profile + skirt) * (0.86 + aRadiusOffset * 0.62) * (1.0 - uDissipation * 0.4);

    float ang = aAngle + uTime * (3.8 + aSpeed * 4.5 + uSurge * 2.8) * (1.35 - h * 0.55);
    vec2 sp = sampleSpine(h);

    vec3 worldPos = vec3(
      sp.x + cos(ang) * r,
      max(0.35, h * uHeight),
      sp.y + sin(ang) * r
    );

    vec4 mvPos = modelViewMatrix * vec4(worldPos, 1.0);
    gl_Position = projectionMatrix * mvPos;

    float distScale = 155.0 / max(-mvPos.z, 1.0);
    if (aKind < 0.5) {
      // Soft wispy mist clouds (subtle low alpha so they blend like vapor, never polka dots!)
      float mistSize = aSize * mix(1.35, 0.8, h) * (1.0 + uBaseRadius * 0.05) * distScale;
      gl_PointSize = clamp(mistSize, 4.0, 34.0);
      vAlpha = smoothstep(0.0, 0.08, h) * smoothstep(1.0, 0.82, h) * (1.0 - uDissipation) * 0.18;
    } else {
      // Crisp tiny flying grit, leaves & wind flecks!
      float speckSize = aSize * distScale;
      gl_PointSize = clamp(speckSize, 2.0, 7.5);
      vAlpha = smoothstep(0.0, 0.04, h) * smoothstep(1.0, 0.86, h) * (1.0 - uDissipation) * 0.82;
    }

    vColor = aColor;
    vKind = aKind;
  }
`,
  PARTICLE_FRAG = `
  uniform sampler2D uSprite;
  varying vec3 vColor;
  varying float vAlpha;
  varying float vKind;

  void main() {
    if (vKind < 0.5) {
      vec4 tex = texture2D(uSprite, gl_PointCoord);
      float a = tex.a * tex.a * vAlpha;
      if (a < 0.008) discard;
      gl_FragColor = vec4(vColor, a);
    } else {
      // Crisp angular tiny leaf / speck shape
      vec2 c = gl_PointCoord - 0.5;
      if (abs(c.x) * 1.4 + abs(c.y) > 0.52) discard;
      gl_FragColor = vec4(vColor, vAlpha);
    }
  }
`
class TornadoEntity {
  root = new Group()
  position = new Vector3(0, 0, 0)
  velocity = new Vector3(0, 0, 0)
  baseRadius = 2.8
  topRadius = 9
  height = 30
  suctionRadius = 9.5
  dissipation = 0
  spineOffsets = []
  spineWorld = []
  innerMat
  outerMat
  wallCloudMat
  dustCollarMat
  ribbonMat
  particleMat
  wallCloudGroup = new Group()
  groundCollarMesh
  shockwaveMesh
  shockwaveMat
  windRibbons = []
  shockwaveTimer = 0
  shockwaveMaxScale = 1
  tmpColor = new Color()
  disposables = []
  constructor(t, e) {
    t.add(this.root)
    for (let C = 0; C < SPINE_NODES; C++)
      (this.spineOffsets.push(new Vector2(0, 0)), this.spineWorld.push(new Vector2(0, 0)))
    const s = new CylinderGeometry(1, 1, 1, 48, 36, !0)
    ;(s.translate(0, 0.5, 0), this.disposables.push(s))
    const o = (C, I, B) =>
      new ShaderMaterial({
        vertexShader: FUNNEL_VERT,
        fragmentShader: FUNNEL_FRAG,
        transparent: !0,
        depthWrite: !1,
        side: DoubleSide,
        uniforms: {
          uTime: { value: 0 },
          uHeight: { value: this.height },
          uBaseRadius: { value: this.baseRadius },
          uTopRadius: { value: this.topRadius },
          uSwirlSpeed: { value: B },
          uRadiusMult: { value: C },
          uStorm: { value: 0.05 },
          uLightning: { value: 0 },
          uSurge: { value: 0 },
          uOpacityScale: { value: I },
          uDissipation: { value: 0 },
          uSpine: { value: this.spineOffsets },
        },
      })
    ;((this.innerMat = o(0.88, 0.94, 6.6)),
      (this.outerMat = o(1.24, 0.42, -4.6)),
      this.disposables.push(this.innerMat, this.outerMat))
    const a = new Mesh(s, this.innerMat),
      h = new Mesh(s, this.outerMat)
    ;((a.frustumCulled = !1),
      (h.frustumCulled = !1),
      (a.renderOrder = 3),
      (h.renderOrder = 4),
      this.root.add(a, h))
    const n = new PlaneGeometry(1, 1)
    ;(n.rotateX(Math.PI / 2),
      (this.wallCloudMat = new ShaderMaterial({
        vertexShader: WALL_CLOUD_VERT,
        fragmentShader: WALL_CLOUD_FRAG,
        transparent: !0,
        depthWrite: !1,
        side: DoubleSide,
        uniforms: {
          uTime: { value: 0 },
          uStorm: { value: 0.05 },
          uLightning: { value: 0 },
          uDissipation: { value: 0 },
        },
      })),
      this.disposables.push(n, this.wallCloudMat))
    const i = new Mesh(n, this.wallCloudMat),
      d = new Mesh(n, this.wallCloudMat)
    ;((d.position.y = 4.5),
      d.scale.set(1.32, 1, 1.32),
      (d.rotation.y = 1.4),
      this.wallCloudGroup.add(i, d),
      (this.wallCloudGroup.renderOrder = 5),
      this.root.add(this.wallCloudGroup))
    const m = new PlaneGeometry(2, 2)
    ;(m.rotateX(-Math.PI / 2),
      (this.dustCollarMat = new ShaderMaterial({
        vertexShader: DUST_COLLAR_VERT,
        fragmentShader: DUST_COLLAR_FRAG,
        transparent: !0,
        depthWrite: !1,
        uniforms: {
          uTime: { value: 0 },
          uStorm: { value: 0.05 },
          uSurge: { value: 0 },
          uDissipation: { value: 0 },
          uRingColor: { value: new Color('#38bdf8') },
        },
      })),
      (this.groundCollarMesh = new Mesh(m, this.dustCollarMat)),
      (this.groundCollarMesh.position.y = 0.27),
      (this.groundCollarMesh.renderOrder = 2),
      this.disposables.push(m, this.dustCollarMat),
      this.root.add(this.groundCollarMesh))
    const c = new RingGeometry(0.7, 1, 48)
    ;(c.rotateX(-Math.PI / 2),
      (this.shockwaveMat = new MeshBasicMaterial({
        color: '#e0f2fe',
        transparent: !0,
        opacity: 0,
        depthWrite: !1,
        blending: AdditiveBlending,
      })),
      (this.shockwaveMesh = new Mesh(c, this.shockwaveMat)),
      (this.shockwaveMesh.position.y = 0.85),
      (this.shockwaveMesh.visible = !1),
      this.disposables.push(c, this.shockwaveMat),
      this.root.add(this.shockwaveMesh),
      (this.ribbonMat = new ShaderMaterial({
        vertexShader: RIBBON_VERT,
        fragmentShader: RIBBON_FRAG,
        transparent: !0,
        depthWrite: !1,
        side: DoubleSide,
        uniforms: { uTime: { value: 0 }, uSurge: { value: 0 }, uDissipation: { value: 0 } },
      })),
      this.disposables.push(this.ribbonMat))
    for (let C = 0; C < 6; C++) {
      const I = [],
        P = 0.04 + C * 0.12
      for (let N = 0; N <= 22; N++) {
        const W = N / 22,
          U = P + W * 0.44,
          X = 0.95 + Math.pow(U, 1.48) * 2.15,
          H = W * Math.PI * 2 * 1.75 + C * 1.05
        I.push(new Vector3(Math.cos(H) * X, U, Math.sin(H) * X))
      }
      const L = new CatmullRomCurve3(I),
        G = new TubeGeometry(L, 40, 0.009, 5, !1)
      this.disposables.push(G)
      const F = new Mesh(G, this.ribbonMat)
      ;((F.renderOrder = 6), this.windRibbons.push(F), this.root.add(F))
    }
    const p = 1400,
      u = new Float32Array(p * 3),
      w = new Float32Array(p),
      f = new Float32Array(p),
      l = new Float32Array(p),
      r = new Float32Array(p),
      M = new Float32Array(p),
      S = new Float32Array(p),
      y = new Float32Array(p * 3),
      v = [new Color('#eef2f6'), new Color('#dce4ec'), new Color('#e5ddd2'), new Color('#cbd5e1')],
      x = [
        new Color('#64748b'),
        new Color('#92400e'),
        new Color('#22c55e'),
        new Color('#4ade80'),
        new Color('#e2e8f0'),
        new Color('#f59e0b'),
      ]
    for (let C = 0; C < p; C++) {
      const I = C < 480,
        B = C < 240
      ;((w[C] = Math.random() * Math.PI * 2),
        (f[C] = B ? Math.random() * 0.22 : Math.random()),
        (l[C] = B ? 0.15 + Math.random() * 0.95 : Math.random()),
        (r[C] = 0.35 + Math.random() * 1.15),
        (S[C] = I ? 0 : 1),
        (M[C] = I ? 3 + Math.random() * 4.2 : 0.75 + Math.random() * 1.25))
      const P = I ? v[Math.floor(Math.random() * v.length)] : x[Math.floor(Math.random() * x.length)]
      ;((y[C * 3 + 0] = P.r), (y[C * 3 + 1] = P.g), (y[C * 3 + 2] = P.b))
    }
    const k = new BufferGeometry()
    ;(k.setAttribute('position', new BufferAttribute(u, 3)),
      k.setAttribute('aAngle', new BufferAttribute(w, 1)),
      k.setAttribute('aHeight', new BufferAttribute(f, 1)),
      k.setAttribute('aRadiusOffset', new BufferAttribute(l, 1)),
      k.setAttribute('aSpeed', new BufferAttribute(r, 1)),
      k.setAttribute('aSize', new BufferAttribute(M, 1)),
      k.setAttribute('aKind', new BufferAttribute(S, 1)),
      k.setAttribute('aColor', new BufferAttribute(y, 3)),
      (this.particleMat = new ShaderMaterial({
        vertexShader: PARTICLE_VERT,
        fragmentShader: PARTICLE_FRAG,
        transparent: !0,
        depthWrite: !1,
        uniforms: {
          uTime: { value: 0 },
          uHeight: { value: this.height },
          uBaseRadius: { value: this.baseRadius },
          uTopRadius: { value: this.topRadius },
          uSurge: { value: 0 },
          uDissipation: { value: 0 },
          uSprite: { value: e.cloudPuff },
          uSpine: { value: this.spineOffsets },
        },
      })),
      this.disposables.push(k, this.particleMat))
    const T = new Points(k, this.particleMat)
    ;((T.frustumCulled = !1), (T.renderOrder = 6), this.root.add(T))
  }
  reset(t, e) {
    ;(this.position.set(t, 0, e),
      this.velocity.set(0, 0, 0),
      (this.dissipation = 0),
      (this.shockwaveTimer = 0),
      (this.shockwaveMesh.visible = !1))
    for (let s = 0; s < SPINE_NODES; s++) (this.spineWorld[s].set(t, e), this.spineOffsets[s].set(0, 0))
    this.root.position.set(t, 0, e)
  }
  triggerShockwave(t, e) {
    ;((this.shockwaveTimer = 1),
      (this.shockwaveMaxScale = e),
      this.shockwaveMat.color.set(t),
      (this.shockwaveMesh.visible = !0))
  }
  getWorldCenterAtY(t, e) {
    const o = clamp(t / Math.max(this.height, 1), 0, 1) * (SPINE_NODES - 1),
      a = Math.floor(o),
      h = Math.min(a + 1, SPINE_NODES - 1),
      n = o - a
    return (
      e.set(
        lerp(this.spineWorld[a].x, this.spineWorld[h].x, n),
        lerp(this.spineWorld[a].y, this.spineWorld[h].y, n),
      ),
      e
    )
  }
  getRadiusAtY(t) {
    const e = clamp(t / Math.max(this.height, 1), 0, 1)
    return lerp(this.baseRadius, this.topRadius, Math.pow(e, 1.5)) * (1 - this.dissipation * 0.5)
  }
  update(t, e, s, o, a, h, n, i, d, m) {
    const c = 1 - Math.exp(-t * 2.8)
    ;((this.baseRadius = lerp(this.baseRadius, s, c)),
      (this.topRadius = lerp(this.topRadius, o, c)),
      (this.height = lerp(this.height, a, c)),
      (this.suctionRadius = lerp(this.suctionRadius, h, c)),
      this.root.position.set(this.position.x, 0, this.position.z),
      this.spineWorld[0].set(this.position.x, this.position.z),
      this.spineOffsets[0].set(0, 0))
    for (let f = 1; f < SPINE_NODES; f++) {
      const l = f / (SPINE_NODES - 1),
        r = lerp(15, 3.2, l),
        M = 1 - Math.exp(-t * r),
        S = this.spineWorld[f - 1].x + Math.sin(e * 1.8 + l * 3.5) * l * 0.45,
        y = this.spineWorld[f - 1].y + Math.cos(e * 1.5 + l * 3) * l * 0.45
      ;((this.spineWorld[f].x = lerp(this.spineWorld[f].x, S, M)),
        (this.spineWorld[f].y = lerp(this.spineWorld[f].y, y, M)))
      const v = this.spineWorld[f].x - this.position.x,
        x = this.spineWorld[f].y - this.position.z,
        k = (4.5 + this.baseRadius * 0.9) * l,
        T = Math.hypot(v, x)
      if (T > k && T > 0.001) {
        const C = k / T
        ;((this.spineWorld[f].x = this.position.x + v * C),
          (this.spineWorld[f].y = this.position.z + x * C))
      }
      this.spineOffsets[f].set(
        this.spineWorld[f].x - this.position.x,
        this.spineWorld[f].y - this.position.z,
      )
    }
    const p = [this.innerMat, this.outerMat]
    for (const f of p)
      ((f.uniforms.uTime.value = e),
        (f.uniforms.uHeight.value = this.height),
        (f.uniforms.uBaseRadius.value = this.baseRadius),
        (f.uniforms.uTopRadius.value = this.topRadius),
        (f.uniforms.uStorm.value = n),
        (f.uniforms.uLightning.value = i),
        (f.uniforms.uSurge.value = d),
        (f.uniforms.uDissipation.value = this.dissipation))
    ;((this.particleMat.uniforms.uTime.value = e),
      (this.particleMat.uniforms.uHeight.value = this.height),
      (this.particleMat.uniforms.uBaseRadius.value = this.baseRadius),
      (this.particleMat.uniforms.uTopRadius.value = this.topRadius),
      (this.particleMat.uniforms.uSurge.value = d),
      (this.particleMat.uniforms.uDissipation.value = this.dissipation))
    const u = this.spineOffsets[SPINE_NODES - 1],
      w = this.topRadius * (3.8 + n * 1.4)
    ;(this.wallCloudGroup.position.set(u.x, this.height * 0.96, u.y),
      this.wallCloudGroup.scale.set(w, 1, w),
      (this.wallCloudMat.uniforms.uTime.value = e),
      (this.wallCloudMat.uniforms.uStorm.value = n),
      (this.wallCloudMat.uniforms.uLightning.value = i),
      (this.wallCloudMat.uniforms.uDissipation.value = this.dissipation),
      this.groundCollarMesh.scale.setScalar(this.suctionRadius * (1 + d * 0.16)),
      (this.dustCollarMat.uniforms.uTime.value = e),
      (this.dustCollarMat.uniforms.uStorm.value = n),
      (this.dustCollarMat.uniforms.uSurge.value = d),
      (this.dustCollarMat.uniforms.uDissipation.value = this.dissipation),
      this.dustCollarMat.uniforms.uRingColor.value.copy(this.tmpColor.set(m)),
      (this.ribbonMat.uniforms.uTime.value = e),
      (this.ribbonMat.uniforms.uSurge.value = d),
      (this.ribbonMat.uniforms.uDissipation.value = this.dissipation))
    for (let f = 0; f < this.windRibbons.length; f++) {
      const l = this.windRibbons[f]
      l.rotation.y = e * (5.2 + f * 0.85 + d * 4.5)
      const r = this.baseRadius * 1.05 * (1 - this.dissipation * 0.6)
      ;(l.scale.set(r, this.height * 0.92, r), (l.visible = this.dissipation < 0.85))
    }
    if (this.shockwaveTimer > 0) {
      this.shockwaveTimer = Math.max(0, this.shockwaveTimer - t * 1.85)
      const f = 1 - this.shockwaveTimer,
        l = 1 - Math.pow(1 - f, 3)
      ;(this.shockwaveMesh.scale.setScalar(lerp(this.baseRadius, this.shockwaveMaxScale, l)),
        (this.shockwaveMat.opacity = this.shockwaveTimer * 0.78),
        this.shockwaveTimer <= 0 && (this.shockwaveMesh.visible = !1))
    }
  }
  dispose(t) {
    t.remove(this.root)
    for (const e of this.disposables) e.dispose()
    this.disposables.length = 0
  }
}

export { TornadoEntity }
