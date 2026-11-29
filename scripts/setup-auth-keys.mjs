// Generates Convex Auth signing keys and stores them as Convex env vars.
// Usage: node scripts/setup-auth-keys.mjs [--prod]
// The private key is passed straight to the Convex CLI and never printed.
import { exportJWK, exportPKCS8, generateKeyPair } from 'jose';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const cli = path.join(root, 'node_modules', 'convex', 'bin', 'main.js');
const prod = process.argv.includes('--prod');

const keys = await generateKeyPair('RS256', { extractable: true });
const privateKey = await exportPKCS8(keys.privateKey);
const jwk = await exportJWK(keys.publicKey);
const jwks = JSON.stringify({ keys: [{ use: 'sig', ...jwk }] });

function set(name, value) {
  const args = [cli, 'env', 'set', ...(prod ? ['--prod'] : []), '--', name, value];
  const r = spawnSync(process.execPath, args, { cwd: root, stdio: ['ignore', 'ignore', 'pipe'], encoding: 'utf8' });
  if (r.status !== 0) {
    console.error(`Failed to set ${name}: ${(r.stderr || '').split('\n').slice(-3).join(' ')}`);
    process.exit(1);
  }
  console.log(`Set ${name}${prod ? ' (prod)' : ''}`);
}

set('JWT_PRIVATE_KEY', privateKey.trimEnd().replace(/\n/g, ' '));
set('JWKS', jwks);
