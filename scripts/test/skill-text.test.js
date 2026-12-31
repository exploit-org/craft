import assert from 'node:assert/strict';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { parse } from 'yaml';

const SKILL = fileURLToPath(new URL('../../', import.meta.url));
const COMMON = join(SKILL, 'references/common');
const LANGUAGE = join(SKILL, 'references/language');
const DOMAIN = join(SKILL, 'references/domain');
const DOMAINS = ['ai-agents', 'crypto', 'saas-supabase'];
const DOMAIN_SECTIONS = ['Applies when', 'What goes wrong', 'Guarantees', 'Rules', 'Tests', 'Tools and checks', 'Sources and licenses'];
const REQUIRED = ['id', 'title', 'claim', 'enforcement'];
const LANGUAGES = ['go', 'java', 'kotlin', 'python', 'typescript'];
const SECTIONS = ['Structure', 'Operation owner', 'Code', 'Security', 'Tests', 'Integration tests', 'Build', 'Dependencies'];
/** Words that belong to one language. The common guides stay useful for all of them only without these. */
const OF_A_LANGUAGE = /\b(?:java|kotlin|gradle|jvm|jars?|maven|bom|spring|python|pytest|pydantic|ruff|mypy|django|fastapi|typescript|pnpm|eslint|vitest|zod|tsc|golang|gofmt|junit 5|jackson)\b/i;
const markdown = (directory) => readdirSync(directory).filter((name) => name.endsWith('.md')).map((name) => join(directory, name));
const withoutCode = (text) => text.replace(/```[\s\S]*?```/g, '');

test('common guides name no language', () => {
  for (const file of markdown(COMMON))
    assert.doesNotMatch(withoutCode(readFileSync(file, 'utf8')), OF_A_LANGUAGE, file);
});

test('every language has the same sections in the same order', () => {
  for (const language of LANGUAGES)
    assert.deepEqual([...readFileSync(join(LANGUAGE, `${language}.md`), 'utf8').matchAll(/^## (.+)$/gm)].map(([, title]) => title), SECTIONS, language);
});

test('every domain has the same sections, and its guarantees can be copied into a registry', () => {
  for (const domain of DOMAINS) {
    const text = readFileSync(join(DOMAIN, `${domain}.md`), 'utf8');
    const sections = [...text.matchAll(/^## (.+)$/gm)].map(([, title]) => title);
    assert.deepEqual(sections.filter((title) => DOMAIN_SECTIONS.includes(title)), DOMAIN_SECTIONS, domain);

    const entries = [...text.matchAll(/```yaml\n([\s\S]*?)```/g)].flatMap(([, yaml]) => parse(yaml));
    assert.ok(entries.length > 0, domain);
    entries.forEach((entry) => assert.deepEqual(REQUIRED.filter((field) => !entry[field]), [], `${domain} ${entry.id}`));
  }
});

test('every link leads to a file, and every guide can be reached from the entry page', () => {
  const entry = join(SKILL, 'SKILL.md');
  const linksOf = (file) => [...withoutCode(readFileSync(file, 'utf8')).matchAll(/\]\((?!https?:|#)([^)#]+)[^)]*\)/g)].map(([, target]) => join(dirname(file), target));

  for (const file of [entry, ...markdown(COMMON), ...markdown(LANGUAGE), ...markdown(DOMAIN), ...markdown(join(DOMAIN, 'crypto'))])
    for (const target of linksOf(file))
      assert.ok(existsSync(target), `${file} -> ${target}`);

  const reached = new Set(linksOf(entry));
  assert.deepEqual([...markdown(COMMON), ...markdown(LANGUAGE), ...markdown(DOMAIN)].filter((file) => !reached.has(file)), []);
});
