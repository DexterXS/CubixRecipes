import { test } from 'vitest';
import assert from 'node:assert/strict';
import * as T from '../public/nei3d-viewer/vendor/build/three.module.min.js';
import { createTemplate, placeTemplate } from '../public/nei3d-viewer/cube-overlay.js';
const normals={front:[0,0,1],back:[0,0,-1],left:[-1,0,0],right:[1,0,0],top:[0,1,0],bottom:[0,-1,0]};
const close=(a,b)=>assert.ok(Math.abs(a-b)<1e-6,`${a} != ${b}`);
function model(x,y,z){const mesh=new T.Mesh(new T.BoxGeometry(x,y,z));mesh.position.set(1,2,3);return mesh;}
for(const [face,xyz] of Object.entries(normals))test(`volume stands on ${face} with its base parallel to the face`,()=>{
 const t=createTemplate(model(2,4,1),'cube');const m=placeTemplate(t,{face,row:1,col:1});m.updateMatrixWorld(true);
 const n=new T.Vector3(...xyz),rot=m.children[0].children[0].getWorldQuaternion(new T.Quaternion());
 const nativeUp=new T.Vector3(0,1,0).applyQuaternion(rot);close(nativeUp.dot(n),1);
 const bounds=new T.Box3().setFromObject(m),points=[];
 for(const x of [bounds.min.x,bounds.max.x])for(const y of [bounds.min.y,bounds.max.y])for(const z of [bounds.min.z,bounds.max.z])points.push(new T.Vector3(x,y,z).dot(n));
 close(Math.min(...points),.5015);close(Math.max(...points),.5015+t.depth);close(t.depth,.225);
});
test('flat sprites retain their face-on orientation and small thickness',()=>{
 const t=createTemplate(model(2,4,.1),'sprite');const m=placeTemplate(t,{face:'top',row:0,col:2});m.updateMatrixWorld(true);
 const q=m.children[0].children[0].getWorldQuaternion(new T.Quaternion());
 close(new T.Vector3(0,0,1).applyQuaternion(q).dot(new T.Vector3(0,1,0)),1);close(t.depth,.1*.245/4);
 const bounds=new T.Box3().setFromObject(m);close(bounds.min.y,.5015);close(bounds.getCenter(new T.Vector3()).x,1/3);close(bounds.getCenter(new T.Vector3()).z,-1/3);
});
