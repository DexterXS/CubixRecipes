import * as T from './vendor/build/three.module.min.js';
import {createLoader} from './asset-loader.js';
import {countCellKey,mountCountBadges} from './cube-count-overlay.js';

// One off-screen WebGL context for all visible hypercube cards. Each card has
// only a lightweight 2D presentation canvas and a separate depth-correct scene.
let shared=null,users=0;
function acquire(){
 if(!shared){const renderer=new T.WebGLRenderer({alpha:true,antialias:true,preserveDrawingBuffer:true});renderer.setClearColor(0,0);renderer.outputColorSpace=T.SRGBColorSpace;shared=renderer;}
 users++;return shared;
}
function release(){if(--users<=0&&shared){shared.dispose();shared.forceContextLoss();shared=null;users=0}}
function disposeAsset(o){const geometries=new Set(),materials=new Set();o?.traverse(x=>{if(x.geometry)geometries.add(x.geometry);for(const m of(Array.isArray(x.material)?x.material:[x.material]))if(m)materials.add(m)});for(const g of geometries)g.dispose();for(const m of materials)m.dispose()}
const faceEuler={front:[0,0,0],back:[0,Math.PI,0],left:[0,-Math.PI/2,0],right:[0,Math.PI/2,0],top:[-Math.PI/2,0,0],bottom:[Math.PI/2,0,0]};
const flipY=new T.Matrix4().makeScale(1,-1,1);
export function createTemplate(model,kind){
 const centered=new T.Group();centered.add(model);const first=new T.Box3().setFromObject(model);if(first.isEmpty())throw Error('Empty model');
 model.position.sub(first.getCenter(new T.Vector3()));const originalSize=first.getSize(new T.Vector3());
 const flat=['sprite','inventory_sprite','cutout_panel'].includes(kind)||originalSize.z<.18*Math.max(originalSize.x,originalSize.y);
 // Volumetric models are Y-up. Map their base to the face plane (local XY)
 // and their vertical +Y axis to the outward normal +Z. Flat icons stay face-on.
 if(!flat)centered.rotation.set(Math.PI/2,0,0);
 const bounds=new T.Box3().setFromObject(centered),size=bounds.getSize(new T.Vector3()),center=bounds.getCenter(new T.Vector3());
 const scale=(flat?.245:.225)/Math.max(size.x,size.y,size.z);if(!Number.isFinite(scale)||scale<=0)throw Error('Empty model');
 const group=new T.Group();centered.position.sub(center);group.add(centered);group.scale.setScalar(scale);
 let triangles=0,draws=0;group.traverse(x=>{if(x.isMesh){triangles+=(x.geometry.index?.count??x.geometry.getAttribute('position')?.count??0)/3;draws+=Math.max(1,x.geometry.groups?.length??0)}else if(x.isLine)draws++});
 return {group,depth:size.z*scale,triangles,draws};
}
// Position only after measuring the oriented geometry, so its lowest point
// rests on the face with a sub-pixel depth-test clearance.
export function placeTemplate(template,entry){
 const angles=faceEuler[entry.face];const q=new T.Quaternion().setFromEuler(new T.Euler(...angles));
 const model=template.group.clone(true);model.quaternion.copy(q);
 model.position.set((entry.col-1)/3,(1-entry.row)/3,.5+template.depth/2+.0015).applyQuaternion(q);
 return model;
}
export function mountCubeOverlay(sceneElement,objectElement,scope,loadModel){
 const canvas=document.createElement('canvas');canvas.className='cube-mini-model-overlay';canvas.setAttribute('aria-hidden','true');canvas.style.pointerEvents='none';
 const output=canvas.getContext('2d');if(!output)throw Error('Canvas unavailable');
 const renderer=acquire();sceneElement.append(canvas);
 const scene=new T.Scene(),camera=new T.PerspectiveCamera(25,1,1,3000),root=new T.Group(),items=new T.Group();
 root.matrixAutoUpdate=false;scene.add(root);root.add(items);
 const occluder=new T.Mesh(new T.BoxGeometry(1,1,1),new T.MeshBasicMaterial({colorWrite:false,depthWrite:true}));occluder.renderOrder=-100000;root.add(occluder);
 scene.add(new T.HemisphereLight(0xe4eeff,0x667287,2.3));const sunlight=new T.DirectionalLight(0xffffff,2.2);sunlight.position.set(3,5,4);scene.add(sunlight);
 const fill=new T.DirectionalLight(0xbadfff,.9);fill.position.set(-5,2,-3);scene.add(fill);
 const controller=new AbortController(),loadAsset=createLoader(scope,controller.signal,{mini:true});
 const templates=new Map(),pending=new Set(),failed=new Set();let entries=[],placements=[],disposed=false,frame=0,deadline=0,dirty=true,lastTransform='',lastSize='',inFlight=0,marked=[];
 const countBadges=mountCountBadges(sceneElement,objectElement,()=>{dirty=true;schedule()});
 const clearMarkers=()=>{for(const element of marked)element.removeAttribute('data-nei3d-mini');marked=[]};
 function markReady(){clearMarkers();for(const entry of placements){const cell=objectElement.querySelector(`[data-face="${entry.face}"] [data-craft-cell][data-row="${entry.row}"][data-col="${entry.col}"]`);if(cell){cell.setAttribute('data-nei3d-mini','true');marked.push(cell)}}canvas.dataset.modelCount=String(placements.length)}
 function rebuild(){
  clearMarkers();items.clear();placements=[];let triangles=0,draws=0;
  for(const entry of entries){const t=templates.get(entry.key),angles=faceEuler[entry.face];if(!t||!angles||t.triangles+triangles>250000||t.draws+draws>600)continue;
   const model=placeTemplate(t,entry);
   items.add(model);placements.push(entry);triangles+=t.triangles;draws+=t.draws;
  }
  dirty=true;schedule();
 }
 function draw(){
  if(disposed||renderer.getContext().isContextLost()){clearMarkers();countBadges.clear();canvas.style.visibility='hidden';return false}
  const style=getComputedStyle(objectElement),transform=style.transform;
  const width=canvas.clientWidth,height=canvas.clientHeight,side=objectElement.offsetWidth;
  if(!width||!height||!side)return false;
  const d= Math.min(window.devicePixelRatio||1,2),sizeKey=[width,height,side,d].join(':');
  if(!dirty&&transform===lastTransform&&sizeKey===lastSize)return true;
  const perspective=parseFloat(getComputedStyle(sceneElement).perspective)||1100;
  // CSS has downward Y; Three.js has upward Y. Convert the *actual* CSS
  // transform matrix, including its interpolation during snap transitions.
  const css=new DOMMatrixReadOnly(transform==='none'?undefined:transform);
  root.matrix.copy(flipY).multiply(new T.Matrix4().fromArray(Array.from(css.toFloat32Array()))).multiply(flipY).scale(new T.Vector3(side,side,side));root.matrixWorldNeedsUpdate=true;
  camera.fov=2*Math.atan(height/(2*perspective))*180/Math.PI;camera.aspect=width/height;camera.position.set(0,0,perspective);camera.updateProjectionMatrix();
  const w=Math.max(1,Math.round(width*d)),h=Math.max(1,Math.round(height*d));
  if(canvas.width!==w||canvas.height!==h){canvas.width=w;canvas.height=h}
  renderer.setSize(w,h,false);renderer.render(scene,camera);output.clearRect(0,0,w,h);output.drawImage(renderer.domElement,0,0,w,h);
  canvas.style.visibility='visible';if(dirty)markReady();
  const depths=new Map(placements.map(entry=>[countCellKey(entry),templates.get(entry.key)?.depth??0]));
  countBadges.draw({matrix:root.matrixWorld,camera,width,height},depths);dirty=false;lastTransform=transform;lastSize=sizeKey;return true;
 }
 function tick(){frame=0;if(disposed)return;try{if(!draw())return}catch{clearMarkers();countBadges.clear();canvas.style.visibility='hidden';return}if(performance.now()<deadline)frame=requestAnimationFrame(tick)}
 function schedule(){if(disposed)return;deadline=performance.now()+200;if(!frame)frame=requestAnimationFrame(tick)}
 function next(){
  if(disposed)return;
  const needed=new Set(entries.map(e=>e.key));
  for(const key of needed){if(inFlight>=4)break;if(templates.has(key)||pending.has(key)||failed.has(key))continue;
   pending.add(key);inFlight++;
   void (async()=>{let model;try{
    const result=await loadModel(key,controller.signal);if(!result?.model)throw Error('No verified model');model=await loadAsset(result.model);
    if(disposed||controller.signal.aborted){disposeAsset(model);return}
    const template=createTemplate(model,result.model.kind);if(template.triangles>70000||template.draws>350)throw Error('Model exceeds miniature budget');
    if(!entries.some(e=>e.key===key)){disposeAsset(template.group);return}
    templates.set(key,template);model=null;rebuild();
   }catch{if(model)disposeAsset(model);failed.add(key)}finally{pending.delete(key);inFlight--;next()}})();
  }
 }
 const lost=()=>{clearMarkers();countBadges.clear();canvas.style.visibility='hidden';dirty=true};
 const restored=()=>{dirty=true;schedule()};
 renderer.domElement.addEventListener('webglcontextlost',lost);renderer.domElement.addEventListener('webglcontextrestored',restored);
 const observer=new ResizeObserver(()=>{dirty=true;schedule()});observer.observe(sceneElement);
 function update(nextEntries){if(disposed)return;entries=nextEntries.filter(e=>faceEuler[e.face]&&Number.isInteger(e.key)&&e.key>0&&e.row>=0&&e.row<3&&e.col>=0&&e.col<3).slice(0,54);
  const needed=new Set(entries.map(e=>e.key));for(const [key,value] of templates)if(!needed.has(key)){disposeAsset(value.group);templates.delete(key)}
  for(const key of failed)if(!needed.has(key))failed.delete(key);
  rebuild();next();
 }
 function dispose(){if(disposed)return;disposed=true;controller.abort();observer.disconnect();renderer.domElement.removeEventListener('webglcontextlost',lost);renderer.domElement.removeEventListener('webglcontextrestored',restored);if(frame)cancelAnimationFrame(frame);clearMarkers();countBadges.dispose();canvas.remove();items.clear();for(const t of templates.values())disposeAsset(t.group);templates.clear();loadAsset.releaseMiniTextures?.();disposeAsset(occluder);release()}
 schedule();return {update,refresh:schedule,dispose};
}
