// Real browsers, real WebRTC, local signalling server. Needs Playwright (npm i -g playwright).
// Set SHOTS=<folder> to save screenshots.
const { execFileSync, spawn } = require('node:child_process');
const { mkdtempSync, rmSync } = require('node:fs');
const { tmpdir } = require('node:os');
const { join } = require('node:path');

const temp = mkdtempSync(join(tmpdir(), 'mattbox-e2e-'));
const tests = ['rooms', 'flood', 'games'].map((name, i) => ({
  name,
  dist: join(temp, name),
  appPort: String(5198 + i),
  peerPort: String(9198 + i),
}));

// One at a time: Vite refuses to run twice at once in the same project.
for (const { dist, peerPort } of tests) {
  execFileSync(process.execPath, ['node_modules/vite/bin/vite.js', 'build', '--outDir', dist, '--emptyOutDir', '--logLevel', 'error'], {
    env: { ...process.env, E2E: '1', VITE_PEER_HOST: '127.0.0.1', VITE_PEER_PORT: peerPort, VITE_PEER_SECURE: 'false' },
    stdio: 'inherit',
  });
}

let running = tests.length;
for (const { name, dist, appPort, peerPort } of tests) {
  const child = spawn(process.execPath, [join(__dirname, `${name}.cjs`)], {
    env: { ...process.env, E2E_DIST: dist, E2E_APP_PORT: appPort, E2E_PEER_PORT: peerPort },
  });
  child.stdout.on('data', (d) => process.stdout.write(`[${name}] ${d}`));
  child.stderr.on('data', (d) => process.stderr.write(`[${name}] ${d}`));
  child.on('exit', (code) => {
    if (code !== 0) process.exitCode = 1;
    if (--running === 0) rmSync(temp, { recursive: true, force: true });
  });
}
