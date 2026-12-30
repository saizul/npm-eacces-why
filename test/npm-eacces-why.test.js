import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { chmodSync, mkdirSync, mkdtempSync, realpathSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { checkFolder, explain, foreignFiles, parseLog, scan } from '../lib/index.js';

const BIN = fileURLToPath(new URL('../bin/npm-eacces-why.js', import.meta.url));
const me = { uid: 1000, gid: 1000 };
const folders = {
  prefix: '/usr/local',
  globalModules: '/usr/local/lib/node_modules',
  globalBin: '/usr/local/bin',
  cache: '/home/node/.npm',
  project: '/home/node/p',
};
const npmError = (path, syscall = 'mkdir', word = 'error') =>
  `npm ${word} code EACCES\nnpm ${word} syscall ${syscall}\nnpm ${word} path ${path}\nnpm ${word} errno -13\n` +
  `npm ${word} Error: EACCES: permission denied, ${syscall} '${path}'\n`;
const where = (text, f = folders) => explain(parseLog(text), f, me).where;
const temp = () => realpathSync(mkdtempSync(join(tmpdir(), 'eacces-')));
const root = process.getuid?.() === 0;

test('reads the message of npm, old and new', () => {
  for (const word of ['error', 'ERR!']) {
    assert.deepEqual(parseLog(npmError('/usr/local/lib/node_modules/cowsay', 'mkdir', word)), {
      code: 'EACCES',
      syscall: 'mkdir',
      path: '/usr/local/lib/node_modules/cowsay',
      port: null,
    });
  }
  assert.equal(parseLog("Error: EACCES: permission denied, open '/srv/a b/x'").path, '/srv/a b/x');
  assert.equal(parseLog('npm error code ERESOLVE'), null);
});

test('finds the place', () => {
  assert.equal(where(npmError('/usr/local/lib/node_modules/cowsay')), 'global');
  assert.equal(where(npmError('/usr/lib/node_modules/cowsay'), null), 'global');
  assert.equal(where(npmError('/home/node/.npm/_cacache/tmp/abc', 'open')), 'cache');
  assert.equal(where(npmError('/home/x/.npm/_cacache/tmp/abc', 'open'), null), 'cache');
  assert.equal(where(npmError('/home/node/p/node_modules/is-even')), 'node_modules');
  assert.equal(where(npmError('/srv/app/node_modules')), 'project');
  assert.equal(where(npmError('/srv/app/package-lock.json', 'open')), 'project');
});

test('the fix names the right folder', () => {
  const fix = (path, f = folders) => explain(parseLog(npmError(path)), f, me).fixes[0];
  assert.equal(fix('/home/node/p/node_modules/a/b'), 'sudo chown -R 1000:1000 /home/node/p/node_modules');
  assert.equal(fix('/home/x/.npm/_cacache/tmp/a', null), 'sudo chown -R 1000:1000 /home/x/.npm');
  assert.equal(fix("/srv/it's/node_modules/a"), "sudo chown -R 1000:1000 '/srv/it'\\''s/node_modules'");
  assert.doesNotMatch(fix('/node_modules'), /chown -R/);
  assert.doesNotMatch(fix('/usr/local/lib/node_modules/a'), /chown|sudo/);
});

test('a port and a program are not the fault of npm', () => {
  assert.deepEqual(parseLog('Error: listen EACCES: permission denied 0.0.0.0:80\n    at x').port, 80);
  assert.equal(where('Error: listen EACCES: permission denied 0.0.0.0:80\n'), 'port');
  assert.equal(where('Error: spawn /p/node_modules/@esbuild/linux-x64/bin/esbuild EACCES'), 'program');
});

test('folders on the disk', { skip: root }, () => {
  const dir = temp();
  mkdirSync(join(dir, 'lib'));
  writeFileSync(join(dir, 'lib', 'a'), '');
  assert.equal(checkFolder(join(dir, 'new', 'x')).writable, true);
  assert.equal(checkFolder(join(dir, 'new', 'x')).folder, dir);
  assert.equal(foreignFiles(dir, process.getuid()).count, 0);
  assert.equal(foreignFiles(dir, process.getuid() + 1).count, 3);
  assert.equal(foreignFiles(dir, process.getuid() + 1, 2).complete, false);
  chmodSync(join(dir, 'lib'), 0o555);
  assert.equal(checkFolder(join(dir, 'lib', 'node_modules')).writable, false);
  const mine = { uid: process.getuid(), gid: process.getgid() };
  const own = { prefix: dir, globalModules: join(dir, 'lib', 'node_modules'), globalBin: join(dir, 'bin'), cache: join(dir, 'c'), project: dir };
  const level = Object.fromEntries(scan(own, mine).map((r) => [r.where, r.level]));
  assert.deepEqual(level, { global: 'problem', cache: 'ok', project: 'ok', node_modules: 'ok' });
  assert.equal(scan({ ...own, cache: dir }, { ...mine, uid: mine.uid + 1 }).find((r) => r.where === 'cache').level, 'problem');
  chmodSync(join(dir, 'lib'), 0o755);
});

test('command line', () => {
  const run = (args, input) => spawnSync(process.execPath, [BIN, ...args], { input, encoding: 'utf8' });
  const hit = run(['--log', '-', '--json'], npmError('/srv/app/node_modules'));
  assert.equal(hit.status, 1);
  assert.equal(JSON.parse(hit.stdout).where, 'project');
  assert.equal(run(['--log', '-'], 'all fine').status, 0);
  assert.equal(run(['--log', '/no/such/file']).status, 3);
  assert.equal(run(['--nope']).status, 2);
  assert.match(run(['--version']).stdout, /^\d+\.\d+\.\d+\n$/);
  assert.ok(Array.isArray(JSON.parse(run(['--json']).stdout).results));
});
