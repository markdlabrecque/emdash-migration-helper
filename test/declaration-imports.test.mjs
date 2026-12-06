// Unit: pure text rewrite of emitted helper declarations; no filesystem or SDK.
import test from 'node:test';
import assert from 'node:assert/strict';
import { rewriteDeclarationTypeImports } from '../scripts/declaration-imports.mjs';

await test('imports used only in type positions become type-only imports', () => {
 const emitted = "import { z } from 'zod';\ndeclare const json: ReturnType<typeof z.json>;\nexport type JsonValue = z.infer<typeof json>;\n";
 assert.equal(rewriteDeclarationTypeImports(emitted), emitted.replace("import { z }", "import type { z }"));
});

await test('imports the declaration needs as values stay value imports', () => {
 const emitted = "import { x, Shape } from 'lib';\nexport declare const y: typeof x;\nexport declare const s: Shape;\nexport { x };\n";
 assert.equal(rewriteDeclarationTypeImports(emitted), emitted.replace("import { x, Shape }", "import { x, type Shape }"));
});

await test('existing type-only imports and declarations without imports are unchanged', () => {
 const emitted = "import type { MediaProvider } from 'emdash/media';\nexport declare function f(p: MediaProvider): void;\n";
 assert.equal(rewriteDeclarationTypeImports(emitted), emitted);
});
