import { extname } from 'node:path';

const HASH = new Set(['.py', '.rb', '.ex', '.exs']);
const SLASHES = /\/\*[\s\S]*?\*\/|\/\/[^\n]*|"(?:[^"\\\n]|\\.)*"|'(?:[^'\\\n]|\\.)*'|`(?:[^`\\]|\\.)*`/g;
const HASHES = /"""[\s\S]*?"""|'''[\s\S]*?'''|#[^\n]*|"(?:[^"\\\n]|\\.)*"|'(?:[^'\\\n]|\\.)*'/g;
const COMMENT = /^(?:\/\/|\/\*|#|"""|''')/;

/** The source with spaces in place of comments. Lines and columns stay, strings stay too. */
export function withoutComments(path, text) {
  return text.replace(HASH.has(extname(path)) ? HASHES : SLASHES, (part) => (COMMENT.test(part) ? part.replace(/[^\n]/g, ' ') : part));
}
