import { extname } from 'node:path';
import { CallResolver } from './call-resolver.js';
import { CodeIndex } from './code-index.js';
import { listSources } from './inventory.js';
import { packedFiles } from './packed-files.js';
import { cachedScan } from './scan-cache.js';
import { scan, scanRules } from './scanner.js';
import { TEST_PATH } from './source-path.js';

const LANGUAGES = new Map(Object.entries({
  '.go': 'go', '.java': 'java', '.kt': 'kotlin', '.kts': 'kotlin', '.py': 'python',
  '.ts': 'typescript', '.mts': 'typescript', '.cts': 'typescript', '.tsx': 'tsx',
  '.js': 'javascript', '.jsx': 'javascript', '.mjs': 'javascript', '.cjs': 'javascript',
}));
/** Code that the links cannot follow. It is searched for names, so that nothing passes in silence. */
const UNREAD = new Set(['.vue', '.svelte', '.astro', '.rb', '.php', '.cs', '.scala', '.swift', '.rs', '.groovy', '.dart', '.ex', '.exs']);
/** Contracts and migrations. A guarantee may name what they declare. */
const DECLARED = new Set(['.sol', '.vy', '.rs', '.move', '.cairo', '.sql']);
const EXCLUDE = ['**/*.d.ts', '**/*.min.js', '**/vendor/**', '**/dist/**'];
const EXCLUDED = /\.d\.ts$|\.min\.js$|(?:^|\/)(?:vendor|dist)\//;

/** The code of the project without its tests, with everything needed to follow a call. */
export async function openProject(root) {
  const { all } = listSources(root);
  const packed = new Set(packedFiles(root, all));
  const own = all.filter((file) => !TEST_PATH.test(file) && !EXCLUDED.test(file) && !packed.has(file));
  const languages = [...new Set(own.map((file) => LANGUAGES.get(extname(file))).filter(Boolean))].sort();
  const profile = { languages, roots: ['.'], exclude: EXCLUDE, entrances: [], marks: [] };
  const matches = languages.length === 0 ? new Map() : await cachedScan(root, all, scanRules(profile), () => scan(root, profile));
  const index = new CodeIndex(matches, languages);

  return {
    root,
    all,
    index,
    resolver: new CallResolver(index),
    code: own.filter((file) => LANGUAGES.has(extname(file))),
    unread: own.filter((file) => UNREAD.has(extname(file))),
    declared: own.filter((file) => DECLARED.has(extname(file))),
  };
}
