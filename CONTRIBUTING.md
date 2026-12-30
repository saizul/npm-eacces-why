# Contributing to npm-eacces-why

Thanks for helping out.

## Development setup

There is nothing to install. Node.js 20 or newer is enough:

```bash
npm test
```

CI runs the tests on Node.js 20 to 26 and makes real `EACCES` errors in containers. With Docker you can do the same:
`bash test/container.sh node:24-slim`.

## Good first issues

- Recognise the messages of pnpm and Yarn in `lib/log.js`
- Notice a disk that is mounted with `noexec`
- Read the global folder of a version manager

## Pull requests

- One change per PR, with a test.
- Update `CHANGELOG.md` under *Unreleased*.
- The tool only reads. A fix is printed, never run.
- Keep the tool dependency-free.
