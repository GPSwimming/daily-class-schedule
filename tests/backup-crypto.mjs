import assert from 'node:assert/strict';
import {randomBytes} from 'node:crypto';
import {mkdtemp,writeFile,readFile,rm,access} from 'node:fs/promises';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {transformBackup} from '../scripts/backup-crypto.mjs';
const dir=await mkdtemp(join(tmpdir(),'gp-fake-backup-'));const p=name=>join(dir,name);
try{
 const fixture=Buffer.from(JSON.stringify({revision:2,students:[{id:'synthetic-student',name:'假資料'}],suite:{payments:[{id:'synthetic-payment',amount:100}],lessonBookings:[{id:'synthetic-lesson'}]}}));
 await writeFile(p('fixture'),fixture,{mode:0o600});
 await writeFile(p('key'),randomBytes(32),{mode:0o600});await writeFile(p('wrong-key'),randomBytes(32),{mode:0o600});
 await transformBackup('encrypt',p('fixture'),p('key'),p('encrypted'));
 await transformBackup('decrypt',p('encrypted'),p('key'),p('restored'));
 assert.deepEqual(await readFile(p('restored')),fixture);
 await assert.rejects(transformBackup('decrypt',p('encrypted'),p('wrong-key'),p('wrong-output')));
 await assert.rejects(access(p('wrong-output')));
 const tampered=await readFile(p('encrypted'));tampered[tampered.length-1]^=1;await writeFile(p('tampered'),tampered);
 await assert.rejects(transformBackup('decrypt',p('tampered'),p('key'),p('tampered-output')));
 await assert.rejects(access(p('tampered-output')));
 await assert.rejects(transformBackup('encrypt',p('fixture'),p('key'),p('encrypted')),{code:'EEXIST'});
 console.log('PASS encrypted synthetic backup byte-exact restore, wrong key and tamper fail closed, no overwrite');
}finally{await rm(dir,{recursive:true,force:true});}
