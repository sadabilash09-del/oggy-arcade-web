import {roomFor,racer,step,snapshot,closeRoom} from './simulation.mjs';
let peer=null,link=null,room=null,me=null,clock=null,connections=new Set(),host=false,leaving=false,onLost=null;
const clean=s=>String(s||'Driver').trim().replace(/[^\p{L}\p{N} _-]/gu,'').slice(0,16)||'Driver';
const codeOf=s=>String(s||'PUBLIC').toUpperCase().replace(/[^A-Z0-9]/g,'').slice(0,8)||'PUBLIC';
function stop(){
  leaving=true;clearInterval(clock);clock=null;
  for(let c of connections){try{c.close()}catch{}}
  connections.clear();try{link?.close()}catch{}
  try{peer?.destroy()}catch{}
  if(room)closeRoom(room.code);
  peer=link=room=me=null;host=false;
}
function lost(){
  if(leaving)return;
  const cb=onLost;stop();cb?.();
}
function setInput(p,d){
  if(!p||!d)return;
  p.input={gas:!!d.gas,brake:!!d.brake,steer:Math.max(-1,Math.min(1,Number(d.steer)||0))};
  p.updated=Date.now();
}
function makePeer(id){
  return new Promise((resolve,reject)=>{
    const p=id?new Peer(id):new Peer();peer=p;
    const timer=setTimeout(()=>{p.destroy();reject(Error('Could not reach the multiplayer service. Try again.'))},20000);
    p.once('open',()=>{clearTimeout(timer);resolve(p)});
    p.on('error',e=>{clearTimeout(timer);reject(e)});
  });
}
export async function joinPeer(name,code,onState,onDisconnect,model){
  stop();leaving=false;onLost=onDisconnect;
  const key=codeOf(code),address='oggy-arcade-v1-'+key;
  try{
    try{await makePeer(address);host=true}
    catch(e){
      if(e.type!=='unavailable-id')throw e;
      peer?.destroy();await makePeer();host=false;
    }
    if(host){
      room=roomFor(key);me=racer(clean(name),0,false,model);room.players.set(me.id,me);
      peer.on('connection',c=>{
        connections.add(c);let player=null;
        c.on('data',d=>{
          if(!d||typeof d!=='object')return;
          if(d.type==='hello'&&!player){
            if(room.players.size>=8){c.send({type:'error',message:'Room is full'});c.close();return}
            player=racer(clean(d.name),room.players.size,false,d.model);room.players.set(player.id,player);
            c.playerId=player.id;c.send({type:'welcome',id:player.id});
          }else if(d.type==='input'&&player)setInput(player,d.input);
        });
        c.on('close',()=>{connections.delete(c);if(player)room?.players.delete(player.id)});
        c.on('error',()=>{try{c.close()}catch{}});
      });
      let tick=0;
      clock=setInterval(()=>{
        if(!room)return;step(room,++tick);
        if(tick%2===0){
          const data=snapshot(room);onState(data);
          for(let c of connections)if(c.open&&c.playerId){try{c.send({type:'state',data})}catch{}}
        }
      },1000/30);
      peer.on('error',()=>{});
      return {id:me.id,room:key,token:'local'};
    }
    return await new Promise((resolve,reject)=>{
      let joined=false;
      link=peer.connect(address,{reliable:true,serialization:'json'});
      const timer=setTimeout(()=>{stop();reject(Error('Room connection timed out. Try another room or network.'))},20000);
      link.on('open',()=>link.send({type:'hello',name:clean(name),model}));
      link.on('data',m=>{
        if(m.type==='welcome'){joined=true;clearTimeout(timer);resolve({id:m.id,room:key,token:'remote'})}
        else if(m.type==='state')onState(m.data);
        else if(m.type==='error'){clearTimeout(timer);stop();reject(Error(m.message))}
      });
      link.on('close',()=>{clearTimeout(timer);if(joined)lost();else reject(Error('Could not join the host'))});
      link.on('error',e=>{clearTimeout(timer);if(joined)lost();else{stop();reject(e)}});
    });
  }catch(e){stop();throw Error(e.message||'Multiplayer connection failed')}
}
export function sendPeerInput(input){
  if(host)setInput(me,input);
  else if(link?.open){try{link.send({type:'input',input})}catch{}}
  return Promise.resolve();
}
export function leavePeer(){stop()}
window.addEventListener('pagehide',stop);
