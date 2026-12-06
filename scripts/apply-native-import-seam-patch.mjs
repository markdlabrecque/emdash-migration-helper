// Native function exposure + diagnostic redaction only. No offline adapter or normalization changes.
import { readFile, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { sdkRoot } from './sdk-root.mjs';
const root=sdkRoot(new URL('../node_modules/emdash/',import.meta.url));
const pins=JSON.parse(await readFile(new URL('./local-wordpress/native-seam-pins.json',import.meta.url),'utf8'));
const pkg=JSON.parse(await readFile(new URL('package.json',root),'utf8'));
if(pkg.version!=='1.4.0'){throw new Error('NATIVE_SEAM_VERSION_MISMATCH');}
const staged=[];
for(const pin of pins.files){
 const current=await readFile(new URL(pin.path,root),'utf8');const hash=createHash('sha256').update(current).digest('hex');
 if(![pin.before,pin.after].includes(hash)){throw new Error('NATIVE_SEAM_BASELINE_MISMATCH');}
 const reverse=process.argv.includes('--revert');let result=current;
 if(hash!==(reverse?pin.before:pin.after)){
  for(const [a,b]of reverse?[...pin.edits].reverse():pin.edits){
   const before=reverse?b:a;const after=reverse?a:b;
   if(result.split(before).length!==2){throw new Error('NATIVE_SEAM_ANCHOR_MISMATCH');}result=result.replace(before,after);
  }
 }
 if(createHash('sha256').update(result).digest('hex')!==(reverse?pin.before:pin.after)){throw new Error('NATIVE_SEAM_RESULT_MISMATCH');}
 staged.push([new URL(pin.path,root),result]);
}
const source=await readFile(new URL('src/import/sources/wordpress-plugin.ts',root),'utf8');
const postInterface=source.slice(source.indexOf('interface PluginPost {'),source.indexOf('/** Media response'));
if(!postInterface.endsWith('\n\n')){throw new Error('NATIVE_POST_INTERFACE_MISMATCH');}
staged.push(
 [new URL('dist/native-wordpress-normalizer.mjs',root),'export { normalizeOfflineExporterPost as normalizeWordPressPluginPost } from "./import-yVbfPyfd.mjs";\n'],
 [new URL('dist/native-wordpress-normalizer.d.mts',root),'import type { NormalizedItem } from "emdash";\nexport '+postInterface+'export declare function normalizeWordPressPluginPost(post:PluginPost,siteUrl:string):NormalizedItem;\n'],
 [new URL('dist/native-wordpress-standard.mjs',root),'export { r as fetchPluginContentPage, o as fetchPluginTaxonomies } from "./import-yVbfPyfd.mjs";\nexport { a as preImportWxrTaxonomies } from "./wxr-taxonomies-DbJtWrWM.mjs";\n'],
);
if(createHash('sha256').update(await readFile(new URL('dist/wxr-taxonomies-DbJtWrWM.mjs',root))).digest('hex')!=='762438082045b235de2693f6d02bbb33abe9f3d38e43177d4e62bd1b013ea621'){throw new Error('NATIVE_TERM_SEAM_BASELINE_MISMATCH');}
for(const[path,text]of staged){await writeFile(path,text);}
process.stdout.write(JSON.stringify({patch:'native-import-seam-v1',version:pkg.version,normalizationChanged:false,offlineAdapterQualified:false})+'\n');
