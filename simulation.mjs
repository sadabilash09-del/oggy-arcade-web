import {TAU,HALF,basis,wrap,position,nearest,railAt} from './track.mjs';
import {vehicle,vehicleId} from './garage.mjs';
const rooms=new Map();
function uid(){return crypto.randomUUID().replaceAll('-','').slice(0,16)}
const colors=['#ff653b','#32c9ff','#f8cb49','#aa7cff','#43dfad','#f775a7','#dce6ef','#7fa4ff'];
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
export function racer(name,i,bot=false,model='aurora'){
  model=vehicleId(model);
  let lane=(i%3-1)*2.5,p=position(0,lane),b=basis(0);
  return {id:uid(),name,model,color:bot?colors[i%colors.length]:vehicle(model).color,bot,
    t:0,lane,x:p.x,z:p.z,heading:Math.atan2(b.fx,b.fz),speed:0,turn:0,lap:0,checkpoint:0,progress:0,
    input:{gas:false,brake:false,steer:0},updated:Date.now()};
}
export function roomFor(code){
  if(!rooms.has(code)){
    const r={code,players:new Map(),bots:[],clients:new Set(),created:Date.now()};
    for(let i=0;i<4;i++){
      const b=racer(['Cinder','Vega','Atlas','Nova'][i],i+2,true,['inferno','vega','aurora','vega'][i]);
      b.t=wrap(TAU-.045*(i+1));b.progress=-.045*(i+1)/TAU;b.lap=-1;b.speed=17+i;
      r.bots.push(b);
    }
    rooms.set(code,r);
  }
  return rooms.get(code);
}
export function snapshot(r){
  return {players:[...r.players.values(),...r.bots].map(p=>({
    id:p.id,name:p.name,color:p.color,model:p.model,bot:p.bot,t:p.t,lane:p.lane,
    x:p.x,z:p.z,heading:p.heading,speed:Math.round(p.speed*10)/10,turn:p.turn,lap:Math.max(0,p.lap),progress:p.progress
  }))};
}

export function step(r,tick){const dt=1/30,now=Date.now();
    const all=[...r.players.values(),...r.bots];
    for(const p of all){
      if(p.bot){
        p.input={gas:true,brake:false,steer:Math.sin(tick/95+Number.parseInt(p.id.slice(0,2),16))*.25};
      }else if(now-p.updated>1000)p.input={gas:false,brake:false,steer:0};
      const i=p.input;
      if(p.bot){
        p.speed=clamp(p.speed+13*dt,0,22);
        p.lane=2.8*Math.sin(p.t*2+Number.parseInt(p.id.slice(0,2),16));
        p.turn=i.steer;
        p.t+=p.speed/basis(p.t).metric*dt;
        if(p.t>=TAU){p.t=wrap(p.t);p.lap++}
        p.progress=p.lap+p.t/TAU;
        let q=position(p.t,p.lane),b=basis(p.t);
        p.x=q.x;p.z=q.z;p.heading=Math.atan2(b.fx,b.fz);
      }else{
        // Free steering in world coordinates. The road never rotates the player.
        let old=nearest(p.x,p.z);
        let off=old.distance>6.8;
        if(i.gas)p.speed+= (p.speed<0?24:13)*dt;
        else if(i.brake)p.speed-= (p.speed>0?24:8)*dt;
        else p.speed=Math.sign(p.speed)*Math.max(0,Math.abs(p.speed)-(off?5:2.4)*dt);
        p.speed=clamp(p.speed,-7,off?13:34);
        p.turn+=(i.steer-p.turn)*Math.min(1,dt*8);
        let yawRate=-p.speed/2.6*Math.tan(p.turn*.42);
        yawRate=clamp(yawRate,-1.8,1.8);
        p.heading=wrap(p.heading+yawRate*dt);
        let nx=p.x+Math.sin(p.heading)*p.speed*dt;
        let nz=p.z+Math.cos(p.heading)*p.speed*dt;
        if(Math.abs(nx)>400||Math.abs(nz)>400){nx=p.x;nz=p.z;p.speed*=-.35}
        let next=nearest(nx,nz);
        if(old.distance<7.2&&next.distance>=7.2&&railAt(next.t)){
          let side=next.lane>=0?1:-1,q=position(next.t,side*6.55),b=basis(next.t);
          nx=q.x;nz=q.z;p.heading=wrap(2*Math.atan2(b.fx,b.fz)-p.heading);
          p.speed*=.6;next=nearest(nx,nz);
        }
        p.x=nx;p.z=nz;
        let prevT=p.t;p.t=next.t;p.lane=next.lane;
        if(next.distance<16){
          const forward= Math.atan2(Math.sin(p.t-prevT),Math.cos(p.t-prevT))>0;
          if(forward){
            for(let k=1;k<=3;k++){
              let gate=k*TAU/4;
              if(p.checkpoint===k-1&&prevT<gate&&p.t>=gate)p.checkpoint=k;
            }
            if(prevT>TAU*.9&&p.t<TAU*.1&&p.checkpoint===3){p.lap++;p.checkpoint=0}
          }
          p.progress=p.lap+p.t/TAU;
        }
      }
    }
    for(const p of r.players.values())for(const q of all){
      if(p===q)continue;
      let dx=p.x-q.x,dz=p.z-q.z,d=Math.hypot(dx,dz);
      if(d<2.2&&d>.01){
        p.speed*=.88;p.x+=dx/d*(2.2-d)*.35;p.z+=dz/d*(2.2-d)*.35;
      }
    }

}
export function closeRoom(code){rooms.delete(code)}
