import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { utimesSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { stringify } from 'yaml';
import { run } from '../src/cli.js';
import { check, projectOf, write } from './projects.js';

const ENTRY = {
  id: 'G-PAYMENT-RECIPIENT',
  title: 'Blocked sellers receive no new payments',
  claim: 'If a seller was blocked before the payment request, no charge is attempted.',
  scope: ['src/payment/**'],
  enforcement: 'PaymentManager.pay reads the current seller status before PaymentService.charge.',
  checks: {
    functional: { status: 'covered', evidence: ['test/payment.test.js#active seller receives %s payment'] },
    security: { status: 'partial', evidence: ['test/payment.test.js#blocked seller cannot receive %s payment'] },
    property: { status: 'gap', evidence: [] },
  },
  gaps: ['Retry from the order history is not tested'],
};
const TESTS = `import { test } from 'node:test';

for (const type of ['card', 'balance'])
  test('active seller receives %s payment'.replace('%s', type), () => {});

for (const type of ['card', 'balance'])
  test('blocked seller cannot receive %s payment'.replace('%s', type), () => {});
`;
const CODE = 'export interface PaymentService {\n  // owner: PaymentManager\n  charge(order: Order): void;\n}\nexport class PaymentManager {\n  constructor(private service: PaymentService) {}\n  pay(order: Order) { return this.service.charge(order); }\n}\n';
const changed = (change) => ({ ...structuredClone(ENTRY), ...change });
const withCheck = (kind, check) => changed({ checks: { ...ENTRY.checks, [kind]: check } });
const project = (entries = [ENTRY], files = {}) => projectOf({ 'GUARANTEES.yaml': stringify(entries), 'src/payment/payment.ts': CODE, 'test/payment.test.js': TESTS, ...files });
const suite = (...cases) => `<testsuites><testsuite name="x">${cases.join('')}</testsuite></testsuites>`;
const passed = (name, more = '') => `<testcase name="${name}" classname="test/payment.test.js" time="0.1"${more}/>`;
const ALL = ['active seller receives card payment', 'active seller receives balance payment', 'blocked seller cannot receive card payment', 'blocked seller cannot receive balance payment'];
const withResults = async (...cases) => {
  const root = project();
  write(root, 'reports/junit.xml', suite(...cases));

  return check(root, '--results', join(root, 'reports'));
};

test('a promise stands when its code and its tests are there', async () => {
  const { isRight, text } = await check(project());

  assert.equal(isRight, true, text);
  assert.match(text, /1 promises, 1 stand/);
  assert.match(text, /open in G-PAYMENT-RECIPIENT: Retry from the order history/);
  assert.match(text, /Whether they pass is not known/);
});

test('a test that is gone, renamed or switched off is no evidence', async () => {
  const broken = async (tests) => (await check(project([ENTRY], { 'test/payment.test.js': tests }))).text;

  assert.match(await broken(TESTS.replace('blocked seller cannot', 'a blocked seller can not')), /security: test\/payment\.test\.js has no test 'blocked seller cannot receive %s payment'/);
  assert.match(await broken(TESTS.replace("  test('blocked", "  test.skip('blocked")), /security: 'blocked seller cannot receive %s payment' is switched off/);
  assert.match(await broken(TESTS.replace("  test('blocked", "  // test('blocked")), /has no test 'blocked seller/);
  assert.match((await check(project([withCheck('security', { status: 'covered', evidence: ['test/gone.test.js#x'] })]))).text, /there is no file test\/gone\.test\.js/);
  assert.match((await check(project([withCheck('security', { status: 'covered', evidence: ['../../../../etc/hosts#localhost'] })]))).text, /there is no file \.\.\//);
});

test('a skip above a test counts for that test only', async () => {
  const python = (mark) => `import pytest\n\n\n@pytest.mark.skip\ndef test_other():\n    pass\n\n\n${mark}@pytest.mark.parametrize("kind", ["card"])\ndef test_blocked_seller(kind):\n    pass\n`;
  const entry = withCheck('security', { status: 'covered', evidence: ['tests/test_payment.py#test_blocked_seller'] });

  assert.equal((await check(project([entry], { 'tests/test_payment.py': python('') }))).isRight, true);
  assert.match((await check(project([entry], { 'tests/test_payment.py': python('@pytest.mark.skip(reason="slow")\n') }))).text, /'test_blocked_seller' is switched off/);
});

test('with results a promise stands only when its tests ran and passed', async () => {
  assert.equal((await withResults(...ALL.map((name) => passed(name)))).isRight, true);
  assert.match((await withResults(...ALL.slice(0, 2).map((name) => passed(name)))).text, /'blocked seller cannot receive %s payment' did not run/);
  assert.match((await withResults(...ALL.slice(0, 3).map((name) => passed(name)), `<testcase name="${ALL[3]}" classname="test/payment.test.js"><failure message="charged"/></testcase>`)).text, /FAILED in 1 of 2 cases: the promise is broken/);
  assert.match((await withResults(...ALL.slice(0, 3).map((name) => passed(name)), `<testcase name="${ALL[3]}" classname="test/payment.test.js"><skipped/></testcase>`)).text, /was skipped in 1 of 2 cases/);
  await assert.rejects(withResults(), /has no test case/);
});

test('the names of pytest, JUnit, Go and Vitest are understood', async () => {
  const names = { 'tests/test_payment.py#test_blocked': ['test_blocked[card]', 'tests.test_payment'], 'src/test/PaymentTest.java#blockedSeller': ['blockedSeller(PaymentType)[1]', 'shop.PaymentTest'], 'internal/payment/payment_test.go#TestBlocked': ['TestBlocked/card', 'internal/payment'], 'test/shop.test.ts#blocked "x" pays': ['payments &gt; blocked &quot;x&quot; pays', 'test/shop.test.ts'] };

  for (const [address, [name, place]] of Object.entries(names)) {
    const [file, title] = address.split('#');
    const root = project([withCheck('security', { status: 'covered', evidence: [address] })], { [file]: `test('${title}')\n` });
    write(root, 'junit.xml', suite(...ALL.slice(0, 2).map((known) => passed(known)), `<testcase classname="${place}" name="${name}"></testcase>`));
    const { isRight, text } = await check(root, '--results', join(root, 'junit.xml'));

    assert.equal(isRight, true, `${address}\n${text}`);
  }
});

test('pgTAP results count, with their file, and a skipped or failed line does not', async () => {
  const entry = withCheck('security', { status: 'covered', evidence: ['supabase/tests/isolation_test.sql#%s cannot read %s'] });
  const run = async (line) => {
    const root = project([entry], { 'supabase/tests/isolation_test.sql': "select ok(true, format('%s cannot read %s', a, b));\n" });
    write(root, 'reports/unit.xml', suite(...ALL.slice(0, 2).map((name) => passed(name))));
    write(root, 'reports/database.tap', `supabase/tests/isolation_test.sql ..\n${line}\n1..2\nok\n`);

    return check(root, '--results', join(root, 'reports'));
  };

  assert.equal((await run('ok 1 - a visitor cannot read projects\nok 2 - the owner of B cannot read projects')).isRight, true);
  assert.match((await run('ok 1 - a visitor cannot read projects\nnot ok 2 - the owner of B cannot read projects')).text, /FAILED in 1 of 2 cases/);
  assert.match((await run('ok 1 - a visitor cannot read projects # SKIP no table')).text, /was skipped/);
});

test('a guarantee may name a function of a contract, and a wrong name is still found', async () => {
  const contract = { 'contracts/Vault.sol': 'contract Vault {\n  function withdraw(uint256 amount) external {}\n}\n' };
  const named = (enforcement) => check(project([changed({ enforcement })], contract));

  assert.equal((await named('Vault.withdraw checks the solvency.')).isRight, true);
  assert.match((await named('Vault.borrow checks the solvency.')).text, /Vault is not in the code/);
});

test('results older than the code are no evidence', async () => {
  const root = project();
  write(root, 'junit.xml', suite(...ALL.map((name) => passed(name))));
  utimesSync(join(root, 'junit.xml'), new Date('2020-01-01'), new Date('2020-01-01'));

  assert.match((await check(root, '--results', join(root, 'junit.xml'))).text, /src\/payment\/payment\.ts changed after the tests ran/);
});

test('the results that node writes are read', async () => {
  const root = project();
  execFileSync(process.execPath, ['--test', '--test-reporter=junit', '--test-reporter-destination=junit.xml', 'test/payment.test.js'], { cwd: root, env: { PATH: process.env.PATH } });

  assert.equal((await check(root, '--results', join(root, 'junit.xml'))).isRight, true);
});

test('an entry that says less than it should is named', async () => {
  const problems = {
    "'claim' is empty": changed({ claim: ' ' }),
    'scope src/pay/** matches no file': changed({ scope: ['src/pay/**'] }),
    "'scope' names no folder": changed({ scope: [] }),
    "functional is 'covered' without a test": withCheck('functional', { status: 'covered', evidence: [] }),
    "'gaps' does not say what is missing": changed({ gaps: [] }),
    "property is 'n/a' without a 'reason'": withCheck('property', { status: 'n/a' }),
    'property has no status': changed({ checks: { functional: ENTRY.checks.functional, security: ENTRY.checks.security } }),
    'property has no status; write covered': withCheck('property', { status: 'done' }),
    'PaymentBoss is not in the code': changed({ enforcement: 'PaymentBoss.pay checks it.' }),
    'PaymentManager has no such method': changed({ enforcement: 'PaymentManager.settle checks it.' }),
  };

  for (const [problem, entry] of Object.entries(problems))
    assert.ok((await check(project([entry]))).text.includes(problem), problem);

  assert.match((await check(project([ENTRY, ENTRY]))).text, /the id is used 2 times/);
  assert.equal((await check(project([withCheck('property', { status: 'n/a', reason: 'A table of all roles is enough.' })]))).isRight, true);
});

test('touched names the promises of a change, by folder and by the owner it uses', async () => {
  const root = project([ENTRY, changed({ id: 'G-OTHER', scope: ['src/mail/**'], enforcement: 'MailManager.send' })]);
  const git = (...parameters) => execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@example.org', '-c', 'commit.gpgsign=false', ...parameters], { cwd: root });
  git('init', '-q');
  git('add', '.');
  git('commit', '-qm', 'start');
  const touched = async () => (await run(['touched', root])).text;

  assert.match(await touched(), /0 files changed\. They touch 0 of 2 promises/);

  write(root, 'src/order/history.ts', 'export class History { constructor(private payments: PaymentManager) {} }\n');
  assert.match(await touched(), /1 files changed\. They touch 1 of 2 promises\.[\s\S]*G-PAYMENT-RECIPIENT[\s\S]*src\/order\/history\.ts uses PaymentManager/);

  write(root, 'src/payment/payment.ts', `${CODE}\n`);
  assert.match(await touched(), /src\/payment\/payment\.ts is in its scope/);
  await assert.rejects(run(['touched', root, '--since', 'no-such-commit']), /git cannot compare with no-such-commit/);
  await assert.rejects(run(['touched', root, '--since=--output=x']), /is not a commit/);
});

test('map draws an owner with its entrances, what it guards and its promises', async () => {
  const root = project([ENTRY], { 'src/controller/payment.ts': 'export class PaymentController { constructor(private payments: PaymentManager) {} post(order: Order) { return this.payments.pay(order); } }\n', 'src/payment/card.ts': 'export class CardPaymentService implements PaymentService { charge(order: Order) {} }\n' });
  const { text } = await run(['map', root]);

  assert.match(text, /^PaymentManager\n├─ entrances\n│  └─ PaymentController\.post  → pay\n├─ guards\n│  └─ PaymentService\.charge  \(CardPaymentService\)\n└─ promises\n   └─ ●◐○  Blocked sellers receive no new payments   \(1 open\)/);
});

test('nothing to check is not a success', async () => {
  await assert.rejects(check(projectOf({ 'a.js': 'let x;\n' })), /neither an owner line nor a GUARANTEES\.yaml/);
  await assert.rejects(check(projectOf({ 'GUARANTEES.yaml': 'a: [' })), /cannot be read/);
  await assert.rejects(run(['check']), /craft check <project>/);
});
