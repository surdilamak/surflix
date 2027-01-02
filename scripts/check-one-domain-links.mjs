#!/usr/bin/env node
/**
 * One-domain path map check: no server, no DB. Transpiles lib/site-paths.ts and lib/safe-next.ts on the fly and
 * proves the §2.2 path map rows, the safe `next` rule and (by reading the source) the notification, email and Telegram
 * request links. (The ONE_DOMAIN flag precedence and the flag-dependent
 * server links it used to check were removed with the flag, 2027-01-02.)
 *
 *   node scripts/check-one-domain-links.mjs
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL, fileURLToPath } from 'node:url';
import ts from 'typescript';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const out = fs.mkdtempSync(path.join(os.tmpdir(), 'one-domain-'));
for (const f of ['site-paths', 'safe-next']) {
  const src = fs.readFileSync(path.join(root, 'lib', `${f}.ts`), 'utf8');
  const js = ts.transpileModule(src, { compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 } }).outputText
    .replace(/from '\.\/([\w-]+)'/g, "from './$1.mjs'");
  fs.writeFileSync(path.join(out, `${f}.mjs`), js);
}
const sp = await import(pathToFileURL(path.join(out, 'site-paths.mjs')));
const sn = await import(pathToFileURL(path.join(out, 'safe-next.mjs')));

let fail = 0;
const eq = (name, got, want) => {
  const ok = got === want;
  if (!ok) fail++;
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${ok ? '' : `: expected ${want}, got ${got}`}`);
};

// §2.2 old URL -> apex
const rows = [
  ['request', '/', '', '/'],
  ['request', '/', '?open=movie:5', '/title/movie/5'],
  ['request', '/', '?open=movie:78', '/title/movie/78'],
  ['request', '/', '?open=tv:1&request=1', '/title/tv/1?request=1'],
  ['request', '/', '?request=1&open=tv:1&utm=x', '/title/tv/1?request=1&utm=x'],
  ['request', '/', '?open=movie%3A78', '/title/movie/78'],
  ['request', '/', '?open=foo:1', '/?open=foo:1'],
  ['request', '/', '?open=movie:abc', '/?open=movie:abc'],
  ['apex', '/', '?open=movie:78', '/title/movie/78'],
  ['apex', '/', '?open=tv:1&request=1', '/title/tv/1?request=1'],
  ['legacy', '/', '?open=movie:78', '/title/movie/78'],
  ['legacy', '/', '?open=tv:1&request=1', '/title/tv/1?request=1'],
  ['request', '/catalog', '?open=movie:78', '/catalog?open=movie:78'],
  ['apex', '/catalog', '?open=movie:78', '/catalog?open=movie:78'],
  ['request', '/browse', '?type=tv', '/catalog?type=tv'],
  ['request', '/catalog', '?type=tv', '/catalog?type=tv'],
  ['apex', '/browse', '?sort=new', '/catalog?sort=new'],
  ['request', '/requests', '', '/me/requests'],
  ['request', '/trending', '', '/catalog?sort=trending'],
  ['request', '/library', '?x=1', '/catalog?scope=on&x=1'],
  ['request', '/login', '', '/admin/login'],
  ['request', '/admin/pending', '', '/admin/requests'],
  ['request', '/admin/history', '', '/admin/requests?view=history'],
  ['request', '/admin', '', '/admin/login'],
  ['request', '/admin/requests', '', '/admin/requests'],
  ['request', '/help', '', '/me/settings#help'],
  ['request', '/help', '?x=1', '/me/settings?x=1#help'],
  ['reference', '/help', '', '/me/settings#help'],
  ['reference', '/admin', '', '/admin/login'],
  ['legacy', '/admin', '', '/admin/login'],
  ['apex', '/admin', '', '/admin'],
  ['apex', '/help', '', '/me/settings#help'],
  ['request', '/referensi/galaxy', '?pending=1', '/explore/galaxy?pending=1'],
  ['request', '/referensi/movie/62', '', '/explore/connections/movie/62'],
  ['request', '/api/webhooks/jellyseerr', '', null],
  ['reference', '/', '', '/explore/connections'],
  ['reference', '/', '?saga=star-wars', '/explore/order/star-wars'],
  ['reference', '/movie/603', '', '/explore/connections/movie/603'],
  ['reference', '/tv/1', '?a=b', '/explore/connections/tv/1?a=b'],
  ['reference', '/new', '', '/catalog?scope=on&sort=new'],
  ['reference', '/galaxy', '?select=movie:1', '/explore/galaxy?select=movie:1'],
  ['reference', '/timeline', '', '/explore/order'],
  ['reference', '/timeline/x', '?film=movie:1', '/explore/order/x?film=movie:1'],
  ['reference', '/timeline', '?saga=x', '/explore/order/x'],
  ['reference', '/browse', '', '/catalog'],
  ['reference', '/catalog', '', '/catalog'],
  ['reference', '/me', '', '/me'],
  ['reference', '/requests', '', '/me/requests'],
  ['reference', '/weird', '', '/weird'],
  ['reference', '/api/og/default', '', null],
  ['apex', '/referensi/timeline/x', '', '/explore/order/x'],
  ['apex', '/landing', '', '/'],
  ['apex', '/landing/foo', '', '/foo'],
  ['apex', '/login', '', '/admin/login'],
  ['legacy', '/', '', '/'],
  ['legacy', '/requests', '', '/me/requests'],
];
for (const [k, p, s, want] of rows) eq(`toApex ${k} ${p}${s}`, sp.toApex(k, p, s), want);

// apex public -> internal
const inner = [
  ['/explore/connections', '/referensi'],
  ['/explore/connections/movie/62', '/referensi/movie/62'],
  ['/explore/order', '/referensi/timeline'],
  ['/explore/order/x', '/referensi/timeline/x'],
  ['/explore/galaxy', '/referensi/galaxy'],
  ['/explore', null],
  ['/browse', null],
  ['/catalog', '/browse'],
  ['/catalog?x=1', '/browse'],
];
for (const [p, want] of inner) eq(`toInternal ${p}`, sp.toInternal(p), want);

// portal mapping
eq('refPublicPath ""', sp.refPublicPath(''), '/explore/connections');
eq('refPublicPath /movie/62', sp.refPublicPath('/movie/62'), '/explore/connections/movie/62');
eq('hostKind request', sp.hostKind('request.surflix.my.id'), 'request');
eq('hostKind www apex', sp.hostKind('www.surflix.my.id'), 'apex');
eq('hostKind request.surdilamak', sp.hostKind('request.surdilamak.my.id'), 'legacy');

// Notification / email / Telegram links are string literals since the flag went (2027-01-02): read the source so a
// typo in one of them fails here instead of shipping. Each must hold the exact link once, with no double slash.
for (const [file, needle] of [
  ['lib/notifications.ts', ": '/me/requests';"],
  ['lib/notif-messages.ts', "url: '/me/requests',"],
  ['lib/email.ts', 'href="${APP_URL}/me/requests"'],
  ['app/api/telegram/webhook/route.ts', '`Open: ${APP_URL}/admin/requests`'],
]) {
  const src = fs.readFileSync(path.join(root, file), 'utf8');
  eq(`${file} links to ${needle.includes('admin') ? '/admin/requests' : '/me/requests'}`, src.includes(needle), true);
  eq(`${file} has no double-slash requests link`, /\/\/(me|admin)\/requests/.test(src), false);
}

// safe `next` (return path after sign-in)
for (const [raw, want] of [
  ['/catalog?open=movie:5&request=1', '/catalog?open=movie:5&request=1'],
  ['/', '/'], ['/me/requests', '/me/requests'],
  ['//evil.com', null], ['/\\evil.com', null], ['https://evil.com', null], ['javascript:alert(1)', null],
  ['evil.com', null], ['', null], [undefined, null], ['/%2fevil.com', null], ['/a\nb', null], ['/a\\b', null],
]) eq(`safeNext ${JSON.stringify(raw)}`, sn.safeNext(raw), want);

fs.rmSync(out, { recursive: true, force: true });
console.log(fail ? `\n${fail} FAILED` : '\nall passed');
process.exit(fail ? 1 : 0);
