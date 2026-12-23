// Real Chromium + two independent browser profiles; ALL external requests intercepted.
// No production or staging credentials/data are accessed.
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { cp, mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { spawn, execFileSync } from 'node:child_process';
const root = await mkdtemp(join(tmpdir(),'swim-browser-test-'));
const url='http://127.0.0.1:4189/';
const stamp=version=>execFileSync(process.execPath,[resolve('scripts/stamp-deployment.mjs'),version,join(root,'dist')]);
const snapshot=()=>({revision:48,updated_at:new Date().toISOString(),students:[{id:'synthetic-payer',name:'Synthetic payer',enrollmentStatus:'paid',studentNumber:'K270001',prepaid:4,remaining:1,unpaidLessons:0,history:[],status:'active',weekday:2,time:'17:00',nextTime:'17:00',nextDate:'',ageGroup:'6 - 11',enrollments:[]}],suite:{
 settings:{brandName:'Synthetic swim club',coachName:'Test coach',accountType:'游泳學校',lowBalance:2,contactEmail:'',contactPhone:'',theme:'light'},
 lessonBookings:[],payments:[{id:'synthetic-existing-payment',studentId:'synthetic-payer',studentName:'Synthetic payer',amount:100,lessons:4,date:'2026-01-01',method:'轉數快',note:'synthetic existing',receiptNo:'TEST-OLD-001'}],accounts:[],poolLocations:[],courses:[],rooms:[],hiddenReferenceCourses:[],
 bookingOptions:{onlineBooking:true,preventOverlap:true,bufferMinutes:10,openHour:7,closeHour:22},
 studentNumberCounters:{},manualItems:[],products:[],announcements:[],catalog:{courses:[],locations:[]}
}});
let data=snapshot(), writes=0, blockedPreviewRequests=0;
const pause=ms=>new Promise(r=>setTimeout(r,ms));
async function until(fn,label,ms=18000){const end=Date.now()+ms;while(Date.now()<end){if(await fn())return;await pause(150);}throw Error('Timed out: '+label);}
let browser,server;
const errors=[];
try {
 await cp(resolve('dist'),join(root,'dist'),{recursive:true});
 await cp(resolve('serve.mjs'),join(root,'serve.mjs'));
 stamp('a'.repeat(40));
 server=spawn(process.execPath,['serve.mjs'],{cwd:root,stdio:'ignore',env:{...process.env,PORT:'4189'}});
 await until(async()=>{try{return (await fetch(url)).ok;}catch{return false;}},'test server');
 browser=await chromium.launch({headless:true,...((process.env.CHROMIUM_PATH)?{executablePath:process.env.CHROMIUM_PATH}:{}),args:["--no-sandbox"]});
 async function device(viewport,isMobile){
  const context=await browser.newContext({viewport,isMobile,hasTouch:isMobile,deviceScaleFactor:1});
  let offline=false;
  await context.route('**/*',async route=>{
   const req=route.request(),requestUrl=req.url();
   if(requestUrl.startsWith(url))return route.continue();
   if(req.frame().url().includes('/billing-workbench/')) { blockedPreviewRequests++; return route.abort(); }
   if(!requestUrl.includes('/functions/v1/swim-admin-gateway'))return route.abort();
   if(offline)return route.abort();
   const headers={'access-control-allow-origin':'http://127.0.0.1:4189','access-control-allow-methods':'POST, OPTIONS','access-control-allow-headers':'authorization,content-type'};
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
     const apply=(rows,delta)=>{
       const byId=new Map(rows.map(row=>[row.id,row]));
       for(const id of delta.remove){assert.ok(!byId.has(id),'No existing record should be removed in this test')}
       for(const row of delta.upsert)byId.set(row.id,row);
       return delta.order.map(id=>{assert.ok(byId.has(id));return byId.get(id)});
     };
     if(body.changes.students)data.students=apply(data.students,body.changes.students);
     for(const [key,delta] of Object.entries(body.changes.collections||{})){
       assert.equal(key,'payments','Only original formal payment should change collection');
       data.suite[key]=apply(data.suite[key],delta);
     }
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
  // All normal payment navigation must open original production renderer.
  await page.locator('.bottom-nav [data-module="payments"]').click();
  const legacy=page.locator('#module-actions [data-action="add-payment"]');
  const preview=page.locator('#module-actions [data-action="open-billing-preview"]');
  assert.equal(await page.locator('.billing-workbench-frame').count(),0);
  assert.ok(await legacy.isVisible());assert.ok(await preview.isVisible());
  assert.ok(await page.getByRole('heading',{name:'續費跟進'}).isVisible());
  assert.ok(await page.getByRole('heading',{name:'收款及收據'}).isVisible());
  assert.ok(await page.locator('#payment-top-actions').isVisible());
  const record=page.locator('#payment-record-top'), config=page.locator('#payment-settings-toggle');
  await record.click();
  assert.deepEqual(await page.locator('#payment-record-menu button').allTextContents(),['追繳課堂','新生報堂','舊生續堂','自訂課堂']);
  await record.click();await config.click();
  assert.ok(await page.locator('#payment-settings-menu').isVisible());await config.click();
  const before=structuredClone(data),beforeWrites=writes;
  const localBefore=await page.evaluate(()=>[localStorage.getItem('swim-class-balance.v1'),localStorage.getItem('swim-class-suite.v2')]);
  await page.screenshot({path:resolve('inline-legacy-'+viewport.width+'.png')});
  await preview.click();
  const frame=page.frameLocator('.billing-workbench-frame');
  const nav=frame.locator('#mobile-nav');
  const desktop = viewport.width >= 760;
  const workbenchNav=frame.locator('#nav');
  const navigate=async value=>{if(desktop)await workbenchNav.locator('[data-action="go-'+value+'"]').click();else await nav.selectOption(value);};
  const waitNav=()=> (desktop?workbenchNav:nav).waitFor({state:'visible'});
  await waitNav();
  assert.equal(await nav.inputValue(),'home');
  assert.equal(await page.locator('.module-heading').isVisible(),false);
  assert.equal(await page.locator('#payment-top-actions').isVisible(),false);
  assert.equal(await page.locator('.bottom-nav').isVisible(),false);
  assert.ok(await page.getByRole('button',{name:'返回泳堂管家主頁'}).isVisible());
  assert.ok(await page.getByText('R6 隔離測試 · 不可正式收款或入帳').isVisible());
  assert.equal(await frame.locator('.top').isVisible(),false);
  assert.equal(await frame.locator('#nav').isVisible(),desktop);
  assert.equal(await nav.isVisible(),!desktop);
  assert.equal(await workbenchNav.locator('button').count(),10);
  assert.equal(await frame.locator('body').evaluate(el=>getComputedStyle(el).getPropertyValue('--canvas').trim()),'#f7f6f2');
  assert.equal(await page.locator('.billing-workbench-frame').getAttribute('sandbox'),'allow-scripts allow-modals allow-downloads');
  const isolated=await frame.locator('body').evaluate(async()=>{
    let parentDenied=false,storageDenied=false,networkDenied=false;
    try{void window.parent.document.body}catch{parentDenied=true}
    try{void window.localStorage.length}catch{storageDenied=true}
    try{await fetch('https://example.invalid/r6-isolation-probe')}catch{networkDenied=true}
    return {parentDenied,storageDenied,networkDenied,api:typeof window.AdminAuth};
  });
  assert.deepEqual(isolated,{parentDenied:true,storageDenied:true,networkDenied:true,api:'undefined'});
  assert.equal(blockedPreviewRequests,0,'CSP must prevent request before network');
  const actual=await nav.locator('option').evaluateAll(es=>es.map(e=>e.value));
  assert.deepEqual(actual,['home','draft','parent','verify','receipts','student','journal','bank','audit','templates']);
  for(const value of actual){
    await navigate(value);
    await frame.locator('#main h1').first().waitFor();
    assert.equal(await nav.inputValue(),value);
    assert.ok(await frame.locator('body').evaluate(el=>el.scrollWidth<=el.clientWidth+2),value+' iframe horizontal overflow');
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+2),value+' host horizontal overflow');
    if(value==='draft'){
      const course=frame.locator('#courseId'),pool=frame.locator('#poolId'),en=frame.locator('#enrollmentId');
      for(const mode of ['normal','H03','H02','H01']){
       await frame.locator('#mode').selectOption(mode);
       assert.equal(await course.locator('option').count(),9);
       assert.equal(await pool.locator('option').count(),12);
      }
      await frame.locator('#scene').selectOption('NEW');
      assert.equal(await pool.locator('option').count(),12);
      await pool.selectOption('pool:'+encodeURIComponent('觀塘游泳池'));
      await course.selectOption('COURSE-1');
      assert.equal(await pool.inputValue(),'pool:'+encodeURIComponent('觀塘游泳池'));
      await en.selectOption('EN-6');
      await course.selectOption('COURSE-2');
      assert.equal(await en.inputValue(),'');
      await en.selectOption('EN-5');
      await pool.selectOption('pool-private:oasis');
      assert.equal(await en.locator('option').count(),1);
      assert.ok(await frame.getByText('沒有符合這兩個條件的學生。').isVisible());
      await page.screenshot({path:resolve('inline-draft-'+viewport.width+'.png')});
    }
  }
  // Issue a real SAMPLE in the iframe; the host never receives or persists it.
  await navigate('draft');
  await frame.locator('#scene').selectOption('NEW');
  await frame.locator('#courseId').selectOption('COURSE-1');
  await frame.locator('#poolId').selectOption('pool:'+encodeURIComponent('觀塘游泳池'));
  await frame.locator('#enrollmentId').selectOption({label:'示範學員 A'});
  await frame.locator('#issue-button').click();
  assert.equal(await frame.locator('body').evaluate(()=>window.__m0.state().invoices.length),1);
  await navigate('home');
  await page.screenshot({path:resolve('inline-overview-'+viewport.width+'.png')});
  await page.evaluate(()=>window.dispatchEvent(new MessageEvent('message',{origin:'null',data:{type:'gp-billing-exit'}})));
  assert.equal(await (desktop?workbenchNav:nav).isVisible(),true);
  await page.locator('.billing-workbench-exit').click();
  assert.equal(await page.locator('.billing-workbench-frame').count(),0);
  assert.ok(await legacy.isVisible());assert.ok(await page.locator('#payment-top-actions').isVisible());
  await page.waitForTimeout(1200);
  assert.equal(writes,beforeWrites);assert.deepEqual(data,before);
  assert.deepEqual(await page.evaluate(()=>[localStorage.getItem('swim-class-balance.v1'),localStorage.getItem('swim-class-suite.v2')]),localBefore);
  // Home card also defaults to official payment; reentry really clears SAMPLE.
  await page.locator('.bottom-nav [data-action="go-home"]').click();
  await page.locator('#feature-grid [data-module="payments"]').click();
  assert.ok(await legacy.isVisible());assert.equal(await page.locator('.billing-workbench-frame').count(),0);
  await preview.click();await waitNav();
  assert.equal(await frame.locator('body').evaluate(()=>window.__m0.state().invoices.length),0);
  await page.getByRole('button',{name:'返回泳堂管家主頁'}).click();
  assert.ok(await page.locator('#feature-grid').isVisible());
  assert.ok(await page.locator('.bottom-nav').isVisible());
  await page.locator('#feature-grid [data-module="schedule"]').click();
  assert.equal(await page.locator('.billing-workbench-frame').count(),0);
  await page.locator('.bottom-nav [data-module="payments"]').click();
  assert.ok(await legacy.isVisible());
  // Original collection form still makes one real APP record against synthetic mock gateway.
  await legacy.click();
  await page.locator('#form-dialog [name="amount"]').fill('123');
  await page.locator('#form-dialog [name="lessons"]').fill('2');
  const dateField=page.locator('#form-dialog [name="date"]');
  assert.equal(await dateField.evaluate(el=>getComputedStyle(el).opacity),'1','native date field must be visible');
  assert.notEqual(await dateField.evaluate(el=>getComputedStyle(el).position),'absolute','native date field must stay in its own control');
  await dateField.fill('2026-12-23');
  await page.locator('#form-submit').click();
  await until(()=>data.suite.payments.length===before.suite.payments.length+1,'original payment confirmed by mock gateway');
  assert.equal(writes,beforeWrites+1);
  assert.deepEqual(data.suite.payments.slice(0,-1),before.suite.payments);
  assert.equal(data.suite.payments.at(-1).amount,123);
  assert.equal(data.suite.payments.at(-1).lessons,2);
  assert.equal(data.students[0].remaining,before.students[0].remaining+2);
  assert.equal(data.students[0].prepaid,before.students[0].prepaid+2);
  const receiptId=data.suite.payments.at(-1).id;
  await until(async()=>await page.locator('[data-action="view-receipt"][data-id="'+receiptId+'"]').count()===1,'original receipt in history');
  await page.waitForTimeout(600);
  await page.locator('[data-action="view-receipt"][data-id="'+receiptId+'"]').click();
  await page.locator('#receipt-dialog').waitFor({state:'visible'});
  assert.ok((await page.locator('#receipt-content').textContent()).includes(data.suite.payments.at(-1).receiptNo));
  await page.locator('#receipt-dialog [data-close="receipt-dialog"]').first().click();
  await page.screenshot({path:resolve('inline-legacy-paid-'+viewport.width+'.png')});
  console.log('PASS default official payment, original receipt and one payment delta, no R6 writes, opaque sandbox/CSP, reset, ten routes, '+viewport.width);
  await context.close();

 }
 await device({width:390,height:844},true);
 await device({width:1440,height:900},false);
 assert.deepEqual(errors,[]);
 assert.equal(writes,2);
} finally {await browser?.close();server?.kill();await rm(root,{recursive:true,force:true});}
