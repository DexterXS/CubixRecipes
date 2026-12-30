import {test, expect, vi} from 'vitest';
import * as T from '../public/nei3d-viewer/vendor/build/three.module.min.js';
import {projectCountBadge, mountCountBadges, arrangeCountBadges} from '../public/nei3d-viewer/cube-count-overlay.js';

function setup(rotation = new T.Euler(0,0,0)) {
 const matrix=new T.Matrix4().compose(new T.Vector3(),new T.Quaternion().setFromEuler(rotation),new T.Vector3(160,160,160));
 const camera=new T.PerspectiveCamera(2*Math.atan(352/2200)*180/Math.PI,1,1,3000);
 camera.position.set(0,0,1100);camera.updateMatrixWorld();camera.updateProjectionMatrix();
 return {matrix,camera,width:352,height:352};
}
const cell=(face,row=1,col=1)=>({face,row,col});
test('screen-facing numbers on the front are ordered with each item and back numbers never bleed through',()=>{
 const state=setup();
 const center=projectCountBadge(cell('front'),.22,state);
 const topLeft=projectCountBadge(cell('front',0,0),.22,state);
 const bottomRight=projectCountBadge(cell('front',2,2),.22,state);
 expect(center.x).toBeGreaterThan(topLeft.x);expect(center.y).toBeGreaterThan(topLeft.y);
 expect(bottomRight.x).toBeGreaterThan(center.x);expect(bottomRight.y).toBeGreaterThan(center.y);
 expect(projectCountBadge(cell('back'),.22,state)).toBeNull();
 expect(projectCountBadge(cell('right'),.22,state)).toBeNull();
});
test('turning the cube shows its new outward faces and hides the old back',()=>{
 const state=setup(new T.Euler(.4,.6,0));
 for(const face of ['front','left','top']) expect(projectCountBadge(cell(face),.22,state)).not.toBeNull();
 for(const face of ['back','right','bottom']) expect(projectCountBadge(cell(face),.22,state)).toBeNull();
 expect(projectCountBadge(cell('back'),.22,setup(new T.Euler(0,Math.PI,0)))).not.toBeNull();
});
test('original quantity actions and labels work in the overlay, update, and restore on failure',()=>{
 const scene=document.createElement('div'),object=document.createElement('div');
 scene.append(object); object.innerHTML='<div data-face="front"><div data-craft-cell="true" data-row="1" data-col="1"><button class="cube-quantity-badge" aria-label="Quantity and alternatives">×64</button></div></div><div data-face="back"><div data-craft-cell="true" data-row="1" data-col="1"><span class="cube-quantity-badge">×2</span></div></div>';
 const original=object.querySelector('button'),click=vi.fn();original.addEventListener('click',click);
 const overlay=mountCountBadges(scene,object,()=>{});
 overlay.draw(setup(),new Map());
 const badge=scene.querySelector('.cube-count-screen-badge');
 expect(badge.textContent).toBe('64');expect(badge.getAttribute('aria-label')).toBe('Quantity and alternatives');expect(scene.querySelectorAll('.cube-count-screen-badge')).toHaveLength(1);
 expect(original.hasAttribute('data-nei3d-count')).toBe(true);
 badge.click();expect(click).toHaveBeenCalledTimes(1);
 original.textContent='или';overlay.draw(setup(),new Map());expect(badge.textContent).toBe('или');
 overlay.draw(setup(new T.Euler(0,Math.PI,0)),new Map());expect(scene.querySelector('.cube-count-screen-badge').textContent).toBe('2');
 overlay.clear();expect(original.hasAttribute('data-nei3d-count')).toBe(false);expect(scene.querySelectorAll('.cube-count-screen-badge')).toHaveLength(0);
 overlay.dispose();expect(scene.querySelector('.cube-count-screen-overlay')).toBeNull();
});

test('overlapping labels move slightly apart while keeping their own corners',()=>{
 const labels=[{element:document.createElement('span'),point:{x:80,y:80,facing:1},w:24,h:15},{element:document.createElement('span'),point:{x:90,y:82,facing:.3},w:24,h:15}];
 arrangeCountBadges(labels,200,200);
 expect(labels[0].element.style.left).toBe('80px');
 const x=parseFloat(labels[1].element.style.left),y=parseFloat(labels[1].element.style.top);
 expect(Math.abs(x-90)).toBeLessThanOrEqual(16);expect(Math.abs(y-82)).toBeLessThanOrEqual(16);
 expect(Math.abs(x-80)>=24 || Math.abs(y-80)>=15).toBe(true);
});