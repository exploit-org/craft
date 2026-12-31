const KINDS = ['functional', 'security', 'property'];
const SIGNS = new Map([['covered', '●'], ['partial', '◐'], ['gap', '○'], ['n/a', '–']]);

export function renderMap(owners) {
  return [...owners.flatMap(renderOwner), '● tested   ◐ partly   ○ not yet   – does not apply'].join('\n');
}

function renderOwner({ name, guards, callers, promises }) {
  const branches = [
    ['entrances', callers.map(({ from, to }) => `${from}  → ${to}`), 'nobody calls it yet'],
    ['guards', guards.map(({ label, variants, bypasses }) => `${label}${variants.length > 0 ? `  (${variants.join(', ')})` : ''}${bypasses > 0 ? `   ✗ ${bypasses} past the owner or unclear` : ''}`), ''],
    ['promises', promises.map(renderPromise), 'none in GUARANTEES.yaml'],
  ];

  return [name, ...branches.flatMap(([title, lines, empty], position) => renderBranch(title, lines.length > 0 ? lines : [empty], position === branches.length - 1)), ''];
}

function renderBranch(title, lines, isLast) {
  return [`${isLast ? '└─' : '├─'} ${title}`, ...lines.map((line, position) => `${isLast ? '  ' : '│ '} ${position === lines.length - 1 ? '└─' : '├─'} ${line}`)];
}

function renderPromise({ title, checks, gaps }) {
  return `${KINDS.map((kind) => SIGNS.get(checks?.[kind]?.status) ?? '?').join('')}  ${title}${gaps?.length > 0 ? `   (${gaps.length} open)` : ''}`;
}
