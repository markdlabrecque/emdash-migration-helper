// No trusted origin, peer, post type or media route defaults. Explicit local development only.
import { z } from 'zod';
import { isIP } from 'node:net';
const schema = z.object({ origin: z.string(), address: z.string(), postType: z.string().regex(/^[a-z][a-z0-9_]*$/), mediaRoutes: z.array(z.string().regex(/^\/[a-z0-9/-]+\/media\/[1-9][0-9]*$/)).max(20), allowDraftContent: z.boolean().optional() }).strict();
export function validateDevelopmentConfiguration(input) {
    const config = schema.parse(input);
    const url = new URL(config.origin);
    const privateAddress = isIP(config.address) === 4 && (/^(127|10)\./.test(config.address) || /^192\.168\./.test(config.address) || /^172\.(1[6-9]|2[0-9]|3[01])\./.test(config.address));
    if (url.origin !== config.origin || url.protocol !== 'http:' || url.username || url.password || !/^[a-z0-9.-]+$/.test(url.hostname) || !(url.hostname === 'localhost' || /\.(test|invalid|localhost|ddev\.site)$/.test(url.hostname)) || !privateAddress) {
        throw new Error('LOCAL_WORDPRESS_EXPLICIT_DEVELOPMENT_CONFIG_REQUIRED');
    }
    return config;
}
function environment() {
    return typeof process === 'undefined' ? {} : process.env;
}
export function createDevelopmentTransport(input) {
    const config = validateDevelopmentConfiguration(input);
    const SOURCE_ORIGIN = config.origin;
    const SOURCE_ADDRESS = config.address;
    const MAX_RESPONSE_BYTES = 8 * 1024 * 1024;
    function selectedDevelopmentSource(input, env = environment()) {
        if (env.NODE_ENV !== 'development' || env.EMDASH_DEV_WORDPRESS_ORIGIN !== SOURCE_ORIGIN) {
            return undefined;
        }
        // Require the literal authority, not WHATWG's normalized decimal/hex IP aliases.
        if (input !== SOURCE_ORIGIN && !input.startsWith(`${SOURCE_ORIGIN}/`) && !input.startsWith(`${SOURCE_ORIGIN}?`)) {
            return undefined;
        }
        if (Array.from(input).some(character => character.charCodeAt(0) <= 32 || character.charCodeAt(0) === 127 || character === '\\')) {
            return undefined;
        }
        let url;
        try {
            url = new URL(input);
        }
        catch {
            return undefined;
        }
        if (url.origin !== SOURCE_ORIGIN || url.username || url.password || url.hash) {
            return undefined;
        }
        return url;
    }
    function validateDevelopmentResponse(status, peer) {
        if (peer !== SOURCE_ADDRESS) {
            throw new Error('LOCAL_WORDPRESS_PEER_MISMATCH');
        }
        // Deny every redirect, including same-origin redirects: no second dispatch,
        // credential forwarding or downgrade/rebinding path exists in this transport.
        if (status >= 300 && status < 400) {
            throw new Error('LOCAL_WORDPRESS_REDIRECT_DENIED');
        }
    }
    function developmentContentPageSize(input, limit, env = environment()) {
        if (!selectedDevelopmentSource(input, env)) {
            return 100;
        }
        if (typeof limit !== 'number' || !Number.isInteger(limit) || limit < 1 || limit > 20) {
            throw new Error('LOCAL_WORDPRESS_CONTENT_SCOPE_EXCEEDED');
        }
        return limit;
    }
    const admittedMediaRoutes = new Set(config.mediaRoutes);
    function admittedDevelopmentMedia(url) {
        if (url.origin !== SOURCE_ORIGIN) {
            return false;
        }
        if (url.pathname === '/' && [...url.searchParams.keys()].length === 1) {
            return admittedMediaRoutes.has(url.searchParams.get('rest_route') ?? '');
        }
        return url.search === '' && url.pathname.startsWith('/wp-json/') && admittedMediaRoutes.has(url.pathname.slice('/wp-json'.length));
    }
    function validateDevelopmentRequestScope(url) {
        if (admittedDevelopmentMedia(url)) {
            return;
        }
        let route = url.searchParams.get('rest_route') ?? url.pathname;
        // Reject encoded/case aliases too; WordPress route matching is case-insensitive.
        for (let depth = 0; depth < 4 && route.includes('%'); depth++) {
            try {
                route = decodeURIComponent(route);
            }
            catch {
                throw new Error('LOCAL_WORDPRESS_MEDIA_NOT_ADMITTED');
            }
        }
        const sensitiveRoute = route.toLowerCase();
        // Only explicitly configured authenticated byte routes; never a media catalog.
        if (route.includes('%') || sensitiveRoute.includes('/media') || sensitiveRoute.includes('/uploads')) {
            throw new Error('LOCAL_WORDPRESS_MEDIA_NOT_ADMITTED');
        }
        if (!/\/emdash\/v1\/(probe|analyze|taxonomies|content)$/.test(route)) {
            throw new Error('LOCAL_WORDPRESS_ROUTE_NOT_ADMITTED');
        }
        if (route.endsWith('/emdash/v1/content')) {
            const count = Number(url.searchParams.get('per_page'));
            if (!Number.isInteger(count) || count < 1 || count > 20 || url.searchParams.get('post_type') !== config.postType || !(url.searchParams.get('status') === 'publish' || (config.allowDraftContent === true && url.searchParams.get('status') === 'any'))) {
                throw new Error('LOCAL_WORDPRESS_CONTENT_SCOPE_EXCEEDED');
            }
        }
    }
    async function fetchDevelopmentSource(input, init) {
        const url = selectedDevelopmentSource(input);
        if (!url) {
            throw new Error('LOCAL_WORDPRESS_POLICY_DISABLED_OR_UNRELATED');
        }
        validateDevelopmentRequestScope(url);
        const method = init?.method ?? 'GET';
        if (!['GET', 'HEAD'].includes(method) || init?.body) {
            throw new Error('LOCAL_WORDPRESS_METHOD_DENIED');
        }
        const headers = new Headers(init?.headers);
        if (admittedDevelopmentMedia(url)) {
            const token = process.env.EMDASH_DEV_WORDPRESS_MEDIA_AUTH;
            if (!token || (headers.has('authorization') && headers.get('authorization') !== `Basic ${token}`)) {
                throw new Error('LOCAL_WORDPRESS_MEDIA_AUTH_REQUIRED');
            }
            headers.set('authorization', `Basic ${token}`);
        }
        if (headers.has('host') && headers.get('host') !== new URL(SOURCE_ORIGIN).host) {
            throw new Error('LOCAL_WORDPRESS_HOST_DENIED');
        }
        // Do not accept caller-defined connection-level headers.
        for (const name of ['connection', 'transfer-encoding', 'content-length', 'upgrade', 'proxy-authorization']) {
            if (headers.has(name)) {
                throw new Error('LOCAL_WORDPRESS_CONNECTION_HEADER_DENIED');
            }
        }
        headers.set('host', new URL(SOURCE_ORIGIN).host);
        const { request } = await import('node:http');
        return new Promise((resolve, reject) => {
            const req = request({ hostname: SOURCE_ADDRESS, port: Number(new URL(SOURCE_ORIGIN).port || 80), path: url.pathname + url.search, method,
                headers: Object.fromEntries(headers), agent: false, signal: init?.signal ?? undefined }, res => {
                try {
                    validateDevelopmentResponse(res.statusCode ?? 0, res.socket.remoteAddress);
                }
                catch (error) {
                    res.destroy();
                    reject(error);
                    return;
                }
                const chunks = [];
                let bytes = 0;
                res.on('data', (chunk) => {
                    bytes += chunk.length;
                    if (bytes > MAX_RESPONSE_BYTES) {
                        res.destroy(new Error('LOCAL_WORDPRESS_RESPONSE_TOO_LARGE'));
                        return;
                    }
                    chunks.push(chunk);
                });
                res.on('error', () => reject(new Error('LOCAL_WORDPRESS_RESPONSE_FAILED')));
                res.on('end', () => {
                    const responseHeaders = new Headers();
                    for (const [key, value] of Object.entries(res.headers)) {
                        if (value !== undefined) {
                            responseHeaders.set(key, Array.isArray(value) ? value.join(', ') : value);
                        }
                    }
                    const status = res.statusCode ?? 502;
                    const body = method === 'HEAD' || [204, 205, 304].includes(status) ? null : Buffer.concat(chunks);
                    resolve(new Response(body, { status, headers: responseHeaders }));
                });
            });
            req.setTimeout(10_000, () => req.destroy(new Error('LOCAL_WORDPRESS_TIMEOUT')));
            req.on('error', () => reject(new Error('LOCAL_WORDPRESS_REQUEST_FAILED')));
            req.end();
        });
    }
    return { SOURCE_ORIGIN, SOURCE_ADDRESS, MAX_RESPONSE_BYTES, selectedDevelopmentSource, validateDevelopmentResponse, developmentContentPageSize, admittedDevelopmentMedia, validateDevelopmentRequestScope, fetchDevelopmentSource };
}
