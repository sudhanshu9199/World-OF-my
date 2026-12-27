import {buildJellyWordGeometries} from './jellyGeometry.js';

// Transfer one set of typed arrays per glyph without cloning vertex buffers.
self.onmessage=async ({data})=>{
  const {word,compact}=typeof data==='string'?{word:data}:data;
  try {
    const result=await buildJellyWordGeometries(word,compact);
    const glyphs=new Map(), transfer=[];
    result.letters=result.letters.map(({geometry,...layout})=>{
      if(!glyphs.has(layout.char)){
        const position=geometry.attributes.position.array;
        const normal=geometry.attributes.normal.array;
        const index=geometry.index.array;
        glyphs.set(layout.char,{position,normal,index});
        transfer.push(position.buffer,normal.buffer,index.buffer);
      }
      return layout;
    });
    self.postMessage({result,glyphs},transfer);
  } catch {self.postMessage(null);}
};
