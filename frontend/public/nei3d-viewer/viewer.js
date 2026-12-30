import * as T from './vendor/build/three.module.min.js';
import {OrbitControls} from './vendor/examples/jsm/controls/OrbitControls.js';
import {createLoader} from './asset-loader.js';
const $=id=>document.getElementById(id);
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
