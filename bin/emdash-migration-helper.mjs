#!/usr/bin/env node
// Explicit local SDK files only. No site/source requests, import, runtime or install hooks.
import { readFile,writeFile,mkdir,mkdtemp,rm,lstat } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { resolve,join,dirname } from 'node:path';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';
import ts from 'typescript';
import { validateDevelopmentConfiguration } from '../lib/development-transport.mjs';
const home=new URL('../',import.meta.url);
const digest=bytes=>createHash('sha256').update(bytes).digest('hex');
let temporary;
try{
 const args=process.argv.slice(2);const command=args.shift();const options=new Map();
 while(args.length){const key=args.shift();const value=args.shift();if(!['--project','--development-config'].includes(key)||!value||options.has(key)){throw new Error('EXPLICIT_USAGE_REQUIRED');}options.set(key,value);}
 if(!['apply','check'].includes(command)||!options.has('--project')){throw new Error('EXPLICIT_USAGE_REQUIRED');}
 if(ts.version!=='6.0.3'){throw new Error('HELPER_TYPESCRIPT_VERSION_MISMATCH');}
 const root=join(resolve(options.get('--project')),'node_modules','emdash');
 if(!(await lstat(root)).isDirectory()){throw new Error('REAL_LOCAL_SDK_DIRECTORY_REQUIRED');}
 const pkg=JSON.parse(await readFile(join(root,'package.json'),'utf8'));
 if(pkg.version!=='1.4.0'){throw new Error('HELPER_EMDASH_VERSION_MISMATCH');}
 const pins=JSON.parse(await readFile(new URL('scripts/local-wordpress/supported-sdk.json',home),'utf8'));
 let config;
 if(options.has('--development-config')){config=validateDevelopmentConfiguration(JSON.parse(await readFile(resolve(options.get('--development-config')),'utf8')));}
 const expected={...(config?pins.development:pins.applied)};
 if(config){
  const generic=await readFile(new URL('scripts/local-wordpress/development-transport.mts',home),'utf8');
  const source=generic+'\nexport const { SOURCE_ORIGIN,SOURCE_ADDRESS,MAX_RESPONSE_BYTES,selectedDevelopmentSource,validateDevelopmentResponse,developmentContentPageSize,admittedDevelopmentMedia,validateDevelopmentRequestScope,fetchDevelopmentSource }=createDevelopmentTransport('+JSON.stringify(config)+');\n';
  expected['src/security/local-wordpress-development.ts']=digest(source);
  expected['dist/security-local-wordpress-development.mjs']=digest(ts.transpileModule(source,{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.ES2022}}).outputText);
 }
 async function matches(map){for(const[path,hash]of Object.entries(map)){try{if(digest(await readFile(join(root,path)))!==hash){return false;}}catch(error){if(error.code==='ENOENT'){return false;}throw error;}}return true;}
 const predecessorExpected={...expected,...pins.storagePredecessor};
 const applied=await matches(expected);const pristine=await matches(pins.baseline);const predecessor=await matches(predecessorExpected);
 if(!applied&&!pristine&&!predecessor){throw new Error('HELPER_INCOMPATIBLE_BASELINE_NO_WRITES');}
 if(pristine&&!applied){for(const[path,hash]of Object.entries(expected)){if(path in pins.baseline){continue;}try{if(digest(await readFile(join(root,path)))!==hash){throw new Error('HELPER_GENERATED_MODULE_COLLISION_NO_WRITES');}}catch(error){if(error.code!=='ENOENT'){throw error;}}}}
 if(command==='check'||applied){process.stdout.write(JSON.stringify({version:pkg.version,state:applied?'applied':predecessor?'supported-storage-predecessor':'supported-pristine',developmentConfigured:Boolean(config),writes:0})+'\n');}
 else{
  temporary=await mkdtemp(join(tmpdir(),'emdash-helper-'));
  await mkdir(join(temporary,'src/security'),{recursive:true});
  await writeFile(join(temporary,'package.json'),JSON.stringify(pkg));
  for(const path of Object.keys(predecessor?expected:pins.baseline)){const dest=join(temporary,path);await mkdir(dirname(dest),{recursive:true});await writeFile(dest,await readFile(join(root,path)));}
  if(predecessor){
   for(const name of ['author-exclusion','gallery-binding','empty-values']){
    const result=spawnSync(process.execPath,[fileURLToPath(new URL(`scripts/apply-${name}-patch.mjs`,home)),'--sdk-dir',temporary,'--revert'],{encoding:'utf8'});
    if(result.status!==0){throw new Error('HELPER_PREDECESSOR_REVERSAL_FAILED_NO_TARGET_WRITES');}
   }
  }
  const controllers=predecessor?['empty-values','gallery-binding','author-exclusion']:['native-import-seam','empty-values','gallery-binding','author-exclusion'];
  let configPath;
  if(config&&!predecessor){configPath=join(temporary,'explicit-development.json');await writeFile(configPath,JSON.stringify(config),{mode:0o600});controllers.push('local-wordpress');}
  for(const name of controllers){
   const args=[fileURLToPath(new URL(`scripts/apply-${name}-patch.mjs`,home)),'--sdk-dir',temporary];
   if(name==='local-wordpress'){args.push('--development-config',configPath);}
   const result=spawnSync(process.execPath,args,{encoding:'utf8'});
   if(result.status!==0){throw new Error('HELPER_STAGED_CONTROLLER_FAILED_NO_TARGET_WRITES');}
  }
  for(const[path,hash]of Object.entries(expected)){if(digest(await readFile(join(temporary,path)))!==hash){throw new Error('HELPER_STAGED_RESULT_MISMATCH_NO_TARGET_WRITES');}}
  if(!await matches(predecessor?predecessorExpected:pins.baseline)){throw new Error('HELPER_TARGET_CHANGED_NO_WRITES');}
  let writes=0;
  for(const path of Object.keys(expected)){
   const bytes=await readFile(join(temporary,path));const target=join(root,path);await mkdir(dirname(target),{recursive:true});
   let same=false;try{same=digest(await readFile(target))===digest(bytes);}catch(error){if(error.code!=='ENOENT'){throw error;}}
   if(!same){await writeFile(target,bytes);writes++;}
  }
  process.stdout.write(JSON.stringify({version:pkg.version,state:'applied',developmentConfigured:Boolean(config),writes})+'\n');
 }
}catch(error){const code=error instanceof Error&&/^[A-Z][A-Z0-9_]+$/.test(error.message)?error.message:'HELPER_FAILED_DETAILS_REDACTED';process.stderr.write(code+'\n');process.exitCode=1;}
finally{if(temporary){await rm(temporary,{recursive:true,force:true});}}
