import { randomUUID } from 'node:crypto';
import { createServer } from 'node:http';
import { readFile, readdir } from 'node:fs/promises';
import { resolve, extname } from 'node:path';
import { fileURLToPath } from 'node:url';

const course=[[5,50],[14,50],[23,50],[31,50],[34,54]];
const types={'.html':'text/html','.js':'text/javascript','.css':'text/css','.json':'application/json'};

// Ephemeral sessions. Only public pose fields are included in snapshots.
export function createLobby(clock=Date.now) {
  const members=new Map(), messages=[];
  let serial=0;
  function expire(){
    const now=clock();
    for(const [key,m] of members) if(now-m.last>20000) members.delete(key);
    if(!members.size) messages.length=0;
  }
  function update(data){
    expire();
    const now=clock();
    if(data?.op==='join'){
      if(members.size>=6) throw Error('Room full');
      const token=randomUUID(), id=++serial;
      members.set(token,{id,last:now,chatAt:-Infinity,pose:null,gate:0,best:null});
      return {id,token};
    }
    const m=members.get(data?.token);
    if(!m) throw Error('Join again');
    if(data.op==='leave'){members.delete(data.token);return {};}
    if(data.op!=='sync') throw Error('Invalid operation');
    let pose=null;
    if(data.pose!==null){
      const {x,y,z,yaw,car}=data.pose;
      if(![x,y,z,yaw].every(Number.isFinite) || x< -70 || x>45 || z< -55 || z>80 ||
         y< -32 || y>30 || ![null,'Ember','Lagoon','Citrine'].includes(car)) throw Error('Invalid pose');
      pose={x,y,z,yaw,car};
    }
    if(typeof data.chat==='string' && data.chat.trim() && now-m.chatAt>=800){
      messages.push({id:m.id,text:data.chat.trim().slice(0,140)});
      if(messages.length>10) messages.shift();
      m.chatAt=now;
    }
    if(!pose?.car || now-m.last>2500 || (m.pose && Math.hypot(pose.x-m.pose.x,pose.z-m.pose.z)>1+7*(now-m.last)/1000))
      m.gate=0;
    if(pose?.car){
      const [x,z]=course[m.gate];
      if(Math.hypot(pose.x-x,pose.z-z)<1.15){
        if(!m.gate) m.started=now;
        if(++m.gate===course.length){
          const elapsed=now-m.started;
          if(elapsed>=4500 && elapsed<=35000) m.best=Math.min(elapsed,m.best??Infinity);
          m.gate=0;
        }
      }
    }
    m.pose=pose;
    m.last=now;
    return {players:[...members.values()].map(({id,pose,best})=>({id,pose,best})),messages:[...messages]};
  }
  return {update,expire};
}

export async function multiplayerServer({serveGame=true}={}){
  const base=new URL('./dist/',import.meta.url), lobby=createLobby();
  const assets=new Map();
  if(serveGame){
    assets.set('/',new URL('index.html',base));
    for(const name of await readdir(new URL('assets/',base))){
      if(Object.hasOwn(types,extname(name))) assets.set('/assets/'+name,new URL('assets/'+name,base));
    }
  }
  const server=createServer(async(req,res)=>{
    res.setHeader('Cache-Control','no-store');
    try {
      const host='127.0.0.1:'+server.address().port;
      if(req.headers.host!==host){res.writeHead(403).end();return;}
      if(req.method==='GET' && assets.has(req.url)){
        const file=assets.get(req.url),bytes=await readFile(file);
        res.writeHead(200,{'Content-Type':types[extname(file.pathname)]}).end(bytes);
        return;
      }
      if(req.url!=='/session'){res.writeHead(404).end();return;}
      if(req.method!=='POST'||req.headers.origin!=='http://'+host ||
         req.headers['content-type']!=='application/json'){res.writeHead(403).end();return;}
      let body='';
      req.setEncoding('utf8');
      for await(const part of req){
        body+=part;
        if(body.length>2048){res.writeHead(413).end();return;}
      }
      const result=lobby.update(JSON.parse(body));
      res.writeHead(200,{'Content-Type':'application/json'}).end(JSON.stringify(result));
    }catch {res.writeHead(400).end();}
  });
  const sweep=setInterval(lobby.expire,5000);
  sweep.unref();
  server.on('close',()=>clearInterval(sweep));
  return server;
}

if(process.argv[1] && resolve(process.argv[1])===fileURLToPath(import.meta.url)){
  const server=await multiplayerServer();
  server.listen(4188,'127.0.0.1',()=>console.log('Nexora local multiplayer · http://127.0.0.1:4188/'));
}
