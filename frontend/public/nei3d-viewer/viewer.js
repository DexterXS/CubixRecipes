import * as T from './vendor/build/three.module.min.js';
import {OrbitControls} from './vendor/examples/jsm/controls/OrbitControls.js';
import {OBJLoader} from './vendor/examples/jsm/loaders/OBJLoader.js';
const $=id=>document.getElementById(id);
function createLoader(scope,signal){
 function url(path){
  if(typeof path!=='string'||! /^(models|textures|icons)\/[^/\\]+$/.test(path)||path.includes('..'))throw new Error('Недопустимый путь модели');
  const target=new URL(scope.base+path.split('/').map(encodeURIComponent).join('/'),location.origin);
  target.searchParams.set('version',scope.version);target.searchParams.set('server',scope.server);return target.href;
 }
 async function getResource(path){
   const response=await fetch(url(path),{credentials:'include',cache:'no-store',headers:{'X-Server-Id':scope.server},signal});
   if(!response.ok)throw new Error('Ресурс недоступен: '+response.status);return response;
 }
 const tl=new T.TextureLoader();
 async function texture(path){
   if(!path)return null;
   let src,temporary=false;
   if(/^data:image\/(png|jpeg);base64,/.test(path)){src=path}
   else{src=URL.createObjectURL(await (await getResource(path)).blob());temporary=true}
   try{const t=await tl.loadAsync(src);t.colorSpace=T.SRGBColorSpace;t.magFilter=T.NearestFilter;t.minFilter=T.NearestFilter;t.generateMipmaps=false;return t}
   finally{if(temporary)URL.revokeObjectURL(src)}
 }
 function mat(t,side=T.FrontSide){return new T.MeshStandardMaterial({map:t||null,color:t?0xffffff:0xaabbd0,roughness:.88,metalness:0,alphaTest:t ? .1 : 0,side})}
async function cube(a){let maps;
 if(a.faces){maps=await Promise.all(a.faces.map(texture));}else {const t=await texture(a.texture);maps=[t,t,t,t,t,t]}
 return new T.Mesh(new T.BoxGeometry(1,1,1),maps.map(t=>mat(t,T.DoubleSide)));
}
function spriteMesh(t, depth=.074){
 const im=t.image,c=document.createElement('canvas');let scale=Math.min(1,96/Math.max(im.width,im.height));c.width=Math.max(1,Math.round(im.width*scale));c.height=Math.max(1,Math.round(im.height*scale));let ct=c.getContext('2d',{willReadFrequently:true});ct.imageSmoothingEnabled=false;ct.drawImage(im,0,0,c.width,c.height);let w=c.width,h=c.height,s=Math.max(w,h),a=ct.getImageData(0,0,w,h).data;
 let pos=[],uv=[],idx=[],z=depth/2;const visible=(i,j)=>i>=0&&j>=0&&i<w&&j<h&&a[(j*w+i)*4+3]>25;
 function face(v,u){let n=pos.length/3;pos.push(...v.flat());uv.push(...u.flat());idx.push(n,n+1,n+2,n,n+2,n+3)}
 for(let j=0;j<h;j++)for(let i=0;i<w;i++)if(visible(i,j)){
   let x=(i-w/2)/s,X=x+1/s,y=(h/2-j-1)/s,Y=y+1/s,u=i/w,U=(i+1)/w,v=1-(j+1)/h,V=1-j/h,mid=[(u+U)/2,(v+V)/2],e=[mid,mid,mid,mid];
   face([[x,y,z],[X,y,z],[X,Y,z],[x,Y,z]],[[u,v],[U,v],[U,V],[u,V]]);
   face([[X,y,-z],[x,y,-z],[x,Y,-z],[X,Y,-z]],[[U,v],[u,v],[u,V],[U,V]]);
   if(!visible(i-1,j))face([[x,y,-z],[x,y,z],[x,Y,z],[x,Y,-z]],e);
   if(!visible(i+1,j))face([[X,y,z],[X,y,-z],[X,Y,-z],[X,Y,z]],e);
   if(!visible(i,j-1))face([[x,Y,z],[X,Y,z],[X,Y,-z],[x,Y,-z]],e);
   if(!visible(i,j+1))face([[x,y,-z],[X,y,-z],[X,y,z],[x,y,z]],e);
 }
 let g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute(pos,3));g.setAttribute('uv',new T.Float32BufferAttribute(uv,2));g.setIndex(idx);g.computeVertexNormals();return new T.Mesh(g,mat(t,T.DoubleSide));
}
const dirNames=['east','west','up','down','south','north'];
async function elementModel(a){
 const data=await getResource(a.model).then(r=>r.json()),root=new T.Group();
 let textures={};
 if(a.kind==='bbmodel'){
   for(let i=0;i<(data.textures||[]).length;i++){let t=data.textures[i];if(t.source?.startsWith('data:image/')){try{textures[i]=await texture(t.source)}catch{}}}
 }else for(const [k,v] of Object.entries(a.texmap||{}))textures[k]=await texture(v);
 const res=data.resolution||{width:16,height:16};
 for(const e of data.elements||[]){
   if(!Array.isArray(e.from)||!Array.isArray(e.to))continue;
   const f=new T.Vector3(...e.from).multiplyScalar(1/16),to=new T.Vector3(...e.to).multiplyScalar(1/16),size=to.clone().sub(f);
   if(size.x<0||size.y<0||size.z<0)continue;
   size.set(Math.max(.0005,size.x),Math.max(.0005,size.y),Math.max(.0005,size.z));
   const g=new T.BoxGeometry(size.x,size.y,size.z);let mats=[];
   for(let i=0;i<6;i++){
      const detail=e.faces?.[dirNames[i]],k=detail?.texture;
      const t=textures[typeof k==='string'?k.replace('#',''):k];let m=mat(t,T.DoubleSide);
      if(e.faces&&!detail){m.transparent=true;m.opacity=0;m.depthWrite=false}
      mats.push(m);
      if(detail?.uv&&t){const u=detail.uv.map(Number), attr=g.attributes.uv,off=i*4;
         let coords=[[u[0]/res.width,1-u[1]/res.height],[u[2]/res.width,1-u[1]/res.height],[u[0]/res.width,1-u[3]/res.height],[u[2]/res.width,1-u[3]/res.height]];
         const rotation=((detail.rotation||0)/90)%4;for(let j=0;j<4;j++){let v=coords[j];if(rotation){let cx=(u[0]+u[2])/2/res.width,cy=1-(u[1]+u[3])/2/res.height;let angle=rotation*Math.PI/2,dx=v[0]-cx,dy=v[1]-cy;v=[cx+dx*Math.cos(angle)-dy*Math.sin(angle),cy+dx*Math.sin(angle)+dy*Math.cos(angle)]}attr.setXY(off+j,...v)}
      }
   }
   const mesh=new T.Mesh(g,mats);mesh.position.copy(f).add(to).multiplyScalar(.5);
   if(e.rotation){const r=e.rotation,origin=new T.Vector3(...(r.origin||e.origin||[8,8,8])).multiplyScalar(1/16),pivot=new T.Group();mesh.position.sub(origin);pivot.position.copy(origin);if(Array.isArray(r))pivot.rotation.set(...r.map(x=>x*Math.PI/180));else if(r.axis)pivot.rotation[r.axis]=(r.angle||0)*Math.PI/180;pivot.add(mesh);root.add(pivot)}
   else root.add(mesh);
 }
 return root;
}
async function makeShape(a){
 const root=new T.Group(),cache=new Map();
 async function load(url){if(!url)return null;if(!cache.has(url))cache.set(url,texture(url));return cache.get(url)}
 if(a.kind==='cross'||a.kind==='plane'){
   let t=await load(a.texture),m=mat(t,T.DoubleSide);
   if(a.kind==='cross'){const layers=a.layers||[a.texture];for(let i=0;i<layers.length;i++){const material=i===0?m:mat(await load(layers[i]),T.DoubleSide);for(const angle of [Math.PI/4,-Math.PI/4]){let mesh=new T.Mesh(new T.PlaneGeometry(1.38,1),material);mesh.rotation.y=angle;mesh.position.y=i-(layers.length-1)/2;root.add(mesh)}}}
   else{let mesh=new T.Mesh(new T.PlaneGeometry(1,1),m);if(a.axis==='horizontal'){mesh.rotation.x=-Math.PI/2;mesh.position.y=-.49}else mesh.position.z=-.49;root.add(mesh)}
   return root;
 }
 if(a.kind==='recovered_cube'){
    const maps=await Promise.all(a.faces.map(load));return new T.Mesh(new T.BoxGeometry(1,a.height||1,1),maps.map(t=>mat(t,T.DoubleSide)))
 }
 for(const b of a.boxes||[]){
    let t=await load(b.texture||a.texture),maps=b.faces?await Promise.all(b.faces.map(load)):null;
    let g=new T.BoxGeometry(...b.size),m=maps?maps.map(t=>mat(t,T.DoubleSide)):mat(t,T.DoubleSide);
    if(a.method?.startsWith('nbt-')||a.uvClip===true){
      const uv=g.attributes.uv,pos=g.attributes.position;
      for(let j=0;j<uv.count;j++){
        const face=Math.floor(j/4),x=pos.getX(j)+b.center[0],y=pos.getY(j)+b.center[1],z=pos.getZ(j)+b.center[2];
        if(face===0)uv.setXY(j,.5-z,.5+y);
        else if(face===1)uv.setXY(j,.5+z,.5+y);
        else if(face===2)uv.setXY(j,.5+x,.5-z);
        else if(face===3)uv.setXY(j,.5+x,.5+z);
        else if(face===4)uv.setXY(j,.5+x,.5+y);
        else uv.setXY(j,.5-x,.5+y);
      }
    }
    const mesh=new T.Mesh(g,m);mesh.position.set(...b.center);if(b.rotation)mesh.rotation.set(...b.rotation.map(x=>x*Math.PI/180));root.add(mesh);
 }
 return root;
}
async function loadAsset(a){
 if(a.kind==='cube')return cube(a);
 if(['shape','cross','plane','recovered_cube'].includes(a.kind))return makeShape(a);
 if(a.kind==='inventory_sprite')return spriteMesh(await texture(a.texture));
 if(a.kind==='cutout_panel')return spriteMesh(await texture(a.texture),a.depth??.0625);
 if(a.kind==='runtime_mesh'||a.kind==='geo_mesh'||a.kind==='source_mesh'){
   const d=await getResource(a.model).then(r=>r.json()),root=new T.Group(),cache=new Map();let order=0;
   for(const p of d.parts){if(!cache.has(p.texture))cache.set(p.texture,await texture(p.texture));const t=cache.get(p.texture),g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute(p.positions.flat(),3));g.setAttribute('uv',new T.Float32BufferAttribute(p.uv.flat(),2));g.setAttribute('color',new T.Float32BufferAttribute(p.colors.flat(),3));g.setIndex(p.indices);g.computeVertexNormals();const material=(a.kind==='geo_mesh'||a.kind==='source_mesh')?mat(t,T.DoubleSide):new T.MeshBasicMaterial({map:t,vertexColors:true,side:T.DoubleSide,alphaTest:.1,polygonOffset:true,polygonOffsetFactor:-order*.02,polygonOffsetUnits:-order*.02});if(a.kind==='geo_mesh')material.alphaTest=.985;const m=new T.Mesh(g,material);m.renderOrder=order++;root.add(m);if(a.kind==='geo_mesh'){const glass=mat(t,T.DoubleSide);glass.transparent=true;glass.alphaTest=.025;glass.depthWrite=false;glass.onBeforeCompile=shader=>{shader.fragmentShader=shader.fragmentShader.replace('#include <alphatest_fragment>','if(diffuseColor.a>=0.985) discard;\n#include <alphatest_fragment>')};const layer=new T.Mesh(g,glass);layer.userData.previewOnly=true;layer.renderOrder=10000+order;root.add(layer)}}for(const l of (d.lines||[])){const g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute(l.positions.flat(),3));g.setAttribute('color',new T.Float32BufferAttribute(l.colors.flat(),3));g.setIndex(l.indices);const line=new T.LineSegments(g,new T.LineBasicMaterial({vertexColors:true,transparent:true,opacity:l.opacity??.7,blending:T.AdditiveBlending,depthWrite:false}));line.renderOrder=20000;root.add(line)}return root;
 }
 if(a.kind==='mesh'){
   let d=await getResource(a.model).then(r=>r.json()),g=new T.BufferGeometry();
   g.setAttribute('position',new T.Float32BufferAttribute(d.positions.flat(),3));g.setAttribute('uv',new T.Float32BufferAttribute(d.uv.flat(),2));g.setIndex(d.indices);g.computeVertexNormals();
   const ts=await Promise.all((a.faces||Array(6).fill(a.texture)).map(texture));for(const q of d.groups||[])g.addGroup(...q);return new T.Mesh(g,ts.map(t=>mat(t,T.DoubleSide)))
 }
 if(a.kind==='drum'){
   const t=await texture(a.texture),top=await texture(a.top),root=new T.Group();
   const body=mat(t,T.DoubleSide);body.color.setHex(a.tint??0xffffff);
   const end=mat(top,T.DoubleSide),rim=mat(t,T.DoubleSide);
   const b=new T.Mesh(new T.CylinderGeometry(.425,.425,.86,8,1,false,Math.PI/8),[body,end,end]);root.add(b);
   for(const y of [-.445,.445]){let m=new T.Mesh(new T.CylinderGeometry(.5,.5,.11,8,1,false,Math.PI/8),[rim,end,end]);m.position.y=y;root.add(m)}return root;
 }
 if(a.kind==='microblock'){let t=await texture(a.texture),g=new T.Group();for(const b of a.boxes){let m=new T.Mesh(new T.BoxGeometry(...b.slice(3)),mat(t,T.DoubleSide));m.position.set(...b.slice(0,3));g.add(m)}return g}

 if(a.kind==='sprite')return spriteMesh(await texture(a.texture));
 if(a.kind==='obj'){let model=new OBJLoader().parse(await getResource(a.model).then(r=>r.text()));let t=await texture(a.texture);model.traverse(x=>{if(x.isMesh){x.material=mat(t,T.DoubleSide)}});return model}
 if(a.kind==='bbmodel'||a.kind==='json')return elementModel(a);
 throw new Error('Unsupported asset');
}

 return loadAsset;
}
let renderer,scene,camera,controls,group,selection,requestController,token=0;
function dispose(o){o?.traverse(x=>{x.geometry?.dispose();for(const m of(Array.isArray(x.material)?x.material:[x.material])){m?.map?.dispose();m?.dispose()}})}
function render(){renderer?.render(scene,camera)}
function reset(){if(!camera)return;const a=selection;
 if(a?.kind==='cross')camera.position.set(.25,2,4.7);
 else if(a?.kind==='cutout_panel')camera.position.set(1.4,1.5,4.6);
 else if(a?.method?.startsWith('nbt-facade'))camera.position.set(3.1,2.4,-3.8);
 else camera.position.set(3.1,2.4,3.8);
 controls.target.set(0,0,0);controls.update();render();
}
try{
 renderer=new T.WebGLRenderer({antialias:true,alpha:true});renderer.setPixelRatio(Math.min(devicePixelRatio,2));renderer.outputColorSpace=T.SRGBColorSpace;
 $('viewer').append(renderer.domElement);scene=new T.Scene();camera=new T.PerspectiveCamera(35,1,.01,100);controls=new OrbitControls(camera,renderer.domElement);controls.enableDamping=false;controls.addEventListener('change',render);
 scene.add(new T.HemisphereLight(0xe4eeff,0x667287,2.3));const l=new T.DirectionalLight(0xffffff,2.2);l.position.set(3,5,4);scene.add(l);const back=new T.DirectionalLight(0xbadfff,.9);back.position.set(-5,2,-3);scene.add(back);
 new ResizeObserver(()=>{const v=$('viewer');renderer.setSize(v.clientWidth,v.clientHeight,false);camera.aspect=v.clientWidth/Math.max(1,v.clientHeight);camera.updateProjectionMatrix();render()}).observe($('viewer'));reset();
}catch(e){$('hint').textContent='WebGL недоступен: '+e.message}
$('reset').onclick=reset;
async function show(scope){
 const stamp=++token;requestController?.abort();requestController=new AbortController();if(group){scene?.remove(group);dispose(group);group=null}
 selection=scope.asset;render();
 if(!renderer||!scope.asset){$('hint').textContent=scope.asset?'WebGL недоступен':'Выберите предмет с подтверждённой моделью';return}
 $('hint').textContent='Загрузка модели…';
 try{
  const model=await createLoader(scope,requestController.signal)(scope.asset);
  if(stamp!==token){dispose(model);return}
  const box=new T.Box3().setFromObject(model),size=box.getSize(new T.Vector3()),center=box.getCenter(new T.Vector3()),scale=1.8/Math.max(size.x,size.y,size.z);
  if(!Number.isFinite(scale))throw new Error('Пустая геометрия');
  group=new T.Group();model.position.sub(center);group.add(model);group.scale.setScalar(scale);scene.add(group);reset();
  $('hint').textContent=scope.name+' · вращение и масштаб';window.nei3dRendered={name:scope.name,kind:scope.asset.kind};
 }catch(e){if(stamp===token)$('hint').textContent='Не удалось открыть: '+e.message}
}
window.addEventListener('message',e=>{
 if(e.origin!==location.origin||e.source!==parent||e.data?.type!=='cubix-nei3d:show')return;
 const d=e.data;
 if(!d.asset){void show({asset:null});return}
 if(typeof d.base!=='string'||typeof d.server!=='string'||! /^[a-f0-9]{24}$/.test(d.version))return;
 const u=new URL(d.base,location.origin);if(!u.pathname.endsWith('/admin/nei3d/files/')||!['https:','http:'].includes(u.protocol))return;
 void show(d);
});
window.addEventListener('pagehide',()=>{requestController?.abort();dispose(group);controls?.dispose();renderer?.dispose()});
