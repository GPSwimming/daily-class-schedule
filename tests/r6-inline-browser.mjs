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
 server=spawn(process.execPath,['serve.mjs'],{cwd:root,stdio:'ignore',env:{...process.env,PORT:'4189'}});
 await until(async()=>{try{return (await fetch(url)).ok;}catch{return false;}},'test server');
 browser=await chromium.launch({headless:true,...((process.env.CHROMIUM_PATH)?{executablePath:process.env.CHROMIUM_PATH}:{}),args:["--no-sandbox"]});
 async function device(viewport,isMobile){
  const context=await browser.newContext({viewport,isMobile,hasTouch:isMobile,deviceScaleFactor:1});
  let offline=false;
  await context.route('**/*',async route=>{
   const req=route.request(),requestUrl=req.url();
   if(requestUrl.startsWith(url))return route.continue();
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
  const frame=page.frameLocator('.billing-workbench-frame');
  const nav=frame.locator('#mobile-nav');
  await nav.waitFor({state:'visible'});
  assert.equal(await nav.inputValue(),'home');
  assert.equal(await page.locator('.module-heading').isVisible(),false);
  assert.equal(await page.locator('#payment-top-actions').isVisible(),true);
  assert.equal(await page.locator('.bottom-nav').isVisible(),true);
  assert.equal(await frame.locator('.top').isVisible(),false);
  assert.equal(await frame.locator('#nav').isVisible(),false);
  const actual=await nav.locator('option').evaluateAll(es=>es.map(e=>e.value));
  assert.deepEqual(actual,['home','draft','parent','verify','receipts','student','journal','bank','audit','templates']);
  for(const value of actual){
    await nav.selectOption(value);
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
  await nav.selectOption('home');
  const record=page.locator('#payment-record-top'), config=page.locator('#payment-settings-toggle');
  await record.click();
  assert.deepEqual(await page.locator('#payment-record-menu button').allTextContents(),['追繳課堂','新生報堂','舊生續堂','自訂課堂']);
  await record.click();
  await config.click();
  assert.equal(await page.locator('#payment-settings-menu').isVisible(),true);
  await config.click();
  await page.screenshot({path:resolve('inline-overview-'+viewport.width+'.png')});
  assert.equal(await page.locator('[data-action="add-payment"]').count(),0);
  // Foreign window cannot trigger exit.
  await page.evaluate(()=>window.dispatchEvent(new MessageEvent('message',{origin:'null',data:{type:'gp-billing-exit'}})));
  assert.equal(await nav.isVisible(),true);
  await page.locator('.billing-workbench-exit').click();
  await page.locator('#feature-grid').waitFor({state:'visible'});
  await page.locator('#feature-grid [data-module="payments"]').click();
  await nav.waitFor({state:'visible'});
  assert.equal(await nav.inputValue(),'home');
  await page.locator('.bottom-nav [data-module="schedule"]').click();
  assert.equal(await page.locator('.billing-workbench-frame').count(),0);
  await context.close();
  console.log('PASS inline all ten R6 routes, original chrome, menu and exit at '+viewport.width);
 }
 await device({width:390,height:844},true);
 await device({width:1440,height:900},false);
 assert.deepEqual(errors,[]);
 assert.equal(writes,0);
} finally {await browser?.close();server?.kill();await rm(root,{recursive:true,force:true});}
