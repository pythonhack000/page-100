import { DATA_DIR, FILE_LIMIT_BYTES } from './config.ts';

export interface SizedFile {
  readonly name: string;
  readonly bytes: number;
}

// @types/node is not installed, so declare the few Node APIs this script uses.
interface NodeFs {
  readdirSync(dir: string): string[];
  statSync(path: string): { size: number };
}
interface NodePath {
  join(...parts: string[]): string;
  resolve(...parts: string[]): string;
}
interface NodeUrl {
  pathToFileURL(path: string): { href: string };
}
interface NodeProcess {
  argv: string[];
  exitCode?: number;
}

// A file is a violation when it is at or over the limit.
export function findOversize(files: readonly SizedFile[], limit: number): SizedFile[] {
  return files
    .filter((file) => file.bytes >= limit)
    .map((file) => ({ name: file.name, bytes: file.bytes }));
}

// A variable specifier keeps tsc from resolving Node modules it has no types for.
// The assertion is safe: these are the built-in Node modules with the shapes declared above.
async function loadNode<T>(specifier: string): Promise<T> {
  return (await import(specifier)) as T;
}

async function main(fs: NodeFs, path: NodePath): Promise<number> {
  const files: SizedFile[] = fs
    .readdirSync(DATA_DIR)
    .filter((name: string) => name.endsWith('.json'))
    .sort()
    .map((name: string) => ({ name, bytes: fs.statSync(path.join(DATA_DIR, name)).size }));
  const violations = findOversize(files, FILE_LIMIT_BYTES);
  for (const violation of violations) {
    console.log(`${violation.name} ${violation.bytes}`);
  }
  return violations.length > 0 ? 1 : 0;
}

// The assertion is safe: `process` exists when this runs under Node, and is absent in tests that only import findOversize.
const proc = (globalThis as { process?: NodeProcess }).process;
const entry = proc?.argv[1];
if (proc !== undefined && entry !== undefined) {
  const [fs, path, url] = await Promise.all([
    loadNode<NodeFs>('node:fs'),
    loadNode<NodePath>('node:path'),
    loadNode<NodeUrl>('node:url'),
  ]);
  if (import.meta.url === url.pathToFileURL(path.resolve(entry)).href) {
    proc.exitCode = await main(fs, path);
  }
}
