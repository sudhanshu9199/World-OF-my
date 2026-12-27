import test from 'node:test';
import assert from 'node:assert/strict';
import {Scene, PerspectiveCamera, FogExp2} from 'three';
import {createQuay,quayBlocked,quayY} from '../js/quay.js';

test('quay route stays open through the tunnel, walls and shoreline block travel',()=>{
  for(let z=8;z>=-7;z-=.1) assert.equal(quayBlocked(-54,z),false);
  assert.ok(quayBlocked(-58,4));
  assert.ok(quayBlocked(-54,11));
});
test('quay detail streams once and detaches on disposal',()=>{
  for(const mobile of [true,false]){
    const scene=new Scene(), camera=new PerspectiveCamera();
    scene.fog=new FogExp2();
    const quay=createQuay(scene,mobile);
    const root=scene.children[0], base=root.children.length;
    camera.position.set(-54,quayY,8);
    quay.update(10,camera);
    quay.update(11,camera);
    assert.equal(root.children.length,base+2);
    quay.dispose();
    assert.equal(scene.children.length,0);
  }
});

import {createEcho} from '../js/worldActions.js';
for(const choice of ['release','keep']) test('ECHO location checks, reload and '+choice,()=>{
  const data=new Map();
  const storage={getItem:key=>data.get(key), setItem:(key,value)=>data.set(key,value)};
  for(let i=0;i<6;i++){
    const echo=createEcho(storage), point=echo.chapter;
    assert.equal(point.step,i);
    assert.equal(echo.advance(point,i!==0,choice),false);
    assert.equal(echo.advance({x:0,z:0},i===0,choice),false);
    if(i>=2) assert.equal(quayBlocked(point.x,point.z),false);
    if(i===5) assert.equal(echo.advance(point,false,'invalid'),false);
    assert.ok(echo.advance(point,i===0,choice));
  }
  const done=createEcho(storage);
  assert.match(done.conclusion,choice==='keep'?/Continuity/:/Dawn/);
  assert.equal(done.advance(done.chapter,false,choice),false);
  assert.deepEqual([...data.keys()],['nexora.echo.v1']);
});

import {Raycaster,Vector3} from 'three';
test('rendered ridge leaves the full pedestrian tunnel clear',()=>{
  const scene=new Scene();
  const quay=createQuay(scene,false);
  scene.updateMatrixWorld(true);
  for(const x of [-54.8,-54,-53.2]) for(const h of [.25,.55,1,1.8]){
    const ray=new Raycaster(new Vector3(x,quayY+h,-1.9),new Vector3(0,0,-1),0,4.2);
    assert.equal(ray.intersectObjects(scene.children,true).length,0);
  }
  quay.dispose();
});

import {createRelay} from '../js/worldActions.js';
test('courier timer waits for arrival, expires and pays once per run',()=>{
  const relay=createRelay();
  relay.start();
  relay.tick(null,100);
  assert.equal(relay.seconds,45);
  relay.tick(relay.target,.01);
  assert.equal(relay.tick(null,46),'timeout');
  relay.start();
  for(let i=0;i<5;i++){
    const goal=relay.target;
    assert.equal(quayBlocked(goal.x,goal.z),false);
    assert.equal(relay.tick(goal,4),i===4?'paid':undefined);
  }
  assert.equal(relay.tick(null,1),undefined);
});

import {archiveBlocked,archiveAction} from '../js/quay.js';
test('archive lift, aisle and console are traversable and server racks block movement',()=>{
  assert.match(archiveAction(-54,-4,false),/Descend/);
  assert.match(archiveAction(-54,-4,true),/Return/);
  assert.equal(archiveAction(-54,-7,false),'');
  assert.match(archiveAction(-54,-7,true),/consent/);
  for(let z=-4;z>=-7;z-=.1) assert.ok(!archiveBlocked(-54,z));
  assert.ok(archiveBlocked(-55.3,-5));
  assert.ok(archiveBlocked(-54,-8));
});
