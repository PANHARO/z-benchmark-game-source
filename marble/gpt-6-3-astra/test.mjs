import {Machine, STEP, L, R, H, X, LOW, Z, frame} from './physics.mjs'
import assert from 'node:assert/strict'

const m=new Machine()
let total=0,minGap=1e3
// Check the centerline joins the lift on the two landings.
for(const [d,h] of [[L,0],[0,H]]) {
  const p=frame(d).p
  assert(Math.hypot(p.x-X,p.y-LOW-h,p.z-Z)<1e-6)
}
function run(seconds,changing=false){
  let since=0, last=0
  for(let i=0;i<Math.round(seconds/STEP);i++) {
    if(changing && i%211===0) {
      m.gravity=[24,5.1,1.62,9.81,20.6][(i/211)%5]
      if(i%1055===0) m.count(1+((i/1055)*17)%30)
    }
    m.step()
    if(i%6!==0)continue
    if(m.trips!==last){last=m.trips;since=m.time}
    assert(m.time-since<60,'No pickup for 60 s')
    const lift=new Set()
    const road=[]
    for(const b of m.balls) {
      assert(Number.isFinite(b.v)&&b.s>=0&&b.s<=L,'Invalid motion')
      if(b.slot>=0){
        assert(b.h>=0&&b.h<=H&&!lift.has(b.slot),'Invalid lift assignment')
        lift.add(b.slot)
      }else road.push(b.s)
    }
    road.sort((a,b)=>a-b)
    for(let j=1;j<road.length;j++)minGap=Math.min(minGap,road[j]-road[j-1])
    assert(minGap>=2*R,'Intersecting marbles')
    for(const w of m.wheels) assert(Number.isFinite(w.w))
  }
  total+=m.trips
}
for(const count of [1,17,30]) for(const g of [1.62,9.81,24]) {
  m.gravity=g
  m.reset(count)
  run(230)
  const laps=Math.min(...m.balls.map(b=>b.laps))
  console.log(count,'marbles at',g,'m/s² | pickups',m.trips,'| fewest pickups per marble',laps)
  assert(laps>=3,'An individual marble stalled')
}
m.reset(30)
run(1800,true)
console.log('30 minutes with changing settings | pickups',m.trips)
console.log('Total pickups',total,'| minimum rolling separation',minGap.toFixed(4))
