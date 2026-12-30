#!/usr/bin/env node
import { readFileSync } from 'node:fs';
import { userInfo } from 'node:os';
import { parseArgs } from 'node:util';
import { explain, npmFolders, parseLog, scan } from '../lib/index.js';

const { version } = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'));
const HELP = `npm-eacces-why ${version}: why does npm say "EACCES: permission denied"?

  npm-eacces-why                  check the folders that npm writes to
  npm-eacces-why --log npm.log    explain an error message, - reads standard input

  --json      machine-readable output
  --version   show the version

It changes nothing. Exit codes: 0 all fine, 1 problem found, 2 bad arguments, 3 cannot read or npm is missing`;

const stop = (code, message) => {
  console.error(`npm-eacces-why: ${message}`);
  process.exit(code);
};

let values;
try {
  ({ values } = parseArgs({
    options: {
      log: { type: 'string' },
      json: { type: 'boolean' },
      help: { type: 'boolean', short: 'h' },
      version: { type: 'boolean' },
    },
  }));
} catch (error) {
  stop(2, error.message);
}
if (values.help) {
  console.log(HELP);
  process.exit(0);
}
if (values.version) {
  console.log(version);
  process.exit(0);
}
if (process.platform === 'win32') stop(2, 'only for Linux and macOS, Windows has other permissions');

const me = { uid: process.getuid(), gid: process.getgid() };
let folders = null;
try {
  folders = npmFolders();
} catch {
  // --log also works without npm
}

if (values.log !== undefined) {
  let text;
  try {
    text = readFileSync(values.log === '-' ? 0 : values.log, 'utf8');
  } catch (error) {
    stop(3, error.message);
  }
  const error = parseLog(text);
  if (!error) {
    console.log(values.json ? 'null' : 'No EACCES or EPERM found in this text.');
    process.exit(0);
  }
  const result = explain(error, folders, me);
  if (values.json) console.log(JSON.stringify({ ...error, ...result }, null, 2));
  else {
    console.log(result.text);
    for (const fix of result.fixes) console.log(`  - ${fix}`);
  }
  process.exit(1);
}

if (!folders) stop(3, 'npm did not answer. Is it in PATH?');
const results = scan(folders, me);
if (values.json) console.log(JSON.stringify({ user: me, folders, results }, null, 2));
else {
  let name = '';
  try {
    name = `${userInfo().username} `;
  } catch {
    // a container may have no name for this id
  }
  console.log(`npm-eacces-why ${version}, user ${name}(${me.uid})\n`);
  for (const { level, text, fixes } of results) {
    console.log(`${level.toUpperCase().padEnd(9)}${text}`);
    for (const fix of fixes) console.log(`         - ${fix}`);
  }
}
process.exit(results.some((r) => r.level !== 'ok') ? 1 : 0);
