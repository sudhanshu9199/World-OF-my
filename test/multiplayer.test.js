import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createLobby,multiplayerServer} from '../multiplayer.js';

test('lobby bounds and ordered race gates use server time',()=>{
  let now=100;
  const lobby=createLobby(()=>now), join=()=>lobby.update({op:'join'});
  const {token}=join();
  for(let i=0;i<5;i++) join();
  assert.throws(join);
  const sync=(x,z)=>lobby.update({op:'sync',token,pose:{x,y:-16,z,yaw:1,car:'Citrine'}});
  assert.throws(()=>sync(NaN,50));
  sync(5,50);
  for(const x of [14,23,31]){now+=1900;sync(x,50);}
  now+=1600;
  assert.equal(sync(34,54).players[0].best,7300);
  now+=21000;
  assert.throws(()=>sync(5,50));
  assert.ok(join().token);
});

test('two HTTP clients see only public movement and chat, then leave',async t=>{
  const server=await multiplayerServer({serveGame:false});
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  t.after(()=>server.close());
  const origin='http://127.0.0.1:'+server.address().port;
  const post=(data,source=origin)=>fetch(origin+'/session',{method:'POST',
    headers:{origin:source,'content-type':'application/json'},body:JSON.stringify(data)});
  const send=async data=>(await post(data)).json();
  assert.equal((await post({op:'join'},'https://example.org')).status,403);
  const a=await send({op:'join'}),b=await send({op:'join'});
  await send({op:'sync',token:a.token,chat:'Meet at the airport',pose:{x:31,y:-16,z:51,yaw:0,car:null,credits:101}});
  const read=()=>send({op:'sync',token:b.token,pose:null});
  const result=await read();
  assert.equal(result.players.length,2);
  assert.equal(result.players[0].pose.x,31);
  assert.equal(result.messages[0].text,'Meet at the airport');
  assert.ok(!JSON.stringify(result).includes(a.token));
  assert.ok(!JSON.stringify(result).includes('credits'));
  await send({op:'leave',token:a.token});
  assert.equal((await read()).players.length,1);
});
