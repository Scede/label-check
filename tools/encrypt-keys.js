// Encrypts the real keys so they can sit in the public app without being readable.
// Usage: node tools/encrypt-keys.js keys.private.json PASSCODE > keys.enc.json
// keys.private.json looks like: {"Key name": [[tilt, direction], ...], ...}
// Keep keys.private.json and the passcode out of this repo.
const fs = require('fs');
const { webcrypto } = require('crypto');
const subtle = webcrypto.subtle;
(async () => {
  const [file, pass] = process.argv.slice(2);
  if (!file || !pass) { console.error('Usage: node tools/encrypt-keys.js keys.private.json PASSCODE'); process.exit(1); }
  const plain = new TextEncoder().encode(JSON.stringify(JSON.parse(fs.readFileSync(file, 'utf8'))));
  const salt = webcrypto.getRandomValues(new Uint8Array(16)), iv = webcrypto.getRandomValues(new Uint8Array(12));
  const iterations = 300000;
  const base = await subtle.importKey('raw', new TextEncoder().encode(pass), 'PBKDF2', false, ['deriveKey']);
  const key = await subtle.deriveKey({ name: 'PBKDF2', salt, iterations, hash: 'SHA-256' }, base, { name: 'AES-GCM', length: 256 }, false, ['encrypt']);
  const ct = new Uint8Array(await subtle.encrypt({ name: 'AES-GCM', iv }, key, plain));
  const b64 = a => Buffer.from(a).toString('base64');
  process.stdout.write(JSON.stringify({ v: 1, iterations, salt: b64(salt), iv: b64(iv), data: b64(ct) }) + '\n');
})();
