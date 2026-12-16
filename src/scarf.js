// A knitted ribbon anchored to the collar. Bending travels down the centreline,
// while torsion and smaller folds lift the edges independently in depth.
import * as THREE from 'three'

export function scarf() {
  const scene=new THREE.Scene()
  const camera=new THREE.OrthographicCamera(0,1536,1024,0,1,2000)
  camera.position.z=1000
  const uniforms={distanceFlown:{value:0},gust:{value:0},climb:{value:0}}
  const fabric=new THREE.ShaderMaterial({
    uniforms,side:THREE.DoubleSide,
    vertexShader:`
      uniform float distanceFlown;
      uniform float gust;
      uniform float climb;
      varying vec3 N;
      varying vec2 clothUV;
      varying float crease;
      const float TAU=6.2831853;
      float wave(float u){
        return TAU*(1.52*u-.56*distanceFlown);
      }
      vec3 centre(float u){
        float sway=wave(u);
        float freeEnd=smoothstep(.025,.51,u);
        float stretch=1.-.012*cos(sway)*u;
        float x=826.+650.*u*stretch;
        float y=1024.-475.-33.*smoothstep(0.,.22,u)+205.*smoothstep(.204,.764,u);
        y+=freeEnd*((15.+22.*u)*sin(sway)+8.*sin(1.89*sway+.85)+15.*gust-14.*climb);
        float z=freeEnd*(19.+27.*u)*cos(sway-.45);
        return vec3(x,y,z);
      }
      vec3 surface(float u,float v){
        vec3 C=centre(u);
        vec3 T=normalize(centre(u+.002)-centre(u-.002));
        vec3 up=normalize(vec3(-T.y,T.x,0.));
        vec3 front=normalize(cross(T,up));
        float freeEnd=smoothstep(0.,.34,u);
        float twist=freeEnd*(.12+.59*cos(wave(u)-.7)+.34*sin(5.9*u-1.81*distanceFlown));
        vec3 across=up*cos(twist)+front*sin(twist);
        vec3 normal=front*cos(twist)-up*sin(twist);
        float width=21.+21.*smoothstep(.01,.226,u)+14.*smoothstep(.21,.55,u)+17.*smoothstep(.52,.87,u);
        width*=1.-.19*smoothstep(.85,1.,u);
        float bend=sin(v*4.4+freeEnd*1.12*sin(wave(u)*.79+1.4*v)+u*3.4);
        float fold=(.185*bend+.081*cos(v*6.51-u*5.))*width;
        fold+=freeEnd*(.063*width)*sin(2.5*wave(u)+v*2.);
        float lip=pow(abs(v),8.);
        fold-=lip*width*.065;
        float corner=smoothstep(.86,1.,u)*(30.*v+6.*v*v+8.*sin(wave(u)+1.4*v));
        return C+across*v*width+normal*fold+T*corner;
      }
      void main(){
        float u=uv.x,v=uv.y*2.-1.;
        vec3 du=surface(u+.002,v)-surface(u-.002,v);
        vec3 dv=surface(u,v+.008)-surface(u,v-.008);
        N=normalize(cross(du,dv));
        clothUV=vec2(u,v);
        vec3 P=surface(u,v);
        crease=clamp((P.z-centre(u).z)/20.,-1.,1.);
        gl_Position=projectionMatrix*modelViewMatrix*vec4(P,1.);
      }`,
    fragmentShader:`
      varying vec3 N;
      varying vec2 clothUV;
      varying float crease;
      void main(){
        vec3 n=normalize(N);
        if(n.z<0.) n=-n;
        vec3 light=normalize(vec3(-.26,.79,.56));
        float lightness=dot(n,light);
        float rim=pow(1.-max(0.,n.z),2.);
        float spec=pow(max(0.,dot(n,normalize(light+vec3(0.,0.,1.)))),11.);
        float softness=smoothstep(-.6,.96,lightness);
        vec3 col=mix(vec3(.46,.007,.048),vec3(1.,.086,.12),softness);
        col+=vec3(.14,.094,.09)*spec+vec3(.26,.097,.078)*rim;
        col*=.988+.075*crease;
        float hem=smoothstep(.96,.994,abs(clothUV.y));
        col+=vec3(.08,.046,.02)*hem;
        float thread=fract(sin(dot(floor(clothUV*vec2(1150.,110.)),vec2(21.71,59.1)))*8643.);
        col+=.05*(thread-.5);
        float edge=1.-smoothstep(.985,1.,abs(clothUV.y));
        float root=smoothstep(.0,.043,clothUV.x);
        float tip=1.-smoothstep(.995,1.,clothUV.x);
        gl_FragColor=vec4(col,min(min(root,tip),edge));
      }`,
    transparent:true
  })
  fabric.forceSinglePass=true
  const cloth=new THREE.Mesh(new THREE.PlaneGeometry(1,1,120,32),fabric)
  cloth.frustumCulled=false
  scene.add(cloth)
  return (renderer,flow)=>{
    uniforms.distanceFlown.value=flow.travel
    uniforms.gust.value=flow.wind-1
    uniforms.climb.value=flow.heave
    renderer.render(scene,camera)
  }
}

export function canvasScarf(ctx,flow){
  const edge=(i,side)=>{
    const t=i/64
    const phase=2*Math.PI*(t*1.52-flow.travel*.56)
    const lift=t=>t*t*(3-2*t)
    const rise=lift(Math.min(1,Math.max(0,(t-.2)/.56)))
    const base=475+32*lift(Math.min(1,t/.22))-205*rise
    return [826+650*t-20*t**6*side,base+(22+44*t)*side-40*t*Math.sin(phase+side*.65)]
  }
  ctx.save()
  const red=ctx.createLinearGradient(825,470,1475,270)
  for(let i=0;i<=12;i++){
    const lum=Math.round(183+49*Math.cos(1.03*i-flow.travel*3.3))
    red.addColorStop(i/12,'rgb('+lum+',19,32)')
  }
  ctx.fillStyle=red
  ctx.beginPath()
  for(let i=0;i<=64;i++)ctx.lineTo(...edge(i,-1))
  for(let i=64;i>=0;i--)ctx.lineTo(...edge(i,1))
  ctx.closePath()
  ctx.fill()
  ctx.restore()
}
