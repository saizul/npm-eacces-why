import { join, sep } from 'node:path';
import { checkFolder, foreignFiles, owner } from './files.js';

const inside = (path, folder) => path === folder || path.startsWith(folder.endsWith(sep) ? folder : folder + sep);
const quote = (path) => (/^[\w@%+=:,./-]+$/.test(path) ? path : `'${path.replaceAll("'", "'\\''")}'`);

const GLOBAL_FIXES = [
  'Best: install Node.js with a version manager (nvm, fnm, mise, volta). Then the folder belongs to you',
  'Or your own folder: npm config set prefix ~/.local, and ~/.local/bin in PATH',
  'Or without installing: npx NAME',
];

function chown(me, path) {
  return `sudo chown -R ${me.uid}:${me.gid} ${quote(path)}`;
}

const SYSTEM = new Set(['/', '/usr', '/usr/local', '/opt', '/etc', '/var', '/home', '/root', '/srv', '/tmp', '/Users', '/bin', '/lib']);

/** Fixes for a project folder. Never a chown for a folder of the system. */
function projectFixes(me, folder) {
  const docker = 'In a Dockerfile: chown the WORKDIR before USER';
  if (SYSTEM.has(folder)) return [`${folder} is not a project folder. Change to the folder with your package.json first`, docker];
  return [`If it is your project: ${chown(me, folder)}`, docker];
}

/** Check the places that npm writes to. */
export function scan(folders, me) {
  const out = [];
  if (me.uid === 0) {
    out.push({
      where: 'user',
      level: 'risk',
      text: 'You are root. Root may write everywhere, and what it creates is closed for your normal user afterwards.',
      fixes: ['Run npm as your normal user, and without sudo'],
    });
  }
  const modules = checkFolder(folders.globalModules);
  const bin = checkFolder(folders.globalBin);
  const closed = [modules, bin].find((f) => !f.writable);
  out.push(
    closed
      ? {
          where: 'global',
          level: 'problem',
          text: `npm install -g writes to ${folders.prefix}, but ${closed.folder} belongs to ${closed.owner}.`,
          fixes: GLOBAL_FIXES,
        }
      : { where: 'global', level: 'ok', text: `npm install -g writes to ${folders.prefix}`, fixes: [] },
  );
  out.push(own('cache', folders.cache, me, 'The cache'));
  const project = checkFolder(folders.project);
  out.push(
    project.writable
      ? { where: 'project', level: 'ok', text: `The project folder ${folders.project}`, fixes: [] }
      : {
          where: 'project',
          level: 'problem',
          text: `The project folder ${folders.project} belongs to ${project.owner}, and you may not write there.`,
          fixes: projectFixes(me, folders.project),
        },
  );
  out.push(own('node_modules', join(folders.project, 'node_modules'), me, 'node_modules'));
  return out;
}

function own(where, path, me, label) {
  const folder = checkFolder(path);
  if (!folder.exists && folder.folder !== path) {
    return { where, level: 'ok', text: `${label} ${path} does not exist yet`, fixes: [] };
  }
  const foreign = me.uid === 0 ? { count: 0 } : foreignFiles(path, me.uid);
  if (!foreign.count) {
    if (folder.writable) return { where, level: 'ok', text: `${label} ${path}`, fixes: [] };
    return { where, level: 'problem', text: `${label} ${path} belongs to you but is read-only.`, fixes: [`chmod u+rwx ${quote(path)}`] };
  }
  const many = foreign.complete ? `${foreign.count}` : `At least ${foreign.count}`;
  return {
    where,
    level: 'problem',
    text: `${many} file${foreign.count === 1 ? '' : 's'} or folders in ${path} belong to ${owner(foreign.uid)}, for example ${foreign.first}. Usually an earlier sudo npm made them.`,
    fixes: [chown(me, path)],
  };
}

/** Explain one error. `folders` may be null if npm cannot be asked. */
export function explain(error, folders, me) {
  const { syscall, path, port } = error;
  if (syscall === 'listen') {
    return {
      where: 'port',
      text: `This is not npm. Port ${port} is reserved for root on this system (ports below 1024).`,
      fixes: ['Use a port such as 3000, with a web server in front', 'In a container: publish it, for example -p 80:3000'],
    };
  }
  if (syscall === 'spawn') {
    return {
      where: 'program',
      text: `The program ${path} exists but may not be started. The execute right is missing, or the disk is mounted with noexec.`,
      fixes: ['Delete node_modules and run npm ci on this system, do not copy node_modules', `Or: chmod +x ${quote(path)}`],
    };
  }
  if (!path) return { where: 'unknown', text: 'A permission error without a path. Look at the full log of npm.', fixes: [] };
  if (folders && (inside(path, folders.cache) || path.includes('/_cacache/'))) {
    return { where: 'cache', text: `The cache of npm has files of another user: ${path}`, fixes: [chown(me, folders.cache)] };
  }
  if (path.includes('/_cacache/')) {
    const cache = path.split('/_cacache/')[0];
    return { where: 'cache', text: `The cache of npm has files of another user: ${path}`, fixes: [chown(me, cache)] };
  }
  const globalPath = /^(?:\/usr(?:\/local)?|\/opt\/homebrew)\/(?:lib\/node_modules|bin|share)(?:\/|$)/.test(path);
  if (globalPath || (folders && (inside(path, folders.globalModules) || inside(path, folders.globalBin)))) {
    return { where: 'global', text: `A global installation wanted to write to ${path}. That folder is not yours.`, fixes: GLOBAL_FIXES };
  }
  const at = path.indexOf('/node_modules');
  if (at > 0 && path.length > at + '/node_modules'.length) {
    const modules = path.slice(0, at + '/node_modules'.length);
    return {
      where: 'node_modules',
      text: `${modules} belongs to another user, usually after an earlier sudo npm install or a container that ran as root.`,
      fixes: [chown(me, modules), 'In a container with a volume: the folder must belong to the user in the image before'],
    };
  }
  const folder = at < 0 ? path : path.slice(0, at) || '/';
  return {
    where: 'project',
    text: `Your user may not write in ${folder}.`,
    fixes: projectFixes(me, folder),
  };
}
