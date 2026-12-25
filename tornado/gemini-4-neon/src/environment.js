import {
  Vector3,
  Color,
  FogExp2,
  SphereGeometry,
  ShaderMaterial,
  BackSide,
  Mesh,
  HemisphereLight,
  DirectionalLight,
  PointLight,
  BufferGeometry,
  BufferAttribute,
  AdditiveBlending,
  Points,
} from 'three'
import { clamp, lerp } from './settings.js'

const SKY_VERT = `
  varying vec3 vWorldPos;
  void main() {
    vec4 wp = modelMatrix * vec4(position, 1.0);
    vWorldPos = wp.xyz;
    gl_Position = projectionMatrix * viewMatrix * wp;
  }
`,
  SKY_FRAG = `
  uniform float uTime;
  uniform float uStorm;
  uniform float uLightning;
  uniform vec3 uSunDir;
  varying vec3 vWorldPos;

  float hash(vec2 p) {
    return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
  }

  float noise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    float a = hash(i);
    float b = hash(i + vec2(1.0, 0.0));
    float c = hash(i + vec2(0.0, 1.0));
    float d = hash(i + vec2(1.0, 1.0));
    return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
  }

  float fbm(vec2 p) {
    float v = 0.0;
    float amp = 0.5;
    for (int i = 0; i < 4; i++) {
      v += amp * noise(p);
      p = p * 2.04 + vec2(13.7, 9.2);
      amp *= 0.5;
    }
    return v;
  }

  void main() {
    vec3 dir = normalize(vWorldPos);
    float h = clamp(dir.y, 0.0, 1.0);

    // Sunny vibrant sky palette -> dramatic emerald/slate supercell storm palette
    vec3 sunnyZenith  = vec3(0.16, 0.48, 0.90);
    vec3 sunnyHorizon = vec3(0.75, 0.90, 0.99);

    vec3 stormZenith  = vec3(0.08, 0.14, 0.22);
    vec3 stormMid     = vec3(0.14, 0.26, 0.28); // authentic supercell teal-green tint!
    vec3 stormHorizon = vec3(0.34, 0.38, 0.42);

    vec3 zenith  = mix(sunnyZenith, stormZenith, uStorm);
    vec3 horizon = mix(sunnyHorizon, stormHorizon, uStorm);

    vec3 col = mix(horizon, zenith, pow(h, 0.58));
    // Add subtle tornado-sky emerald band mid-altitude during strong storms
    float midBand = exp(-pow((h - 0.24) * 4.5, 2.0));
    col = mix(col, stormMid, midBand * uStorm * 0.55);

    // Warm sun glow (fades as storm clouds cover sky)
    float sunDot = max(dot(dir, normalize(uSunDir)), 0.0);
    float sunGlow = pow(sunDot, 10.0) * 0.45 + pow(sunDot, 180.0) * 1.4;
    col += vec3(1.0, 0.93, 0.76) * sunGlow * (1.0 - uStorm * 0.82);

    // Animated procedural sky clouds projected onto upper hemisphere
    if (dir.y > 0.03) {
      vec2 uv = dir.xz / (dir.y + 0.22) * 1.45;
      float t = uTime * (0.025 + uStorm * 0.055);
      float n1 = fbm(uv + vec2(t, t * 0.45));
      float n2 = fbm(uv * 1.9 - vec2(t * 0.8, -t * 0.6));
      float cloud = smoothstep(mix(0.48, 0.22, uStorm), mix(0.82, 0.68, uStorm), n1 * 0.65 + n2 * 0.35);
      float horizonFade = smoothstep(0.03, 0.24, dir.y);

      vec3 cloudBright = mix(vec3(1.0, 0.99, 0.97), vec3(0.32, 0.40, 0.46), uStorm);
      vec3 cloudDark   = mix(vec3(0.72, 0.80, 0.90), vec3(0.11, 0.16, 0.21), uStorm);
      vec3 cloudCol = mix(cloudDark, cloudBright, smoothstep(0.2, 0.8, n2));

      // Sheet lightning illuminates cloud undersides dramatically!
      cloudCol += vec3(0.75, 0.90, 1.0) * uLightning * (0.45 + n1 * 0.9);
      col = mix(col, cloudCol, cloud * horizonFade * mix(0.68, 0.94, uStorm));
    }

    // Distant warm horizon atmospheric scatter
    float horizonMist = pow(1.0 - h, 5.0);
    col = mix(col, mix(vec3(0.86, 0.92, 0.98), vec3(0.28, 0.35, 0.39), uStorm), horizonMist * 0.45);
    col += vec3(0.6, 0.8, 1.0) * uLightning * 0.18;

    gl_FragColor = vec4(col, 1.0);
  }
`,
  RAIN_VERT = `
  attribute float aSpeed;
  attribute float aPhase;
  uniform float uTime;
  uniform float uStorm;
  uniform vec3 uFocus;
  varying float vAlpha;

  void main() {
    vec3 p = position;
    // Wrap rain box seamlessly around tornado focus
    float box = 160.0;
    float fall = mod(p.y - uTime * (45.0 + aSpeed * 32.0 + uStorm * 30.0), 90.0);
    float windDrift = uTime * (16.0 + uStorm * 28.0);
    p.x = mod(p.x + windDrift - uFocus.x + box * 0.5, box) - box * 0.5 + uFocus.x;
    p.z = mod(p.z + windDrift * 0.4 - uFocus.z + box * 0.5, box) - box * 0.5 + uFocus.z;
    p.y = fall;

    vec4 mvPos = modelViewMatrix * vec4(p, 1.0);
    gl_Position = projectionMatrix * mvPos;
    gl_PointSize = clamp((38.0 + aPhase * 22.0) / max(-mvPos.z, 1.0), 1.5, 5.0);
    vAlpha = smoothstep(0.28, 0.85, uStorm) * smoothstep(0.0, 10.0, fall) * 0.48;
  }
`,
  RAIN_FRAG = `
  varying float vAlpha;
  void main() {
    vec2 c = gl_PointCoord - 0.5;
    // Elongated wind-slanted raindrop/mist streak
    float streak = exp(-(c.x * c.x * 26.0 + c.y * c.y * 4.0));
    if (streak < 0.05) discard;
    gl_FragColor = vec4(0.82, 0.92, 1.0, streak * vAlpha);
  }
`
class EnvironmentSystem {
  sunLight
  hemiLight
  rimLight
  stormFlashLight
  fog
  skyMesh
  skyMat
  rainPoints
  rainMat
  stormCurrent = 0.05
  lightningIntensity = 0
  lightningCooldown = 5
  sunOffset = new Vector3(78, 118, 64)
  cSunDay = new Color('#fff5e0')
  cSunStorm = new Color('#9fb7c9')
  cSkyDay = new Color('#8ec5fc')
  cSkyStorm = new Color('#34525a')
  cGroundDay = new Color('#4a6652')
  cGroundStorm = new Color('#1f2930')
  cFogDay = new Color('#bddcf5')
  cFogStorm = new Color('#394b52')
  cFlash = new Color('#d8eeff')
  onLightningStrike
  constructor(t) {
    ;((this.fog = new FogExp2('#bddcf5', 0.0022)), (t.fog = this.fog))
    const e = new SphereGeometry(520, 32, 20)
    ;((this.skyMat = new ShaderMaterial({
      vertexShader: SKY_VERT,
      fragmentShader: SKY_FRAG,
      side: BackSide,
      depthWrite: !1,
      uniforms: {
        uTime: { value: 0 },
        uStorm: { value: 0.05 },
        uLightning: { value: 0 },
        uSunDir: { value: this.sunOffset.clone().normalize() },
      },
    })),
      (this.skyMesh = new Mesh(e, this.skyMat)),
      t.add(this.skyMesh),
      (this.hemiLight = new HemisphereLight(this.cSkyDay, this.cGroundDay, 1.05)),
      t.add(this.hemiLight),
      (this.sunLight = new DirectionalLight('#fff5e0', 2.25)),
      this.sunLight.position.copy(this.sunOffset),
      (this.sunLight.castShadow = !0),
      this.sunLight.shadow.mapSize.set(2048, 2048),
      (this.sunLight.shadow.camera.near = 20),
      (this.sunLight.shadow.camera.far = 320))
    const s = 105
    ;((this.sunLight.shadow.camera.left = -s),
      (this.sunLight.shadow.camera.right = s),
      (this.sunLight.shadow.camera.top = s),
      (this.sunLight.shadow.camera.bottom = -s),
      (this.sunLight.shadow.bias = -45e-5),
      (this.sunLight.shadow.normalBias = 0.035),
      t.add(this.sunLight),
      t.add(this.sunLight.target),
      (this.rimLight = new DirectionalLight('#7dd3fc', 0.55)),
      this.rimLight.position.set(-70, 50, -80),
      t.add(this.rimLight),
      (this.stormFlashLight = new PointLight('#bae6fd', 0, 240, 1.4)),
      this.stormFlashLight.position.set(0, 65, 0),
      t.add(this.stormFlashLight))
    const o = 900,
      a = new Float32Array(o * 3),
      h = new Float32Array(o),
      n = new Float32Array(o)
    for (let d = 0; d < o; d++)
      ((a[d * 3 + 0] = (Math.random() - 0.5) * 160),
        (a[d * 3 + 1] = Math.random() * 90),
        (a[d * 3 + 2] = (Math.random() - 0.5) * 160),
        (h[d] = Math.random()),
        (n[d] = Math.random()))
    const i = new BufferGeometry()
    ;(i.setAttribute('position', new BufferAttribute(a, 3)),
      i.setAttribute('aSpeed', new BufferAttribute(h, 1)),
      i.setAttribute('aPhase', new BufferAttribute(n, 1)),
      (this.rainMat = new ShaderMaterial({
        vertexShader: RAIN_VERT,
        fragmentShader: RAIN_FRAG,
        transparent: !0,
        depthWrite: !1,
        blending: AdditiveBlending,
        uniforms: { uTime: { value: 0 }, uStorm: { value: 0.05 }, uFocus: { value: new Vector3() } },
      })),
      (this.rainPoints = new Points(i, this.rainMat)),
      (this.rainPoints.frustumCulled = !1),
      t.add(this.rainPoints))
  }
  triggerFlash(t = 1, e) {
    ;((this.lightningIntensity = Math.max(this.lightningIntensity, clamp(t, 0.3, 1))),
      e && this.stormFlashLight.position.set(e.x, 58, e.z))
  }
  update(t, e, s, o, a) {
    ;((this.stormCurrent = lerp(this.stormCurrent, s, 1 - Math.exp(-t * 1.3))),
      this.stormCurrent > 0.38 &&
        !a &&
        ((this.lightningCooldown -= t),
        this.lightningCooldown <= 0 &&
          ((this.lightningIntensity = 0.55 + this.stormCurrent * 0.45),
          this.stormFlashLight.position.set(
            o.x + (Math.random() - 0.5) * 65,
            55 + Math.random() * 35,
            o.z + (Math.random() - 0.5) * 65,
          ),
          this.onLightningStrike?.(this.lightningIntensity),
          (this.lightningCooldown = lerp(11, 4.2, this.stormCurrent) + Math.random() * 4.5))),
      (this.lightningIntensity = Math.max(0, this.lightningIntensity - t * 2.4)),
      (this.skyMat.uniforms.uTime.value = e),
      (this.skyMat.uniforms.uStorm.value = this.stormCurrent),
      (this.skyMat.uniforms.uLightning.value = this.lightningIntensity),
      this.skyMesh.position.set(o.x, 0, o.z),
      (this.rainMat.uniforms.uTime.value = e),
      (this.rainMat.uniforms.uStorm.value = this.stormCurrent),
      this.rainMat.uniforms.uFocus.value.copy(o),
      this.sunLight.color.copy(this.cSunDay).lerp(this.cSunStorm, this.stormCurrent),
      (this.sunLight.intensity = lerp(2.3, 1.15, this.stormCurrent) + this.lightningIntensity * 1.1),
      this.hemiLight.color.copy(this.cSkyDay).lerp(this.cSkyStorm, this.stormCurrent),
      this.hemiLight.groundColor.copy(this.cGroundDay).lerp(this.cGroundStorm, this.stormCurrent),
      (this.hemiLight.intensity = lerp(1.05, 0.72, this.stormCurrent) + this.lightningIntensity * 0.45),
      (this.rimLight.intensity = lerp(0.5, 0.95, this.stormCurrent)),
      (this.stormFlashLight.intensity = this.lightningIntensity * 320),
      this.fog.color
        .copy(this.cFogDay)
        .lerp(this.cFogStorm, this.stormCurrent)
        .lerp(this.cFlash, this.lightningIntensity * 0.25),
      (this.fog.density = lerp(0.0019, 0.0041, this.stormCurrent)))
    const h = 2,
      n = Math.round(o.x / h) * h,
      i = Math.round(o.z / h) * h
    ;(this.sunLight.target.position.set(n, 0, i),
      this.sunLight.position.set(n + this.sunOffset.x, this.sunOffset.y, i + this.sunOffset.z))
    const d = lerp(96, 138, this.stormCurrent)
    return (
      Math.abs(this.sunLight.shadow.camera.right - d) > 2 &&
        ((this.sunLight.shadow.camera.left = -d),
        (this.sunLight.shadow.camera.right = d),
        (this.sunLight.shadow.camera.top = d),
        (this.sunLight.shadow.camera.bottom = -d),
        this.sunLight.shadow.camera.updateProjectionMatrix()),
      this.lightningIntensity
    )
  }
  dispose(t) {
    ;(t.remove(
      this.skyMesh,
      this.rainPoints,
      this.sunLight,
      this.sunLight.target,
      this.hemiLight,
      this.rimLight,
      this.stormFlashLight,
    ),
      this.skyMesh.geometry.dispose(),
      this.skyMat.dispose(),
      this.rainPoints.geometry.dispose(),
      this.rainMat.dispose())
  }
}

export { EnvironmentSystem }
