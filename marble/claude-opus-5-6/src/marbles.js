// All marbles in one instanced draw call. Three finishes share a shader: cat's-eye glass
// (ray-marched vanes with real refraction of the studio), polished metal, and swirled agate.
import * as THREE from 'three';
import { R, } from './layout.js';
import { MAX } from './physics.js';

// kind: 0 glass, 1 metal, 2 agate
const PALETTE = [
  [0, 0x1b4fe0, 0xffffff], [0, 0x0a9a6b, 0xf4d35e], [0, 0xe0442e, 0xffc7a8], [0, 0xf0a31c, 0xfff3d0], [0, 0x18a8c9, 0x0d2b8f],
  [1, 0xe8ebef, 0x30343b], [1, 0xe0a445, 0x4a3010], [1, 0xe8ebef, 0x30343b],
  [2, 0xf3efe6, 0x2f6f8f], [2, 0x20262e, 0xd9dde3], [2, 0xb3202f, 0xf6e3d6],
];

export class Marbles {
  constructor() {
    const geo = new THREE.SphereGeometry(1, 36, 24);
    const A = this.a = new THREE.InstancedBufferAttribute(new Float32Array(MAX * 4), 4);
    const C = this.b = new THREE.InstancedBufferAttribute(new Float32Array(MAX * 4), 4);
    A.setUsage(THREE.DynamicDrawUsage); C.setUsage(THREE.DynamicDrawUsage);
    geo.setAttribute('aA', A); geo.setAttribute('aB', C);
    const mat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.08, metalness: 0 });
    mat.onBeforeCompile = (sh) => {
      sh.vertexShader = sh.vertexShader
        .replace('#include <common>', `#include <common>
          attribute vec4 aA; attribute vec4 aB; varying vec4 vA; varying vec4 vB; varying vec3 vO; varying vec3 vRo; varying vec3 vWn; varying vec3 vWd; varying mat3 vM;`)
        .replace('#include <project_vertex>', `#include <project_vertex>
          vA = aA; vB = aB; vO = position;
          mat3 rotM = mat3(instanceMatrix); rotM /= length(rotM[0]) + 1e-6;
          vec3 wp = (modelMatrix * instanceMatrix * vec4(position, 1.0)).xyz;
          vWd = wp - cameraPosition; vWn = rotM * position; vRo = transpose(rotM) * vWd; vM = rotM;`);
      sh.fragmentShader = sh.fragmentShader
        .replace('#include <common>', `#include <common>
          varying vec4 vA; varying vec4 vB; varying vec3 vO; varying vec3 vRo; varying vec3 vWn; varying vec3 vWd; varying mat3 vM;
          float swirl(vec3 p, float s) {
            p += 0.45 * sin(p.yzx * 2.7 + s) ; p += 0.22 * sin(p.zxy * 5.3 + s * 1.7);
            return p.y * 3.1 + p.x * 1.2;
          }`)
        .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = roughness;')
        .replace('#include <metalnessmap_fragment>', `float metalnessFactor = 0.0;
          vec3 oN = normalize(vO);
          if (vA.w < 0.5) { diffuseColor.rgb = vec3(0.0); roughnessFactor = 0.03; }
          else if (vA.w < 1.5) {
            float g = min(abs(oN.y), abs(oN.x * 0.8 + oN.z * 0.6));
            float line = 1.0 - smoothstep(0.022, 0.034, g);
            diffuseColor.rgb = mix(vA.rgb, vB.rgb, line); metalnessFactor = 1.0; roughnessFactor = mix(0.07, 0.45, line);
          } else {
            float q = swirl(oN, vB.w), f = 0.5 + 0.5 * sin(q * 2.3), w = fwidth(q) * 1.4;
            float band = smoothstep(0.62 - w, 0.68 + w, f) + 0.35 * smoothstep(0.90 - w, 0.94 + w, 0.5 + 0.5 * sin(q * 5.1 + 1.0));
            diffuseColor.rgb = mix(vA.rgb, vB.rgb, clamp(band, 0.0, 1.0)); roughnessFactor = 0.1;
          }`)
        .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
          #ifdef ENVMAP_TYPE_PMREM
          if (vA.w < 0.5) {
            vec3 n = normalize(vO), rd = refract(normalize(vRo), n, 1.0 / 1.5);
            float L = -2.0 * dot(n, rd), dt = L / 18.0, acc = 0.0; vec3 col = vec3(0.0);
            for (int i = 0; i < 18; i++) {
              vec3 p = n + rd * (float(i) + 0.5) * dt;
              float r = length(p.xz), a = atan(p.z, p.x) + p.y * 2.1 + vB.w;
              float v = abs(sin(a * 1.5)) * r;
              float d = smoothstep(0.13, 0.05, v) * smoothstep(0.70, 0.60, r) * smoothstep(0.86, 0.72, abs(p.y));
              float o = clamp(d * dt * 16.0, 0.0, 1.0) * (1.0 - acc);
              vec3 c = mix(vA.rgb, vB.rgb, smoothstep(0.30, 0.55, r) * step(0.0, sin(a * 1.5) + 0.9));
              col += c * (0.75 + 0.35 * p.y) * o; acc += o;
            }
            vec3 wn = normalize(vWn), wd = refract(normalize(vWd), wn, 1.0 / 1.5);
            vec3 ne = normalize(wn + wd * L), wo = refract(wd, -ne, 1.5);
            if (dot(wo, wo) < 0.1) wo = reflect(wd, -ne);
            vec3 bgc = textureLod(envMap, envMapRotation * wo, 1.2).rgb * envMapIntensity;
            vec3 irr = textureLod(envMap, envMapRotation * wn, ENVMAP_MAX_LOD).rgb * envMapIntensity;
            vec3 tint = mix(vec3(0.93, 0.98, 0.97), pow(vA.rgb, vec3(0.45)), 0.42);
            float fr = 1.0 - pow(1.0 - saturate(dot(-normalize(vWd), wn)), 4.0) * 0.8;
            #if NUM_DIR_LIGHTS > 0
              irr += directionalLights[0].color * 0.16;
            #endif
            totalEmissiveRadiance += (mix(bgc * pow(tint, vec3(L * 0.8)), col / max(acc, 0.001) * irr * 1.15, acc)) * fr;
          }
          #endif`);
    };
    const mesh = this.mesh = new THREE.InstancedMesh(geo, mat, MAX);
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    mesh.castShadow = mesh.receiveShadow = true; mesh.frustumCulled = false; mesh.count = 0;
    this.styles = new Map(); this.born = new Map(); this.ghosts = [];
    this.m = new THREE.Matrix4(); this.q = new THREE.Quaternion(); this.p = new THREE.Vector3(); this.s = new THREE.Vector3();
  }
  style(id) {
    let s = this.styles.get(id);
    if (!s) {
      const [k, a, b] = PALETTE[(id * 7 + Math.floor(id / PALETTE.length) * 3) % PALETTE.length], A = new THREE.Color(a), B = new THREE.Color(b);
      s = [A.r, A.g, A.b, k, B.r, B.g, B.b, ((id * 137.5) % 360) * 0.0174533]; this.styles.set(id, s);
    }
    return s;
  }
  // Marbles never pop in or out: they scale up on arrival and shrink away on removal.
  spawned(id, t) { this.born.set(id, t); }
  removed(w, i) { if (this.ghosts.length < 60) this.ghosts.push({ id: w.id[i], x: w.px[i], y: w.py[i], z: w.pz[i], q: [...w.q.slice(i * 4, i * 4 + 4)], life: 1 }); this.styles.size > 4000 && this.styles.clear(); }
  sync(w, now, dt) {
    let c = 0;
    const put = (id, x, y, z, q, o, k) => {
      this.m.compose(this.p.set(x, y, z), this.q.set(q[o], q[o + 1], q[o + 2], q[o + 3]), this.s.setScalar(R * k));
      this.mesh.setMatrixAt(c, this.m);
      const s = this.style(id); this.a.array.set(s.slice(0, 4), c * 4); this.b.array.set(s.slice(4), c * 4); c++;
    };
    for (let i = 0; i < w.n; i++) {
      let k = 1; const b = this.born.get(w.id[i]);
      if (b !== undefined) { const t = Math.min(1, (now - b) / 0.3); k = 1 - (1 - t) ** 3; if (t >= 1) this.born.delete(w.id[i]); }
      put(w.id[i], w.px[i], w.py[i], w.pz[i], w.q, i * 4, Math.max(0.01, k));
    }
    for (let i = this.ghosts.length - 1; i >= 0; i--) {
      const g = this.ghosts[i]; g.life -= dt * 4; if (g.life <= 0) { this.ghosts.splice(i, 1); continue; }
      if (c < MAX) put(g.id, g.x, g.y, g.z, g.q, 0, g.life);
    }
    this.mesh.count = c; this.mesh.instanceMatrix.needsUpdate = true; this.a.needsUpdate = true; this.b.needsUpdate = true;
  }
}
