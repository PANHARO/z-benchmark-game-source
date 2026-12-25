import * as THREE from 'three';
import { facadeArray, noiseTexture } from './textures.js';
import { WORLD } from './util.js';

const V3 = THREE.Vector3, V4 = THREE.Vector4, Col = THREE.Color;

/** uniforms shared by every shader in the game */
export const U = {
  uTime: { value: 0 }, uStorm: { value: 0 }, uWet: { value: 0 }, uNight: { value: 0 }, uFlash: { value: 0 },
  uSunDir: { value: new V3(-0.62, 0.46, -0.52).normalize() }, uSunCol: { value: new Col(1, .8, .55) },
  uZen: { value: new Col() }, uHor: { value: new Col() },
  uFogCol: { value: new Col() }, uFogDen: { value: .0016 },
  uTor: { value: new V4(0, 0, 3, 0) },     // base x, base z, radius, shake
  uTop: { value: new V4(0, 0, 55, 0) },    // top x, top z, height, presence 0..1
  uFocus: { value: new V3() }, uFocusR: { value: 0 },
  uNoise: { value: null }, uScar: { value: null }, uBlocks: { value: null }, uTiles: { value: null },
};

export const GLSL_SKY = /* glsl */`
uniform vec3 uSunDir, uSunCol, uZen, uHor; uniform float uStorm, uFlash;
vec3 skyBase(vec3 d){
  float h = max(d.y, 0.);
  vec3 c = mix(uHor, uZen, 1. - exp(-h*3.6));
  float s = max(dot(d, uSunDir), 0.);
  vec2 dh = normalize(d.xz+1e-5), sh = normalize(uSunDir.xz);
  float band = pow(max(dot(dh, sh)*.5+.5, 0.), 3.) * exp(-h*6.5);
  c += uSunCol * band * mix(.55, .42, uStorm);
  c += uSunCol * (pow(s, 14.)*.28 + pow(s, 220.)*1.2) * (1.-uStorm*.8);
  return c;
}`;
const GLSL_CLOUDSHADE = /* glsl */`
uniform sampler2D uNoise; uniform float uTime, uStorm, uWet;
float cloudShade(vec2 w){
  float n = texture2D(uNoise, w*.0011 + uTime*.0035).r;
  return 1. - smoothstep(.5,.78,n)*.36*(1.-uStorm*.6);
}`;

const TREMBLE = /* glsl */`
uniform vec4 uTor, uTop; uniform float uTimeV;
vec3 tremble(vec3 p, float seed){
  float t = clamp(p.y/uTop.z, 0., 1.);
  vec2 ax = mix(uTor.xy, uTop.xy, t*sqrt(t));
  float d = distance(p.xz, ax) - uTor.z*(.8+1.2*t);
  float k = uTor.w * (1. - smoothstep(0., uTor.z*1.7+7., d));
  if (k <= .001) return vec3(0.);
  vec3 q = vec3(sin(uTimeV*41.+seed*50.), sin(uTimeV*53.+seed*91.), sin(uTimeV*47.+seed*23.));
  vec2 dir = normalize(ax-p.xz+1e-4);
  return q*k*.13 + vec3(dir.x, 0., dir.y)*k*.22*(.6+.4*sin(uTimeV*7.+p.y*.3));
}`;

const OCCLUDE = /* glsl */`
uniform vec3 uFocus; uniform float uFocusR;
float ign(vec2 p){ return fract(52.9829189*fract(dot(p, vec2(.06711056,.00583715)))); }
void occlude(vec3 wp){
  if (uFocusR <= 0.) return;
  vec3 ab = uFocus - cameraPosition; float t = dot(wp-cameraPosition, ab)/dot(ab,ab);
  if (t > 0. && t < .87) {
    float d = length(wp - (cameraPosition + ab*t)), r = uFocusR*(.35+.65*t);
    if (smoothstep(r*.55, r, d) + .06 < ign(gl_FragCoord.xy)) discard;
  }
}`;

function patch(mat, uniforms, vs, fs, key) {
  mat.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, uniforms);
    for (const [a, b] of vs) { if (!sh.vertexShader.includes(a)) console.error('vs chunk missing', a); sh.vertexShader = sh.vertexShader.replace(a, b); }
    for (const [a, b] of fs) { if (!sh.fragmentShader.includes(a)) console.error('fs chunk missing', a); sh.fragmentShader = sh.fragmentShader.replace(a, b); }
  };
  mat.customProgramCacheKey = () => key;
  return mat;
}
const pick = (...k) => Object.fromEntries(k.map((n) => [n, U[n]]));

export function initTextures(renderer) {
  U.uNoise.value = noiseTexture();
  U.uTiles.value = facadeArray(Math.min(8, renderer.capabilities.getMaxAnisotropy()));
}

/* ------------------------------------------------ buildings + building debris */
export function buildingMaterial(debris) {
  const m = new THREE.MeshStandardMaterial({ roughness: .85, metalness: 0 });
  return patch(m, { ...pick('uNoise', 'uTime', 'uStorm', 'uWet', 'uTiles', 'uNight', 'uTor', 'uTop', 'uFocus', 'uFocusR'), uTimeV: U.uTime }, [
    ['#include <common>', `#include <common>
      attribute vec4 aData; attribute vec3 iColor;
      varying vec2 vTUv; flat varying float vTile; flat varying float vSeed; flat varying vec3 vTint; varying vec3 vWPos;
      ${TREMBLE}`],
    ['#include <project_vertex>', `
      vec3 sc = vec3(length(instanceMatrix[0].xyz), length(instanceMatrix[1].xyz), length(instanceMatrix[2].xyz));
      float msk = aData.z; bool cyl = msk > 15.5; vec2 rep; vTile = aData.x;
      if (abs(normal.y) > .3) { vTile = aData.y; rep = vec2(sc.x, sc.z)/4.4; }
      else if (cyl) { rep = vec2(sc.x*3.14, sc.y)/4.4; }
      else {
        float bit = abs(normal.x) > .5 ? (normal.x > 0. ? 1. : 2.) : (normal.z > 0. ? 4. : 8.);
        rep = vec2(abs(normal.x) > .5 ? sc.z : sc.x, sc.y)/4.4;
        if (mod(floor(msk/bit), 2.) < .5) vTile = aData.w > 1. ? 14. : 8.;
      }
      vTUv = uv * max(vec2(1.), floor(rep+.5));
      vSeed = fract(aData.w); vTint = iColor;
      vec4 mvPosition = instanceMatrix * vec4(transformed, 1.);
      ${debris ? '' : 'mvPosition.xyz += tremble(instanceMatrix[3].xyz, vSeed);'}
      vWPos = mvPosition.xyz;
      mvPosition = viewMatrix * mvPosition;
      gl_Position = projectionMatrix * mvPosition;`],
  ], [
    ['#include <common>', `#include <common>
      precision highp sampler2DArray;
      uniform sampler2DArray uTiles; uniform float uNight;
      varying vec2 vTUv; flat varying float vTile; flat varying float vSeed; flat varying vec3 vTint; varying vec3 vWPos;
      ${GLSL_CLOUDSHADE}${OCCLUDE}
      float hh(vec2 p){ return fract(sin(dot(p, vec2(127.1,311.7)))*43758.5453); }`],
    ['#include <map_fragment>', `
      ${debris ? '' : 'occlude(vWPos);'}
      vec4 tx = texture(uTiles, vec3(vTUv, vTile));
      float glassy = smoothstep(.62,.95,tx.a), tinted = 1.-smoothstep(.1,.42,tx.a);
      diffuseColor.rgb = tx.rgb * mix(vec3(1.), vTint, tinted);
      float grime = texture2D(uNoise, vec2(vWPos.x+vWPos.z, vWPos.y)*.035).g;
      diffuseColor.rgb *= mix(1., .72+.5*grime, .55*(1.-glassy)) * cloudShade(vWPos.xz);
      ${debris ? '' : 'diffuseColor.rgb *= mix(.58, 1., smoothstep(-.5, 7., vWPos.y));'}`],
    ['#include <roughnessmap_fragment>', `float roughnessFactor = mix(mix(.88,.55,uWet), .1, glassy);`],
    ['#include <metalnessmap_fragment>', `float metalnessFactor = glassy*.55;`],
    ['#include <emissivemap_fragment>', `
      vec2 wid = floor(vTUv*2.); float lit = hh(wid + vSeed*97.);
      vec3 lampC = mix(vec3(1.,.62,.26), vec3(.75,.88,1.), step(.8, hh(wid.yx+vSeed*31.)));
      totalEmissiveRadiance += lampC * glassy * step(lit, .06+.55*uNight) * (.35+.65*fract(lit*17.)) * uNight * ${debris ? '.25' : '1.7'};
      if (vTile > 18.5 && vTile < 19.5) totalEmissiveRadiance += tx.rgb*uNight*.9;`],
  ], 'bld' + (debris ? 1 : 0));
}

/* ------------------------------------------------ props (cars, trees, lamps ...) */
export function propMaterial() {
  const m = new THREE.MeshStandardMaterial({ roughness: .7, metalness: 0 });
  return patch(m, { ...pick('uNoise', 'uTime', 'uStorm', 'uWet', 'uNight', 'uTor', 'uTop', 'uFocus', 'uFocusR'), uTimeV: U.uTime }, [
    ['#include <common>', `#include <common>
      attribute vec3 aCol; attribute vec4 aFx; attribute vec3 iColor;   // aFx: tint, glow, sway, gloss
      varying vec3 vC; varying vec2 vFx; varying vec3 vWPos;
      ${TREMBLE}`],
    ['#include <project_vertex>', `
      vC = aCol * mix(vec3(1.), iColor, aFx.x); vFx = aFx.yw;
      vec4 mvPosition = instanceMatrix * vec4(transformed, 1.);
      if (aFx.z > 0. && instanceMatrix[1].y > .3) {
        vec3 root = instanceMatrix[3].xyz; float hgt = max(mvPosition.y-root.y, 0.);
        vec2 to = uTor.xy - root.xz; float d = length(to);
        float pull = uTop.w * exp(-max(d-uTor.z,0.)/(uTor.z*2.2+9.));
        float gust = .5+.5*sin(uTimeV*(2.2+pull*9.) + root.x*.11 + root.z*.07);
        vec2 dir = normalize(vec2(-to.y,to.x)*.7 + to + 1e-4);
        mvPosition.xz += dir*hgt*aFx.z*(pull*(.55+.25*gust)) + vec2(.05,.03)*hgt*gust*aFx.z*(1.+uTop.w);
        mvPosition.y -= hgt*pull*pull*aFx.z*.25;
      }
      vWPos = mvPosition.xyz;
      mvPosition = viewMatrix * mvPosition;
      gl_Position = projectionMatrix * mvPosition;`],
  ], [
    ['#include <common>', `#include <common>
      uniform float uNight; varying vec3 vC; varying vec2 vFx; varying vec3 vWPos; ${GLSL_CLOUDSHADE}${OCCLUDE}`],
    ['#include <map_fragment>', `occlude(vWPos); diffuseColor.rgb = vC * cloudShade(vWPos.xz) * mix(.7,1.,smoothstep(-.2,2.5,vWPos.y));`],
    ['#include <roughnessmap_fragment>', `float roughnessFactor = mix(.9, .22, vFx.y);`],
    ['#include <metalnessmap_fragment>', `float metalnessFactor = vFx.y*.35;`],
    ['#include <emissivemap_fragment>', `totalEmissiveRadiance += vC * vFx.x * (.15 + uNight*3.);`],
  ], 'prop');
}

/* ------------------------------------------------ rubble shards */
export function shardMaterial() {
  const m = new THREE.MeshStandardMaterial({ roughness: .9, flatShading: true });
  return patch(m, {}, [
    ['#include <common>', `#include <common>\nattribute vec3 iColor; varying vec3 vC;`],
    ['#include <begin_vertex>', `#include <begin_vertex>\nvC = iColor;`],
  ], [
    ['#include <common>', `#include <common>\nvarying vec3 vC;`],
    ['#include <map_fragment>', `diffuseColor.rgb = vC;`],
  ], 'shard');
}

/* ------------------------------------------------ procedural city ground */
export function groundMaterial() {
  const m = new THREE.MeshStandardMaterial({ roughness: .95 });
  return patch(m, { ...pick('uNoise', 'uTime', 'uStorm', 'uWet', 'uTor', 'uTop', 'uScar', 'uBlocks', 'uSunDir', 'uNight') }, [
    ['#include <common>', `#include <common>\nvarying vec3 vWPos;`],
    ['#include <begin_vertex>', `#include <begin_vertex>\nvWPos = (modelMatrix*vec4(transformed,1.)).xyz;`],
  ], [
    ['#include <common>', `#include <common>
      varying vec3 vWPos; uniform sampler2D uScar, uBlocks; uniform vec4 uTor, uTop; uniform vec3 uSunDir;
      ${GLSL_CLOUDSHADE}
      float gFw;
      float ln(float d, float hw){ return (1.-smoothstep(hw-gFw, hw+gFw, abs(d))) * min(1., hw*2.5/gFw); }
      float fillA(float d){ return 1.-smoothstep(-gFw, gFw, d); }
      float h2(vec2 p){ return fract(sin(dot(p, vec2(127.1,311.7)))*43758.5453); }
      float bx(vec2 p, vec2 b){ vec2 q = abs(p)-b; return max(q.x,q.y); }
      float islandSd(vec2 p){ vec2 q = max(abs(p)-220., 0.); return length(q)-70. + sin(p.x*.043+1.3)*2.5+sin(p.y*.051)*2.5+sin((p.x+p.y)*.021)*3.; }
      float gRough, gPud;`],
    ['#include <map_fragment>', `
      vec2 w = vWPos.xz; gFw = max(length(fwidth(w))*.6, .015); gRough = .95; gPud = 0.;
      vec4 n1 = texture2D(uNoise, w*.021), n2 = texture2D(uNoise, w*.11), n3 = texture2D(uNoise, w*.0047);
      vec2 g = w/56.+4.5, id = floor(g), l = (fract(g)-.5)*56., al = abs(l);
      float mx = max(al.x, al.y); bool city = max(abs(w.x),abs(w.y)) < 259.;
      vec3 grass = mix(vec3(.085,.21,.035), vec3(.19,.33,.06), n1.r) * (.75+.5*n2.g); grass = mix(grass, vec3(.27,.31,.08), smoothstep(.55,.9,n3.g)*.45);
      vec3 paver = vec3(.42,.40,.37)*(.85+.3*n2.r);
      vec3 c;
      if (city && mx > 21.) {
        // ---- roads
        c = vec3(.060,.063,.070)*(.75+.55*n2.g) ; c = mix(c, vec3(.095,.093,.09), n1.g*.5); gPud = 1.;
        bool vx = al.x > 21., vz = al.y > 21.;
        if (vx != vz) {
          float dc = 28. - (vx ? al.x : al.y), along = vx ? l.y : l.x, aa = abs(along);
          c *= 1. - .16*ln(dc-2.4,.35) - .16*ln(dc-4.6,.35);
          float marks = 0., yel = 0.;
          if (aa < 16.6) { yel = max(ln(dc-.22,.07), 0.); marks = ln(dc-6.35,.07); }
          marks = max(marks, fillA(abs(aa-16.9)-.22)*step(dc,6.4));
          marks = max(marks, fillA(abs(aa-19.2)-1.15) * smoothstep(.32-gFw,.32+gFw, abs(fract(dc/1.4)-.5)*1.) * step(dc,6.7));
          c = mix(c, vec3(.72,.72,.70), marks*(.65+.35*n2.r)); c = mix(c, vec3(.78,.50,.06), yel*.9);
        }
        float man = length(vec2(28.-al.x-3.4, fract(l.y/28.)*28.-9.)); if (vx && !vz) c = mix(c, vec3(.03), fillA(man-.55)*.8);
      } else if (city) {
        float type = floor(texture2D(uBlocks, (id+.5)/9.).r*255.+.5);
        float jo = max(ln(fract(w.x/1.75)*1.75-.05,.04), ln(fract(w.y/1.75)*1.75-.05,.04));
        vec3 walk = vec3(.47,.455,.43)*(.86+.28*n2.r); walk *= 1.-jo*.28;
        if (mx > 17.5) c = walk;
        else if (type < .5) { c = paver*vec3(1.05,.98,.9); vec2 k = abs(fract(w/3.5)-.5)*3.5; c *= 1.-.22*ln(1.75-max(k.x,k.y),.05); c = mix(c, vec3(.36,.19,.13)*(.8+.4*n2.r), step(.5, fract((floor(w.x/3.5)+floor(w.y/3.5))*.5))*.5); }
        else if (type < 1.5) { c = mix(vec3(.30,.285,.27)*(.8+.4*n2.r), grass, smoothstep(-.5,.5, 3.2-min(al.x,al.y))); }
        else if (type < 2.5) {
          // ---- suburbs: lawns, driveways, pools
          c = grass*(.9+.2*step(.5,fract(w.x*.4))) ;
          float lot = clamp(floor(l.x/11.6+.5),-1.,1.); vec2 q = vec2(l.x-lot*11.6, al.y); float hl = h2(vec2(lot,sign(l.y))+id*7.);
          c = mix(c, vec3(.44,.43,.41)*(.85+.3*n2.r), fillA(bx(q-vec2(3.9,14.5), vec2(1.25,3.2))));
          c = mix(c, vec3(.5,.45,.38), fillA(bx(q-vec2(-2.6,15.), vec2(.45,2.7))));
          if (hl > .52) { float pd = bx(q-vec2(-2.,2.7), vec2(1.7,.8))-.5; c = mix(c, vec3(.66,.62,.55), fillA(pd-.55)); c = mix(c, vec3(.05,.42,.55)*(1.+.5*n2.b), fillA(pd)); if (pd<0.) gRough=.12; }
        }
        else if (type < 3.5 || type > 6.5) {
          // ---- parks
          c = grass*vec3(.9,1.05,.9); float r = length(l), wv = (n1.r-.5)*3.;
          float path = min(min(abs(r-12.5+wv*.5)-1.1, max(abs(l.x+wv)-1., 5.-r)), max(abs(l.y-wv)-1., 5.-r));
          c = mix(c, vec3(.56,.47,.33)*(.85+.3*n2.g), fillA(path));
          if (type < 5.) { float pr = r-6.6-wv; c = mix(c, vec3(.5,.47,.42), fillA(pr-.7)); c = mix(c, vec3(.03,.17,.19)+.10*n1.b*n2.b, fillA(pr)); if (pr<0.) gRough=.08; }
          else { c = mix(c, vec3(.52,.42,.36)*(.85+.3*n2.r), fillA(r-9.)); c *= 1.-.2*fillA(abs(r-7.)-.15); }
        }
        else if (type < 4.5) { c = mix(vec3(.23,.215,.20), vec3(.33,.30,.25), n1.r)*(.8+.4*n2.g); c = mix(c, vec3(.7,.5,.06), ln(abs(fract(l.x/7.)-.5)*7.-.1,.08)*step(13.,al.y)*.7); gPud=.7; }
        else if (type < 5.5) {
          // ---- stadium pitch
          c = paver; float f = bx(l, vec2(11.,8.)); vec3 turf = mix(vec3(.08,.27,.05), vec3(.13,.36,.07), step(.5,fract(l.x/4.4)))*(.85+.3*n2.g);
          c = mix(c, turf, fillA(f-1.4)); float wl = max(max(ln(f+.4,.09), ln(l.x,.09)*step(f,-.4)), max(ln(length(l)-2.6,.09), ln(bx(vec2(al.x-9.,l.y),vec2(1.7,3.6)),.09)*step(f,-.35)));
          c = mix(c, vec3(.85), wl);
        }
        else { c = mix(vec3(.32,.30,.27), vec3(.22,.24,.18), n1.r)*(.8+.4*n2.g); }
        c = mix(c, vec3(.60,.59,.56), ln(mx-20.8,.18)*.8);
        c *= 1.-.35*ln(mx-21.,.1);
      } else {
        // ---- shoreline: grass, dry sand, wet sand
        float sd = islandSd(w) + (n1.r-.5)*5.;
        vec3 sand = mix(vec3(.62,.50,.31), vec3(.74,.62,.41), n2.r)*(.9+.2*n1.g);
        c = mix(grass, sand, smoothstep(-19.,-16.5,sd)); c = mix(c, sand*.52, smoothstep(-6.,-1.,sd)); gRough = mix(.95,.4,smoothstep(-6.,-1.,sd));
        if (max(abs(w.x),abs(w.y)) < 262.5) c = vec3(.47,.455,.43)*(.86+.28*n2.r);
      }
      // ---- the scar the tornado leaves behind
      float sc = texture2D(uScar, w/${WORLD}.+.5).r; sc = smoothstep(.22,.7, sc + (n1.g-.5)*.55*step(.02,sc));
      vec3 dirt = mix(vec3(.15,.095,.055), vec3(.29,.20,.125), n2.r)*(.7+.6*n1.b);
      c = mix(c, dirt, sc*.92); gRough = mix(gRough, .97, sc); gPud *= 1.-sc;
      // rain-soaked asphalt
      float pud = smoothstep(.42,.62,n3.r+.25*(n1.r-.5)) * gPud * uWet;
      c *= 1.-.32*uWet; c *= 1.-.45*pud; gRough = mix(gRough, .06, pud); gRough = mix(gRough, gRough*.55, uWet*.7);
      // the funnel's own shadow
      vec2 sOff = -uSunDir.xz/uSunDir.y*min(uTop.z,70.); vec2 pa = w-uTor.xy; float st = clamp(dot(pa,sOff)/dot(sOff,sOff),0.,1.);
      float sd2 = length(pa-sOff*st)/(uTor.z*(1.1+2.*st)+2.); c *= 1.-.5*uTop.w*(1.-st*.5)*(1.-uStorm*.5)*exp(-sd2*sd2);
      diffuseColor.rgb = c*cloudShade(w);`],
    ['#include <roughnessmap_fragment>', `float roughnessFactor = gRough;`],
  ], 'ground');
}

/* ------------------------------------------------ ocean */
export function waterMaterial() {
  return new THREE.ShaderMaterial({
    uniforms: pick('uNoise', 'uTime', 'uStorm', 'uSunDir', 'uSunCol', 'uZen', 'uHor', 'uFogCol', 'uFogDen', 'uFlash', 'uTor', 'uTop'),
    vertexShader: `varying vec3 vW; void main(){ vec4 w = modelMatrix*vec4(position,1.); vW = w.xyz; gl_Position = projectionMatrix*viewMatrix*w; }`,
    fragmentShader: `varying vec3 vW; uniform sampler2D uNoise; uniform float uTime, uFogDen; uniform vec3 uFogCol; uniform vec4 uTor, uTop;
      ${GLSL_SKY}
      float islandSd(vec2 p){ vec2 q = max(abs(p)-220., 0.); return length(q)-70. + sin(p.x*.043+1.3)*2.5+sin(p.y*.051)*2.5+sin((p.x+p.y)*.021)*3.; }
      void main(){
        vec2 p = vW.xz; float dist = length(cameraPosition-vW);
        vec2 a = texture2D(uNoise, p*.013+vec2(uTime*.012,uTime*.007)).rg, b = texture2D(uNoise, p*.031-vec2(uTime*.017,-uTime*.011)).gr, d = texture2D(uNoise, p*.0031+uTime*.002).rg;
        vec2 s = ((a-.5)+(b-.5)*.8+(d-.5)*.6)*mix(.32,.62,uStorm)/(1.+dist*.0018);
        float td = length(p-uTor.xy); float near = uTop.w*exp(-td*td/(uTor.z*uTor.z*16.+200.)); s += normalize(vec2(-(p-uTor.xy).y,(p-uTor.xy).x)+1e-4)*near*(.4*sin(td*.9-uTime*14.));
        vec3 n = normalize(vec3(s.x,1.,s.y)), v = normalize(cameraPosition-vW);
        float sd = islandSd(p); float shallow = exp(-max(sd+2.,0.)*.055);
        vec3 deep = mix(vec3(.012,.115,.16), vec3(.02,.055,.065), uStorm), sh = mix(vec3(.06,.44,.42), vec3(.07,.2,.19), uStorm);
        vec3 c = mix(deep, sh, shallow*.85);
        float f = .03+.75*pow(1.-max(dot(n,v),0.),5.); vec3 r = reflect(-v,n); r.y = abs(r.y); c = mix(c, skyBase(r), f);
        c += uSunCol*pow(max(dot(r,uSunDir),0.),260.)*5.*(1.-uStorm*.85);
        float surf = sin(sd*.75 - uTime*1.1 + a.x*7.)*.5+.5; float foam = smoothstep(.5,.95,surf*exp(-max(sd,0.)*.13)+ (b.x-.5)*.5)*smoothstep(-12.,-3.,sd);
        foam = max(foam, smoothstep(.60,.95,texture2D(uNoise,p*.06+vec2(uTime*.02,0.)).r*(.55+a.x))*uStorm*.16); foam = max(foam, near*smoothstep(.35,.7,b.x+near*.25));
        c = mix(c, vec3(.86,.92,.92)*mix(1.,.55,uStorm), foam*.85); c += uFlash*.12;
        float fg = 1.-exp(-uFogDen*uFogDen*dist*dist); gl_FragColor = vec4(mix(c,uFogCol,fg),1.);
        #include <colorspace_fragment>
      }`,
  });
}

/* ------------------------------------------------ sky dome */
export function skyMaterial() {
  return new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, depthTest: false, fog: false,
    uniforms: pick('uNoise', 'uTime', 'uStorm', 'uSunDir', 'uSunCol', 'uZen', 'uHor', 'uFlash', 'uFogCol'),
    vertexShader: `varying vec3 vD; void main(){ vD = position; vec4 p = projectionMatrix*mat4(mat3(viewMatrix))*vec4(position,1.); gl_Position = p.xyww; }`,
    fragmentShader: `varying vec3 vD; uniform sampler2D uNoise; uniform float uTime; uniform vec3 uFogCol; ${GLSL_SKY}
      void main(){
        vec3 d = normalize(vD); vec3 c = skyBase(d);
        if (d.y > .0) {
          vec2 p = d.xz/(d.y+.16); float ang = uStorm*.7*exp(-length(p)*.35)+uTime*.004; p = mat2(cos(ang),-sin(ang),sin(ang),cos(ang))*p;
          vec4 a = texture2D(uNoise, p*.055+uTime*.0012), b = texture2D(uNoise, p*.16-uTime*.0026), e = texture2D(uNoise, p*.42+uTime*.004);
          float dn = a.r*.62+b.r*.28+e.g*.14; float cov = mix(.57,.30,uStorm); float cl = smoothstep(cov, cov+.24, dn);
          vec4 a2 = texture2D(uNoise, p*.055+uTime*.0012+uSunDir.xz*.018); float lit = clamp((dn-(a2.r*.62+b.r*.28+e.g*.14))*4.+.55,0.,1.);
          vec3 dark = mix(vec3(.46,.47,.56), vec3(.045,.058,.066), uStorm), bright = mix(vec3(1.05,.93,.80), vec3(.27,.31,.30), uStorm);
          vec3 cc = mix(dark, bright, lit); cc += uSunCol*pow(max(dot(d,uSunDir),0.),5.)*.5*(1.-uStorm*.45); cc += uFlash*vec3(.55,.65,.9)*(.3+b.g);
          c = mix(c, cc, cl*smoothstep(.0,.14,d.y)*.95);
        }
        c = mix(c, uFogCol, smoothstep(.06,-.02,d.y)); c += uFlash*.06;
        gl_FragColor = vec4(c,1.);
        #include <colorspace_fragment>
      }`,
  });
}

/* light + colour script: calm golden afternoon -> green-black supercell */
const K = {
  zen: [new Col(.09, .30, .66), new Col(.022, .042, .055)], hor: [new Col(.72, .66, .58), new Col(.17, .20, .175)],
  sun: [new Col(1, .74, .42), new Col(1, .50, .20)], fog: [new Col(.60, .60, .60), new Col(.125, .15, .14)],
};
export function applyStorm(s, scene, sun, hemi) {
  U.uStorm.value = s; U.uNight.value = .12 + .88 * s; U.uWet.value = Math.max(0, s * 1.35 - .35);
  U.uZen.value.lerpColors(K.zen[0], K.zen[1], s); U.uHor.value.lerpColors(K.hor[0], K.hor[1], s);
  U.uSunCol.value.lerpColors(K.sun[0], K.sun[1], s); U.uFogCol.value.lerpColors(K.fog[0], K.fog[1], s);
  U.uFogDen.value = .00115 + s * .00125;
  scene.fog.color.copy(U.uFogCol.value); scene.fog.density = U.uFogDen.value;
  sun.color.setRGB(1, .84 - s * .12, .62 - s * .16); sun.intensity = 4.3 - s * 2.5;
  hemi.color.setRGB(.62 - s * .2, .76 - s * .2, 1 - s * .32); hemi.groundColor.setRGB(.42 - s * .2, .34 - s * .14, .25 - s * .1);
  hemi.intensity = 1.15 - s * .15 + U.uFlash.value * 1.8;
  scene.environmentIntensity = .62 - s * .1;
}
