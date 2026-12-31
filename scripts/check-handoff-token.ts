/**
 * Check for lib/handoff-token.ts and lib/safe-next.ts (PLAN sso-direct-play T1).
 *   npx tsx scripts/check-handoff-token.ts            verifies jellyfin-plugin/test-vectors.json and the cases below
 *   npx tsx scripts/check-handoff-token.ts --write    (re)writes the golden vectors first
 * The vectors use a throwaway secret and fixed time, jti and nonce, so the C# selftest checks the same bytes.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { handoffKey, mintHandoff, nonceHash, verifyHandoff } from '../lib/handoff-token';
import { safeNext } from '../lib/safe-next';

const FILE = resolve(__dirname, '../jellyfin-plugin/test-vectors.json');
const SECRET = 'golden-vector-secret-not-real-0123456789';
const NOW = 1_800_000_000; // epoch seconds
const USER = '0123456789abcdef0123456789abcdef';
const ITEM = 'fedcba9876543210fedcba9876543210';
const RETURN_TO = 'https://surflix.my.id/title/movie/603';
const NONCE = 'nonce-golden-0123456789';
const JTI = 'jti-golden-0123456789';

let failed = 0;
const ok = (c: boolean, m: string) => {
  if (!c) {
    failed++;
    console.log(`  FAIL ${m}`);
  } else console.log(`  ok   ${m}`);
};

function build() {
  const good = mintHandoff({ secret: SECRET, userId: USER, itemId: ITEM, returnTo: RETURN_TO, now: NOW * 1000, jti: JTI, nonce: NONCE });
  const home = mintHandoff({ secret: SECRET, userId: USER, itemId: '', returnTo: 'https://request.surflix.my.id/', now: NOW * 1000, jti: 'jti-golden-home', nonce: NONCE });
  const [p64, sig] = good.token.split('.');
  const flip = (s: string) => (s[0] === 'A' ? 'B' : 'A') + s.slice(1);
  const tamperedPayload = `${Buffer.from(JSON.stringify({ ...good.payload, u: 'ffffffffffffffffffffffffffffffff' })).toString('base64url')}.${sig}`;
  const wrongSecret = mintHandoff({ secret: SECRET + 'x', userId: USER, itemId: ITEM, returnTo: RETURN_TO, now: NOW * 1000, jti: JTI, nonce: NONCE });
  const aheadTok = mintHandoff({ secret: SECRET, userId: USER, itemId: ITEM, returnTo: RETURN_TO, now: (NOW + 500) * 1000, jti: JTI, nonce: NONCE });
  return {
    secret: SECRET,
    keyHex: handoffKey(SECRET).toString('hex'),
    nonceHashOf: { [NONCE]: nonceHash(NONCE) },
    vectors: [
      { name: 'good', token: good.token, nonce: NONCE, now: NOW + 10, expect: 'ok', user: USER, item: ITEM, returnTo: RETURN_TO, jti: JTI },
      { name: 'good-home', token: home.token, nonce: NONCE, now: NOW + 10, expect: 'ok', user: USER, item: '', returnTo: 'https://request.surflix.my.id/', jti: 'jti-golden-home' },
      { name: 'tampered-signature', token: `${p64}.${flip(sig)}`, nonce: NONCE, now: NOW + 10, expect: 'signature' },
      { name: 'tampered-payload', token: tamperedPayload, nonce: NONCE, now: NOW + 10, expect: 'signature' },
      { name: 'wrong-secret', token: wrongSecret.token, nonce: NONCE, now: NOW + 10, expect: 'signature' },
      { name: 'expired', token: good.token, nonce: NONCE, now: NOW + 61, expect: 'expired' },
      { name: 'last-second', token: good.token, nonce: NONCE, now: NOW + 60, expect: 'ok', user: USER, item: ITEM, returnTo: RETURN_TO, jti: JTI },
      { name: 'wrong-nonce', token: good.token, nonce: 'another-nonce', now: NOW + 10, expect: 'nonce' },
      { name: 'expiry-too-far-ahead', token: aheadTok.token, nonce: NONCE, now: NOW + 10, expect: 'ahead' },
      { name: 'garbage', token: 'not-a-token', nonce: NONCE, now: NOW + 10, expect: 'format' },
    ],
  };
}

if (process.argv.includes('--write')) {
  writeFileSync(FILE, JSON.stringify(build(), null, 2) + '\n');
  console.log(`wrote ${FILE}`);
}

console.log('golden vectors');
const file = JSON.parse(readFileSync(FILE, 'utf8'));
ok(file.keyHex === handoffKey(file.secret).toString('hex'), 'derived key matches');
for (const v of file.vectors) {
  const r = verifyHandoff(v.token, v.nonce, file.secret, v.now * 1000);
  const got = r.ok ? 'ok' : r.error;
  ok(got === v.expect, `${v.name}: ${got} (expected ${v.expect})`);
  if (r.ok) ok(r.payload.u === v.user && r.payload.i === v.item && r.payload.r === v.returnTo && r.payload.j === v.jti, `${v.name}: payload fields`);
}
ok(JSON.stringify(build()) === JSON.stringify(file), 'vectors file is what the minter produces today (run with --write after a format change)');

console.log('fresh mint');
const m = mintHandoff({ secret: SECRET, userId: USER, itemId: ITEM, returnTo: RETURN_TO });
ok(verifyHandoff(m.token, m.nonce, SECRET).ok, 'fresh token verifies');
const m2 = mintHandoff({ secret: SECRET, userId: USER, itemId: ITEM, returnTo: RETURN_TO });
ok(m.payload.j !== m2.payload.j && m.nonce !== m2.nonce, 'jti and nonce differ per mint');
ok(!m.token.includes(m.nonce), 'nonce is not inside the token');

console.log('safeNext');
for (const bad of ['//evil.com', '/\\evil.com', '/%2f%2fevil.com', '/%5cevil.com', 'https://evil.com', 'evil.com', '', '/a\\b', '/a\u0000b', '/\tevil', 'javascript:alert(1)']) {
  ok(safeNext(bad) === null, `rejects ${JSON.stringify(bad)}`);
}
ok(safeNext('/title/movie/603') === '/title/movie/603', 'accepts /title/movie/603');
ok(safeNext('/title/movie/603?request=1#x') === '/title/movie/603?request=1#x', 'keeps query and fragment');

console.log(failed ? `\n${failed} FAILED` : '\nall passed');
process.exit(failed ? 1 : 0);
