// The camera is shared by WebGL meshes and one transparent illustrated CSS3D object.
// Keeping the artwork in the DOM lets the same scene run from file:// without texture requests.
import * as THREE from 'three'
import {movingParts} from './propeller.js'
import {breeze,weather} from './weather.js'
import {CSS3DRenderer, CSS3DObject} from 'three/addons/renderers/CSS3DRenderer.js'

const hero = document.querySelector('.hero')
const canvas = hero.querySelector('canvas')
const pilot = document.querySelector('#pilot')
const slot = pilot.parentElement
const root = document.documentElement
const camera = new THREE.PerspectiveCamera(43, 1, .1, 10000)
const scene = new THREE.Scene()
const artwork = new THREE.Scene()
const plane = new CSS3DObject(pilot)
artwork.add(plane)
const advanceAir=breeze()
const sky=weather(scene,hero.querySelector('.sky'))
const parts=movingParts(pilot.querySelector('.flight-parts'))
const stage = new CSS3DRenderer()
stage.domElement.className = 'pilot-layer'
stage.domElement.style.cssText = 'position:absolute;inset:0;z-index:1;overflow:visible;pointer-events:none'
hero.querySelector('.hero-body').after(stage.domElement)

let renderer, fallback
try {
  const context = canvas.getContext('webgl2',{alpha:true,antialias:true,powerPreference:'low-power'})
  if (context) renderer = new THREE.WebGLRenderer({canvas,context,alpha:true,antialias:true})
} catch { /* The DOM camera can be used independently. */ }
if (!renderer) fallback = canvas.getContext('2d')
canvas.dataset.renderer = renderer ? 'webgl' : 'canvas'
const {sin,cos,PI} = Math
const TAU = 2*PI
const vec = THREE.Vector3
const clamp = THREE.MathUtils.clamp
const pointer = new THREE.Vector2()
const target = new THREE.Vector2()
const layout = hero.querySelector('.hero-body')
let w, h, d, pw, ph, px, py, compact, unit
let night, paused, visible = true, hovering = false, frameId = 0
let scroll = 0, last = 0, time = 0, roll = -1, boost = 0
let seed = 3721
const random = () => (seed = seed * 16807 % 2147483647) / 2147483647

// Surface of a softly inflated enamel star. The two curved shells meet around the rim.
function starGeometry(tips) {
  const outline = []
  for (let j=0; j<tips*2; j++) {
    const theta = j*PI/tips
    const radius = j%2 ? (tips===5 ? .57 : .34) : 1
    outline.push(new vec(-sin(theta)*radius, cos(theta)*radius, 0))
  }
  const edge = []
  const blend = tips===5 ? .23 : .085
  outline.forEach((p,i) => {
    const a = p.clone().lerp(outline[(i+outline.length-1)%outline.length],blend)
    const b = p.clone().lerp(outline[(i+1)%outline.length],blend)
    const arc = new THREE.QuadraticBezierCurve3(a,p,b)
    edge.push(...arc.getPoints(6))
    const c = outline[(i+1)%outline.length].clone().lerp(p,blend)
    for(let k=1;k<5;k++) edge.push(b.clone().lerp(c,k/5))
  })
  const points = [], indices = [], rings = 30
  for(let row=0; row<=rings; row++){
    const lat = (row/rings-.5)*PI
    const t = cos(lat)
    edge.forEach((p,j) => {
      const r = t * (1 + (1-t*t)*(.72/p.length()-1)*.9)
      points.push(r*p.x,r*p.y,sin(lat)*(.37-.07*t*t*p.length()))
      if(row===rings) return
      const a = row*edge.length+j, b = row*edge.length+(j+1)%edge.length
      indices.push(a,b,a+edge.length,b,b+edge.length,a+edge.length)
    })
  }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position',new THREE.Float32BufferAttribute(points,3))
  g.setIndex(indices)
  g.computeVertexNormals()
  return g
}
const star = starGeometry(5)
const diamond = starGeometry(4)
const gold = new THREE.ShaderMaterial({
  uniforms:{lightDir:{value:new vec(-.42,.78,.77)},dusk:{value:0}},
  vertexShader:`
    varying vec3 n;
    varying vec3 v;
    void main(){
      vec4 mv = modelViewMatrix*vec4(position,1.);
      n = normalize(normalMatrix*normal);
      v = -mv.xyz;
      gl_Position = projectionMatrix*mv;
    }`,
  fragmentShader:`
    varying vec3 n;
    varying vec3 v;
    uniform vec3 lightDir;
    uniform float dusk;
    void main(){
      vec3 N = normalize(n), V = normalize(v), L = normalize(lightDir);
      vec3 R = reflect(-V,N);
      float diffuse = clamp(dot(N,L)*.73+.45,0.,1.);
      vec3 amber = vec3(1.,.23,.016);
      vec3 sunshine = vec3(1.,.85,.04);
      vec3 col = mix(amber,sunshine,diffuse);
      float softbox = smoothstep(.58,.97,dot(R,L));
      float rim = pow(1.-clamp(dot(N,V),0.,1.),3.);
      col += vec3(.18,.12,.22)*softbox + vec3(.27,.16,.15)*rim;
      col += vec3(.6,.4,.8)*pow(max(dot(R,L),0.),36.);
      col += vec3(.02,.09,.09)*smoothstep(.2,.92,R.y);
      col += vec3(.35,.23,.2)*pow(max(dot(R,normalize(vec3(.7,-.2,.6))),0.),16.);
      col += vec3(.05,.06,.12)*dusk;
      gl_FragColor=vec4(col,1.);
      #include <colorspace_fragment>
    }`
})
const white = new THREE.MeshBasicMaterial({color:0xfffef5})
const stars = Array.from({length:13}, (_,i)=>{
  const obj = new THREE.Mesh(i<3 ? star : diamond, i<5 ? gold : white)
  scene.add(obj)
  return obj
})
const paths = []
function vapor(points,z,alpha,size=1) {
  const curve = new THREE.CatmullRomCurve3(points.map(([x,y]) => at(x*w,y*h,z)),false,'catmullrom',.52)
  const coords = curve.getSpacedPoints(220)
  const geometry = new THREE.TubeGeometry(curve,320,unit*size*(1-z),6,false)
  const material = new THREE.ShaderMaterial({
    transparent:true,depthWrite:false,
    uniforms:{dist:{value:curve.getLength()/(unit*23*(1-z))},opacity:{value:alpha},offset:{value:0}},
    vertexShader:`
      varying float along;
      void main(){
        along=uv.x;
        gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
      }`,
    fragmentShader:`
      uniform float dist;
      uniform float opacity;
      uniform float offset;
      varying float along;
      void main(){
        float dash=abs(fract(along*dist+offset)-.5);
        float a=(1.-smoothstep(.23,.30,dash))*opacity;
        gl_FragColor=vec4(1.,1.,1.,a);
      }`
  })
  const obj = new THREE.Mesh(geometry,material)
  obj.renderOrder=-2
  scene.add(obj)
  paths.push({obj,coords,alpha})
}
const burst = Array.from({length:24},(_,i)=>{
  const obj = new THREE.Mesh(i%4===0 ? star : diamond, i%3===0 ? white : gold)
  scene.add(obj)
  obj.visible=false
  return {obj, angle:i*.4*PI+random(), length:.43+random()*.38, depth:random()-.42, phase:random()}
})
const twinkles = []
for(let i=0;i<550;i++){
  twinkles.push(random()*2-1,random()*1.3-.34,random()*.5-.85)
}
const nightSky = new THREE.Points(new THREE.BufferGeometry().setAttribute('position',new THREE.Float32BufferAttribute(twinkles,3)),
  new THREE.PointsMaterial({size:1.9,color:0xfff8da,transparent:true,opacity:.8,sizeAttenuation:false,depthWrite:false}))
scene.add(nightSky)

function at(x,y,depth=0){
  return new vec((x-w*.5)*(1-depth),(h*.5-y)*(1-depth),depth*d)
}
function resize(){
  const rect = hero.getBoundingClientRect(), box = slot.getBoundingClientRect()
  w = rect.width
  h = rect.height
  pw = box.width
  ph = box.height
  px = box.left-rect.left+pw/2
  py = box.top-rect.top+ph/2
  compact=getComputedStyle(layout).display==='flex'
  d=h*.5/Math.tan(camera.fov*PI/360)
  unit = clamp(w/(compact ? 620 : 1310),.64,1.55)
  camera.aspect=w/h
  camera.far=5*d
  camera.updateProjectionMatrix()
  stage.setSize(w,h)
  sky.resize(w,h,d,unit,compact)
  parts.resize(pw)
  pilot.style.width=pw+'px'
  pilot.style.height=ph+'px'
  const ratio = Math.min(devicePixelRatio,1.75,Math.sqrt(3600000/(w*h)))
  if(renderer){
    renderer.setPixelRatio(ratio)
    renderer.setSize(w,h,false)
  } else if(fallback){
    canvas.width=w*ratio
    canvas.height=h*ratio
    fallback.setTransform(ratio,0,0,ratio,0,0)
  }
  nightSky.scale.set(w,h,d)
  const config = compact ? [
    [.092,(py-ph*.34)/h,32,.16],[.92,(py+ph*.115)/h,39,.31],[.89,.136,27,-.19],
    [.14,(py+ph*.36)/h,24,.12],[.8,(py-ph*.47)/h,22,.2],
    [.064,.16,14,-.31],[.942,.36,10,-.09],[.85,(py-ph*.45)/h,12,.06],
    [.143,(py-ph*.37)/h,10,.14],[.075,(py+ph*.14)/h,16,.22],[.82,.83,16,-.2],
    [.21,.1,8,.16],[.7,.095,8,.15]
  ] : [
    [.48,.225,51,-.1],[.90,.207,64,.13],[.375,.772,57,.16],
    [.032,.417,24,.05],[.949,.591,32,-.18],
    [.534,.288,18,.21],[.455,.694,22,.05],[.965,.53,26,.19],
    [.201,.169,16,-.18],[.349,.74,13,.32],[.863,.244,13,.17],
    [.593,.817,24,-.1],[.112,.767,14,.32]
  ]
  stars.forEach((obj,i)=>{
    const [x,y,size,z]=config[i]
    obj.userData = {base:at(w*x,h*y,z),radius:size*unit*.5*(1-z)}
  })
  stars[2].visible = !compact || h>=660
  paths.splice(0).forEach(({obj})=>{
    scene.remove(obj)
    obj.geometry.dispose()
    obj.material.dispose()
  })
  if(compact){
    const mid=py/h, th=ph/h
    vapor([[-.15,mid+.55*th],[.16,mid+.5*th],[.29,mid+.31*th],[.13,mid+.19*th],[.12,mid+.36*th],[.4,mid+.39*th],[.8,mid-.01*th],[1.1,mid-.54*th]],-.22,.72,1.55)
  } else {
    vapor([[1.08,.158],[.956,.245],[.882,.357],[.872,.466],[.947,.465],[.953,.38],[.875,.39],[.67,.59]],-.28,.82,1.55)
    vapor([[-.04,.71],[.125,.838],[.307,.86],[.485,.747],[.512,.643],[.467,.611],[.432,.71],[.492,.776],[.632,.687],[.717,.51]],-.19,.56,1.37)
  }
  measureScroll()
  redraw()
}

// A projected canvas pass retains the flight path and highlights on machines without WebGL2.
const pos = new vec()
function screen(v) {
  pos.copy(v).project(camera)
  return [(pos.x+1)*w/2,(1-pos.y)*h/2]
}
function paintFallback(flow){
  const ctx=fallback
  ctx.clearRect(0,0,w,h)
  ctx.save()
  if(night){
    ctx.fillStyle='white'
    for(let i=0;i<twinkles.length;i+=3) ctx.fillRect((twinkles[i]+1)*w/2,(twinkles[i+1]+.34)*h*.74,1.5,1.5)
  }
  sky.fallback(ctx)
  ctx.setLineDash([unit*12,unit*11])
  ctx.lineWidth=unit*2.6
  for(const path of paths){
    ctx.lineDashOffset=flow.travel*18*unit*((compact || path!==paths[0]) ? -1 : 1)
    ctx.strokeStyle='rgba(255,255,255,'+path.alpha+')'
    ctx.beginPath()
    for(const point of path.coords) ctx.lineTo(...screen(point))
    ctx.stroke()
  }
  ctx.setLineDash([])
  for(const obj of stars.concat(burst.map(b=>b.obj))){
    if(!obj.visible) continue
    const radius=obj.scale.x*d/(d-obj.position.z)
    if(radius<.05) continue
    ctx.save()
    ctx.translate(...screen(obj.position))
    ctx.rotate(-obj.rotation.z)
    ctx.scale(clamp(Math.abs(cos(obj.rotation.y)),.28,1),1)
    const fill=ctx.createRadialGradient(-radius*.2,-radius*.4,.2,-radius*.17,-radius*.57,radius*1.43)
    fill.addColorStop(0,'#fff799')
    fill.addColorStop(.4,'#ffdc15')
    fill.addColorStop(.87,'#ff9a00')
    fill.addColorStop(1,'#ff7714')
    ctx.fillStyle=obj.material===gold?fill:'#fffef3'
    ctx.beginPath()
    const N=obj.geometry===star?5:4, points=[]
    for(let k=0;k<2*N;k++){
      const r=radius*(k%2 ? (N===5 ? .57 : .34) : 1)
      points.push([sin(k*PI/N)*r,-cos(k*PI/N)*r])
    }
    points.forEach(([x,y],i) => {
      const [a,b]=points[(i+1)%points.length]
      const [c,e]=points[(i+points.length-1)%points.length]
      ctx.lineTo(.8*x+.2*c,.8*y+.2*e)
      ctx.quadraticCurveTo(x,y,.8*x+.2*a,.8*y+.2*b)
    })
    ctx.closePath()
    ctx.fill()
    ctx.restore()
  }
  ctx.restore()
}
function measureScroll(){scroll=clamp(-hero.getBoundingClientRect().top/h,0,1)}
function draw(dt){
  time+=dt
  const ease = 1-Math.exp(-dt*4.5)
  pointer.lerp(target,ease)
  boost+=((hovering?1:0)-boost)*ease
  const X=pointer.x, Y=pointer.y, u=unit
  camera.position.set(X*d*.07,Y*d*.065,d)
  camera.lookAt(0,0,0)
  camera.updateMatrixWorld()
  gold.uniforms.lightDir.value.set(-.43+X*.31,.78-Y*.23,.73)
  gold.uniforms.dusk.value=night?1:0
  nightSky.visible=night
  nightSky.rotation.z=time*.004
  nightSky.material.opacity=.74+.14*sin(time*1.1)
  if(roll>=0){
    roll+=dt/1.48
    if(roll>=1) roll=-1
  }
  const p=roll<0?0:roll
  const arc=sin(p*PI)**2
  const angle=p*p*(3-2*p)
  const altitude=paused ? 0 : scroll
  const flow=advanceAir(dt,boost,arc)
  const {travel,heave,rise,drift}=flow
  const amplitude=compact ? Math.min(ph*.031,12) : Math.min(ph*.052,25)
  const yaw=X*.073+.029*sin(travel*.87)+drift*.026
  // The nose leads a climb, with slight lag for the fuselage in gusts.
  const pitch=.082-.033*rise+.014*sin(travel*1.67)-X*.038
  const shake=.27*u*sin(39*time)
  plane.position.copy(at(px,py))
  plane.position.x+=u*(drift*10-X*7+3*sin(.76*travel))-arc*pw*(compact ? .01 : .075)-altitude*pw*.024
  plane.position.y+=heave*amplitude+u*(boost*8-Y*9)+shake+ph*(compact ? .005 : .12)*arc+altitude*h*.16
  plane.position.z=d*(.008*sin(time*1.19)+boost*.018-.12*arc-.1*altitude)
  plane.rotation.set(Y*.06+.036*heave,yaw,pitch-TAU*angle-.18*altitude)
  // A vertical wingspan needs more headroom on the stacked phone layout.
  const clearance=compact ? 1-.16*sin(angle*TAU)**2 : 1
  plane.scale.setScalar((1-arc*.28)*clearance)
  sky.draw(flow,Y,altitude,night)
  parts.draw(dt,flow,yaw,paused)
  stars.forEach((obj,i)=>{
    const {base,radius}=obj.userData
    const phase=time*(.69+(i%5)*.09)+i*2.32
    obj.position.copy(base)
    obj.position.y+=u*sin(phase)*9 - altitude*(.045*d+base.z*.48)
    obj.position.x+=u*(cos(phase*.8)*6+drift*(5+base.z/d*12))
    obj.rotation.set(.18*sin(phase),i<3 ? .52*sin(phase)+X*.32 : .2*X,.15+.24*cos(phase*.88)+i*.9)
    if(i>2) obj.rotation.z=.08*sin(phase)+i*.04
    obj.scale.setScalar(radius*(i<3?1:.85+.23*sin(phase*2.2)))
  })
  paths.forEach(({obj},i)=>{
    const direction=(compact || i===1) ? -1 : 1
    obj.material.uniforms.offset.value=direction*travel*.83
  })
  burst.forEach(({obj,angle,length,depth,phase})=>{
    obj.visible=roll>=0
    if(!obj.visible) return
    const r=pw*length*(1-(1-p)**3)
    obj.position.copy(at(px+r*cos(angle),py+.76*r*sin(angle),depth*p*.73))
    obj.rotation.set(p*4,phase*2+p*5,angle+p*7)
    obj.scale.setScalar(u*(6+16*phase)*sin(p*PI)**.7)
  })
  if(renderer) renderer.render(scene,camera)
  else if(fallback) paintFallback(flow)
  stage.render(artwork,camera)
}
function active(){
  return visible && !document.hidden && !paused && !document.querySelector('dialog').open
}
function animate(now){
  frameId=0
  if(!active()) return
  const dt=last ? clamp((now-last)/1000,0,.05) : 0
  last=now
  draw(dt)
  frameId=requestAnimationFrame(animate)
}
function redraw(){
  if(frameId) cancelAnimationFrame(frameId)
  last=frameId=0
  draw(0)
  if(active()) frameId=requestAnimationFrame(animate)
}
function state(){
  night=root.dataset.theme==='night'
  paused=root.classList.contains('paused')
  if(paused) target.set(0,0)
  pilot.disabled=paused
  pilot.title=paused?'':'クリックで一回転'
  redraw()
}
hero.addEventListener('pointermove', e=>{
  if(e.pointerType==='touch'||paused) return
  const r=hero.getBoundingClientRect()
  target.set((e.clientX-r.left)/w*2-1,1-(e.clientY-r.top)/h*2)
},{passive:true})
hero.addEventListener('pointerleave',()=>target.set(0,0))
pilot.addEventListener('pointerenter',e=>{hovering=e.pointerType==='mouse'})
pilot.addEventListener('pointerleave',()=>{hovering=false})
pilot.addEventListener('click',()=>{
  if(roll<0&&!paused) roll=0
})
addEventListener('flightchange',state)
addEventListener('scroll',measureScroll,{passive:true})
document.addEventListener('visibilitychange',redraw)
hero.querySelectorAll('canvas').forEach(el=>el.addEventListener('webglcontextrestored',redraw))
const ro=new ResizeObserver(resize)
ro.observe(hero)
ro.observe(slot)
ro.observe(layout)
document.fonts.ready.then(resize)
new IntersectionObserver(entries=>{
  visible=entries[0].isIntersecting
  redraw()
}).observe(hero)
resize()
state()
