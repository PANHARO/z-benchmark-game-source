import * as T from 'three'
import { Batch, glowMap, TAU, seedRandom, clamp } from './graphics.js'

import { atmosphere } from './atmosphere.js'

const vertex = `
uniform float clock;
uniform vec2 lean;
varying vec3 vP;
varying vec2 vPolar;
varying float vInner;
void main(){
  float a=uv.x*6.2831853;
  float t=uv.y*1.25;
  float inside=max(0.,t-1.)*4.;
  float h=min(1.,t);
  float spin=a+clock*(1.75-.72*h);
  float ridge=sin(3.*spin-29.*h+1.25*sin(h*10.+clock));
  float b=sin(7.*spin-54.*h+.44*sin(spin+clock));
  float noise=sin(spin*4.+h*7.)*.5+sin(6.*spin-8.*h)*.3+sin(10.*spin-31.*h)*.16;
  float r=.7+2.75*sqrt(h+.004)+1.1*h+3.52*h*h*h;
  r*=1.+.059*ridge+.027*b+.036*noise;
  r+=1.04*exp(-h*28.);
  r*=1.-inside*inside;
  float y=h*17.5 + (.33*noise+.38*sin(spin*2.-3.))*h*h;
  y+=1.12*sin(inside*3.14159)-inside*inside*3.5;
  vec2 bend=vec2(sin(h*6.4+clock*.94)*1.05,cos(h*6.-clock*.71)*.67)*sin(h*2.8);
  vec2 xz=vec2(cos(a),sin(a))*r+bend+lean*h*h;
  vP=vec3(xz.x,y,xz.y);
  vPolar=vec2(a,h);
  vInner=inside;
  gl_Position=projectionMatrix*modelViewMatrix*vec4(vP,1.);
}`
const fragment = `
uniform float clock;
uniform float flash;
varying vec3 vP;
varying vec2 vPolar;
varying float vInner;
float hash(vec2 p) {
  vec3 q=fract(p.xyx*.1031);
  q+=dot(q,q.yzx+33.33);
  return fract((q.x+q.y)*q.z);
}
float noise(vec2 p) {
  vec2 i=floor(p); vec2 f=fract(p);
  f=f*f*(3.-2.*f);
  return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),f.x),f.y);
}
void main(){
  float a=vPolar.x,h=vPolar.y;
  float spin=a+clock*(1.75-.72*h);
  float u=spin-h*9.67+.42*sin(h*10.+clock)-vInner*2.;
  float q=noise(vec2(cos(u),sin(u))*2.8+h*3.);
  float streak=noise(vec2(cos(u),sin(u))*13.+h*11.);
  float n=noise(vec2(cos(u),sin(u))*38.+h*22.);
  float curl=sin(3.*u+q*.75)*.52+sin(7.*spin-54.*h+.44*sin(spin+clock)-vInner*6.+q)*.23;
  float turbulent=noise(vP.xz*1.12+vec2(vP.y*2.1,clock*1.28));
  float light=cos(a-2.1)*.37+.34*curl+.21*q+.21*streak+.062*n+.19*h+.105*turbulent;
  light+=.13*sin(12.*u+cos(spin)+2.*q);
  light-=smoothstep(.26,.83,vInner)*.77;
  light+=.27*pow(max(sin(4.*spin-6.*vInner+2.*q),0.),3.)*vInner;
  vec3 deep=vec3(.065,.058,.18);
  vec3 mid=vec3(.215,.166,.46);
  vec3 lit=vec3(.535,.437,.88);
  vec3 col=mix(deep,mid,smoothstep(-.38,.43,light));
  col=mix(col,lit,smoothstep(.37,1.14,light));
  col+=vec3(.22,.21,.19)*smoothstep(1.05,1.41,light);
  float rim=pow(1.-abs(cos(a-1.05)),3.);
  col+=vec3(.16,.095,.29)*rim*(1.-vInner);
  col+=vec3(.37,.32,.41)*(1.-smoothstep(.02,.52,h))*(.4+q);
  col+=vec3(.38,.53,.7)*flash*(.35+q);
  gl_FragColor=vec4(col,1.);
}`

function trails(count, rng) {
  const steps = 32
  const geometry = new T.BufferGeometry()
  const positions = new Float32Array(count * (steps + 1) * 6)
  const colors = new Float32Array(count * (steps + 1) * 6)
  const indices = [],
    curves = []
  const palette = [0x9f86ff, 0xbbb0ff, 0x8561ed, 0xf1eaff, 0xd5ccff, 0xffffff]
  for (let i = 0; i < count; i++) {
    const h = rng()
    const air = i < 20,
      dust = i >= 20 && i < 29
    const col = new T.Color(palette[Math.floor(rng() * palette.length)])
    const width = air ? 0.03 + rng() * 0.084 : 0.035 + rng() ** 2 * 0.2
    curves.push({
      base: dust ? 0.015 + rng() * 0.09 : i < 7 ? 0.944 + h * 0.056 : 0.05 + h * 0.935,
      phase: rng() * TAU,
      speed: 1.2 + rng() * 1.15,
      reach: air ? 1.8 + rng() * 3.3 : dust ? 0.95 + rng() * 2.65 : 0.14 + rng() * 0.72,
      length: air || dust ? 1.1 + rng() * 2.85 : 0.48 + rng() * 2.4,
      width,
    })
    for (let j = 0; j <= steps; j++) {
      const k = (i * (steps + 1) + j) * 2
      if (j < steps) indices.push(k, k + 1, k + 2, k + 2, k + 1, k + 3)
      const alpha = Math.sin((j / steps) * Math.PI)
      for (let l = 0; l < 2; l++)
        col
          .clone()
          .multiplyScalar(0.4 + 0.65 * alpha)
          .toArray(colors, (k + l) * 3)
    }
  }
  geometry.setIndex(indices)
  geometry.setAttribute('position', new T.BufferAttribute(positions, 3).setUsage(T.DynamicDrawUsage))
  geometry.setAttribute('color', new T.BufferAttribute(colors, 3))
  const mesh = new T.Mesh(
    geometry,
    new T.MeshBasicMaterial({
      vertexColors: true,
      side: T.DoubleSide,
      transparent: true,
      opacity: 0.87,
      depthWrite: false,
      fog: false,
    }),
  )
  mesh.frustumCulled = false
  mesh.renderOrder = 3
  function update(time, lean) {
    let k = 0
    for (const l of curves) {
      const base = l.base + 0.02 * Math.sin(time * 2 + l.phase)
      const theta = l.phase - time * l.speed
      for (let j = 0; j <= steps; j++) {
        const f = j / steps,
          a = theta + f * l.length
        const t = clamp(base + (f - 0.5) * l.length * 0.078, 0.01, 1)
        const r =
          0.7 +
          2.75 * Math.sqrt(t + 0.004) +
          1.1 * t +
          3.52 * t * t * t +
          l.reach +
          0.19 * Math.sin(3 * a + time * 4)
        const x =
          Math.cos(a) * r + lean.x * t * t + Math.sin(t * 6.4 + time * 0.94) * 1.05 * Math.sin(t * 2.8)
        const z =
          Math.sin(a) * r + lean.y * t * t + Math.cos(t * 6 - time * 0.71) * 0.67 * Math.sin(t * 2.8)
        const y = t * 17.5 + 0.19 * Math.cos(a * 2 + time)
        const w = l.width * Math.sin(f * Math.PI) ** 0.77
        positions[k++] = x
        positions[k++] = y - w
        positions[k++] = z
        positions[k++] = x
        positions[k++] = y + w
        positions[k++] = z
      }
    }
    geometry.attributes.position.needsUpdate = true
  }
  return { mesh, update }
}

export function makeFunnel(scene) {
  const rng = seedRandom(3224)
  const root = new T.Group()
  scene.add(root)
  const lean = new T.Vector2()
  const uniforms = { clock: { value: 0 }, lean: { value: lean }, flash: { value: 0 } }
  const skin = new T.ShaderMaterial({
    uniforms,
    vertexShader: vertex,
    fragmentShader: fragment,
    side: T.DoubleSide,
  })
  const funnel = new T.Mesh(new T.PlaneGeometry(1, 1, 112, 108), skin)
  funnel.frustumCulled = false
  // A tapered shadow follows the actual animated funnel, including its wind lean.
  funnel.castShadow = true
  funnel.customDepthMaterial = new T.ShaderMaterial({
    uniforms,
    vertexShader: vertex,
    fragmentShader: '#include <packing>\nvoid main(){gl_FragColor=packDepthToRGBA(gl_FragCoord.z);}',
    side: T.DoubleSide,
  })
  root.add(funnel)
  const ribbons = trails(83, rng)
  root.add(ribbons.mesh)
  const storm = atmosphere(root, rng)
  const dust = []
  const dustMaterial = [0xb499ae, 0x927fa8, 0xffddc3, 0xc5b6ff].map(
    (color) => new T.SpriteMaterial({ map: glowMap, color, opacity: 0.72, depthWrite: false }),
  )
  for (let i = 0; i < 42; i++) {
    const p = new T.Sprite(dustMaterial[i % 4])
    dust.push(p)
    root.add(p)
  }
  const floaters = new Batch(root, 'box', 160)
  const scrap = [
    0x583f59, 0x192038, 0xe09551, 0x4a8142, 0xffedd0, 0x454264, 0x454264, 0x2c233c, 0xa75940, 0x433870,
  ]
  const particles = Array.from({ length: 184 }, (_, i) => ({
    a: rng() * TAU,
    t: rng(),
    size: (i % 6 === 0 ? 0.36 : 0.042) + rng() * 0.18,
    rate: 1.32 + rng() * 2.67,
    range: rng() ** 1.2 * 5.55,
    color: scrap[i % scrap.length],
  }))
  const shadow = new T.Mesh(
    new T.PlaneGeometry(1, 1),
    new T.MeshBasicMaterial({
      color: 0x1b1133,
      map: glowMap,
      opacity: 0.84,
      transparent: true,
      depthWrite: false,
    }),
  )
  shadow.rotation.x = -Math.PI / 2
  shadow.scale.set(19, 21, 1)
  shadow.position.set(1, 0.37, -1)
  root.add(shadow)
  const flash = new T.PointLight(0xba8aff, 25, 10, 1.7)
  flash.position.y = 3.2
  root.add(flash)
  const ring = new T.Mesh(
    new T.RingGeometry(0.96, 1, 96),
    new T.MeshBasicMaterial({
      color: 0xffefb2,
      side: T.DoubleSide,
      transparent: true,
      depthWrite: false,
    }),
  )
  ring.rotation.x = -Math.PI / 2
  ring.position.y = 0.43
  root.add(ring)
  function update(x, z, vx, vz, scale, time, burst, hit, dt) {
    root.position.set(x, 0, z)
    root.scale.setScalar(scale)
    lean.lerp(new T.Vector2(-vx * 0.116, -vz * 0.116), 1 - Math.exp(-dt * 4))
    uniforms.clock.value = time
    uniforms.flash.value = hit * 0.4 + burst * 0.6
    flash.intensity = 32 + hit * 86 + burst * 94
    ring.visible = burst > 0
    ring.material.opacity = burst
    ring.scale.setScalar(14 * (1 - burst) + 1)
    ribbons.update(time, lean)
    storm.update(time, lean, hit * 0.58 + burst)
    for (let i = 0; i < dust.length; i++) {
      const t = (time * 0.65 + i * 0.12345) % 1
      const a = i * 2.38 - time * 2.3
      const r = 1.3 + 3.36 * t
      const p = dust[i]
      p.position.set(Math.cos(a) * r, 0.53 + t * t * 1.54, Math.sin(a) * r)
      p.scale.setScalar(Math.sin(t * Math.PI) * 4.75)
    }
    for (const p of particles) {
      const t = (p.t + time * 0.128) % 1
      const a = p.a - time * p.rate * (1 - p.t * 0.22)
      const r = 1.93 + 3.8 * t + 3.52 * t * t * t + p.range
      const w = p.size * Math.min(1, t * 20, (1 - t) * 16)
      floaters.put(
        Math.cos(a) * r + lean.x * t * t,
        t * 17.9 + 0.39,
        Math.sin(a) * r + lean.y * t * t,
        w * 1.56,
        w,
        w * 0.63,
        p.color,
        a * 2,
        a,
        a * 0.63,
      )
    }
    floaters.flush()
  }
  return { update }
}
