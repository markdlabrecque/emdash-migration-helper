// One development-only DDEV origin. Independent of the paused offline adapter.
import { readFile, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import ts from 'typescript';
import { sdkRoot } from './sdk-root.mjs';
const root = sdkRoot(new URL('../node_modules/emdash/', import.meta.url));
const pkg = JSON.parse(await readFile(new URL('package.json', root), 'utf8'));
if (pkg.version !== '1.4.0') { throw new Error('LOCAL_WORDPRESS_PATCH_VERSION_MISMATCH'); }
const inputs = [
 ['src/security/ssrf.ts', 'b8342abfd64b394c6ad0356593bd9eb41642dc4c5a990cd6b33b5b938e68a6f2'],
 ['dist/ssrf-BcYjyM4M.mjs', 'b0438d14f22ca217d3ade81cc26b9d46894de8bfb3244380664410245f4ab04e'],
];
const staged = [];
const once = (text, oldText, newText) => {
 if (text.split(oldText).length !== 2) { throw new Error('LOCAL_WORDPRESS_PATCH_ANCHOR_MISMATCH'); }
 return text.replace(oldText, newText);
};
const validateBranch = '\n const developmentSource = selectedDevelopmentSource(url);\n if (developmentSource) return developmentSource;';
const fetchBranch = `
 if (selectedDevelopmentSource(url)) {
  if (options?.httpsOnly === true) throw new SsrfError('Only HTTPS URLs are allowed');
  try { return await fetchDevelopmentSource(url, init); }
  catch (error) {
   const message = error instanceof Error && /^LOCAL_WORDPRESS_[A-Z_]+$/.test(error.message) ? error.message : 'LOCAL_WORDPRESS_TRANSPORT_FAILED';
   throw new SsrfError(message);
  }
 }`;
const resolveBranch = '\n if (selectedDevelopmentSource(url)) return { url: parsed, addresses: [SOURCE_ADDRESS] };';
for (const [path, expected] of inputs) {
 const src = path.endsWith('.ts');
 const helper = `./${src ? '' : 'security-'}local-wordpress-development${src ? '.js' : '.mjs'}`;
 const prefix = `import { selectedDevelopmentSource, fetchDevelopmentSource, SOURCE_ADDRESS } from '${helper}';\n`;
 const previousPrefix = `import { selectedDevelopmentSource, fetchDevelopmentSource } from '${helper}';\n`;
 const signature = src ? 'export function validateExternalUrl(url: string): URL {' : 'function validateExternalUrl(url) {';
 const fetchStart = src ? '): Promise<Response> {\n\tlet currentUrl = url;' : 'async function ssrfSafeFetch(url, init, options) {\n\tlet currentUrl = url;';
 const replacement = fetchStart.replace('\n\tlet currentUrl = url;', fetchBranch + '\n\tlet currentUrl = url;');
 let original = await readFile(new URL(path, root), 'utf8');
 // Permit pristine inputs or exact reversible prior/current task-owned patches.
 // Hash the reconstructed upstream bytes before staging any replacement.
 const ownedPrefix = [prefix, previousPrefix].find(value => original.startsWith(value));
 if (ownedPrefix) {
  original = original.slice(ownedPrefix.length);
  original = once(original, signature + validateBranch, signature);
  original = once(original, replacement, fetchStart);
  if (ownedPrefix === prefix) { original = once(original, resolveBranch, ''); }
 }
 if (createHash('sha256').update(original).digest('hex') !== expected) { throw new Error('LOCAL_WORDPRESS_PATCH_HASH_MISMATCH'); }
 let text = prefix + original;
 text = once(text, signature, signature + validateBranch);
 text = once(text, fetchStart, replacement);
 text = once(text, '\tconst parsed = validateExternalUrl(url);', '\tconst parsed = validateExternalUrl(url);' + resolveBranch);
 staged.push([new URL(path, root), text]);
}
// Native SDK otherwise fetches 100 records even when its caller selects limit=1.
// Propagate that limit only for this development source; normal sources stay unchanged.
for (const [path, digests] of [
 ['src/import/sources/wordpress-plugin.ts', ['b72e1acefdb8638f095d72e7af20ad7c2ee5d9a4523c1b8d8402ea91e66e9310', 'bfba92b8a4a787618918aca952c43152ecf6d5a586c33de370c1be343dc5834f']],
 ['dist/import-yVbfPyfd.mjs', ['263a6f45b7a50162d5b2ebbb6877c0a7bbacf4ae950b630aeb65f64ad0127b4e', 'fd178dd335a0e2a565de3721228c3f8103374c305c6d23921a31b14073daf304']],
]) {
 const src = path.endsWith('.ts');
 const prefix = `import { developmentContentPageSize } from '${src ? '../../security/local-wordpress-development.js' : './security-local-wordpress-development.mjs'}';\n`;
 const anchor = 'per_page: "100"';
 const replacement = 'per_page: String(developmentContentPageSize(siteUrl, options.limit))';
 let original = await readFile(new URL(path, root), 'utf8');
 if (original.startsWith(prefix)) { original = once(original.slice(prefix.length), replacement, anchor); }
 if (!digests.includes(createHash('sha256').update(original).digest('hex'))) { throw new Error('LOCAL_WORDPRESS_PAGINATION_HASH_MISMATCH'); }
 staged.push([new URL(path, root), prefix + once(original, anchor, replacement)]);
}
const configIndex=process.argv.indexOf('--development-config');
if(configIndex<0||!process.argv[configIndex+1]){throw new Error('LOCAL_WORDPRESS_EXPLICIT_CONFIG_REQUIRED');}
const { validateDevelopmentConfiguration }=await import('../lib/development-transport.mjs');
const config=validateDevelopmentConfiguration(JSON.parse(await readFile(process.argv[configIndex+1],'utf8')));
const generic=await readFile(new URL('./local-wordpress/development-transport.mts', import.meta.url), 'utf8');
const policy=generic+'\nexport const { SOURCE_ORIGIN,SOURCE_ADDRESS,MAX_RESPONSE_BYTES,selectedDevelopmentSource,validateDevelopmentResponse,developmentContentPageSize,admittedDevelopmentMedia,validateDevelopmentRequestScope,fetchDevelopmentSource }=createDevelopmentTransport('+JSON.stringify(config)+');\n';
const compiled = ts.transpileModule(policy, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ES2022 }, reportDiagnostics: true });
if (compiled.diagnostics?.some(d => d.category === ts.DiagnosticCategory.Error)) { throw new Error('LOCAL_WORDPRESS_POLICY_TRANSPILE_FAILED'); }
staged.push(
 [new URL('src/security/local-wordpress-development.ts', root), policy],
 [new URL('dist/security-local-wordpress-development.mjs', root), compiled.outputText],
 // Existing STANDARD HTTP/term-plan helpers; no offline input or normalizer.
 [new URL('dist/local-wordpress-standard.mjs', root), 'export { r as fetchPluginContentPage, o as fetchPluginTaxonomies } from "./import-yVbfPyfd.mjs";\nexport { a as preImportWxrTaxonomies } from "./wxr-taxonomies-DbJtWrWM.mjs";\n'],
 [new URL('dist/local-wordpress-standard.d.mts', root), 'import type { Kysely } from "kysely";\nimport type { Database, NormalizedItem, WxrPost, WxrCategory, WxrTag, WxrTerm } from "emdash";\nimport type { t as TaxonomyImportPlan } from "./wxr-taxonomies-Dy2i2ON3.mjs";\nexport declare function fetchPluginContentPage(options: { siteUrl: string; token: string; postType: string; page: number; perPage: number; includeDrafts: boolean }): Promise<{ items: Array<NormalizedItem>; totalPages: number }>;\nexport declare function fetchPluginTaxonomies(siteUrl: string, token: string): Promise<Array<{ name: string; label: string; label_singular?: string; hierarchical: boolean; post_types?: Array<string>; terms: Array<{ id: number; name: string; slug: string; description: string; parent: number | null; count: number }> }>>;\nexport declare function preImportWxrTaxonomies(db: Kysely<Database>, posts: Array<WxrPost>, categories: Array<WxrCategory>, tags: Array<WxrTag>, terms: Array<WxrTerm>, locale: string | undefined): Promise<TaxonomyImportPlan>;\n'],
);
if (createHash('sha256').update(await readFile(new URL('dist/wxr-taxonomies-DbJtWrWM.mjs', root))).digest('hex') !== '762438082045b235de2693f6d02bbb33abe9f3d38e43177d4e62bd1b013ea621') { throw new Error('LOCAL_WORDPRESS_TAXONOMY_HASH_MISMATCH'); }
for (const [path, text] of staged) { await writeFile(path, text); }
process.stdout.write(JSON.stringify({ version: pkg.version, patched: inputs.map(([path]) => path), disabledByDefault: true, productionAvailable: false }) + '\n');
