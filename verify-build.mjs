import {multiplayerServer} from './multiplayer.js';
import {readdir} from 'node:fs/promises';
import assert from 'node:assert/strict';
const server=await multiplayerServer();
await new Promise(r=>server.listen(0,'127.0.0.1',r));
try{
 const base='http://127.0.0.1:'+server.address().port;
 const assets=await readdir('dist/assets');
 for(const url of ['/',...assets.map(f=>'/assets/'+f)]){
   const result=await fetch(base+url);
   assert.equal(result.status,200,url);
   assert.ok((await result.arrayBuffer()).byteLength>0);
 }
 const worker=assets.find(f=>f.startsWith('title.worker'));
 let data;
 globalThis.self={location:{href:base+'/assets/'+worker},postMessage:(value,transfer)=>{data=structuredClone(value,{transfer});}};
 globalThis.ProgressEvent=class {};
 await import('./dist/assets/'+worker);
 await self.onmessage({data:'SUDHANSHU'});
 assert.equal(data.result.letters.length,9);
 assert.equal(data.glyphs.size,6);
 for(const glyph of data.glyphs.values()){
   assert.ok(glyph.index.length>0);
   assert.equal(glyph.position.length,glyph.normal.length);
   assert.ok(glyph.position.every(Number.isFinite));
 }
 console.log('Production assets OK. Nine letters and six unique meshes verified.');
}finally{server.close();}
