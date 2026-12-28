export const TAU = Math.PI * 2;
export const HALF = 6;
export function center(t) {
  return {
    x: 152*Math.sin(t)+32*Math.sin(3*t),
    y: 15+7*Math.sin(2*t)+3*Math.cos(3*t),
    z: 112*Math.cos(t)+17*Math.cos(2*t)
  };
}
export function basis(t) {
  const a=center(t-.001), b=center(t+.001);
  const dx=b.x-a.x, dz=b.z-a.z, n=Math.hypot(dx,dz);
  return {fx:dx/n,fz:dz/n,rx:-dz/n,rz:dx/n,metric:n/.002};
}
export function position(t,lane=0) {
  const c=center(t), b=basis(t);
  return {x:c.x+b.rx*lane,y:c.y,z:c.z+b.rz*lane};
}
export function wrap(t){return ((t%TAU)+TAU)%TAU}
const samples=Array.from({length:360},(_,i)=>center(i/360*TAU));
export function nearest(x,z){
  let d=Infinity,idx=0;
  for(let i=0;i<samples.length;i++){
    let p=samples[i],v=(p.x-x)**2+(p.z-z)**2;
    if(v<d){d=v;idx=i}
  }
  let t=idx/samples.length*TAU;
  // Project onto the local tangent for continuous road coordinates.
  let c=center(t),b=basis(t);
  t=wrap(t+((x-c.x)*b.fx+(z-c.z)*b.fz)/b.metric);
  c=center(t);b=basis(t);
  return {t,distance:Math.hypot(x-c.x,z-c.z),lane:(x-c.x)*b.rx+(z-c.z)*b.rz,y:c.y};
}
function hash(x,z){let n=Math.sin(x*127.1+z*311.7)*43758.5453;return n-Math.floor(n)}
function noise(x,z){
  let a=Math.floor(x),b=Math.floor(z),u=x-a,v=z-b;u=u*u*(3-2*u);v=v*v*(3-2*v);
  return (hash(a,b)*(1-u)+hash(a+1,b)*u)*(1-v)+(hash(a,b+1)*(1-u)+hash(a+1,b+1)*u)*v;
}
export function groundHeight(x,z,near=nearest(x,z)){
  let natural=1+noise(x*.012,z*.012)*4+noise(x*.035,z*.035)*1.3;
  let blend=Math.max(0,Math.min(1,(near.distance-8)/43));
  blend=blend*blend*(3-2*blend);
  let y=(near.y-.55)*(1-blend)+natural*blend;
  // A shallow landscaped lake, well inside the circuit.
  let r=Math.hypot((x+25)/34,z/24);
  if(r<1.35&&near.distance>18){
    let lake=r<.84?3.1:5.4;
    if(r>=.84&&r<1)lake=3.1+(r-.84)/.16*2.3;
    let f=Math.max(0,Math.min(1,(r-1)/.35));f=f*f*(3-2*f);
    y=lake*(1-f)+y*f;
  }
  return y;
}
export function surfaceHeight(x,z,near=nearest(x,z)){
  let blend=Math.max(0,Math.min(1,(near.distance-6.7)/2));
  return (near.y+.03)*(1-blend)+groundHeight(x,z,near)*blend;
}
export function railAt(t){
  t=wrap(t);return !(t>1.2&&t<1.65)&&!(t>4.4&&t<4.75);
}
