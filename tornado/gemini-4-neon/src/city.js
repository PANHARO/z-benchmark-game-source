import {
  Object3D,
  Matrix4,
  Group,
  CircleGeometry,
  MeshStandardMaterial,
  Mesh,
  CylinderGeometry,
  ConeGeometry,
  InstancedMesh,
  BoxGeometry,
  PlaneGeometry,
  Color,
  IcosahedronGeometry,
} from 'three'
import {
  createRng,
  CITY_GRID_BLOCKS,
  CELL_STRIDE,
  ROAD_WIDTH,
  BLOCK_SIZE,
  WORLD_HALF_SIZE,
} from './settings.js'

const cityDummy = new Object3D(),
  hiddenMatrix = new Matrix4().makeScale(0, 0, 0),
  ROOF_COLORS = [12730636, 3359061, 10033947, 1013358, 4674921, 11817737, 1981066],
  AWNING_COLORS = [15680580, 1096065, 3900150, 16096779, 15485081, 440020],
  VEHICLE_COLORS = [15680580, 3900150, 1096065, 16347926, 16317180, 9133302, 440020, 15485081],
  TREE_GREENS = [2278750, 1483594, 4906624, 1409085, 8702998, 1096065],
  PINE_GREENS = [1409085, 1467700, 1013358, 1332013]
class CityWorld {
  root = new Group()
  buildings = []
  trees = []
  streetProps = []
  vehicles = []
  roadCoords = []
  pineTrunks
  pineCanopy1
  pineCanopy2
  oakTrunks
  oakCanopies
  lampPoles
  lampHeads
  hydrantsMesh
  benchesMesh
  fountainWaterMesh = null
  pineIndices = []
  oakIndices = []
  lampIndices = []
  hydrantIndices = []
  benchIndices = []
  geometriesToDispose = []
  materialsToDispose = []
  trackGeo(t) {
    return (this.geometriesToDispose.push(t), t)
  }
  trackMat(t) {
    return (this.materialsToDispose.push(t), t)
  }
  constructor(t, e, s) {
    const o = createRng(s)
    ;(t.add(this.root),
      this.computeRoadGrid(),
      this.buildTerrainAndRoads(e, o),
      this.buildBlocksAndBuildings(e, o),
      this.buildInstancedFoliageAndProps(),
      this.buildTraffic(o))
  }
  computeRoadGrid() {
    for (let e = 0; e <= CITY_GRID_BLOCKS; e++) this.roadCoords.push(-147 + e * CELL_STRIDE)
  }
  buildTerrainAndRoads(t, e) {
    const s = this.trackGeo(new CircleGeometry(540, 48))
    s.rotateX(-Math.PI / 2)
    const o = this.trackMat(
        new MeshStandardMaterial({ color: '#0ea5e9', roughness: 0.18, metalness: 0.35 }),
      ),
      a = new Mesh(s, o)
    ;((a.position.y = -1.2), this.root.add(a))
    const h = this.trackGeo(new CylinderGeometry(235, 255, 1.4, 36)),
      n = this.trackMat(new MeshStandardMaterial({ map: t.grass, roughness: 0.92, metalness: 0 })),
      i = this.trackMat(new MeshStandardMaterial({ color: '#4ea854', roughness: 0.92, metalness: 0 })),
      d = new Mesh(h, i)
    ;((d.position.y = -0.78), (d.receiveShadow = !0), this.root.add(d))
    const m = this.trackGeo(new ConeGeometry(28, 16, 7)),
      c = this.trackMat(new MeshStandardMaterial({ color: '#3b8c47', roughness: 0.9, flatShading: !0 })),
      p = new InstancedMesh(m, c, 26)
    for (let H = 0; H < 26; H++) {
      const E = (H / 26) * Math.PI * 2 + e() * 0.2,
        O = 192 + e() * 34,
        $ = 0.8 + e() * 1.4,
        nt = 0.6 + e() * 1.3
      ;(cityDummy.position.set(Math.cos(E) * O, nt * 5.5 - 1.2, Math.sin(E) * O),
        cityDummy.rotation.set(0, e() * Math.PI, 0),
        cityDummy.scale.set($, nt, $ * (0.8 + e() * 0.4)),
        cityDummy.updateMatrix(),
        p.setMatrixAt(H, cityDummy.matrix))
    }
    ;((p.instanceMatrix.needsUpdate = !0), (p.receiveShadow = !0), this.root.add(p))
    const u = CITY_GRID_BLOCKS * CELL_STRIDE + ROAD_WIDTH,
      w = this.trackGeo(new BoxGeometry(u + 4, 0.3, u + 4)),
      f = this.trackMat(new MeshStandardMaterial({ color: '#334155', roughness: 0.88 })),
      l = new Mesh(w, f)
    ;((l.position.y = -0.18), (l.receiveShadow = !0), this.root.add(l))
    const r = this.trackGeo(new PlaneGeometry(BLOCK_SIZE, ROAD_WIDTH))
    r.rotateX(-Math.PI / 2)
    const M = this.trackMat(new MeshStandardMaterial({ map: t.roadH, roughness: 0.86, metalness: 0.04 })),
      S = this.trackGeo(new PlaneGeometry(ROAD_WIDTH, BLOCK_SIZE))
    S.rotateX(-Math.PI / 2)
    const y = this.trackMat(new MeshStandardMaterial({ map: t.roadV, roughness: 0.86, metalness: 0.04 })),
      v = this.trackGeo(new PlaneGeometry(ROAD_WIDTH, ROAD_WIDTH))
    v.rotateX(-Math.PI / 2)
    const x = this.trackMat(
        new MeshStandardMaterial({ map: t.intersection, roughness: 0.85, metalness: 0.05 }),
      ),
      k = this.roadCoords.length,
      T = CITY_GRID_BLOCKS,
      C = new InstancedMesh(r, M, k * T),
      I = new InstancedMesh(S, y, k * T),
      B = new InstancedMesh(v, x, k * k)
    ;((C.receiveShadow = !0), (I.receiveShadow = !0), (B.receiveShadow = !0))
    let P = 0,
      L = 0,
      G = 0
    for (let H = 0; H < k; H++) {
      const E = this.roadCoords[H]
      for (let O = 0; O < T; O++) {
        const $ = this.roadCoords[O] + CELL_STRIDE * 0.5
        ;(cityDummy.position.set($, 0.02, E),
          cityDummy.rotation.set(0, 0, 0),
          cityDummy.scale.set(1, 1, 1),
          cityDummy.updateMatrix(),
          C.setMatrixAt(P++, cityDummy.matrix))
        const nt = this.roadCoords[O] + CELL_STRIDE * 0.5,
          Ut = this.roadCoords[H]
        ;(cityDummy.position.set(Ut, 0.02, nt),
          cityDummy.updateMatrix(),
          I.setMatrixAt(L++, cityDummy.matrix))
      }
      for (let O = 0; O < k; O++)
        (cityDummy.position.set(this.roadCoords[O], 0.025, E),
          cityDummy.rotation.set(0, 0, 0),
          cityDummy.scale.set(1, 1, 1),
          cityDummy.updateMatrix(),
          B.setMatrixAt(G++, cityDummy.matrix))
    }
    ;((C.instanceMatrix.needsUpdate = !0),
      (I.instanceMatrix.needsUpdate = !0),
      (B.instanceMatrix.needsUpdate = !0),
      this.root.add(C, I, B))
    const F = this.trackGeo(new BoxGeometry(BLOCK_SIZE, 0.24, BLOCK_SIZE)),
      N = this.trackMat(new MeshStandardMaterial({ map: t.sidewalk, roughness: 0.88 })),
      W = this.trackGeo(new BoxGeometry(BLOCK_SIZE - 2.6, 0.28, BLOCK_SIZE - 2.6)),
      U = new InstancedMesh(F, N, T * T)
    U.receiveShadow = !0
    let X = 0
    for (let H = 0; H < T; H++)
      for (let E = 0; E < T; E++) {
        const O = this.roadCoords[E] + CELL_STRIDE * 0.5,
          $ = this.roadCoords[H] + CELL_STRIDE * 0.5
        if (
          (cityDummy.position.set(O, 0.08, $),
          cityDummy.rotation.set(0, 0, 0),
          cityDummy.scale.set(1, 1, 1),
          cityDummy.updateMatrix(),
          U.setMatrixAt(X++, cityDummy.matrix),
          this.isParkBlock(E, H))
        ) {
          const nt = new Mesh(W, n)
          ;(nt.position.set(O, 0.11, $), (nt.receiveShadow = !0), this.root.add(nt))
        }
      }
    ;((U.instanceMatrix.needsUpdate = !0), this.root.add(U))
  }
  isParkBlock(t, e) {
    return (
      (t === 3 && e === 4) ||
      (t === 2 && e === 5) ||
      (t === 1 && e === 2) ||
      (t === 5 && e === 2) ||
      (t === 5 && e === 5)
    )
  }
  getBlockZone(t, e) {
    if (this.isParkBlock(t, e)) return 'park'
    const s = Math.abs(t - 3),
      o = Math.abs(e - 2.4),
      a = Math.hypot(s, o)
    return a <= 1.25 ? 'downtown' : a <= 2.35 ? 'midtown' : 'suburb'
  }
  buildBlocksAndBuildings(t, e) {
    const s = {
        cottage: t.facades.cottage.map((l) =>
          this.trackMat(
            new MeshStandardMaterial({
              map: l,
              roughnessMap: t.facadeRoughness.standard,
              roughness: 0.78,
              metalness: 0.05,
            }),
          ),
        ),
        retail: t.facades.retail.map((l) =>
          this.trackMat(
            new MeshStandardMaterial({
              map: l,
              roughnessMap: t.facadeRoughness.standard,
              roughness: 0.74,
              metalness: 0.08,
            }),
          ),
        ),
        apartment: t.facades.apartment.map((l) =>
          this.trackMat(
            new MeshStandardMaterial({
              map: l,
              roughnessMap: t.facadeRoughness.standard,
              roughness: 0.68,
              metalness: 0.12,
            }),
          ),
        ),
        office: t.facades.office.map((l) =>
          this.trackMat(
            new MeshStandardMaterial({
              map: l,
              roughnessMap: t.facadeRoughness.standard,
              roughness: 0.55,
              metalness: 0.25,
            }),
          ),
        ),
        skyscraper: t.facades.skyscraper.map((l) =>
          this.trackMat(
            new MeshStandardMaterial({
              map: l,
              roughnessMap: t.facadeRoughness.glass,
              roughness: 0.22,
              metalness: 0.65,
              envMapIntensity: 1.35,
            }),
          ),
        ),
      },
      o = ROOF_COLORS.map((l) =>
        this.trackMat(new MeshStandardMaterial({ color: l, roughness: 0.72, metalness: 0.12 })),
      ),
      a = AWNING_COLORS.map((l) =>
        this.trackMat(new MeshStandardMaterial({ color: l, roughness: 0.65, metalness: 0.05 })),
      ),
      h = this.trackMat(new MeshStandardMaterial({ color: '#475569', roughness: 0.45, metalness: 0.7 })),
      n = this.trackMat(new MeshStandardMaterial({ color: '#e2e8f0', roughness: 0.85, metalness: 0.05 })),
      i = this.trackMat(new MeshStandardMaterial({ map: t.rubble, roughness: 0.96, metalness: 0.02 })),
      d = this.trackGeo(new BoxGeometry(1, 1, 1)),
      m = this.trackGeo(new ConeGeometry(0.76, 1, 4))
    m.rotateY(Math.PI / 4)
    const c = this.trackGeo(new CylinderGeometry(0.5, 0.5, 1, 10)),
      p = this.trackGeo(new BoxGeometry(1, 0.35, 1))
    let u = 1
    const w = (l) => {
        const r = new Group()
        r.position.set(l.x, 0.2, l.z)
        const M = s[l.style],
          S = M[Math.floor(e() * M.length)],
          y = o[ROOF_COLORS.indexOf(l.roofHex) >= 0 ? ROOF_COLORS.indexOf(l.roofHex) : 0],
          v = a[AWNING_COLORS.indexOf(l.accentHex) >= 0 ? AWNING_COLORS.indexOf(l.accentHex) : 0],
          x = new Mesh(d, S)
        if (
          (x.scale.set(l.w, l.h, l.d),
          (x.position.y = l.h * 0.5),
          (x.castShadow = !0),
          (x.receiveShadow = !0),
          r.add(x),
          l.style === 'cottage')
        ) {
          const P = Math.min(3.4, l.w * 0.44),
            L = new Mesh(m, y)
          ;(L.scale.set(l.w * 1.12, P, l.d * 1.12),
            (L.position.y = l.h + P * 0.5 - 0.05),
            (L.castShadow = !0),
            (L.receiveShadow = !0),
            r.add(L))
          const G = new Mesh(d, y)
          ;(G.scale.set(0.85, 1.8, 0.85),
            G.position.set(l.w * 0.25, l.h + P * 0.5, -l.d * 0.15),
            (G.castShadow = !0),
            r.add(G))
          const F = new Mesh(d, v)
          ;(F.scale.set(l.w * 0.55, 0.35, 1.1),
            F.position.set(0, 2.2, l.d * 0.5 + 0.4),
            (F.rotation.x = 0.25),
            r.add(F))
        } else if (l.style === 'retail' || l.style === 'apartment') {
          const P = new Mesh(d, n)
          ;(P.scale.set(l.w + 0.45, 0.55, l.d + 0.45),
            (P.position.y = l.h + 0.25),
            (P.castShadow = !0),
            (P.receiveShadow = !0),
            r.add(P))
          const L = new Mesh(d, v)
          if ((L.scale.set(l.w + 0.7, 0.45, l.d + 0.7), (L.position.y = 2.9), r.add(L), e() > 0.45)) {
            const G = new Mesh(d, h)
            ;(G.scale.set(l.w * 0.35, 1.35, l.d * 0.35),
              G.position.set(-l.w * 0.18, l.h + 1.15, l.d * 0.12),
              (G.castShadow = !0),
              r.add(G))
          } else {
            const G = new Mesh(c, y)
            ;(G.scale.set(2.1, 2.2, 2.1),
              G.position.set(l.w * 0.2, l.h + 1.8, -l.d * 0.2),
              (G.castShadow = !0),
              r.add(G))
          }
        } else if (l.style === 'office') {
          const P = l.h * 0.24,
            L = new Mesh(d, S)
          ;(L.scale.set(l.w * 0.74, P, l.d * 0.74),
            (L.position.y = l.h + P * 0.5),
            (L.castShadow = !0),
            (L.receiveShadow = !0),
            r.add(L))
          const G = new Mesh(d, n)
          ;(G.scale.set(l.w * 0.78, 0.65, l.d * 0.78), (G.position.y = l.h + P + 0.3), r.add(G))
          const F = new Mesh(c, h)
          ;(F.scale.set(0.32, 5.2, 0.32), (F.position.y = l.h + P + 2.9), r.add(F))
        } else {
          const P = l.h * 0.28,
            L = new Mesh(d, S)
          ;(L.scale.set(l.w * 0.76, P, l.d * 0.76),
            (L.position.y = l.h + P * 0.5),
            (L.castShadow = !0),
            (L.receiveShadow = !0),
            r.add(L))
          const G = new Mesh(d, v)
          ;(G.scale.set(l.w * 0.8, 0.85, l.d * 0.8), (G.position.y = l.h + P + 0.4), r.add(G))
          const F = l.h * 0.14,
            N = new Mesh(d, S)
          ;(N.scale.set(l.w * 0.48, F, l.d * 0.48),
            (N.position.y = l.h + P + F * 0.5 + 0.5),
            (N.castShadow = !0),
            r.add(N))
          const W = new Mesh(c, n)
          ;(W.scale.set(0.35, 8.5, 0.35), (W.position.y = l.h + P + F + 4.5), r.add(W))
        }
        const k = new Mesh(p, i)
        ;(k.scale.set(l.w * 1.04, 1, l.d * 1.04),
          k.position.set(l.x, 0.32, l.z),
          (k.receiveShadow = !0),
          (k.visible = !1),
          this.root.add(k),
          this.root.add(r))
        const T = [0, 35, 95, 220, 440],
          C = [0, 250, 750, 1800, 4200],
          I = [0, 22, 58, 130, 260],
          B = T[l.tier] * (0.85 + e() * 0.3)
        this.buildings.push({
          id: u++,
          x: l.x,
          z: l.z,
          width: l.w,
          depth: l.d,
          height: l.h,
          radius: Math.hypot(l.w, l.d) * 0.52,
          tier: l.tier,
          style: l.style,
          hp: B,
          maxHp: B,
          lastChunkHp: B,
          scoreValue: C[l.tier],
          massValue: I[l.tier],
          primaryColor: new Color(l.primaryHex),
          roofColor: new Color(l.roofHex),
          accentColor: new Color(l.accentHex),
          destroyed: !1,
          shakePhase: e() * Math.PI * 2,
          shakeAmp: 0,
          tiltX: 0,
          tiltZ: 0,
          group: r,
          rubbleMesh: k,
        })
      },
      f = {
        cottage: [16708551, 16701354, 13761253, 14742270, 16574451],
        retail: [14445386, 15381256, 1357990, 14768996],
        apartment: [15857145, 16710083, 16772565, 14739455],
        office: [13358561, 16109737, 14078929],
        skyscraper: [959977, 1357990, 6514417, 3718648],
      }
    for (let l = 0; l < CITY_GRID_BLOCKS; l++)
      for (let r = 0; r < CITY_GRID_BLOCKS; r++) {
        const M = this.roadCoords[r] + CELL_STRIDE * 0.5,
          S = this.roadCoords[l] + CELL_STRIDE * 0.5,
          y = this.getBlockZone(r, l)
        if ((this.addBlockStreetFurniture(M, S, e), y === 'park'))
          this.populateParkBlock(M, S, r === 3 && l === 4, e, w)
        else if (y === 'suburb') {
          const v = [
            [-7.4, -7.4],
            [7.4, -7.4],
            [-7.4, 7.4],
            [7.4, 7.4],
          ]
          for (const [x, k] of v) {
            if (e() < 0.1) {
              this.queueTree(M + x, S + k, 0.9 + e() * 0.4, e() < 0.4, e)
              continue
            }
            const T = e() < 0.18,
              C = T ? 'retail' : 'cottage',
              I = T ? 7.5 + e() * 2.5 : 6.2 + e() * 2.4,
              B = T ? 7.5 + e() * 2.5 : 6.2 + e() * 2.4,
              P = T ? 7.5 + e() * 3.5 : 4.6 + e() * 2.4,
              L = f[C]
            w({
              x: M + x + (e() - 0.5) * 1.4,
              z: S + k + (e() - 0.5) * 1.4,
              w: I,
              d: B,
              h: P,
              tier: T ? 2 : 1,
              style: C,
              primaryHex: L[Math.floor(e() * L.length)],
              roofHex: ROOF_COLORS[Math.floor(e() * ROOF_COLORS.length)],
              accentHex: AWNING_COLORS[Math.floor(e() * AWNING_COLORS.length)],
            })
          }
          ;(this.queueTree(M, S, 0.9 + e() * 0.35, e() < 0.5, e),
            this.queueTree(M + (e() - 0.5) * 20, S + (e() > 0.5 ? 12.6 : -12.6), 0.78 + e() * 0.3, !1, e))
        } else if (y === 'midtown') {
          const v =
            e() < 0.5
              ? [
                  { ox: -7, oz: -6.8, w: 10.5, d: 10.2 },
                  { ox: 7.2, oz: -6.8, w: 9.8, d: 10.2 },
                  { ox: -6.8, oz: 7.2, w: 10.2, d: 9.8 },
                  { ox: 7, oz: 7.2, w: 10, d: 9.8 },
                ]
              : [
                  { ox: -6.8, oz: 0, w: 11.4, d: 20.5 },
                  { ox: 7.2, oz: -6.6, w: 10.2, d: 10.4 },
                  { ox: 7.2, oz: 6.8, w: 10.2, d: 10.4 },
                ]
          for (const x of v) {
            const k = e(),
              T = k < 0.36 ? 'retail' : k < 0.78 ? 'apartment' : 'office',
              C = T === 'office' ? 3 : 2,
              I = T === 'retail' ? 8.5 + e() * 5 : T === 'apartment' ? 13 + e() * 9.5 : 20 + e() * 10,
              B = f[T]
            w({
              x: M + x.ox,
              z: S + x.oz,
              w: x.w * (0.85 + e() * 0.14),
              d: x.d * (0.85 + e() * 0.14),
              h: I,
              tier: C,
              style: T,
              primaryHex: B[Math.floor(e() * B.length)],
              roofHex: ROOF_COLORS[Math.floor(e() * ROOF_COLORS.length)],
              accentHex: AWNING_COLORS[Math.floor(e() * AWNING_COLORS.length)],
            })
          }
          for (let x = 0; x < 3; x++) {
            const k = x % 2 === 0 ? -13.6 : 13.6
            this.queueTree(M + (e() - 0.5) * 18, S + k, 0.75 + e() * 0.25, !1, e)
          }
        } else {
          if (r === 3 && l === 2) {
            const x = f.skyscraper
            ;(w({
              x: M - 3.5,
              z: S,
              w: 14.5,
              d: 15.5,
              h: 48,
              tier: 4,
              style: 'skyscraper',
              primaryHex: x[0],
              roofHex: ROOF_COLORS[1],
              accentHex: 3718648,
            }),
              w({
                x: M + 9.2,
                z: S - 6.8,
                w: 8.6,
                d: 9.2,
                h: 28,
                tier: 3,
                style: 'office',
                primaryHex: f.office[1],
                roofHex: ROOF_COLORS[2],
                accentHex: 16096779,
              }),
              w({
                x: M + 9.2,
                z: S + 7,
                w: 8.6,
                d: 9.4,
                h: 34,
                tier: 4,
                style: 'skyscraper',
                primaryHex: x[1],
                roofHex: ROOF_COLORS[3],
                accentHex: 1096065,
              }))
          } else {
            const x = [
              { ox: -6.8, oz: -6.8, w: 11.4, d: 11.4 },
              { ox: 7, oz: -6.8, w: 10.6, d: 11 },
              { ox: -6.8, oz: 7, w: 10.8, d: 10.6 },
              { ox: 7, oz: 7, w: 11.2, d: 11 },
            ]
            for (const k of x) {
              const T = e() < 0.62,
                C = T ? 'skyscraper' : 'office',
                I = T ? 4 : 3,
                B = T ? 30 + e() * 18 : 20 + e() * 11,
                P = f[C]
              w({
                x: M + k.ox,
                z: S + k.oz,
                w: k.w * (0.86 + e() * 0.14),
                d: k.d * (0.86 + e() * 0.14),
                h: B,
                tier: I,
                style: C,
                primaryHex: P[Math.floor(e() * P.length)],
                roofHex: ROOF_COLORS[Math.floor(e() * ROOF_COLORS.length)],
                accentHex: AWNING_COLORS[Math.floor(e() * AWNING_COLORS.length)],
              })
            }
          }
          ;(this.queueTree(M - 13.8, S - 13.8, 0.8, !1, e),
            this.queueTree(M + 13.8, S + 13.8, 0.8, !1, e))
        }
      }
    for (let l = 0; l < 64; l++) {
      const r = l % 4,
        M = (e() - 0.5) * 310,
        S = WORLD_HALF_SIZE + 8 + e() * 24,
        y = r === 0 || r === 1 ? M : r === 2 ? S : -S,
        v = r === 0 ? S : r === 1 ? -S : M
      this.queueTree(y, v, 1 + e() * 0.65, e() < 0.6, e)
    }
  }
  populateParkBlock(t, e, s, o, a) {
    const h = this.trackGeo(new BoxGeometry(BLOCK_SIZE - 2.6, 0.06, 3.2)),
      n = this.trackGeo(new BoxGeometry(3.2, 0.06, BLOCK_SIZE - 2.6)),
      i = this.trackMat(new MeshStandardMaterial({ color: '#e7dfd3', roughness: 0.9 })),
      d = new Mesh(h, i)
    ;(d.position.set(t, 0.27, e), (d.receiveShadow = !0))
    const m = new Mesh(n, i)
    if ((m.position.set(t, 0.27, e), (m.receiveShadow = !0), this.root.add(d, m), s)) {
      const u = this.trackGeo(new CylinderGeometry(6.4, 6.8, 0.75, 24)),
        w = this.trackMat(new MeshStandardMaterial({ color: '#e2e8f0', roughness: 0.7 })),
        f = new Mesh(u, w)
      ;(f.position.set(t, 0.45, e), (f.receiveShadow = !0), (f.castShadow = !0), this.root.add(f))
      const l = this.trackGeo(new CylinderGeometry(5.6, 5.6, 0.65, 24)),
        r = this.trackMat(
          new MeshStandardMaterial({
            color: '#22d3ee',
            roughness: 0.12,
            metalness: 0.35,
            emissive: '#0891b2',
            emissiveIntensity: 0.25,
          }),
        ),
        M = new Mesh(l, r)
      ;(M.position.set(t, 0.56, e), (this.fountainWaterMesh = M), this.root.add(M))
      const S = this.trackGeo(new CylinderGeometry(0.9, 1.35, 2.5, 12)),
        y = new Mesh(S, w)
      ;(y.position.set(t, 1.6, e), (y.castShadow = !0), this.root.add(y))
    } else
      a({
        x: t,
        z: e,
        w: 5.4,
        d: 5.4,
        h: 3.8,
        tier: 1,
        style: 'cottage',
        primaryHex: 16708551,
        roofHex: 1013358,
        accentHex: 16096779,
      })
    const c = [16007006, 16436245, 11032055, 16486972],
      p = this.trackGeo(new BoxGeometry(3.2, 0.35, 1.4))
    for (let u = 0; u < 4; u++) {
      const w = u % 2 === 0 ? -1 : 1,
        f = u < 2 ? -1 : 1,
        l = this.trackMat(new MeshStandardMaterial({ color: c[u], roughness: 0.85 })),
        r = new Mesh(p, l)
      ;(r.position.set(t + w * 5.2, 0.34, e + f * 5.2),
        (r.rotation.y = w * f * 0.45),
        this.root.add(r),
        this.queueProp(t + w * 3.4, e + f * 9.5, f > 0 ? Math.PI : 0, 'bench', 9584654))
      for (let M = 0; M < 4; M++) {
        const S = t + w * (4.5 + o() * 8.5),
          y = e + f * (4.5 + o() * 8.5)
        Math.hypot(S - t, y - e) < 7.2 || this.queueTree(S, y, 0.88 + o() * 0.55, o() < 0.45, o)
      }
    }
  }
  addBlockStreetFurniture(t, e, s) {
    const o = BLOCK_SIZE * 0.5 - 0.85
    ;(this.queueProp(t - o, e - o, 0, 'lamp', 4674921),
      this.queueProp(t + o, e + o, Math.PI, 'lamp', 4674921),
      s() > 0.35 && this.queueProp(t + o, e - o, Math.PI * 0.5, 'lamp', 4674921),
      s() > 0.35 && this.queueProp(t - o, e + (s() - 0.5) * 14, 0, 'hydrant', 15680580),
      s() > 0.45 && this.queueProp(t + (s() - 0.5) * 14, e + o, 0, 'hydrant', 15680580))
  }
  queueTree(t, e, s, o, a) {
    if (Math.hypot(t - -21, e - 64) < 12.5) return
    const h = o ? PINE_GREENS : TREE_GREENS,
      n = new Color(h[Math.floor(a() * h.length)]),
      i = this.trees.length
    ;(this.trees.push({
      index: i,
      x: t,
      z: e,
      scale: s,
      isPine: o,
      canopyColor: n,
      alive: !0,
      tiltX: 0,
      tiltZ: 0,
    }),
      o ? this.pineIndices.push(i) : this.oakIndices.push(i))
  }
  queueProp(t, e, s, o, a) {
    if (Math.hypot(t - -21, e - 64) < 12.5) return
    const h = this.streetProps.length
    ;(this.streetProps.push({ index: h, x: t, z: e, rotY: s, kind: o, color: new Color(a), alive: !0 }),
      o === 'lamp'
        ? this.lampIndices.push(h)
        : o === 'hydrant'
          ? this.hydrantIndices.push(h)
          : o === 'bench' && this.benchIndices.push(h))
  }
  buildInstancedFoliageAndProps() {
    const t = this.trackMat(new MeshStandardMaterial({ color: '#6b4423', roughness: 0.92 })),
      e = this.trackMat(new MeshStandardMaterial({ color: '#ffffff', roughness: 0.78, flatShading: !0 })),
      s = this.trackGeo(new CylinderGeometry(0.24, 0.38, 2.2, 6)),
      o = this.trackGeo(new ConeGeometry(1.75, 3.6, 7)),
      a = this.trackGeo(new ConeGeometry(1.25, 2.9, 7)),
      h = Math.max(1, this.pineIndices.length)
    ;((this.pineTrunks = new InstancedMesh(s, t, h)),
      (this.pineCanopy1 = new InstancedMesh(o, e, h)),
      (this.pineCanopy2 = new InstancedMesh(a, e, h)),
      (this.pineCanopy1.castShadow = !0),
      (this.pineCanopy2.castShadow = !0),
      (this.pineCanopy1.receiveShadow = !0))
    for (let v = 0; v < this.pineIndices.length; v++) {
      const x = this.trees[this.pineIndices[v]]
      ;(this.updateTreeMatrices(x, v),
        this.pineCanopy1.setColorAt(v, x.canopyColor),
        this.pineCanopy2.setColorAt(v, x.canopyColor.clone().offsetHSL(0, 0.04, 0.06)))
    }
    ;((this.pineTrunks.instanceMatrix.needsUpdate = !0),
      (this.pineCanopy1.instanceMatrix.needsUpdate = !0),
      (this.pineCanopy2.instanceMatrix.needsUpdate = !0),
      this.pineCanopy1.instanceColor && (this.pineCanopy1.instanceColor.needsUpdate = !0),
      this.pineCanopy2.instanceColor && (this.pineCanopy2.instanceColor.needsUpdate = !0),
      this.root.add(this.pineTrunks, this.pineCanopy1, this.pineCanopy2))
    const n = this.trackGeo(new CylinderGeometry(0.24, 0.4, 2.4, 6)),
      i = this.trackGeo(new IcosahedronGeometry(1.85, 1)),
      d = Math.max(1, this.oakIndices.length)
    ;((this.oakTrunks = new InstancedMesh(n, t, d)),
      (this.oakCanopies = new InstancedMesh(i, e, d)),
      (this.oakCanopies.castShadow = !0),
      (this.oakCanopies.receiveShadow = !0))
    for (let v = 0; v < this.oakIndices.length; v++) {
      const x = this.trees[this.oakIndices[v]]
      ;(this.updateTreeMatrices(x, v), this.oakCanopies.setColorAt(v, x.canopyColor))
    }
    ;((this.oakTrunks.instanceMatrix.needsUpdate = !0),
      (this.oakCanopies.instanceMatrix.needsUpdate = !0),
      this.oakCanopies.instanceColor && (this.oakCanopies.instanceColor.needsUpdate = !0),
      this.root.add(this.oakTrunks, this.oakCanopies))
    const m = this.trackGeo(new CylinderGeometry(0.1, 0.16, 4.6, 6)),
      c = this.trackMat(new MeshStandardMaterial({ color: '#334155', roughness: 0.5, metalness: 0.7 })),
      p = this.trackGeo(new BoxGeometry(0.65, 0.25, 0.38)),
      u = this.trackMat(
        new MeshStandardMaterial({
          color: '#fef9c3',
          emissive: '#fde047',
          emissiveIntensity: 0.75,
          roughness: 0.3,
        }),
      ),
      w = Math.max(1, this.lampIndices.length)
    ;((this.lampPoles = new InstancedMesh(m, c, w)),
      (this.lampHeads = new InstancedMesh(p, u, w)),
      (this.lampPoles.castShadow = !0))
    for (let v = 0; v < this.lampIndices.length; v++) {
      const x = this.streetProps[this.lampIndices[v]]
      ;(cityDummy.position.set(x.x, 2.5, x.z),
        cityDummy.rotation.set(0, x.rotY, 0),
        cityDummy.scale.set(1, 1, 1),
        cityDummy.updateMatrix(),
        this.lampPoles.setMatrixAt(v, cityDummy.matrix),
        cityDummy.position.set(x.x + Math.cos(x.rotY) * 0.32, 4.82, x.z - Math.sin(x.rotY) * 0.32),
        cityDummy.updateMatrix(),
        this.lampHeads.setMatrixAt(v, cityDummy.matrix))
    }
    ;((this.lampPoles.instanceMatrix.needsUpdate = !0),
      (this.lampHeads.instanceMatrix.needsUpdate = !0),
      this.root.add(this.lampPoles, this.lampHeads))
    const f = this.trackGeo(new CylinderGeometry(0.24, 0.28, 0.95, 7)),
      l = this.trackMat(new MeshStandardMaterial({ color: '#ef4444', roughness: 0.4, metalness: 0.2 })),
      r = Math.max(1, this.hydrantIndices.length)
    this.hydrantsMesh = new InstancedMesh(f, l, r)
    for (let v = 0; v < this.hydrantIndices.length; v++) {
      const x = this.streetProps[this.hydrantIndices[v]]
      ;(cityDummy.position.set(x.x, 0.65, x.z),
        cityDummy.rotation.set(0, 0, 0),
        cityDummy.scale.set(1, 1, 1),
        cityDummy.updateMatrix(),
        this.hydrantsMesh.setMatrixAt(v, cityDummy.matrix))
    }
    ;((this.hydrantsMesh.instanceMatrix.needsUpdate = !0), this.root.add(this.hydrantsMesh))
    const M = this.trackGeo(new BoxGeometry(2.1, 0.65, 0.72)),
      S = this.trackMat(new MeshStandardMaterial({ color: '#92400e', roughness: 0.8 })),
      y = Math.max(1, this.benchIndices.length)
    ;((this.benchesMesh = new InstancedMesh(M, S, y)), (this.benchesMesh.castShadow = !0))
    for (let v = 0; v < this.benchIndices.length; v++) {
      const x = this.streetProps[this.benchIndices[v]]
      ;(cityDummy.position.set(x.x, 0.56, x.z),
        cityDummy.rotation.set(0, x.rotY, 0),
        cityDummy.scale.set(1, 1, 1),
        cityDummy.updateMatrix(),
        this.benchesMesh.setMatrixAt(v, cityDummy.matrix))
    }
    ;((this.benchesMesh.instanceMatrix.needsUpdate = !0), this.root.add(this.benchesMesh))
  }
  updateTreeMatrices(t, e) {
    const s = t.scale
    t.isPine
      ? (cityDummy.position.set(t.x, 0.2 + 1.1 * s, t.z),
        cityDummy.rotation.set(t.tiltX, 0, t.tiltZ),
        cityDummy.scale.set(s, s, s),
        cityDummy.updateMatrix(),
        this.pineTrunks.setMatrixAt(e, cityDummy.matrix),
        cityDummy.position.set(t.x + t.tiltZ * -1.4, 0.2 + 3.1 * s, t.z + t.tiltX * 1.4),
        cityDummy.updateMatrix(),
        this.pineCanopy1.setMatrixAt(e, cityDummy.matrix),
        cityDummy.position.set(t.x + t.tiltZ * -2.3, 0.2 + 4.9 * s, t.z + t.tiltX * 2.3),
        cityDummy.updateMatrix(),
        this.pineCanopy2.setMatrixAt(e, cityDummy.matrix))
      : (cityDummy.position.set(t.x, 0.2 + 1.2 * s, t.z),
        cityDummy.rotation.set(t.tiltX, 0, t.tiltZ),
        cityDummy.scale.set(s, s, s),
        cityDummy.updateMatrix(),
        this.oakTrunks.setMatrixAt(e, cityDummy.matrix),
        cityDummy.position.set(t.x + t.tiltZ * -1.7, 0.2 + 3.65 * s, t.z + t.tiltX * 1.7),
        cityDummy.scale.set(s * 1.04, s * 0.96, s * 1.04),
        cityDummy.updateMatrix(),
        this.oakCanopies.setMatrixAt(e, cityDummy.matrix))
  }
  removeTree(t) {
    if (t.alive)
      if (((t.alive = !1), t.isPine)) {
        const e = this.pineIndices.indexOf(t.index)
        e >= 0 &&
          (this.pineTrunks.setMatrixAt(e, hiddenMatrix),
          this.pineCanopy1.setMatrixAt(e, hiddenMatrix),
          this.pineCanopy2.setMatrixAt(e, hiddenMatrix),
          (this.pineTrunks.instanceMatrix.needsUpdate = !0),
          (this.pineCanopy1.instanceMatrix.needsUpdate = !0),
          (this.pineCanopy2.instanceMatrix.needsUpdate = !0))
      } else {
        const e = this.oakIndices.indexOf(t.index)
        e >= 0 &&
          (this.oakTrunks.setMatrixAt(e, hiddenMatrix),
          this.oakCanopies.setMatrixAt(e, hiddenMatrix),
          (this.oakTrunks.instanceMatrix.needsUpdate = !0),
          (this.oakCanopies.instanceMatrix.needsUpdate = !0))
      }
  }
  removeStreetProp(t) {
    if (t.alive) {
      if (((t.alive = !1), t.kind === 'lamp')) {
        const e = this.lampIndices.indexOf(t.index)
        e >= 0 &&
          (this.lampPoles.setMatrixAt(e, hiddenMatrix),
          this.lampHeads.setMatrixAt(e, hiddenMatrix),
          (this.lampPoles.instanceMatrix.needsUpdate = !0),
          (this.lampHeads.instanceMatrix.needsUpdate = !0))
      } else if (t.kind === 'hydrant') {
        const e = this.hydrantIndices.indexOf(t.index)
        e >= 0 &&
          (this.hydrantsMesh.setMatrixAt(e, hiddenMatrix),
          (this.hydrantsMesh.instanceMatrix.needsUpdate = !0))
      } else if (t.kind === 'bench') {
        const e = this.benchIndices.indexOf(t.index)
        e >= 0 &&
          (this.benchesMesh.setMatrixAt(e, hiddenMatrix),
          (this.benchesMesh.instanceMatrix.needsUpdate = !0))
      }
    }
  }
  buildTraffic(t) {
    const e = this.trackGeo(new CylinderGeometry(0.36, 0.36, 0.28, 8))
    e.rotateZ(Math.PI / 2)
    const s = this.trackMat(new MeshStandardMaterial({ color: '#18181b', roughness: 0.9 })),
      o = this.trackMat(new MeshStandardMaterial({ color: '#0f172a', roughness: 0.15, metalness: 0.7 })),
      a = this.trackMat(
        new MeshStandardMaterial({ color: '#fef08a', emissive: '#fde047', emissiveIntensity: 0.8 }),
      ),
      h = this.trackMat(
        new MeshStandardMaterial({ color: '#ef4444', emissive: '#dc2626', emissiveIntensity: 0.7 }),
      ),
      n = this.trackGeo(new BoxGeometry(1, 1, 1)),
      i = VEHICLE_COLORS.map((w) =>
        this.trackMat(new MeshStandardMaterial({ color: w, roughness: 0.32, metalness: 0.35 })),
      ),
      d = this.trackMat(new MeshStandardMaterial({ color: '#facc15', roughness: 0.3, metalness: 0.3 })),
      m = this.trackMat(new MeshStandardMaterial({ color: '#0284c7', roughness: 0.35, metalness: 0.25 })),
      c = this.trackMat(new MeshStandardMaterial({ color: '#f8fafc', roughness: 0.4, metalness: 0.15 })),
      p = 82,
      u = 2.35
    for (let w = 0; w < p; w++) {
      const f = t(),
        l = f < 0.48 ? 'sedan' : f < 0.68 ? 'taxi' : f < 0.82 ? 'van' : f < 0.92 ? 'truck' : 'bus',
        r = new Group()
      let M = VEHICLE_COLORS[Math.floor(t() * VEHICLE_COLORS.length)],
        S = i[VEHICLE_COLORS.indexOf(M)],
        y = 3.8,
        v = 1.75,
        x = 1
      l === 'taxi'
        ? ((M = 16436245), (S = d))
        : l === 'bus'
          ? ((M = 165063), (S = m), (y = 6.8), (v = 2.1), (x = 2.6))
          : l === 'truck'
            ? ((M = 16317180), (S = c), (y = 5.4), (v = 2), (x = 2))
            : l === 'van' && ((y = 4.4), (v = 1.85), (x = 1.4))
      const k = l === 'bus' ? 1.85 : l === 'truck' ? 1.05 : 0.72,
        T = new Mesh(n, S)
      if (
        (T.scale.set(v, k, y),
        (T.position.y = 0.38 + k * 0.5),
        (T.castShadow = !0),
        (T.receiveShadow = !0),
        r.add(T),
        l === 'sedan' || l === 'taxi')
      ) {
        const E = new Mesh(n, S)
        ;(E.scale.set(v * 0.86, 0.62, y * 0.52),
          E.position.set(0, 0.38 + k + 0.3, -0.15),
          (E.castShadow = !0),
          r.add(E))
        const O = new Mesh(n, o)
        if (
          (O.scale.set(v * 0.89, 0.44, y * 0.46),
          O.position.set(0, 0.38 + k + 0.28, -0.15),
          r.add(O),
          l === 'taxi')
        ) {
          const $ = new Mesh(n, a)
          ;($.scale.set(0.65, 0.22, 0.28), $.position.set(0, 0.38 + k + 0.72, -0.1), r.add($))
        }
      } else if (l === 'van') {
        const E = new Mesh(n, S)
        ;(E.scale.set(v * 0.94, 0.85, y * 0.78),
          E.position.set(0, 0.38 + k + 0.4, -0.2),
          (E.castShadow = !0),
          r.add(E))
        const O = new Mesh(n, o)
        ;(O.scale.set(v * 0.96, 0.48, y * 0.32), O.position.set(0, 0.38 + k + 0.42, y * 0.2), r.add(O))
      } else if (l === 'truck') {
        const E = new Mesh(n, c)
        ;(E.scale.set(v * 1.02, 1.85, y * 0.68),
          E.position.set(0, 1.55, -y * 0.16),
          (E.castShadow = !0),
          r.add(E))
        const O = new Mesh(n, i[w % i.length])
        ;(O.scale.set(v * 0.92, 1.45, y * 0.28),
          O.position.set(0, 1.25, y * 0.34),
          (O.castShadow = !0),
          r.add(O))
      } else {
        const E = new Mesh(n, o)
        ;(E.scale.set(v + 0.04, 0.68, y * 0.88), E.position.set(0, 1.65, 0.05), r.add(E))
      }
      const C = new Mesh(n, a)
      ;(C.scale.set(v * 0.82, 0.2, 0.12), C.position.set(0, 0.72, y * 0.5 + 0.02), r.add(C))
      const I = new Mesh(n, h)
      ;(I.scale.set(v * 0.82, 0.2, 0.12), I.position.set(0, 0.72, -y * 0.5 - 0.02), r.add(I))
      const B = y * 0.31,
        P = v * 0.5,
        L = [
          [-P, B],
          [P, B],
          [-P, -B],
          [P, -B],
        ]
      for (const [E, O] of L) {
        const $ = new Mesh(e, s)
        ;($.position.set(E, 0.36, O), r.add($))
      }
      const G = Math.floor(t() * this.roadCoords.length),
        F = Math.floor(t() * 4),
        N = this.roadCoords[G],
        W = (t() - 0.5) * (CITY_GRID_BLOCKS * CELL_STRIDE - 16)
      let U = 0,
        X = 0,
        H = 0
      ;(F === 0
        ? ((U = W), (X = N + u), (H = Math.PI / 2))
        : F === 1
          ? ((U = W), (X = N - u), (H = -Math.PI / 2))
          : F === 2
            ? ((U = N - u), (X = W), (H = 0))
            : ((U = N + u), (X = W), (H = Math.PI)),
        r.position.set(U, 0.04, X),
        (r.rotation.y = H),
        this.root.add(r),
        this.vehicles.push({
          id: w + 1,
          kind: l,
          mesh: r,
          color: new Color(M),
          x: U,
          y: 0.04,
          z: X,
          vx: 0,
          vy: 0,
          vz: 0,
          rotX: 0,
          rotY: H,
          rotZ: 0,
          angVx: 0,
          angVy: 0,
          angVz: 0,
          speed: l === 'bus' ? 8.5 : l === 'truck' ? 9.5 : 12 + t() * 5.5,
          dir: F,
          roadIndex: G,
          state: 'driving',
          swirlTimer: 0,
          countedTossed: !1,
          mass: x,
        }))
    }
  }
  updateAmbient(t, e, s, o) {
    if (this.fountainWaterMesh) {
      const m = this.fountainWaterMesh.material
      m.emissiveIntensity = 0.22 + Math.sin(e * 3.5) * 0.08
    }
    const a = (o * 2.1) ** 2
    let h = !1,
      n = !1
    for (let m = 0; m < this.pineIndices.length; m++) {
      const c = this.trees[this.pineIndices[m]]
      if (!c.alive) continue
      const p = s.x - c.x,
        u = s.z - c.z,
        w = p * p + u * u
      if (w < a && w > 0.01) {
        const f = Math.sqrt(w),
          l = Math.min(1, 1 - f / (o * 2.1)),
          r = Math.sin(e * 11 + c.index) * 0.14 * l
        ;((c.tiltZ = (-p / f) * l * 0.42 + r),
          (c.tiltX = (u / f) * l * 0.42 + r),
          this.updateTreeMatrices(c, m),
          (h = !0))
      } else
        (Math.abs(c.tiltX) > 0.005 || Math.abs(c.tiltZ) > 0.005) &&
          ((c.tiltX *= Math.max(0, 1 - t * 5)),
          (c.tiltZ *= Math.max(0, 1 - t * 5)),
          this.updateTreeMatrices(c, m),
          (h = !0))
    }
    for (let m = 0; m < this.oakIndices.length; m++) {
      const c = this.trees[this.oakIndices[m]]
      if (!c.alive) continue
      const p = s.x - c.x,
        u = s.z - c.z,
        w = p * p + u * u
      if (w < a && w > 0.01) {
        const f = Math.sqrt(w),
          l = Math.min(1, 1 - f / (o * 2.1)),
          r = Math.sin(e * 10 + c.index * 1.7) * 0.16 * l
        ;((c.tiltZ = (-p / f) * l * 0.44 + r),
          (c.tiltX = (u / f) * l * 0.44 + r),
          this.updateTreeMatrices(c, m),
          (n = !0))
      } else
        (Math.abs(c.tiltX) > 0.005 || Math.abs(c.tiltZ) > 0.005) &&
          ((c.tiltX *= Math.max(0, 1 - t * 5)),
          (c.tiltZ *= Math.max(0, 1 - t * 5)),
          this.updateTreeMatrices(c, m),
          (n = !0))
    }
    ;(h &&
      ((this.pineTrunks.instanceMatrix.needsUpdate = !0),
      (this.pineCanopy1.instanceMatrix.needsUpdate = !0),
      (this.pineCanopy2.instanceMatrix.needsUpdate = !0)),
      n &&
        ((this.oakTrunks.instanceMatrix.needsUpdate = !0),
        (this.oakCanopies.instanceMatrix.needsUpdate = !0)))
    const i = CITY_GRID_BLOCKS * CELL_STRIDE * 0.5,
      d = 2.35
    for (let m = 0; m < this.vehicles.length; m++) {
      const c = this.vehicles[m]
      if (c.state !== 'driving') continue
      const p = c.speed * t
      c.dir === 0
        ? ((c.x += p), c.x > i && (c.x = -i))
        : c.dir === 1
          ? ((c.x -= p), c.x < -i && (c.x = i))
          : c.dir === 2
            ? ((c.z += p), c.z > i && (c.z = -i))
            : ((c.z -= p), c.z < -i && (c.z = i))
      for (let u = 0; u < this.roadCoords.length; u++) {
        const w = this.roadCoords[u]
        if ((c.dir === 0 || c.dir === 1) && Math.abs(c.x - w) < p * 0.55) {
          if ((c.id * 17 + u * 31 + Math.floor(e)) % 7 === 0) {
            const f = (c.id + u) % 2 === 0
            ;((c.dir = f ? 2 : 3), (c.x = w + (f ? -d : d)), (c.rotY = f ? 0 : Math.PI))
          }
          break
        } else if ((c.dir === 2 || c.dir === 3) && Math.abs(c.z - w) < p * 0.55) {
          if ((c.id * 23 + u * 13 + Math.floor(e)) % 7 === 0) {
            const f = (c.id + u) % 2 === 0
            ;((c.dir = f ? 0 : 1), (c.z = w + (f ? d : -d)), (c.rotY = f ? Math.PI / 2 : -Math.PI / 2))
          }
          break
        }
      }
      ;(c.mesh.position.set(c.x, 0.04, c.z), c.mesh.rotation.set(0, c.rotY, 0))
    }
  }
  dispose(t) {
    t.remove(this.root)
    for (const e of this.geometriesToDispose) e.dispose()
    for (const e of this.materialsToDispose) e.dispose()
    ;((this.geometriesToDispose.length = 0),
      (this.materialsToDispose.length = 0),
      (this.buildings.length = 0),
      (this.trees.length = 0),
      (this.streetProps.length = 0),
      (this.vehicles.length = 0))
  }
}

export { CityWorld }
