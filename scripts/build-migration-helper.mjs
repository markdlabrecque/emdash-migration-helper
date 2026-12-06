import { readFile,writeFile,mkdir } from 'node:fs/promises';
import ts from 'typescript';
import { rewriteDeclarationTypeImports } from './declaration-imports.mjs';
if(ts.version!=='6.0.3'){throw new Error('HELPER_TYPESCRIPT_VERSION_MISMATCH');}
const root=new URL('../',import.meta.url);await mkdir(new URL('lib/',root),{recursive:true});
for(const name of ['empty-values','gallery-bindings','image-values','media-integrity','development-transport','taxonomy-policy','cached-normalized-dates']){
 const source=await readFile(new URL(`scripts/local-wordpress/${name}.mts`,root),'utf8');
 const options={target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.ES2022};
 const compiled=ts.transpileModule(source,{compilerOptions:options,reportDiagnostics:true});
 const declaration=ts.transpileDeclaration(source,{compilerOptions:options,fileName:name+'.mts',reportDiagnostics:true});
 if([...compiled.diagnostics??[],...declaration.diagnostics??[]].some(d=>d.category===ts.DiagnosticCategory.Error)){throw new Error('HELPER_DECLARATION_OR_TRANSPILE_FAILED');}
 await writeFile(new URL(`lib/${name}.mjs`,root),compiled.outputText);
 await writeFile(new URL(`lib/${name}.d.mts`,root),rewriteDeclarationTypeImports(declaration.outputText,name+'.d.mts'));
}
await mkdir(new URL('test-built/',root),{recursive:true});
for(const name of ['empty-values','image-values','media-integrity','development-transport','taxonomy-policy','cached-normalized-dates','empty-values.integration','gallery-bindings.integration','author-exclusion.integration','image-values.integration']){
 const source=await readFile(new URL(`scripts/local-wordpress/${name}.test.mts`,root),'utf8');
 const compiled=ts.transpileModule(source,{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.ES2022},reportDiagnostics:true});
 if(compiled.diagnostics?.some(d=>d.category===ts.DiagnosticCategory.Error)){throw new Error('SYNTHETIC_TEST_TRANSPILE_FAILED');}
 const text=compiled.outputText.replaceAll(/(['"])\.\/(empty-values|gallery-bindings|image-values|media-integrity|development-transport|taxonomy-policy|cached-normalized-dates)\.mts\1/g,(_match,quote,name)=>quote+'../lib/'+name+'.mjs'+quote);
 await writeFile(new URL(`test-built/${name}.test.mjs`,root),text);
}
process.stdout.write('GENERIC_HELPERS_AND_SYNTHETIC_TESTS_BUILT\n');
