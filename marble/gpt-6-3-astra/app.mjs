import * as T from 'three'
import {Machine,STEP} from './physics.mjs'
import {buildMachine,studio} from './model.mjs'
import {occlusion} from './occlusion.mjs'
const $=s=>document.querySelector(s)
const sim=new Machine()
let pause=false,speed=1, acc=0
const canvas=$('#scene'), panel=$('.panel')
let renderer
try {
  renderer=new T.WebGLRenderer({canvas,antialias:true,alpha:true,powerPreference:'high-performance'})
} catch(e) {$('#error').hidden=false;throw e}
renderer.shadowMap.enabled=true
renderer.shadowMap.type=T.PCFShadowMap
renderer.toneMapping=T.NeutralToneMapping
renderer.toneMappingExposure=1
const scene=new T.Scene(), camera=new T.PerspectiveCamera(24,1,.07,240)
studio(scene,renderer)
const model=buildMachine(scene,sim)
// In Follow mode, open a circular cutaway only where foreground geometry
// would hide the tracked marble. The shadow pass keeps the complete model.
const aperture=new T.Vector4(0,0,0,0)
const reticle=$('#reticle')
const seen=new Set()
scene.traverse(o=>{
  const m=o.material
  if(!m||seen.has(m)||m.transparent)return
  seen.add(m)
  m.onBeforeCompile=shader=>{
    shader.uniforms.focusPoint={value:aperture}
    shader.fragmentShader='uniform vec4 focusPoint;\n'+shader.fragmentShader.replace('#include <clipping_planes_fragment>',`
      #include <clipping_planes_fragment>
      if (focusPoint.w>0. && gl_FragCoord.w*focusPoint.z>1.) {
        float r=distance(focusPoint.xy,gl_FragCoord.xy)/focusPoint.w;
        if(r<1.)discard;
      }
    `)
  }
})
const renderFrame=occlusion(renderer,scene,camera)||(()=>renderer.render(scene,camera))
const clamp=T.MathUtils.clamp
const V=T.Vector3
const home=new V(0,3.78,0)
const cam={mode:'home',yaw:-.338,elevation:.404,zoom:1,target:home.clone(),pan:new V(),sx:0,sy:0,d:34}
let yaw=cam.yaw,elevation=cam.elevation, zoom=1
let offsetX=0,offsetY=0, distance=34, followIndex=0,dirty=true
const layouts=()=>panel.getBoundingClientRect()
const screensmall=()=>matchMedia('((max-width:760px) or (max-aspect-ratio:1/1)) and (not ((max-height:540px) and (orientation:landscape)))').matches
function layout(first=false) {
  const w=innerWidth,h=innerHeight, mob=screensmall()
  const box=layouts()
  document.body.style.setProperty('--box',box.height+'px')
  const tiny=h<=540&&!mob
  let x0=0,x1=mob?w:box.left-(tiny?2:10)
  let y0=mob?70:tiny?10:Math.min(47,h*.05)
  let y1=mob?$('.views').getBoundingClientRect().top-8:h-(tiny?48:83)
  const sh=Math.max(120,y1-y0),sw=x1-x0
  offsetX=(w-x1-x0)/2
  offsetY=(h-y0-y1)/2
  const frustum=cam.mode==='top'?Math.max(10.86*h/sh,16.3*h/sw):Math.max(12.38*h/sh,15.1*h/sw)
  distance=frustum/(2*Math.tan(camera.fov*Math.PI/360))
  if(cam.mode==='follow') distance=Math.max(15.5,5.35*h/sw/.425)
  if(first){cam.sx=offsetX;cam.sy=offsetY;cam.d=distance}
  dirty=true
}
let quality=1,slowFrames=0
function resize(){
  const w=innerWidth,h=innerHeight
  const dpr=Math.min(2,Math.max(1,Math.sqrt(2850000/(w*h))))
  renderer.setPixelRatio(Math.max(.76,dpr*quality))
  renderer.setSize(w,h,false)
  camera.aspect=w/h
  layout(true)
}
resize()
window.addEventListener('resize',resize)
function updateCamera(dt){
  const ease=1-Math.exp(-11*dt), f=cam.mode==='follow'
  const target=f?(model.spheres[Math.min(followIndex,sim.balls.length-1)].position):home
  const aim=target.clone().add(cam.pan)
  if(cam.mode==='top')aim.y=.85
  const delta=((yaw-cam.yaw+Math.PI)%(2*Math.PI)+2*Math.PI)%(2*Math.PI)-Math.PI
  const remaining=cam.target.distanceTo(aim)+Math.abs(delta)+Math.abs(cam.elevation-elevation)+Math.abs(cam.d-distance/zoom)+Math.abs(cam.sx-offsetX)+Math.abs(cam.sy-offsetY)
  if(remaining<.0001&&!dirty)return false
  cam.target.lerp(aim,f?1-Math.exp(-dt*(15+6*speed)):ease)
  cam.yaw+=delta*ease
  cam.elevation+=(elevation-cam.elevation)*ease
  cam.d+=(distance/zoom-cam.d)*ease
  cam.sx+=(offsetX-cam.sx)*ease
  cam.sy+=(offsetY-cam.sy)*ease
  const d=cam.d*Math.cos(cam.elevation)
  camera.position.set(d*Math.sin(cam.yaw),cam.d*Math.sin(cam.elevation),d*Math.cos(cam.yaw)).add(cam.target)
  camera.position.y=Math.max(.65,camera.position.y)
  camera.lookAt(cam.target)
  camera.setViewOffset(innerWidth,innerHeight,cam.sx,cam.sy,innerWidth,innerHeight)
  document.body.classList.toggle('inspecting',f||zoom>1.1||cam.pan.length()>1.25)
  reticle.hidden=!f
  if(f){
    camera.updateMatrixWorld()
    const point=target.clone().applyMatrix4(camera.matrixWorldInverse)
    const depth=-point.z
    point.applyMatrix4(camera.projectionMatrix)
    aperture.set((1+point.x)*canvas.width/2,(1+point.y)*canvas.height/2,depth-.328,
      .223*canvas.height*camera.projectionMatrix.elements[5]/Math.max(1,depth))
    const rad=aperture.w*innerHeight/canvas.height
    reticle.style.transform='translate3d('+((1+point.x)*innerWidth/2-rad-1)+'px,'+((1-point.y)*innerHeight/2-rad-1)+'px,0)'
    reticle.style.width=reticle.style.height=(rad*2+2)+'px'
  }else aperture.w=0
  return true
}
function cameraMode(mode) {
  if(mode==='follow' && cam.mode!=='follow') {
    const first=sim.balls.findIndex(b=>b.slot<0&&b.s>9&&b.s<49)
    followIndex=Math.max(0,first)
  }
  cam.mode=mode
  cam.pan.set(0,0,0)
  zoom=1
  yaw=mode==='top'?0:-.338
  elevation=mode==='top'?Math.PI/2-.0001:mode==='follow'?.57:.404
  for(const b of document.querySelectorAll('[data-cam]')) b.setAttribute('aria-pressed',b.dataset.cam===mode)
  layout()
}
for(const b of document.querySelectorAll('[data-cam]')) b.onclick=()=>cameraMode(b.dataset.cam)
const pointers=new Map()
let press=null
const picker=new T.Raycaster()
function pick(e) {
  camera.updateMatrixWorld()
  picker.setFromCamera({x:2*e.clientX/innerWidth-1,y:1-2*e.clientY/innerHeight},camera)
  const hit=picker.intersectObjects(model.spheres.slice(0,sim.balls.length),false)[0]
  if(hit)return model.spheres.indexOf(hit.object)
  return -1
}
canvas.oncontextmenu=e=>e.preventDefault()
canvas.onpointerdown=e=>{
  canvas.setPointerCapture(e.pointerId)
  pointers.set(e.pointerId,new T.Vector2(e.clientX,e.clientY))
  press=pointers.size===1&&e.button===0?{x:e.clientX,y:e.clientY,i:pick(e)}:null
}
canvas.onpointerup=e=>{
  if(press && press.i>=0 && Math.hypot(press.x-e.clientX,press.y-e.clientY)<5){
    if(cam.mode!=='follow')cameraMode('follow')
    followIndex=press.i
    cam.pan.set(0,0,0)
    dirty=true
  }
  press=null
}
function magnify(factor){zoom=clamp(zoom*factor,.59,cam.mode==='follow'?2.65:4.3)}
canvas.onpointermove=e=>{
  const p=pointers.get(e.pointerId)
  if(!p){
    if(e.pointerType==='mouse')canvas.style.cursor=pick(e)>=0?'pointer':''
    return
  }
  canvas.style.cursor=''
  const dx=e.clientX-p.x,dy=e.clientY-p.y
  if(pointers.size===2){
    const other=Array.from(pointers.values()).find(o=>o!==p)
    const d0=p.distanceTo(other)
    p.set(e.clientX,e.clientY)
    if(d0>2)magnify(p.distanceTo(other)/d0)
    return
  }
  if(e.buttons===2 || e.shiftKey) {
    const k=.425*cam.d/innerHeight
    cam.pan.addScaledVector(new V(1,0,0).applyQuaternion(camera.quaternion),-dx*k)
      .addScaledVector(new V(0,1,0).applyQuaternion(camera.quaternion),dy*k).clampLength(0,6)
  }else{
    if(cam.mode==='top'&&(Math.abs(dy)>0||Math.abs(dx)>0)){
      const old=distance
      cam.mode='home'
      cam.pan.y=-2.93
      layout()
      zoom*=distance/old
      for(const b of document.querySelectorAll('[data-cam]')) b.setAttribute('aria-pressed',b.dataset.cam==='home')
    }
    yaw-=dx*.007
    elevation=clamp(elevation+dy*.006,.038,Math.PI/2-.0001)
  }
  p.set(e.clientX,e.clientY)
}
canvas.onlostpointercapture=e=>pointers.delete(e.pointerId)
canvas.onwheel=e=>{e.preventDefault();magnify(Math.exp(-.00125*clamp(e.deltaY*(e.deltaMode?16:1),-220,220)))}
$('.fold').onclick=()=>{
  const next=$('#parameters').hidden
  $('.fold').setAttribute('aria-expanded',next)
  $('#parameters').hidden=!next
  layout()
}
const icon=d=>'<svg viewBox="0 0 24 24" aria-hidden="true">'+d+'</svg>'
function toggle(p=!pause){
  pause=p
  $('#toggle').innerHTML=p?icon('<path d="M6 3 21 12 6 21Z"/>')+'Resume':icon('<rect x="5" y="3" width="5" height="18" rx="1.5"/><rect x="14" y="3" width="5" height="18" rx="1.5"/>')+'Pause'
  $('#toggle').title=p?'Resume (Space)':'Pause (Space)'
  $('#trips span').textContent=p?'PAUSED':'RUNNING'
  $('#trips').classList.toggle('paused',p)
  dirty=true
}
$('#toggle').onclick=()=>toggle()
toggle(false)
for(const slider of document.querySelectorAll('input')) {
  slider.oninput=()=>{
    const v=+slider.value,key=slider.id
    const text=key==='gravity'?v.toFixed(2)+' m/s²':key==='speed'?v.toFixed(2)+'×':String(v)
    slider.parentNode.querySelector('output').value=text
    slider.style.setProperty('--fill',100*(v-slider.min)/(slider.max-slider.min)+'%')
    slider.setAttribute('aria-valuetext',text)
    if(key==='gravity')sim.gravity=v
    else if(key==='count')sim.count(v)
    else speed=v
    dirty=true
  }
  slider.oninput()
}
$('#reset').onclick=()=>{
  for(const s of document.querySelectorAll('input')){s.value=s.defaultValue;s.oninput()}
  sim.reset(17);acc=0
  cameraMode('home')
  toggle(false)
}
const audio=$('#audio')
let ctx, sound=false, lastTone=0
function drawAudio(){
  audio.setAttribute('aria-pressed',sound)
  audio.setAttribute('aria-label',audio.title=sound?'Mute sound':'Enable sound')
  audio.innerHTML=icon('<path d="M3 9h4l5-4v14l-5-4H3z"/>'+(sound?'<path d="M16 8q4 4 0 8m3-11q7 7 0 14"/>':'<path d="m17 10 5 5m-5 0 5-5"/>'))
}
drawAudio()
audio.onclick=()=>{
  if(!ctx)ctx=new AudioContext()
  ctx.resume()
  sound=!sound;drawAudio()
  if(sound)sim.sound('tap',.55)
}
sim.sound=(type,power)=>{
  if(!sound||!ctx||ctx.currentTime-lastTone<.038)return
  const t=lastTone=ctx.currentTime
  const [hz,dur]=({stop:[285,.1],lift:[430,.056],exit:[630,.063],paddle:[940,.132],tap:[1360,.078]})[type]
  for(const mult of [1,2.38,3.85]){
    const osc=ctx.createOscillator(), gain=ctx.createGain()
    osc.frequency.value=hz*mult*(1+.08*Math.random())
    gain.gain.setValueAtTime(.0001,t)
    gain.gain.exponentialRampToValueAtTime(.078*clamp(power,.2,1)/mult,t+.002)
    gain.gain.exponentialRampToValueAtTime(.0001,t+dur/mult)
    osc.connect(gain);gain.connect(ctx.destination)
    osc.start(t);osc.stop(t+dur+.01)
  }
}
function drawFull(){
  const f=!!document.fullscreenElement
  $('#full').setAttribute('aria-label',$('#full').title=f?'Exit fullscreen':'Enter fullscreen')
  $('#full').innerHTML=icon(f?'<path d="M9 3v6H3m18 0h-6V3m0 18v-6h6M3 15h6v6"/>':'<path d="M9 4H4v5m16 0V4h-5m0 16h5v-5M4 15v5h5"/>')
}
drawFull()
$('#full').hidden=!document.fullscreenEnabled
$('#full').onclick=()=>document.fullscreenElement?document.exitFullscreen():document.documentElement.requestFullscreen()
document.onfullscreenchange=drawFull
window.addEventListener('keydown',e=>{
  if(e.altKey||e.metaKey||e.ctrlKey||e.target.tagName==='INPUT'&&e.key!==' ')return
  if(e.key===' '&&e.target.tagName!=='BUTTON'){e.preventDefault();if(!e.repeat)toggle()}
  if(e.key==='r'||e.key==='R')$('#reset').click()
  if(['1','2','3'].includes(e.key))cameraMode(['home','top','follow'][+e.key-1])
  if(e.key==='ArrowLeft')yaw+=.16
  if(e.key==='ArrowRight')yaw-=.16
  if(e.key==='ArrowUp')elevation=clamp(elevation+.1,.038,Math.PI/2-.0001)
  if(e.key==='ArrowDown')elevation=clamp(elevation-.1,.038,Math.PI/2-.0001)
  if(e.key==='+'||e.key==='=')magnify(1.15)
  if(e.key==='-')magnify(1/1.15)
})
let last=performance.now()
document.onvisibilitychange=()=>{last=performance.now()}
canvas.addEventListener('webglcontextrestored',()=>dirty=true)
function draw(now) {
  const dt=clamp((now-last)/1000,.00001,.1)
  last=now
  if(!pause) {
    if(dt>.032)slowFrames++
    else slowFrames=Math.max(0,slowFrames-2)
    if(slowFrames>42&&quality>.49){
      slowFrames=0
      quality*=.77
      resize()
    }
    acc+=dt*speed
    while(acc>=STEP){sim.step();acc-=STEP}
  }
  if(!pause||dirty)model.update()
  const moved=updateCamera(dt)
  if(moved||!pause||dirty)renderFrame()
  dirty=false
  requestAnimationFrame(draw)
}
draw(last)
