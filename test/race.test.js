import test from 'node:test';
import assert from 'node:assert/strict';
import {grid,advance,lengthGT,updateMeter} from '../js/race.js';
import {createEconomy} from '../js/worldActions.js';

test('Meridian GT grid, three laps and finish lock',()=>{
  const g=grid();
  assert.equal(g.order.length,16);
  assert.equal(g.order.indexOf(g.me),11);
  for(let i=0;i<20000 && !g.done;i++){
    const steer=Math.abs(g.me.x)>.5?-Math.sign(g.me.x):0;
    advance(g,.01,true,false,steer,true);
    assert.ok(Math.abs(g.me.x)<=9.41);
  }
  assert.ok(g.done && g.me.d>=3*lengthGT);
  const t=g.time;
  advance(g,.01,true,false,0,true);
  assert.equal(t,g.time);
});
test('draft, boost and brake',()=>{
  const g=grid();g.me.v=30;
  advance(g,.01,true,false,0,true);
  assert.ok(g.draft && g.points>0 && g.boost<1);
  advance(g,.01,false,true,0,false);
  assert.ok(g.me.v<30);
});
test('race payout persists in existing wallet',()=>{
  const mem=new Map(),storage={setItem:(k,v)=>mem.set(k,v),getItem:k=>mem.get(k)};
  const bank=createEconomy(storage),before=bank.state.credits;
  assert.equal(bank.finishGT(1),80);
  assert.equal(createEconomy(storage).state.credits,before+80);
});

test('speed follows road velocity while tachometer stays bounded across all shifts',()=>{
  const g=grid();
  for(const speed of [...Array.from({length:321},(_,i)=>i),...Array.from({length:321},(_,i)=>320-i)]){
    const before=g.rpm;
    g.me.v=speed/3.6;
    updateMeter(g,.01);
    assert.equal(g.kmh,speed);
    assert.ok(g.rpm>=850 && g.rpm<=8000);
    assert.ok(Math.abs(g.rpm-before)<500);
    if(speed===320)assert.equal(g.gear,6);
  }
  assert.equal(g.gear,0);
  assert.equal(g.kmh,0);
});
test('speed variations around a shift point do not toggle the gear',()=>{
  const g=grid();
  for(const speed of [64,63,64,62,58]){
    g.me.v=speed/3.6;
    updateMeter(g,.02);
    assert.equal(g.gear,2);
  }
  g.me.v=52/3.6;
  updateMeter(g,.02);
  assert.equal(g.gear,1);
});
