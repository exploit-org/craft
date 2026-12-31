export const DEPENDENCY_GLOBS = ['**/node_modules/**', '**/.venv/**'];
export const TEST_GLOBS = ['test', 'tests', 'testFixtures', '__tests__', 'spec', '*-tests'].map((name) => `**/${name}/**`);
export const TEST_PATH = /(?:^|[/\\])(?:tests?|testFixtures|__tests__|spec|[\w-]*-tests)(?:[/\\])|(?:\.|_)(?:test|spec)\.\w+$/;

const NOT_EXECUTED = /\.(?:md|mdx|adoc|txt|rst|png|jpe?g|gif|svg|webp|ico|pdf|woff2?|ttf|otf|asc|pub|tsv|csv)$|(?:^|\/)(?:(?:LICEN[CS]E|NOTICE)(?:-[^./]+)?|CODEOWNERS|\.gitignore|\.gitattributes|\.DS_Store)$/i;

/** Documents, images and keys cannot run. Everything else needs an owner or a reason. */
export function needsOwner(path) {
  return !NOT_EXECUTED.test(path) && !TEST_PATH.test(path);
}

const OUTPUT_DIRECTORIES = new Set(['build', 'dist', 'target', 'out']);
const BUILD_FILE = /^(?:build\.gradle(?:\.kts)?|settings\.gradle(?:\.kts)?|pom\.xml|package\.json|Cargo\.toml|go\.mod|pyproject\.toml|setup\.py)$/;

/** `build` next to a build file is output. Elsewhere it is an ordinary package with source. */
export function isBuildOutput(name, siblings) {
  return OUTPUT_DIRECTORIES.has(name) && siblings.some((sibling) => BUILD_FILE.test(sibling));
}
