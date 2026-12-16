import * as THREE from 'three'
import {scarf,canvasScarf} from './scarf.js'

// Measurements are in airframe pixels. Keeping the rotor in the same CSS3D object as
// the canopy keeps the axle fixed during camera moves, responsive resizes and rolls.
const radius = 328
const width = 552, height = 710
const shaft = {x:241, y:657}
const cap = {x:228, y:657, rx:54, ry:61}
const turns = Math.PI * 2
const span = new THREE.Vector2(width/(2*radius),height/(2*radius))

// Sweep elliptical cross-sections with decreasing pitch towards the tip.
function blades() {
  const positions=[], uv=[], faces=[]
  const stations=42, sides=22
  for(let b=0; b<3; b++) {
    const angle=b*turns/3, c=Math.cos(angle), s=Math.sin(angle)
    for(let i=0;i<=stations;i++) {
      const t=(1-Math.cos(i/stations*Math.PI))*.5
      const y=.073+.927*t
      const end=Math.sqrt(Math.max(.0002,1-Math.max(0,(t-.825)/.175)**2))
      const chord=(.059+.082*Math.sin(1.92*t))*end
      const pitch=.66-.51*t, camber=.042*(t-.26)**2
      for(let j=0;j<=sides;j++) {
        const a=j/sides*turns
        const offset=chord*Math.cos(a)
        const thickness=chord*(.43-.27*t)*Math.sin(a)
        const x=offset*Math.cos(pitch)+thickness*Math.sin(pitch)+camber
        const z=thickness*Math.cos(pitch)-offset*Math.sin(pitch)
        const k=positions.length/3
        positions.push(c*x-s*y,s*x+c*y,z)
        uv.push(Math.cos(a),y)
        if(i<stations && j<sides) faces.push(k,k+sides+1,k+1,k+1,k+sides+1,k+sides+2)
      }
    }
  }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position',new THREE.Float32BufferAttribute(positions,3))
  g.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2))
  g.setIndex(faces)
  g.computeVertexNormals()
  return g
}

const bladeVertex = `
  varying vec2 blade;
  varying vec3 normalView;
  void main(){
    blade=uv;
    normalView=normalMatrix*normal;
    gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
  }`
const bladeFragment = `
  varying vec2 blade;
  varying vec3 normalView;
  void main(){
    vec3 N=normalize(normalView);
    if(N.z<0.) N=-N;
    vec3 L=normalize(vec3(-.52,.74,.67));
    float grain=sin(54.*blade.x+3.*sin(11.*blade.y))+sin(99.*blade.x+9.*blade.y);
    float lit=clamp(.5+.5*dot(N,L),0.,1.);
    vec3 walnut=mix(vec3(.15,.066,.046),vec3(.48,.235,.11),lit*lit);
    walnut+=.014*grain+vec3(.14,.092,.05)*pow(abs(blade.x),3.);
    vec3 base=walnut;
    float tip=smoothstep(.823,.835,blade.y);
    base=mix(base,vec3(1.,.91,.72)*(.67+.44*lit),tip);
    float band=step(.783,blade.y)-step(.798,blade.y)+step(.21,blade.y)-step(.235,blade.y);
    base=mix(base,vec3(1.,.65,.19)*(.51+.55*lit),band);
    float polish=max(0.,dot(N,normalize(L+vec3(0.,0.,1.))));
    base+=vec3(1.,.9,.71)*(.19*pow(polish,13.)+.52*pow(polish,90.));
    base+=vec3(.21,.22,.29)*pow(1.-abs(N.z),3.);
    base+=vec3(.34,.25,.15)*smoothstep(.82,.99,abs(blade.x))*lit;
    gl_FragColor=vec4(base,1.);
  }`

// Integrate a short shutter exposure around the *projected* axis. The elliptical
// transform accounts for the oblique view. Samples are premultiplied at the rim.
const shutterFragment = `
  varying vec2 coord;
  uniform sampler2D rotor;
  uniform vec2 span;
  uniform float aspect;
  uniform float exposure;
  uniform float angle;
  void main(){
    vec2 axis=vec2(aspect,1.);
    vec2 p=(coord*2.-1.)*span/axis;
    float r=length(p);
    if(r>1.027) discard;
    vec4 total=vec4(0.);
    float weights=0.;
    float stepAngle=exposure/14.;
    float c=cos(stepAngle), s=sin(stepAngle);
    mat2 shift=mat2(c,s,-s,c);
    float first=-exposure*.5;
    vec2 q=mat2(cos(first),sin(first),-sin(first),cos(first))*p;
    for(int i=0;i<15;i++){
      float w=1.-.78*pow((float(i)-7.)/7.,2.);
      total+=texture2D(rotor,.5+.5*q*axis/span)*w;
      weights+=w;
      q=shift*q;
    }
    total/=weights;
    float phase=atan(p.y,p.x)-angle;
    float shine=pow(.5+.5*sin(3.*phase+.98),3.);
    float rim=exp(-4600.*(r-.986)*(r-.986))+.28*exp(-10000.*(r-.93)*(r-.93));
    float air=exposure*(.1*smoothstep(.7,1.,r)+shine*.71*rim)*(1.-smoothstep(.99,1.03,r));
    float glint=air*(1.-total.a);
    gl_FragColor=vec4(total.rgb+vec3(1.,.96,.84)*glint,total.a+glint);
  }`

function webGLRotor(canvas,context) {
  const renderer = new THREE.WebGLRenderer({canvas,context,alpha:true,antialias:false})
  const camera=new THREE.OrthographicCamera(-span.x,span.x,span.y,-span.y,.1,8)
  camera.position.z=4
  const surface=new THREE.WebGLRenderTarget(1,1,{depthBuffer:true})
  const renderCloth=scarf()
  const rotorScene = new THREE.Scene()
  const rotor = new THREE.Mesh(blades(),new THREE.ShaderMaterial({
    vertexShader:bladeVertex,fragmentShader:bladeFragment,side:THREE.DoubleSide
  }))
  const mount=new THREE.Group()
  mount.add(rotor)
  rotorScene.add(mount)
  const uniforms={
    rotor:{value:surface.texture},span:{value:span},
    aspect:{value:1},exposure:{value:0},angle:{value:0}
  }
  const output = new THREE.Scene()
  const lens=new THREE.Mesh(new THREE.PlaneGeometry(2,2),new THREE.ShaderMaterial({
    uniforms,depthWrite:false,depthTest:false,
    vertexShader:`varying vec2 coord;
      void main(){coord=uv;gl_Position=vec4(position.xy,0.,1.);}`,
    fragmentShader:shutterFragment
  }))
  lens.frustumCulled=false
  output.add(lens)
  const viewport=new THREE.Vector4()
  return {
    size(scale){
      renderer.setSize(Math.round(1536*scale),Math.round(1024*scale),false)
      viewport.set(Math.round((shaft.x-width/2)*scale),Math.round((1024-shaft.y-height/2)*scale),
        Math.round(width*scale),Math.round(height*scale))
      surface.setSize(viewport.z,viewport.w)
    },
    render(angle,aspect,exposure,flow){
      mount.rotation.y=-Math.acos(aspect)
      rotor.rotation.z=angle
      uniforms.aspect.value=aspect
      uniforms.angle.value=angle
      uniforms.exposure.value=exposure
      renderer.setRenderTarget(surface)
      renderer.render(rotorScene,camera)
      renderer.setRenderTarget(null)
      renderer.setViewport(viewport)
      renderer.render(output,camera)
      renderer.setViewport(0,0,canvas.width,canvas.height)
      renderer.autoClear=false
      renderCloth(renderer,flow)
      renderer.autoClear=true
    }
  }
}

// Identical shaft, elliptical sweep, painted tips and shutter timing without WebGL.
function canvasRotor(canvas){
  const ctx=canvas.getContext('2d')
  if(!ctx) return {size(){},render(){}}
  const blade=new Path2D('M -17 -28 Q -22 -122 -38 -200 Q -62 -329 7 -328 Q 58 -323 42 -207 Q 19 -104 17 -28 Z')
  const finish=ctx.createLinearGradient(-43,0,43,0)
  ;['#d89358','#965830','#48271e','#311a11','#774221','#dfa976'].forEach((color,i)=>finish.addColorStop(i/5,color))
  return {
    size(scale){
      canvas.width=Math.round(1536*scale)
      canvas.height=Math.round(1024*scale)
      ctx.setTransform(scale,0,0,scale,0,0)
    },
    render(angle,aspect,exposure,flow){
      ctx.clearRect(0,0,1536,1024)
      canvasScarf(ctx,flow)
      ctx.save()
      ctx.translate(shaft.x,shaft.y)
      ctx.scale(aspect,1)
      const samples=exposure ? 9 : 1
      ctx.globalCompositeOperation='lighter'
      for(let j=0;j<samples;j++){
        for(let i=0;i<3;i++){
          ctx.save()
          ctx.rotate(-angle+turns*i/3+exposure*((j+.5)/samples-.5))
          ctx.globalAlpha=1/samples
          ctx.clip(blade)
          ctx.fillStyle=finish
          ctx.fillRect(-64,-270,128,270)
          ctx.fillStyle='#ffdf9b'
          ctx.fillRect(-64,-331,128,61)
          ctx.fillStyle='#ffc65e'
          ctx.fillRect(-64,-261,128,4)
          ctx.restore()
        }
      }
      ctx.restore()
    }
  }
}

export function movingParts(canvas){
  const pct=v=>(100*v)+'%'
  const centerX=cap.x/1536, centerY=cap.y/1024
  const cutout='radial-gradient(ellipse '+pct(cap.rx/1536)+' '+pct(cap.ry/1024)+' at '+pct(centerX)+' '+pct(centerY)+',transparent 96%,black 101%)'
  Object.assign(canvas.style,{
    webkitMaskImage:cutout,maskImage:cutout
  })
  let gl=null
  try { gl=canvas.getContext('webgl2',{alpha:true,antialias:false,powerPreference:'low-power'}) } catch { /* Use the 2D pass below. */ }
  const model=gl ? webGLRotor(canvas,gl) : canvasRotor(canvas)
  let angle=-.67
  return {
    resize(airframeWidth){
      const scale=Math.min(1.1,airframeWidth/1536*Math.max(1.5,devicePixelRatio))
      model.size(scale)
    },
    draw(dt,flow,yaw,paused){
      const rate=turns*(1.07+.88*flow.wind)
      // Avoid apparent reversal at frame rates below 20 fps.
      angle=(angle-Math.min(rate*dt,Math.PI/3-.01))%turns
      const shutter=paused ? 0 : Math.min(.51,rate*Math.max(.022,dt*.8))
      model.render(angle,.67+.19*yaw,shutter,flow)
    }
  }
}
