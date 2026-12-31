const MAX_REASONS = 3;

export function renderCheck({ marks, promises, hasResults }) {
  const bypasses = marks.flatMap((mark) => mark.problems.filter(({ isBypass }) => isBypass).map((problem) => ({ mark, ...problem })));
  const doubts = marks.flatMap((mark) => mark.problems.filter(({ isBypass }) => !isBypass).map((problem) => ({ mark, ...problem })));
  const broken = promises.filter(({ problems }) => problems.length > 0);

  return [
    ...section('CALLED PAST THE OWNER', bypasses.map(({ mark, at, text }) => `${at}  ${text}\n      Only ${mark.owners.join(', ')} may do this. Call ${mark.owners[0]} instead.`), 'Do not add an owner and do not remove the owner line unless you were asked to.'),
    ...section('NOBODY CAN TELL', doubts.map(({ at, text }) => `${at}  ${text}`), "Give the variable a type, or give the protected method a name that nothing else has. If it is really something else, write above the line: // not Type.method: the reason"),
    ...section('PROMISES THAT DO NOT STAND', broken.map(({ id, title, problems }) => `${id}  ${title ?? ''}\n${problems.map((problem) => `      ${problem}`).join('\n')}`), 'Do not weaken a claim to make this pass. Repair the code or the test, or write a gap and tell the person.'),
    `${marks.length} protected operations, ${marks.reduce((sum, { calls }) => sum + calls, 0)} calls by their owners. ${promises.length} promises, ${promises.length - broken.length} stand.`,
    ...promises.filter(({ gaps }) => gaps.length > 0).map(({ id, gaps }) => `  open in ${id}: ${gaps.join('; ')}`),
    ...(marks.length === 0 ? ['  No method has an owner line, so nobody is stopped.'] : []),
    ...marks.filter(({ calls, problems }) => calls === 0 && problems.length === 0).map(({ label, owners }) => `  ${label} is never called by ${owners.join(', ')}.`),
    ...(hasResults || promises.length === 0 ? [] : ['  The tests exist. Whether they pass is not known: give the results with --results.']),
  ].join('\n');
}

export function renderTouched(files, touched, total) {
  return [
    `${files.length} files changed. They touch ${touched.length} of ${total} promises.`,
    ...touched.map(({ entry, reasons }) => [
      '',
      `${entry.id}  ${entry.title}`,
      `  promise: ${flat(entry.claim)}`,
      `  kept by: ${flat(entry.enforcement)}`,
      `  why:     ${reasons.slice(0, MAX_REASONS).join('; ')}${reasons.length > MAX_REASONS ? `; +${reasons.length - MAX_REASONS}` : ''}`,
      ...(entry.gaps?.length > 0 ? [`  open:    ${entry.gaps.join('; ')}`] : []),
    ].join('\n')),
    '',
    'Found by folder and by name. A change can break a promise from elsewhere, so read the titles of the others too.',
  ].join('\n');
}

function section(title, lines, advice) {
  return lines.length === 0 ? [] : [`${title}: ${lines.length}`, ...lines.map((line) => `  ${line}`), `  ${advice}`, ''];
}

function flat(text) {
  return String(text).replace(/\s+/g, ' ').trim();
}
