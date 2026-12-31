import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { withoutComments } from '../code/masked-source.js';

/** `// owner: X`, `# owner: X`, the JSDoc tag `@owner X` and the Go directive `//security:owner X`. */
const COMMENT = /^\s*(?:(?:\/\/|#|\*|\/\*\*?)\s*(?:owner:|@owner\s)|\/\/security:owner\s)\s*([\w$.]+(?:\s*,\s*[\w$.]+)*)\s*(?:\*\/)?\s*$/;
/** `@RestrictedResource(owners = {X.class})`, `@RestrictedResource(X::class)`, `@restricted_resource(owners=["X"])`. */
const ANNOTATION = /@(?:[\w.]+\.)?(?:RestrictedResource|restricted_resource)\s*\(([^()]*)\)/g;
const NAMED = /([\w$.]+)(?:\.class|::class)\b|["']([\w$.]+)["']/g;
const HAS_MARK = /owner|RestrictedResource|restricted_resource/;
const RECEIVER = /^\s*func\s*\([^)]*\)\s*/;
const VARIABLE = /^\s*(?:export\s+)?(?:const|let|var|val)\s+([\w$]+)\s*[:=]/;
const NAME = /([\w$]+)\s*\??\s*(?:<[^>(]*>|\[[^\]]*\])?\s*\(/g;
const NOT_A_NAME = new Set(['func', 'function', 'def', 'fun', 'if', 'for', 'while', 'switch', 'return']);
const DECORATION = /^\s*@/;
const MAX_DISTANCE = 12;

/** A mark above a method names its owners: only code inside them may call the method. */
export function readMarks({ root, index, code }) {
  return code.flatMap((file) => {
    const text = readFileSync(join(root, file), 'utf8');

    if (!HAS_MARK.test(text))
      return [];

    const source = { file, lines: text.split('\n'), bare: withoutComments(file, text).split('\n') };

    return [...inComments(source), ...inAnnotations(source)].map(({ at, end, owners }) => ({ file, line: at + 1, owners, ...declarationBelow(index, source, end) }));
  });
}

function inComments({ lines }) {
  return lines.flatMap((line, at) => {
    const names = COMMENT.exec(line)?.[1];

    return names ? [{ at, end: { line: at + 1, column: 0 }, owners: names.split(',').map((name) => name.trim()) }] : [];
  });
}

/** An annotation may take several lines, and the method may follow on its last one. */
function inAnnotations({ bare }) {
  const text = bare.join('\n');

  return [...text.matchAll(ANNOTATION)].map((match) => {
    const before = text.slice(0, match.index + match[0].length).split('\n');

    return {
      at: text.slice(0, match.index).split('\n').length - 1,
      end: { line: before.length - 1, column: before.at(-1).length },
      owners: [...match[1].matchAll(NAMED)].map(([, type, string]) => (type ?? string).split('.').slice(type ? -1 : 0).join('.')),
    };
  });
}

function declarationBelow(index, { file, lines, bare }, end) {
  for (let next = end.line; next < Math.min(lines.length, end.line + MAX_DISTANCE); next++) {
    const code = next === end.line ? ' '.repeat(end.column) + bare[next].slice(end.column) : bare[next];

    if (code.trim() === '' || DECORATION.test(code))
      continue;

    const name = nameIn(code);
    const offset = Buffer.byteLength(lines.slice(0, next).join('\n')) + Number(next > 0) + Buffer.byteLength(lines[next].slice(0, code.search(/\S/)));
    const [fn] = index.enclosingFunctions(file, offset).filter((known) => known.name === name);
    const type = fn?.owner ?? index.enclosingTypes(file, offset)[0] ?? null;

    return { name, type, declaredAt: next + 1 };
  }

  return { name: null, type: null, declaredAt: null };
}

function nameIn(line) {
  const variable = VARIABLE.exec(line);

  return variable?.[1] ?? [...line.replace(RECEIVER, '').matchAll(NAME)].map(([, name]) => name).find((name) => !NOT_A_NAME.has(name)) ?? null;
}
