# npm-eacces-why

[![CI](https://github.com/saizul/npm-eacces-why/actions/workflows/ci.yml/badge.svg)](https://github.com/saizul/npm-eacces-why/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)
![Node.js 20+](https://img.shields.io/badge/node-20%2B-brightgreen)
![No dependencies](https://img.shields.io/badge/dependencies-none-brightgreen)

**Find out why npm says `EACCES: permission denied`, and fix it without `sudo npm`.**

The path in the error decides which fix is right. This tool reads it, or checks all folders that npm writes to:

| Place | Usual cause | Fix |
| --- | --- | --- |
| global folder, `/usr/local/lib/node_modules` | it belongs to the system | version manager, own prefix, `npx` |
| cache, `~/.npm` | an earlier `sudo npm` left files of root | `chown` once |
| `node_modules` of the project | the same, or a container that ran as root | `chown` or delete |
| project folder, `/app` in an image | created by root | owner before `USER` |
| `listen EACCES ... :80` | a port below 1024, not npm | another port |
| `spawn ... EACCES` | the execute right is missing, not npm | install on this system |

It changes nothing. Commands are printed, never run.

## Usage

```bash
npx github:saizul/npm-eacces-why                                    # check the folders
npm install 2>&1 | npx github:saizul/npm-eacces-why --log -         # explain an error
```

Or install it with `npm install -g github:saizul/npm-eacces-why`, if global installations work for you.
Node.js 20+, Linux and macOS, no dependencies. The package is not in the npm registry.

`--json` gives machine-readable output. Exit codes: `0` all fine, `1` problem found, `2` bad arguments, `3` cannot read
the file or npm is missing.

## Example

User `node` in a container of `node:24-slim`:

```text
npm-eacces-why 0.1.0, user node (1000)

PROBLEM  npm install -g writes to /usr/local, but /usr/local/lib/node_modules belongs to root.
         - Best: install Node.js with a version manager (nvm, fnm, mise, volta). Then the folder belongs to you
         - Or your own folder: npm config set prefix ~/.local, and ~/.local/bin in PATH
         - Or without installing: npx NAME
```

An error on standard input:

```text
$ npm install 2>&1 | npm-eacces-why --log -
/home/node/p/node_modules belongs to another user, usually after an earlier sudo npm install or a container that ran as root.
  - sudo chown -R 1000:1000 /home/node/p/node_modules
  - In a container with a volume: the folder must belong to the user in the image before
```

## Limits

- Large folders: it stops after 20,000 entries and says "at least".
- It looks at owners and rights, not at ACLs, SELinux or read-only disks.
- It knows the messages of npm and Node.js, not those of pnpm and Yarn.
- Not for Windows.

CI makes real errors in containers with Node.js 20, 24 and 26 and checks the answers.

## Related

- [peer-dep-why](https://github.com/saizul/peer-dep-why): why npm says ERESOLVE
- [port-in-use](https://github.com/saizul/port-in-use): who holds a port

## License

MIT, by [Saizul Amin](https://saizul.com/).
