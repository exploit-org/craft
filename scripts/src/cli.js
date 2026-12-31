import { existsSync, realpathSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { openProject } from './code/project.js';
import { Failure } from './failure.js';
import { renderMap } from './map-report.js';
import { checkOwners } from './owners/guard.js';
import { mapOwners } from './owners/map.js';
import { checkPromises } from './registry/promises.js';
import { readRegistry, REGISTRY } from './registry/registry.js';
import { readResults } from './registry/results.js';
import { changedFiles, touchedBy } from './registry/touched.js';
import { renderCheck, renderTouched } from './report.js';

const USAGE = `
craft check <project> [--results <file or folder>]   who calls past an owner, and which promises do not stand
craft map <project>                                   owners, who calls them, what they guard and which promises rest on them
craft touched <project> [--since <commit>]            which promises the current change can break

--results takes the results of the test run in the JUnit format. --since is 'HEAD' by default.
check ends with 1 when something is wrong, and with 2 when it could not look.`;

const COMMANDS = new Map([['check', check], ['map', map], ['touched', touched]]);

export async function run(argv) {
  const { positionals: [command, project], values } = parseArgs({ args: argv, allowPositionals: true, options: { results: { type: 'string' }, since: { type: 'string', default: 'HEAD' } } });
  const execute = COMMANDS.get(command);

  if (!execute || !project)
    throw new Failure(USAGE);

  if (!existsSync(project))
    throw new Failure(`there is no folder ${project}`);

  return execute(realpathSync(resolve(project)), values);
}

async function check(root, { results }) {
  const project = await openProject(root);
  const marks = checkOwners(project);
  const promises = existsSync(join(root, REGISTRY)) ? checkPromises(project, readRegistry(root), results && readResults(resolve(results))) : [];

  if (marks.length === 0 && promises.length === 0)
    throw new Failure(`${root} has neither an owner line nor a ${REGISTRY}, so there is nothing to check`);

  return { text: renderCheck({ marks, promises, hasResults: Boolean(results) }), isRight: [...marks, ...promises].every(({ problems }) => problems.length === 0) };
}

async function map(root) {
  const project = await openProject(root);
  const marks = checkOwners(project);

  if (marks.length === 0)
    throw new Failure(`${root} has no protected method, so there is nothing to draw`);

  return { text: renderMap(mapOwners(project, marks, existsSync(join(root, REGISTRY)) ? readRegistry(root) : [])), isRight: true };
}

function touched(root, { since }) {
  const entries = readRegistry(root);
  const files = changedFiles(root, since);

  return { text: renderTouched(files, touchedBy(root, entries, files), entries.length), isRight: true };
}
