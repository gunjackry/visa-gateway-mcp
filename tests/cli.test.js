import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
const cli = fileURLToPath(new URL('../src/cli.js', import.meta.url));
const run = command => spawnSync(process.execPath, [cli, command], { encoding: 'utf8', timeout: 10000 });
test('CLI validator checks baseline fixtures successfully', () => {
  const result = run('validate'); assert.equal(result.status, 0); assert.match(result.stdout, /"status": "pass"/);
});
test('CLI demo stops at human review and has no automatic approval', () => {
  const result = run('demo'); assert.equal(result.status, 0);
  assert.match(result.stdout, /"reason": "missing"/); assert.match(result.stdout, /"state": "ready_for_review"/);
  assert.doesNotMatch(result.stdout, /"status": "approved"/);
});
test('CLI rejects headless review even if approval text is piped', () => {
  const result = spawnSync(process.execPath, [cli, 'review'], { encoding: 'utf8', input: 'Fictional Hotel\nCONFIRM\nAPPROVE MOCK REVISION 3\n' });
  assert.equal(result.status, 1); assert.equal(JSON.parse(result.stdout).error, 'INTERACTIVE_TERMINAL_REQUIRED');
});
test('CLI errors are stable and do not print raw input or stack traces', () => {
  const result = run('secret-unknown-input');
  assert.equal(result.status, 1); assert.deepEqual(JSON.parse(result.stdout), { error: 'COMMAND_UNKNOWN' });
  assert.equal(result.stderr, '');
});
