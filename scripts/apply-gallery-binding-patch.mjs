// Version-pinned, reversible opt-in native binding. No LL IDs or source URLs.
import { readFile, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import ts from 'typescript';
import { sdkRoot } from './sdk-root.mjs';
const root = sdkRoot(new URL('../node_modules/emdash/',import.meta.url));
const pins = JSON.parse(await readFile(new URL('./local-wordpress/gallery-pins.json',import.meta.url),'utf8'));
const pkg = JSON.parse(await readFile(new URL('package.json',root),'utf8'));
if (pkg.version !== '1.4.0' || pins.version !== pkg.version) { throw new Error('GALLERY_PATCH_VERSION_MISMATCH'); }
const marker = '// ll-native-gallery-v1\n';
const block = `
   // Bind before the native content write; never repair persisted payloads.
   if (config.nativeGallery) {
    const options = config.nativeGallery;
    const field = await schemaRegistry.getField(collection, options.field);
    if (!field || field.type !== "repeater" || !field.validation?.subFields?.some(sub => sub.slug === options.imageKey && sub.type === "image")) throw new Error("NATIVE_GALLERY_SCHEMA_NOT_TYPED");
    const ids = galleryMediaIds(options);
    const media = ids.length ? await emdash.db.selectFrom("media").select("id").where("id", "in", ids).where("mime_type", "like", "image/%").execute() : [];
    const bound = bindNativeGallery(typeof acf === "object" && acf !== null ? Reflect.get(acf, options.field) : undefined, options, new Set(media.map(row => row.id)));
    if (bound.value !== undefined) data[options.field] = bound.value;
    if (bound.featured) {
     const featured = await schemaRegistry.getField(collection, "featured_image");
     if (featured && featured.type !== "image") throw new Error("NATIVE_GALLERY_FEATURED_SCHEMA_INVALID");
     if (!featured) await schemaRegistry.createField(collection, {slug:"featured_image",label:"Featured Image",type:"image",required:false});
     data.featured_image = bound.featured;
    }
   }
`;
const staged=[];const files=[];
for (const pin of pins.files) {
 const declaration=pin.path.endsWith('.d.mts');
 const source=pin.path.endsWith('.ts');
 const helper='../../../../../'+(source?'security/gallery-bindings.js':'gallery-bindings.mjs');
 const prefix=marker+(declaration ? `import type { NativeGalleryOptions } from '${helper}';\n` : `import { bindNativeGallery, galleryMediaIds${source?', type NativeGalleryOptions':''} } from '${helper}';\n`);
 const edits=declaration ? [['  importSeo?: boolean;','  importSeo?: boolean;\n  nativeGallery?: NativeGalleryOptions;']] : [
  [source?'\timportSeo?: boolean;':'',source?'\timportSeo?: boolean;\n nativeGallery?: NativeGalleryOptions;':''],
  [source?'\t\t\t// Resolve author ID from mappings':'\t\t\tlet authorId;',block+(source?'\t\t\t// Resolve author ID from mappings':'\t\t\tlet authorId;')],
 ].filter(([before])=>before);
 function transform(text,reverse) {
  for (const [a,b] of reverse ? [...edits].reverse() : edits) {
   const before=reverse?b:a;const after=reverse?a:b;
   if (text.split(before).length!==2) {throw new Error('GALLERY_PATCH_ANCHOR_MISMATCH');}
   text=text.replace(before,after);
  }
  return text;
 }
 const current=await readFile(new URL(pin.path,root),'utf8');
 const original=current.startsWith(prefix)?transform(current.slice(prefix.length),true):current;
 if (createHash('sha256').update(original).digest('hex')!==pin.sha256) {throw new Error('GALLERY_PATCH_BASELINE_MISMATCH');}
 const result=process.argv.includes('--revert')?original:prefix+transform(original,false);
 staged.push([new URL(pin.path,root),result]);
 files.push({path:pin.path,before:createHash('sha256').update(current).digest('hex'),after:createHash('sha256').update(result).digest('hex')});
}
const helper=await readFile(new URL('./local-wordpress/gallery-bindings.mts',import.meta.url),'utf8');
const options={target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.ES2022};
const compiled=ts.transpileModule(helper,{compilerOptions:options,reportDiagnostics:true});
const declaration=ts.transpileDeclaration(helper,{compilerOptions:options,fileName:'gallery-bindings.mts',reportDiagnostics:true});
if ([...compiled.diagnostics??[],...declaration.diagnostics??[]].some(d=>d.category===ts.DiagnosticCategory.Error)) {throw new Error('GALLERY_HELPER_COMPILE_FAILED');}
staged.push([new URL('src/security/gallery-bindings.ts',root),helper],[new URL('dist/gallery-bindings.mjs',root),compiled.outputText],[new URL('dist/gallery-bindings.d.mts',root),declaration.outputText]);
for (const [path,text] of staged) {await writeFile(path,text);}
process.stdout.write(JSON.stringify({patch:'ll-native-gallery-v1',version:pkg.version,operation:process.argv.includes('--revert')?'revert':'apply',files})+'\n');
