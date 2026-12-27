import * as T from 'three';

// Meridian uses world coordinates throughout, including traffic and save records.
export const southY = -16.8;
export const stops = {
  meridian: [2.9, 52], basin: [-7, 54], summit: [-15, 40],
  runway: [31, 50.9], marina: [9, 71]
};
export const districts = [
  [-2,38,3,'North Clinic','hospital'],[6,38,2,'City Police','police'],[14,38,2,'Forge Works','industry'],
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
  return southY + rise;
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
    if (abs(x+3)<1.3 && abs(z-69)<.1) return true;
    if (x< -5 && x> -19 && z<47) {
      if (x>=-15 && x<=-9 && abs(z-40)>1 && abs(z-40)<2.1) return true;
      if (abs(x+17)<2 && abs(z-36)<1.8 && (abs(x+17)>1.45 || z<34.85)) return true;
      if (abs(x+12)<2.3 && abs(z-47)<.35) return true;
    }
    const site=room(x,z);
    if (!site) return false;
    const dx=x-site[0], dz=z-site[1];
    return abs(dx)>1.9 || dz< -1.49 || (dz>1.49 && (!open.has(site) || abs(dx)>.42)) ||
      (dx<-.65 && dz<-.65) || (dx>1.05 && dz<-.95);
  }
  function action(x,z) {
    if (upper) return {label:'Lift to lobby',run(){upper=null;}};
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
      return {label:'Climb ridge ladder',travel:[-16,z>43?41.25:44]};
    if(abs(x-rail[0])<1.2 && abs(z-rail[1])<.65)
      return {label:'Vault rail',travel:[x,z<69?69.5:68.5]};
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
