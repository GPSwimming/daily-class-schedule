// Local offline tool. Never use on a server or commit real backups or keys.
import {createCipheriv,createDecipheriv,randomBytes} from 'node:crypto';
import {readFile,writeFile,stat} from 'node:fs/promises';
import {pathToFileURL} from 'node:url';
const magic=Buffer.from('GPBK1\0');
const cap=256*1024*1024;
export async function transformBackup(mode,input,keyFile,output){
 if(!['encrypt','decrypt'].includes(mode))throw Error('Expected encrypt or decrypt');
 const info=await stat(keyFile);
 if(!info.isFile()||info.size!==32)throw Error('Expected a separate 32-byte binary key file');
 if(process.platform!=='win32'&&(info.mode&0o077)!==0)throw Error('Key file permissions must restrict access to the owner');
 const inInfo=await stat(input);
 if(!inInfo.isFile()||inInfo.size>cap+(mode==="decrypt"?magic.length+28:0))throw Error('Backup must be a regular file no larger than 256 MiB');
 const key=await readFile(keyFile);
 let payload=await readFile(input);
 try{
  if(mode==='encrypt'){
   const iv=randomBytes(12),cipher=createCipheriv('aes-256-gcm',key,iv);
   cipher.setAAD(magic);
   const ciphertext=Buffer.concat([cipher.update(payload),cipher.final()]);
   await writeFile(output,Buffer.concat([magic,iv,cipher.getAuthTag(),ciphertext]),{flag:'wx',mode:0o600});
  }else{
   if(payload.length<magic.length+28||!payload.subarray(0,magic.length).equals(magic))throw Error('Invalid encrypted backup format');
   const offset=magic.length,decipher=createDecipheriv('aes-256-gcm',key,payload.subarray(offset,offset+12));
   decipher.setAAD(magic);decipher.setAuthTag(payload.subarray(offset+12,offset+28));
   const restored=Buffer.concat([decipher.update(payload.subarray(offset+28)),decipher.final()]);
   try{await writeFile(output,restored,{flag:'wx',mode:0o600});}finally{restored.fill(0)}
  }
 }finally{key.fill(0);payload.fill(0)}
}
if(import.meta.url===pathToFileURL(process.argv[1]||'').href){
 const [mode,input,keyFile,output]=process.argv.slice(2);
 if(!output||!keyFile||!input){console.error('Usage: node scripts/backup-crypto.mjs encrypt|decrypt INPUT KEYFILE NEW_OUTPUT');process.exitCode=1;}
 else try{await transformBackup(mode,input,keyFile,output);console.log('Backup operation completed. Key and content not printed.');}catch(e){console.error('Backup operation failed:',e.message);process.exitCode=1}
}
