import {joinPeer,sendPeerInput,leavePeer} from './peer-transport.mjs';
import {vehicle,vehicleId} from './garage.mjs';
import * as THREE from './vendor/three.module.js';
import {center,basis,position,TAU,HALF,wrap,railAt,surfaceHeight,groundHeight} from './track.mjs';

const $=id=>document.getElementById(id);
$('room').value=Array.from(crypto.getRandomValues(new Uint8Array(6)),n=>'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'[n%32]).join('');
const canvas=$('world'), stage=$('stage');
let renderer;
try{
  renderer=new THREE.WebGLRenderer({canvas,antialias:true,powerPreference:'high-performance'});
}catch(e){
  $('error').textContent='WebGL is required. Try a browser with hardware acceleration enabled.';
  $('drive').disabled=true;throw e;
}
renderer.setPixelRatio(Math.min(devicePixelRatio,matchMedia('(pointer:coarse)').matches?1.25:1.6));
renderer.shadowMap.enabled=true;
renderer.shadowMap.type=THREE.PCFSoftShadowMap;
renderer.outputColorSpace=THREE.SRGBColorSpace;
renderer.toneMapping=THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure=1.12;
const scene=new THREE.Scene(), camera=new THREE.PerspectiveCamera(55,1,.15,1500);
// A generated daylight environment gives paint and glass soft reflections.
const envCanvas=document.createElement('canvas');envCanvas.width=512;envCanvas.height=256;
const eg=envCanvas.getContext('2d'),gradient=eg.createLinearGradient(0,0,0,256);
gradient.addColorStop(0,'#5282ac');gradient.addColorStop(.45,'#c0dce5');
gradient.addColorStop(.52,'#d3d6c4');gradient.addColorStop(1,'#5b6350');
eg.fillStyle=gradient;eg.fillRect(0,0,512,256);
let sunGlow=eg.createRadialGradient(150,70,1,150,70,30);
sunGlow.addColorStop(0,'#fff8dc');sunGlow.addColorStop(1,'#fff8dc00');eg.fillStyle=sunGlow;eg.fillRect(115,35,70,70);
let envTex=new THREE.CanvasTexture(envCanvas);envTex.colorSpace=THREE.SRGBColorSpace;
envTex.mapping=THREE.EquirectangularReflectionMapping;
let pmrem=new THREE.PMREMGenerator(renderer);
scene.environment=pmrem.fromEquirectangular(envTex).texture;envTex.dispose();pmrem.dispose();
scene.environmentIntensity=.65;
scene.background=new THREE.Color(0x9cc7d7);
scene.fog=new THREE.FogExp2(0xb2d2dd,.00185);
const skyMat=new THREE.ShaderMaterial({
  side:THREE.BackSide,depthWrite:false,
  uniforms:{horizon:{value:new THREE.Color(0xb2d2dd)},zenith:{value:new THREE.Color(0x4f88b5)},sunColor:{value:new THREE.Color(0xffe1ad)}},
  vertexShader:`
    varying vec3 vDir;
    void main(){vDir=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0);}
  `,
  fragmentShader:`
    varying vec3 vDir;
    uniform vec3 horizon,zenith,sunColor;
    float hash(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
    float noise(vec2 p){
      vec2 i=floor(p),f=fract(p);f=f*f*(3.0-2.0*f);
      return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),f.x),f.y);
    }
    void main(){
      vec3 d=normalize(vDir);
      vec3 col=mix(horizon,zenith,smoothstep(-.04,.70,d.y));
      float s=max(dot(d,normalize(vec3(-.48,.54,.52))),0.0);
      col+=sunColor*(pow(s,180.0)*1.4+pow(s,12.0)*.14);
      if(d.y>.025){
        vec2 p=d.xz/max(.08,d.y)*2.7;
        float n=noise(p)*.52+noise(p*2.1)*.27+noise(p*4.3)*.14+noise(p*8.7)*.07;
        float cloud=smoothstep(.53,.76,n)*smoothstep(.025,.19,d.y)*.6;
        col=mix(col,vec3(.91,.93,.91),cloud);
      }
      gl_FragColor=vec4(col,1.0);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }
  `
});
const skyDome=new THREE.Mesh(new THREE.SphereGeometry(1150,32,16),skyMat);
skyDome.renderOrder=-10;scene.add(skyDome);
scene.add(new THREE.HemisphereLight(0xd7edff,0xb6a685,2.0));
const sun=new THREE.DirectionalLight(0xffe0a7,3.1);
sun.position.set(-80,150,65);sun.castShadow=true;
sun.shadow.mapSize.set(1024,1024);
Object.assign(sun.shadow.camera,{left:-75,right:75,top:75,bottom:-75,near:1,far:450});
sun.shadow.camera.updateProjectionMatrix();sun.shadow.bias=-.0003;
scene.add(sun,sun.target);
let seed=7219;
function rand(){seed=(seed*1664525+1013904223)>>>0;return seed/4294967296}
const V=(x,y,z)=>new THREE.Vector3(x,y,z);
function material(color,opts={}){return new THREE.MeshStandardMaterial({color,roughness:.75,...opts})}
function mesh(geo,mat,parent=scene){let o=new THREE.Mesh(geo,mat);parent.add(o);return o}
function box(w,h,d,mat,parent=scene){return mesh(new THREE.BoxGeometry(w,h,d),mat,parent)}
function place(o,x,y,z){o.position.set(x,y,z);return o}
function tex(size,paint){
  const c=document.createElement('canvas');c.width=c.height=size;
  paint(c.getContext('2d'),size);
  const t=new THREE.CanvasTexture(c);t.colorSpace=THREE.SRGBColorSpace;
  t.wrapS=t.wrapT=THREE.RepeatWrapping;t.anisotropy=renderer.capabilities.getMaxAnisotropy();return t;
}
const asphalt=tex(256,(g,n)=>{
  const im=g.createImageData(n,n);
  for(let i=0;i<im.data.length;i+=4){
    let c=56+Math.floor(rand()*24)+(rand()<.025?22:0);
    im.data[i]=c;im.data[i+1]=c+4;im.data[i+2]=c+7;im.data[i+3]=255;
  }g.putImageData(im,0,0);
});
asphalt.repeat.set(3,1);
const grass=tex(256,(g,n)=>{
  g.fillStyle='#67774e';g.fillRect(0,0,n,n);
  for(let i=0;i<17000;i++){
    g.fillStyle=['#718155','#5c7048','#849364','#556a43'][Math.floor(rand()*4)];
    g.fillRect(rand()*n,rand()*n,1+rand()*2,1+rand()*3);
  }
});grass.repeat.set(65,65);
const roadSamples=Array.from({length:360},(_,i)=>center(i/360*TAU));
function hash2(x,z){let n=Math.sin(x*127.1+z*311.7)*43758.5453;return n-Math.floor(n)}
function noise2(x,z){
  let a=Math.floor(x),b=Math.floor(z),u=x-a,v=z-b;u=u*u*(3-2*u);v=v*v*(3-2*v);
  return (hash2(a,b)*(1-u)+hash2(a+1,b)*u)*(1-v)+(hash2(a,b+1)*(1-u)+hash2(a+1,b+1)*u)*v;
}
function landHeight(x,z){
  return groundHeight(x,z);
}
let landGeo=new THREE.PlaneGeometry(900,900,220,220);
landGeo.rotateX(-Math.PI/2);
let landPos=landGeo.attributes.position;
for(let i=0;i<landPos.count;i++)landPos.setY(i,landHeight(landPos.getX(i),landPos.getZ(i)));
landGeo.computeVertexNormals();
let terrain=mesh(landGeo,material(0xffffff,{map:grass}));terrain.receiveShadow=true;
const sea=mesh(new THREE.PlaneGeometry(5000,5000),material(0x4b91a5,{roughness:.26,metalness:.22}));
sea.rotation.x=-Math.PI/2;sea.position.y=-1;

// A continuous elevated road with painted edges, curbs and crash barriers.
const N=700;
function ribbon(a,b,y,mat,repeat=1){
  let verts=[],uv=[],idx=[];
  for(let j=0;j<=N;j++){
    let t=j/N*TAU,p=position(t,a),q=position(t,b);
    verts.push(p.x,p.y+y,p.z,q.x,q.y+y,q.z);
    uv.push(0,j/N*repeat,1,j/N*repeat);
    if(j<N){let k=j*2;idx.push(k,k+2,k+1,k+1,k+2,k+3)}
  }
  const geo=new THREE.BufferGeometry();
  geo.setIndex(idx);geo.setAttribute('position',new THREE.Float32BufferAttribute(verts,3));
  geo.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));geo.computeVertexNormals();
  let o=mesh(geo,mat);o.receiveShadow=true;return o;
}
const roadSheen=tex(256,(g,n)=>{
  g.fillStyle='#aaa';g.fillRect(0,0,n,n);
  for(let i=0;i<2800;i++){
    let v=Math.floor(95+rand()*125);g.fillStyle='rgb('+v+','+v+','+v+')';
    g.fillRect(rand()*n,rand()*n,2+rand()*18,1+rand()*8);
  }
});roadSheen.colorSpace=THREE.NoColorSpace;roadSheen.repeat.set(3,1);
const road=material(0xffffff,{map:asphalt,roughness:.72,roughnessMap:roadSheen,metalness:.13,side:THREE.DoubleSide});
ribbon(-HALF,HALF,0,road,300);
const white=material(0xf0e6cf,{side:THREE.DoubleSide});
const red=material(0xe65c36),concrete=material(0x8d9289),metal=material(0xa3adb1,{metalness:.55,roughness:.35});
ribbon(-5.85,-5.65,.035,white);ribbon(5.65,5.85,.035,white);
ribbon(-6.7,-6,.01,material(0xdd9c6b,{side:THREE.DoubleSide}));
ribbon(6,6.7,.01,material(0xdd9c6b,{side:THREE.DoubleSide}));
const curbGeo=new THREE.BoxGeometry(1,1,1);
function instances(geo,mat,items,shadow=false){
  let o=new THREE.InstancedMesh(geo,mat,items.length),dummy=new THREE.Object3D();
  items.forEach((it,i)=>{
    dummy.position.set(...it.p);dummy.rotation.set(...(it.r||[0,0,0]));
    dummy.scale.set(...it.s);dummy.updateMatrix();o.setMatrixAt(i,dummy.matrix);
    if(it.c)o.setColorAt(i,new THREE.Color(it.c));
  });o.castShadow=shadow;o.receiveShadow=true;scene.add(o);return o;
}
let curbs=[],rails=[],posts=[],piers=[],dash=[];
for(let j=0;j<360;j++){
  let t=(j+.5)/360*TAU,b=basis(t),yaw=Math.atan2(b.fx,b.fz),len=b.metric*TAU/360;
  for(let side of [-1,1]){
    let p=position(t,side*6.35);
    curbs.push({p:[p.x,p.y+.05,p.z],s:[.7,.13,len*1.04],r:[0,yaw,0],c:j%2?'#f1e5cd':'#e25e3d'});
    if(railAt(t)){
      let q=position(t,side*7.05);
      rails.push({p:[q.x,q.y+.75,q.z],s:[.18,.26,len*1.08],r:[0,yaw,0]});
      if(j%3===0)posts.push({p:[q.x,q.y+.38,q.z],s:[.15,.9,.15]});
    }
  }
  if(j%4===0){let p=position(t);piers.push({p:[p.x,p.y/2-.15,p.z],s:[2,p.y,2]})}
  if(j%3===0){let p=position(t);dash.push({p:[p.x,p.y+.025,p.z],s:[.10,.025,len*.9],r:[0,yaw,0]})}
}
instances(curbGeo,material(0xffffff),curbs);
instances(curbGeo,metal,rails);instances(curbGeo,metal,posts);
instances(curbGeo,concrete,piers);instances(curbGeo,white,dash);
// Starting grid
for(let k=0;k<12;k++){
  let t=0,b=basis(t),p=position(t,-5.5+k);
  let o=box(.85,.035,1.1,k%2?white:material(0x343738));
  place(o,p.x,p.y+.045,p.z);o.rotation.y=Math.atan2(b.fx,b.fz);
}
function nearRoad(x,z,dist){
  for(let i=0;i<120;i++){
    let p=center(i/120*TAU);if(Math.hypot(p.x-x,p.z-z)<dist)return true;
  }return false;
}
let trunks=[],crowns=[],tops=[];
for(let i=0;i<1050;i++){
  let x=(rand()-.5)*740,z=(rand()-.5)*600;
  if(nearRoad(x,z,15))continue;
  let h=4+rand()*7;
  let ground=landHeight(x,z);
  trunks.push({p:[x,ground+h*.25,z],s:[.3,h*.5,.3]});
  crowns.push({p:[x,ground+h*.66,z],s:[h*.30,h*.65,h*.30],c:rand()<.5?'#44683e':'#587646'});
  tops.push({p:[x,ground+h*.91,z],s:[h*.22,h*.5,h*.22],c:rand()<.5?'#557b48':'#63824e'});
}
instances(new THREE.CylinderGeometry(1,1,1,6),material(0x69503c),trunks);
instances(new THREE.ConeGeometry(1,1,7),material(0xffffff,{flatShading:true}),crowns);
instances(new THREE.ConeGeometry(1,1,7),material(0xffffff,{flatShading:true}),tops);
// Flowering trees along the circuit, with branching trunks and clustered blooms.
let sakuraWood=[],blossoms=[],petalTips=[];
for(let i=0;i<95;i++){
  let t=i/95*TAU,side=i%2?1:-1,p=position(t,side*(15+rand()*18));
  let y=landHeight(p.x,p.z),h=4.8+rand()*3.5;
  sakuraWood.push({p:[p.x,y+h*.26,p.z],s:[.28,h*.52,.28]});
  for(let j=0;j<5;j++){
    let a=j*TAU/5+rand()*.3,dx=Math.cos(a)*h*.24,dz=Math.sin(a)*h*.24;
    sakuraWood.push({p:[p.x+dx*.45,y+h*.59,p.z+dz*.45],s:[.13,h*.43,.13],r:[dz/h*.9,0,-dx/h*.9]});
    blossoms.push({p:[p.x+dx,y+h*(.75+rand()*.17),p.z+dz],s:[h*.25,h*.23,h*.25],c:['#e7a5bd','#f4c4d3','#d995b2'][Math.floor(rand()*3)]});
    for(let k=0;k<3;k++){
      petalTips.push({p:[p.x+dx+(rand()-.5)*2,y+h*(.73+rand()*.27),p.z+dz+(rand()-.5)*2],s:[.52,.46,.52],c:rand()<.5?'#f5ccda':'#e7a4bd'});
    }
  }
}
instances(new THREE.CylinderGeometry(1,1,1,7),material(0x67443c),sakuraWood);
instances(new THREE.IcosahedronGeometry(1,1),material(0xffffff,{roughness:1}),blossoms);
instances(new THREE.IcosahedronGeometry(1,0),material(0xffffff,{roughness:1}),petalTips);
const ripple=tex(256,(g,n)=>{
  g.fillStyle='#888';g.fillRect(0,0,n,n);
  for(let i=0;i<3200;i++){
    let v=90+Math.floor(rand()*75);g.fillStyle='rgb('+v+','+v+','+v+')';
    g.fillRect(rand()*n,rand()*n,4+rand()*22,1);
  }
});ripple.colorSpace=THREE.NoColorSpace;ripple.repeat.set(5,5);
let lake=mesh(new THREE.CircleGeometry(1,96),material(0x5f9da9,{metalness:.42,roughness:.18,bumpMap:ripple,bumpScale:.18}));
lake.rotation.x=-Math.PI/2;lake.scale.set(34*.98,24*.98,1);lake.position.set(-25,4.2,0);
// Trackside gates and scattered petals bring the flowering landscape closer to the road.
let petals=[];
for(let i=0;i<1800;i++){
  let t=rand()*TAU,lane=(rand()<.5?-1:1)*(4.7+rand()*12),p=position(t,lane);
  let y=Math.abs(lane)<6?p.y+.04:landHeight(p.x,p.z)+.035;
  petals.push({p:[p.x,y,p.z],s:[.055+rand()*.045,.012,.035+rand()*.04],r:[0,rand()*TAU,0],c:rand()<.5?'#edb3c8':'#f4cfda'});
}
instances(new THREE.CircleGeometry(1,5).rotateX(-Math.PI/2),material(0xffffff,{side:THREE.DoubleSide}),petals);
const vermilion=material(0xc64731),gateTop=material(0x303638);
for(let t of [.48,2.55,4.95]){
  let p=position(t,23),b=basis(t),y=landHeight(p.x,p.z);
  let gate=new THREE.Group();scene.add(gate);gate.position.set(p.x,y,p.z);
  gate.rotation.y=Math.atan2(b.fx,b.fz);
  for(let s of [-1,1]){
    place(box(.45,5,.45,vermilion,gate),s*2.1,2.5,0);
    place(box(.62,.7,.62,gateTop,gate),s*2.1,.35,0);
  }
  place(box(5.7,.3,.42,vermilion,gate),0,4.15,0);
  place(box(6.3,.38,.55,vermilion,gate),0,4.88,0);
  place(box(6.7,.18,.66,gateTop,gate),0,5.14,0);
}
let mountainGeo=new THREE.PlaneGeometry(1800,1800,150,150);
mountainGeo.rotateX(-Math.PI/2);
let mp=mountainGeo.attributes.position,mc=[];
for(let i=0;i<mp.count;i++){
  let x=mp.getX(i),z=mp.getZ(i),r=Math.hypot(x,z);
  let edge=Math.max(0,Math.min(1,(r-365)/170));
  let ridge=1-Math.abs(noise2(x*.008+4,z*.008+9)*2-1);
  let h=edge*(20+ridge*ridge*98+noise2(x*.026,z*.026)*22)-8;
  mp.setY(i,h);
  let col=new THREE.Color(h>94?0xb7b7aa:h>60?0x838b75:0x667c67);
  mc.push(col.r,col.g,col.b);
}
mountainGeo.setAttribute('color',new THREE.Float32BufferAttribute(mc,3));
mountainGeo.computeVertexNormals();mesh(mountainGeo,material(0xffffff,{vertexColors:true,roughness:1}));
const walls=material(0xc7c0a8),roof=material(0x52616a),glass=material(0x426574,{metalness:.3,roughness:.24});
for(let i=0;i<38;i++){
  let x=(rand()-.5)*460,z=(rand()-.5)*350;
  if(nearRoad(x,z,23))continue;
  let h=3+rand()*9,w=5+rand()*8,d=5+rand()*7;
  let y=landHeight(x,z);
  let o=box(w,h,d,walls);place(o,x,y+h/2,z);
  place(box(w+.5,.4,d+.5,roof),x,y+h+.1,z);
  place(box(w*.72,h*.32,.08,glass),x,y+h*.67,z+d/2+.05);
}

// Custom low-poly sports car body, glasshouse, wheels and lamps.
const tire=material(0x17191b,{roughness:.95}),rim=material(0xa2aab2,{metalness:.85,roughness:.26});
const head=material(0xe3f7ff,{emissive:0x88b9ce,emissiveIntensity:1.4});
const tail=material(0xff2b19,{emissive:0xf51e10,emissiveIntensity:1.5});
function hull(rings,mat,parent){
  let v=[],ind=[];
  const sides=8;
  for(let [z,w,lo,hi] of rings){
    let h=hi-lo;
    v.push(-w*.78,lo,z,w*.78,lo,z,w,lo+h*.3,z,w,hi-h*.22,z,
      w*.78,hi,z,-w*.78,hi,z,-w,hi-h*.22,z,-w,lo+h*.3,z);
  }
  for(let i=0;i<rings.length-1;i++)for(let j=0;j<sides;j++){
    let a=i*sides+j,b=i*sides+(j+1)%sides;ind.push(a,b,a+sides,b,b+sides,a+sides);
  }
  let n=(rings.length-1)*sides;
  for(let j=1;j<sides-1;j++)ind.push(0,j+1,j,n,n+j,n+j+1);
  let g=new THREE.BufferGeometry();g.setIndex(ind);g.setAttribute('position',new THREE.Float32BufferAttribute(v,3));g.computeVertexNormals();
  let o=mesh(g,mat,parent);o.castShadow=true;return o;
}
function sculptBody(sections,mat,parent){
  // Smooth longitudinal surfaces with raised wheel shoulders and a low nose.
  const cross=[
    [-.72,0],[-.96,.13],[-1,.42],[-.98,.72],[-.86,.94],[-.66,1],
    [-.42,.88],[0,.83],[.42,.88],[.66,1],[.86,.94],[.98,.72],
    [1,.42],[.96,.13],[.72,0],[0,0]
  ];
  let curves=cross.map(([u,v])=>new THREE.CatmullRomCurve3(sections.map(([z,w,lo,hi])=>
    V(u*w,lo+(hi-lo)*v,z)),false,'catmullrom',.4));
  let verts=[],indices=[],n=48,k=cross.length;
  for(let i=0;i<=n;i++)for(let j=0;j<k;j++){
    let p=curves[j].getPoint(i/n);verts.push(p.x,p.y,p.z);
    if(i<n){let a=i*k+j,b=i*k+(j+1)%k;indices.push(a,b,a+k,b,b+k,a+k)}
  }
  for(let j=1;j<k-1;j++){indices.push(0,j+1,j);let a=n*k;indices.push(a,a+j,a+j+1)}
  let geo=new THREE.BufferGeometry();geo.setIndex(indices);
  geo.setAttribute('position',new THREE.Float32BufferAttribute(verts,3));geo.computeVertexNormals();
  let o=mesh(geo,mat,parent);o.castShadow=true;
}
function panel(points,mat,parent){
  let geo=new THREE.BufferGeometry(),v=points.flat(),idx=[];
  for(let i=1;i<points.length-1;i++)idx.push(0,i,i+1);
  geo.setIndex(idx);geo.setAttribute('position',new THREE.Float32BufferAttribute(v,3));geo.computeVertexNormals();
  return mesh(geo,mat,parent);
}
function mergeCarParts(group){
  // Combine static parts by material to keep multiplayer rendering inexpensive.
  group.updateMatrixWorld(true);
  let buckets=new Map(),parts=[];
  group.traverse(o=>{if(o.isMesh){parts.push(o);let geo=o.geometry.index?o.geometry.toNonIndexed():o.geometry.clone();
    geo.applyMatrix4(o.matrixWorld);
    let b=buckets.get(o.material)||{p:[],n:[]},p=geo.attributes.position,n=geo.attributes.normal;
    b.p.push(...p.array);b.n.push(...n.array);buckets.set(o.material,b);geo.dispose();
  }});
  for(let o of parts){o.removeFromParent();o.geometry.dispose()}
  for(let [mat,b] of buckets){
    let geo=new THREE.BufferGeometry();
    geo.setAttribute('position',new THREE.Float32BufferAttribute(b.p,3));
    geo.setAttribute('normal',new THREE.Float32BufferAttribute(b.n,3));
    let o=mesh(geo,mat,group);o.castShadow=true;
  }
}
function car(color,model='aurora'){
  const shape=vehicle(model).shape,gt=shape==='gt',track=shape==='track';
  let g=new THREE.Group();scene.add(g);
  let paint=new THREE.MeshPhysicalMaterial({color,metalness:.65,roughness:.21,clearcoat:1,clearcoatRoughness:.08,side:THREE.DoubleSide});
  let windows=new THREE.MeshPhysicalMaterial({color:0x182b36,metalness:.68,roughness:.12,clearcoat:1,side:THREE.DoubleSide});
  let carbon=material(0x161d22,{metalness:.38,roughness:.45,side:THREE.DoubleSide});
  let alloy=material(0xb6bfc6,{metalness:.88,roughness:.22});
  let caliper=material(0xf45b28,{metalness:.35,roughness:.3});
  sculptBody([
    [-2.24,.86,.25,.72],[-2.10,1.00,.23,.88],[-1.63,1.04,.22,.98],
    [-1.05,.96,.21,.88],[-.3,.88,.20,.76],[.48,.91,.21,.75],
    [1.18,1.01,.23,.86],[1.70,.93,.25,.73],[2.13,.74,.29,.55],[2.27,.49,.32,.44]
  ],paint,g);
  // Tapered canopy, steep windscreen and a floating carbon roof.
  if(gt){
    hull([[-1.62,.73,.81,.92],[-1.08,.64,.84,1.20],[-.55,.58,.85,1.39],
      [-.05,.57,.83,1.38],[.79,.71,.76,.89]],windows,g);
    hull([[-.91,.57,1.23,1.29],[-.53,.56,1.35,1.41],[-.06,.55,1.33,1.39]],paint,g);
  }else{
    hull([[-1.32,.67,.81,.91],[-.84,.59,.84,1.22],[-.37,.55,.85,1.30],
      [.10,.53,.83,1.28],[.78,.67,.76,.89]],windows,g);
    hull([[-.80,.54,1.19,1.24],[-.35,.53,1.26,1.32],[.08,.51,1.24,1.29]],carbon,g);
  }
  for(let side of [-1,1]){
    const s=side;
    // Side air ducts and the lower sill follow the bodywork.
    panel([[s*.92,.39,-.94],[s*.94,.71,-1.13],[s*.91,.70,-.45],[s*.88,.43,.28]],carbon,g);
    panel([[s*.93,.37,-1.03],[s*.94,.32,-1.08],[s*.93,.29,.84],[s*.91,.38,.72]],carbon,g);
    let mirror=box(.20,.085,.23,paint,g);place(mirror,s*.86,.94,.30);
    place(box(.10,.05,.22,carbon,g),s*.77,.89,.30);
    place(box(.035,.025,.20,alloy,g),s*.89,.74,-.38);
    for(let z of [-1.52,1.40]){
      let wheel=mesh(new THREE.CylinderGeometry(.38,.38,.29,32),tire,g);
      wheel.rotation.z=Math.PI/2;place(wheel,s*.92,.38,z);
      let rotor=mesh(new THREE.CylinderGeometry(.245,.245,.012,24),alloy,g);
      rotor.rotation.z=Math.PI/2;place(rotor,s*1.065,.38,z);
      place(box(.045,.19,.09,caliper,g),s*1.078,.38,z-.17);
      let lip=mesh(new THREE.TorusGeometry(.266,.025,8,32),alloy,g);
      lip.rotation.y=Math.PI/2;place(lip,s*1.082,.38,z);
      for(let j=0;j<10;j++){
        let a=j*TAU/10,spoke=box(.028,.029,.23,alloy,g);
        spoke.rotation.x=a;place(spoke,s*1.09,.38-Math.sin(a)*.13,z+Math.cos(a)*.13);
      }
      let cap=mesh(new THREE.CylinderGeometry(.073,.073,.04,16),carbon,g);
      cap.rotation.z=Math.PI/2;place(cap,s*1.10,.38,z);
    }
    // Swept LED headlights and continuous rear light blades.
    panel([[s*.42,.49,2.20],[s*.76,.61,1.93],[s*.80,.62,1.77],[s*.53,.51,2.09]],head,g);
    if(!gt)place(box(.67,.055,.065,tail,g),s*.57,.70,-2.245);
    if(!gt)place(box(.06,.22,.13,carbon,g),s*.62,.83,-1.95);
    let exhaust=mesh(new THREE.CylinderGeometry(.078,.078,.18,16),alloy,g);
    exhaust.rotation.x=Math.PI/2;place(exhaust,s*.32,.38,-2.24);
  }
  if(gt){
    // A full-width light strip and integrated ducktail.
    place(box(1.76,.045,.065,tail,g),0,.72,-2.25);
    place(box(1.78,.07,.22,paint,g),0,.83,-2.04);
    for(let s of [-1,1]){
      let exhaust=mesh(new THREE.CylinderGeometry(.088,.088,.19,18),alloy,g);
      exhaust.rotation.x=Math.PI/2;place(exhaust,s*.68,.37,-2.23);
      place(box(.23,.035,.035,tail,g),s*.74,.45,-2.28);
    }
  }else{
    place(box(1.97,.055,.30,carbon,g),0,track?1.17:.98,-2.03);
    if(track)for(let s of [-1,1])place(box(.06,.44,.13,carbon,g),s*.62,.99,-1.95);
  }
  place(box(1.45,.19,.05,carbon,g),0,.49,-2.245);
  for(let i=-4;i<=4;i++)place(box(.035,.14,.18,carbon,g),i*.16,.31,-2.20);
  place(box(1.52,.055,.28,carbon,g),0,.30,2.08);
  place(box(.94,.105,.04,carbon,g),0,.38,2.24);
  for(let i=0;i<6;i++){
    place(box(.30,.018,.055,carbon,g),-.31,.735-i*.027,1.07+i*.12);
    place(box(.30,.018,.055,carbon,g),.31,.735-i*.027,1.07+i*.12);
  }
  mergeCarParts(g);return g;
}
let selected=vehicleId($('car').value),preview=car(vehicle(selected).color,selected), cars=new Map(), displayed=new Map();
$('car').onchange=()=>{
  selected=vehicleId($('car').value);
  scene.remove(preview);
  preview.traverse(o=>{if(o.isMesh){o.geometry.dispose();o.material.dispose()}});
  preview=car(vehicle(selected).color,selected);
};
function pose(obj,t,lane){
  const p=position(t,lane),b=basis(t);
  obj.position.set(p.x,p.y+.03,p.z);obj.rotation.y=Math.atan2(b.fx,b.fz);
}
function poseWorld(obj,x,z,heading){
  obj.position.set(x,surfaceHeight(x,z)+.03,z);obj.rotation.y=heading;
}
function resize(){
  let w=stage.clientWidth,h=stage.clientHeight;
  renderer.setSize(w,h,false);camera.aspect=w/h;camera.updateProjectionMatrix();
}
new ResizeObserver(resize).observe(stage);resize();

// Speed-sensitive synthesized engine and wind.
let audioOn=true, ac=null, engine=null, engineGain=null, filter=null, wind=null, windGain=null,sub=null,subGain=null,harmonic=null,harmonicGain=null;
let engineGear=0,load=0,exhaustBuffer=null,lastShift=0;
let previewStarted=0,previewUntil=0,rpmSmooth=950,spool=null,spoolGain=null,lastThrottle=0,lastPop=0;
let sampleSource=null,sampleGain=null,sampleFilter=null,sampleReady=false,clipPreview=null;
function loadEngineSample(){
  fetch(new URL('./shelby-loop.wav',import.meta.url))
    .then(r=>{if(!r.ok)throw Error('Engine sample unavailable');return r.arrayBuffer()})
    .then(data=>ac.decodeAudioData(data)).then(buffer=>{
      sampleSource=ac.createBufferSource();sampleSource.buffer=buffer;sampleSource.loop=true;
      sampleFilter=ac.createBiquadFilter();sampleFilter.type='lowpass';sampleFilter.frequency.value=1800;
      sampleGain=ac.createGain();sampleGain.gain.value=0;
      sampleSource.connect(sampleFilter);sampleFilter.connect(sampleGain);sampleGain.connect(ac.destination);
      sampleSource.start();sampleReady=true;
    }).catch(()=>{});
}
function stopClipPreview(){
  if(clipPreview){clipPreview.pause();clipPreview=null}
  $('revPreview').textContent='◖ Listen to engine';
}
function initAudio(){
  if(!audioOn)return;
  try{
    if(!ac){
      ac=new AudioContext();engine=ac.createOscillator();
      // Harmonics of an exhaust pulse, with a softer high-frequency rolloff.
      let real=new Float32Array(33),imag=new Float32Array(33);
      for(let i=1;i<33;i++)imag[i]=(1/i**.72)*(i%3===0?.72:1);
      engine.setPeriodicWave(ac.createPeriodicWave(real,imag));
      filter=ac.createBiquadFilter();filter.type='lowpass';filter.frequency.value=350;
      engineGain=ac.createGain();engineGain.gain.value=0;
      engine.connect(filter);filter.connect(engineGain);engineGain.connect(ac.destination);engine.start();
      sub=ac.createOscillator();sub.type='sine';subGain=ac.createGain();subGain.gain.value=0;
      sub.connect(subGain);subGain.connect(ac.destination);sub.start();
      harmonic=ac.createOscillator();harmonic.type='triangle';harmonicGain=ac.createGain();harmonicGain.gain.value=0;
      harmonic.connect(harmonicGain);harmonicGain.connect(ac.destination);harmonic.start();
      spool=ac.createOscillator();spool.type='sine';
      spoolGain=ac.createGain();spoolGain.gain.value=0;
      spool.connect(spoolGain);spoolGain.connect(ac.destination);spool.start();
      let buffer=ac.createBuffer(1,ac.sampleRate*2,ac.sampleRate),data=buffer.getChannelData(0);
      for(let i=0;i<data.length;i++)data[i]=Math.random()*2-1;
      wind=ac.createBufferSource();wind.buffer=buffer;wind.loop=true;
      let low=ac.createBiquadFilter();low.type='lowpass';low.frequency.value=580;
      windGain=ac.createGain();windGain.gain.value=0;
      wind.connect(low);low.connect(windGain);windGain.connect(ac.destination);wind.start();exhaustBuffer=buffer;
      loadEngineSample();
    }ac.resume();
  }catch(e){}
}
let lastVoice='';
function exhaustPop(t,amount){
  if(!exhaustBuffer)return;
  let pop=ac.createBufferSource(),band=ac.createBiquadFilter(),gain=ac.createGain();
  pop.buffer=exhaustBuffer;band.type='bandpass';band.frequency.value=110+Math.random()*140;band.Q.value=1.4;
  gain.gain.setValueAtTime(amount,t);gain.gain.exponentialRampToValueAtTime(.001,t+.08);
  pop.connect(band);band.connect(gain);gain.connect(ac.destination);
  pop.onended=()=>{pop.disconnect();band.disconnect();gain.disconnect()};
  pop.start(t,Math.random());pop.stop(t+.09);
}
function engineSound(speed,model=selected){
  if(!ac)return;
  let t=ac.currentTime,previewing=performance.now()<previewUntil;
  let active=audioOn&&(session!==null||previewing);
  let previewThrottle=0;
  if(previewing&&session===null){
    let elapsed=(performance.now()-previewStarted)/1000;
    speed=elapsed<3?Math.min(34,elapsed*11.5):Math.max(0,34-(elapsed-3)*36);
    previewThrottle=elapsed<3?1:0;
  }
  let cuts=model==='inferno'?[0,6,12,19,27,35]:model==='vega'?[0,8,15,22,29,37]:[0,7,13,20,27,35],gear=0;
  while(gear<4&&speed>=cuts[gear+1])gear++;
  let fraction=(speed-cuts[gear])/(cuts[gear+1]-cuts[gear]);
  let targetRpm=950+Math.max(0,Math.min(1,fraction))*(model==='vega'?7350:6650);
  rpmSmooth+=(targetRpm-rpmSmooth)*.13;
  let rpm=rpmSmooth;
  let throttle=previewThrottle||keys.has('w')||keys.has('arrowup')||touchKeys.has('gas')?1:0;
  load+=(throttle-load)*.09;
  if(active&&gear!==engineGear&&t-lastShift>.12){
    lastShift=t;
    if(throttle&&gear>engineGear)exhaustPop(t,.045);
  }
  if(active&&lastThrottle&&!throttle&&rpm>3800){exhaustPop(t,.065);lastPop=t}
  if(active&&!throttle&&rpm>3500&&t-lastPop>.22&&Math.random()<.12){exhaustPop(t,.024);lastPop=t}
  lastThrottle=throttle;
  engineGear=gear;
  const cylinders=model==='vega'?12:model==='inferno'?8:6;
  if(lastVoice!==model){
    let real=new Float32Array(33),imag=new Float32Array(33);
    for(let i=1;i<33;i++)imag[i]=(1/i**(model==='inferno'?.62:.85))*(i%3===0?.72:1);
    engine.setPeriodicWave(ac.createPeriodicWave(real,imag));lastVoice=model;
  }
  let firing=rpm/60*(cylinders/2);
  engine.frequency.setTargetAtTime(firing,t,.06);
  sub.frequency.setTargetAtTime(rpm/60,t,.06);
  harmonic.frequency.setTargetAtTime(firing*2,t,.06);
  filter.frequency.setTargetAtTime(650+rpm*.39+load*700,t,.1);
  let synthMix=sampleReady?.18:1;
  engineGain.gain.setTargetAtTime(active?(.018+load*.045+speed*.0004)*synthMix:0,t,.1);
  subGain.gain.setTargetAtTime(active?(.016+load*.017)*synthMix:0,t,.1);
  harmonicGain.gain.setTargetAtTime(active?(.003+load*.009)*synthMix:0,t,.1);
  if(sampleReady){
    sampleSource.playbackRate.setTargetAtTime(.62+rpm/8000*.95,t,.09);
    sampleFilter.frequency.setTargetAtTime(850+rpm*.35+load*1100,t,.12);
    sampleGain.gain.setTargetAtTime(active?.28+load*.22:0,t,.12);
  }
  spool.frequency.setTargetAtTime(400+rpm*.25,t,.12);
  spoolGain.gain.setTargetAtTime(active&&model==='inferno'?load*rpm*.0000018:0,t,.16);
  windGain.gain.setTargetAtTime(active?speed*.0018:0,t,.15);
}
$('revPreview').onclick=()=>{
  if(clipPreview){stopClipPreview();return}
  audioOn=true;$('audio').innerHTML='◖)) <span>Sound on</span>';
  $('audio').setAttribute('aria-label','Mute sound');
  initAudio();
  clipPreview=new Audio(new URL('./shelby-rev.ogg',import.meta.url).href);
  clipPreview.volume=.65;clipPreview.onended=stopClipPreview;
  clipPreview.play().then(()=>{$('revPreview').textContent='◖ Stop engine preview'})
    .catch(()=>{stopClipPreview();previewStarted=performance.now();previewUntil=previewStarted+4200});
};
$('audio').onclick=()=>{
  audioOn=!audioOn;$('audio').innerHTML=audioOn?'◖)) <span>Sound on</span>':'◖ <span>Sound off</span>';
  $('audio').setAttribute('aria-label',audioOn?'Mute sound':'Enable sound');if(audioOn)initAudio();else stopClipPreview();
};

let session=null,events=null,players=[],keys=new Set(),touchKeys=new Set(),lastInput='',inputBusy=false,connected=false;
function input(){
  if(!session||inputBusy)return;
  const has=(...v)=>v.some(k=>keys.has(k)||touchKeys.has(k));
  let gas=has('w','arrowup','gas'),brake=has('s','arrowdown','brake');
  let steer=(has('d','arrowright','right')?1:0)-(has('a','arrowleft','left')?1:0);
  let signature=JSON.stringify([gas,brake,steer]);
  if(signature===lastInput)return;
  inputBusy=true;let token=session.token;
  sendPeerInput({gas,brake,steer}).then(()=>{lastInput=signature}).catch(()=>{}).finally(()=>inputBusy=false);
}
// Heartbeats keep held controls active on the server.
setInterval(()=>{if(session){lastInput='';input()}},150);
const controls=new Set(['w','a','s','d','arrowup','arrowdown','arrowleft','arrowright']);
window.addEventListener('keydown',e=>{
  if(!session)return;let k=e.key.toLowerCase();
  if(controls.has(k)){e.preventDefault();keys.add(k);input()}
});
window.addEventListener('keyup',e=>{keys.delete(e.key.toLowerCase());input()});
window.addEventListener('blur',()=>{keys.clear();touchKeys.clear();input()});
document.querySelectorAll('[data-key]').forEach(b=>{
  const k=b.dataset.key;
  b.addEventListener('pointerdown',e=>{e.preventDefault();b.setPointerCapture(e.pointerId);touchKeys.add(k);b.style.opacity='.7';input()});
  const release=()=>{touchKeys.delete(k);b.style.opacity='';input()};
  b.addEventListener('pointerup',release);b.addEventListener('pointercancel',release);b.addEventListener('lostpointercapture',release);
});
function board(){
  const node=$('board');node.replaceChildren();
  for(let [i,p] of [...players].sort((a,b)=>b.progress-a.progress).entries()){
    let row=document.createElement('div');row.className='rank-row';
    let name=document.createElement('b');name.textContent=(i+1)+'. '+p.name+(p.bot?' · AI':p.id===session?.id?' · You':'');
    let lap=document.createElement('span');lap.textContent='Lap '+(p.lap+1);
    row.append(name,lap);node.append(row);
  }
}
$('join').onsubmit=async e=>{
  e.preventDefault();stopClipPreview();$('drive').disabled=true;$('error').textContent='';initAudio();
  try{
    let s=await joinPeer($('name').value,$('room').value, data=>{players=data.players;board()},()=>{if(session){$('connection').textContent='Host disconnected';$('leave').click();$('error').textContent='Host disconnected. Enter the room again to reconnect.'}},selected);session=s;
    $('roomLabel').textContent=s.room;$('lobby').hidden=true;$('shade').hidden=true;$('sceneTag').hidden=true;
    $('raceHud').hidden=false;$('touch').hidden=false;$('connection').textContent='Race connected';
    preview.visible=false;displayed.clear();lastInput='';input();
  }catch(e){$('error').textContent=e.message}
  finally{$('drive').disabled=false}
};
$('leave').onclick=()=>{
  if(!session)return;let token=session.token;session=null;
  events?.close();events=null;connected=false;players=[];keys.clear();touchKeys.clear();
  leavePeer();
  for(let c of cars.values())scene.remove(c);cars.clear();displayed.clear();
  preview.visible=true;$('lobby').hidden=false;$('shade').hidden=false;$('sceneTag').hidden=false;
  $('raceHud').hidden=true;$('touch').hidden=true;$('connection').textContent='Circuit online';
  $('board').textContent='Enter a circuit to see the live standings.';
};
$('copy').onclick=async()=>{
  if(!session)return;
  try{await navigator.clipboard.writeText(session.room);$('copy').textContent='Copied'}catch(e){$('copy').textContent=session.room}
  setTimeout(()=>$('copy').textContent='Copy room code',1800);
};
function angleDelta(a,b){return Math.atan2(Math.sin(b-a),Math.cos(b-a))}
let previous=0,camReady=false,camPos=new THREE.Vector3(),camLook=new THREE.Vector3();
function vecAt(t,lane=0){let p=position(t,lane);return V(p.x,p.y,p.z)}
function frame(ms){
  let dt=Math.min(.05,Math.max(0,(ms-previous)/1000));previous=ms;
  let focus;
  if(session){
    let ids=new Set(players.map(p=>p.id));
    for(let [id,c] of cars)if(!ids.has(id)){scene.remove(c);cars.delete(id);displayed.delete(id)}
    for(let p of players){
      let c=cars.get(p.id);
      if(!c){c=car(p.color,p.model);cars.set(p.id,c);displayed.set(p.id,{x:p.x,z:p.z,heading:p.heading})}
      let d=displayed.get(p.id),f=1-Math.exp(-dt*14);
      d.x+=(p.x-d.x)*f;d.z+=(p.z-d.z)*f;
      d.heading=wrap(d.heading+angleDelta(d.heading,p.heading)*f);
      poseWorld(c,d.x,d.z,d.heading);
      if(p.id===session.id)focus={...d,speed:p.speed,lap:p.lap,model:p.model};
    }
    if(focus){
      let fx=Math.sin(focus.heading),fz=Math.cos(focus.heading);
      let p=V(focus.x,surfaceHeight(focus.x,focus.z),focus.z);
      let desired=p.clone().add(V(-fx*8.5,4.1,-fz*8.5));
      let look=p.clone().add(V(fx*7,1.05,fz*7));
      if(!camReady){camPos.copy(desired);camLook.copy(look);camReady=true}
      camPos.lerp(desired,1-Math.exp(-dt*5));camLook.lerp(look,1-Math.exp(-dt*7));
      camera.position.copy(camPos);camera.lookAt(camLook);
      $('speed').textContent=Math.round(Math.abs(focus.speed)*3.6);$('lap').textContent=String(focus.lap+1).padStart(2,'0');
      engineSound(Math.abs(focus.speed),focus.model);
      sun.target.position.copy(p);sun.position.copy(p).add(V(-80,150,65));
    }
  }else{
    camReady=false;
    let t=.035,b=basis(t),p=vecAt(t,0);pose(preview,t,0);
    // Cinematic stationary hero view with a subtle camera glide.
    let drift=Math.sin(ms*.00016)*1.5;
    camera.position.copy(p).add(V(-b.fx*7+b.rx*(7+drift*.4),2.3,-b.fz*7+b.rz*(7+drift*.4)));
    let aim=p.clone().add(V(b.fx*1.2-b.rx*2.4,.85,b.fz*1.2-b.rz*2.4));
    let right=aim.clone().sub(camera.position).cross(V(0,1,0)).normalize();
    camera.lookAt(aim.addScaledVector(right,-3.2));
    sun.target.position.copy(p);sun.position.copy(p).add(V(-80,150,65));engineSound(0);
  }
  skyDome.position.copy(camera.position);renderer.render(scene,camera);requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
