import * as T from 'three';
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js';

const V=T.Vector3, clamp=T.MathUtils.clamp;
const curve=new T.CatmullRomCurve3([[0,0],[0,-55],[-40,-135],[-155,-190],[-245,-140],[-260,-45],[-170,40],[-185,145],[-115,212],[-24,165],[0,75]].map(([x,z])=>new V(x,0,z)),true);
curve.arcLengthDivisions=2000;
export const lengthGT=curve.getLength();
function pose(d,x=0){
  const u=T.MathUtils.euclideanModulo(d,lengthGT)/lengthGT;
  const p=curve.getPointAt(u), t=curve.getTangentAt(u);
  p.x-=t.z*x;p.z+=t.x*x;
  return {p,t,yaw:Math.atan2(-t.x,-t.z)};
}
const names='A. Lindberg,J. Moreno,K. Sato,M. Rossi,I. Silva,D. Kim,R. Rao,E. Voss,J. Park,F. Costa,L. Bell,T. Lane,H. Khan,Y. Chen,N. Ford'.split(',');
// Road speeds at 8000 rpm. Separate shift thresholds prevent gear hunting.
const redline=[0,66,110,157,208,266,325];
export function updateMeter(g,dt){
  const speed=g.me.v*3.6;
  let gear=g.gear;
  if(speed<.5)gear=0;
  else{
    gear=Math.max(gear,1);
    while(gear<6 && speed>=redline[gear]*.96)gear++;
    while(gear>1 && speed<redline[gear-1]*.81)gear--;
  }
  g.gear=gear;
  const target=gear?clamp(8000*speed/redline[gear],850,8000):850;
  g.rpm+=(target-g.rpm)*(-Math.expm1(-dt*12));
  g.kmh=Math.round(speed);
}
export function grid(){
  const me={name:'PLAYER (YOU)',d:0,x:-2.6,v:0};
  const cars=names.map((name,i)=>({name,d:(11-i-(i>=11?1:0))*5.7,x:(i+(i>=11?1:0))%2?-2.6:2.6,v:0,i}));
  return {me,cars,order:[...cars,me].sort((a,b)=>b.d-a.d),time:0,gear:0,rpm:850,kmh:0,boost:1,side:0,points:0};
}
export function advance(g,dt,gas,brake,steer,boost){
  if(g.done)return;
  const m=g.me;
  g.time+=dt;
  const draft=g.cars.some(c=>c.d-m.d>4 && c.d-m.d<25 && Math.abs(c.x-m.x)<1.7);
  g.drs=boost && g.boost>0 && m.v>18 && gas;
  g.boost=clamp(g.boost+dt*(g.drs?-.24:draft?.17:.032),0,1);
  g.draft=draft && m.v>15;
  if(g.draft)g.points+=dt*100;
  const bend=Math.sin(pose(m.d+10).yaw-pose(m.d).yaw)/10;
  g.side+=((steer*Math.min(m.v,4+m.v*.14)+clamp(bend*m.v*m.v*.12,-10,10))-g.side)*Math.min(1,dt*6);
  m.x+=dt*g.side;
  m.v=clamp(m.v+dt*((gas?13:-3)+(g.drs?10:0)+(g.draft?2:0)-m.v*m.v*.0025-(brake?30:0)-(Math.abs(m.x)>7.4?10:0)),0,89);
  if(Math.abs(m.x)>9.4){m.x=Math.sign(m.x)*9.39;m.v*=.74;g.side*=-.4}
  for(const c of g.cars){
    const target=62-c.i*.94+3*Math.sin(c.d*.024+c.i);
    c.v=Math.min(target,c.v+dt*(11.7-c.i*.22));
    c.d+=c.v*dt;
    c.x=(Math.sign(c.x))*(2.6+.82*Math.sin(c.d*.017+c.i));
    const gap=T.MathUtils.euclideanModulo(c.d-m.d+lengthGT/2,lengthGT)-lengthGT/2;
    if(Math.abs(gap)<4.4 && Math.abs(c.x-m.x)<2.05){
      if(gap>3.25 && m.v>c.v)m.v=Math.max(0,c.v-2);
      else m.x=c.x+(m.x>c.x?2.07:-2.07);
    }
  }
  m.d+=m.v*dt;
  updateMeter(g,dt);
  g.order.sort((a,b)=>b.d-a.d);
  g.done=m.d>=3*lengthGT;
}

function artwork(w,h,draw){
  const canvas=document.createElement('canvas');canvas.width=w;canvas.height=h;
  draw(canvas.getContext('2d'),w,h);
  const map=new T.CanvasTexture(canvas);map.colorSpace=T.SRGBColorSpace;
  map.wrapS=map.wrapT=T.RepeatWrapping;map.anisotropy=4;
  return map;
}
function batch(parent){
  const parts=[];
  function add(geo,color,x=0,y=0,z=0,rx=0,ry=0,rz=0){
    const b=geo.index?geo.toNonIndexed():geo;
    b.deleteAttribute('uv');b.rotateX(rx);b.rotateY(ry);b.rotateZ(rz);b.translate(x,y,z);
    const c=new T.Color(color),values=new Float32Array(b.attributes.position.count*3);
    for(let i=0;i<values.length;i+=3)c.toArray(values,i);
    b.setAttribute('color',new T.BufferAttribute(values,3));parts.push(b);
  }
  function box(x,y,z,w,h,d,c,...rot){add(new T.BoxGeometry(w,h,d),c,x,y,z,...rot)}
  function finish(shiny=false){
    const mesh=new T.Mesh(mergeGeometries(parts),shiny?new T.MeshPhongMaterial({vertexColors:true,shininess:65,specular:0x666666,side:T.DoubleSide}):new T.MeshLambertMaterial({vertexColors:true,side:T.DoubleSide}));
    parent.add(mesh);parts.length=0;return mesh;
  }
  return {add,box,finish};
}
function vehicle(paint,hero,shadow,environment){
  const car=new T.Group(),trim=batch(car),body=batch(car),black=0x111621,glass=0x223649;
  const {add,finish}=trim;
  function box(x,y,z,w,h,d,color,...rot){
    (color===paint?body:trim).box(x,y,z,w,h,d,color,...rot);
  }
  function loft(rows,color){
    const vertices=[],indices=[],steps=hero?48:16;
    for(const [z,w,y,h] of rows){
      const start=vertices.length/3;
      for(let i=0;i<=steps;i++){
        const a=i*Math.PI/steps;
        vertices.push(w*Math.cos(a),y+h*Math.sin(a)**.48,z);
        if(start && i){
          const b=start+i,p=b-steps-1;
          indices.push(p-1,b,b-1,p-1,p,b);
        }
      }
    }
    const geo=new T.BufferGeometry();
    geo.setAttribute('position',new T.Float32BufferAttribute(vertices,3));
    geo.setIndex(indices);geo.computeVertexNormals();body.add(geo,color);
  }
  loft([[-2.29,.85,.16,.24],[-1.68,1,.15,.55],[-.75,.96,.16,.6],[.5,.98,.17,.59],[1.36,1.08,.17,.72],[2.14,1,.22,.58],[2.21,.94,.25,.41]],paint);
  loft([[-1.17,.86,.68,.01],[-.29,.71,.7,.53],[.48,.74,.71,.56],[1.56,.85,.75,.08]],glass);
  loft([[-.38,.58,1.14,.085],[.14,.64,1.14,.16],[.57,.6,1.15,.12]],paint);
  box(0,.46,2.12,1.94,.49,.15,paint);
  box(0,.5,2.21,1.84,.28,.035,black);
  box(0,.23,2.14,1.96,.2,.23,black);
  box(0,.43,2.24,.45,.115,.04,hero?0x20212a:0xaab2b6);
  if(hero){
    // Rounded splitter, front intake, rear diffuser and roof aerial.
    box(0,.17,-2.2,1.91,.065,.3,black);
    box(0,.29,-2.245,1.69,.22,.1,black);
    box(0,.32,-2.18,.94,.19,.27,0x080b10);
    box(0,.31,2.25,1.46,.04,.13,0x303740);
    box(0,.58,2.24,1.19,.105,.018,0x080b12);
    for(let i=-18;i<=18;i++)box(i*.031,.58,2.255,.008,.087,.008,0x303745,0,0,.4);
    add(new T.CylinderGeometry(.002,.007,.23,8),black,0,1.395,.4,.15);
    add(new T.CylinderGeometry(.044,.044,.02,16),0x83868a,0,.58,2.27,Math.PI/2);
  }
  box(0,1.13,1.99,2.23,.055,.32,black,.09);
  for(let j=-4;j<=4;j++)box(j*.18,.19,2.24,.035,.22,.22,black,.24);
  for(const s of [-1,1]){
    box(s*.59,.96,1.95,.055,.37,.17,black,-.28);
    box(s*1.1,1.15,2,.04,.15,.42,black);
    box(s*1.02,.22,0,.08,.11,2.4,black);
    if(hero){
      // Rear flying buttresses and recessed cooling slats follow the glass.
      const rail=new T.CatmullRomCurve3([[.54,1.21,.45],[.68,1.07,.87],[.81,.83,1.4],[.86,.77,1.85]].map(([x,y,z])=>new V(s*x,y,z)));
      add(new T.TubeGeometry(rail,20,.062,10),paint);
      for(let j=0;j<7;j++){
        const z=.64+j*.101;
        box(s*.422,1.242-(z-.48)*.388,z,.18,.028,.072,black,.39);
      }
      box(s*.59,.84,1.92,.115,.035,.27,0x232932,.12);
      box(s*.59,1.105,1.98,.082,.062,.27,0x353944);
      box(s*.96,.45,.1,.09,.24,.63,black,0,s*.13,.1*s);
      box(s*.7,.495,-1.99,.32,.084,.38,black,-.38,s*.12);
      for(let j=0;j<3;j++)box(s*.7,.5+j*.027,-2.115+j*.065,.256,.018,.036,0xe8f9ff,-.38);
      box(s*.38,.57,-1.94,.18,.03,.38,black,-.36);
      for(let j=0;j<4;j++)box(s*.74,.64+j*.014,-1.47+j*.07,.16,.02,.042,black,-.2);
      box(s*.88,.845,-.63,.28,.042,.055,black,0,s*.28);
      box(s*1.035,.875,-.52,.19,.067,.02,glass);
      add(new T.TorusGeometry(.084,.014,10,36),0xb6ac9a,s*.78,.32,2.308);
      add(new T.CylinderGeometry(.061,.061,.012,28),0x030407,s*.78,.32,2.307,Math.PI/2);
    }else box(s*.79,.99,.86,.11,.12,1.31,paint,.39);
    box(s*1.01,.87,-.64,.27,.12,.23,paint);
    for(const z of [-1.44,1.41]){
      for(const [r,w,c] of [[.366,.32,0x0e1015],[.265,.334,0x687078],[.222,.34,black],[.092,.36,0x919aa2]])
        add(new T.CylinderGeometry(r,r,w,hero?32:12),c,s*.93,.37,z,0,0,Math.PI/2);
      if(hero)for(let i=0;i<6;i++)box(s*1.105,.37,z,.015,.49,.029,0x737985,i*.524);
    }
    add(new T.CylinderGeometry(.085,.085,.13,12),0x81858c,s*.78,.32,2.23,Math.PI/2);
    add(new T.CylinderGeometry(.066,.066,.14,12),black,s*.78,.32,2.23,Math.PI/2);
    box(s*.65,.67,2.22,.62,.14,.05,black);
  }
  finish();
  const shell=body.finish(true);
  if(hero){
    const lamps=batch(car);
    for(let x=-1;x<=1;x++)for(let y=-1;y<=1;y++)lamps.box(x*.023,.43+y*.024,2.267,.015,.016,.014,0xff5b33);
    const light=lamps.finish();
    light.material.emissive.setHex(0xff2608);
    car.userData.brakeLight=light.material;
  }
  shell.material.envMap=environment;
  shell.material.combine=T.MixOperation;
  shell.material.reflectivity=hero?.15:.12;
  for(const s of [-1,1]){
    const path=new T.CatmullRomCurve3([[.29,.7,2.26],[.63,.63,2.26],[.9,.66,2.26],[.96,.78,2.15],[1,.77,1.94]].map(([x,y,z])=>new V(x*s,y,z)));
    car.add(new T.Mesh(new T.TubeGeometry(path,16,.025,6),new T.MeshBasicMaterial({color:0xff3721,toneMapped:false})));
  }
  const shade=new T.Mesh(new T.PlaneGeometry(3.7,6.3),new T.MeshBasicMaterial({map:shadow,transparent:true,depthWrite:false}));
  shade.rotation.x=-Math.PI/2;shade.position.set(-.15,.04,.38);car.add(shade);
  return car;
}

function track(scene){
  const sun=new T.DirectionalLight(0xffddab,2.2);
  sun.position.set(30,22,-55);
  scene.add(sun,new T.HemisphereLight(0xfff5eb,0xaaa3a1,1.74));
  scene.fog=new T.FogExp2(0xf4d6af,.0047);
  const sky=new T.Mesh(new T.SphereGeometry(660,48,24),new T.ShaderMaterial({
    side:T.BackSide,depthWrite:false,
    vertexShader:'varying vec3 v; void main(){v=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
    fragmentShader:`varying vec3 v;
    void main(){
      vec3 d=normalize(v);
      float r=distance(d,normalize(vec3(.08,.155,-1.)));
      vec3 sky=mix(vec3(1.45,1.06,.69),vec3(.27,.49,.79),smoothstep(0.,.58,d.y));
      gl_FragColor=vec4(sky+vec3(1.,.65,.26)*(.028/(r*r+.006)+8.*(1.-smoothstep(.012,.019,r))),1.);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }`
  }));scene.add(sky);
  function grain(grass){
    return artwork(512,512,(ctx,w,h)=>{
      const data=ctx.createImageData(w,h);
      for(let i=0;i<w*h;i++){
        const x=i%w, noise=(Math.random()-.5)*(grass?74:51);
        const a=grass?108:101-17*Math.sin(x*.047)**10;
        data.data.set([a+noise,a+noise+(grass?11:-3),a+noise-(grass?60:6),255],i*4);
      }
      ctx.putImageData(data,0,0);
      if(!grass)for(let j=0;j<55;j++){
        ctx.fillStyle='rgba(12,9,10,.046)';ctx.fillRect(Math.random()*512,0,Math.random()*10,512);
      }
    });
  }
  const field=new T.Mesh(new T.PlaneGeometry(1100,1100),new T.MeshLambertMaterial({map:grain(true)}));
  field.material.map.repeat.set(90,90);field.rotation.x=-Math.PI/2;field.position.y=-.03;scene.add(field);
  const asphalt=grain(false),kerb=artwork(16,64,c=>{c.fillStyle='#e73931';c.fillRect(0,0,16,64);c.fillStyle='#fff5da';c.fillRect(0,32,16,32)});
  const fence=artwork(64,64,c=>{c.strokeStyle='#383d41';c.lineWidth=4;c.moveTo(0,0);c.lineTo(64,64);c.moveTo(64,0);c.lineTo(0,64);c.stroke()});
  function strip(a,b,y,h,color,map,repeat=1){
    const pos=[],uv=[],idx=[],n=560;
    for(let i=0;i<=n;i++){
      for(const x of [a,b]){
        const p=pose(lengthGT*i/n,x).p;
        pos.push(p.x,x===a && a!==b?y:(a===b && pos.length%6===0?y:h),p.z);
      }
      uv.push(0,i*repeat/n, map===fence?9:1,i*repeat/n);
      const j=i*2;if(i<n)idx.push(j,j+1,j+2,j+2,j+1,j+3);
    }
    const geo=new T.BufferGeometry();
    geo.setAttribute('position',new T.Float32BufferAttribute(pos,3));geo.setAttribute('uv',new T.Float32BufferAttribute(uv,2));geo.setIndex(idx);geo.computeVertexNormals();
    scene.add(new T.Mesh(geo,new T.MeshLambertMaterial({color,map:map||null,side:T.DoubleSide,alphaTest:map===fence?.32:0})));
  }
  strip(-7,7,0,0,0xffffff,asphalt,90);
  const {box,finish}=batch(scene);
  for(const s of [-1,1]){
    strip(s*6.8,s*7,.012,.012,0xfff8de);
    strip(s*7,s*7.85,0,.066,0xffffff,kerb,240);
    strip(s*10.7,s*10.7,0,.81,0xeee9da,kerb,78);
    strip(s*10.8,s*10.8,.81,3.5,0xffffff,fence,3700);
    for(const h of [.85,2.9,3.5])strip(s*10.75,s*10.75,h,h+.045,0x686563);
    for(let i=0;i<lengthGT;i+=5){
      const {p}=pose(i,s*10.8);box(p.x,1.75,p.z,.078,3.5,.078,0x555659);
    }
  }
  for(let j=0;j<28;j++)for(let k=0;k<2;k++)box(j*.5-6.75,.014,-k*.5,.5,.015,.5,(j+k)%2?0xffffff:0x222222);
  finish();
  const board=artwork(1024,96,c=>{
    c.fillStyle='#242833';c.fillRect(0,0,1024,96);c.font='italic 800 62px Arial';c.fillStyle='#fff';c.fillText('MERIDIAN',47,70);
    c.fillStyle='#ffbd53';c.fillText('GT    ///    NEXORA',392,70);
  });
  for(const d of [78,lengthGT*.5]){
    const {p,yaw}=pose(d),group=new T.Group();group.position.copy(p);group.rotation.y=yaw;scene.add(group);
    const arch=batch(group);for(const s of [-1,1])arch.box(s*9,3,0,.35,6,.35,0x3b414c);arch.finish();
    const sign=new T.Mesh(new T.PlaneGeometry(19,1.78),new T.MeshBasicMaterial({map:board}));sign.position.y=6;group.add(sign);
  }
  for(const [d,s] of [[26,1],[102,-1],[410,1],[780,1]]){
    const {p,yaw}=pose(d,s*22),stand=new T.Group();stand.position.copy(p);stand.rotation.y=yaw;scene.add(stand);
    const b=batch(stand);
    for(let j=0;j<11;j++)b.box((j-5)*s,1+j*.31,0,1,2+j*.62,50,0x706b67);
    for(let j=-24;j<=24;j+=8)b.box(s*5,5,j,.22,11,.22,0x333841);
    b.box(0,10.3,0,14,.32,51,0x44454a,0,0,s*.09);b.finish();
    const fans=new T.InstancedMesh(new T.BoxGeometry(.46,.84,.46),new T.MeshLambertMaterial(),770);
    for(let i=0;i<770;i++){
      const row=i%11;
      fans.setMatrixAt(i,new T.Matrix4().makeTranslation((row-5)*s,2.36+row*.62+Math.random()*.22,Math.floor(i/11)*.7-24));
      fans.setColorAt(i,new T.Color([0x333645,0xa34f32,0xdab99a,0xededea,0x305478][Math.floor(Math.random()*5)]));
    }
    stand.add(fans);
  }
  const woods=new T.InstancedMesh(new T.IcosahedronGeometry(1,1),new T.MeshLambertMaterial(),950);
  for(let i=0;i<950;i++){
    const p=pose(Math.random()*lengthGT,39+Math.random()*80).p,h=4+Math.random()*11;
    woods.setMatrixAt(i,new T.Matrix4().makeScale(4,h,4).setPosition(p));woods.setColorAt(i,new T.Color().setHSL(.21,.36,.09+Math.random()*.14));
  }
  scene.add(woods);
  for(let i=0;i<35;i++){
    const hill=new T.Mesh(new T.IcosahedronGeometry(1,1),new T.MeshLambertMaterial({color:0x545443,flatShading:true}));
    hill.position.set(-120+430*Math.cos(i*1.8),-40,430*Math.sin(i*1.8));hill.scale.set(145,70+Math.random()*60,125);scene.add(hill);
  }
  return sky;
}

function clock(t){
  return String(Math.floor(t/60)).padStart(2,'0')+':'+(t%60).toFixed(3).padStart(6,'0');
}
export function startGT(renderer,bank,effects,leave){
  const scene=new T.Scene(),camera=new T.PerspectiveCamera(54,1,.1,850),sky=track(scene);
  const shadow=artwork(128,128,c=>{
    const gradient=c.createRadialGradient(64,64,15,64,64,64);gradient.addColorStop(0,'#100a09ee');gradient.addColorStop(1,'#100a0900');
    c.fillStyle=gradient;c.fillRect(0,0,128,128);
  });
  const environment=artwork(512,256,c=>{
    const horizon=c.createLinearGradient(0,0,0,256);
    for(const [y,color] of [[0,'#729ac0'],[.39,'#fff1d2'],[.46,'#fff'],[.48,'#314254'],[.53,'#0b1016'],[.56,'#c8b795'],[1,'#201e22']])horizon.addColorStop(y,color);
    c.fillStyle=horizon;c.fillRect(0,0,512,256);
    for(let i=0;i<45;i++){c.fillStyle='#1b222f';c.fillRect(i*12,110-Math.random()*18,8,30)}
  });
  environment.mapping=T.EquirectangularReflectionMapping;
  const colors=[0xc9c4be,0x201e23,0xd12919,0x43586f,0xe8ab39,0x181b1c,0x8e2621,0xe6ebee,0x28343d,0xf3edda,0xef651c,0x971639,0xc6ccec,0x157b78,0xf7b747,0x0951ac];
  const models=colors.map((color,i)=>vehicle(color,i===15,shadow,environment));scene.add(...models);
  const hud=document.createElement('section');hud.id='gt';
  hud.innerHTML=`<canvas></canvas><div class="gt-menu"><button data-action="pause">Pause</button><button data-action="retry">Restart</button><button data-action="exit">Exit</button></div>
    <div class="gt-pedals"><button data-key="ArrowLeft" aria-label="Steer left">◀</button><button data-key="ArrowRight" aria-label="Steer right">▶</button><i></i><button data-key="ShiftLeft">DRS</button><button data-key="ArrowDown">Brake</button><button data-key="ArrowUp">Gas</button></div>`;
  const canvas=hud.firstChild,c=canvas.getContext('2d'),pauseButton=hud.querySelector('button');
  const binds=new AbortController(),held=new Set(),ratio=renderer.getPixelRatio();
  let previous='',g=grid(),paused=false,started=false,pay=0,elapsed=0;
  function listen(el,type,fn){el.addEventListener(type,fn,{capture:true,signal:binds.signal})}
  function pause(value){
    paused=value;held.clear();pauseButton.textContent=value?'Resume':'Pause';
  }
  function exit(){
    binds.abort();hud.remove();document.body.classList.remove('racing');
    effects.motor(null);environment.dispose();const resources=new Set();
    scene.traverse(o=>{if(o.geometry){resources.add(o.geometry);resources.add(o.material);if(o.material.map)resources.add(o.material.map);if(o.isInstancedMesh)o.dispose()}});
    resources.forEach(r=>r.dispose());renderer.setPixelRatio(ratio);leave();
  }
  listen(hud,'click',e=>{
    switch(e.target.dataset.action){
      case 'pause':pause(!paused);break;
      case 'retry':g=grid();started=false;pay=0;pause(false);break;
      case 'exit':exit();
    }
  });
  for(const type of ['keydown','keyup'])listen(window,type,e=>{
    e.stopImmediatePropagation();
    if(e.code==='Tab')return;
    if(e.target instanceof HTMLButtonElement && e.code==='Enter')return;
    e.preventDefault();
    if(type==='keyup'){held.delete(e.code);return}
    if(e.code==='Escape'&&!e.repeat)exit();
    else if(e.code==='KeyP'&&!e.repeat)pause(!paused);
    else held.add(e.code);
  });
  listen(window,'blur',()=>pause(true));
  for(const button of hud.querySelectorAll('[data-key]')){
    listen(button,'pointerdown',e=>{button.setPointerCapture(e.pointerId);held.add(button.dataset.key)});
    listen(button,'lostpointercapture',()=>held.delete(button.dataset.key));
  }
  const route=new Path2D();
  for(let i=0;i<=220;i++){
    const {p}=pose(i*lengthGT/220);route.lineTo((p.x+130)*.39,(p.z-10)*.39);
  }
  function draw(){
    const w=innerWidth,h=innerHeight,touch=matchMedia('(pointer:coarse)').matches||w<900;
    const density=Math.min(2,devicePixelRatio,Math.max(1,Math.sqrt(3600000/(w*h))));
    const width=Math.round(w*density),height=Math.round(h*density);
    if(canvas.width!==width||canvas.height!==height){canvas.width=width;canvas.height=height}
    c.save();c.setTransform(width/w,0,0,height/h,0,0);
    c.clearRect(0,0,w,h);
    const scale=Math.min(w/555,Math.max(.6,Math.min(w/1230,h/630,1.55)));
    const W=w/scale,H=h/scale;
    c.scale(scale,scale);
    const glass='rgba(12,21,32,.73)',m=g.me,rank=g.order.indexOf(m)+1;
    function panel(x,y,a,b,fill=glass){c.fillStyle=fill;c.beginPath();c.roundRect(x,y,a,b,6);c.fill()}
    function label(str,x,y,n=17,align='left',color='white',bold=false){
      c.textAlign=align;c.fillStyle=color;c.font=(bold?'700 ':'400 ')+n+'px "Segoe UI", Roboto, Arial, sans-serif';c.fillText(str,x,y);
    }
    const grey='#d0d5de';
    panel(20,22,224,78);panel(20,104,224,61);
    label('POS',33,44,16,'left',grey);label('LAP',157,44,16,'left',grey);
    label(rank,33,89,43,'left','white',true);label('/ 16',88,88,26,'left',grey);
    label(Math.min(3,1+Math.floor(m.d/lengthGT)),158,89,43,'left','white',true);label('/ 3',188,88,26,'left',grey);
    label('TIME',32,127);label(clock(g.time),232,127,17,'right');
    const gap=car=>!g.time?'—':'+'+((g.order[0].d-car.d)/Math.max(20,g.order[0].v)).toFixed(2)+'s';
    label('GAP TO LEADER',32,154,15);label(gap(m),232,154,16,'right');
    const from=clamp(rank-3,0,12);
    panel(W-267,22,247,128);
    g.order.slice(from,from+4).forEach((car,i)=>{
      if(car===m)panel(W-267,22+i*32,247,32,'#9bc0dc55');
      label(from+i+1,W-258,44+i*32,16,'left','white',true);
      label(car.name,W-228,44+i*32,16,'left','white',car===m);if(i+from)label(gap(car),W-29,44+i*32,16,'right');
    });
    const base=H-(touch?Math.max(157,64/scale+98):105);
    c.save();c.translate(117,base);c.beginPath();c.arc(0,0,97,0,Math.PI*2);c.fillStyle='#10172277';c.fill();
    c.strokeStyle='#eee9dc';c.lineWidth=6;c.stroke(route);
    for(const car of [...g.cars,m]){
      const {p,yaw}=pose(car.d);c.save();c.translate((p.x+130)*.39,(p.z-10)*.39);
      c.beginPath();if(car===m){c.rotate(-yaw);c.moveTo(0,-14);c.lineTo(9,10);c.lineTo(0,6);c.lineTo(-9,10);c.closePath()}else c.arc(0,0,5,0,7);
      c.fillStyle=car===m?'white':'#288ccc';c.fill();c.strokeStyle=car===m?'#191d25':'white';c.lineWidth=1;c.stroke();c.restore();
    }
    c.restore();
    panel(212,base+30,106,53);label('DRS',223,base+51,17,'left',g.drs?'#65efff':'white',true);
    panel(223,base+62,84,8,'#ffffff33');panel(223,base+62,84*g.boost,8,'#65daff');
    c.save();c.translate(W-121,base);c.beginPath();c.arc(0,0,96,0,7);c.fillStyle='#101924df';c.fill();
    for(const radius of [51,92]){
      c.beginPath();c.arc(0,0,radius,2.46,6.94);
      c.strokeStyle=radius===51?'#778492':'#d9e2e9';c.lineWidth=radius===51?1:2;c.stroke();
    }
    const {kmh:km,gear,rpm}=g;
    for(let i=0;i<=80;i++){
      c.save();c.rotate(2.46+i*.056);c.fillStyle=i>63?'#ff503c':'#fff';c.fillRect(i%10?84:80,0,i%10?5:10,i%10?1:2);
      if(i%10===0){c.translate(70,0);c.rotate(-2.46-i*.056);label(i/10,0,5,15,'center')}
      c.restore();
    }
    c.rotate(2.46+4.48*rpm/8000);c.fillStyle='#ff5538';c.fillRect(48,-2,45,4);c.restore();
    label(km,W-121,base+13,51,'center','white',true);label('KM/H',W-121,base+34,15,'center',grey);label(gear,W-121,base+73,35,'center','white',true);
    const message=g.done?'FINISH   •   P'+rank+'   +'+pay+' CR':paused?'PAUSED':!started?'MERIDIAN GT':g.drs?'DRS ACTIVE':g.draft?'SLIPSTREAMING':Math.abs(m.x)>7.4?'OFF TRACK':'';
    if(message){
      const y=W<955?180:22;
      const guide=!started&&!paused&&!touch;
      const half=guide?198:155;
      panel(W/2-half,y,half*2,70);label(message,W/2,y+29,23,'center','white',true);
      if(guide){
        let x=W/2-183;
        for(const [key,name] of [['W',' / '],['↑',' Gas   •   '],['A',' '],['D',' Steer   •   '],['S',' Brake   •   '],['Shift',' DRS']]){
          const width=key==='Shift'?41:18;
          panel(x,y+40,width,19,'#ffffff24');c.strokeStyle='#ffffff77';c.lineWidth=.8;c.stroke();
          label(key,x+width/2,y+54,13,'center');x+=width;
          label(name,x,y+55,15);x+=c.measureText(name).width;
        }
      }else label(g.done?clock(g.time):paused?'Resume to continue':!started?'Hold Gas to start':Math.floor(g.points)+' PTS',W/2,y+55,16,'center');
    }
    c.restore();
  }
  document.body.append(hud);document.body.classList.add('racing');
  renderer.setPixelRatio(Math.min(devicePixelRatio,Math.sqrt(1250000/(innerWidth*innerHeight))));
  return {frame(dt){
    const gas=held.has('ArrowUp')||held.has('KeyW'), brake=held.has('ArrowDown')||held.has('KeyS');
    const steer=Number(held.has('ArrowRight')||held.has('KeyD'))-Number(held.has('ArrowLeft')||held.has('KeyA'));
    if(gas&&!paused)started=true;
    if(started&&!paused&&!g.done){
      const steps=Math.ceil(dt*100);
      for(let i=0;i<steps;i++)advance(g,dt/steps,gas,brake,steer,held.has('ShiftLeft')||held.has('ShiftRight'));
      if(g.done)pay=bank.finishGT(g.order.indexOf(g.me)+1);
    }
    const m=g.me;
    const state=[innerWidth,innerHeight,devicePixelRatio,paused,started,g.time].join('/');
    if(previous===state)return;
    previous=state;
    effects.motor(started&&!paused&&!g.done?{speed:g.rpm/780}:null);
    models.forEach((mesh,i)=>{
      const car=g.cars[i]||m,{p,yaw}=pose(car.d,car.x);
      if(car===m)mesh.userData.brakeLight.emissiveIntensity=brake?4:.4;
      mesh.position.copy(p);mesh.rotation.y=yaw-(car===m?g.side*.012:0);
    });
    camera.aspect=innerWidth/innerHeight;
    camera.fov=51+m.v*.09;camera.updateProjectionMatrix();
    const back=7.65+Math.max(0,1.6-camera.aspect)*3.9;
    camera.position.copy(pose(m.d-back,m.x+1.03).p);camera.position.y=2.48;
    const aim=pose(m.d+12,m.x+.05).p;aim.y=innerHeight<510?-.85:.28;camera.lookAt(aim);
    sky.position.copy(camera.position);
    renderer.render(scene,camera);draw();
    elapsed+=dt;
    if(elapsed>2 && dt>.05 && renderer.getPixelRatio()>.65){
      renderer.setPixelRatio(Math.max(.65,renderer.getPixelRatio()*.85));elapsed=0;
    }
  }};
}
