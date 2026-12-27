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
