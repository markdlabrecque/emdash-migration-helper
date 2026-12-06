import test from 'node:test';
import assert from 'node:assert/strict';
import { assertTaxonomyPolicy, assertNativeTaxonomyPlan } from '../lib/taxonomy-policy.mjs';
await test('preflight fails closed on filtered, missing or ambiguous assignments without modifying inputs', () => {
    const expected = [{ name: 'category', slug: 'synthetic' }];
    const terms = [{ ...expected[0], name: 'category', slug: 'synthetic', id: 'synthetic-term' }];
    const denied = [{ name: 'category', collections: ['posts'] }];
    const before = structuredClone({ expected, terms, denied });
    assert.throws(() => assertTaxonomyPolicy('probe', expected, denied, terms), /COLLECTION_DENIED/);
    assert.deepEqual({ expected, terms, denied }, before);
    for (const collections of [[], ['posts', 'probe']]) {
        const defs = [{ name: 'category', collections }];
        assert.doesNotThrow(() => assertTaxonomyPolicy('probe', expected, defs, terms));
        assert.throws(() => assertTaxonomyPolicy('probe', expected, [], terms), /DEFINITION_AMBIGUOUS_OR_MISSING/);
        assert.throws(() => assertTaxonomyPolicy('probe', expected, [...defs, ...defs], terms), /DEFINITION_AMBIGUOUS_OR_MISSING/);
        assert.throws(() => assertTaxonomyPolicy('probe', expected, defs, []), /TERM_AMBIGUOUS_OR_MISSING/);
        assert.throws(() => assertTaxonomyPolicy('probe', expected, defs, [...terms, ...terms]), /TERM_AMBIGUOUS_OR_MISSING/);
    }
    assert.throws(() => assertTaxonomyPolicy('', [], [], []), /COLLECTION_REQUIRED/);
    assert.throws(() => assertTaxonomyPolicy('probe', expected, [{ name: 'category', collections: [''] }], terms), /POLICY_INVALID/);
    assert.doesNotThrow(() => assertTaxonomyPolicy('probe', [], [], []));
    const plan = { collectionsByTaxonomy: new Map([['tag', new Set(['posts'])]]), termIdByNameAndSlug: new Map([['tag', new Map([['synthetic', 'synthetic-term']])]]) };
    const memberships = new Map([['post_tag', ['synthetic']]]);
    assert.throws(() => assertNativeTaxonomyPlan('probe', memberships, plan), /COLLECTION_DENIED/);
    plan.collectionsByTaxonomy.set('tag', new Set(['posts', 'probe']));
    assert.doesNotThrow(() => assertNativeTaxonomyPlan('probe', memberships, plan));
});
