// Procedural PBR materials, studio HDR-like environment map, and artisan marble finishes.
// 100% self-contained: all textures are synthesized on offscreen HTML canvases.

import * as THREE from 'three';

function createCanvasTexture(width, height, drawFn, repeatX = 1, repeatY = 1) {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  drawFn(ctx, width, height);
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.anisotropy = 8;
  return tex;
}

// Fine linear brushed metal roughness/bump map
function createBrushedMetalTexture() {
  return createCanvasTexture(512, 512, (ctx, w, h) => {
    ctx.fillStyle = '#808080';
    ctx.fillRect(0, 0, w, h);
    for (let y = 0; y < h; y++) {
      const v = 112 + Math.floor(Math.sin(y * 0.6) * 8 + (Math.random() - 0.5) * 34);
      ctx.fillStyle = `rgb(${v},${v},${v})`;
      ctx.fillRect(0, y, w, 1);
    }
    // Fine horizontal micro-scratches
    for (let i = 0; i < 650; i++) {
      const y = Math.random() * h;
      const x = Math.random() * w;
      const len = 30 + Math.random() * 140;
      const alpha = 0.04 + Math.random() * 0.08;
      ctx.fillStyle = Math.random() > 0.5 ? `rgba(255,255,255,${alpha})` : `rgba(0,0,0,${alpha})`;
      ctx.fillRect(x, y, len, 1);
    }
  }, 2, 2);
}

// Concentric lathe-turned grain for gears and hubs
function createTurnedMetalTexture() {
  return createCanvasTexture(512, 512, (ctx, w, h) => {
    const cx = w * 0.5;
    const cy = h * 0.5;
    ctx.fillStyle = '#7e7e7e';
    ctx.fillRect(0, 0, w, h);
    for (let r = 2; r < w * 0.72; r += 1.4) {
      const shade = 110 + Math.floor(Math.sin(r * 0.9) * 14 + (Math.random() - 0.5) * 20);
      ctx.strokeStyle = `rgb(${shade},${shade},${shade})`;
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, Math.PI * 2);
      ctx.stroke();
    }
  });
}

// Honed dark architectural slate texture for the base plinth
function createSlateTexture() {
  const colorTex = createCanvasTexture(512, 512, (ctx, w, h) => {
    ctx.fillStyle = '#1b1f26';
    ctx.fillRect(0, 0, w, h);
    // Subtle mineral clouds
    for (let i = 0; i < 240; i++) {
      const x = Math.random() * w;
      const y = Math.random() * h;
      const rad = 14 + Math.random() * 68;
      const grad = ctx.createRadialGradient(x, y, 0, x, y, rad);
      const tone = Math.random() > 0.5 ? '42,48,58' : '14,17,22';
      grad.addColorStop(0, `rgba(${tone}, 0.14)`);
      grad.addColorStop(1, `rgba(${tone}, 0)`);
      ctx.fillStyle = grad;
      ctx.fillRect(x - rad, y - rad, rad * 2, rad * 2);
    }
    // Micro-speckle
    for (let i = 0; i < 4500; i++) {
      const x = Math.random() * w;
      const y = Math.random() * h;
      const v = 22 + Math.floor(Math.random() * 28);
      ctx.fillStyle = `rgba(${v},${v + 2},${v + 6},0.28)`;
      ctx.fillRect(x, y, 1.5, 1.5);
    }
  }, 3, 2);
  colorTex.colorSpace = THREE.SRGBColorSpace;
  return colorTex;
}

// Artisan swirled glass / metallic marble texture so rolling quaternion spin is unmistakably visible!
function createSwirlMarbleTexture(baseHex, ribbonHex, accentHex, veins = 4) {
  const tex = createCanvasTexture(512, 256, (ctx, w, h) => {
    const grad = ctx.createLinearGradient(0, 0, 0, h);
    grad.addColorStop(0, baseHex);
    grad.addColorStop(0.5, ribbonHex);
    grad.addColorStop(1, baseHex);
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);

    // Sweeping organic cat's-eye ribbons
    for (let i = 0; i < veins; i++) {
      ctx.save();
      ctx.beginPath();
      const phase = (i / veins) * Math.PI * 2;
      for (let x = 0; x <= w; x += 6) {
        const t = (x / w) * Math.PI * 2;
        const y =
          h * 0.5 +
          Math.sin(t * 2 + phase) * h * 0.28 +
          Math.cos(t * 3 - phase * 1.4) * h * 0.10;
        if (x === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.strokeStyle = i % 2 === 0 ? accentHex : ribbonHex;
      ctx.globalAlpha = 0.72;
      ctx.lineWidth = 10 + (i % 3) * 5;
      ctx.lineCap = 'round';
      ctx.stroke();

      // Delicate bright specular core line inside each ribbon
      ctx.strokeStyle = '#ffffff';
      ctx.globalAlpha = 0.28;
      ctx.lineWidth = 2.5;
      ctx.stroke();
      ctx.restore();
    }
  });
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

// Custom studio light-box HDR-like environment for rich specular highlights on brass, steel & glass
export function createStudioEnvironment(renderer) {
  const pmrem = new THREE.PMREMGenerator(renderer);
  pmrem.compileEquirectangularShader();

  const envScene = new THREE.Scene();
  envScene.background = new THREE.Color(0x0c0f16);

  // Architectural twin linear studio overhead softbox strips (gives crisp crystal reflections without milky haze on glass!)
  const softboxMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(3.6, 3.3, 2.8) });
  for (const zOff of [-4.2, 4.2]) {
    const strip = new THREE.Mesh(new THREE.PlaneGeometry(16, 1.8), softboxMat);
    strip.position.set(0, 12, zOff);
    strip.rotation.x = Math.PI * 0.5;
    envScene.add(strip);
  }

  // Cool architectural key strip (front-left) for crisp metallic horizon contrast
  const keyStripMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(2.5, 2.9, 3.6) });
  const leftStrip = new THREE.Mesh(new THREE.PlaneGeometry(14, 2.4), keyStripMat);
  leftStrip.position.set(-13, 5.5, 6);
  leftStrip.lookAt(0, 3, 0);
  envScene.add(leftStrip);

  // Warm amber rim strip (right-rear) to make brass & copper glow like gold
  const rimStripMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(3.8, 2.55, 1.45) });
  const rightStrip = new THREE.Mesh(new THREE.PlaneGeometry(12, 2.6), rimStripMat);
  rightStrip.position.set(13, 6.5, -5);
  rightStrip.lookAt(0, 3, 0);
  envScene.add(rightStrip);

  // Low subtle warm bounce strip near front-right
  const fillMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(1.4, 1.35, 1.25) });
  const frontFill = new THREE.Mesh(new THREE.PlaneGeometry(10, 4), fillMat);
  frontFill.position.set(6, 2.5, 12);
  frontFill.lookAt(0, 3, 0);
  envScene.add(frontFill);

  // High-contrast vertical studio light bars for unmistakable chrome & glass specular lines
  const accentBarMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(4.0, 3.85, 3.5) });
  for (const pos of [[-8, 7, -10], [9, 8, 9], [-11, 3, -6]]) {
    const bar = new THREE.Mesh(new THREE.PlaneGeometry(1.4, 9), accentBarMat);
    bar.position.set(pos[0], pos[1], pos[2]);
    bar.lookAt(0, 4, 0);
    envScene.add(bar);
  }

  const envRT = pmrem.fromScene(envScene, 0.035);
  pmrem.dispose();
  return envRT.texture;
}

export function createMaterials() {
  const brushedMap = createBrushedMetalTexture();
  const turnedMap = createTurnedMetalTexture();
  const slateMap = createSlateTexture();

  // Polished C360 architectural brass (tracks, hero gears, screw blades)
  const brass = new THREE.MeshStandardMaterial({
    color: 0xd8ad59,
    metalness: 0.92,
    roughness: 0.24,
    roughnessMap: brushedMap,
    bumpMap: brushedMap,
    bumpScale: 0.008,
    envMapIntensity: 1.35,
  });

  // Lathe-turned brass for gear faces & precision collars
  const brassTurned = new THREE.MeshStandardMaterial({
    color: 0xdfb663,
    metalness: 0.94,
    roughness: 0.21,
    roughnessMap: turnedMap,
    bumpMap: turnedMap,
    bumpScale: 0.012,
    envMapIntensity: 1.45,
  });

  // Burnished rose copper (Ferris scoops, diverter vane, companion gears)
  const copper = new THREE.MeshStandardMaterial({
    color: 0xc9764a,
    metalness: 0.91,
    roughness: 0.26,
    roughnessMap: turnedMap,
    bumpMap: turnedMap,
    bumpScale: 0.01,
    envMapIntensity: 1.35,
  });

  // Polished chrome steel (deflector pegs, axles, precision fasteners)
  const chrome = new THREE.MeshStandardMaterial({
    color: 0xe4e9f0,
    metalness: 0.98,
    roughness: 0.09,
    envMapIntensity: 1.55,
  });

  // Brushed gunmetal steel (structural stanchions, frames, cross-ties, deck)
  const gunmetal = new THREE.MeshStandardMaterial({
    color: 0x303642,
    metalness: 0.84,
    roughness: 0.36,
    roughnessMap: brushedMap,
    bumpMap: brushedMap,
    bumpScale: 0.009,
    envMapIntensity: 1.15,
  });

  // Dark anodized slate-steel (obstacle board surface, heavy brackets)
  const darkSteel = new THREE.MeshStandardMaterial({
    color: 0x222731,
    metalness: 0.72,
    roughness: 0.42,
    roughnessMap: brushedMap,
    envMapIntensity: 1.0,
  });

  // Honed dark basalt plinth
  const plinth = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: slateMap,
    metalness: 0.14,
    roughness: 0.56,
    bumpMap: slateMap,
    bumpScale: 0.015,
    envMapIntensity: 0.85,
  });

  // TRUE REFRACTIVE BOROSILICATE GLASS (Hero Screw Cylinder, Crystal Vortex Funnel, Ferris Shield)
  // Ultra-clear optical glass with crisp Fresnel rim highlights and real IOR 1.48 refraction!
  const heroGlass = new THREE.MeshPhysicalMaterial({
    color: 0xf4faff,
    metalness: 0.0,
    roughness: 0.018,
    transmission: 0.95,
    ior: 1.48,
    thickness: 0.22,
    attenuationColor: new THREE.Color(0xd8eefc),
    attenuationDistance: 6.5,
    clearcoat: 1.0,
    clearcoatRoughness: 0.015,
    envMapIntensity: 1.25,
    side: THREE.DoubleSide,
  });

  // Sleek translucent architectural glass for track side guardrails & obstacle board enclosure
  // Uses alpha blending (depthWrite: false) so overlapping glass rails never hide marbles or slow framerate.
  const railGlass = new THREE.MeshPhysicalMaterial({
    color: 0xdff2ff,
    metalness: 0.02,
    roughness: 0.06,
    transparent: true,
    opacity: 0.22,
    ior: 1.5,
    reflectivity: 0.92,
    clearcoat: 1.0,
    clearcoatRoughness: 0.04,
    envMapIntensity: 1.4,
    side: THREE.DoubleSide,
    depthWrite: false,
  });

  // 6 Artisan Opaque High-Gloss Marble Materials (Refracted cleanly through heroGlass!)
  const marbleMaterials = [
    // 0. Mirror Chrome Bearing
    new THREE.MeshPhysicalMaterial({
      color: 0xf0f4fa,
      metalness: 0.98,
      roughness: 0.05,
      clearcoat: 0.6,
      envMapIntensity: 1.7,
      map: createSwirlMarbleTexture('#dce2ec', '#f6f9ff', '#9aa6b8', 3),
    }),
    // 1. Cobalt Borosilicate Swirl
    new THREE.MeshPhysicalMaterial({
      color: 0xffffff,
      metalness: 0.08,
      roughness: 0.06,
      clearcoat: 1.0,
      clearcoatRoughness: 0.02,
      ior: 1.55,
      reflectivity: 0.95,
      envMapIntensity: 1.65,
      map: createSwirlMarbleTexture('#0c3370', '#1d6bd1', '#9fe6ff', 5),
    }),
    // 2. Amber-Gold Venetian Glass
    new THREE.MeshPhysicalMaterial({
      color: 0xffffff,
      metalness: 0.14,
      roughness: 0.06,
      clearcoat: 1.0,
      clearcoatRoughness: 0.02,
      envMapIntensity: 1.65,
      map: createSwirlMarbleTexture('#6e2708', '#d97b1e', '#ffe49e', 5),
    }),
    // 3. Emerald Cat's-Eye Glass
    new THREE.MeshPhysicalMaterial({
      color: 0xffffff,
      metalness: 0.10,
      roughness: 0.06,
      clearcoat: 1.0,
      clearcoatRoughness: 0.02,
      envMapIntensity: 1.65,
      map: createSwirlMarbleTexture('#094232', '#179b73', '#9cfce0', 5),
    }),
    // 4. Burnished Solid Gold
    new THREE.MeshPhysicalMaterial({
      color: 0xffffff,
      metalness: 0.94,
      roughness: 0.14,
      clearcoat: 0.5,
      envMapIntensity: 1.65,
      map: createSwirlMarbleTexture('#b8842e', '#f0c462', '#fff0be', 4),
    }),
    // 5. Ruby & Obsidian Filigree
    new THREE.MeshPhysicalMaterial({
      color: 0xffffff,
      metalness: 0.12,
      roughness: 0.05,
      clearcoat: 1.0,
      clearcoatRoughness: 0.02,
      envMapIntensity: 1.65,
      map: createSwirlMarbleTexture('#3b0a17', '#b81d3d', '#ffb3c1', 5),
    }),
  ];

  return {
    brass,
    brassTurned,
    copper,
    chrome,
    gunmetal,
    darkSteel,
    plinth,
    heroGlass,
    railGlass,
    marbleMaterials,
  };
}
