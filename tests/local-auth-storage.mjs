// Real local Supabase Auth, PostgREST, Storage and Edge gateway. NEVER use a hosted project.
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {randomBytes,randomUUID} from 'node:crypto';
const file=process.argv[2];if(!file||process.env.CI!=='true')throw Error('Only the isolated CI environment can run this test');
const env=Object.fromEntries((await readFile(file,'utf8')).split(/\r?\n/).flatMap(line=>{const m=line.match(/^([A-Z_]+)="?([^"\r\n]+)"?$/);return m?[[m[1],m[2]]]:[]}));
const base=env.API_URL;
assert.match(base||'',/^http:\/\/(127\.0\.0\.1|localhost):54321$/,'Refusing any non-local API');
const service=env.SERVICE_ROLE_KEY,anon=env.ANON_KEY;
assert.ok(service&&anon&&service!==anon,'Local keys required');
const password='Ci!'+randomBytes(16).toString('hex')+'A1';
async function call(path,options={}){
 const url=new URL(path,base);assert.equal(url.origin,new URL(base).origin);
 try{return await fetch(url,{...options,redirect:'error',signal:AbortSignal.timeout(45000)})}catch(e){throw new Error('Local request failed: '+url.pathname+' '+(options.method||'GET')+' '+(options.body&&typeof options.body==='string'?JSON.parse(options.body).action||'setup':'read'),{cause:e})}
}
const jsonHeaders={'Content-Type':'application/json'};
async function admin(path,body,method='POST'){
 const response=await call(path,{method,headers:{...jsonHeaders,apikey:service,Authorization:'Bearer '+service},...(body===undefined?{}:{body:JSON.stringify(body)})});
 assert.ok(response.ok,'Local setup failed: '+path+' status '+response.status);
 return response.status===204?{}:await response.json().catch(()=>({}));
}
console.log('Local Auth setup');
const accounts={};
for(const role of ['admin','parentA','parentB','tutor','unlinked']){
 const email='gp-ci-'+role.toLowerCase()+'@example.invalid';
 const u=await admin('/auth/v1/admin/users',{email,password,email_confirm:true});
 assert.ok(u.id);accounts[role]={email,id:u.id};
}
await admin('/rest/v1/swim_app_admin',{user_id:accounts.admin.id});
await admin('/rest/v1/swim_parent_portal',[{user_id:accounts.parentA.id,family_id:'synthetic-a',login_email:accounts.parentA.email},{user_id:accounts.parentB.id,family_id:'synthetic-b',login_email:accounts.parentB.email}]);
await admin('/rest/v1/swim_tutor_portal',{email:accounts.tutor.email,user_id:accounts.tutor.id,snapshot:{assignments:[]}});
await admin('/rest/v1/swim_app_data',{students:[{id:'synthetic-a',name:'Synthetic learner',studentNumber:'TEST1',enrollments:[{id:'en-a',courseName:'Synthetic course',classSize:'1:1',netFee:280}]},{id:'synthetic-b',studentNumber:'TEST2'}],suite:{settings:{brandName:'synthetic',companyProfile:{invoiceTerms:'Synthetic term at issue'}},payments:[{id:'payment-test',receiptNo:'SAMPLE-001',amount:100}],lessonBookings:[]},revision:0});
async function gateway(body,token){return call('/functions/v1/swim-admin-gateway',{method:'POST',headers:{...jsonHeaders,...(token?{Authorization:'Bearer '+token}:{})},body:JSON.stringify(body)});}
async function expected(body,token,status){const r=await gateway(body,token);assert.equal(r.status,status,body.action+' '+(body.operation||'')+' expected '+status);return r.json();}
console.log('Local role login checks');
for(const [name,a] of Object.entries(accounts)){
 const role=name.startsWith('parent')?'parent':name;
 const r=await expected({action:'login',email:a.email,password},null,name==='unlinked'?403:200);
 if(name!=='unlinked'){assert.equal(r.role,role);assert.ok(r.accessToken);a.token=r.accessToken;}
}
await expected({action:'data-read'},null,401);
await expected({action:'data-read'},'not-a-real-token',401);
await expected({action:'login',email:accounts.admin.email,password:'incorrect'},null,401);
for(const name of ['parentA','parentB','tutor'])await expected({action:'data-read'},accounts[name].token,403);
for(const name of ['parentA','parentB']){
 const r=await call('/rest/v1/swim_parent_portal?select=family_id',{headers:{apikey:anon,Authorization:'Bearer '+accounts[name].token}});
 assert.ok(r.ok);assert.deepEqual(await r.json(),[{family_id:name==='parentA'?'synthetic-a':'synthetic-b'}]);
}
console.log('Local cloud data concurrency');
const token=accounts.admin.token;
const read=await expected({action:'data-read'},token,200);assert.equal(read.data.revision,0);
const changed=await Promise.all([1,2].map(i=>gateway({action:'data-patch',revision:0,changes:{fields:{settings:{brandName:'synthetic-'+i,companyProfile:{invoiceTerms:'Synthetic term at issue'}}}}},token)));
assert.deepEqual(changed.map(r=>r.status).sort(),[200,409],'concurrent update must commit exactly once');
const updated=await expected({action:'data-read'},token,200);assert.equal(updated.data.revision,1);
await expected({action:'data-save',revision:1,students:updated.data.students,suite:{...updated.data.suite,payments:[]}},token,400);
console.log('Local billing permission checks');
// Exercise the actual billing gateway, not a mocked API or a hosted project.
for(const name of ['parentA','parentB','tutor']) {
 await expected({action:'billing-list'},accounts[name].token,403);
 await expected({action:'billing-issue',requestId:randomUUID(),input:{}},accounts[name].token,403);
}
await expected({action:'billing-list'},null,401);
await expected({action:'billing-list'},'not-a-real-token',401);
const beforeBilling=await expected({action:'data-read'},token,200);
const issueDate=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Hong_Kong',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
const input={scene:'NEW',studentId:'synthetic-a',enrollmentId:'en-a',qty:4,known:0,issueDate,route:'FPS',template:'T02',identity:'academy',manualSlots:[],singleType:'',actualPoolId:'',actualPool:'',otherPool:'',showFirst:false,revision:beforeBilling.data.revision,expectedTotal:112000};
assert.deepEqual(await expected({action:'billing-list'},token,200),{ready:true,backdateReady:false,invoices:[]});
const priorYear=Number(issueDate.slice(0,4))-1;
await expected({action:'billing-issue',requestId:randomUUID(),input:{...input,issueDate:priorYear+issueDate.slice(4)}},token,409);
assert.deepEqual(await expected({action:'billing-list'},token,200),{ready:true,backdateReady:false,invoices:[]});
const requestId=randomUUID();
const req={action:'billing-issue',requestId,input};
console.log('Local billing simultaneous issue');
const [first,second]=await Promise.all([expected(req,token,200),expected({...req,requestId:randomUUID()},token,200)]);
console.log('Local billing concurrent responses received');
assert.deepEqual(first,second,'concurrent identical calls must persist exactly one invoice');
assert.equal(first.invoice.official,true);assert.equal(first.invoice.total,112000);assert.equal(first.invoice.grant,0);assert.equal(first.invoice.invoiceTerms,'Synthetic term at issue');
assert.deepEqual(await expected(req,token,200),first);
await expected({...req,requestId:randomUUID(),input:{...input,template:'T03'}},token,409);
await expected({...req,requestId:randomUUID(),input:{...input,qty:3,expectedTotal:1}},token,409);
await expected({...req,requestId:randomUUID(),input:{...input,qty:5,expectedTotal:140000,revision:0}},token,409);
const list=await expected({action:'billing-list'},token,200);assert.deepEqual(list.invoices,[first.invoice]);
const direct=await call('/rest/v1/swim_billing_invoice?select=document',{headers:{apikey:anon,Authorization:'Bearer '+token}});assert.ok(!direct.ok,'direct client access to invoices must stay blocked');
const afterBilling=await expected({action:'data-read'},token,200);assert.deepEqual(afterBilling.data,beforeBilling.data,'issue must not change student data, payments, or revision');
console.log('PASS real LOCAL billing gateway: live admin auth, non-admin rejection, concurrent invoice deduplication, idempotency, price/revision protection, immutable source');
const image='iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/f9sAAAAASUVORK5CYII=';
const upload={action:'brand-asset',operation:'upload',group:'companyLogos',mime:'image/png',image};
for(const name of ['parentA','parentB','tutor'])await expected(upload,accounts[name].token,403);
const saved=await expected(upload,token,200);assert.match(saved.id,/^[a-f0-9-]{36}\.png$/);
const readPayload={action:'brand-asset',operation:'read',id:saved.id};
const r=await expected(readPayload,token,200);assert.equal(r.image,image);
for(const name of ['parentA','parentB','tutor'])await expected(readPayload,accounts[name].token,403);
const anonymous=await call('/storage/v1/object/public/swim-brand-private/'+saved.id,{headers:{apikey:anon}});assert.ok(!anonymous.ok,'private object exposed');
await expected({action:'brand-asset',operation:'delete',id:saved.id},accounts.parentA.token,403);
await expected({action:'brand-asset',operation:'delete',id:saved.id},token,200);
await expected(readPayload,token,404);
console.log('PASS actual LOCAL Auth roles, wrong credentials, unauthorized tokens, parent isolation, concurrent CAS, immutable payment, private storage upload/read/delete');
