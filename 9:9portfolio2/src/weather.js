import * as THREE from 'three'

const {sin,PI}=Math
const tau=2*PI
const mod=(x,m)=>((x%m)+m)%m
const ramp=(x,a,b)=>THREE.MathUtils.smoothstep(x,a,b)

// Integrate airspeed, not time * current speed, so the scene doesn't jump back
// when a gust passes. The airframe follows a damped response to the gust.
export function breeze(){
  let time=0, travel=0, wind=1, heave=0, rise=0, drift=0, slip=0
  return function step(dt,boost,roll){
    time+=dt
    const gust=.16*sin(.88*time)+.092*sin(1.75*time-.7)+.04*sin(3.27*time)
    const airspeed=1+gust+boost*.38+roll*.75
    wind+=(airspeed-wind)*(1-Math.exp(-dt*3.2))
    travel+=dt*wind
    const lift=.63*sin(1.18*time)+.27*sin(2.44*time+.92)+gust*1.36
    rise+=(10*(lift-heave)-3.1*rise)*dt
    heave+=rise*dt
    slip+=(6*(gust*3.8-drift)-2.8*slip)*dt
    drift+=slip*dt
    return {wind,travel,heave,rise,drift}
  }
}

// A single sky backs several depths of cloud. The large banks share a route
// two scene widths long, so their spacing holds even after a long flight.
function clouds(sky){
  const field=document.createElement('div')
  field.className='clouds'
  const far=160, middle=118 // seconds per circuit in still air
  const layers=[
    // High wisps, behind the cloud banks.
    {phase:.10, period:42, width:.135, alpha:.23, y:.18, phoneY:.135},
    {phase:.67, period:57, width:.094, alpha:.14, y:.133,phoneY:.416},
    {phase:.79, period:31, width:.157, alpha:.35, y:.736,phoneY:.742},
    // Initial crest position, transit time, width and height of the distant banks.
    {crest:.066, period:far,    width:.65, height:.367},
    {crest:-.04, period:far,    width:.42, height:.335},
    {crest:.93,  period:far,    width:.79, height:.493},
    {crest:1.49, period:far,    width:.66, height:.409},
    {crest:1.64, period:far,    width:.52, height:.362},
    {crest:.17,  period:middle, width:.38, height:.227},
    {crest:.79,  period:middle, width:.49, height:.292},
    {crest:1.32, period:middle, width:.61, height:.262},
    // Closer clouds pass faster, just above or partially below the frame.
    {phase:.37, period:21.5, width:.236, alpha:.66, y:.839,phoneY:.868},
    {phase:.17, period:17.8, width:.38,  alpha:.97, visible:.85},
    {phase:.75, period:13.6, width:.53,  alpha:.99, visible:.61},
    {phase:.42, period:10.2, width:.605, alpha:1,   visible:.42}
  ]
  for(const layer of layers){
    layer.el=document.createElement('span')
    layer.el.className=layer.crest==null ? 'cloud' : 'cloud cloud-bank'
    field.append(layer.el)
  }
  sky.append(field)
  sky.classList.add('cruising')
  function resize(w,h,compact){
    const scale=compact ? Math.max(w,h*.8) : Math.min(w,h*2.05)
    const gutter=Math.max(16,w*.018)
    const span=Math.max(w,h*(compact ? .96 : 1.26))
    const offset=(w-span)*(compact ? .11 : .5)
    for(const layer of layers){
      const bank=layer.crest!=null
      const width=layer.width*(bank ? span : scale)
      const height=bank ? h*layer.height*(compact ? .68 : 1) : width/3
      if(bank){
        // The peak is 37% of the way across the transparent artwork.
        layer.path=span*2
        layer.origin=-(layer.path-w+width)/2
        layer.phase=(offset+layer.crest*span-width*.37-layer.origin)/layer.path
        layer.top=h-height*.88
        layer.lift=h*.72/layer.period
      }else{
        layer.path=w+width+2*gutter
        layer.origin=-width-gutter
        layer.top=layer.visible
          ? h-height*layer.visible
          : h*(compact ? layer.phoneY : layer.y)-height/2
        layer.lift=Math.min(height*.055,h*.008)
      }
      Object.assign(layer.el.style,{
        width:width+'px',height:height+'px',
        opacity:(layer.alpha ?? 1)*(compact && layer.y ? .78 : 1)
      })
    }
  }
  function draw({travel,heave},Y,altitude){
    // Wind integrates distance, so changes in speed never rewind the clouds.
    const lift=heave*.55+Y*.38+altitude*.65
    for(const layer of layers){
      // Both ends of every path are outside the viewport.
      const phase=mod(layer.phase+travel/layer.period,1)
      const x=layer.origin+layer.path*phase
      const y=layer.top+layer.lift*lift
      layer.el.style.transform='translate3d('+x+'px,'+y+'px,0)'
    }
  }
  return {resize,draw}
}
// Thin, tapered ribbons share one dynamic buffer and a single draw call.
// Their world-space depth controls length, speed and parallax.
export function weather(scene,sky){
  const banks=clouds(sky)
  let seed=3209
  const rand=()=>(seed=(seed*16807)%2147483647)/2147483647
  const trails=[]
  for(let i=0;i<17;i++){
    const item={
      x:rand(),y:.096+.78*rand(),depth:rand(),phase:rand()*tau,
      chord:.047+.086*rand(),tilt:(rand()-.6)*.065,shade:.17+.22*rand(),
      gap:0,offset:0
    }
    trails.push(item)
    if(i%4===0)trails.push({...item,chord:item.chord*.54,shade:item.shade*.67,gap:5+rand()*6,offset:-.022})
  }
  const steps=13
  const vertices=trails.length*(steps+1)*2
  const pos=new THREE.BufferAttribute(new Float32Array(vertices*3),3).setUsage(THREE.DynamicDrawUsage)
  const fade=new THREE.BufferAttribute(new Float32Array(vertices),1).setUsage(THREE.DynamicDrawUsage)
  const indices=[]
  for(let j=0;j<trails.length;j++){
    for(let i=0;i<steps;i++){
      const a=2*(j*(steps+1)+i)
      indices.push(a,a+1,a+2,a+2,a+1,a+3)
    }
  }
  const geometry=new THREE.BufferGeometry()
  geometry.setAttribute('position',pos)
  geometry.setAttribute('fade',fade)
  geometry.setIndex(indices)
  const material=new THREE.ShaderMaterial({
    transparent:true,depthWrite:false,side:THREE.DoubleSide,
    vertexShader:`
      attribute float fade;
      varying float alpha;
      void main(){
        alpha=fade;
        gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
      }`,
    fragmentShader:`
      varying float alpha;
      void main(){gl_FragColor=vec4(.9,.98,1.,alpha);}`
  })
  material.forceSinglePass=true
  const mesh=new THREE.Mesh(geometry,material)
  mesh.frustumCulled=false
  mesh.renderOrder=-3
  scene.add(mesh)
  let w,h,d,u,compact
  function resize(width,height,distance,unit,small){
    w=width
    h=height
    d=distance
    u=unit
    compact=small
    banks.resize(w,h,compact)
  }
  function draw(flow,Y,scroll,night){
    banks.draw(flow,Y,scroll)
    const {wind,travel}=flow
    let k=0
    for(const line of trails){
      const z=line.depth*.69-.35
      const distance=1-z
      const pathWidth=w*1.63
      const speed=(.22+.53*line.depth)*w*(compact?1.25:1)
      const total=line.x*pathWidth+travel*speed
      const pass=Math.floor(total/pathWidth)
      const x=mod(total,pathWidth)-w*.315+w*line.offset
      const y=h*(.092+mod(line.y-.092+pass*.337,.798))
      const length=line.chord*w*(.67+line.depth*.66)*(.64+.36*wind)
      const height=(.58+.79*line.depth)*u
      const arc=sin(line.phase+travel*.8)
      const opacity=(night ? .68 : 1)*line.shade*(.6+.4*sin(line.phase+pass*1.2+x/w*6)**2)
      line.sx=x
      line.sy=y
      line.opacity=opacity
      line.length=length
      line.height=height
      for(let j=0;j<=steps;j++){
        const t=j/steps
        const a=sin(PI*t)
        const left=x+(t-.5)*length
        const top=y+u*line.gap+(t-.5)*length*line.tilt+arc*(a*2.65+4.2)*u+scroll*h*.06
        const radius=height*(.24+.76*a)
        const wx=(left-w*.5)*distance, wy=(h*.5-top)*distance
        pos.setXYZ(k,wx,wy-radius*distance,z*d)
        pos.setXYZ(k+1,wx,wy+radius*distance,z*d)
        const protect=compact
          ? ramp(top/h,.4,.49)+(1-ramp(top/h,.12,.17))
          : Math.max(ramp(left/w,.35,.56),ramp(top/h,.66,.74),1-ramp(top/h,.23,.32))
        const value=opacity*a*(.11+.89*protect)
        fade.setX(k,value)
        fade.setX(k+1,value)
        k+=2
      }
    }
    pos.needsUpdate=fade.needsUpdate=true
  }
  function fallback(ctx){
    ctx.save()
    ctx.lineCap='round'
    ctx.strokeStyle='#ffffff'
    for(const line of trails){
      const {sx,sy,length,height,opacity,gap}=line
      ctx.beginPath()
      ctx.lineWidth=height
      ctx.globalAlpha=opacity*.62
      ctx.moveTo(sx-length*.5,sy+gap)
      ctx.quadraticCurveTo(sx,sy+gap+6,sx+length*.5,sy+gap)
      ctx.stroke()
    }
    ctx.restore()
  }
  return {resize,draw,fallback}
}
