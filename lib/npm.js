import { execFileSync } from 'node:child_process';
import { join } from 'node:path';

/** Ask npm for its folders. */
export function npmFolders(cwd = process.cwd()) {
  const get = (name) =>
    execFileSync('npm', ['config', 'get', name], {
      cwd,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
      env: { ...process.env, npm_config_update_notifier: 'false' },
    }).trim();
  const prefix = get('prefix');
  return { prefix, globalModules: join(prefix, 'lib', 'node_modules'), globalBin: join(prefix, 'bin'), cache: get('cache'), project: cwd };
}
