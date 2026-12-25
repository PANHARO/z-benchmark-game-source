import * as T from 'three'
import {RoundedBoxGeometry} from 'three/addons/geometries/RoundedBoxGeometry.js'
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js'
import {TAU,R,X,Z,LOW,HIGH,CX,CZ,RAD,DROP,H,roller,belt,slots,bridge,helix,front,elbow,lower,turn,L,paddles,armHeight,armRadius,armLength,frame} from './physics.mjs'

const pi=Math.PI, V=(x=0,y=0,z=0)=>new T.Vector3(x,y,z)
const Y=V(0,1,0), A=V(1,0,0), B=V(0,0,1)
const standard=(color,metalness,roughness)=>new T.MeshStandardMaterial({color,metalness,roughness})
const enamel=standard(0x143ed4,.31,.235), blue=standard(0x1438b6,.3,.24), deep=standard(0x0c1f6a,.46,.28)
const white=standard(0xe9eff8,.12,.31), ceramic=standard(0xf7f9ff,.16,.25)
const steel=standard(0xe4eaf4,.96,.139), satin=standard(0xc3ccda,.85,.235)
const ink=standard(0x192535,.58,.28), rubber=standard(0x162034,.2,.52)
const orange=standard(0xff5809,.18,.22), trim=standard(0xff6714,.17,.27)
const glass=new T.ShaderMaterial({
  transparent:true,side:T.DoubleSide,depthWrite:false,forceSinglePass:true,
  vertexShader:`varying vec3 n; varying vec3 v;
    void main(){
      vec4 p = modelViewMatrix*vec4(position,1.);
      n=normalMatrix*normal; v=-p.xyz;
      gl_Position=projectionMatrix*p;
    }`,
  fragmentShader:`varying vec3 n;varying vec3 v;
    void main(){
      vec3 N=normalize(n), V=normalize(v);
      vec3 r=reflect(-V,N);
      float f=pow(1.-abs(dot(N,V)),3.);
      float bars=smoothstep(.91,.97,sin(r.x*6.+r.y*1.35))*.18+
        smoothstep(.972,.996,cos(r.x*9.-r.y*2.))*.44;
      bars*=smoothstep(-.2,.12,r.z);
      vec3 color=mix(vec3(.38,.68,.94),vec3(.96,.99,1.),clamp(.31+bars*2.+r.y*.33,0.,1.));
      gl_FragColor=vec4(color,(.069+.56*f+bars)*(gl_FrontFacing?1.:.52));
      #include <colorspace_fragment>
    }`
})
const cache=new Map()
function geo(k,f){ if(!cache.has(k)) cache.set(k,f()); return cache.get(k) }
function node(parent,x=0,y=0,z=0){
  const g=new T.Group()
  g.position.set(x,y,z)
  parent.add(g)
  return g
}
function part(parent,g,m,x=0,y=0,z=0) {
  const mesh=new T.Mesh(g,m)
  mesh.position.set(x,y,z)
  mesh.castShadow=mesh.receiveShadow=!m.transparent
  parent.add(mesh)
  return mesh
}
function box(g,m,x,y,z,w,h,d,r=0) {
  return part(g,geo(['b',w,h,d,r].join(),()=>r?new RoundedBoxGeometry(w,h,d,r>.09?3:1,r):new T.BoxGeometry(w,h,d)),m,x,y,z)
}
function drum(g,m,x,y,z,r,h,axis=Y,n=36) {
  const t=part(g,geo(['c',r,h,n].join(),()=>new T.CylinderGeometry(r,r,h,n)),m,x,y,z)
  if(axis!==Y)t.quaternion.setFromUnitVectors(Y,axis)
  return t
}
function ring(g,m,x,y,z,r,t,axis=Y,n=52) {
  const o=part(g,geo(['t',r,t,n].join(),()=>new T.TorusGeometry(r,t,9,n)),m,x,y,z)
  o.quaternion.setFromUnitVectors(B,axis)
  return o
}
function rod(g,m,a,b,r,n=16) {
  const mid=a.clone().lerp(b,.5), axis=b.clone().sub(a)
  return drum(g,m,mid.x,mid.y,mid.z,r,axis.length(),axis.normalize(),n)
}
function bolt(g,x,y,z,r=.054,axis=Y) {
  const p=node(g,x,y,z)
  p.quaternion.setFromUnitVectors(Y,axis)
  drum(p,steel,0,0,0,r,.023,Y,14)
  drum(p,ink,0,.013,0,r*.51,.005,Y,6)
}
function plate(g,m,x,y,z,w,h,d,r,bevel=.028) {
  const a=w/2-bevel,b=d/2-bevel
  const s=new T.Shape()
  s.moveTo(-a+r,-b)
  s.lineTo(a-r,-b); s.quadraticCurveTo(a,-b,a,-b+r)
  s.lineTo(a,b-r); s.quadraticCurveTo(a,b,a-r,b)
  s.lineTo(-a+r,b); s.quadraticCurveTo(-a,b,-a,b-r)
  s.lineTo(-a,-b+r); s.quadraticCurveTo(-a,-b,-a+r,-b)
  const geom=new T.ExtrudeGeometry(s,{depth:h-2*bevel,bevelThickness:bevel,bevelSize:bevel,bevelSegments:4,curveSegments:14})
  geom.rotateX(-pi/2)
  return part(g,geom,m,x,y-h/2+bevel,z)
}
function decal(g,str,x,y,z,w,h,color='#203558',flat=false) {
  const c=document.createElement('canvas')
  c.width=1024;c.height=Math.round(1024*h/w)
  const ctx=c.getContext('2d')
  ctx.fillStyle=color
  ctx.font='bold '+Math.round(c.height*.88)+'px Arial'
  ctx.textBaseline='middle'
  ctx.textAlign='center'
  ctx.fillText(str,512,c.height*.54,1020)
  const map=new T.CanvasTexture(c)
  map.colorSpace=T.SRGBColorSpace
  map.anisotropy=8
  const t=part(g,new T.PlaneGeometry(w,h),new T.MeshBasicMaterial({map,transparent:true,depthWrite:false}),x,y,z)
  if(flat) t.rotation.x=-pi/2
  return t
}
// Merge the rigid parts, leaving gears, paddles, carriers and spheres independent.
function batch(root){
  const byMat=new Map()
  root.updateWorldMatrix(true,true)
  const inv=root.matrixWorld.clone().invert()
  root.traverse(o=>{
    if(!o.isMesh||o.material.transparent) return
    let geom=o.geometry.index?o.geometry.toNonIndexed():o.geometry.clone()
    geom.deleteAttribute('uv')
    geom.applyMatrix4(new T.Matrix4().multiplyMatrices(inv,o.matrixWorld))
    if(!byMat.has(o.material)) byMat.set(o.material,[])
    byMat.get(o.material).push({geom,o})
  })
  for(const [m,items] of byMat){
    const merged=mergeGeometries(items.map(t=>t.geom))
    for(const it of items) {it.o.removeFromParent();it.geom.dispose()}
    part(root,merged,m)
  }
  return root
}
const shadowTex=(()=>{
  const c=document.createElement('canvas');c.width=c.height=128
  const ctx=c.getContext('2d'), f=ctx.createRadialGradient(64,64,0,64,64,64)
  f.addColorStop(0,'rgba(17,31,59,1)')
  f.addColorStop(.28,'rgba(17,31,59,.69)')
  f.addColorStop(.64,'rgba(17,31,59,.18)')
  f.addColorStop(1,'rgba(17,31,59,0)')
  ctx.fillStyle=f;ctx.fillRect(0,0,128,128)
  const tex=new T.CanvasTexture(c);tex.colorSpace=T.SRGBColorSpace
  return tex
})()
function shade(g,x,y,z,w,d,opacity=.3) {
  const o=part(g,new T.PlaneGeometry(w,d),new T.MeshBasicMaterial({map:shadowTex,transparent:true,opacity,depthWrite:false}),x,y,z)
  o.rotation.x=-pi/2
  o.renderOrder=-2
  return o
}
function footprint(g) {
  const c=document.createElement('canvas');c.width=1024;c.height=768
  const a=c.getContext('2d')
  for(const [blur,opacity,extra] of [[54,.18,6],[23,.22,0],[10,.29,-6]]){
    a.filter='blur('+blur+'px)'
    a.fillStyle='rgba(22,37,61,'+opacity+')'
    a.beginPath()
    a.roundRect(512-366-extra,384-221-extra,732+2*extra,442+2*extra,72)
    a.fill()
  }
  const map=new T.CanvasTexture(c);map.colorSpace=T.SRGBColorSpace
  const p=part(g,new T.PlaneGeometry(16,12),new T.MeshBasicMaterial({map,transparent:true,depthWrite:false}),0,.008,.08)
  p.rotation.x=-pi/2
  p.renderOrder=-3
}
const deck=.62
function base(g){
  footprint(g)
  for(const x of [-4.93,4.93]) for(const z of [-2.65,2.83]){
    drum(g,rubber,x,.105,z,.42,.2)
    drum(g,satin,x,.19,z,.45,.085)
    shade(g,x,.013,z,1.8,1.8,.56)
  }
  plate(g,ink,0,.207,.08,11.49,.18,7.06,.96,.04)
  plate(g,steel,0,.306,.08,11.77,.13,7.36,1.025,.035)
  plate(g,deep,0,.362,.08,11.78,.06,7.37,1.025,.015)
  plate(g,white,0,.498,.08,11.84,.244,7.44,1.05,.054)
  for(const x of [-5.24,5.24]) for(const z of [-2.96,3.12]) {
    drum(g,satin,x,.622,z,.098,.01)
    bolt(g,x,.63,z,.077)
  }
  for(let i=0;i<11;i++) box(g,ink,4.9-i*.122,.5,3.798,.062,.112,.012,.006)
  decal(g,'K I N E T I C A      /      M – 0 1',-3.08,.505,3.805,2.24,.143)
  for(let i=0;i<3;i++) box(g,enamel,-4.53+i*.093,.507,3.805,.053,.115,.012).rotation.z=-.35
  drum(g,ink,-.02,.5,3.795,.064,.018,B)
  drum(g,orange,-.02,.5,3.808,.04,.014,B)
  for(let i=0;i<3;i++) shade(g,[-3.65,0,2.85][i],.623,-.26,[5,5,6][i],6,.13)
}
function mount(g,x,z,top,r=.12){
  const y=top-deck
  if(y<=0) return
  shade(g,x,deck+.006,z,12*r,12*r,.35)
  drum(g,ink,x,deck+.04,z,2.26*r,.08)
  drum(g,satin,x,deck+.11,z,2.04*r,.077)
  drum(g,steel,x,deck+y/2,z,r,y)
  drum(g,blue,x,deck+.2,z,r*1.42,.116)
  drum(g,ink,x,top-.06,z,1.46*r,.126)
}
function basis(g,s){
  const f=frame(s),p=node(g,...f.p.toArray())
  p.quaternion.copy(f.q)
  return p
}
function at(s,y,z){
  const f=frame(s)
  return f.p.addScaledVector(f.up,y).addScaledVector(f.right,z)
}
// Sweep cross sections in the banked moving frame of the rails.
function sweep(g,m,start,end,cy,cz,w,h,r,n=3) {
  const outline=[]
  if(h===0){
    for(let i=0;i<10;i++) outline.push([cy+w*Math.cos(TAU*i/10),cz+w*Math.sin(TAU*i/10)])
  }else{
    for(let c=0;c<4;c++){
      const a=c<2?1:-1,b=c===0||c===3?1:-1
      for(let i=0;i<=n;i++){
        const ang=(c+i/n)*pi/2
        outline.push([cy+b*(h/2-r)+Math.cos(ang)*r,cz+a*(w/2-r)+Math.sin(ang)*r])
      }
    }
  }
  const v=[],index=[],count=Math.max(4,Math.ceil((end-start)*13)),k=outline.length
  for(let i=0;i<=count;i++){
    const f=frame(start+(end-start)*i/count)
    for(let j=0;j<k;j++){
      const [y,z]=outline[j]
      const a=i*k+j,b=i*k+(j+1)%k
      v.push(...f.p.clone().addScaledVector(f.up,y).addScaledVector(f.right,z).toArray())
      if(i) index.push(a-k,b-k,a,a,b-k,b)
    }
  }
  const mesh=new T.BufferGeometry()
  mesh.setAttribute('position',new T.Float32BufferAttribute(v,3))
  mesh.setIndex(index)
  mesh.computeVertexNormals()
  part(g,mesh,m)
}
function road(g) {
  const s=.58, e=L-.52
  for(const z of [-.201,.201]) sweep(g,steel,.445,L-.429,-.301,z,.04,0)
  for(const [a,b,mat] of [[s,bridge-.35,white],[bridge-.35,helix+.35,enamel],[helix+.35,front-.32,white],[front-.32,elbow+.38,enamel],[elbow+.38,lower-.12,white],[lower-.12,turn+.18,blue],[turn+.18,e,white]]) {
    const isBlue=mat!==white
    sweep(g,isBlue?deep:satin,a,b,-.392,0,.892,.121,.029,2)
    sweep(g,ceramic,a,b,-.365,0,.827,.081,.026,2)
    for(const sign of [-1,1]){
      if(isBlue) {
        sweep(g,mat,a,b,-.202,sign*.431,.115,.48,.042)
        sweep(g,steel,a,b,.046,sign*.43,.026,0)
      } else {
        sweep(g,white,a,b,-.30,sign*.427,.102,.278,.034,2)
        sweep(g,glass,a,b,-.033,sign*.432,.035,.37,.016,2)
        sweep(g,steel,a,b,.146,sign*.434,.035,0)
        sweep(g,blue,a,b,-.26,sign*.483,.017,0)
      }
    }
    const step=(b-a)/Math.ceil((b-a)/(isBlue?3.6:1.6))
    for(let d=a;d<b-.02;d+=step) {
      const p=basis(g,d)
      box(p,isBlue?deep:blue,0,-.44,0,.145,.084,1.012,.024)
      for(const k of [-1,1]) {
        box(p,isBlue?blue:enamel,0,isBlue?-.22:-.166,.48*k,.113,isBlue?.436:.627,.062,.025)
        bolt(p,0,-.30,.513*k,.038,B.clone().multiplyScalar(k))
      }
    }
  }
  for(const s of [helix+1.3,helix+4.2,front+2.36,elbow+1.05,lower-.64,lower+2.3,turn+2.4,turn+4.9]) {
    const p=at(s,-.475,0)
    mount(g,p.x,p.z,p.y,.10)
  }
}

function tower(g){
  const x=CX,z=CZ
  shade(g,x,.629,z,3,3,.35)
  for(const [y,r,h,m] of [[.71,.86,.16,ink],[.837,.825,.13,enamel],[.91,.75,.05,steel],[1,.56,.18,blue],[1.19,.47,.27,white],[3.76,.27,5.06,steel],[6.33,.365,.15,ink],[6.455,.41,.164,enamel],[6.553,.37,.038,steel],[6.6,.28,.074,white],[6.647,.13,.025,blue]]) drum(g,m,x,y,z,r,h,Y,54)
  for(let i=0;i<8;i++) bolt(g,x+.66*Math.cos(TAU*i/8),.946,z+.66*Math.sin(TAU*i/8))
  for(let i=0;i<3;i++){
    const a=i*TAU/3+.3
    const u=x+.356*Math.cos(a),v=z+.356*Math.sin(a)
    drum(g,steel,u,3.73,v,.046,4.94,Y,16)
    drum(g,ink,u,1.36,v,.078,.16)
  }
  for(let i=0;i<=10;i++){
    const p=at(bridge+(helix-bridge)*i/10,-.483,0)
    const c=node(g,x,p.y-.13,z)
    c.rotation.y=Math.atan2(z-p.z,p.x-x)
    drum(c,i%2?satin:blue,0,0,0,.44,.176)
    box(c,white,1.32,.068,0,2.08,.137,.232,.039).rotation.z=.07
    box(c,steel,1.27,-.021,0,1.88,.066,.13,.023).rotation.z=.09
    drum(c,ink,2.32,.105,0,.156,.102)
  }
  // Two perimeter tie rods brace the outside of the coil.
  for(let u of [.29,.90]){
    const dx=Math.sin(TAU*u),dz=-Math.cos(TAU*u)
    const px=x+dx*2.988,pz=z+dz*2.988
    const y=6.44-DROP*u-.3
    mount(g,px,pz,y+.27,.068)
    drum(g,enamel,px,y+.26,pz,.114,.092)
    bolt(g,px,y+.313,pz)
    for(let i=u;i<2.5;i++){
      const k=6.44-DROP*i-.463
      drum(g,blue,px,k,pz,.124,.152)
      rod(g,steel,V(px,k,pz),V(x+dx*2.34,k,z+dz*2.34),.064)
    }
  }
}
function cog(g,r,teeth,m,h=.22,holes=6) {
  const s=new T.Shape()
  const t=r/teeth
  for(let i=0;i<teeth;i++){
    for(const [j,f] of [[-.5,-1.06],[-.34,-1.06],[-.24,.06],[-.145,.89],[.145,.89],[.24,.06],[.34,-1.06]]){
      const a=TAU*(i+j)/teeth, rad=r+f*t
      const x=Math.cos(a)*rad,y=Math.sin(a)*rad
      if(!i && j===-.5) s.moveTo(x,y)
      else s.lineTo(x,y)
    }
  }
  s.closePath()
  for(let i=0;i<holes;i++){
    const a=TAU*i/holes, p=new T.Path()
    p.absarc(.561*r*Math.cos(a),.561*r*Math.sin(a),r*(holes>5?.203:.19),0,TAU,true)
    s.holes.push(p)
  }
  const bevel=Math.min(.016,r*.019)
  const geom=new T.ExtrudeGeometry(s,{depth:h-2*bevel,bevelSize:bevel,bevelThickness:bevel,bevelSegments:2,curveSegments:12})
  part(g,geom,m,0,0,-h/2+bevel)
  ring(g,steel,0,0,h/2,.842*r,.012,B,80)
  drum(g,ink,0,0,h*.50,r*.313,.065,B,48)
  drum(g,steel,0,0,h*.5+.063,r*.257,.092,B,48)
  drum(g,m===enamel?white:enamel,0,0,h*.5+.116,r*.185,.037,B)
  bolt(g,0,0,h*.5+.142,r*.111,B)
  for(let i=0;i<holes;i++) {
    const a=TAU*(i+.5)/holes
    bolt(g,r*.667*Math.cos(a),r*.667*Math.sin(a),h/2+.005,r*.037,B)
  }
}
function gearbox(g,dyn,drives) {
  for(let i=0;i<2;i++){
    const x=i?-.385:-2.16, y=i?5.345:4.89, z=-1.921, r=i?.684:1.14
    const gear=node(dyn,x,y,z)
    cog(gear,r,i?18:30,i?satin:enamel,.244,i?5:6)
    batch(gear)
    const alignment=Math.atan2(.455,1.775)
    drives.push(t=>gear.rotation.z=alignment+(i?pi/18+t*1.67*5/3:-t*1.67))
    const rear=-2.982
    mount(g,x,rear,y,.158)
    box(g,white,x,y-.374,rear,.584,1.45,.564,.135)
    drum(g,ink,x,y,rear,.4,.79,B)
    drum(g,satin,x,y,rear-.407,.319,.037,B)
    drum(g,blue,x,y,rear-.434,.224,.046,B)
    bolt(g,x,y,rear-.468,.115,B.clone().negate())
    for(let j=0;j<8;j++) bolt(g,x+.271*Math.cos(TAU*j/8),y+.271*Math.sin(TAU*j/8),rear-.43,.022,B.clone().negate())
    drum(g,blue,x,y,rear+.395,.333,.095,B)
    drum(g,steel,x,y,(z+rear)/2,.152,z-rear,B)
    drum(g,ink,x,y,z-.241,.306,.204,B)
    drum(g,satin,x,y,z-.376,.26,.102,B)
    const under=at(i?4.27:2.32,-.5,0)
    rod(g,steel,V(x,y,rear),under,.094)
    drum(g,blue,under.x,under.y,under.z,.197,.115)
  }
  const c=node(g,-1.28,5.118,-2.936);c.rotation.z=.251
  box(c,ink,0,0,0,1.653,.38,.285,.112)
  box(c,satin,0,0,.142,1.613,.235,.053,.02)
}
function rotor(g,dyn,drives,machine,i) {
  const d=paddles[i], support=basis(g,d)
  for(const side of [-1,1]){
    const s=side*.584
    box(support,blue,0,.21,s,.207,1.484,.118,.058)
    drum(support,ink,0,armHeight,s,.197,.152,B)
    drum(support,steel,0,armHeight,s+side*.083,.144,.056,B)
    bolt(support,0,armHeight,s+side*.121,.081,B.clone().multiplyScalar(side))
  }
  box(support,ink,0,-.498,0,.268,.128,1.29,.039)
  drum(support,steel,0,armHeight,0,.091,1.28,B)
  const base=basis(dyn,d), body=node(base,0,armHeight,0), arms=[]
  drum(body,ink,0,0,0,.174,.877,B)
  for(const s of [-1,1]) {
    drum(body,trim,0,0,s*.399,.209,.076,B)
    ring(body,steel,0,0,s*.435,.168,.019,B)
  }
  for(let j=0;j<4;j++){
    const a=node(body)
    a.rotation.z=TAU*j/4
    for(const k of [-1,1]){
      box(a,enamel,0,-.297,k*.365,.122,.426,.103,.035)
    }
  }
  batch(body)
  for(let j=0;j<4;j++){
    const a=node(body)
    a.rotation.z=TAU*j/4
    const end=node(a,0,-armLength,0)
    for(const k of [-1,1]){
      box(end,steel,0,.208,k*.365,.076,.412,.079,.025)
      drum(end,blue,0,0,k*.379,.094,.10,B)
      bolt(end,0,0,k*.438,.046,B.clone().multiplyScalar(k))
    }
    drum(end,orange,0,0,0,armRadius,.699,B)
    batch(end)
    arms.push(end)
  }
  drives.push(()=>{
    const w=machine.wheels[i]
    body.rotation.z=w.a
    arms.forEach((o,j)=>o.position.y=-w.arms[j])
  })
}
function elevator(g,dyn,drives,machine){
  const x=X,z=Z,zc=z-.502-roller,yl=LOW-R-.07,yu=yl+H
  shade(g,x,.63,z-.49,3.62,4.31,.34)
  plate(g,ink,x,.69,z-.50,1.97,.14,2.853,.551,.035)
  plate(g,enamel,x,.818,z-.50,1.92,.178,2.77,.523,.04)
  for(let k of [-1,1]){
    // Bearing blocks and aluminum backbone.
    box(g,blue,x+k*.494,(yu+yl)/2,zc,.189,H+.456,.434,.082)
    box(g,steel,x+k*.592,(yu+yl)/2,zc,.036,H+.332,.256,.014)
    for(const y of [yl,yu]){
      box(g,white,x+k*.488,y,zc,.224,.897,.982,.105)
      drum(g,ink,x+k*.595,y,zc,.31,.08,A)
      drum(g,steel,x+k*.655,y,zc,.238,.103,A)
      drum(g,enamel,x+k*.706,y,zc,.155,.042,A)
      bolt(g,x+k*.744,y,zc,.09,A.clone().multiplyScalar(k))
    }
    drum(g,steel,x+k*.748,4.31,z,.072,5.08,Y,24)
    drum(g,blue,x+k*.748,4.26,z,.118,4.95,Y,24)
    drum(g,steel,x+k*.748,4.28,z+.093,.045,4.92,Y,16)
  }
  for(const y of [yl,yu]){
    const rollerNode=node(dyn,x,y,zc)
    drum(rollerNode,ink,0,0,0,roller,.777,A)
    for(let k of [-1,1]) drum(rollerNode,satin,k*.36,0,0,roller+.04,.064,A)
    batch(rollerNode)
    drives.push(()=>rollerNode.rotation.x=-machine.travel/roller)
  }
  for(let sign of [-1,1]) box(g,rubber,x,(yl+yu)/2,zc+sign*roller,.638,H,.049,.014)
  const track=(s)=>{
    if(s<=H) return [yl+s,zc+roller,0]
    s-=H
    if(s<=roller*pi) return [yu+roller*Math.sin(s/roller),zc+roller*Math.cos(s/roller),-s/roller]
    s-=roller*pi
    if(s<=H) return [yu-s,zc-roller,-pi]
    s-=H
    return [yl-roller*Math.sin(s/roller),zc-roller*Math.cos(s/roller),-pi-s/roller]
  }
  // Pivoting cleats fold inside the base as they wrap the lower sprocket.
  const cleat=node(dyn)
  box(cleat,ink,0,0,.047,.705,.19,.124,.033)
  box(cleat,satin,0,.021,.335,.304,.096,.677,.027)
  box(cleat,ceramic,0,.022,.497,.525,.098,.458,.038)
  box(cleat,enamel,0,.006,.724,.518,.105,.047,.014)
  drum(cleat,steel,0,0,.063,.062,.787,A,14)
  batch(cleat)
  for(let j=0;j<slots;j++){
    const p=j?cleat.clone():cleat
    if(j)dyn.add(p)
    drives.push(()=>{
      const s=machine.offset(j)
      const [y,z,a]=track(s)
      p.position.set(x,y,z)
      p.rotation.x=a
      p.scale.z=a<-pi+.001&&y<yl+.8?Math.max(.03,(y-yl)/.8):1
      if(a<0 && a>-pi) p.scale.z=Math.max(.055,1+2*a)
    })
  }
  const shield=part(g,new T.CylinderGeometry(.676,.676,5.11,76,1,true,-2.242,4.484),glass,x,4.3,z)
  shield.renderOrder=3
  for(let k=0;k<2;k++){
    const y=k?6.824:1.766
    const collar=new T.Shape()
    collar.absarc(0,0,.815,0,TAU)
    const bore=new T.Path()
    bore.absarc(0,0,.619,0,TAU,true)
    collar.holes.push(bore)
    const rim=new T.ExtrudeGeometry(collar,{depth:.156,bevelSegments:3,bevelSize:.018,bevelThickness:.018,curveSegments:36})
    rim.rotateX(-pi/2)
    part(g,rim,enamel,x,y-.078,z)
    ring(g,steel,x,y+.095,z,.797,.029)
    ring(g,steel,x,y-.095,z,.797,.029)
    for(let j=0;j<4;j++)bolt(g,x+.737*Math.cos(TAU*j/4),y+.11,z+.737*Math.sin(TAU*j/4))
  }
  for(let i=0;i<12;i++){
    box(g,white,x-.335,2.25+i*.356,z+.594,.083+(i%3===0?.09:0),.026,.015)
  }
  plate(g,blue,x,7.997,z-.322,1.768,.194,2.378,.664,.054)
  plate(g,ceramic,x,8.13,z-.322,1.715,.131,2.324,.634,.041)
  drum(g,steel,x,8.21,z,.56,.04)
  drum(g,ink,x,8.24,z,.479,.045)
  drum(g,enamel,x,8.291,z,.422,.08)
  ring(g,steel,x,8.326,z,.372,.026)
  for(let i=0;i<3;i++) box(g,white,x+(i-1)*.136,8.334,z,.079,.012,.414,.005).rotation.y=-.367
  for(let j=0;j<5;j++)box(g,ink,x,8.197,z-.824-j*.11,.785,.01,.044,.004)
  // End stops and feed bed leave an open slot for the pickup fork.
  for(let y of [LOW,HIGH]) {
    box(g,white,x-.569,y,z,.208,.817,1.235,.097)
    for(let k of [-1,1]) box(g,steel,x+.036,y-.35,z+k*.39,1.22,.106,.112,.033)
    if(y===LOW)box(g,rubber,x-.382,y,z,.112,.471,.723,.039)
  }
  const ram=node(dyn,x-.38,HIGH,z)
  box(ram,rubber,0,0,0,.112,.38,.58,.052)
  drum(ram,steel,-.212,0,0,.088,.34,A)
  drives.push(()=>{
    const launch=machine.balls.find(b=>b.slot===-1 && b.s<.59)
    ram.position.x=x-.38+(launch?Math.min(launch.s,.59-launch.s)*.92:0)
  })
  for(let y of [LOW+.02,HIGH+.016]) {
    const c=part(g,new T.CylinderGeometry(.699,.699,.595,48,1,true,-2.22,2.935),glass,x,y,z)
    c.renderOrder=3
  }
}



function paintBall(){
  const c=document.createElement('canvas');c.width=512;c.height=256
  const p=c.getContext('2d')
  p.fillStyle='#ff5d04';p.fillRect(0,0,512,256)
  p.fillStyle='#ed3602';p.fillRect(0,100,512,16)
  p.fillStyle='#ffe6bc';p.fillRect(0,103,512,4)
  p.fillStyle='#ffab66';p.fillRect(0,112,512,2)
  const map=new T.CanvasTexture(c)
  map.colorSpace=T.SRGBColorSpace;map.anisotropy=4
  return new T.MeshPhysicalMaterial({map,roughness:.18,metalness:.28,clearcoat:1,clearcoatRoughness:.10})
}
export function buildMachine(scene,machine) {
  const g=node(scene),dyn=node(scene), drives=[]
  base(g)
  elevator(g,dyn,drives,machine)
  road(g)
  tower(g)
  gearbox(g,dyn,drives)
  paddles.forEach((d,i)=>rotor(g,dyn,drives,machine,i))
  batch(g)
  const geom=new T.SphereGeometry(R,36,24), mat=paintBall()
  const spheres=[],shadows=[]
  for(let i=0;i<30;i++){
    spheres.push(part(dyn,geom,mat))
    const shadow=shade(dyn,0,0,0,.86,.78,.57)
    shadows.push(shadow)
  }
  const flat=new T.Quaternion().setFromAxisAngle(A,-pi/2)
  const alignments=spheres.map((_,i)=>new T.Quaternion().setFromEuler(new T.Euler(.9+i*.67,.32*i,i*2.105)))
  const update=()=>{
    drives.forEach(fn=>fn(machine.time))
    for(let i=0;i<spheres.length;i++){
      const b=machine.balls[i], model=spheres[i], sh=shadows[i]
      sh.visible=model.visible=!!b
      if(!b)continue
      model.quaternion.copy(b.roll).multiply(alignments[i])
      if(b.slot>=0){
        model.position.set(X,LOW+b.h,Z)
        sh.visible=false
      } else {
        const {p,q,up}=frame(b.s)
        model.position.copy(p)
        sh.position.copy(p).addScaledVector(up,-R+.007)
        sh.quaternion.copy(q).multiply(flat)
      }
    }
  }
  update()
  return {update,spheres}
}
export function studio(scene,renderer) {
  // A strip-light studio panorama synthesized in linear radiance.
  const W=512,D=256, data=new Float32Array(W*D*4)
  for(let i=0;i<D;i++)for(let j=0;j<W;j++){
    const u=j/W,v=i/D
    let l=v<.42?.19+.45*Math.cos(3*v):v<.53?.04:.34+.49*v
    if(v<.545) {
      const r=(u*6.0+.01)%1.
      l=r<.107?3.9:r<.28?.073:r<.59?.89:r<.80?.19:1.94
      l*=Math.min(1.,v*3.)
    }
    for(const [x,y,w,h,k] of [[.07,.655,.06,.185,5],[.237,.66,.043,.133,8],[.19,.72,.012,.188,5],[.417,.57,.025,.23,3],[.607,.72,.095,.105,7],[.812,.64,.023,.158,11],[.858,.68,.012,.14,6],[.938,.57,.039,.087,3],[.55,.93,.41,.055,2.8]]) {
      if(Math.abs(u-x)<w && Math.abs(v-y)<h) l=k
    }
    const k=4*(i*W+j)
    data[k]=l*.961;data[k+1]=l*.979;data[k+2]=l*1.04;data[k+3]=1
  }
  const tex=new T.DataTexture(data,W,D,T.RGBAFormat,T.FloatType)
  tex.mapping=T.EquirectangularReflectionMapping
  tex.needsUpdate=true
  const pmrem=new T.PMREMGenerator(renderer)
  scene.environment=pmrem.fromEquirectangular(tex).texture
  scene.environmentIntensity=.385
  tex.dispose();pmrem.dispose()
  const sun=new T.DirectionalLight(0xfff9ee,1.8)
  sun.position.set(-6,17,5.3)
  sun.castShadow=true
  sun.shadow.mapSize.set(2048,2048)
  Object.assign(sun.shadow.camera,{left:-9,right:9,top:10,bottom:-8,near:1,far:32})
  sun.shadow.camera.updateProjectionMatrix()
  sun.shadow.bias=-.00018
  sun.shadow.normalBias=.012
  sun.shadow.radius=3
  scene.add(sun)
  const rim=new T.DirectionalLight(0xc2d8ff,.89)
  rim.position.set(5,6,-8);scene.add(rim)
  const floor=new T.Mesh(new T.PlaneGeometry(200,200),new T.ShadowMaterial({color:0x203759,opacity:.065,depthWrite:false}))
  floor.receiveShadow=true;floor.rotation.x=-pi/2;floor.renderOrder=-4
  scene.add(floor)
}
