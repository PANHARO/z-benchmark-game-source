import * as THREE from 'three';
import { U, GLSL_SKY } from './materials.js';
import { TAU, clamp, makeRng } from './util.js';

/* EF0 .. EF5: funnel size, wind power (vs. structural armour), debris speed, travel speed, growth needed to reach it */
export const LEVELS = [
  { R: 2.6, H: 52, power: 3.0, vt: 26, speed: 27, need: 0 },
  { R: 4.2, H: 64, power: 5.8, vt: 31, speed: 28, need: 190 },
  { R: 6.4, H: 80, power: 10.5, vt: 37, speed: 30, need: 900 },
  { R: 8.8, H: 98, power: 16, vt: 43, speed: 32, need: 3000 },
  { R: 11.4, H: 116, power: 23, vt: 50, speed: 34, need: 6400 },
  { R: 14.4, H: 134, power: 33, vt: 57, speed: 36, need: 10200 },
];

/** the wind field: everything physical asks this object where the funnel is */
export class Vortex {
  constructor(sat = false) { this.sat = sat; this.reset(0, 0); }
  reset(x, z) { Object.assign(this, { x, z, vx: 0, vz: 0, tx: x, tz: z, R: 2.6, H: 52, vt: 26, power: 3, level: 0, pull: 0, boost: 1, presence: 0, spin: 0, time: 0, fire: 0, elec: 0 }); }
  _t(y) { return clamp(y / this.H, 0, 1.15); }
  ax(y) { const t = this._t(y); return this.x + (this.tx - this.x) * t * Math.sqrt(t) + this.R * .4 * t * Math.sin(this.time * 1.3 + t * 4); }
  az(y) { const t = this._t(y); return this.z + (this.tz - this.z) * t * Math.sqrt(t) + this.R * .4 * t * Math.cos(this.time * 1.1 + t * 3.7); }
  radAt(y) { const t = this._t(y); return this.R * (.72 + .35 * t + 2.3 * Math.pow(t, 2.6)); }
  update(dt) {
    this.time += dt; this.spin += dt * (3.2 + 9 / Math.sqrt(this.R)) * (.6 + .4 * this.boost); this.x += this.vx * dt; this.z += this.vz * dt;
    // the cloud base lags behind, so the funnel leans into every turn
    const k = 1 - Math.exp(-1.5 * dt); this.tx += (this.x + this.vx * .12 - this.tx) * k; this.tz += (this.z + this.vz * .12 - this.tz) * k;
    const mx = this.H * .42, dx = this.tx - this.x, dz = this.tz - this.z, d = Math.hypot(dx, dz); if (d > mx) { this.tx = this.x + dx / d * mx; this.tz = this.z + dz / d * mx; }
  }
}

const FUNNEL = /* glsl */`
uniform vec4 uB, uT; uniform float uTm, uSpin;   // uB: x z R presence, uT: x z H -
vec2 axisAt(float t){ return mix(uB.xy, uT.xy, t*sqrt(t)) + uB.z*.4*t*vec2(sin(uTm*1.3+t*4.), cos(uTm*1.1+t*3.7)); }
float radAt(float t){ return uB.z*(.72+.35*t+2.3*pow(t,2.6)); }`;
const FOG = /* glsl */`uniform vec3 uFogCol; uniform float uFogDen; vec3 fogged(vec3 c, float d){ return mix(c, uFogCol, 1.-exp(-uFogDen*uFogDen*d*d)); }`;

export class TornadoVisual {
  constructor(scene, vortex, puffTex, { puffs = 1150, skirt = 420, specks = 900, cap = true, seed = 1 } = {}) {
    this.v = vortex; const r = makeRng(seed);
    this.u = {
      uB: { value: new THREE.Vector4() }, uT: { value: new THREE.Vector4() }, uTm: { value: 0 }, uSpin: { value: 0 }, uFire: { value: 0 }, uElec: { value: 0 }, uDust: { value: new THREE.Color(.3, .22, .15) }, uPuff: { value: puffTex },
      uNoise: U.uNoise, uSunDir: U.uSunDir, uSunCol: U.uSunCol, uStorm: U.uStorm, uFlash: U.uFlash, uFogCol: U.uFogCol, uFogDen: U.uFogDen, uZen: U.uZen, uHor: U.uHor,
    };
    this.group = new THREE.Group(); scene.add(this.group);
    const add = (m, order) => { m.frustumCulled = false; m.renderOrder = order; this.group.add(m); return m; };

    /* ---- nested translucent shells: the sculpted body of the funnel ---- */
    const pos = [], shell = [], idx = [], A = 60, Hh = 44, sh = [[.42, 1.0], [.72, .8], [.98, .62], [1.24, .34]];
    sh.forEach(([s, o]) => { const base = shell.length / 2; for (let j = 0; j <= Hh; j++) for (let i = 0; i <= A; i++) { pos.push(i / A, j / Hh, s); shell.push(s, o); } for (let j = 0; j < Hh; j++) for (let i = 0; i < A; i++) { const a = base + j * (A + 1) + i, b = a + 1, c = a + A + 1, d = c + 1; idx.push(a, c, b, b, c, d); } });
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('aShell', new THREE.Float32BufferAttribute(shell, 2)); g.setIndex(idx);
    add(new THREE.Mesh(g, new THREE.ShaderMaterial({
      uniforms: this.u, transparent: true, depthWrite: false, side: THREE.DoubleSide,
      vertexShader: `attribute vec2 aShell; uniform sampler2D uNoise; varying vec2 vUv2; varying vec3 vN, vW; varying vec2 vS; ${FUNNEL}
        void main(){ float t = position.y, a = position.x*6.2831853; float sp = uSpin*(1.5-aShell.x*.45);
          float n = texture2D(uNoise, vec2(position.x*2.+t*1.2-sp*.32, t*1.1-uTm*.05)).r-.5;
          float rr = radAt(t)*aShell.x*(1.+n*.55); vec2 ax = axisAt(t); vec3 p = vec3(ax.x+cos(a)*rr, t*uT.z, ax.y+sin(a)*rr);
          vN = normalize(vec3(cos(a), -.25-t*.5, sin(a))); vW = p; vUv2 = vec2(position.x, t); vS = vec2(aShell.y, sp); gl_Position = projectionMatrix*viewMatrix*vec4(p,1.); }`,
      fragmentShader: `uniform sampler2D uNoise; uniform vec4 uB; uniform float uFire, uElec, uTm; uniform vec3 uDust; varying vec2 vUv2; varying vec3 vN, vW; varying vec2 vS; ${GLSL_SKY}${FOG}
        void main(){
          float t = vUv2.y; vec2 q = vec2(vUv2.x + t*.9 - vS.y*.159, t);
          float a = texture2D(uNoise, vec2(q.x*2., q.y*.55 - uTm*.06)).r, b = texture2D(uNoise, vec2(q.x*5.+.3, q.y*1.7 - uTm*.12)).g, st = texture2D(uNoise, vec2(q.x*3.+q.y*1.6, q.y*.35)).b;
          float d = a*.62+b*.42; float dens = smoothstep(.30,.72,d);
          vec3 v = normalize(cameraPosition-vW), n = normalize(vN); float f = abs(dot(n,v));
          float al = dens*smoothstep(.02,.6,f)*vS.x*uB.w; al *= smoothstep(0.,.035,t)*(1.-smoothstep(.88,1.,t));
          float l = clamp(dot(n,uSunDir)*.6+.45,0.,1.); vec3 lit = mix(vec3(.60,.55,.50), vec3(.24,.26,.25), uStorm)+uSunCol*.20, dk = mix(vec3(.115,.115,.135), vec3(.028,.034,.038), uStorm);
          vec3 c = mix(dk, lit, l*(.35+.9*d)); c = mix(c, uDust*(.35+.8*l)*mix(1.2,.65,uStorm), (1.-smoothstep(0.,.42,t))*.65); c *= .62+.6*st;
          c += uFire*vec3(5.2,1.25,.12)*smoothstep(.42,.9,b*.6+st*.5)*(1.-t*.65); c += uElec*vec3(.5,1.6,3.2)*smoothstep(.72,.95,st*.8+b*.35)*(.5+.5*sin(uTm*31.+t*20.));
          c += uFlash*vec3(.35,.42,.6); gl_FragColor = vec4(fogged(c, length(cameraPosition-vW)), al);
          #include <colorspace_fragment>
        }`,
    })), 11);

    /* ---- lit smoke puffs, dust skirt and flying grit (one instanced quad cloud, drawn far half first) ---- */
    const n = puffs + skirt + specks, ar = new Float32Array(n * 4), ak = new Float32Array(n), order = [];
    for (let i = 0; i < puffs; i++) order.push(0); for (let i = 0; i < skirt; i++) order.push(1); for (let i = 0; i < specks; i++) order.push(2);
    for (let i = n - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [order[i], order[j]] = [order[j], order[i]]; }
    for (let i = 0; i < n; i++) { ar.set([r(), r(), r(), r()], i * 4); ak[i] = order[i]; }
    const q = new THREE.InstancedBufferGeometry(); q.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3)); q.setIndex([0, 1, 2, 0, 2, 3]);
    q.setAttribute('aR', new THREE.InstancedBufferAttribute(ar, 4)); q.setAttribute('aK', new THREE.InstancedBufferAttribute(ak, 1)); q.instanceCount = this.maxPuffs = n; this.puffGeo = q;
    const pm = (half) => new THREE.ShaderMaterial({
      uniforms: { ...this.u, uHalf: { value: half } }, transparent: true, depthWrite: false,
      vertexShader: `attribute vec4 aR; attribute float aK; uniform float uHalf, uStorm, uFire, uElec, uFlash; uniform vec3 uSunDir, uSunCol, uDust; varying vec2 vQ; varying vec4 vC; varying float vK; varying vec2 vOff; varying float vDist; ${FUNNEL}
        void main(){
          float t, rad, y, size, al, ang; vec2 ax; vec3 col; float R = uB.z; vK = aK;
          if (aK < .5) { t = fract(aR.y + uTm*(.085+.09*aR.z)); rad = radAt(t)*(.55+.62*aR.z); y = t*uT.z; size = radAt(t)*(.30+.34*aR.w)+R*.16; al = smoothstep(0.,.07,t)*(1.-smoothstep(.84,1.,t))*.62; ang = aR.x*6.2831853+uSpin*(.75+.55*aR.w); ax = axisAt(t); }
          else if (aK < 1.5) { float k = fract(aR.y+uTm*(.22+.12*aR.w)); t = 0.; rad = R*(2.9-1.9*k)*(.75+.55*aR.z)+.6; y = R*(.1+k*k*1.5*aR.w)+.4; size = R*(.42+.62*aR.w)*(1.-smoothstep(4.,16.,R)*.35)+.7; al = sin(k*3.1416)*.5*(1.-smoothstep(4.,14.,R)*.45); ang = aR.x*6.2831853+uSpin*(.55+.3*aR.z); ax = axisAt(y/uT.z); }
          else { t = pow(fract(aR.y+uTm*(.12+.1*aR.w)),1.3); rad = radAt(t)*(.8+.95*aR.z)+R*.3; y = t*uT.z*.9+.5; size = (.07+.17*aR.w*aR.w)*(1.+R*.09); al = .95*(1.-smoothstep(.8,1.,t)); ang = aR.x*6.2831853+uSpin*(.9+.8*aR.w); ax = axisAt(t); }
          vec3 dir = vec3(cos(ang), .18, sin(ang)); vec3 p = vec3(ax.x+dir.x*rad, y, ax.y+dir.z*rad);
          vec3 toC = cameraPosition - vec3(ax.x,y,ax.y); float side = dot(dir.xz, normalize(toC.xz));
          if ((side > 0. ? 1. : -1.) != uHalf || uB.w < .01) { gl_Position = vec4(2.,2.,2.,1.); return; }
          float l = clamp(dot(normalize(dir), uSunDir)*.62+.45, 0., 1.);
          vec3 lit = mix(vec3(.62,.57,.52), vec3(.23,.25,.245), uStorm)+uSunCol*.24, dk = mix(vec3(.12,.12,.14), vec3(.030,.036,.042), uStorm);
          col = mix(dk, lit, l); float low = aK > .5 ? 1. : (1.-smoothstep(0.,.4,t))*.75; col = mix(col, uDust*(.45+.9*l)*mix(1.25,.7,uStorm), low);
          if (aK > 1.5) col = vec3(.05,.04,.032)*(.6+l);
          col += uFire*vec3(4.2,1.0,.10)*step(.45,fract(aR.w*7.+aR.x*3.))*(1.-t*.75)*(aK>1.5?2.:.55); col += uElec*vec3(.3,1.0,2.1)*step(.86,fract(aR.w*9.+floor(uTm*12.)*.137))*(aK>1.5?1.:.8);
          col += uFlash*vec3(.3,.36,.5); vC = vec4(col, al*min(uB.w,1.)*(uHalf > 0. ? mix(.72,.42,smoothstep(3.,13.,R)) : 1.));
          vec4 mv = viewMatrix*vec4(p,1.); vDist = -mv.z; float ro = aR.x*40.+uTm*(aR.z-.5)*1.6; mat2 m = mat2(cos(ro),-sin(ro),sin(ro),cos(ro)); mv.xy += m*position.xy*size; vQ = position.xy; vOff = step(.5, fract(aR.zw*13.));
          if (aK < 1.5) vC.a *= smoothstep(size*.6, size*2.4+3., vDist);
          gl_Position = projectionMatrix*mv; }`,
      fragmentShader: `uniform sampler2D uPuff; varying vec2 vQ; varying vec4 vC; varying float vK; varying vec2 vOff; varying float vDist; ${FOG}
        void main(){ vec4 c = vC; if (vK < 1.5) { vec2 u = (vQ*.98*.5+.5+vOff)*.5; vec4 t = texture2D(uPuff,u); c.rgb *= .45+.95*t.r; c.a *= t.a; } else if (abs(vQ.y) > .45) discard; if (c.a < .004) discard; gl_FragColor = vec4(fogged(c.rgb,vDist), c.a);
          #include <colorspace_fragment>
        }`,
    });
    add(new THREE.Mesh(q, pm(-1)), 10); add(new THREE.Mesh(q, pm(1)), 12);

    /* ---- rotating wall cloud the funnel hangs from ---- */
    if (cap) {
      const cg = new THREE.BufferGeometry(), cp = [], ci = [], CA = 72, CR = 16;
      for (let j = 0; j <= CR; j++) for (let i = 0; i <= CA; i++) cp.push(i / CA, j / CR, 0); for (let j = 0; j < CR; j++) for (let i = 0; i < CA; i++) { const a = j * (CA + 1) + i; ci.push(a, a + 1, a + CA + 1, a + 1, a + CA + 2, a + CA + 1); }
      cg.setAttribute('position', new THREE.Float32BufferAttribute(cp, 3)); cg.setIndex(ci);
      add(new THREE.Mesh(cg, new THREE.ShaderMaterial({
        uniforms: this.u, transparent: true, depthWrite: false, side: THREE.DoubleSide,
        vertexShader: `uniform sampler2D uNoise; varying vec2 vP; varying vec3 vW; varying float vJ; ${FUNNEL}
          void main(){ float a = position.x*6.2831853, k = position.y; float r = mix(radAt(1.)*.55, uB.z*9.+95., k*k*.8+k*.2); vec2 ax = axisAt(1.); vP = vec2(position.x, log(r/uB.z+1.));
            float n = texture2D(uNoise, vec2(position.x*2.-uSpin*.02+vP.y*.4, vP.y*.3)).r; float y = uT.z*(.93+.05*sqrt(k)) + sqrt(k)*14. + (n-.5)*16.*k;
            vW = vec3(ax.x+cos(a)*r, y, ax.y+sin(a)*r); vJ = k; gl_Position = projectionMatrix*viewMatrix*vec4(vW,1.); }`,
        fragmentShader: `uniform sampler2D uNoise; uniform vec4 uB; uniform float uSpin, uTm, uFire; varying vec2 vP; varying vec3 vW; varying float vJ; ${GLSL_SKY}${FOG}
          void main(){ vec2 q = vec2(vP.x + vP.y*.42 - uSpin*.028, vP.y*.42); float a = texture2D(uNoise, vec2(q.x*2.,q.y)).r, b = texture2D(uNoise, vec2(q.x*5.,q.y*2.6+.4)).g, e = texture2D(uNoise, vec2(q.x*3.,q.y*1.3-uTm*.01)).b;
            float d = a*.6+b*.45; vec3 lit = mix(vec3(.62,.60,.60), vec3(.20,.225,.215), uStorm), dk = mix(vec3(.20,.21,.25), vec3(.030,.038,.042), uStorm); vec3 dr = normalize(vW-cameraPosition);
            vec3 c = mix(dk, lit, smoothstep(.25,.85,d)); c += uSunCol*.35*pow(max(dot(dr,uSunDir),0.),3.)*(1.-uStorm*.4); c += uFlash*vec3(.8,.95,1.4)*smoothstep(.3,.8,e); c += uFire*vec3(.7,.16,.02)*(1.-vJ)*d;
            float al = smoothstep(0.,.10,vJ)*(1.-smoothstep(.45,1.,vJ+(d-.5)*.35))*smoothstep(.2,.6,d+(1.-vJ)*.35)*.93*uB.w; float ds = length(vW-cameraPosition); al *= smoothstep(8.,48.,ds);
            gl_FragColor = vec4(fogged(c,ds*.7), al);
            #include <colorspace_fragment>
          }`,
      })), 9);
    }
    /* ---- churning dust sheet on the ground ---- */
    const disc = new THREE.PlaneGeometry(2, 2); disc.rotateX(-Math.PI / 2);
    add(new THREE.Mesh(disc, new THREE.ShaderMaterial({
      uniforms: this.u, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4,
      vertexShader: `varying vec2 vL; varying float vD; ${FUNNEL} void main(){ vL = position.xz; float r = uB.z*4.6+5.; vec4 mv = viewMatrix*vec4(uB.x+vL.x*r, .22, uB.y+vL.y*r, 1.); vD=-mv.z; gl_Position = projectionMatrix*mv; }`,
      fragmentShader: `uniform sampler2D uNoise; uniform float uSpin, uStorm; uniform vec4 uB; uniform vec3 uDust; varying vec2 vL; varying float vD; ${FOG}
        void main(){ float r = length(vL); if (r > 1.) discard; float a = atan(vL.y,vL.x); a = a + 5.*log(r+.12) - uSpin*.8; vec2 q = vec2(cos(a),sin(a))*(r*.35+.12); float n = texture2D(uNoise,q).r*.6+texture2D(uNoise,q*2.3+.4).g*.45;
          float al = smoothstep(.42,.85,n+.28*(1.-r))*(1.-smoothstep(.35,1.,r))*uB.w*.8; gl_FragColor = vec4(fogged(uDust*mix(.95,.5,uStorm)*(.6+.7*n),vD), al);
          #include <colorspace_fragment>
        }`,
    })), 8);
  }
  setQuality(k) { this.puffGeo.instanceCount = Math.floor(this.maxPuffs * k); }
  sync() {
    const v = this.v, u = this.u; this.group.visible = v.presence > .01; if (!this.group.visible) return;
    u.uB.value.set(v.x, v.z, v.R, v.presence); u.uT.value.set(v.tx, v.tz, v.H, 0); u.uTm.value = v.time; u.uSpin.value = v.spin; u.uFire.value = v.fire; u.uElec.value = v.elec;
  }
}
export { TAU };
