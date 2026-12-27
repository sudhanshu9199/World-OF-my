import test from 'node:test';
import assert from 'node:assert/strict';
import {createRelay,jobs,createEconomy} from '../js/worldActions.js';
import {southCarBlocked,createSouthState} from '../js/south.js';

for (const id of Object.keys(jobs)) test(id+' respects movement, timer, access and payout',()=>{
  const run=createRelay(), bank=createEconomy(), state=createSouthState();
  if(id==='archive') assert.equal(run.start(id,7),false);
  assert.ok(run.start(id,15));
  assert.equal(run.start('courier'),false);
  let paid=0;
  for(const _ of jobs[id].route){
    const point=run.target;
    if(point.mode==='drive') assert.equal(southCarBlocked(point.x,point.z),false);
    else if(id!=='courier') assert.equal(state.blocked(point.x,point.z),false);
    run.tick(point,.1,'wrong');
    assert.equal(run.target,point);
    if(run.tick(point,1,point.mode)==='paid'){ paid++;bank.completeRelay(run.job); }
  }
  assert.equal(paid,1);
  assert.equal(bank.state.credits,100+jobs[id].pay);
  assert.equal(run.tick(null,1),undefined);
  assert.ok(run.start(id,15));
  run.tick(run.target,0,run.target.mode);
  assert.equal(run.tick(null,100),'timeout');
});

import {createDispatch,createEcho} from '../js/worldActions.js';
test('consent ending requires archive evidence and survives a save reload',()=>{
  let data='{"step":5}';
  const storage={getItem:()=>data,setItem:(_,value)=>{data=value;}};
  const echo=createEcho(storage);
  assert.equal(echo.advance(echo.chapter,false,'consent'),false);
  assert.equal(echo.investigate(echo.chapter,false),false);
  assert.equal(echo.investigate({x:-54,z:-4},true),false);
  assert.equal(echo.investigate(echo.chapter,true),true);
  const next=createEcho(storage);
  assert.ok(next.advance(next.chapter,false,'consent'));
  assert.match(createEcho(storage).conclusion,/waivers/);
});
test('dispatches expire, recur, and can only be claimed once',()=>{
  const d=createDispatch(()=>0);
  assert.equal(d.tick(39),false);
  assert.ok(d.tick(1));
  d.tick(46);
  assert.ok(!d.claim());
  d.tick(100);
  assert.ok(d.claim());
  assert.ok(!d.claim());
});
