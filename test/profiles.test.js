import test from 'node:test';
import assert from 'node:assert/strict';
import { profiles } from '../js/profiles.js';

test('legacy save, profile isolation and non-destructive import',()=>{
  const key='nexora.wallet.v1';
  const map=new Map([[key,'{"credits":72}']]);
  const storage={getItem:k=>map.get(k)??null,setItem:(k,v)=>map.set(k,v)};
  const original=profiles(storage);
  const backup=original.exportSave();
  original.select(2);
  const second=profiles(storage);
  assert.equal(second.getItem(key),null);
  second.setItem(key,'{"credits":20}');
  assert.equal(second.importSave(backup),3);
  assert.throws(()=>second.importSave(backup));
  second.select(3);
  assert.equal(profiles(storage).getItem(key),original.getItem(key));
  assert.equal(map.get(key),'{"credits":72}');
  assert.equal(second.getItem(key),'{"credits":20}');
  assert.throws(()=>original.importSave('{"version":2}'));
  assert.throws(()=>original.importSave('{"version":1,"records":{"invalid":"{}"}}'));
});
