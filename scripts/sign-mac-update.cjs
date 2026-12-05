const { createHash, createPrivateKey, createPublicKey, sign } = require('node:crypto');
const { createReadStream, writeFileSync } = require('node:fs');
const { finished } = require('node:stream/promises');
const { basename } = require('node:path');
const { version } = require('../package.json');

async function main() {
  const key = createPrivateKey(Buffer.from(process.env.MACOS_UPDATE_PRIVATE_KEY, 'base64').toString('utf8'));
  if (key.asymmetricKeyType !== 'ed25519') throw new Error('Expected an Ed25519 private key');

  const archive = process.argv[2];
  if (!archive) {
    writeFileSync('electron/mac-update-public.pem', createPublicKey(key).export({ type: 'spki', format: 'pem' }));
    return;
  }

  const hash = createHash('sha256');
  const input = createReadStream(archive);
  input.on('data', (chunk) => hash.update(chunk));
  await finished(input);
  const payload = JSON.stringify({ version, file: basename(archive), sha256: hash.digest('hex') });
  writeFileSync('release/mac-update.json', JSON.stringify({
    payload,
    signature: sign(null, Buffer.from(payload), key).toString('base64'),
  }));
}

main().catch((error) => {
  console.error(error.message);
  process.exitCode = 1;
});
