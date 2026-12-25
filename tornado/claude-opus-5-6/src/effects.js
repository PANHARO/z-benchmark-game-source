import * as THREE from 'three';
import { U } from './materials.js';
import { TAU, WATER_Y, rnd } from './util.js';

/** GPU ring-buffer billboards: the CPU only writes a particle once, when it is born */
class Billboards {
  constructor(scene, tex, cap, additive, order) {
    this.cap = cap; this.cur = 0; const g = new THREE.InstancedBufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3)); g.setIndex([0, 1, 2, 0, 2, 3]); g.instanceCount = cap;
    this.a = {}; for (const [k, n] of [['aP', 4], ['aV', 4], ['aC', 4], ['aS', 4]]) { const at = new THREE.InstancedBufferAttribute(new Float32Array(cap * n), n); at.setUsage(THREE.DynamicDrawUsage); g.setAttribute(k, at); this.a[k] = at; }
    for (let i = 0; i < cap; i++) this.a.aP.array[i * 4 + 3] = -1e4;
    const m = new THREE.ShaderMaterial({
      uniforms: { uTime: U.uTime, uPuff: { value: tex }, uStorm: U.uStorm, uFogCol: U.uFogCol, uFogDen: U.uFogDen, uTor: U.uTor, uTop: U.uTop }, transparent: true, depthWrite: false, blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
      vertexShader: `attribute vec4 aP, aV, aC, aS; uniform float uTime, uStorm; uniform vec4 uTor, uTop; varying vec2 vQ, vOff; varying vec4 vC; varying float vD; varying float vSh;
        void main(){ float age = uTime-aP.w, k = age/aV.w; if (k < 0. || k > 1.) { gl_Position = vec4(2.,2.,2.,1.); return; }
          float dr = aS.y; vec3 p = aP.xyz + aV.xyz*(1.-exp(-dr*age))/dr; p.y += aS.z*age*age*.5; ${additive ? 'if (p.y < .1) p.y = .1;' : ''}
          ${additive ? '' : `vec2 d = p.xz-uTor.xy; float r = length(d), s = uTop.w*exp(-r/(uTor.z*2.2+5.))*age; float cs = cos(s*2.4), sn = sin(s*2.4); d = mat2(cs,sn,-sn,cs)*d*(1.-min(.45,s*.3)); p.xz = uTor.xy+d; p.y += s*uTor.z*1.3;`}
          float size = aS.x*(${additive ? '1.-k*.55' : '.45+.9*sqrt(k)'}); vec4 mv = viewMatrix*vec4(p,1.); float ro = aS.w*6.28+age*(aS.w-.5)*1.4; mat2 m = mat2(cos(ro),-sin(ro),sin(ro),cos(ro)); mv.xy += m*position.xy*size;
          vQ = position.xy; vOff = step(.5,fract(vec2(aS.w*7.,aS.w*13.))); vD = -mv.z; vSh = ${additive ? '1.' : 'mix(1.,.46,uStorm)'}; vC = aC; vC.a *= ${additive ? '1.-k*k' : 'smoothstep(0.,.08,k)*(1.-k)*(1.-k*.3)*smoothstep(size*.5,size*2.+3.,vD)'}; gl_Position = projectionMatrix*mv; }`,
      fragmentShader: `uniform sampler2D uPuff; uniform vec3 uFogCol; uniform float uFogDen; varying vec2 vQ, vOff; varying vec4 vC; varying float vD, vSh;
        void main(){ vec4 t = texture2D(uPuff,(vQ*.98*.5+.5+vOff)*.5); vec3 c = vC.rgb*vSh*(.4+t.r*.95); float a = vC.a*t.a; if (a < .004) discard; float f = 1.-exp(-uFogDen*uFogDen*vD*vD); ${additive ? 'c *= 1.-f;' : 'c = mix(c,uFogCol,f);'} gl_FragColor = vec4(c,a);
          #include <colorspace_fragment>
        }`,
    });
    this.mesh = new THREE.Mesh(g, m); this.mesh.frustumCulled = false; this.mesh.renderOrder = order; scene.add(this.mesh); this.lo = 1e9; this.hi = -1;
  }
  emit(x, y, z, vx, vy, vz, size, life, r, g, b, al, drag, grav) {
    const i = this.cur; this.cur = (i + 1) % this.cap; const { aP, aV, aC, aS } = this.a;
    aP.array.set([x, y, z, U.uTime.value], i * 4); aV.array.set([vx, vy, vz, life], i * 4); aC.array.set([r, g, b, al], i * 4); aS.array.set([size, drag, grav, Math.random()], i * 4);
    if (i < this.lo) this.lo = i; if (i > this.hi) this.hi = i;
  }
  flush() { if (this.hi < 0) return; for (const k in this.a) { const a = this.a[k]; a.addUpdateRange(this.lo * 4, (this.hi - this.lo + 1) * 4); a.needsUpdate = true; } this.lo = 1e9; this.hi = -1; }
  clear() { for (let i = 0; i < this.cap; i++) this.a.aP.array[i * 4 + 3] = -1e4; this.a.aP.clearUpdateRanges(); this.a.aP.needsUpdate = true; }
}

export class Effects {
  constructor(scene, puffTex) {
    this.scene = scene; this.smoke = new Billboards(scene, puffTex, 1500, false, 13); this.glow = new Billboards(scene, puffTex, 900, true, 14);
    this.budget = 0; this.fountains = []; this.flash = 0; this.bolts = []; this.rings = [];
    this.light = new THREE.PointLight(0xffa040, 0, 140, 1.4); scene.add(this.light); this.lightT = 0; this.lightP = 0;
    this.fireLight = new THREE.PointLight(0xff7a20, 0, 160, 1.3); scene.add(this.fireLight);

    /* rain: a wrapped box of streaks that follows the camera */
    const n = 4200, p = new Float32Array(n * 6), e = new Float32Array(n * 2); for (let i = 0; i < n; i++) { const a = [Math.random(), Math.random(), Math.random()]; p.set([...a, ...a], i * 6); e[i * 2 + 1] = 1; }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(p, 3)); g.setAttribute('aE', new THREE.BufferAttribute(e, 1));
    this.rain = new THREE.LineSegments(g, new THREE.ShaderMaterial({
      uniforms: { uTime: U.uTime, uWet: U.uWet, uFogCol: U.uFogCol, uFlash: U.uFlash, uTor: U.uTor }, transparent: true, depthWrite: false,
      vertexShader: `attribute float aE; uniform float uTime, uWet; uniform vec4 uTor; varying float vA; void main(){ vec3 B = vec3(170.,110.,170.); vec3 v = vec3(-14.,-95.,9.); vec3 q = position*B + v*uTime; vec3 c = cameraPosition; vec3 w = mod(q-c+B*.5, B)-B*.5+c; vec2 d = w.xz-uTor.xy; w += v*.021*aE; w.xz += vec2(-d.y,d.x)/(length(d)+8.)*2.4*aE; vec4 mv = viewMatrix*vec4(w,1.); vA = uWet*(.15+.6*aE)*smoothstep(3.,16.,-mv.z)*step(fract(position.x*91.7), .25+.75*uWet); gl_Position = projectionMatrix*mv; }`,
      fragmentShader: `uniform vec3 uFogCol; uniform float uFlash; varying float vA; void main(){ gl_FragColor = vec4(uFogCol*1.6+vec3(.10,.12,.14)+uFlash*.5, vA*.42);
        #include <colorspace_fragment>
      }`,
    })); this.rain.frustumCulled = false; this.rain.renderOrder = 15; scene.add(this.rain);

    /* shockwave ring */
    const rg = new THREE.PlaneGeometry(2, 2); rg.rotateX(-Math.PI / 2);
    for (let i = 0; i < 3; i++) {
      const m = new THREE.Mesh(rg, new THREE.ShaderMaterial({ uniforms: { uK: { value: 1 }, uC: { value: new THREE.Color(1, 1, 1) }, uNoise: U.uNoise }, transparent: true, depthWrite: false, side: THREE.DoubleSide, vertexShader: `varying vec2 v; void main(){ v = position.xz; gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.); }`, fragmentShader: `varying vec2 v; uniform float uK; uniform vec3 uC; uniform sampler2D uNoise; void main(){ float r = length(v); float n = texture2D(uNoise, v*.9).g; float a = smoothstep(.83,.96,r+(n-.5)*.09)*(1.-smoothstep(.965,1.,r)); a += .035*smoothstep(.5,.95,r)*(1.-smoothstep(.96,1.,r)); gl_FragColor = vec4(uC*.8, a*(1.-uK)*(1.-uK)*.6); }` }));
      m.visible = false; m.renderOrder = 14; m.frustumCulled = false; scene.add(m); this.rings.push({ m, t: 9, d: 1, r: 1 });
    }
    /* lightning ribbons */
    for (let i = 0; i < 6; i++) {
      const bg = new THREE.BufferGeometry(); bg.setAttribute('position', new THREE.BufferAttribute(new Float32Array(90 * 12 * 3), 3)); const m = new THREE.Mesh(bg, new THREE.MeshBasicMaterial({ color: new THREE.Color(3, 4.4, 8.5), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, fog: false }));
      m.frustumCulled = false; m.visible = false; m.renderOrder = 16; scene.add(m); this.bolts.push({ m, t: 0 });
    }
  }
  dust(x, y, z, vx, vy, vz, size, life, r, g, b, a = .55) { if (this.budget <= 0) return; this.budget--; const j = rnd(.8, 1.1); this.smoke.emit(x, y, z, vx, vy, vz, size, life, r * j, g * j, b * j, a, 1.6, .7); }
  dustCell(c, k) { const s = c.M.shards[0], w = c.M.snd === 'glass' ? .5 : .4; this.dust(c.x, c.y, c.z, rnd(-5, 5), rnd(0, 4), rnd(-5, 5), (c.orn ? 2 : 3.6) * k, rnd(1, 2.1), s[0] * w + .30, s[1] * w + .28, s[2] * w + .25, .5); }
  splash(x, z, s) { for (let i = 0; i < 3; i++) this.dust(x, WATER_Y + .5, z, rnd(-3, 3), rnd(6, 13), rnd(-3, 3), s * 1.4, rnd(.6, 1.1), .85, .93, .95, .6); }
  sparks(x, y, z, n, spd, col = [6, 3, .7]) { for (let i = 0; i < n; i++) { const a = Math.random() * TAU, u = rnd(-.2, 1); this.glow.emit(x, y, z, Math.cos(a) * spd * Math.random(), u * spd, Math.sin(a) * spd * Math.random(), rnd(.22, .5), rnd(.5, 1.5), ...col, 1, 1.1, -26); } }
  explosion(x, y, z, k) {
    for (let i = 0; i < 16; i++) { const a = Math.random() * TAU, s = rnd(3, 17) * k; this.glow.emit(x + rnd(-2, 2), y + rnd(-1, 2), z + rnd(-2, 2), Math.cos(a) * s, rnd(2, 20) * k, Math.sin(a) * s, rnd(4, 8.5) * k, rnd(.45, 1.15), rnd(2.4, 4.5), rnd(.6, 1.25), .1, .85, 2.2, 4); }
    for (let i = 0; i < 14; i++) { const a = Math.random() * TAU, s = rnd(3, 13) * k; this.smoke.emit(x, y + 2, z, Math.cos(a) * s, rnd(6, 20) * k, Math.sin(a) * s, rnd(6, 11) * k, rnd(2.2, 4.4), .07, .06, .055, .75, 1.3, 2.2); }
    this.sparks(x, y, z, 30, 34 * k); this.lightP = 900 * k; this.lightT = 1; this.light.color.setRGB(1, .5, .16); this.light.position.set(x, y + 6, z);
  }
  ring(x, z, r, dur, col = [1.4, 1.35, 1.2]) { const g = this.rings.reduce((a, b) => (a.t / a.d > b.t / b.d ? a : b)); g.t = 0; g.d = dur; g.r = r; g.m.position.set(x, .6, z); g.m.material.uniforms.uC.value.setRGB(...col); g.m.visible = true; }
  bolt(x0, y0, z0, x1, y1, z1, w = .55, strike = true) {
    const b = this.bolts.reduce((a, c) => (a.t < c.t ? a : c)), at = b.m.geometry.attributes.position, A = at.array; let o = 0;
    const seg = (a, c, wd) => { if (o + 36 > A.length) return; for (const [px, pz] of [[wd, 0], [0, wd]]) A.set([a[0] - px, a[1], a[2] - pz, a[0] + px, a[1], a[2] + pz, c[0] + px, c[1], c[2] + pz, a[0] - px, a[1], a[2] - pz, c[0] + px, c[1], c[2] + pz, c[0] - px, c[1], c[2] - pz], o), o += 18; };
    const path = (p, q, n, j, wd, br) => { let a = p; for (let i = 1; i <= n; i++) { const t = i / n, s = i === n ? 0 : j, c = [p[0] + (q[0] - p[0]) * t + rnd(-s, s), p[1] + (q[1] - p[1]) * t + rnd(-s, s) * .4, p[2] + (q[2] - p[2]) * t + rnd(-s, s)]; seg(a, c, wd * (1 - t * .45)); if (br && Math.random() < .28) path(c, [c[0] + rnd(-16, 16), c[1] - rnd(8, 24), c[2] + rnd(-16, 16)], 5, 2.2, wd * .4, false); a = c; } };
    path([x0, y0, z0], [x1, y1, z1], 18, 4.5, w, true); A.fill(0, o); at.needsUpdate = true; b.t = .34; b.m.visible = true;
    if (U.uTime.value - (this.flashAt ?? -9) > .55 || U.uTime.value < this.flashAt) { this.flashAt = U.uTime.value; this.flash = Math.max(this.flash, strike ? .38 : .42); } if (strike) { this.sparks(x1, y1 + 1, z1, 22, 24, [2.4, 3.6, 7]); this.lightP = 700; this.lightT = 1; this.light.color.setRGB(.55, .7, 1); this.light.position.set(x1, y1 + 8, z1); }
  }
  fountain(x, z) { this.fountains.push({ x, z, t: 9 }); }
  update(dt, tor, city) {
    this.budget = Math.min(34, this.budget + 1500 * dt * .5 + 6); this.flash = Math.max(0, this.flash - dt * (this.flash > .4 ? 5 : 2.2)); U.uFlash.value = this.flash;
    this.lightT = Math.max(0, this.lightT - dt * 1.9); this.light.intensity = this.lightP * this.lightT * this.lightT;
    this.fireLight.intensity = tor.fire * (520 + 160 * Math.sin(U.uTime.value * 23)) * tor.presence + tor.elec * 380 * (Math.random() < .5 ? 1 : .2); this.fireLight.color.setRGB(tor.fire > tor.elec ? 1 : .4, tor.fire > tor.elec ? .42 : .75, tor.fire > tor.elec ? .1 : 1); this.fireLight.position.set(tor.x, 10 + tor.R, tor.z);
    for (const r of this.rings) { if (!r.m.visible) continue; r.t += dt; const k = r.t / r.d; if (k >= 1) { r.m.visible = false; continue; } const e = 1 - Math.pow(1 - k, 2.4); r.m.scale.setScalar(Math.max(.1, r.r * e)); r.m.material.uniforms.uK.value = k; }
    for (const b of this.bolts) { if (b.t <= 0) continue; b.t -= dt; b.m.visible = b.t > 0 && Math.random() > .22; b.m.material.opacity = Math.min(1, b.t * 5); }
    for (let i = this.fountains.length - 1; i >= 0; i--) { const f = this.fountains[i]; f.t -= dt; if (Math.random() < dt * 34) this.smoke.emit(f.x, .4, f.z, rnd(-1.6, 1.6), rnd(15, 21) * Math.min(1, f.t * .4), rnd(-1.6, 1.6), 1.1, .95, .8, .92, .97, .55, .9, -22); if (f.t <= 0) this.fountains.splice(i, 1); }
    for (const s of city.smokers) { s.t -= dt; if (s.t > 0 || s.b.leveled || s.b.alive < s.b.total * .8) continue; s.t = s.big ? .42 : .3; const v = s.big ? .82 : .34; this.smoke.emit(s.x + rnd(-1, 1) * (s.big ? 2.5 : .3), s.y, s.z + rnd(-1, 1) * (s.big ? 2.5 : .3), rnd(1, 3), s.big ? 5 : 6, rnd(-1, 1), s.big ? 8 : 2.8, s.big ? 6 : 4, v, v, v * 1.03, s.big ? .42 : .45, .5, .5); }
    if (tor.fire > .1) for (let i = 0; i < 3; i++) { const a = Math.random() * TAU, y = Math.random() * tor.H * .45, r = tor.radAt(y); this.glow.emit(tor.ax(y) + Math.cos(a) * r, y, tor.az(y) + Math.sin(a) * r, -Math.sin(a) * tor.vt * .5, 12, Math.cos(a) * tor.vt * .5, rnd(.3, .9) * (1 + tor.R * .1), rnd(.5, 1.1), 6, 1.8, .25, tor.fire, 1.2, 5); }
    this.rain.visible = U.uWet.value > .02;
  }
  flush() { this.smoke.flush(); this.glow.flush(); }
  reset() { this.smoke.clear(); this.glow.clear(); this.fountains.length = 0; this.flash = 0; this.lightT = 0; for (const b of this.bolts) { b.t = 0; b.m.visible = false; } for (const r of this.rings) { r.t = 9; r.m.visible = false; } }
}
