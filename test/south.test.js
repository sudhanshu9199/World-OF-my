import {test} from 'node:test';
import assert from 'node:assert/strict';
import {Scene,PerspectiveCamera,FogExp2,Raycaster,Vector3} from 'three';
import {createSouthState,createSouth,southGround,southCarBlocked,southRoad,stops,depth,districts,southY} from '../js/south.js';

test('Meridian stops and shuttle loop are on accessible ground',()=>{
  const state=createSouthState();
  for(const [x,z] of Object.values(stops)) assert.equal(state.blocked(x,z),false,[x,z].join());
  let p=[3.3,51.9];
  for(let i=0;i<3;i++){
    p=state.action(...p).travel;
    assert.equal(state.blocked(...p),false);
  }
  assert.deepEqual(p,[3.3,51.9]);
  assert.equal(state.blocked(23,53),true);
  assert.equal(state.blocked(-3,69),true);
  assert.deepEqual(state.action(-3,68.6).travel,[-3,69.5]);
});

test('doors, shop counters, chairs and lift remain usable at every address',()=>{
  const state=createSouthState();
  for(const [x,z,floors,,type] of districts){
    assert.ok(state.blocked(x,z+1.6));
    state.action(x,z+2.15).run();
    for(let t=2.2;t>=0;t-=.1)assert.equal(state.blocked(x,z+t),false);
    if(type==='shop'||type==='cafe')assert.equal(state.action(x-1,z-.3).purchase,'coffee');
    state.action(x+1,z).run();
    assert.ok(state.seated);
    state.movement(x,z,true);
    assert.ok(!state.seated);
    state.action(x+1.25,z-.82).run();
    assert.equal(state.ground(x,z),southY+floors*1.35);
    assert.ok(state.blocked(x,z+2));
    state.action(x+1.25,z-.82).run();
    assert.equal(state.ground(x,z),southY);
    state.action(x,z+1).run();
    assert.ok(state.blocked(x,z+1.6));
  }
});

test('survey chips survive reload, diving ends on shore and leaving clears poses',()=>{
  const data=new Map(), storage={getItem:k=>data.get(k),setItem:(k,v)=>data.set(k,v)};
  const state=createSouthState(storage);
  assert.ok(depth(-12,54)>3);
  state.action(-12,54).run();
  assert.ok(state.diving);
  assert.ok(state.ground(-12,54)<southY-1);
  for(const [x,z] of [[-12,54],[-17,37],[35,57],[16,68]]){
    assert.equal(state.blocked(x,z),false);
    state.action(x,z).run();
  }
  state.movement(-7,54,true);
  assert.ok(!state.diving);
  assert.equal(createSouthState(storage).mask,15);
  assert.deepEqual([...data.keys()],['nexora.meridian.v1']);
});

test('boulevard, mountain pass and airport bridge support the vehicle footprint',()=>{
  for(const [z,start,end] of [[50,-4,34],[40,-17,2]]) for(let x=start;x<end;x+=.1){
    assert.ok(southRoad(x,z));
    for(const dz of [-.8,.8]){
      assert.ok(!southCarBlocked(x,z+dz),[x,z+dz].join());
      assert.ok(Math.abs(southGround(x,z)-southGround(x+.32,z+dz))<.24);
    }
  }
});

test('both density tiers stream bounded buffers, clear the tunnel and release assets',()=>{
  for(const mobile of [true,false]){
    const scene=new Scene(),camera=new PerspectiveCamera(),state=createSouthState();
    scene.fog=new FogExp2();
    const island=createSouth(scene,state,mobile);
    function tour(){
      for(const [x,z] of Object.values(stops)){
        camera.position.set(x,southGround(x,z)+.5,z);
        for(let t=0;t<8;t++) island.update(30+t,camera,.6);
      }
    }
    tour();
    const count=scene.children[0].children.length;
    tour();
    assert.equal(scene.children[0].children.length,count);
    scene.updateMatrixWorld(true);
    for(let x=-14;x<-9;x+=.2){
      const ray=new Raycaster(new Vector3(x,southGround(x,40)+.06,40),new Vector3(0,1,0),0,.84);
      assert.equal(ray.intersectObjects(scene.children,true).length,0,String(x));
    }
    island.dispose();
    assert.equal(scene.children.length,0);
  }
});

test('Ultra uses one reusable reflection only on desktop, diving hides reflection',()=>{
  for(const mobile of [true,false]){
    const scene=new Scene(),camera=new PerspectiveCamera(),state=createSouthState();
    scene.fog=new FogExp2();
    const region=createSouth(scene,state,mobile);
    const mirrors=()=>scene.children[0].children.filter(x=>x.isReflector);
    camera.position.set(-7,southY+.55,54);
    region.setQuality(1);
    region.update(1,camera,0);
    assert.equal(mirrors().length,0);
    region.setQuality(3);
    region.update(2,camera,1);
    region.update(3,camera,1);
    assert.equal(mirrors().length,mobile?0:1);
    camera.position.set(-12,southY-.7,54);
    region.update(4,camera,1);
    assert.equal(mirrors().some(m=>m.visible),false);
    assert.equal(scene.fog.density,.33);
    region.dispose();
  }
});

import {createPlayer} from '../js/player/controller.js';

test('crossings lock steering until a safe landing and never strand a save mid-motion',()=>{
  const state=createSouthState();
  const scene=new Scene(), camera=new PerspectiveCamera();
  const player=createPlayer(scene,state.ground,state.blocked,[]);
  for(const [x,z] of [[-3,68.6],[-3,69.45],[-16,44],[-16,41.25]]){
    player.spawn({x,z},0,false);
    const action=state.action(x,z);
    assert.ok(player.traverse(action.motion,...action.travel));
    assert.equal(player.grounded,false);
    assert.equal(player.traverse(action.motion,...action.travel),false);
    for(let i=0;i<130&&!player.grounded;i++){
      player.update(1/60,camera,{yaw:0,pitch:-.2},{x:1,forward:1,jump:true},false,false);
      assert.ok(Number.isFinite(player.position.y));
    }
    assert.ok(player.grounded);
    assert.ok(!state.blocked(player.position.x,player.position.z));
    assert.deepEqual([player.position.x,player.position.z],action.travel);
  }
  assert.ok(!player.traverse('vault',-3,69));
  player.dispose();
});
test('indexed lake covers the diving site without filling dry land',()=>{
  const scene=new Scene(),island=createSouth(scene,createSouthState(),true);
  scene.updateMatrixWorld(true);
  const lake=scene.children[0].children.find(m=>m.geometry?.name==='Glasswater');
  assert.ok(lake.geometry.index.count>lake.geometry.attributes.position.count);
  const hits=x=>new Raycaster(new Vector3(x,southY+1,54),new Vector3(0,-1,0)).intersectObject(lake).length;
  assert.ok(hits(-12));
  assert.equal(hits(-7),0);
  island.dispose();
});
