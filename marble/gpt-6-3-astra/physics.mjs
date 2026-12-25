import {Vector3, Matrix4, Quaternion} from 'three'

export const TAU = Math.PI * 2, R = .322, STEP = 1/180
export const X = -4.45, Z = -1.60, LOW = 1.26, HIGH = 7.58
export const CX = 2.52, CZ = -.12, RAD = 2.34, DROP = 1.18
export const H = HIGH - LOW, roller = .37, belt = 2*H + TAU*roller, slots = 12, pitch = belt / slots
const clamp = (x,a,b)=>Math.max(a,Math.min(b,x))
const v3 = (x,y,z)=>new Vector3(x,y,z)
const bez = (a,b,c,d,t)=>a*(1-t)**3 + 3*b*t*(1-t)**2 + 3*c*t*t*(1-t) + d*t**3
const knots = []
let length = 0
function section(n, f, from, to) {
  const list = [f(0)], s = [0]
  for(let i=1;i<=n;i++) {
    list.push(f(i/n))
    s.push(s[i-1]+Math.hypot(list[i][0]-list[i-1][0],list[i][1]-list[i-1][1]))
  }
  for(let i=knots.length?1:0;i<=n;i++) {
    const p = v3(list[i][0],from + (to-from)*s[i]/s[n],list[i][1])
    if(knots.length) length += p.distanceTo(knots.at(-1).p)
    knots.push({p,s:length})
  }
  return length
}
export const bridge = section(460,t=>[X+(CX-X)*t,Z+.60*Math.sin(Math.PI*t)**2*(1-t) - .86*t*t*(3-2*t)],HIGH,6.44)
export const helix = section(2048,t=>[CX+RAD*Math.sin(5*Math.PI*t),CZ-RAD*Math.cos(5*Math.PI*t)],6.44,6.44-DROP*2.5)
export const front = section(320,t=>[CX-5.05*t,bez(2.22,2.22,3.02,3.02,t)],3.49,2.98)
export const elbow = section(320,t=>[-2.53-1.51*Math.sin(Math.PI*t),1.51+1.51*Math.cos(Math.PI*t)],2.98,2.54)
export const lower = section(340,t=>[-2.53+5.05*t,bez(0,0,1.36,1.36,t)],2.54,2.045)
export const turn = section(320,t=>[CX+1.48*Math.sin(Math.PI*t),CZ+1.48*Math.cos(Math.PI*t)],2.045,1.66)
export const L = section(400,t=>[CX+(X-CX)*t,Z],1.66,LOW)
const N = Math.ceil(L*52), ds = L/N, points = [], samples = []
for(let i=0,k=1;i<=N;i++){
  const d=i*ds
  while(k<knots.length-1 && knots[k].s<d) k++
  let a=knots[k-1], b=knots[k]
  points.push(a.p.clone().lerp(b.p,(d-a.s)/(b.s-a.s)))
}
for(let i=0;i<=N;i++) {
  const p=points[i]
  const tangent = (j)=>points[Math.min(N,j+3)].clone().sub(points[Math.max(0,j-3)]).normalize()
  const t=tangent(i), right=v3(-t.z,0,t.x).normalize()
  let curve=right.dot(tangent(Math.min(N,i+14)).sub(tangent(Math.max(0,i-14))))/(28*ds)
  let bank=clamp(curve*.41,-.205,.205)
  right.applyAxisAngle(t,bank)
  const up=right.clone().cross(t)
  const q=new Quaternion().setFromRotationMatrix(new Matrix4().makeBasis(t,up,right))
  samples.push({p,t,up,right,q,curve})
}
// The local x axis follows the path. Positive z points to the right across the rails.
export function frame(d) {
  let u=clamp(d/ds,0,N), i=Math.min(N-1,Math.floor(u)), f=u-i
  const a=samples[i], b=samples[i+1]
  return {p:a.p.clone().lerp(b.p,f), q:a.q.clone().slerp(b.q,f),
    t:a.t.clone().lerp(b.t,f).normalize(), up:a.up.clone().lerp(b.up,f).normalize(),
    right:a.right.clone().lerp(b.right,f).normalize()}
}
export const paddles = [3.58,helix+2.86]
export const armHeight=.94, armLength=.85, armRadius=.082
const diameter=2*R+.006, inertia=.52
export class Machine {
  constructor(n=17) {
    this.gravity=9.81
    this.sound=()=>{}
    this.reset(n)
  }
  reset(n) {
    this.time=0
    this.travel=0
    this.trips=0
    this.uid=0
    this.balls=[]
    this.wheels=paddles.map((s,i)=>({s,a:.24+.52*i,w:2.25,arms:[1,1,1,1]}))
    const occupied=Math.min(5,Math.round(n*.26))
    for(let j=0;j<occupied;j++) this.add(0,0,1+Math.floor(j*5/occupied))
    for(let j=0;j<n-occupied;j++) this.add((j+.37)*L/(n-occupied),4.25*Math.sqrt(this.gravity/9.81))
    this.updateLifts()
    this.fitTips()
  }
  add(s,v,slot=-1) {
    this.balls.push({id:this.uid++,slot,s,v,h:0,roll:new Quaternion(),laps:0})
  }
  count(n) {
    while(this.balls.length>n) this.balls.pop()
    while(this.balls.length<n) {
      const free=this.balls.filter(b=>b.slot===-1).sort((a,b)=>a.s-b.s)
      let left=.25, right=L-.25, gap=0, best=L/2, v=4
      for(let i=0;i<=free.length;i++) {
        right=free[i]?.s??(L-.25)
        if(right-left>gap) {
          gap=right-left
          best=(left+right)/2
          v=free[i]?.v ?? 3
        }
        left=right
      }
      this.add(best,Math.max(2.2,v))
    }
    this.fitTips()
  }
  offset(j){return (this.travel+j*pitch)%belt}
  updateLifts(){
    for(const b of this.balls) if(b.slot>=0) b.h=this.offset(b.slot)
  }
  step(dt=STEP) {
    const g=this.gravity, ratio=Math.sqrt(g/9.81)
    this.time+=dt
    // A chain cleat takes one sphere per pass. Keep the inlet clear until
    // the preceding sphere has moved up by one diameter.
    const delta=dt*1.62*(.64+.36*ratio)
    this.travel=(this.travel+delta)%belt
    let pickup=-1, limit=L
    for(let j=0;j<slots;j++) if(this.offset(j)<delta) pickup=j
    for(const b of this.balls) if(b.slot>=0) {
      b.h=this.offset(b.slot)
      if(b.h>=H){
        b.slot=-1
        b.s=0
        b.v=2.35*ratio
        this.sound('exit',.36)
      } else if(b.h<diameter) limit=Math.min(limit,L-Math.sqrt(diameter**2-b.h**2))
    }
    const free=this.balls.filter(b=>b.slot===-1).sort((a,b)=>b.s-a.s)
    for(const b of free) {
      const k=samples[clamp(Math.round(b.s/ds),0,N)]
      // Solid sphere inertia I=2mr²/5. Distances are in 24 cm model units.
      // Include rolling resistance and speed-dependent guide friction on curves.
      const acc=(-k.t.y*g/.24 - .006*g/.24*Math.tanh(3*b.v))*5/7
      b.v+=dt*(acc-(.055+.094*Math.abs(k.curve))*b.v*Math.abs(b.v))
      const dist=b.v*dt
      b.s+=dist
      b.roll.premultiply(tmpQ.setFromAxisAngle(k.right,-dist/R))
    }
    for(const w of this.wheels) {
      // The shaft is driven through a slipping clutch. A hit transfers
      // momentum to the arm and the rotor can outrun the motor.
      w.w+=dt*((2.65*ratio-w.w)*2.4)
      w.a=(w.a+dt*w.w)%TAU
      for(const b of free) if(Math.abs(b.s-w.s)<1.4) this.rotorCollision(w,b,dt)
    }
    for(let pass=0;pass<5;pass++) {
      for(let i=0;i<free.length;i++) {
        const a=free[i]
        if(a.s>limit) {
          if(a.v>1.05) this.sound('stop',a.v*.16)
          a.s=limit
          a.v=Math.min(0,a.v>1.3?-.105*a.v:0)
        }
        if(a.s<0) {a.s=0; a.v=Math.abs(a.v)*.4}
        if(!i) continue
        const b=free[i-1], gap=b.s-a.s
        if(gap>=diameter) continue
        const overlap=diameter-gap
        const shift=pass===4?0:Math.min(limit-b.s,overlap*.5)
        b.s+=shift
        a.s-=overlap-shift
        if(a.v>b.v) {
          const speed=a.v-b.v
          const J=speed*(speed<.24?.5:.84)
          a.v-=J
          b.v+=J
          if(speed>.5) this.sound('tap',speed*.26)
        }
      }
    }
    this.fitTips()
    if(pickup>=0 && free[0]?.s>L-.09) {
      const b=free[0]
      b.slot=pickup
      b.h=this.offset(pickup)
      b.s=b.v=0
      this.trips++
      b.laps++
      this.sound('lift',.44)
    }
  }
  fitTips() {
    for(const w of this.wheels) {
      for(let j=0;j<4;j++) {
        const a=w.a+j*TAU/4, dx=Math.sin(a), dy=-Math.cos(a)
        let tip=armLength
        for(const b of this.balls) {
          const x=b.s-w.s
          if(Math.abs(x)>1.4) continue
          const along=x*dx-armHeight*dy, side=x*dy+armHeight*dx
          const det=(R+armRadius)**2-side*side
          if(det>0 && along>0) tip=Math.min(tip,along-Math.sqrt(det))
        }
        w.arms[j]=tip
      }
    }
  }
  rotorCollision(w,b,dt) {
    // Spring-mounted roller tips can retract when two balls pass together.
    const x=b.s-w.s
    for(let j=0;j<4;j++){
      const a=w.a+j*TAU/4, dx=Math.sin(a), dy=-Math.cos(a)
      const r=w.arms[j]
      const nx=x-r*dx, ny=-armHeight-r*dy, dist=Math.hypot(nx,ny)
      if(dist>=R+armRadius+.001 || dist<1e-7) continue
      const n=nx/dist, lever=r*(dx*ny-dy*nx)/dist
      const mass=n*n+lever*lever/inertia
      if(mass<.0001) continue
      const closing=lever*w.w-n*b.v
      if(closing>0 || r<armLength) {
        const J=Math.max(0,Math.min(34*dt,dt*(armLength-r)*82+Math.max(0,closing)*.46/mass))
        b.v+=J*n
        w.w-=J*lever/inertia
        if(closing>.62 && r>=armLength-.002) this.sound('paddle',closing*.24)
      }
    }
  }
}
const tmpQ=new Quaternion()
