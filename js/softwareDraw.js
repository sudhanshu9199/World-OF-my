import * as T from 'three';

export function softwareDevice(renderer) {
  const gl=renderer.getContext();
  const info=gl.getExtension('WEBGL_debug_renderer_info');
  const name=info?gl.getParameter(info.UNMASKED_RENDERER_WEBGL):gl.getParameter(gl.RENDERER);
  return /swiftshader|llvmpipe|software rasterizer|microsoft basic render|lavapipe/i.test(name);
}

// Keep gameplay geometry and collision data intact. Swap only during the software draw.
export function createSoftwareDraw() {
  const cache=new WeakMap(), materials=new Set(), changed=[], hidden=[];
  const center=new T.Vector3();
  const glow=new T.Color();
  const sea=new T.ShaderMaterial({
    uniforms:{time:{value:0},night:{value:0}},
    vertexShader:`varying vec3 p;
      void main(){
        p=position;
        p.y=-15.5-dot(p.xz,p.xz)/480.;
        gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.);
      }`,
    fragmentShader:`varying vec3 p;uniform float time,night;
      void main(){
        float ripple=sin(p.z*5.+sin(p.x*3.+time)+time)*.04;
        vec3 c=mix(vec3(.015,.39,.52),vec3(.009,.045,.104),night);
        gl_FragColor=vec4(c*(1.+ripple),1.);
        #include <colorspace_fragment>
      }`
  });
  function proxy(source){
    let mat=cache.get(source);
    if(!mat){
      mat=new T.MeshBasicMaterial({
        color:source.color,vertexColors:source.vertexColors,map:source.map,
        transparent:source.transparent,opacity:source.opacity,side:source.side,
        depthWrite:source.depthWrite,alphaTest:source.alphaTest
      });
      mat.onBeforeCompile=shader=>{
        shader.vertexShader='varying float vShade;\n'+shader.vertexShader.replace('#include <begin_vertex>',`
          vec3 n=normal;
          #ifdef USE_INSTANCING
            n=mat3(instanceMatrix)*n;
          #endif
          vShade=.66+.45*max(0.,dot(normalize(mat3(modelMatrix)*n),normalize(vec3(.35,.84,.41))));
          #include <begin_vertex>`);
        shader.fragmentShader='varying float vShade;\n'+shader.fragmentShader.replace('#include <color_fragment>',`
          #include <color_fragment>
          diffuseColor.rgb*=vShade;`);
      };
      materials.add(mat);
      cache.set(source,mat);
      source.addEventListener('dispose',()=>{mat.dispose();materials.delete(mat);cache.delete(source);});
    }
    mat.opacity=source.opacity;
    mat.color.copy(source.color).multiplyScalar(1-.68*sea.uniforms.night.value);
    if(source.emissive) mat.color.add(glow.copy(source.emissive).multiplyScalar(source.emissiveIntensity));
    return mat;
  }
  return {
    render(renderer,scene,camera,time,night){
      sea.uniforms.time.value=time;
      sea.uniforms.night.value=night;
      scene.updateMatrixWorld();
      const sky=camera.position.y>-7;
      try {
        scene.traverseVisible(mesh=>{
        if(!mesh.isMesh || Array.isArray(mesh.material)) return;
        const m=mesh.material;
        if(m.isShaderMaterial && m.uniforms.uEarthRadius){
          changed.push(mesh,m);
          mesh.material=sea;
          return;
        }
        if(m.isShaderMaterial || mesh.isReflector){
          hidden.push(mesh);
          mesh.visible=false;
          return;
        }
        if(!m.isMeshStandardMaterial) return;
        const g=mesh.geometry;
        if(!mesh.isInstancedMesh){
          if(!g.boundingSphere) g.computeBoundingSphere();
          center.copy(g.boundingSphere.center).applyMatrix4(mesh.matrixWorld);
          const r=g.boundingSphere.radius*mesh.matrixWorld.getMaxScaleOnAxis();
          const d=center.distanceTo(camera.position);
          if(d>r+30 || (d>5 && r<d*.009)){
            hidden.push(mesh);
            mesh.visible=false;
            return;
          }
        } else if(mesh.count>300 && (sky || camera.position.z>32 || camera.position.x< -41)){
          hidden.push(mesh);
          mesh.visible=false;
          return;
        }
        changed.push(mesh,m);
        mesh.material=proxy(m);
        });
        renderer.render(scene,camera);
      }
      finally {
        for(let i=0;i<changed.length;i+=2) changed[i].material=changed[i+1];
        for(const mesh of hidden) mesh.visible=true;
        changed.length=hidden.length=0;
      }
    },
    dispose(){sea.dispose();for(const m of materials)m.dispose();}
  };
}
