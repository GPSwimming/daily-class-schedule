// Real Chromium + two independent browser profiles; ALL external requests intercepted.
// No production or staging credentials/data are accessed.
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { cp, mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { spawn, execFileSync } from 'node:child_process';
const root = await mkdtemp(join(tmpdir(),'swim-browser-test-'));
const url='http://127.0.0.1:4173/';
const stamp=version=>execFileSync(process.execPath,[resolve('scripts/stamp-deployment.mjs'),version,join(root,'dist')]);
const snapshot=()=>({revision:48,updated_at:new Date().toISOString(),students:[],suite:{
 settings:{brandName:'Synthetic swim club',coachName:'Test coach',accountType:'游泳學校',lowBalance:2,contactEmail:'',contactPhone:'',theme:'light'},
 lessonBookings:[],payments:[],accounts:[],poolLocations:[],courses:[],rooms:[],hiddenReferenceCourses:[],
 bookingOptions:{onlineBooking:true,preventOverlap:true,bufferMinutes:10,openHour:7,closeHour:22},
 studentNumberCounters:{},manualItems:[],products:[],announcements:[],catalog:{courses:[],locations:[]}
}});
let data=snapshot(), writes=0;
const pause=ms=>new Promise(r=>setTimeout(r,ms));
async function until(fn,label,ms=18000){const end=Date.now()+ms;while(Date.now()<end){if(await fn())return;await pause(150);}throw Error('Timed out: '+label);}
let browser,server;
const errors=[];
try {
 await cp(resolve('dist'),join(root,'dist'),{recursive:true});
 await cp(resolve('serve.mjs'),join(root,'serve.mjs'));
 stamp('a'.repeat(40));
 server=spawn(process.execPath,['serve.mjs'],{cwd:root,stdio:'ignore'});
 await until(async()=>{try{return (await fetch(url)).ok;}catch{return false;}},'test server');
 browser=await chromium.launch({headless:true});
 async function device(viewport,isMobile){
  const context=await browser.newContext({viewport,isMobile,hasTouch:isMobile,deviceScaleFactor:1});
  let offline=false;
  await context.route('**/*',async route=>{
   const req=route.request(),requestUrl=req.url();
   if(requestUrl.startsWith(url))return route.continue();
   if(!requestUrl.includes('/functions/v1/swim-admin-gateway'))return route.abort();
   if(offline)return route.abort();
   const headers={'access-control-allow-origin':'http://127.0.0.1:4173','access-control-allow-methods':'POST, OPTIONS','access-control-allow-headers':'authorization,content-type'};
   if(req.method()==='OPTIONS')return route.fulfill({status:204,headers});
   const body=req.postDataJSON();let reply,status=200;
   switch(body.action){
    case 'login':reply={accessToken:'synthetic-token',expiresIn:3600,role:'admin'};break;
    case 'check':reply={role:'admin'};break;
    case 'catalog':reply=data.suite.catalog;break;
    case 'data-read':reply={data:structuredClone(data),syncProtocol:2};break;
    case 'data-status':reply={revision:data.revision,updatedAt:data.updated_at,syncProtocol:2};break;
    case 'data-patch':
     if(body.revision!==data.revision){status=409;reply={message:'conflict'};break;}
     assert.ok(!('suite' in body)&&!('students' in body),'no full snapshot upload');
     if(body.changes.fields)Object.assign(data.suite,body.changes.fields);
     data.revision++;data.updated_at=new Date().toISOString();writes++;
     reply={revision:data.revision,updatedAt:data.updated_at};break;
    default:reply={ok:true,items:[],attendance:[],leaveRequests:[]};
   }
   return route.fulfill({status,headers,contentType:'application/json',body:JSON.stringify(reply)});
  });
  const page=await context.newPage();
  page.on('pageerror',err=>errors.push(String(err)));
  await page.goto(url);
  await page.locator('#admin-email').fill('synthetic@example.invalid');
  await page.locator('#admin-password').fill('synthetic-password');
  await page.locator('#auth-consent').check();
  await page.locator('#admin-login-submit').click();
  await page.locator('#feature-grid [data-module="settings"]').click();
  await until(async()=> (await page.locator('#cloud-sync-status').textContent()).includes('已同步雲端版本'),'initial cloud sync');
  assert.ok(await page.locator('[data-cloud-preference="upload"]').isChecked());
  assert.ok(await page.locator('[data-cloud-preference="download"]').isChecked());
  assert.ok(await page.locator('[data-cloud-preference="update"]').isChecked());
  assert.ok(await page.evaluate(()=> document.documentElement.scrollWidth<=innerWidth+2),'settings no horizontal overflow');
  await page.locator('.bottom-nav [data-module="payments"]').click();
  const record=page.locator('#payment-record-top'), recordMenu=page.locator('#payment-record-menu'), config=page.locator('#payment-settings-toggle'), configMenu=page.locator('#payment-settings-menu');
  assert.equal(await recordMenu.isVisible(),false);
  await record.click();
  await recordMenu.waitFor({state:'visible'});
  assert.deepEqual(await recordMenu.locator('button').allTextContents(),['追繳課堂','新生報堂','舊生續堂','自訂課堂']);
  assert.equal(await record.getAttribute('aria-expanded'),'true');
  await page.waitForTimeout(200);
  const bounds=await recordMenu.boundingBox(), trigger=await record.boundingBox();
  assert.ok(bounds.y>=trigger.y+trigger.height,'opens downwards');
  assert.ok(bounds.x>=0 && bounds.x+bounds.width<=viewport.width,'menu fits viewport');
  assert.equal(await recordMenu.evaluate(el=>getComputedStyle(el).borderRadius),'12px');
  assert.ok(await page.evaluate(()=> document.documentElement.scrollWidth<=innerWidth+2),'payments no horizontal overflow');
  await record.click();assert.equal(await recordMenu.isVisible(),false);
  await record.click();await config.click();assert.equal(await recordMenu.isVisible(),false);assert.equal(await configMenu.isVisible(),true);
  await record.click();assert.equal(await configMenu.isVisible(),false);assert.equal(await recordMenu.isVisible(),true);
  await page.keyboard.press('Escape');assert.equal(await recordMenu.isVisible(),false);assert.equal(await record.getAttribute('aria-expanded'),'false');
  assert.equal(await recordMenu.locator('[aria-disabled="true"]').count(),4);
  await record.click();await page.locator('.bottom-nav [data-action="go-home"]').click();assert.equal(await recordMenu.isVisible(),false);
  await page.locator('.bottom-nav [data-module="payments"]').click();
  assert.equal(await recordMenu.isVisible(),false);
  const workbench=page.frameLocator('.billing-workbench-frame');
  await workbench.locator('#mobile-nav').waitFor({state:'visible'});
  assert.equal(await workbench.locator('#mobile-nav').inputValue(),'home');
  assert.equal(await page.locator('[data-action="add-payment"]').count(),0);
  await workbench.locator('#mobile-nav').selectOption('draft');
  await workbench.locator('.heading [data-action="go-home"]').click();
  await page.evaluate(()=>{window.__r6ExitDiagnostics=[];window.addEventListener('message',e=>{if(e.data?.type==='gp-billing-exit')window.__r6ExitDiagnostics.push({origin:e.origin,sourceMatches:e.source===document.querySelector('.billing-workbench-frame')?.contentWindow,module:document.body.dataset.module});},true);});
  await workbench.locator('[data-action="exit-workbench"]').click();
  try{await page.locator('#feature-grid').waitFor({state:'visible',timeout:5000});}
  catch(e){console.log('R6 EXIT DIAGNOSTICS',await page.evaluate(()=>({messages:window.__r6ExitDiagnostics,module:document.body.dataset.module,frame:document.querySelector('.billing-workbench-frame')?.src,homeHidden:document.querySelector('#home-view')?.hidden})),errors);throw e;}
  await page.locator('#feature-grid [data-module="settings"]').click();
  console.log('PASS: payment dropdown '+viewport.width+'px, mutually exclusive menus, Escape, navigation, inline R6 entry.');
  return {page,context,setOffline:v=>offline=v};
 }
 const phone=await device({width:390,height:844},true);
 const desktop=await device({width:1440,height:900},false);
 const name=d=>d.page.locator('#settings-form [name="brandName"]');
 const save=async(d,value)=>{await name(d).fill(value);await d.page.locator('#settings-form button[type=submit]').click();};
 await save(phone,'Phone auto sync');
 await until(()=>data.suite.settings.brandName==='Phone auto sync','auto upload');
 await desktop.page.evaluate(()=>window.dispatchEvent(new Event('focus')));
 await until(async()=>await name(desktop).inputValue()==='Phone auto sync','desktop auto download');
 await name(desktop).fill('Unsaved desktop draft');
 await save(phone,'Phone next change');
 await until(()=>data.suite.settings.brandName==='Phone next change','second upload');
 await desktop.page.evaluate(()=>window.dispatchEvent(new Event('focus')));
 await pause(1000);assert.equal(await name(desktop).inputValue(),'Unsaved desktop draft','protect draft');
 await desktop.context.close();
 // Offline edits stay on device and retry on reconnect without manual upload.
 phone.setOffline(true);await save(phone,'Offline saved on phone');
 await pause(1200);assert.equal(data.suite.settings.brandName,'Phone next change');
 assert.ok((await phone.page.evaluate(()=>localStorage.getItem('swim-class-suite.v2'))).includes('Offline saved on phone'));
 phone.setOffline(false);
 await phone.page.evaluate(()=>window.dispatchEvent(new Event('online')));
 await until(()=>data.suite.settings.brandName==='Offline saved on phone','retry on reconnect');
 await until(async()=> (await phone.page.locator('#cloud-sync-status').textContent()).includes('已同步雲端版本'),'clean after retry');
 stamp('b'.repeat(40));
 // Focus checks can defer while syncing; a later focus repeats without refreshing blindly.
 await until(async()=>{await phone.page.evaluate(()=>window.dispatchEvent(new Event('focus'))).catch(()=>{});return phone.page.url().includes('__app_version='+'b'.repeat(40));},'automatic version reload',25000);
 await phone.page.locator('#settings-form').waitFor({state:'visible'});
 assert.equal(await name(phone).inputValue(),'Offline saved on phone','same page and session retained');
 assert.equal(await phone.page.evaluate(()=>sessionStorage.getItem('swim-class-update-handoff.v1')),null,'one-time handoff consumed');
 assert.ok(writes>=3);
 assert.deepEqual(errors,[],'no JavaScript errors');
 console.log('PASS: 390px mobile + 1440px desktop, real Chromium auto sync, draft protection, offline retry, deployment update, preserved session, no horizontal overflow.');
}finally{
 await browser?.close();
 server?.kill();
 await rm(root,{recursive:true,force:true});
}
