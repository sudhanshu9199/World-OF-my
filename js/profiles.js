const keys = ['welcome','people','wallet','echo','world','meridian'].map(name => 'nexora.' + name + '.v1');
const slotKey = n => 'nexora.profile.' + n;
const active = 'nexora.active';
function parse(raw) {
  if (!raw || raw.length > 128000) throw Error('Invalid save size');
  const save = JSON.parse(raw);
  if (save?.version !== 1 || !save.records || Array.isArray(save.records) ||
      typeof save.records !== 'object') throw Error('Unsupported save');
  for (const [key,value] of Object.entries(save.records)) {
    if (!keys.includes(key) || typeof value !== 'string' || !JSON.parse(value) ||
        typeof JSON.parse(value) !== 'object') throw Error('Invalid record');
  }
  return save.records;
}

// Slot one retains the original individual keys. Other profiles commit as one record.
export function profiles(storage) {
  let id = 1;
  try { id = [2,3].find(n => String(n) === storage.getItem(active)) || 1; } catch {}
  function read(n) {
    if (n === 1) return Object.fromEntries(keys.map(k=>[k,storage.getItem(k)]).filter(([,v])=>v!==null));
    const raw = storage.getItem(slotKey(n));
    return raw === null ? {} : parse(raw);
  }
  const encode = records => JSON.stringify({version:1,records});
  return {
    id,
    getItem(k) { return id === 1 ? storage.getItem(k) : read(id)[k] ?? null; },
    setItem(k,v) {
      if (!keys.includes(k)) throw Error('Unknown record');
      if (id === 1) storage.setItem(k,v);
      else storage.setItem(slotKey(id),encode({...read(id),[k]:v}));
    },
    select(n) {
      if (![1,2,3].includes(n)) throw Error('Unknown profile');
      read(n);
      storage.setItem(active,String(n));
    },
    exportSave() { return encode(read(id)); },
    importSave(raw) {
      const records = parse(raw);
      const empty = [2,3].find(n=>n!==id && storage.getItem(slotKey(n))===null);
      if (!empty) throw Error('Import needs an empty secondary slot');
      storage.setItem(slotKey(empty),encode(records));
      return empty;
    }
  };
}

export function saveMenu(profile, capture, body, button, line) {
  line('Playing slot ' + profile.id, 'Slot 1 holds your original game. Progress autosaves. Save outside on foot to remember your location and parked vehicles.');
  const status=document.createElement('p');
  status.role='status';
  function run(label,action) {
    button(body,label,async()=>{
      try { status.textContent=await action(); }
      catch(e) { status.textContent='Could not complete action. '+e.message; }
    });
  }
  run('Save position',capture);
  for(const n of [1,2,3]) run(n===profile.id?'Reload '+n:'Switch to '+n,()=>{
    profile.select(n);
    location.reload();
    return 'Loading…';
  });
  run('Export slot',()=>{
    const link=document.createElement('a');
    link.href=URL.createObjectURL(new Blob([profile.exportSave()],{type:'application/json'}));
    link.download='Nexora-'+profile.id+'.json';
    link.click();
    setTimeout(()=>URL.revokeObjectURL(link.href),1000);
    return 'Export prepared';
  });
  const file=document.createElement('input');
  file.type='file';
  file.accept='.json';
  file.onchange=async()=>{
    try {
      const source=file.files[0];
      if(!source || source.size>128000) throw Error('Invalid file size');
      status.textContent='Imported to slot '+profile.importSave(await source.text());
    } catch(e) { status.textContent=e.message; }
  };
  run('Import into empty slot',()=>{ file.click(); return 'Choose a Nexora save'; });
  body.append(status);
}
