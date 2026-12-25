import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';

/** HDR render -> bloom -> one combined grade pass (lens warp, tone map, colour, vignette, grain) */
export class Post {
  constructor(renderer, scene, camera) {
    this.renderer = renderer; const s = renderer.getDrawingBufferSize(new THREE.Vector2());
    const rt = new THREE.WebGLRenderTarget(s.x, s.y, { type: THREE.HalfFloatType, samples: 4 });
    this.composer = new EffectComposer(renderer, rt); this.composer.addPass(new RenderPass(scene, camera));
    this.bloom = new UnrealBloomPass(new THREE.Vector2(s.x, s.y), .42, .62, 1.15); this.composer.addPass(this.bloom);
    this.final = new ShaderPass(new THREE.ShaderMaterial({
      uniforms: { tDiffuse: { value: null }, uT: { value: 0 }, uAsp: { value: 1 }, uAb: { value: 0 }, uShock: { value: new THREE.Vector4(.5, .5, 0, 0) }, uSat: { value: 1 }, uExp: { value: 1 }, uHurt: { value: 0 }, uFade: { value: 1 }, uTint: { value: new THREE.Color(1, 1, 1) } },
      vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy,0.,1.); }',
      fragmentShader: /* glsl */`
        uniform sampler2D tDiffuse; uniform float uT, uAsp, uAb, uSat, uExp, uHurt, uFade; uniform vec4 uShock; uniform vec3 uTint; varying vec2 vUv;
        vec3 aces(vec3 v){ v = mat3(.59719,.07600,.02840,.35458,.90834,.13383,.04823,.01566,.83777)*v; vec3 a = v*(v+.0245786)-.000090537, b = v*(.983729*v+.4329510)+.238081; v = a/b; return clamp(mat3(1.60475,-.10208,-.00327,-.53108,1.10813,-.07276,-.07367,-.00605,1.07602)*v,0.,1.); }
        void main(){
          vec2 uv = vUv, d = (uv-uShock.xy)*vec2(uAsp,1.); float r = length(d); float ring = exp(-pow((r-uShock.z)*9.,2.))*uShock.w; uv -= d/(r+1e-3)*ring*.045/vec2(uAsp,1.);
          vec2 c = uv-.5; float k = (uAb+ring*.7)*dot(c,c); vec3 col;
          if (k > .0002) { col = vec3(texture2D(tDiffuse, uv-c*k*.014).r, texture2D(tDiffuse, uv).g, texture2D(tDiffuse, uv+c*k*.014).b); } else col = texture2D(tDiffuse, uv).rgb;
          col = aces(max(col,0.)*uExp*1.5*uTint); float l = dot(col, vec3(.2126,.7152,.0722)); col = mix(vec3(l), col, uSat);
          col = mix(col, col*col*(3.-2.*col), .18); float v = dot(c,c); col *= 1.-v*.75; col = mix(col, vec3(l*.9+.12,.02,.01), uHurt*smoothstep(.12,.55,v));
          col = pow(col, vec3(1./2.2)); col += (fract(sin(dot(gl_FragCoord.xy+fract(uT)*61., vec2(12.9898,78.233)))*43758.5453)-.5)*.022; gl_FragColor = vec4(col*uFade,1.);
        }`,
    })); this.composer.addPass(this.final); this.u = this.final.material.uniforms;
  }
  resize(w, h, pr) { this.composer.setPixelRatio(pr); this.composer.setSize(w, h); this.u.uAsp.value = w / h; }
  render(dt) { this.composer.render(dt); }
}
