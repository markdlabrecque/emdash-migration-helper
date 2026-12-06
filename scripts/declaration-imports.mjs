import ts from 'typescript';

// A reference is type-only when it sits inside a type node, except a class
// `extends` heritage expression, which needs the runtime value.
function isTypePosition(node) {
 for (let current = node.parent; current && !ts.isSourceFile(current); current = current.parent) {
  if (ts.isExpressionWithTypeArguments(current) && ts.isHeritageClause(current.parent) && current.parent.token === ts.SyntaxKind.ExtendsKeyword && ts.isClassLike(current.parent.parent)) { return false; }
  if (ts.isTypeNode(current)) { return true; }
 }
 return false;
}

function bindingsOf(clause) {
 const bindings = [];
 if (clause.name) { bindings.push({ name: clause.name, specifier: undefined }); }
 const named = clause.namedBindings;
 if (named && ts.isNamespaceImport(named)) { bindings.push({ name: named.name, specifier: undefined }); }
 if (named && ts.isNamedImports(named)) {
  for (const element of named.elements) { if (!element.isTypeOnly) { bindings.push({ name: element.name, specifier: element }); } }
 }
 return bindings;
}

/**
 * Rewrites imports in emitted declaration text so bindings used only in type
 * positions become type-only imports. Value-needed bindings keep value imports.
 * @param {string} text
 * @param {string} fileName
 * @returns {string}
 */
export function rewriteDeclarationTypeImports(text, fileName = 'declaration.d.mts') {
 const source = ts.createSourceFile(fileName, text, ts.ScriptTarget.Latest, true);
 const valueNames = new Set();
 const typeNames = new Set();
 const visit = (node) => {
  if (ts.isImportDeclaration(node)) { return; }
  if (ts.isIdentifier(node)) { (isTypePosition(node) ? typeNames : valueNames).add(node.text); }
  ts.forEachChild(node, visit);
 };
 ts.forEachChild(source, visit);
 const typeOnly = (identifier) => typeNames.has(identifier.text) && !valueNames.has(identifier.text);
 const insertions = [];
 for (const statement of source.statements) {
  const clause = ts.isImportDeclaration(statement) ? statement.importClause : undefined;
  if (!clause || clause.isTypeOnly) { continue; }
  const bindings = bindingsOf(clause);
  if (bindings.length === 0) { continue; }
  const whole = bindings.every((binding) => typeOnly(binding.name)) && !(clause.name && clause.namedBindings);
  if (whole) { insertions.push(clause.getStart(source)); continue; }
  for (const binding of bindings) { if (binding.specifier && typeOnly(binding.name)) { insertions.push(binding.specifier.getStart(source)); } }
 }
 let output = text;
 for (const position of insertions.sort((left, right) => right - left)) { output = output.slice(0, position) + 'type ' + output.slice(position); }
 return output;
}
