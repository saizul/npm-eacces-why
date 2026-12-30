import { accessSync, constants, lstatSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { dirname, join } from 'node:path';

let names;
/** Name of a user id from /etc/passwd, or the number. */
export function owner(uid) {
  if (!names) {
    names = new Map([[0, 'root']]);
    try {
      for (const line of readFileSync('/etc/passwd', 'utf8').split('\n')) {
        const [name, , id] = line.split(':');
        if (id && !names.has(Number(id))) names.set(Number(id), name);
      }
    } catch {
      // no such file, numbers are enough
    }
  }
  return names.get(uid) ?? String(uid);
}

/** The folder itself, or the nearest parent that exists: that one decides whether it can be created. */
export function checkFolder(path) {
  let folder = path;
  for (;;) {
    try {
      const stat = statSync(folder);
      let writable = true;
      try {
        accessSync(folder, constants.W_OK | (stat.isDirectory() ? constants.X_OK : 0));
      } catch {
        writable = false;
      }
      return { path, exists: folder === path, folder, uid: stat.uid, owner: owner(stat.uid), writable };
    } catch (error) {
      const parent = dirname(folder);
      if (parent === folder) return { path, exists: false, folder, uid: null, owner: null, writable: false };
      if (error.code === 'EACCES' || error.code === 'ENOENT' || error.code === 'ENOTDIR') folder = parent;
      else throw error;
    }
  }
}

/** Entries below a folder that belong to somebody else. Stops after `limit` looked at entries. */
export function foreignFiles(folder, uid, limit = 20000) {
  const found = { count: 0, first: null, uid: null, complete: true };
  const queue = [folder];
  let seen = 0;
  while (queue.length) {
    const path = queue.shift();
    if (++seen > limit) {
      found.complete = false;
      break;
    }
    let stat;
    try {
      stat = lstatSync(path);
    } catch {
      continue;
    }
    if (stat.uid !== uid) {
      found.count++;
      found.first ??= path;
      found.uid ??= stat.uid;
    }
    if (!stat.isDirectory()) continue;
    try {
      for (const name of readdirSync(path)) queue.push(join(path, name));
    } catch {
      // not readable: the folder itself is already counted
    }
  }
  return found;
}
