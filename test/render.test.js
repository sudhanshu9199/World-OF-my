import {test} from 'node:test';
import assert from 'node:assert/strict';
import {Scene,PerspectiveCamera,Mesh,MeshPhysicalMaterial,BoxGeometry} from 'three';
import {createSoftwareDraw} from '../js/softwareDraw.js';

test('Economy handles emissive surfaces and restores state even if a render fails',()=>{
  const scene=new Scene(),camera=new PerspectiveCamera(),draw=createSoftwareDraw();
  const material=new MeshPhysicalMaterial({color:0x121212,emissive:0x550000,emissiveIntensity:2});
  const cube=new Mesh(new BoxGeometry(),material);
  const far=cube.clone();
  far.position.z=-90;
  scene.add(cube,far);
  const renderer={render(){
    assert.ok(cube.material.isMeshBasicMaterial);
    assert.ok(cube.material.color.r>cube.material.color.g);
    assert.equal(far.visible,false);
    throw Error('Interrupted');
  }};
  assert.throws(()=>draw.render(renderer,scene,camera,2,.6),/Interrupted/);
  assert.equal(cube.material,material);
  assert.equal(far.visible,true);
  draw.dispose();
  material.dispose();
  cube.geometry.dispose();
});
