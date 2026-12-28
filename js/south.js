import * as T from 'three';
import { Reflector } from 'three/addons/objects/Reflector.js';

// Meridian uses world coordinates throughout, including traffic and save records.
export const southY = -16.8;
export const stops = {
  meridian: [2.9, 52], basin: [-7, 54], summit: [-15, 40],
  runway: [31, 50.9], circuit: [34, 44.8], marina: [9, 71]
};
export const districts = [
  [-2,36.5,3,'North Clinic','hospital'],[6,38,2,'City Police','police'],[14,38,2,'Forge Works','industry'],
  [-2,46,5,'Orion Bank','office'],[6,46,8,'Meridian Exchange','office'],[14,46,4,'West Arcade','shop'],
  [-2,54,2,'Tide Café','cafe'],[6,54,6,'Solstice Hotel','hotel'],[14,54,3,'Juniper Flats','apartments'],
  [-2,62,1,'Cedar Row','house'],[6,62,1,'Garden Row','house'],[14,62,2,'Pearl Villa','villa'],
  [30,47,2,'Terminal 1','airport'],[6,69,1,'Harbor Grill','cafe']
];
const abs = Math.abs;
const clamp = x => Math.max(0, Math.min(1,x));
const fade = x => clamp(x)**2 * (3-2*clamp(x));
export function southRegion(x,z) { return z >= 29 && z < 81 && x > -26 && x < 42; }
function edge(x,z) {
  return Math.max(abs(x),abs(z-54), (abs(x)+abs(z-54)-14)*.8);
}
export function depth(x,z) {
  const lake = 4.25-Math.hypot(x+12,z-54);
  const river = Math.min(z-54, 72-z, 1.4-abs(x+12-Math.sin((z-54)*.58)));
  return Math.max(lake,river);
}
export function southGround(x,z) {
  const rise = 3*fade((-x-4)/12)*fade((49-z)/6);
  // Cut a steep approach under the ridge ladder, leaving the pass level.
  const cut = fade((z-41.25)/2.75)*fade((48-z)/4)*fade((2-Math.abs(x+16))/1.25);
  return southY + rise*(1-.77*cut);
}
export function southRoad(x,z) {
  return (abs(z-50)<1.3 && x>=-5 && x<=35) ||
    (abs(z-40)<1.1 && x>=-18 && x<=2) ||
    (x>=-5 && x<=18 && [42,58,66].some(row=>abs(z-row)<1)) ||
    (z>=35 && z<=72 && (abs(x-2)<1 || abs(x-10)<1));
}
export function southLand(x,z) {
  return edge(x,z)<19.95 || (x>=19 && x<=31 && abs(z-50)<1.1) ||
    (x>=27 && x<=37 && abs(z-50)<9);
}
export function southCarBlocked(x,z) {
  return !southLand(x,z) || depth(x,z)>-.2 ||
    districts.some(([a,b])=>abs(x-a)<2.25 && abs(z-b)<1.85) ||
    (x< -5 && abs(z-40)>1 && z<48) || (z>71 && x>4 && x<9);
}

const finds = [[-12,54],[-17,37],[35,57],[16,68]];
const stations = [[3.3,51.9,'Airport',31,51],[31,51,'Harbor',9,71],[9,71,'Downtown',3.3,51.9]];
const climb = [-16,44], rail = [-3,69];
const near = (x,z,a,b,d=.72) => (x-a)**2+(z-b)**2 < d*d;

export function createSouthState(storage) {
  const key='nexora.meridian.v1';
  let mask=0, upper=null, diving=false, seated=false, message='', until=0;
  try { mask=Number(JSON.parse(storage.getItem(key))?.mask)&15; } catch {}
  const open=new Set();
  function room(x,z) {
    return districts.find(([a,b])=>abs(x-a)<2.2 && abs(z-b)<1.8);
  }
  function blocked(x,z) {
    if (!southLand(x,z)) return true;
    if (upper) return abs(x-upper[0])>1.88 || abs(z-upper[1])>1.47;
    if (abs(x+16)<.52 && z>41.65 && z<43.65) return true;
    if (abs(x+3)<1.3 && abs(z-69)<.1) return true;
    if (x< -5 && x> -19 && z<47) {
      if (x>=-15 && x<=-9 && abs(z-40)>1 && abs(z-40)<2.1) return true;
      if (abs(x+17)<2 && abs(z-36)<1.8 && (abs(x+17)>1.45 || z<34.85)) return true;
      if (abs(x+12)<2.3 && abs(z-47)<.35) return true;
    }
    if(abs(x+12)<1.22 && z>=47 && z<49.22) return true;
    const site=room(x,z);
    if (!site) return false;
    const dx=x-site[0], dz=z-site[1];
    return abs(dx)>1.9 || dz< -1.49 || (dz>1.49 && (!open.has(site) || abs(dx)>.42)) ||
      (dx<-.65 && dz<-.65) || (dx>1.05 && dz<-.95);
  }
  function action(x,z) {
    if (upper) return near(x,z,upper[0]+1.3,upper[1]-1,.85) ?
      {label:'Lift to lobby',run(){upper=null;}} : null;
    const wet=depth(x,z);
    for(const [i,[a,b]] of finds.entries()) {
      if (!(mask & (1<<i)) && near(x,z,a,b) && (i!==0 || diving)) return {
        label:'Recover survey chip', run(){
          mask|=1<<i;
          try { storage.setItem(key, JSON.stringify({mask})); } catch { return 'Chip recovered · session only'; }
          return 'Survey chips · '+mask.toString(2).replaceAll('0','').length+'/4';
        }
      };
    }
    if (wet>.2) return {label:diving?'Surface':'Dive',run(){ diving=!diving; }};
    for (const [a,b,name,tx,tz] of stations) if(near(x,z,a,b,.95))
      return {label:'Shuttle → '+name,travel:[tx,tz]};
    if(near(x,z,...climb) || near(x,z,-16,41.25))
      return {label:'Climb ridge ladder',motion:'climb',travel:[-16,z>43?41.25:44]};
    if(abs(x-rail[0])<1.2 && abs(z-rail[1])<.65)
      return {label:'Vault rail',motion:'vault',travel:[x,z<69?69.5:68.5]};
    for(const site of districts) {
      const [a,b,,name,type]=site;
      if(near(x,z,a,b+1.65,.9)) {
        if(open.has(site) && abs(z-b-1.65)<.24) return null;
        return {label:(open.has(site)?'Close · ':'Open · ')+name,run(){
          if (open.has(site)) open.delete(site); else open.add(site);
        }};
      }
      if(abs(x-a)>1.9 || abs(z-b)>1.49) continue;
      if(near(x,z,a+1.28,b+.05,.66)) return {label:seated?'Stand':'Sit',run(){seated=!seated;}};
      if(near(x,z,a+1.3,b-1,.78)) return {label:'Lift to terrace',run(){upper=site;}};
      if(near(x,z,a-1,b-.65,1.12)) {
        if(['cafe','shop','hotel'].includes(type)) return {label:'Buy coffee',purchase:'coffee'};
        return {label:'Read · '+name,run(){return {
          hospital:'Recovery ward · Fresh water at the basin is safe for diving.',
          police:'Missing survey team · Look for four amber chips.',
          airport:'Flight recorder last seen south of the runway.',
          villa:'Gardener’s note · Check behind the villas.',
          industry:'Salvage log · A surveyor took shelter in the north cave.'
        }[type] || 'City guide · Follow the blue signs to the next shuttle.';}};
      }
    }
    return null;
  }
  return {
    open,blocked,action,room,
    get mask(){return mask;},get upper(){return upper;},get seated(){return seated;},
    get diving(){return diving;},
    reset(){upper=null;diving=seated=false;message='';},
    inform(text){message=text;until=performance.now()+3000;},
    get notice(){return performance.now()<until?message:'';},
    movement(x,z,moving){
      if(moving) seated=false;
      if(depth(x,z)<=.2) diving=false;
    },
    ground(x,z){
      if(upper) return southY+upper[2]*1.35;
      return southGround(x,z)-Math.min(1,Math.max(0,depth(x,z))*2)*(diving?1.35:.32);
    }
  };
}

// One instance buffer per material and shape within each independently culled sector.
export function createSouth(scene,state,compact=false) {
  const root=new T.Group();
  root.name='Meridian';
  root.position.y=southY;
  scene.add(root);
  const assets=new Set();
  const own=item=>{assets.add(item);return item;};
  const box=own(new T.BoxGeometry()), rock=own(new T.DodecahedronGeometry(1,1));
  const cone=own(new T.ConeGeometry(.5,1,9));
  const surface=options=>own(new T.MeshStandardMaterial(options));
  // Repeatable fine grain also breaks up specular highlights after rain.
  const size=compact?64:128;
  const pixels=new Uint8Array(size*size*4);
  for(let i=0;i<pixels.length;i+=4){
    const v=183+Math.floor(72*Math.abs(Math.sin(i*.11475)*Math.cos(i*i*.0453)));
    pixels.set([v,v,v,255],i);
  }
  const grain=own(new T.DataTexture(pixels,size,size));
  grain.wrapS=grain.wrapT=T.RepeatWrapping;
  grain.repeat.set(3,3);
  grain.magFilter=T.LinearFilter;
  grain.minFilter=T.LinearMipmapLinearFilter;
  grain.generateMipmaps=true;
  grain.needsUpdate=true;
  const lawn=own(grain.clone());
  lawn.repeat.set(24,24);
  const solid=surface({roughness:.78,map:grain}), road=surface({roughness:.84,map:grain,roughnessMap:grain});
  const glass=surface({roughness:.13,metalness:.64});
  const neon=surface({emissive:0xffcd88,emissiveMap:grain,emissiveIntensity:.5});
  const water=surface({color:0x36c8d2,transparent:true,opacity:.55,depthWrite:false,
    roughness:.12,metalness:.23,side:T.DoubleSide});
  const wood=0xa2653c, ivory=0xf2e8d2, ink=0x203249, asphalt=0x354054;
  const green=0x357957, gold=0xffbe56;
  const dummy=new T.Object3D(), tint=new T.Color();
  function sector(name) {
    const group=new T.Group();
    group.name=name;
    root.add(group);
    const batches=new Map();
    function put(x,y,z,w,h,d,color,mat=solid,geo=box,angle=0,roll=0){
      const id=geo.id+':'+mat.id;
      if(!batches.has(id)) batches.set(id,{geo,mat,items:[]});
      dummy.position.set(x,y,z);
      dummy.scale.set(w,h,d);
      dummy.rotation.set(0,angle,roll);
      dummy.updateMatrix();
      batches.get(id).items.push([dummy.matrix.clone(),color]);
    }
    function finish(){
      for(const {geo,mat,items} of batches.values()){
        const mesh=own(new T.InstancedMesh(geo,mat,items.length));
        items.forEach(([matrix,color],i)=>{
          mesh.setMatrixAt(i,matrix);
          mesh.setColorAt(i,tint.setHex(color));
        });
        mesh.receiveShadow=true;
        mesh.computeBoundingSphere();
        group.add(mesh);
      }
      batches.clear();
      return group;
    }
    return {put,finish};
  }
  function mesh(geo,mat,x,y,z){
    const object=new T.Mesh(geo,mat);
    object.position.set(x,y,z);
    root.add(object);
    return object;
  }
  // A continuous grid forms the riverbed, sandy coast and graded mountain road.
  const grid=own(new T.PlaneGeometry(46,46,compact?92:184,compact?92:184).rotateX(-Math.PI/2));
  const pos=grid.attributes.position;
  const colors=new T.BufferAttribute(new Float32Array(pos.count*3),3);
  const lake=own(new T.PlaneGeometry(9,23,36,92).rotateX(-Math.PI/2).translate(-12,0,60.5));
  const indices=[];
  for(let i=0;i<pos.count;i++){
    const x=pos.getX(i),z=pos.getZ(i)+54,e=edge(x,z),wet=depth(x,z);
    let y=southGround(x,z)-southY;
    if(wet>0) y-=Math.min(wet*2.4,2.1);
    if(e>20) y-=14*fade((e-20)/3);
    pos.setXYZ(i,x,y,z);
    tint.setHex(e>17.5 || wet>-.4?0xe3bd82:x< -5 && z<49?0x658055:0x78a468);
    tint.multiplyScalar(.93+.07*Math.cos(x*7+z*19));
    colors.setXYZ(i,tint.r,tint.g,tint.b);
  }
  grid.setAttribute('color',colors);
  grid.computeVertexNormals();
  mesh(grid,surface({vertexColors:true,map:lawn}),0,0,0).receiveShadow=true;
  for(let row=0;row<92;row++) for(let col=0;col<36;col++){
    const x=-16.5+col*.25,z=49+row*.25;
    if(depth(x+.125,z+.125)<=0) continue;
    const i=row*37+col;
    indices.push(i,i+37,i+1,i+1,i+37,i+38);
  }
  lake.setIndex(indices);
  lake.name='Glasswater';
  const surfaceWater=mesh(lake,water,0,.016,0);
  let reflection;
  function reflectLake(){
    reflection=own(new Reflector(lake,{textureWidth:384,textureHeight:384,color:0x397e8e,clipBias:.003}));
    // The contour is already in XZ. Reflector expects XY vertices facing +Z.
    reflection.geometry=own(lake.clone().rotateX(Math.PI/2));
    reflection.rotation.x=-Math.PI/2;
    reflection.position.y=.008;
    root.add(reflection);
  }
  const civil=sector('Roads and waterfront'), add=civil.put;
  add(32,-8,50,10.3,16,18.3,0xab9b83);
  add(34,.01,50,2.6,.022,17,asphalt,road);
  for(let z=42;z<59;z++) add(34,.027,z,.06,.01,.52,ivory);
  for(const z of [42,58,66]) add(6.5,.008,z,23,.02,2,asphalt,road);
  for(const x of [2,10]) add(x,.009,53.5,2,.022,37,asphalt,road);
  add(15,.012,50,40,.022,2.6,asphalt,road);
  for(let x=-4;x<33;x+=1) add(x,.027,50,.52,.008,.045,gold);
  for(let x=-18;x<2;x+=.25){
    const left=southGround(x,40),right=southGround(x+.25,40);
    add(x+.125,(left+right)/2-southY+.012,40,Math.hypot(.25,right-left)+.003,.024,2.2,asphalt,road,box,0,Math.atan2(right-left,.25));
  }
  for(const x of [2,10]) for(const z of [42,50,58,66]){
    for(let i=-3;i<=3;i++) add(x+i*.24,.032,z+1.48,.13,.01,.58,ivory);
    add(x+1.22,.67,z+1.35,.07,1.34,.07,ink);
    add(x+1.22,1.3,z+1.35,.2,.42,.16,ink);
  }
  const signals=own(new T.InstancedMesh(box,surface({emissive:0xffffff,emissiveIntensity:.25}),8));
  let n=0;
  for(const x of [2,10]) for(const z of [42,50,58,66]){
    signals.setMatrixAt(n,new T.Matrix4().makeScale(.135,.135,.17).setPosition(x+1.22,1.3,z+1.35));
    signals.setColorAt(n++,tint.setHex(0x33ff99));
  }
  root.add(signals);
  for(const z of [48.77,51.23]){
    add(23.5,.18,z,7,.3,.1,ivory);
    for(const x of [21,26]) {
      add(x,-2,z,.32,11,.3,ink);
      for(let i=1;i<6;i++) add(x+i*.4*(x===21?1:-1),1.65-i*.25,z,.036,3.3-i*.5,.036,ivory);
    }
  }
  add(23.5,-.18,50,7,.36,2.6,ink);
  add(4,.002,52,3,.01,1.6,asphalt,road);
  for(let i=0;i<5;i++) add(2.5+i*.75,.014,52,.035,.01,1.5,ivory);
  for(const [x,z] of stations){
    add(x,.55,z-.48,.06,1.1,.06,ink);
    add(x,1.07,z-.48,.47,.4,.07,0x168fee);
    add(x,1.07,z-.43,.25,.15,.04,ivory,neon);
  }
  // Terminal apron and parked aircraft.
  add(31,.44,54,.69,.58,3.8,ivory,solid,rock);
  add(31,.44,54,4.4,.11,.78,ivory);
  add(31,.79,55.4,.14,.86,.6,0xf57147);
  add(31,.64,52.84,.48,.17,.6,ink,glass);
  for(let i=0;i<26;i++) add(7,.018,71+i*.21,2,.05,.19,wood);
  for(const x of [4.4,9.6]){
    add(x,-.08,73,1.24,.48,3.8,ivory,solid,rock);
    add(x,1,73,.055,2.1,.055,ink);
    add(x+.25,1.1,73,.5,1.33,.06,0xe4964a);
  }
  add(-3,.15,69,2.6,.3,.12,wood);
  for(const x of [32.45,35.55]) add(x,1,44.8,.14,2,.14,0xf64925);
  add(34,2,44.8,3.25,.32,.17,ink);
  for(let i=0;i<16;i++) for(let j=0;j<2;j++)
    add(32.5+i*.2,.055,44.7+j*.2,.2,.02,.2,(i+j)%2?ivory:ink);
  const infrastructure=civil.finish();
  const wild=sector('Highlands'), hill=wild.put;
  for(let i=0;i<32;i++){
    const x=-14.6+i%6,z=(i%2?42:38)+(i%3-1)*.17;
    const y=southGround(x,z)-southY;
    hill(x,y+1.4,z,1,1.7+i%5*.24,.86,0x626869,solid,rock);
    if(i<6) hill(x,y+3.18,40,1.35,1.04,2.45,0x777b78,solid,rock);
  }
  for(const side of [-1,1]) hill(-17+side*1.77,3.85,36,.63,1.9,3.55,0x564956);
  hill(-17,3.85,34.6,3.6,1.9,.47,0x564956);
  hill(-17,5.2,36,2.55,.76,2.5,0x736666,solid,rock);
  for(let i=0;i<=12;i++){
    const z=44-i*2.75/12;
    hill(-16,southGround(-16,z)-southY+.065,z,.86,.055,.08,wood);
  }

  for(let i=0;i<9;i++) hill(-14+i*.5,.97,47,.58,2.1,.69,0x606465);
  hill(-12,1.05,48,2.35,2.1,2.25,0x607266);
  const fall=mesh(box,water,-12,1.05,49.23);
  fall.scale.set(2.38,2.14,.25);
  const spray=own(new T.InstancedMesh(rock,neon,compact?28:65));
  root.add(spray);
  for(let i=0;i<48;i++){
    const a=i*2.4,r=2+(i%9)*.18;
    hill(-12+r*Math.cos(a),-1.92,54+r*Math.sin(a),.12,.24+i%4*.13,.13,i%2?0xed7654:0x15998e,solid,cone);
  }
  const mountains=wild.finish();
  const doors=new Map(), signs=[];
  const facades=sector('Skyline');
  for(const [x,z,levels,,kind] of districts) {
    const wall=['house','villa','cafe'].includes(kind)?0xe2b984:kind==='industry'?0x976759:ivory;
    const roof=levels*1.35;
    const put=facades.put;
    put(x,roof-.075,z,4.28,.15,3.66,wall);
    if(levels>1) {
      put(x,(roof+1.3)/2,z,4,roof-1.3,3.24,0x406677,glass);
      for(let i=1;i<levels;i++) {
        put(x,i*1.35,z,4.16,.18,3.48,wall);
        for(let j=-2;j<=2;j++) put(x+j*.78,i*1.35+.68,z,.055,1.2,3.3,ink);
      }
    }
    put(x,.67,z-1.62,4.16,1.34,.16,wall);
    for(const s of [-1,1]){
      put(x+s*2.02,.67,z,.15,1.34,3.36,wall);
      put(x+s*1.31,.62,z+1.63,1.5,1.24,.09,0x284c62,glass);
      put(x+s*1.31,.18,z+1.7,1.5,.36,.14,wall);
    }
    put(x,1.17,z+1.76,4.2,.17,.52,kind==='hospital'?0xde4040:ink);
    put(x,1.06,z+1.98,4.15,.024,.035,gold,neon);
    put(x,roof+.09,z-1.55,4,.18,.12,wall);
    put(x+1.3,roof+.025,z-1,.83,.04,.75,ink);
    put(x+1.3,roof+.057,z-1,.67,.03,.58,gold,neon);
    put(x-1,.22,z-1.06,1.42,.44,.7,wood);
    put(x+1.38,.1,z+.05,.56,.2,.5,wood);
    put(x+1.61,.28,z+.05,.09,.36,.52,wood);
    put(x+1.32,.56,z-1.51,.86,1.12,.09,0x728792,glass);
    put(x+1.32,.96,z-1.44,.27,.06,.03,gold,neon);
    if(kind==='industry') for(let i=0;i<3;i++) put(x+i-1,roof+.92,z,.32,1.85,.32,0xa34e38);
    if(kind==='hospital'){
      put(x,roof+.42,z,.23,.84,.14,0xe8413b);
      put(x,roof+.42,z,.8,.23,.14,0xe8413b);
    }
    if(kind==='house') put(x,roof+.18,z-1.45,4,.38,.22,0xb3573e);
  }
  facades.finish();
  const panelMat=surface({color:0x5697ad,metalness:.5,roughness:.2});
  for(const site of districts){
    const door=mesh(box,panelMat,site[0],.55,site[1]+1.66);
    door.scale.set(1.1,1.1,.09);
    doors.set(site,door);
  }
  // Load one neighborhood at a time. Keep buffers for repeat visits.
  const zones=[38,46,54,62,69].map(z=>({x:6,z}));
  zones.push({x:31,z:48},{x:-12,z:56});
  function loadZone(zone){
    const chunk=sector('Detail '+zone.z), put=chunk.put;
    if(zone.x===-12){
      for(let i=0;i<(compact?170:420);i++){
        const x=-19+((i*7.319)%13.6),z=43+((i*13.113)%29);
        if(depth(x,z)>-.8 || near(x,z,-7,54,1.4) || near(x,z,-16,44,1.25) || edge(x,z)>18.6 || abs(z-47)<.6) continue;
        const h=.65+(i%13)*.088,y=southGround(x,z)-southY;
        put(x,y+h*.3,z,.078,h*.65,.078,wood);
        put(x,y+h*.8,z,h*.58,h,h*.58,i%2?green:0x195a50,solid,cone);
        put(x,y+h*1.14,z,h*.38,h*.8,h*.38,0x4e915f,solid,cone);
      }
    }
    for(const [x,z,floors] of districts){
      if(abs(z-zone.z)>1.6 || abs(x-zone.x)>9) continue;
      for(let i=1;i<floors;i++) for(let j=-2;j<=2;j++){
        if((i+j+z)%3) put(x+j*.78+.18,i*1.35+.6,z+1.63,.24,.56,.02,0xffca78,neon);
      }
      for(const s of [-1,1]){
        put(x+s*1.78,.18,z+1.96,.38,.36,.38,wood);
        put(x+s*1.78,.47,z+1.96,.25,.25,.25,green,solid,rock);
        put(x+s*1.74,.63,z+1.7,.04,.88,.055,ivory);
      }
      put(x-1,.53,z-1,.35,.22,.08,ink);
      put(x-1,.53,z-.95,.31,.16,.02,0x57cfe8,neon);
    }
    zone.group=chunk.finish();

  }
  if(typeof document!=='undefined'){
    const labels=[[34,2.38,44.8,'MERIDIAN GT • RACE'],...districts.map(([x,z,,title])=>[x,1.38,z+2.03,title]),
      [4,1.47,51.5,'AIRPORT  →'],[9,1.47,71,'CITY  →'],[31,1.47,50.5,'HARBOR  →'],[-5,1.45,39,'RIDGE  ←']];
    const sheet=document.createElement('canvas');
    sheet.width=1024;sheet.height=1024;
    const ctx=sheet.getContext('2d');
    ctx.fillStyle='#122738';ctx.fillRect(0,0,1024,1024);
    ctx.fillStyle='#fff4cb';ctx.font='bold 36px sans-serif';ctx.textAlign='center';
    labels.forEach(([,,,title],i)=>ctx.fillText(title,256+512*(i%2),46+64*Math.floor(i/2),490));
    const texture=own(new T.CanvasTexture(sheet));
    texture.colorSpace=T.SRGBColorSpace;
    const mat=own(new T.MeshBasicMaterial({map:texture}));
    labels.forEach(([x,y,z],i)=>{
      const plane=own(new T.PlaneGeometry(2.75,.344));
      const uv=plane.attributes.uv;
      for(let j=0;j<4;j++) uv.setXY(j,(uv.getX(j)+i%2)/2,1-(Math.floor(i/2)+1-uv.getY(j))/16);
      signs.push(mesh(plane,mat,x,y,z));
    });
  }
  const chips=finds.map(([x,z],i)=>mesh(own(new T.OctahedronGeometry(.135)),neon,x,i===0?-1.42:southGround(x,z)-southY+.31,z));
  const gulls=own(new T.InstancedMesh(box,solid,compact?8:18));
  const fish=own(new T.InstancedMesh(rock,solid,compact?6:14));
  for(let i=0;i<fish.count;i++) fish.setColorAt(i,tint.setHex(i%2?0xff8147:0x58d7ce));
  root.add(gulls,fish);
  const drops=compact?280:950;
  const mist=own(new T.BufferGeometry());
  const particles=new T.BufferAttribute(Float32Array.from({length:drops*3},()=>Math.random()*16-8),3);
  mist.setAttribute('position',particles);
  const rain=new T.Points(mist,own(new T.PointsMaterial({color:0xbaddec,size:.028})));
  const flash=new T.DirectionalLight(0xc0daff,0);
  flash.position.set(5,12,3);
  root.add(rain,flash);
  const cloud=sector('Coastal mist');
  for(let i=0;i<14;i++) cloud.put(Math.sin(i*4)*18,12+i%3,38+i*2.3,4,1.2,2.9,0xc3cdd2,solid,rock);
  const clouds=cloud.finish();
  const tintSeason=[0xffffff,0xeeffbb,0xffbb87,0xc5daf4].map(c=>new T.Color(c));
  let phase=-1,level=compact?1:2,storm=false;
  const interior=sector('Interiors');
  for(const [a,b] of districts){
    interior.put(a,.016,b,3.96,.025,3.2,0xbfa47b);
    for(let i=0;i<10;i++) interior.put(a,.032,b-1.45+i*.31,3.94,.008,.013,0x947353);
    interior.put(a,1.11,b,.84,.035,.41,ivory,neon);
    interior.put(a+1.38,.245,b+.05,.5,.07,.46,0x076963);
    interior.put(a-.95,.22,b-.68,1.33,.1,.025,0xb47844);
  }
  const furniture=interior.finish();
  return {
    setQuality(next){level=next;},
    get lightning(){return storm;},
    update(t,camera,night){
      const {x,y,z}=camera.position;
      root.visible=z>10 && z<102 && abs(x)<67 && y<45;
      storm=false;
      flash.intensity=0;
      if(!root.visible) return;
      let loaded=false;
      for(const zone of zones){
        const distance=(x-zone.x)**2+(z-zone.z)**2;
        const nearZone=distance<(level<2?16:24)**2;
        if(nearZone && !zone.group && !loaded){loadZone(zone);loaded=true;}
        if(zone.group) zone.group.visible=nearZone;
      }
      for(const sign of signs) sign.visible=near(x,z,sign.position.x,sign.position.z,16);
      for(const [site,door] of doors){
        door.visible=near(x,z,site[0],site[1],26);
        door.position.x=site[0]+(state.open.has(site)?1.14:0);
      }
      chips.forEach((chip,i)=>{chip.visible=!(state.mask&(1<<i));chip.rotation.y=t*2;});
      const signal=Math.floor(t/7)%2;
      if(phase!==signal){
        phase=signal;
        for(let i=0;i<8;i++) signals.setColorAt(i,tint.setHex((signal+i)%2?0xd92017:0x12d94f));
        signals.instanceColor.needsUpdate=true;
      }
      neon.emissiveIntensity=.28+night*1.25;
      surfaceWater.position.y=.016+.009*Math.sin(t*1.9);
      const wet=fade((Math.sin(t*.05)+.2)*.95);
      clouds.position.x=Math.sin(t*.033)*7;
      clouds.visible=level>0;
      road.roughness=.88-wet*.74;
      storm=wet>.88 && t%17<.32 && z>29;
      flash.intensity=storm ? 1.45*Math.sin(Math.PI*(t%17)/.32):0;
      const indoors=state.room(x,z) && !state.upper && y<southY+1.35;
      const submerged=depth(x,z)>0 && y<southY;
      // A closed room occludes the distant sectors. Keep the shell and door rendered.
      const sealed=indoors && !state.open.has(state.room(x,z));
      infrastructure.visible=mountains.visible=signals.visible=!sealed && !submerged;
      clouds.visible=clouds.visible && !sealed && !submerged;
      furniture.visible=!submerged && (indoors || x>-6 && z>32 && z<75);
      spray.visible=!sealed && near(x,z,-12,49,14);
      if(spray.visible){
        for(let i=0;i<spray.count;i++){
          const p=(t*1.17+i*.171)%1;
          dummy.position.set(-13.12+(i%17)*.139,2.12*(1-p*p),49.39+p*.52);
          dummy.rotation.set(0,0,0);
          dummy.scale.set(.032,.03+.15*p,.034);
          dummy.updateMatrix();
          spray.setMatrixAt(i,dummy.matrix);
        }
        spray.instanceMatrix.needsUpdate=true;
        spray.frustumCulled=false;
      }
      const mirror=!compact && level===3 && !indoors && !submerged && y>southY+.15 && near(x,z,-12,54,10);
      if(mirror && !reflection) reflectLake();
      if(reflection) reflection.visible=mirror;
      if(submerged){scene.fog.color.setHex(0x14697e);scene.fog.density=.33;}
      else if(z>29 && !indoors) scene.fog.density+=wet*.027;
      rain.visible=wet>.15 && z>29 && !indoors && !submerged;
      if(rain.visible){
        rain.position.copy(camera.position).sub(root.position);
        mist.setDrawRange(0,Math.floor(drops*wet*(level===0?.5:1)));
        for(let i=0;i<mist.drawRange.count;i++) particles.setY(i,8-((t*8+i*.719)%16));
        particles.needsUpdate=true;
      }
      const forest=zones.at(-1).group;
      if(forest?.visible){
        const season=t/180%4, i=Math.floor(season);
        for(const batch of forest.children) if(batch.geometry===cone){
          batch.position.x=.036*Math.sin(t*2.6);
          if(batch.material===solid) batch.material=own(solid.clone());
          batch.material.color.copy(tintSeason[i]).lerp(tintSeason[(i+1)%4],season-i);
        }
      }
      fish.visible=near(x,z,-12,54,10);
      gulls.visible=level>0 && !sealed && !submerged && near(x,z,6,70,level===1?19:32);
      for(const flock of [gulls,fish]){
        if(!flock.visible) continue;
        for(let i=0;i<flock.count;i++){
          if(flock===fish){
            const a=t*.63+i*2.4,r=1.2+i%5*.37;
            dummy.position.set(-12+r*Math.sin(a),-.6-i%4*.21,54+r*Math.cos(a));
            dummy.rotation.set(0,a,0);dummy.scale.set(.17,.055,.049);
          } else {
            const j=i>>1,a=t*.28+j*2.3,s=i%2?1:-1;
            dummy.position.set(6+7*Math.cos(a)+s*.16,3+j*.22,70+3*Math.sin(a));
            dummy.rotation.set(0,0,s*.48*Math.sin(t*5+j));dummy.scale.set(.34,.035,.082);
          }
          dummy.updateMatrix();flock.setMatrixAt(i,dummy.matrix);
        }
        flock.instanceMatrix.needsUpdate=true;
        flock.frustumCulled=false;
      }
    },
    dispose(){root.removeFromParent();assets.forEach(a=>a.dispose());}
  };
}
