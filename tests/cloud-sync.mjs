import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import vm from "node:vm";
import { mkdtemp, mkdir, cp, readFile as read, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { execFileSync } from "node:child_process";

const source = (await readFile(new URL("../dist/app.js", import.meta.url), "utf8"))
  .replace(/\n\}\)\(\);\s*$/, "\n  globalThis.syncTest = { state, saveAll, checkCloudData, uploadCloudData, cloudDelta, cloudHash, cloudLocalClean, checkAppVersion, preferences: syncPreferences, status: () => cloudStatus, readBase: () => cloudBase, setDraft: value => {settingsDraft=value;} };\n})();");
let remote = { revision: 21, updated_at: "2026-12-21T00:00:00Z", students: [], suite: { lessonBookings: [], payments: [] } };
let reads = 0, metadataReads = 0, writes = 0;
let offline = false, lostResponse = false;
let lastChanges;
const copy = v => JSON.parse(JSON.stringify(v));
function network() { if (offline) throw new Error("offline"); }
function applyCollection(rows = [], change) {
  const map = new Map(rows.map(row => [row.id, row]));
  for (const id of change.remove) map.delete(id);
  for (const row of change.upsert) map.set(row.id, copy(row));
  return change.order.map(id => map.get(id));
}
const admin = {
  setOnExpired() {},
  readData: async () => { network(); reads++; return { data: copy(remote), syncProtocol: 2 }; },
  readDataStatus: async () => { network(); metadataReads++; return { revision: remote.revision, updatedAt: remote.updated_at, syncProtocol: 2 }; },
  patchData: async (revision, changes) => {
    network(); if (revision !== remote.revision) throw Object.assign(new Error("conflict"), { status: 409 });
    writes++; lastChanges = copy(changes);
    if (changes.students) remote.students = applyCollection(remote.students, changes.students);
    for (const [key, change] of Object.entries(changes.collections || {})) remote.suite[key] = applyCollection(remote.suite[key], change);
    Object.assign(remote.suite, copy(changes.fields || {}));
    remote.revision++;
    if (lostResponse) { lostResponse = false; throw new Error("response lost"); }
    return { revision: remote.revision, updatedAt: remote.updated_at };
  }
};
function device(storage = new Map()) {
  const nodes = new Map();
  const cl = { add() {}, remove() {}, toggle() {}, contains() { return false; } };
  const node = selector => {
    if (!nodes.has(selector)) nodes.set(selector,{ hidden:false, innerHTML:"", dataset:{}, classList:cl, style:{}, addEventListener(){}, querySelector(){return null;}, querySelectorAll(){return []}, setAttribute(){}, scrollTop:0, close(){this.open=false;} });
    return nodes.get(selector);
  };
  const document = { querySelector:node, querySelectorAll:() => [], addEventListener(){}, documentElement:{dataset:{},classList:cl}, body:{dataset:{},classList:cl} };
  const sandbox = { document, window:{AdminAuth:admin, scrollTo(){}, matchMedia(){return {matches:false};}}, localStorage:{getItem:key=>storage.get(key)||null,setItem:(key,value)=>storage.set(key,value),removeItem:key=>storage.delete(key)}, setTimeout:()=>1, clearTimeout(){}, console };
  vm.runInNewContext(source,sandbox);
  const app=sandbox.syncTest;
  app.state.loggedIn=true;
  app.state.role="admin";
  return {app,storage};
}
const phone = device(), desktop = device();
await phone.app.checkCloudData();
await desktop.app.checkCloudData();
assert.equal(phone.app.cloudLocalClean(),true);
const firstReads=reads;
await phone.app.checkCloudData();
assert.equal(reads,firstReads,"unchanged revision does not download full business data");
assert.ok(metadataReads);
phone.app.state.suite.accounts.push({id:"coach-1",name:"Test coach"});
phone.app.saveAll();
await phone.app.uploadCloudData();
assert.deepEqual(Object.keys(lastChanges),["collections"]);
assert.equal(lastChanges.collections.accounts.upsert[0].id,"coach-1");
assert.equal(remote.revision,22);
await desktop.app.checkCloudData();
assert.equal(desktop.app.state.suite.accounts[0].id,"coach-1");
// A remote change must not replace an unsaved form.
desktop.app.setDraft(true);
phone.app.state.suite.lessonBookings.push({id:"lesson-1"});
phone.app.saveAll();
await phone.app.uploadCloudData();
await desktop.app.checkCloudData();
assert.equal(desktop.app.state.suite.lessonBookings.length,0);
assert.match(desktop.app.status(),/待完成編輯/);
desktop.app.setDraft(false);
await desktop.app.checkCloudData();
assert.equal(desktop.app.state.suite.lessonBookings.length,1);
// Offline edits are durable and recover automatically if the cloud version is unchanged.
offline=true;
desktop.app.state.suite.products.push({id:"product-1",name:"Test"});
desktop.app.saveAll();
await desktop.app.uploadCloudData();
assert.match(desktop.app.status(),/本機資料保留/);
assert.match(desktop.storage.get("swim-class-suite.v2"),/product-1/);
offline=false;
await desktop.app.checkCloudData();
assert.equal(remote.suite.products[0].id,"product-1");
// Same revision conflict: stale clients never overwrite the winner.
await phone.app.checkCloudData();
phone.app.state.suite.accounts[0].name="Phone";
desktop.app.state.suite.accounts[0].name="Desktop";
phone.app.saveAll(); desktop.app.saveAll();
await phone.app.uploadCloudData();
await desktop.app.uploadCloudData();
await desktop.app.checkCloudData();
assert.equal(remote.suite.accounts[0].name,"Phone");
assert.equal(desktop.app.state.suite.accounts[0].name,"Desktop");
assert.match(desktop.app.status(),/不同變更/);
// Lost response after server commit: next check recognizes identical dataset, no duplicate writes.
phone.app.state.suite.products.push({id:"product-2",name:"Test 2"});phone.app.saveAll();
lostResponse=true;
await phone.app.uploadCloudData();
const afterLost=writes;
await phone.app.checkCloudData();
assert.equal(writes,afterLost);
assert.equal(phone.app.cloudLocalClean(),true);
// Do not auto-upload newly imported/local-only data without common revision.
const unsynced=device(new Map([["swim-class-suite.v2",JSON.stringify({products:[{id:"private-local"}]})]]));
await unsynced.app.checkCloudData();
assert.match(unsynced.app.status(),/首次同步/);
assert.equal(unsynced.app.state.suite.products[0].id,"private-local");
// Verify immutable asset cache keys in the deployment artifact (not the live dist).
const tmp=await mkdtemp(join(tmpdir(),"swim-stamp-"));
try {
  await mkdir(join(tmp,"month-pass"));
  await cp(new URL("../dist/index.html",import.meta.url),join(tmp,"index.html"));
  await cp(new URL("../dist/month-pass/index.html",import.meta.url),join(tmp,"month-pass/index.html"));
  const version="a".repeat(40);
  execFileSync(process.execPath,[new URL("../scripts/stamp-deployment.mjs",import.meta.url).pathname,version,tmp]);
  const html=await read(join(tmp,"index.html"),"utf8");
  assert.match(html,new RegExp('name="swim-app-version" content="'+version+'"'));
  assert.ok([...html.matchAll(/(?:src|href)="(\.\/[^"]+\.(?:js|css)[^"]*)"/g)].every(m=>m[1].endsWith("?v="+version)));
  assert.equal(JSON.parse(await read(join(tmp,"version.json"))).version,version);
} finally {await rm(tmp,{recursive:true,force:true});}
console.log("Auto sync tests passed: metadata, two-device delta, drafts, offline retry, conflict, lost response, first sync, deployment stamping.");
