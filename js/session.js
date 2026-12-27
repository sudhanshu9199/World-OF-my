import {Vector3} from 'three';
import {createAvatar} from './player/avatar.js';

// Loaded only when the player opens the multiplayer page.
export function createSession(scene,cars,readPose){
  const peers=new Map();
  let token,id,timer,version=0,pending='',status='Offline',view,joining=false;
  async function request(payload){
    const response=await fetch('/session',{method:'POST',headers:{'Content-Type':'application/json'},
      body:JSON.stringify(payload),signal:AbortSignal.timeout(3500)});
    if(!response.ok) throw Error('Session unavailable');
    return response.json();
  }
  function remove(peer){
    peer.avatar.dispose();
    peer.vehicle?.removeFromParent();
  }
  function stop(message='Offline'){
    version++;
    clearTimeout(timer);
    if(token) request({op:'leave',token}).catch(()=>{});
    token=null;
    joining=false;
    pending='';
    peers.forEach(remove);
    peers.clear();
    status=message;
    view?.refresh();
  }
  function apply({players,messages}){
    const active=new Set();
    for(const item of players){
      if(item.id===id||!item.pose) continue;
      active.add(item.id);
      const {x,y,z,yaw,car}=item.pose;
      let peer=peers.get(item.id);
      if(!peer){
        const avatar=createAvatar();
        scene.add(avatar.root);
        peer={avatar,target:new Vector3(),yaw,car:null};
        peers.set(item.id,peer);
      }
      peer.target.set(x,y,z);
      if(car!==peer.car){
        peer.vehicle?.removeFromParent();
        peer.vehicle=null;
        if(car){
          const source=cars.find(c=>c.name===car).group;
          // Share the original buffers and materials, including the wheel geometry.
          peer.vehicle=source.clone();
          scene.add(peer.vehicle);
        }
        peer.car=car;
      }
      peer.avatar.root.visible=!car;
      const root=peer.vehicle||peer.avatar.root;
      root.visible=true;
      if(root.position.distanceToSquared(peer.target)>9) root.position.copy(peer.target);
      peer.yaw=yaw;
    }
    for(const [key,peer] of peers) if(!active.has(key)){remove(peer);peers.delete(key);}
    status='Guest '+id+' · '+players.length+'/6 connected';
    view?.refresh(players,messages);
  }
  async function poll(v){
    if(version!==v || !token) return;
    try{
      const chat=pending;
      pending='';
      const snapshot=await request({op:'sync',token,pose:readPose(),chat});
      if(version!==v) return;
      apply(snapshot);
      timer=setTimeout(()=>poll(v),110);
    }catch{if(version===v) stop('Disconnected. Join again.');}
  }
  async function join(){
    if(joining||token) return;
    joining=true;
    const v=++version;
    try{
      const session=await request({op:'join'});
      if(version!==v){request({op:'leave',token:session.token}).catch(()=>{});return;}
      token=session.token;
      id=session.id;
      joining=false;
      poll(v);
    }catch{if(version===v) stop('Could not join. Use the local multiplayer server on port 4188.');}
  }
  return {
    update(dt){
      for(const peer of peers.values()){
        const root=peer.vehicle||peer.avatar.root;
        const blend=1-Math.exp(-15*dt);
        const distance=root.position.distanceTo(peer.target)*blend;
        root.position.lerp(peer.target,blend);
        const angle=peer.yaw-root.rotation.y;
        root.rotation.y+=Math.atan2(Math.sin(angle),Math.cos(angle))*blend;
        if(!peer.vehicle) peer.avatar.pose(dt,distance,distance>dt*1.55,0,false);
      }
    },
    menu(body,button,line){
      line('Local room','Join to share movement, vehicle and chat with other browser sessions on this computer. Your progress stays local. Start Runway sprint from Map to compete.');
      const toggle=button(body,'Join room',()=>token?stop():join());
      const state=document.createElement('p'),score=document.createElement('p'),log=document.createElement('p');
      const field=document.createElement('input');
      field.maxLength=140;
      field.placeholder='Message everyone';
      field.setAttribute('aria-label','Room message');
      log.style.whiteSpace='pre-line';
      body.append(state,score,log,field);
      const send=button(body,'Send',()=>{
        if(token && field.value.trim()){pending=field.value.trim();field.value='';}
      });
      view={refresh(players=[],messages=[]){
        if(!state.isConnected){view=null;return;}
        state.textContent=status;
        toggle.textContent=token?'Leave room':'Join room';
        field.disabled=send.disabled=!token;
        score.textContent=players.filter(p=>p.best).sort((a,b)=>a.best-b.best)
          .map(p=>'Guest '+p.id+' · '+(p.best/1000).toFixed(2)+' s').join(' / ');
        const text=messages.map(m=>'Guest '+m.id+' · '+m.text).join('\n');
        if(log.textContent!==text) log.textContent=text;
      }};
      view.refresh();
    },
    dispose(){view=null;stop();}
  };
}
