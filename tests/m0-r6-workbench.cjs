// VM contract tests of controller event paths and DOM writes. No claim of actual browser rendering.
const vm=require('node:vm'),fs=require('node:fs'),assert=require('node:assert/strict');
let nodes={},handlers={},mainWrites=0,checked=[];
function node(k){if(nodes[k])return nodes[k];let html='';return nodes[k]={id:k.slice(1),value:'',textContent:'',checked:false,disabled:false,hidden:false,dataset:{},setAttribute(){},removeAttribute(){},insertAdjacentHTML(){},get innerHTML(){return html},set innerHTML(v){html=v;if(k==='#main')mainWrites++}}}
const document={querySelector(s){if(['#main','#nav','#mobile-nav','#message'].includes(s)||Object.hasOwn(nodes,s))return node(s);return null},querySelectorAll(s){return s==='[data-lesson]:checked'?checked.map(id=>({dataset:{lesson:id}})):[]},addEventListener(k,fn){(handlers[k]||=[]).push(fn)}};
const ctx=vm.createContext({console,document,window:{addEventListener(){},scrollTo(){},print(){}},confirm:()=>true,URL,Blob,setTimeout,clearTimeout});ctx.globalThis=ctx;
const bundled=fs.readFileSync(require('path').join(__dirname,'../dist/billing-workbench/index.html'),'utf8');
const scripts=[...bundled.matchAll(/<script>([\s\S]*?)<\/script>/g)];assert.equal(scripts.length,2);for(const script of scripts)vm.runInContext(script[1],ctx);
vm.runInContext('renderDoc = (d) => { window.__renderedMarkup = docHead(d)+docMeta(d)+d.items.map(rowHTML).join(""); };',ctx);
const read=s=>vm.runInContext(s,ctx),html=()=>node('#main').innerHTML;
function event(type,t,extra={}){for(let f of handlers[type]||[])f({target:t,composedPath:()=>[t],...extra})}
function click(a,extra={},surface=null){let b={dataset:{action:a,...extra},closest(sel){return sel==='.gp-calendar'?surface:null}};event('click',{closest(sel){return sel==='[data-action]'?b:null}})}
function change(id,value,extra={}){event('change',{id,value:String(value),dataset:{},...extra})}
function input(id,v){node('#'+id).value=String(v)}
function date(key,d,m,y){for(let [i,v] of [d,m,y].entries()){let t=node('#'+key+'-part-'+i);t.dataset={dateKey:key,part:String(i)};t.value=v;t.disabled=false;event('input',t)}node('#'+key+'-error');return node('#'+key+'-part-2')}
function choose(en='EN-1',course='COURSE-1',pool='pool:'+encodeURIComponent('觀塘游泳池')){change('courseId',course);change('poolId',pool);change('enrollmentId',en)}
assert(html().includes('收費、付款及會計工作台'));click('go-draft');assert(html().includes('開單資料'));assert(read('window.__doc')===null);
assert(html().includes('追繳堂費'));assert(html().includes('新生/續堂'));assert(!html().includes('A01｜'));assert(html().includes('H01 本年度未清欠款追收'));assert(html().includes('H02 上年度未清欠款追收'));assert(html().includes('H03 本年度已收款補錄'));assert(html().includes('H04 上年度已收款補錄'));
// Catalog and pools are sourced independently of enrollment counts in every scene/mode.
const options=id=>html().match(new RegExp('<select id="'+id+'"[^>]*>([\\s\\S]*?)</select>'))?.[1]||'';
for(const mode of ['normal','H03','H02','H01']){
 change('mode',mode);
 assert.equal((options('courseId').match(/<option /g)||[]).length,9);
 assert.equal((options('poolId').match(/<option /g)||[]).length,12);
 assert(options('poolId').includes('Oasis'));
}
change('mode','normal');change('poolId','pool:'+encodeURIComponent('觀塘游泳池'));change('courseId','COURSE-1');
assert.equal(read('opt.poolId'), 'pool:'+encodeURIComponent('觀塘游泳池'));
assert(options('enrollmentId').includes('示範學員 E'));assert(!options('enrollmentId').includes('示範學員 B'));
change('enrollmentId','EN-1');change('courseId','COURSE-2');assert.equal(read('opt.enrollmentId'),'');assert.equal(read('opt.studentId'),'');
assert(options('enrollmentId').includes('示範學員 E'));assert(!options('enrollmentId').includes('示範學員 A'));
change('poolId','pool-private:oasis');assert(html().includes('沒有符合這兩個條件的學生'));
change('scene','NEW');assert.equal((options('poolId').match(/<option /g)||[]).length,12);
change('poolId','pool:'+encodeURIComponent('觀塘游泳池'));change('courseId','COURSE-1');change('enrollmentId','EN-6');assert.equal(read('window.__doc.total'),360000);
assert(JSON.stringify(read('window.__doc.items')).includes('1:3'));change('courseId','COURSE-2');change('enrollmentId','EN-5');assert.equal(read('window.__doc.total'),336000);
change('scene','PURSUE');
console.log('PASS all 5 modes: complete independent catalog/pools, empty intersection, multi-course enrollment and fee, stale selection reset.');
choose();assert.equal(read('window.__doc.total'),594000);assert.equal((html().match(/data-lesson="[^"]+" checked/g)||[]).length,18);
node('#draft-summary');node('#draft-preview');node('#issue-button');node('#selection-summary');
let writes=mainWrites;checked=read('GP.history.map(l=>l.id).filter(id=>id!=="L4"&&id!=="L7")');event('change',{id:'',dataset:{lesson:'L12'}});assert.equal(mainWrites,writes);assert.equal(read('window.__doc.total'),528000);assert.equal(node('#selection-summary').textContent,'已選 16 堂');
let target=date('issueDate','22','12','20');assert.equal(read('opt.issueDate'), read('GP.today()'));event('focusout',target);assert(node('#issueDate-error').textContent.includes('有效日期'));assert.equal(node('#issue-button').disabled,true);target=date('issueDate','22','12','2026');event('focusout',target);assert.equal(node('#issueDate-part-1').value,'Dec');assert.equal(node('#issue-button').disabled,false);
click('issue');assert(html().includes('家長付款表單'));input('amount','990');input('payRoute','FPS');input('ref','UI-TEST');input('evidence','SAMPLE');click('submit-claim');assert(html().includes('核實工作台'));assert.equal(read('S.payments.length'),0);click('verify');assert(html().includes('核實付款及收據'));assert.equal(read('S.payments.length'),1);click('receipt-fail');assert.equal(read('S.receipts.length'),0);click('receipt');click('receipt');assert.equal(read('S.receipts.length'),1);
click('go-student');assert(html().includes('首堂日期（模擬主檔）'));click('from-student',{id:'S-02',scene:'NEW'});assert.equal(read('opt.enrollmentId'),'EN-2');assert(!html().includes('工作模式'));assert(!html().includes('客戶日期顯示模式'));assert(html().includes('每週重複泳班'));assert(html().includes('課堂日期待確認'));
change('qty',1);assert(html().includes('逐堂畀錢'));change('singleType','trial');assert(html().includes('試堂日期待確認'));assert(read('window.__doc.items[0].name').includes('新生試堂'));change('qty',12);change('known',1);assert.equal(read('opt.first'),'');assert.equal(read('opt.showFirst'),true);
// Select calendar dates through the controller, then generate weekly repeat dates.
const surface={dataset:{calKey:'schedule'}};
click('cal-day',{date:'2026-12-22'},surface);assert.equal(read('opt.manualSlots.length'),1);change('repeatEnabled','',{checked:true});assert.equal(read('opt.manualSlots.length'),12);assert.equal(read('opt.manualSlots[3].date'),'2027-01-12');assert.equal(read('opt.first'),'2026-12-22');assert.equal(read('opt.showFirst'),true);change('showFirst','',{checked:false});assert(!JSON.stringify(read('window.__doc.items')).includes('2026-12-22'));
click('new-slot-remove',{date:'2027-01-05'});assert.equal(read('opt.manualSlots.length'),12);assert.equal(read('opt.repeat.enabled'),true);
click('clear-slots');assert.equal(read('opt.manualSlots.length'),0);assert.equal(read('opt.repeat.days.length'),0);assert.equal(read('Object.keys(opt.repeat.times).length'),0);
for(const d of ['2027-01-05','2027-01-07','2027-01-09'])click('cal-day',{date:d},surface);
change('repeatEnabled','',{checked:true});assert.equal(read('opt.manualSlots.length'),12);assert.equal(read('opt.repeat.count'),4);assert.equal(read('opt.repeat.days.join()'),'2,4,6');
click('repeat-day',{day:'6'});assert.equal(read('opt.repeat.count'),6);assert.equal(read('opt.manualSlots.length'),12);assert.equal(read('opt.manualSlots.some(x=>GP.weekDay(x.date)===6)'),false);
change('time','19',{dataset:{repeatTime:'start',day:'2'}});assert.equal(read('opt.repeat.times[2].end'),'20:00');assert.equal(read('opt.manualSlots.filter(x=>GP.weekDay(x.date)===2).every(x=>x.start==="19:00"&&x.end==="20:00")'),true);
click('clear-slots');click('cal-day',{date:'2026-12-22'},surface);change('repeatEnabled','',{checked:true});assert.equal(read('opt.repeat.count'),12);assert.equal(read('opt.repeat.days.join()'),'2');
// R6 regression: manual double-tap deletes the source date and time; recurrence cannot revive it.
click('clear-slots');click('cal-day',{date:'2027-01-03'},surface);change('time','20',{dataset:{newSlot:'start',date:'2027-01-03'}});click('cal-day',{date:'2027-01-03'},surface);
assert.equal(read('Object.keys(opt.dateSelection).length'),0);assert.equal(read('opt.manualSlots.length'),0);assert.equal(read('Object.keys(opt.slotOverrides).length'),0);
for(const d of ['2027-01-05','2027-01-07','2027-01-09'])click('cal-day',{date:d},surface);
change('repeatEnabled','',{checked:true});assert.equal(read('opt.known'),12);assert.equal(read('opt.repeat.count'),4);assert.equal(read('opt.manualSlots.some(x=>x.date==="2027-01-03")'),false);
click('cal-day',{date:'2027-01-12'},surface);assert(!read('opt.manualSlots.some(x=>x.date==="2027-01-12")'));change('repeatInterval',2);change('repeatInterval',1);assert(!read('opt.manualSlots.some(x=>x.date==="2027-01-12")'));
click('cal-day',{date:'2026-12-29'},surface);assert(!read('opt.manualSlots.some(x=>x.date==="2027-01-12")'));change('repeatEnabled','',{checked:false});change('repeatEnabled','',{checked:true});assert(!read('opt.manualSlots.some(x=>x.date==="2027-01-12")'));
click('cal-day',{date:'2027-01-12'},surface);assert(read('opt.manualSlots.some(x=>x.date==="2027-01-12")'));click('new-slot-remove',{date:'2027-01-12'});assert(!read('opt.manualSlots.some(x=>x.date==="2027-01-12")'));
for(let i=0;i<40;i++){click('clear-slots');assert.equal(read('JSON.stringify([opt.dateSelection,opt.manualSlots,opt.excludedDates,opt.slotOverrides,opt.repeat.required,opt.repeat.days,opt.repeat.times,opt.repeat.anchor])'),'[{},[],[],{},[],[],{},""]');for(const d of ['2027-01-05','2027-01-07','2027-01-09'])click('cal-day',{date:d},surface);change('repeatEnabled','',{checked:true});assert.equal(read('opt.manualSlots.length'),12);assert.equal(read('opt.repeat.count'),4);assert.equal(read('opt.repeat.days.join()'),'2,4,6');}
click('clear-slots');click('cal-day',{date:'2027-01-05'},surface);change('repeatEnabled','',{checked:true});assert.equal(read('opt.repeat.count'),12);assert.equal(read('opt.repeat.days.join()'),'2');
click('clear-slots');for(let i=0;i<13;i++)click('cal-day',{date:read('GP.day("2026-12-22",'+i+')')},surface);
assert.equal(read('opt.known'),13);assert(html().includes('已安排課堂超過購買堂數'));assert.equal(read('window.__doc'),null);
click('new-slot-remove',{date:'2027-01-03'});assert.equal(read('opt.known'),12);assert(!html().includes('已安排課堂超過購買堂數'));assert(read('window.__doc')!==null);
assert(read('monthGrid("2026-12","schedule",["2026-12-22"])').includes('inert aria-hidden="true"'));assert(read('monthGrid("2026-12","schedule",["2026-12-22"])').includes('2026年12月'));
delete nodes['#issueDate-part-0'];delete nodes['#issueDate-part-1'];delete nodes['#issueDate-part-2'];
click('issue');assert.equal(read('GP.enrollmentFirst(S,"EN-2")'),'2027-01-04');click('go-student');assert(html().includes('2027-01-04'));
// R5: new/renewal zero is valid; excessive count is a persistent actual-state error.
click('go-draft');change('scene','NEW');choose('EN-2','COURSE-2','pool:'+encodeURIComponent('城門谷游泳池'));
change('qty',4);change('known',0);assert.equal(read('window.__doc.total'),112000);assert.equal(read('opt.known'),0);
change('known',5);assert.equal(read('opt.known'),5);assert.equal(read('window.__doc'),null);assert(html().includes('已安排課堂超過購買堂數'));
change('known',4);assert(read('window.__doc'));assert(!html().includes('已安排課堂超過購買堂數'));
change('known',0);assert(read('window.__doc'));assert(!html().includes('已安排課堂超過購買堂數'));assert.equal(read('opt.manualSlots.length'),0);
change('qty',1);assert.equal(read('window.__doc'),null);change('singleType','perLesson');assert(read('window.__doc'));click('cal-day',{date:'2027-01-05'},surface);assert.equal(read('opt.known'),1);assert(!read('window.__doc.items[0].name').includes('新生試堂'));assert(!read('window.__doc.items[0].detail').some(x=>x.includes('首堂日期')));assert(read('window.__doc.items[0].detail[0]').includes('2027-01-05'));
change('singleType','trial');assert(read('window.__doc.items[0].name').includes('新生試堂'));assert(read('window.__doc.items[0].detail').some(x=>x.includes('首堂日期')));
// Full regression across financial pages and unchanged nine design preview examples.
click('go-journal');click('post',{id:'P1'});assert.equal(read('S.journal.length'),1);click('go-bank');click('import-bank');click('match',{id:'BANK-P1'});assert.equal(read('S.bank[0].match'),'P1');click('go-audit');click('audit-index');assert.equal(read('S.audit.length'),1);assert(html().includes('FPS (BOCHK) 舊欠回收獨立清單'));
click('go-templates');let n=0;for(let scene of Object.keys(read('sampleNames')))for(let template of ['T02','T03'])for(let identity of ['academy','legal'])for(let kind of ['OR','INV']){read('sampleScene='+JSON.stringify(scene)+';opt.template='+JSON.stringify(template)+';opt.identity='+JSON.stringify(identity)+';documentKind='+JSON.stringify(kind)+';render()');let h=read('window.__renderedMarkup');assert(h.includes('SAMPLE'));assert(!h.includes('全額追繳'));assert(h.includes(kind==='OR'?'OFFICIAL RECEIPT':'INVOICE'));assert(h.includes(identity==='academy'?'菁英游泳會':'菁英運動（國際）有限公司'));n++}
assert.equal(n,64);console.log('PASS VM: filters, all selected, L12 update does not write main, slow date recovery, partial payment, receipt retry, student entry, trial/pending, weekly repeat, first-date sync, journal, bank, audit.');console.log('PASS R6: 40 reset cycles, double-click deletion, generated date deletion, interval/anchor/toggle persistence, explicit restore.');console.log('PASS 64 current document markup combinations (not browser layout).');
click('go-home');read("window.parent={};window.location={search:''}");click('exit-workbench');assert(html().includes('主系統入口預覽'));click('open-workbench');assert(html().includes('收費、付款及會計工作台'));console.log('PASS hosted preview wrapper exit and payment tile');

/* Phase 4: actual Chromium A4 print output from the pinned draft. No cloud calls. */
(async()=>{
 const {chromium}=require('playwright'),{join}=require('node:path'),{mkdtempSync,rmSync}=require('node:fs'),{tmpdir}=require('node:os');
 const pdfjs=await import('pdfjs-dist/legacy/build/pdf.mjs');
 const {createCanvas}=require('@napi-rs/canvas');
 const dir=mkdtempSync(join(tmpdir(),'gp-r6-print-'));const browser=await chromium.launch({headless:true,...(process.env.CHROMIUM_PATH?{executablePath:process.env.CHROMIUM_PATH}:{}),args:['--no-sandbox']});
 const label='付款方式 : FPS / PayMe / Alipay / Wechat';
 try{
  for(const width of [390,1440]){
   const context=await browser.newContext({viewport:{width,height:950},isMobile:width===390,hasTouch:width===390});
   await context.route('**/*',r=>r.abort());const p=await context.newPage(),errors=[];p.on('pageerror',e=>errors.push(e.message));
   await p.setContent(bundled,{waitUntil:'load'});
   if(width===390)await p.locator('#mobile-nav').selectOption('draft');else await p.locator('#nav [data-action="go-draft"]').click();
   await p.locator('#scene').selectOption('NEW');
   await p.locator('#courseId').selectOption({label:'感統改良課程'});await p.locator('#poolId').selectOption({label:'觀塘游泳池'});await p.locator('#enrollmentId').selectOption({label:'示範學員 A'});
   await p.locator('#route').selectOption({label:'PayMe Business'});
   for(const template of ['T02','T03']){
    await p.locator('#template').selectOption(template);await p.locator('.paper').first().waitFor();await p.evaluate(()=>document.fonts.ready);
    assert.equal(await p.locator('.paper').getByText(label,{exact:true}).count(),1);
    assert.equal(await p.locator('#route').inputValue(),'PM');assert.equal(await p.locator('#layout-error').count(),0);
    assert.equal(await p.locator('.paper').count(),1);
    await p.evaluate(()=>{window.__printCalls=0;window.print=()=>window.__printCalls++});
    await p.getByRole('button',{name:'列印／儲存樣本 PDF'}).click();assert.equal(await p.evaluate(()=>window.__printCalls),1);
    await p.emulateMedia({media:'print'});const f=join(dir,template+'-'+width+'.pdf');
    await p.pdf({path:f,preferCSSPageSize:true,printBackground:true});
    const pdf=await pdfjs.getDocument({data:new Uint8Array(fs.readFileSync(f)),useSystemFonts:true}).promise;
    try{
     assert.equal(pdf.numPages,1,'actual PDF must be one page');
     const pg=await pdf.getPage(1),size=pg.getViewport({scale:1});
     assert.ok(Math.abs(size.width-595.28)<2 && Math.abs(size.height-841.89)<2,'A4 page size');
     const txt=(await pg.getTextContent()).items.map(x=>x.str||'').join(' ');
     assert.match(txt,/付\s*款\s*方\s*式\s*:/,'actual PDF must contain the Chinese payment label');assert.match(txt,/FPS\s*\/\s*PayMe\s*\/\s*Alipay\s*\/\s*Wechat/);assert.ok(!txt.includes('PayMe Business'));
     const viewport=pg.getViewport({scale:1.5});
     const canvas=createCanvas(Math.ceil(viewport.width),Math.ceil(viewport.height));
     await pg.render({canvas,canvasContext:canvas.getContext('2d'),viewport}).promise;
     fs.writeFileSync('inline-print-'+template+'-'+width+'.png',canvas.toBuffer('image/png'));
    }finally{await pdf.destroy()}
    fs.copyFileSync(f,'inline-print-'+template+'-'+width+'.pdf');
    await p.emulateMedia({media:'screen'});
    console.log('PASS actual A4 PDF',template,width,'payment list, no internal route, one page');
   }
   assert.deepEqual(errors,[]);await context.close();
  }
 }finally{await browser.close();rmSync(dir,{recursive:true,force:true})}
})().catch(e=>{console.error(e);process.exitCode=1});
