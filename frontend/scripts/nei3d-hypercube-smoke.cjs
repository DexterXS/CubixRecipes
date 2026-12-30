// Browser regression: real exported assets, real WebGL, rotated CSS faces;
// all requests intercepted, no dev server and no production data written.
const fs=require('fs'),path=require('path'),assert=require('assert');
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const web=process.env.NEI3D_FIXTURE_WEB;if(!web)throw Error('Set NEI3D_FIXTURE_WEB');
const pub=path.resolve(__dirname,'../public'),site='https://nei3d.test',version='a'.repeat(24);
const db=JSON.parse(fs.readFileSync(path.join(web,'catalog.json'))),assets={};
for(const [i,id] of ['minecraft:stone','cubix_trading:market','cubixbackpack:backpack'].entries()){
 const row=db.rows.find(r=>r.id===id&&r.meta===0&&r.asset!=null);if(!row)throw Error('Missing fixture '+id);assets[i+1]={name:id,model:db.assets[row.asset]};
}
const css=fs.readFileSync(path.resolve(__dirname,'../src/components/CubeGrid.css'),'utf8');
const faces=['front','back','left','right','top','bottom'],colors=['yellow','pink','red','cyan','white','green'];
const type=p=>p.endsWith('.html')?'text/html':p.endsWith('.js')?'application/javascript':p.endsWith('.png')?'image/png':p.endsWith('.json')?'application/json':'text/plain';
function board(id){return `<div class="cube-grid is-mobile" style="width:340px;container-type:inline-size" id="${id}"><div class="cube-3d-preview"><div class="cube-3d-scene" style="--cube-size:164px"><div class="cube-3d-object" style="--cube-rotation-x:-18deg;--cube-rotation-y:-24deg">${faces.map((f,i)=>`<div data-face="${f}" data-face-color="${colors[i]}" class="cube-3d-face cube-3d-face-${f}"><div class="grid-wrap">${Array.from({length:3},(_,r)=>`<div class="grid-row">${Array.from({length:3},(_,c)=>`<div class="grid-cell is-filled" data-craft-cell="true" data-row="${r}" data-col="${c}"><div class="cell-icon-slot"><span class="item-sprite">◆</span></div><span class="cube-quantity-badge">${r===c?"\u00d7"+(r+1)*16:"\u00d72"}</span></div>`).join('')}</div>`).join('')}</div></div>`).join('')}</div></div></div></div>`}
const html=`<!doctype html><meta charset="utf-8"><style>body{background:#121927;color:white;display:flex;gap:12px;padding:20px}.grid-cell{display:grid;place-items:center;box-sizing:border-box}.cell-icon-slot{display:grid;place-items:center}${css}</style>${board('a')}${board('b')}`;
(async()=>{const browser=await chromium.launch({executablePath:process.env.CHROME_PATH||'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',headless:true,args:['--use-angle=swiftshader','--enable-unsafe-swiftshader']});try{
 const p=await browser.newPage({viewport:{width:850,height:420}}),errors=[];p.on('pageerror',e=>errors.push(String(e)));
 await p.route(site+'/**',async route=>{const u=new URL(route.request().url()),prefix='/api/admin/nei3d/files/';if(u.pathname==='/')return route.fulfill({contentType:'text/html',body:html});
 if(u.pathname.startsWith(prefix)){if(route.request().headers()['x-server-id']!=='hitech'||u.searchParams.get('server')!=='hitech'||u.searchParams.get('version')!==version)return route.fulfill({status:403,body:'forbidden'});let rel=decodeURIComponent(u.pathname.slice(prefix.length));if(!/^(models|textures|icons)\/[^/\\]+$/.test(rel))return route.fulfill({status:404});let f=path.join(web,rel);return route.fulfill({contentType:type(f),body:fs.readFileSync(f),headers:{'Cache-Control':'private, no-store'}})}
 if(u.pathname.startsWith('/nei3d-viewer/')){const f=path.join(pub,u.pathname.slice(1));return route.fulfill({contentType:type(f),body:fs.readFileSync(f)})}return route.fulfill({status:404})});
 await p.goto(site+'/');await p.evaluate(async({assets,version,faces})=>{const {mountCubeOverlay}=await import('/nei3d-viewer/cube-overlay.js');window.loads=0;window.overlays=[];for(const id of ['a','b']){const el=document.querySelector(`#${id} .cube-3d-scene`),cube=el.querySelector('.cube-3d-object');const overlay=mountCubeOverlay(el,cube,{base:'/api/admin/nei3d/files/',server:'hitech',version},async key=>{window.loads++;return assets[key]??{model:null}});window.overlays.push(overlay);overlay.update(faces.flatMap(face=>[{face,row:0,col:0,key:1},{face,row:1,col:1,key:2},{face,row:2,col:2,key:3}]).concat([{face:'front',row:0,col:2,key:999}]));}}, {assets,version,faces});
 await p.waitForFunction(()=>[...document.querySelectorAll('.cube-mini-model-overlay')].every(c=>Number(c.dataset.modelCount)===18),{timeout:30000});
 const before=await p.evaluate(()=>{const canvas=document.querySelector('#a canvas');const px=canvas.getContext('2d').getImageData(0,0,canvas.width,canvas.height).data;let visible=0;for(let i=3;i<px.length;i+=4)if(px[i])visible++;return {png:canvas.toDataURL(),visible,loadCount:window.loads,marked:document.querySelectorAll('[data-nei3d-mini]').length,pointer:getComputedStyle(canvas).pointerEvents}});
 assert(before.visible>500);assert.equal(before.loadCount,8);assert.equal(before.marked,36);assert.equal(before.pointer,'none');
 assert.equal(await p.locator('#a .cube-count-screen-badge').count(),27);
 assert.equal(await p.locator('#a .cube-count-screen-badge').filter({hasText:'48'}).count(),3);
 assert.equal(await p.locator('#a .cube-quantity-badge[data-nei3d-count]').count(),54);
 assert((await p.locator('#a .cube-count-screen-badge').first().evaluate(el=>getComputedStyle(el).fontSize))==='14px');
 assert.equal(await p.locator('#a [data-face=front] [data-row="0"][data-col="2"]').getAttribute('data-nei3d-mini'),null);
 await p.screenshot({path:process.env.NEI3D_CUBE_SCREENSHOT||path.join(process.cwd(),'hypercube-smoke.png')});
 await p.evaluate(()=>{const cube=document.querySelector('#a .cube-3d-object');cube.style.setProperty('--cube-rotation-y','90deg');window.overlays[0].refresh()});await p.waitForTimeout(300);
 const after=await p.evaluate(()=>document.querySelector('#a canvas').toDataURL());assert.notEqual(before.png,after);
 await p.evaluate(faces=>window.overlays[0].update(faces.flatMap(face=>Array.from({length:9},(_,i)=>({face,row:Math.floor(i/3),col:i%3,key:i%3+1})))),faces);
 await p.waitForFunction(()=>Number(document.querySelector('#a canvas').dataset.modelCount)===54);
 assert.equal(await p.locator('#a [data-nei3d-mini]').count(),54);
 if(process.env.NEI3D_DENSE_SCREENSHOT){await p.evaluate(()=>{const cube=document.querySelector('#a .cube-3d-object');cube.style.setProperty('--cube-rotation-y','-24deg');window.overlays[0].refresh()});await p.waitForTimeout(300);await p.screenshot({path:process.env.NEI3D_DENSE_SCREENSHOT});}
 assert.equal(await p.evaluate(()=>window.loads),8);

 await p.evaluate(()=>window.overlays[0].dispose());assert.equal(await p.locator('#a canvas').count(),0);assert.equal(await p.locator('#a [data-nei3d-mini]').count(),0);assert.equal(await p.locator('#a .cube-count-screen-overlay').count(),0);assert.equal(await p.locator('#a [data-nei3d-count]').count(),0);assert.equal(await p.locator('#b canvas').count(),1);
 await p.evaluate(()=>window.overlays[1].dispose());assert.equal(await p.locator('canvas').count(),0);assert.equal(await p.locator('[data-nei3d-mini]').count(),0);
 if(errors.length)throw Error(errors.join('\n'));console.log('PASS real model geometry, all 54 slots, per-card dedup, rotation, fallback and disposal');
 }finally{await browser.close()}})().catch(e=>{console.error(e);process.exit(1)});
