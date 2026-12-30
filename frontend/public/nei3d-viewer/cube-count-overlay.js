import * as T from './vendor/build/three.module.min.js';

const rotations={front:[0,0,0],back:[0,Math.PI,0],left:[0,-Math.PI/2,0],right:[0,Math.PI/2,0],top:[-Math.PI/2,0,0],bottom:[Math.PI/2,0,0]};
const faceQuaternions=Object.fromEntries(Object.entries(rotations).map(([face,euler])=>[face,new T.Quaternion().setFromEuler(new T.Euler(...euler))]));
export const countCellKey=({face,row,col})=>face+':'+row+':'+col;

// Project the outer surface of each miniature into screen coordinates. Labels
// remain upright and a comfortable number of pixels high, even on a tilted face.
export function projectCountBadge(entry,depth,{matrix,camera,width,height}){
 const q=faceQuaternions[entry.face];if(!q||!width||!height)return null;
 const normal=new T.Vector3(0,0,1).applyQuaternion(q);
 const center=new T.Vector3((entry.col-1)/3,(1-entry.row)/3,.5).applyQuaternion(q);
 const cameraLocal=camera.position.clone().applyMatrix4(matrix.clone().invert());
 // Backfaces and grazing faces can't be read reliably; turn the cube towards them.
 if(cameraLocal.clone().sub(center).normalize().dot(normal)<=.07)return null;
 const anchor=center.clone().addScaledVector(normal,Math.max(0,depth)+.003).applyMatrix4(matrix).project(camera);
 if(!Number.isFinite(anchor.x)||!Number.isFinite(anchor.y)||anchor.z< -1||anchor.z>1)return null;
 const side=new T.Vector3().setFromMatrixScale(matrix).x;
 const offset=Math.min(12,Math.max(4,side*.075));
 return {x:(anchor.x+1)*width/2+offset,y:(1-anchor.y)*height/2+offset,facing:cameraLocal.clone().sub(center).normalize().dot(normal)};
}

/** Keep nearby numbers legible without detaching them from their miniature.
 * More front-facing slots keep the natural corner; edge-face labels can shift
 * by up to one badge height. Actual pixel dimensions include both-digit stacks. */
export function arrangeCountBadges(labels,width,height){
 const occupied=[];
 const offsets=[[0,0],[0,-9],[-9,0],[0,9],[9,0],[-9,-9],[9,-9],[-9,9],[9,9],[0,-16],[0,16],[-16,0],[16,0],[-16,-9],[16,-9],[-16,9],[16,9]];
 for(const label of [...labels].sort((a,b)=>b.point.facing-a.point.facing)){
  const {point,w,h}=label;
  const rectangle=(dx,dy)=>{const x=point.x+dx,y=point.y+dy;return {x,y,left:x-w*.5,top:y-h*.1,right:x+w*.5,bottom:y+h*.9}};
  const overlap=r=>occupied.reduce((sum,o)=>sum+Math.max(0,Math.min(r.right+1,o.right+1)-Math.max(r.left,o.left))*Math.max(0,Math.min(r.bottom+1,o.bottom+1)-Math.max(r.top,o.top)),0);
  let best=null,score=Infinity;
  for(const [dx,dy] of offsets){
   const r=rectangle(dx,dy);if(r.left<0||r.top<0||r.right>width||r.bottom>height)continue;
   const cost=overlap(r)*100+dx*dx+dy*dy;
   if(cost<score){best=r;score=cost}if(cost===0)break;
  }
  best??=rectangle(0,0);occupied.push(best);label.element.style.left=best.x+'px';label.element.style.top=best.y+'px';
 }
}

export function mountCountBadges(scene,object,onChange){
 const layer=document.createElement('div');layer.className='cube-count-screen-overlay';scene.append(layer);
 const nodes=new Map(),managed=new Set();
 const restore=()=>{for(const element of managed)element.removeAttribute('data-nei3d-count');managed.clear()};
 const clear=()=>{restore();for(const node of nodes.values())node.element.remove();nodes.clear()};
 const observer=new MutationObserver(onChange);observer.observe(object,{childList:true,characterData:true,subtree:true});
 function draw(state,depths){
  const wanted=new Set(),sources=new Set(),labels=[];
  for(const source of object.querySelectorAll('.cube-3d-face .cube-quantity-badge, [data-face] .cube-quantity-badge')){
   const cell=source.closest('[data-craft-cell]'),face=source.closest('[data-face]')?.dataset.face;
   if(!cell||!face)continue;
   const entry={face,row:Number(cell.dataset.row),col:Number(cell.dataset.col)};
   const key=countCellKey(entry),label=source.textContent?.trim().replace(/^\u00d7(?=\d+$)/,'');if(!label)continue;
   sources.add(source);if(!managed.has(source)){managed.add(source);source.setAttribute('data-nei3d-count','true')}
   const point=projectCountBadge(entry,depths.get(key)??0,state);if(!point)continue;
   wanted.add(key);
   const tag=source.tagName==='BUTTON'?'button':'span';let node=nodes.get(key);
   if(!node||node.element.tagName.toLowerCase()!==tag){
    node?.element.remove();
    const element=document.createElement(tag);element.className='cube-count-screen-badge';
    node={element,source};nodes.set(key,node);layer.append(element);
    if(tag==='button'){element.type='button';element.addEventListener('pointerdown',e=>e.stopPropagation());element.addEventListener('click',e=>{e.stopPropagation();node.source.click()})}
   }
   node.source=source;
   const {element}=node;
   if(element.textContent!==label)element.textContent=label;
   const accessible=source.getAttribute('aria-label')||source.title||label;
   element.setAttribute('aria-label',accessible);element.title=source.title||accessible;
   labels.push({element,point,w:Math.max(12,label.length*8.5+4),h:14});
  }
  arrangeCountBadges(labels,state.width,state.height);
  for(const element of managed)if(!sources.has(element)){element.removeAttribute('data-nei3d-count');managed.delete(element)}
  for(const [key,node] of nodes)if(!wanted.has(key)){node.element.remove();nodes.delete(key)}
 }
 return {draw,clear,dispose(){observer.disconnect();clear();layer.remove()}};
}
