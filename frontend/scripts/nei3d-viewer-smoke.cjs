// Optional browser regression using the real local exported model; no localhost/dev server.
const fs=require('fs');const path=require('path');const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const web=process.env.NEI3D_FIXTURE_WEB;if(!web)throw Error('Set NEI3D_FIXTURE_WEB to the exporter web folder');
const pub=path.resolve(__dirname,'../public'),site='https://nei3d.test',version='a'.repeat(24),resourcePrefix=process.env.NEI3D_ACTIVE_SMOKE?'/api/nei3d/files/':'/api/admin/nei3d/files/';
const db=JSON.parse(fs.readFileSync(path.join(web,'catalog.json')));
const type=p=>p.endsWith('.html')?'text/html':p.endsWith('.js')?'application/javascript':p.endsWith('.png')?'image/png':p.endsWith('.json')?'application/json':'text/plain';
(async()=>{const browser=await chromium.launch({executablePath:process.env.CHROME_PATH||'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',headless:true,args:['--use-angle=swiftshader','--enable-unsafe-swiftshader']});try{const p=await browser.newPage({viewport:{width:900,height:600}}),errors=[];p.on('pageerror',e=>errors.push(String(e)));
 await p.route(site+'/**',async route=>{
  const u=new URL(route.request().url());
  if(u.pathname==='/')return route.fulfill({contentType:'text/html',body:'<iframe id="preview" src="/nei3d-viewer/index.html" style="width:100%;height:500px"></iframe>'});
  if(u.pathname.startsWith(resourcePrefix)){
    if(route.request().headers()['x-server-id']!=='hitech'||u.searchParams.get('server')!=='hitech'||u.searchParams.get('version')!==version)return route.fulfill({status:403,body:'forbidden'});
    const rel=decodeURIComponent(u.pathname.slice(resourcePrefix.length));if(!/^(models|textures|icons)\/[^/\\]+$/.test(rel))return route.fulfill({status:404});
    const f=path.join(web,rel);return route.fulfill({contentType:type(f),body:fs.readFileSync(f),headers:{'Cache-Control':'private, no-store'}})
  }
  if(u.pathname.startsWith('/nei3d-viewer/')){
    const f=path.join(pub,u.pathname.slice(1));return route.fulfill({contentType:type(f),body:fs.readFileSync(f)})
  }
  return route.fulfill({status:404})
 });
 await p.goto(site+'/');const frame=p.frameLocator('#preview');await frame.locator('canvas').waitFor();
 for(const id of ['cubix_trading:market','cubixbackpack:backpack']){
  const r=db.rows.find(r=>r.id===id&&r.meta===0),a=db.assets[r.asset];
  await p.evaluate(({asset,name,version,base})=>document.querySelector('iframe').contentWindow.postMessage({type:'cubix-nei3d:show',asset,name,base,server:'hitech',version},location.origin),{asset:a,name:r.name,version,base:resourcePrefix});
  // The actual model renderer reports only after loading and drawing the geometry.
  await frame.locator('#hint').filter({hasText:r.name}).waitFor({timeout:30000});
  const result=await p.frames()[1].evaluate(()=>window.nei3dRendered);
  if(!result||result.kind!==a.kind)throw Error(id+' not rendered: '+JSON.stringify(result));console.log('Rendered real',id,result.kind);
 }
 if(errors.length)throw Error(errors.join('\n'));console.log('PASS isolated 3D viewer');
}finally{await browser.close()}})().catch(e=>{console.error(e);process.exit(1)});
