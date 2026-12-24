import assert from 'node:assert/strict';
import {chromium} from 'playwright';
import {spawn} from 'node:child_process';
import {resolve} from 'node:path';
import {getDocument} from 'pdfjs-dist/legacy/build/pdf.mjs';
const url='http://127.0.0.1:4191/';
const data={revision:48,updated_at:new Date().toISOString(),students:[
 {id:'test-student',name:'Synthetic student',guardianName:'Synthetic guardian',studentNumber:'TEST-001',whatsapp:'+85291234567',roomId:'pool:testpool',roomName:'TestPool',status:'active',enrollmentStatus:'paid',remaining:2,prepaid:4,unpaidLessons:1,enrollments:[{id:'en-a',courseName:'Test Course A',classSize:'1:1',ageGroup:'6 - 11',netFee:280},{id:'en-a2',courseName:'Test Course A',classSize:'1:2',ageGroup:'6 - 11',netFee:240},{id:'en-b',courseName:'Test Course B',classSize:'1:2',ageGroup:'6 - 11',netFee:350}]}
],suite:{settings:{brandName:'Synthetic swim club',companyProfile:{invoiceTerms:'1. Synthetic invoice term one.\n2. Synthetic invoice term two.'},coachName:'Test coach',accountType:'游泳學校'},lessonBookings:[],payments:[{id:'old',studentId:'test-student',amount:1120,lessons:4,date:'2026-01-01',method:'FPS',receiptNo:'TEST-OLD'}],accounts:[],poolLocations:[{id:'pool1',pool:'TestPool',poolType:'public'},{id:'pool2',pool:'PrivatePool',poolType:'private'}],courses:[],rooms:[],hiddenReferenceCourses:[],catalog:{courses:[{name:'Test Course A',ageGroup:'6 - 11',classSize:'1:1',duration:60,fee:280},{name:'Test Course B',ageGroup:'6 - 11',classSize:'1:2',duration:60,fee:350}],locations:[]},bookingOptions:{},studentNumberCounters:{},manualItems:[],products:[],announcements:[]}};
let browser,server,issues=0,writes=0,invoices=[],enabled=false,errors=[];
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
async function waitFor(fn,label){for(let i=0;i<120;i++){if(await fn())return;await sleep(100)}throw Error('timeout '+label)}
try{
 server=spawn(process.execPath,['serve.mjs'],{env:{...process.env,PORT:'4191'},stdio:'ignore'});
 await waitFor(async()=>{try{return (await fetch(url)).ok}catch{return false}},'server');
 browser=await chromium.launch({headless:true,...((process.env.CHROMIUM_PATH)?{executablePath:process.env.CHROMIUM_PATH}:{}),args:['--no-sandbox']});
 for(const width of [1280,390]){
  const context=await browser.newContext({viewport:{width,height:900},isMobile:width===390,hasTouch:width===390,deviceScaleFactor:1});
  await context.route('**/*',async route=>{
   const req=route.request(),u=req.url();if(u.startsWith(url))return route.continue();
   if(!u.includes('/functions/v1/swim-admin-gateway'))return route.abort();
   if(req.frame().url().includes('billing-workbench'))throw Error('iframe called gateway directly');
   const headers={'access-control-allow-origin':url.slice(0,-1),'access-control-allow-methods':'POST, OPTIONS','access-control-allow-headers':'authorization,content-type'};
   if(req.method()==='OPTIONS')return route.fulfill({status:204,headers});
   const b=req.postDataJSON();let r={},status=200;
   switch(b.action){
    case 'login':r={accessToken:'synthetic-token',expiresIn:3600,role:'admin'};break;
    case 'check':r={role:'admin'};break;
    case 'catalog':r=data.suite.catalog;break;
    case 'data-read':r={data,syncProtocol:2};break;
    case 'data-status':r={revision:data.revision,updatedAt:data.updated_at,syncProtocol:2};break;
    case 'billing-list':r={ready:enabled,invoices};break;
    case 'billing-reset-preview':r={ready:false,count:invoices.length,message:'沒有已批准的測試單據。'};break;
    case 'billing-reset':throw Error('Unexpected destructive action');
    case 'billing-issue':{
      assert.ok(enabled); const x=b.input;assert.equal(x.studentId,'test-student');assert.equal(x.enrollmentId,'en-b');assert.equal(x.expectedTotal,140000);assert.equal(x.qty,4);assert.equal(x.known,0);
      issues++;const i={id:b.requestId,student:{id:x.studentId,name:'Synthetic student',guardian:'Synthetic guardian',studentNo:'TEST-001',phone:'12345678'},no:'INVTEST0001',official:true,invoiceTerms:data.suite.settings.companyProfile.invoiceTerms,scene:'NEW',qty:4,scheduled:0,total:140000,paid:0,template:x.template,identity:x.identity,effective:x.issueDate,items:[{name:'Test Course B',qty:4,fee:35000,total:140000,detail:['課堂日期待確認','課堂地點 : 待確認','課堂模式 : 1:2']}]};invoices=[i];r={invoice:i};break;
    }
    case 'data-patch':case 'data-save':writes++;status=409;r={message:'test prevents writes'};break;
    default:r={ok:true,items:[],attendance:[],leaveRequests:[]};
   }
   return route.fulfill({status,headers,contentType:'application/json',body:JSON.stringify(r)});
  });
  await context.addInitScript(()=>{if(window===window.top){Object.defineProperty(navigator,'userActivation',{configurable:true,value:{isActive:false}});Object.defineProperty(navigator,'canShare',{configurable:true,value:({files})=>files?.[0]?.type==='application/pdf'});Object.defineProperty(navigator,'share',{configurable:true,value:async ({files})=>{window.__sharedPdf=await files[0].arrayBuffer();window.__sharedName=files[0].name;}})}});
  const page=await context.newPage();page.on('pageerror',e=>errors.push(String(e)));page.on('dialog',d=>d.accept());
  enabled=width===390;
  await page.goto(url);await page.locator('#admin-email').fill('synthetic@example.invalid');await page.locator('#admin-password').fill('synthetic-password');await page.locator('#auth-consent').check();await page.locator('#admin-login-submit').click();
  await waitFor(async()=>{const error=await page.locator('#admin-login-error').textContent();if(error?.trim())throw new Error('Synthetic login rejected: '+error);return page.locator('#feature-grid [data-module="payments"]').isVisible()},'synthetic admin login');
  await page.locator('#feature-grid [data-module="payments"]').click();
  const frame=page.frameLocator('.billing-workbench-frame');
  await frame.getByText('已讀取正式學生資料', {exact:false}).waitFor();
  assert.equal(await page.locator('#payment-top-actions').isVisible(),false);
  assert.equal(await page.locator('[data-action="open-billing-preview"]').count(),0);
  assert.equal(await page.locator('.billing-workbench-frame').getAttribute('sandbox'),'allow-scripts allow-modals allow-downloads');
  assert.equal(await frame.locator('body').evaluate(e=>e.scrollWidth<=innerWidth+3),true);
  const nav=async p=> width===390?frame.locator('#mobile-nav').selectOption(p):frame.locator('#nav [data-action="go-'+p+'"]').click();
  await frame.getByRole('button',{name:'重置',exact:true}).click();
  const reset=page.locator('#billing-reset-dialog');await reset.waitFor({state:'visible'});
  assert.match(await reset.textContent(),/是否剷除 Invoice database 資料/);
  await reset.getByRole('button',{name:'取消'}).click();
  assert.equal(await reset.count(),0);
  await frame.getByRole('button',{name:'重置',exact:true}).click();
  await reset.getByText('沒有刪除任何資料。',{exact:false}).waitFor();
  assert.equal(await reset.getByRole('button',{name:'確認剷除'}).isEnabled(),false);
  assert.match(await reset.textContent(),/沒有刪除任何資料/);
  await reset.getByRole('button',{name:'取消'}).click();
  assert.equal(writes,0);
  await nav('draft');
  await frame.locator('#courseId').selectOption({label:'Test Course A'});
  await frame.locator('#poolId').selectOption({label:'TestPool'});
  await frame.locator('#enrollmentId').selectOption({label:'Synthetic student'});
  assert.equal(await frame.locator('#enrollmentId option').count(),2);
  assert.equal(await frame.locator('#issue-button').isEnabled(),false);
  await frame.locator('#billingVariant').selectOption('en-a');
  assert.match(await frame.locator('#draft-summary').textContent(),/3,360\.00/);
  await frame.locator('#courseId').selectOption({label:'Test Course B'});
  await frame.locator('#poolId').selectOption({label:'TestPool'});
  await frame.locator('#enrollmentId').selectOption({value:'en-b'});
  await frame.locator('#qty').fill('4');await frame.locator('#qty').press('Tab');
  await frame.locator('#draft-summary').getByText('HK$ 1,400.00',{exact:false}).waitFor();
  assert.match(await frame.locator('#draft-summary').textContent(),/已安排 0/);
  for(const t of ['T02','T03']){
   await frame.locator('#template').selectOption(t);
   await frame.locator('.paper').first().waitFor();
   assert.match(await frame.locator('.paper').first().textContent(),/FPS \/ PayMe \/ Alipay \/ Wechat/);
   assert.match(await frame.locator('.paper').first().textContent(),/TEST-001/);
   assert.match(await frame.locator('.paper').first().textContent(),/草稿/);
   assert.match(await frame.locator('.paper').first().textContent(),/Synthetic invoice term one/);
   assert.equal(await frame.getByRole('button',{name:'分享',exact:true}).isEnabled(),true);
   const share=frame.getByRole('button',{name:'分享',exact:true});
   await page.mouse.move(0,0);
   assert.equal(await share.evaluate(e=>getComputedStyle(e).backgroundColor),'rgb(25, 103, 133)');
   assert.equal(await share.evaluate(e=>getComputedStyle(e).color),'rgb(255, 255, 255)');
   assert.equal(await share.locator('svg').count(),1);
   assert.equal(await frame.getByRole('button',{name:'列印',exact:true}).count(),0);
   assert.equal(await frame.getByRole('button',{name:'WhatsApp',exact:true}).count(),0);
   await share.click();
   const confirmation=page.locator('#billing-share-dialog');
   await confirmation.waitFor({state:'visible'});
   assert.equal(await confirmation.getByRole('link',{name:'開啟 WhatsApp'}).count(),0);
   await page.evaluate(()=>window.__sharedPdf=null);
   await confirmation.getByRole('button',{name:'分享 PDF'}).click();
   await page.waitForFunction(()=>window.__sharedPdf?.byteLength>0);
   const bytes=await page.evaluate(()=>Array.from(new Uint8Array(window.__sharedPdf)));
   const pdf=await getDocument({data:new Uint8Array(bytes)}).promise;
   assert.equal(pdf.numPages,1);const size=(await pdf.getPage(1)).getViewport({scale:1});
   assert.ok(Math.abs(size.width-595.28)<2&&Math.abs(size.height-841.89)<2);
   await pdf.destroy();
   assert.equal(await page.evaluate(()=>window.__sharedName),'DRAFT.pdf');
   await confirmation.getByRole('button',{name:'關閉'}).click();
   await page.evaluate(()=>Object.defineProperty(navigator,'canShare',{configurable:true,value:()=>false}));
   await frame.getByRole('button',{name:'分享',exact:true}).click();
   await confirmation.waitFor({state:'visible'});
   assert.equal(await confirmation.getByRole('button',{name:'分享 PDF'}).isEnabled(),false);
   assert.match(await confirmation.getByRole('link',{name:'下載 PDF'}).getAttribute('href'),/^blob:/);
   assert.equal(await confirmation.getByRole('link',{name:'下載 PDF'}).getAttribute('download'),'DRAFT.pdf');
   await confirmation.getByRole('button',{name:'關閉'}).click();
   await page.evaluate(()=>Object.defineProperty(navigator,'canShare',{configurable:true,value:({files})=>files?.[0]?.type==='application/pdf'}));
   assert.equal(await frame.getByRole('button',{name:'分享',exact:true}).isVisible(),true);
  }
  assert.equal(await frame.locator('#issue-button').isEnabled(),enabled);
  if(enabled){await frame.locator('#issue-button').click();await frame.getByText('INVTEST0001',{exact:true}).first().waitFor();assert.equal(issues,1);
   await frame.getByRole('button',{name:'分享',exact:true}).click();
   const dlg=page.locator('#billing-share-dialog');await dlg.waitFor({state:'visible'});
   await page.evaluate(()=>window.__sharedName=null);
   await dlg.getByRole('button',{name:'分享 PDF'}).click();
   await page.waitForFunction(()=>window.__sharedName==='INVTEST0001.pdf');
   await dlg.getByRole('button',{name:'關閉'}).click();
   assert.equal(issues,1);
  }
  await nav('student');await frame.getByText('TEST-OLD',{exact:true}).waitFor();
  await nav('receipts');assert.match(await frame.locator('#main').textContent(),/未開放正式操作/);
  await nav('journal');assert.match(await frame.locator('#main').textContent(),/稍後優化/);
  await frame.locator('.top [data-action="exit-workbench"]').click();await page.locator('#feature-grid [data-module="payments"]').waitFor();
  assert.equal(await page.locator('.billing-workbench-frame').count(),0);
  await context.close();console.log('PASS '+width+'px: real projection, legacy hidden, zero dates, both previews, draft gate, historical read-only, exit');
 }
 // Render the same workbench document in a top-level local page using ONLY the
 // synthetic confirmed invoice returned above. Chromium prints this document
 // directly; the embedded UI's print button is also checked via a stub.
 const printContext=await browser.newContext({viewport:{width:1280,height:900}});
 await printContext.route('**/*',route=>route.request().url().startsWith(url)?route.continue():route.abort());
 const printPage=await printContext.newPage();printPage.on('pageerror',e=>errors.push(String(e)));
 await printPage.goto(url+'billing-workbench/index.html');
 for(const template of ['T02','T03']){
  const invoice={...invoices[0],template};
  await printPage.evaluate(({data,invoice})=>window.dispatchEvent(new MessageEvent('message',{source:window,origin:location.origin,data:{type:'gp-billing-data',revision:data.revision,catalog:data.suite.catalog.courses,pools:data.suite.poolLocations,students:data.students,payments:data.suite.payments,invoices:[invoice],ready:true}})),{data,invoice});
  await printPage.locator('#nav [data-action="go-parent"]').click();
  await printPage.locator('.paper').first().waitFor();
  assert.equal(await printPage.locator('.paper').count(),1);
  assert.equal(await printPage.locator('#layout-error').count(),0);
  assert.match(await printPage.locator('.paper').textContent(),/FPS \/ PayMe \/ Alipay \/ Wechat/);
  assert.doesNotMatch(await printPage.locator('.paper').textContent(),/草稿|模擬/);
  await printPage.evaluate(()=>{window.__printCalls=0;window.print=()=>window.__printCalls++});
  await printPage.getByRole('button',{name:'分享',exact:true}).click();
  assert.equal(await printPage.evaluate(()=>window.__printCalls),1);
  const buffer=await printPage.pdf({path:'inline-print-'+template+'.pdf',preferCSSPageSize:true,printBackground:true});
  const pdf=await getDocument({data:new Uint8Array(buffer),useSystemFonts:true}).promise;
  assert.equal(pdf.numPages,1);
  const docPage=await pdf.getPage(1),size=docPage.getViewport({scale:1});
  assert.ok(Math.abs(size.width-595.28)<2&&Math.abs(size.height-841.89)<2,'A4 size');
  const text=(await docPage.getTextContent()).items.map(i=>i.str||'').join(' ').replace(/\s+/g,' ');
  assert.match(text,/FPS\s*\/\s*PayMe\s*\/\s*Alipay\s*\/\s*Wechat/);
  assert.match(text,/INVTEST0001/);assert.match(text,/1,400\.00/);assert.doesNotMatch(text,/PayMe Business/);assert.match(text,/Synthetic invoice term two/);
  await pdf.destroy();
  console.log('PASS '+template+' confirmed synthetic invoice: native Chromium A4 PDF, one page, customer payment wording, invoice number and amount');
 }
 // Historical selection is always a draft, even when the NEW service is enabled.
 const now=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Hong_Kong',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
 const startYear=Number(now.slice(0,4))-(Number(now.slice(5,7))<4?1:0);
 const lesson=(id,year,course='Test Course A',fee=28000,review=false)=>({id,studentId:'test-student',date:year+'-04-01',course,ratio:course.endsWith('A')?'1:1':'1:2',fee,review,start:'16:00',end:'17:00',status:'present'});
 const lessons=[startYear,startYear-1].flatMap(y=>[lesson('a'+y,y),lesson('b'+y,y),lesson('c'+y,y,'Test Course B',35000),lesson('free'+y,y,'Test Course A',0),lesson('review'+y,y,'Test Course A',null,true)]);
 for(const width of [1280,390,320]){
  await printPage.setViewportSize({width,height:900});
  await printPage.goto(url+'billing-workbench/index.html');
  await printPage.evaluate(({data,lessons})=>window.dispatchEvent(new MessageEvent('message',{source:window,origin:location.origin,data:{type:'gp-billing-data',revision:data.revision,catalog:data.suite.catalog.courses,pools:data.suite.poolLocations,students:data.students,payments:data.suite.payments,lessons,invoices:[],ready:true}})),{data,lessons});
  if(width<=700)await printPage.locator('#mobile-nav').selectOption('draft');else await printPage.locator('#nav [data-action="go-draft"]').click();
  await printPage.locator('#scene').selectOption('PURSUE');
  await printPage.locator('#courseId').selectOption({label:'Test Course A'});
  await printPage.locator('#poolId').selectOption({label:'TestPool'});
  await printPage.locator('#enrollmentId').selectOption({label:'Synthetic student'});
  for(const [mode,year,historical] of [['normal',startYear,false],['H03',startYear-1,false],['H02',startYear,true],['H01',startYear-1,true]]){
   await printPage.locator('#mode').selectOption(mode);
   assert.equal(await printPage.locator('[data-lesson]').count(),4);
   assert.equal(await printPage.locator('[data-lesson]:enabled').count(),3);
   assert.equal(await printPage.locator('[data-lesson]:checked').count(),0);
   await printPage.locator('[data-action="pursuit-all"]').click();
   assert.equal(await printPage.locator('[data-lesson]:checked').count(),3);
   assert.equal(await printPage.locator('#issue-button').isEnabled(),false);
   assert.match(await printPage.locator('#issue-reason').textContent(),/H01–H04/);
   assert.match(await printPage.locator('#draft-summary').textContent(),/910\.00/);
   assert.equal(await printPage.locator('[data-lesson="free'+year+'"]').count(),0);
   for(const template of ['T02','T03']){
    await printPage.locator('#template').selectOption(template);
    assert.equal(await printPage.getByRole('button',{name:'分享',exact:true}).isEnabled(),true);
    assert.equal(await printPage.locator('.share-button svg').count(),1);
    const toggle=printPage.locator('[data-action="pursuit-date-only"]');
    if(await toggle.getAttribute('aria-pressed')==='true')await toggle.click();
    assert.match(await printPage.locator('.doc-table').textContent(),/16:00-17:00/);
    await toggle.click();
    assert.doesNotMatch(await printPage.locator('.doc-table').textContent(),/16:00-17:00/);
    assert.equal(await printPage.locator('.date-token').count(),2);
    assert.match(await printPage.locator('.doc-table').textContent(),new RegExp(year+'-04-01'));
    assert.equal(await printPage.locator('#layout-error').count(),0);
    assert.equal(await printPage.locator('.signature-block .chop').evaluate(img=>img.complete&&img.naturalWidth>0),true);
    if(historical)assert.match(await printPage.locator('.paper').textContent(),/核對總額/);
   }
   assert.equal(await printPage.locator('body').evaluate(e=>e.scrollWidth<=innerWidth+3),true);
   await printPage.locator('[data-action="pursuit-none"]').click();
   assert.equal(await printPage.locator('[data-lesson]:checked').count(),0);
   assert.equal(await printPage.locator('.paper').count(),0);
   console.log('PASS historical mode '+mode+' at '+width+'px, both templates and draft-only gate');
  }
 }
 // Enabled history: test all four modes using isolated, unpaid and paid
 // fixture allocations. Never send any real request or share to a real recipient.
 for(const width of [1280,390,320]){
  await printPage.setViewportSize({width,height:900});
  await printPage.goto(url+'billing-workbench/index.html');
  await printPage.evaluate(({data,lessons})=>{
   const students=data.students.map(s=>({...s,prepaid:0,remaining:0}));
   const paidLessons=lessons.filter(l=>l.id.startsWith('c')).map(l=>({id:l.id,studentId:l.studentId,fee:l.fee,channel:'FPS'}));
   window.dispatchEvent(new MessageEvent('message',{source:window,origin:location.origin,data:{type:'gp-billing-data',revision:data.revision,catalog:data.suite.catalog.courses,pools:data.suite.poolLocations,students,payments:[],lessons,invoices:[],ready:true,historyReady:true,generation:0,backdateReady:true,paidLessons}}));
  },{data,lessons});
  if(width<=700)await printPage.locator('#mobile-nav').selectOption('draft');else await printPage.locator('#nav [data-action="go-draft"]').click();
  await printPage.locator('#scene').selectOption('PURSUE');
  await printPage.locator('#courseId').selectOption({label:'Test Course A'});
  await printPage.locator('#poolId').selectOption({label:'TestPool'});
  await printPage.locator('#enrollmentId').selectOption({label:'Synthetic student'});
  for(const [mode,paid] of [['normal',false],['H03',false],['H02',true],['H01',true]]){
   await printPage.locator('#mode').selectOption(mode);
   await printPage.locator('[data-action="pursuit-all"]').click();
   assert.equal(await printPage.locator('[data-lesson]:checked').count(),paid?1:2);
   assert.equal(await printPage.locator('#issue-button').isEnabled(),true);
   for(const template of ['T02','T03']){
    await printPage.locator('#template').selectOption(template);
    assert.equal(await printPage.locator('#issue-button').isEnabled(),true);
    assert.equal(await printPage.locator('#layout-error').count(),0);
    assert.equal(await printPage.getByRole('button',{name:'分享',exact:true}).isEnabled(),true);
   }
   if(paid){await printPage.locator('#route').selectOption('PM');assert.equal(await printPage.locator('#issue-button').isEnabled(),false);}
  }
  console.log('PASS verified historical issuance gates at '+width+'px');
 }
 // Real pagination at phone/desktop widths, with many dates in ONE item.
 for(const width of [320,390,1280])for(const template of ['T02','T03']){
  await printPage.setViewportSize({width,height:900});
  await printPage.evaluate(({template})=>{
   const d={kind:'INV',template,identity:'academy',student:'虛構學生',guardian:'虛構家長',studentNo:'TEST-001',phone:'+85291234567',no:'DRAFT',official:false,issue:'2026-12-24',status:'待付款',remaining:330*100*100,total:330*100*100,items:[{name:'感統改良課程',qty:100,fee:33000,total:3300000,detail:Array.from({length:100},(_,i)=>'2026-12-'+String(i%28+1).padStart(2,'0')+'（星期二） 16:15-17:15')}],invoiceTerms:'Synthetic terms'};
   document.querySelector('#main').innerHTML=previewPanel('即時單據預覽',d,false);renderDoc(d);
  },{template});
  const layout=await printPage.evaluate(()=>Array.from(document.querySelectorAll('.paper')).map(p=>{
   const b=p.getBoundingClientRect(),body=p.querySelector('.docbody').getBoundingClientRect(),foot=p.querySelector('.foot').getBoundingClientRect(),sign=p.querySelector('.signature-block')?.getBoundingClientRect();
   return {safe:body.bottom<=foot.top&&(!sign||body.bottom<sign.top&&sign.bottom<foot.top),fits:b.right<=innerWidth+1,dates:p.querySelectorAll('.detail').length,sign:!!sign};
  }));
  assert.equal(await printPage.locator('#layout-error').count(),0);
  assert.ok(layout.length>=2&&layout.every(p=>p.safe&&p.fits));assert.equal(layout.reduce((n,p)=>n+p.dates,0),100);assert.equal(layout.filter(p=>p.sign).length,1);
  const bytes=await printPage.evaluate(async()=>{await document.fonts.ready;await Promise.all([...document.querySelectorAll('.paper img')].map(i=>i.decode()));const p=document.querySelector('#pages');p.style.transform='none';try{return Array.from(pdfFromPages([...p.querySelectorAll('.paper')].map(pageRaster)))}finally{scale()}});
  const pdf=await getDocument({data:new Uint8Array(bytes)}).promise;assert.equal(pdf.numPages,layout.length);await pdf.destroy();
  await printPage.locator('.docbox').screenshot({path:'inline-mobile-'+width+'-'+template+'.png'});
  console.log('PASS '+width+'px '+template+' oversized course: all 100 dates, A4 pages, signature separation, binary PDF');
 }
 await printContext.close();
 assert.deepEqual(errors,[]);assert.equal(writes,0);assert.equal(issues,1);console.log('PASS no source data writes; issue tested against synthetic gateway only');
}finally{await browser?.close();server?.kill()}
