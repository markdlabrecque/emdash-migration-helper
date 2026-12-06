// Unit policy only. No DNS, HTTP server, credentials or source data.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createDevelopmentTransport, validateDevelopmentConfiguration } from '../lib/development-transport.mjs';
const config = { origin: 'http://fixture.test:8123', address: '127.0.0.1', postType: 'probe', mediaRoutes: ['/bounded/v1/media/1'] };
await test('portable development transport has no implicit trust and preserves bounded routes, peer and redirect guards', () => {
    const p = createDevelopmentTransport(config);
    const env = { NODE_ENV: 'development', EMDASH_DEV_WORDPRESS_ORIGIN: config.origin };
    for (const disabled of [{}, { NODE_ENV: 'development' }, { ...env, NODE_ENV: 'production' }, { ...env, EMDASH_DEV_WORDPRESS_ORIGIN: 'http://elsewhere.test' }]) {
        assert.equal(p.selectedDevelopmentSource(config.origin, disabled), undefined);
    }
    assert.equal(p.selectedDevelopmentSource(config.origin, env)?.origin, config.origin);
    for (const input of ['http://elsewhere.test:8123', 'http://127.0.0.1:8123', 'http://FIXTURE.test:8123', config.origin + '/#escape', config.origin + String.raw `\@elsewhere.test`]) {
        assert.equal(p.selectedDevelopmentSource(input, env), undefined);
    }
    for (const route of ['/wp-json/bounded/v1/media/1', '/?rest_route=%2Fbounded%2Fv1%2Fmedia%2F1']) {
        assert.equal(p.admittedDevelopmentMedia(new URL(config.origin + route)), true);
    }
    for (const route of ['/wp-json/wp/v2/media', '/wp-json/wp/v2/%256dedia', '/wp-json/WP/v2/MEDIA', '/wp-content/uploads/held.jpeg', '/wp-json/bounded/v1/media/2']) {
        assert.throws(() => p.validateDevelopmentRequestScope(new URL(config.origin + route)), /MEDIA_NOT_ADMITTED/);
    }
    for (const route of ['/arbitrary.jpeg', '/wp-json/wp/v2/users']) {
        assert.throws(() => p.validateDevelopmentRequestScope(new URL(config.origin + route)), /ROUTE_NOT_ADMITTED/);
    }
    assert.doesNotThrow(() => p.validateDevelopmentRequestScope(new URL(config.origin + '/wp-json/emdash/v1/content?post_type=probe&status=publish&per_page=1')));
    assert.throws(() => p.validateDevelopmentRequestScope(new URL(config.origin + '/wp-json/emdash/v1/content?post_type=other&status=publish&per_page=1')), /CONTENT_SCOPE_EXCEEDED/);
    assert.equal(p.developmentContentPageSize(config.origin, 1, env), 1);
    assert.equal(p.developmentContentPageSize('https://example.com', 1, env), 100);
    assert.throws(() => p.validateDevelopmentResponse(302, config.address), /REDIRECT_DENIED/);
    assert.throws(() => p.validateDevelopmentResponse(200, '127.0.0.2'), /PEER_MISMATCH/);
});
await test('draft content is refused by default and admitted only as status=any for the configured type when explicitly opted in', () => {
    const content = (p, query) => () => p.validateDevelopmentRequestScope(new URL(config.origin + '/wp-json/emdash/v1/content?' + query));
    for (const p of [createDevelopmentTransport(config), createDevelopmentTransport({ ...config, allowDraftContent: false })]) {
        assert.throws(content(p, 'post_type=probe&status=any&per_page=1'), /CONTENT_SCOPE_EXCEEDED/);
        assert.doesNotThrow(content(p, 'post_type=probe&status=publish&per_page=1'));
    }
    const opted = createDevelopmentTransport({ ...config, allowDraftContent: true });
    for (const query of ['post_type=probe&status=any&per_page=1', 'post_type=probe&status=any&per_page=20', 'post_type=probe&status=publish&per_page=20']) {
        assert.doesNotThrow(content(opted, query));
    }
    for (const query of ['post_type=other&status=any&per_page=1', 'post_type=probe&status=draft&per_page=1', 'post_type=probe&status=private&per_page=1', 'post_type=probe&status=trash&per_page=1', 'post_type=probe&status=ANY&per_page=1', 'post_type=probe&per_page=1', 'post_type=probe&status=any&per_page=21', 'post_type=probe&status=any&per_page=0', 'post_type=probe&status=any']) {
        assert.throws(content(opted, query), /CONTENT_SCOPE_EXCEEDED/);
    }
    for (const route of ['/wp-json/wp/v2/media', '/wp-json/bounded/v1/media/2']) {
        assert.throws(() => opted.validateDevelopmentRequestScope(new URL(config.origin + route)), /MEDIA_NOT_ADMITTED/);
    }
    assert.throws(() => opted.validateDevelopmentRequestScope(new URL(config.origin + '/wp-json/wp/v2/users')), /ROUTE_NOT_ADMITTED/);
    assert.throws(() => validateDevelopmentConfiguration({ ...config, allowDraftContent: 'yes' }));
});
await test('wildcards, public peers, credentials, catalogs and unexpected configuration keys are not portable trust defaults', () => {
    for (const value of [{}, { ...config, address: '8.8.8.8' }, { ...config, origin: 'http://public.example.com' }, { ...config, origin: 'http://user:secret@fixture.test' }, { ...config, origin: 'http://*.test' }, { ...config, mediaRoutes: ['/wp/v2/media'] }, { ...config, token: 'synthetic-not-accepted' }]) {
        assert.throws(() => validateDevelopmentConfiguration(value));
    }
});
