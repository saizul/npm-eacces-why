/**
 * Read the first permission error in the output of npm or Node.js.
 * @returns {{code: string, syscall: string|null, path: string|null, port: number|null} | null}
 */
export function parseLog(text) {
  const code = /\b(EACCES|EPERM)\b/.exec(text)?.[1];
  if (!code) return null;
  const listen = /listen (?:EACCES|EPERM)[^\n]*?:(\d+)\s*$/m.exec(text) ?? /syscall: 'listen'[\s\S]{0,200}?port: (\d+)/.exec(text);
  if (listen) return { code, syscall: 'listen', path: null, port: Number(listen[1]) };
  const spawn = /spawn (\/.+?) (?:EACCES|EPERM)/.exec(text);
  if (spawn) return { code, syscall: 'spawn', path: spawn[1], port: null };
  const syscall = /^npm (?:error|ERR!) syscall (\w+)/m.exec(text)?.[1] ?? /permission denied, (\w+)/.exec(text)?.[1] ?? null;
  const path =
    /^npm (?:error|ERR!) path (.+?)\s*$/m.exec(text)?.[1] ??
    /(?:permission denied|operation not permitted), \w+ '([^']+)'/.exec(text)?.[1] ??
    null;
  return { code, syscall, path, port: null };
}
