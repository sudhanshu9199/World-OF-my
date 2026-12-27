import * as T from 'three';

export const quayY = -18.5;
const blocks = [
  // local x, z, width, depth, height
  [-4,4,3,2,3], [4,4,3,2,1.8], [5,0,2,3,4],
  [-4,-4,6,4,3], [4,-4,6,4,3], [0,-8,3,1,2]
];
export function quayBlocked(x,z) {
  const u=x+54;
  return Math.hypot(u,z)>10.85 || blocks.some(([a,b,w,d]) =>
    Math.abs(u-a)<w/2+.09 && Math.abs(z-b)<d/2+.09);
}

export function archiveBlocked(x,z) {
  return Math.abs(x+54)>1.62 || z> -3.25 || z< -7.4 ||
    (Math.abs(x+54)>1.02 && z< -4.4 && z> -6.65);
}

export function archiveAction(x,z,below) {
  if (Math.hypot(x+54,z+4)<.7) return below ? 'Return to tunnel' : 'Descend to archive';
  if (below && Math.hypot(x+54,z+7)<.73) return 'Read consent logs';
  return '';
}

export function createQuay(scene,compact) {
  const root=new T.Group();
  root.position.set(-54,quayY,0);
  scene.add(root);
  const resources=new Set();
  function own(asset){ resources.add(asset); return asset; }
  const cube=own(new T.BoxGeometry());
  function material(color,extra={}) {
    return own(new T.MeshStandardMaterial({color,...extra}));
  }
  function place(geo,mat,x,y,z,w,h,d) {
    const mesh=new T.Mesh(geo,mat);
    mesh.position.set(x,y,z);
    mesh.scale.set(w,h,d);
    root.add(mesh);
    return mesh;
  }
  const grain=new Uint8Array(64*64*4);
  for(let i=0;i<grain.length;i+=4){
    grain[i]=grain[i+1]=grain[i+2]=190+Math.floor(Math.random()*65);
    grain[i+3]=255;
  }
  const map=own(new T.DataTexture(grain,64,64));
  map.wrapS=map.wrapT=T.RepeatWrapping;
  map.repeat.set(6,6);
  map.magFilter=T.LinearFilter;
  map.minFilter=T.LinearMipmapLinearFilter;
  map.generateMipmaps=map.needsUpdate=true;
  const sand=material(0xdcb87e,{map}), stone=material(0x475465,{map});
  const tower=material(0x779092,{metalness:.35,roughness:.38});
  const road=material(0x303744,{map});
  const glow=material(0x94ffff,{emissive:0x22dfff,emissiveIntensity:1.5});
  place(own(new T.CylinderGeometry(11,15,8,80)),sand,0,-4,0,1,1,1);
  place(own(new T.CylinderGeometry(9,9,.04,64)),material(0x507857),0,-.019,0,1,1,1);
  place(cube,road,0,0,0,1.95,.018,19);
  place(cube,road,0,0,1,16,.016,1.6);
  for(const [x,z,w,d,h] of blocks) {
    place(cube,z<0?stone:tower,x,h/2,z,w,h,d);
    for(let i=.55;i<h;i+=.75) place(cube,glow,x,i,z,w+.01,.065,d+.01);
  }
  place(cube,stone,0,2.6,-4,2,.8,4);
  const rock=own(new T.DodecahedronGeometry(1,1));
  for(let i=-2;i<=2;i++) place(rock,stone,i*2,4.1,-4,2,1.9-Math.abs(i)*.4,1.95);
  // Recessed service lights trace the edges of the open tunnel.
  for(const side of [-1,1]){
    place(cube,glow,side*.98,.14,-4,.035,.04,4);
    for(let i=0;i<4;i++){
      place(cube,stone,side*.96,1.1,-2.35-i,.075,2.2,.13);
      place(cube,glow,side*.91,1.55,-2.35-i,.025,.35,.045);
    }
  }
  const pool=material(0x238ba8,{roughness:.14,metalness:.4});
  place(cube,pool,-4,.01,-.85,4,.03,1.9);
  place(cube,pool,-4,1.55,-1.97,1,3.1,.14);
  for(let i=-4;i<=4;i++) place(cube,glow,i*.2,.012,2.05,.09,.003,.4);
  for(let i=-8;i<=8;i+=2) place(cube,sand,0,.011,i,.035,.002,.65);
  // The service floor sits inside the old foundation above ocean height.
  place(cube,stone,0,-1.58,-5.3,3.64,.16,4.66);
  place(cube,stone,0,-.18,-5.3,3.64,.12,4.66);
  for(const side of [-1,1]){
    place(cube,tower,side*1.79,-.85,-5.3,.13,1.35,4.56);
    place(cube,stone,0,-.85,-5.3+side*2.27,3.63,1.35,.12);
    place(cube,glow,side*.86,-1.48,-5.3,.024,.016,4.3);
    for(let i=0;i<4;i++){
      const z=-4.78-i*.5;
      place(cube,road,side*1.43,-.96,z,.58,1.08,.42);
      for(let j=0;j<5;j++) place(cube,glow,side*1.131,-1.27+j*.16,z,.024,.026,.23);
    }
  }
  place(cube,glow,0,-.94,-7.46,.92,.44,.07);
  for(const y of [.021,-1.481]) place(cube,glow,0,y,-4,.66,.015,.66);
  // Batch static meshes by geometry and material. Moving props stay separate.
  for(const geo of [cube,rock]) for(const mat of [stone,tower,road,glow,sand,pool]){
    const parts=root.children.filter(m=>m.geometry===geo && m.material===mat);
    if(parts.length<2) continue;
    const batch=own(new T.InstancedMesh(geo,mat,parts.length));
    parts.forEach((part,i)=>{
      part.updateMatrix();
      batch.setMatrixAt(i,part.matrix);
      part.removeFromParent();
    });
    root.add(batch);
  }
  const beacon=place(own(new T.OctahedronGeometry(.19)),glow,0,.47,-7,1,1,1);
  let trees,rain;
  const drops=compact?180:650;
  function loadDetail(){
    const count=compact?60:170;
    trees=new T.InstancedMesh(own(new T.ConeGeometry(.28,1,9)),material(0x155844),count);
    const matrix=new T.Matrix4();
    trees.count=0;
    for(let i=0;i<count;i++){
      const angle=i*2.4, r=7.4+1.9*(i%17)/17;
      const x=r*Math.cos(angle),z=r*Math.sin(angle);
      if(Math.abs(x)<1.45 || Math.abs(z-1)<1.1) continue;
      const height=.6+(i%7)*.16;
      trees.setMatrixAt(trees.count++,matrix.makeScale(1,height,1).setPosition(x,height/2,z));

    }
    root.add(own(trees));
    const points=own(new T.BufferGeometry());
    points.setAttribute('position',new T.BufferAttribute(Float32Array.from({length:drops*3},()=>Math.random()*14-7),3));
    rain=new T.Points(points,own(new T.PointsMaterial({size:.025,color:0xcceeff})));
    root.add(rain);
  }
  return {
    update(time,camera,below=false){
      root.visible=camera.position.distanceToSquared(root.position)<95**2;
      if(!root.visible) return;
      beacon.rotation.y=time*2;
      const close=camera.position.distanceToSquared(root.position)<24**2;
      if(close && !trees) loadDetail();
      if(!trees) return;
      trees.visible=close;
      const wet=Math.max(0,Math.sin(time*.06));
      road.roughness=.86-.73*wet;
      rain.visible=close && !below && wet>.15;
      if(!close) return;
      scene.fog.density+=.034*wet;
      trees.rotation.z=.004*Math.sin(time*2);
      if(!rain.visible) return;
      rain.position.copy(camera.position).sub(root.position);
      const pos=rain.geometry.attributes.position;
      for(let i=0;i<drops;i++) pos.setY(i,7-((time*6+i*.713)%14));
      pos.needsUpdate=true;
    },
    dispose(){ root.removeFromParent(); resources.forEach(asset=>asset.dispose()); }
  };
}

