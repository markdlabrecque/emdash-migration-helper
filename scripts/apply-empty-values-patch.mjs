// EmDash 1.4.0 only. Reversible exact-byte patches; no source values or target repairs.
// NEW database allocations only: legacy JSON scalar rows need a separate migration
// review, not retrospective reinterpretation through this canonical JSON codec.
import { readFile, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import ts from 'typescript';
import { sdkRoot } from './sdk-root.mjs';
const root = sdkRoot(new URL('../node_modules/emdash/', import.meta.url));
const pkg = JSON.parse(await readFile(new URL('package.json', root), 'utf8'));
if (pkg.version !== '1.4.0' || ts.version !== '6.0.3') { throw new Error('EMPTY_VALUES_VERSION_MISMATCH'); }
const predecessorHashes = JSON.parse(await readFile(new URL('./local-wordpress/supported-sdk.json',import.meta.url),'utf8')).storagePredecessor;
const marker = '// ll-empty-values-v1\n';
const body = `
 private jsonFieldsByType = new Map<string, Set<string>>();
 private async prepareJSONFields(type: string): Promise<void> {
  if (this.jsonFieldsByType.has(type)) return;
  const fields = await this.db.selectFrom('_emdash_fields as field')
   .innerJoin('_emdash_collections as collection', 'collection.id', 'field.collection_id')
   .where('collection.slug', '=', type).where('field.type', 'in', ['json', 'repeater']).select('field.slug').execute();
  this.jsonFieldsByType.set(type, new Set(fields.map(field => field.slug)));
 }
 private serializeFieldValue(type: string, key: string, value: unknown): unknown {
  return this.jsonFieldsByType.get(type)?.has(key) ? encodeJsonColumn(value) : serializeValue(value);
 }
`;
const output = ts.transpileModule('class Codec {' + body + '\n}', { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ES2022 } }).outputText;
const compiledBody = output.slice(output.indexOf('{') + 1, output.lastIndexOf('}'));
const hashes = [
 ['src/database/repositories/content.ts','47a706d06a2fae29b2ceca9fb54e6d8054cff68044cfe2d6dd0f32ba067c9fda',true,true],
 ['dist/content-BKHUVsE5.mjs','f6ebd34479c2773a119b6fc0e993bc7b904baa3816aba9fbf240674077474f20',false,true],
 ['src/astro/routes/api/import/wordpress-plugin/execute.ts','fd4d4ada0f43a81f3ac41b8b9fb1f1c610c661e1d445ca9a739d1bffe3b64284',true,false],
 ['dist/astro/routes/api/import/wordpress-plugin/execute.mjs','de6f77bdc9b6f35419eef8fb9050355d5ffe387d906bbe17f5de1233d5062ef0',false,false],
];
const staged = [];
const receipt = [];
for (const [path, hash, source, repository] of hashes) {
 const importPath = source ? (repository ? '../../security/empty-values.js' : '../../../../../security/empty-values.js') : (repository ? './empty-values.mjs' : '../../../../../empty-values.mjs');
 const prefix = marker + `import { ${repository ? 'encodeJsonColumn, decodeJsonColumn' : 'shouldImportMetaValue'} } from '${importPath}';\n`;
 const edits = repository ? [
  ['const tableName = getTableName(type);', 'const tableName = getTableName(type);\n\t\tawait this.prepareJSONFields(type);',40],
  // Pure query-builder helper is synchronous and never maps/serializes data.
  ['await this.prepareJSONFields(type);\n\t\tconst idColumn', 'const idColumn',1],
  [source ? '\tprivate mapRow(' : '\tmapRow(', (source ? body : compiledBody) + (source ? '\tprivate mapRow(' : '\tmapRow('),1],
  ['values.push(serializeValue(value));','values.push(this.serializeFieldValue(type, key, value));',1],
  ['updates[key] = serializeValue(value);','updates[key] = this.serializeFieldValue(type, key, value);',1],
  ['${sql.ref(field)} = ${serializeValue(value)}','${sql.ref(field)} = ${this.serializeFieldValue(type, field, value)}',2],
  ['${sql.ref(key)} = ${serializeValue(value)}','${sql.ref(key)} = ${this.serializeFieldValue(type, key, value)}',1],
  ['data[key] = deserializeValue(value);','data[key] = this.jsonFieldsByType.get(type)?.has(key) ? decodeJsonColumn(value) : deserializeValue(value);',1],
 ] : [
  ['if (value === null || value === "") return;', '/* Schema-aware empty-value admission follows. */',1],
  ['if (!fieldType || fieldSlug in data) return;', 'if (!fieldType || fieldSlug in data || !shouldImportMetaValue(value, fieldType)) return;',1],
 ];
 const transform = (text, reverse, predecessor = false) => {
  for (const [before, after, count] of reverse ? [...edits].reverse() : edits) {
   const expectedAfter = predecessor ? after.replace(".where('field.type', 'in', ['json', 'repeater'])", ".where('field.type', '=', 'json')") : after;
   const from = reverse ? expectedAfter : before;
   const to = reverse ? before : expectedAfter;
   if (text.split(from).length - 1 !== count) { throw new Error('EMPTY_VALUES_PATCH_ANCHOR_MISMATCH'); }
   text = text.replaceAll(from, to);
  }
  return text;
 };
 const current = await readFile(new URL(path, root), 'utf8');
 const original = current.startsWith(prefix) ? transform(current.slice(prefix.length), true, predecessorHashes[path] === createHash('sha256').update(current).digest('hex')) : current;
 if (createHash('sha256').update(original).digest('hex') !== hash) { throw new Error('EMPTY_VALUES_BASELINE_HASH_MISMATCH'); }
 const patched = prefix + transform(original, false);
 const result = process.argv.includes('--revert') ? original : patched;
 staged.push([new URL(path, root), result]);
 receipt.push({ path, baseline: hash, before: createHash('sha256').update(current).digest('hex'), after: createHash('sha256').update(result).digest('hex') });
}
const helper = await readFile(new URL('./local-wordpress/empty-values.mts', import.meta.url), 'utf8');
const compiled = ts.transpileModule(helper, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ES2022 }, reportDiagnostics: true });
if (compiled.diagnostics?.some(diagnostic => diagnostic.category === ts.DiagnosticCategory.Error)) { throw new Error('EMPTY_VALUES_HELPER_TRANSPILE_FAILED'); }
staged.push([new URL('src/security/empty-values.ts',root), helper], [new URL('dist/empty-values.mjs',root), compiled.outputText]);
for (const [path, text] of staged) { await writeFile(path, text); }
process.stdout.write(JSON.stringify({ patch:'ll-empty-values-v1', operation:process.argv.includes('--revert') ? 'revert' : 'apply', version:pkg.version, files:receipt, helperSha256:createHash('sha256').update(helper).digest('hex') }) + '\n');
