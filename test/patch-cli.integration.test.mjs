// One filesystem boundary: supported cached SDK files only; no content DB/allocation/network.
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp,mkdir,readFile,writeFile,rm,readdir } from 'node:fs/promises';
import { join,dirname } from 'node:path';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';
import { createHash } from 'node:crypto';
import { spawnSync } from 'node:child_process';
const home=new URL('../',import.meta.url);
async function snapshot(dir){const files={};for(const entry of await readdir(dir,{withFileTypes:true})){const path=join(dir,entry.name);if(entry.isDirectory()){Object.assign(files,await snapshot(path));}else{files[path]=createHash('sha256').update(await readFile(path)).digest('hex');}}return files;}
await test('clean SDK application is guarded, idempotent and opt-in; incompatible inputs and module collisions cause zero writes',async()=>{
 const pristine=process.env.EMDASH_TEST_PRISTINE_SDK;assert.ok(pristine,'Provide the exact trusted cached pristine SDK directory explicitly');
 const pins=JSON.parse(await readFile(new URL('scripts/local-wordpress/supported-sdk.json',home),'utf8'));
 const temporary=await mkdtemp(join(tmpdir(),'helper-cli-test-'));
 try{
  const project=join(temporary,'project');const sdk=join(project,'node_modules/emdash');
  async function reset(){await rm(sdk,{recursive:true,force:true});for(const path of ['package.json',...Object.keys(pins.baseline)]){await mkdir(dirname(join(sdk,path)),{recursive:true});await writeFile(join(sdk,path),await readFile(join(pristine,path)));}}
  function run(command,...extra){return spawnSync(process.execPath,[fileURLToPath(new URL('bin/emdash-migration-helper.mjs',home)),command,'--project',project,...extra],{encoding:'utf8'});}
  async function predecessorFixture(){
   for(const [path,hash]of Object.entries(pins.storagePredecessor)){
    const current=await readFile(join(sdk,path),'utf8');
    const corrected=".where('field.type', 'in', ['json', 'repeater'])";
    assert.equal(current.split(corrected).length,2);
    const previous=current.replace(corrected,".where('field.type', '=', 'json')");
    assert.equal(createHash('sha256').update(previous).digest('hex'),hash);
    await writeFile(join(sdk,path),previous);
   }
  }
  await reset();let result=run('check');assert.equal(result.status,0);assert.equal(JSON.parse(result.stdout).state,'supported-pristine');
  result=run('apply');assert.equal(result.status,0,result.stderr);assert.equal(JSON.parse(result.stdout).developmentConfigured,false);
  await assert.rejects(readFile(join(sdk,'dist/security-local-wordpress-development.mjs')),error=>error.code==='ENOENT');
  const applied=await snapshot(sdk);result=run('apply');assert.equal(result.status,0);assert.equal(JSON.parse(result.stdout).writes,0);assert.deepEqual(await snapshot(sdk),applied);
  result=run('check');assert.equal(result.status,0);assert.equal(JSON.parse(result.stdout).state,'applied');
  await predecessorFixture();result=run('check');assert.equal(result.status,0);assert.equal(JSON.parse(result.stdout).state,'supported-storage-predecessor');assert.equal(JSON.parse(result.stdout).writes,0);
  const legacyPath=join(sdk,'dist/content-BKHUVsE5.mjs');const legacyBytes=await readFile(legacyPath);await writeFile(legacyPath,Buffer.concat([legacyBytes,Buffer.from('\n// synthetic drift')]));
  const drifted=await snapshot(sdk);result=run('apply');assert.equal(result.status,1);assert.match(result.stderr,/INCOMPATIBLE_BASELINE_NO_WRITES/);assert.deepEqual(await snapshot(sdk),drifted);await writeFile(legacyPath,legacyBytes);
  result=run('apply');assert.equal(result.status,0,result.stderr);assert.equal(JSON.parse(result.stdout).writes,2);
  assert.deepEqual(await snapshot(sdk),applied);result=run('apply');assert.equal(result.status,0);assert.equal(JSON.parse(result.stdout).writes,0);
  await writeFile(join(sdk,'src/security/ssrf.ts'),'unexpected synthetic edit');let before=await snapshot(sdk);result=run('apply');assert.equal(result.status,1);assert.match(result.stderr,/INCOMPATIBLE_BASELINE_NO_WRITES/);assert.deepEqual(await snapshot(sdk),before);
  const pkg=JSON.parse(await readFile(join(sdk,'package.json'),'utf8'));pkg.version='99.0.0';await writeFile(join(sdk,'package.json'),JSON.stringify(pkg));before=await snapshot(sdk);result=run('apply');assert.equal(result.status,1);assert.match(result.stderr,/VERSION_MISMATCH/);assert.deepEqual(await snapshot(sdk),before);
  await reset();await writeFile(join(sdk,'dist/gallery-bindings.mjs'),'unfamiliar pre-existing helper');before=await snapshot(sdk);result=run('apply');assert.equal(result.status,1);assert.match(result.stderr,/MODULE_COLLISION_NO_WRITES/);assert.deepEqual(await snapshot(sdk),before);
  await reset();const config=join(temporary,'explicit-development.json');await writeFile(config,JSON.stringify({origin:'http://fixture.test',address:'127.0.0.1',postType:'probe',mediaRoutes:[]}));
  result=run('apply','--development-config',config);assert.equal(result.status,0,result.stderr);assert.equal(JSON.parse(result.stdout).developmentConfigured,true);
  before=await snapshot(sdk);result=run('apply','--development-config',config);assert.equal(result.status,0);assert.equal(JSON.parse(result.stdout).writes,0);assert.deepEqual(await snapshot(sdk),before);
  result=run('check','--development-config',config);assert.equal(result.status,0);assert.equal(JSON.parse(result.stdout).state,'applied');
  await predecessorFixture();before=await snapshot(sdk);result=run('apply');assert.equal(result.status,1);assert.match(result.stderr,/INCOMPATIBLE_BASELINE_NO_WRITES/);assert.deepEqual(await snapshot(sdk),before);
  result=run('check','--development-config',config);assert.equal(result.status,0);assert.equal(JSON.parse(result.stdout).state,'supported-storage-predecessor');
  result=run('apply','--development-config',config);assert.equal(result.status,0,result.stderr);assert.equal(JSON.parse(result.stdout).writes,2);
  result=run('apply','--development-config',config);assert.equal(result.status,0);assert.equal(JSON.parse(result.stdout).writes,0);
  result=run('check','--development-config',config);assert.equal(result.status,0);assert.equal(JSON.parse(result.stdout).state,'applied');
 }finally{await rm(temporary,{recursive:true,force:true});}
});
