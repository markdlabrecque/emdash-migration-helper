// Explicit opt-in at the existing standard seam; no source/identity substitution.
import { readFile, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { sdkRoot } from './sdk-root.mjs';
const root = sdkRoot(new URL('../node_modules/emdash/',import.meta.url));
const pins=JSON.parse(await readFile(new URL('./local-wordpress/author-pins.json',import.meta.url),'utf8'));
const pkg=JSON.parse(await readFile(new URL('package.json',root),'utf8'));
if(pkg.version!=='1.4.0'||pins.version!==pkg.version){throw new Error('AUTHOR_PATCH_VERSION_MISMATCH');}
const marker='// ll-native-author-exclusion-v1\n';
const staged=[];const files=[];
for(const pin of pins.files){
 const declaration=pin.path.endsWith('.d.mts');const source=pin.path.endsWith('.ts');
 const edits=[];
 if(declaration||source){
  const anchor=declaration?'  importSeo?: boolean;':'\timportSeo?: boolean;';
  edits.push([anchor,anchor+'\n'+(declaration?'  ':' ')+'excludeAuthors?: boolean;']);
 }
 if(!declaration){
  edits.push(
   ['if (config.authorMappings && item.author)', 'if (!config.excludeAuthors && config.authorMappings && item.author)'],
   ['const bylineId = await resolveImportByline(', 'const bylineId = config.excludeAuthors ? undefined : await resolveImportByline('],
  );
 }
 function transform(text,reverse){
  for(const [a,b]of reverse?[...edits].reverse():edits){
   const before=reverse?b:a;const after=reverse?a:b;
   if(text.split(before).length!==2){throw new Error('AUTHOR_PATCH_ANCHOR_MISMATCH');}
   text=text.replace(before,after);
  }
  return text;
 }
 const current=await readFile(new URL(pin.path,root),'utf8');
 const original=current.startsWith(marker)?transform(current.slice(marker.length),true):current;
 if(createHash('sha256').update(original).digest('hex')!==pin.sha256){throw new Error('AUTHOR_PATCH_BASELINE_MISMATCH');}
 const result=process.argv.includes('--revert')?original:marker+transform(original,false);
 staged.push([new URL(pin.path,root),result]);
 files.push({path:pin.path,before:createHash('sha256').update(current).digest('hex'),after:createHash('sha256').update(result).digest('hex')});
}
// Read-back access only: expose existing native repository/API functions, not replacements.
for(const pin of pins.verificationFiles){
 if(createHash('sha256').update(await readFile(new URL(pin.path,root))).digest('hex')!==pin.sha256){throw new Error('NATIVE_VERIFICATION_BASELINE_MISMATCH');}
}
staged.push(
 [new URL('dist/native-import-verification.mjs',root),'export { t as TaxonomyRepository } from "./taxonomy-CMI5fczd.mjs";\nexport { l as handleTermGet } from "./taxonomies-5SR76j11.mjs";\n'],
 [new URL('dist/native-import-verification.d.mts',root),'import type { Kysely } from "kysely";\nimport type { Database, handleContentGet } from "emdash";\nimport type { Qi as TaxonomyRepository } from "./config-sDhZvkLR.mjs";\nexport { Qi as TaxonomyRepository } from "./config-sDhZvkLR.mjs";\ntype VerificationTerm = Pick<NonNullable<Awaited<ReturnType<TaxonomyRepository["findBySlug"]>>>, "id" | "name" | "slug" | "label" | "parentId">;\nexport declare function handleTermGet(db: Kysely<Database>, taxonomyName: string, termSlug: string, options?: { locale?: string }): Promise<{ success: true; data: { term: VerificationTerm } } | Extract<Awaited<ReturnType<typeof handleContentGet>>, { success: false }>>;\n'],
);
for(const [path,text]of staged){await writeFile(path,text);}
process.stdout.write(JSON.stringify({patch:'ll-native-author-exclusion-v1',version:pkg.version,operation:process.argv.includes('--revert')?'revert':'apply',files})+'\n');
