import assert from 'node:assert/strict';
import { test } from 'node:test';
import { checkFiles } from './projects.js';

const SERVICE = `export interface PaymentService {
  // owner: PaymentManager
  charge(order: Order): Receipt;
}
export class CardPaymentService implements PaymentService {
  charge(order: Order): Receipt { return gateway.send(order); }
}
`;
const MANAGER = `import type { PaymentService } from './payment.js';
export class PaymentManager {
  constructor(private readonly services: Record<string, PaymentService>) {}
  pay(order: Order, type: string) { return this.services[type].charge(order); }
}
`;
const shop = (files = {}) => checkFiles({ 'src/payment.ts': SERVICE, 'src/manager.ts': MANAGER, ...files });
const history = (body, name = 'src/history.ts') => shop({ [name]: `import { CardPaymentService } from './payment.js';\n${body}\n` });

test('only the owner calls: nothing is wrong', async () => {
  const { isRight, text } = await shop();

  assert.equal(isRight, true, text);
  assert.match(text, /1 protected operations, 1 calls by their owners/);
});

test('a call past the owner stops the build in every language, and says what to call', async () => {
  const projects = {
    TypeScript: { 'shop.ts': `${SERVICE}${MANAGER.replace(/^import.*\n/, '')}class OrderHistory { constructor(private cards: CardPaymentService) {} repeat(order: Order) { return this.cards.charge(order); } }` },
    Python: { 'shop.py': 'class PaymentService:\n    # owner: PaymentManager\n    def charge(self, order):\n        raise NotImplementedError\n\nclass CardPaymentService(PaymentService):\n    def charge(self, order):\n        return gateway.send(order)\n\nclass PaymentManager:\n    def __init__(self, service: PaymentService):\n        self.service = service\n\n    def pay(self, order):\n        return self.service.charge(order)\n\nclass OrderHistory:\n    def __init__(self, cards: CardPaymentService):\n        self.cards = cards\n\n    def repeat(self, order):\n        return self.cards.charge(order)\n' },
    Go: { 'shop.go': 'package shop\n\ntype PaymentService interface {\n\t// owner: PaymentManager\n\tCharge(order Order) error\n}\n\ntype CardPaymentService struct{}\n\nfunc (s *CardPaymentService) Charge(order Order) error { return gateway.Send(order) }\n\ntype PaymentManager struct{ service PaymentService }\n\nfunc (m *PaymentManager) Pay(order Order) error { return m.service.Charge(order) }\n\ntype OrderHistory struct{ cards *CardPaymentService }\n\nfunc (h *OrderHistory) repeat(order Order) error { return h.cards.Charge(order) }\n' },
    Java: { 'Shop.java': 'interface PaymentService {\n  // owner: PaymentManager\n  Receipt charge(Order order);\n}\nclass CardPaymentService implements PaymentService { public Receipt charge(Order order) { return gateway.send(order); } }\nclass PaymentManager { private PaymentService service; Receipt pay(Order order) { return service.charge(order); } }\nclass OrderHistory { private CardPaymentService cards; Receipt repeat(Order order) { return cards.charge(order); } }\n' },
    Kotlin: { 'Shop.kt': 'interface PaymentService {\n  // owner: PaymentManager\n  fun charge(order: Order): Receipt\n}\nclass CardPaymentService : PaymentService { override fun charge(order: Order): Receipt = gateway.send(order) }\nclass PaymentManager(private val service: PaymentService) { fun pay(order: Order): Receipt = service.charge(order) }\nclass OrderHistory(private val cards: CardPaymentService) { fun repeat(order: Order): Receipt = cards.charge(order) }\n' },
  };

  for (const [language, files] of Object.entries(projects)) {
    const { isRight, text } = await checkFiles(files);

    assert.equal(isRight, false, language);
    assert.match(text, /CALLED PAST THE OWNER: 1\n.*OrderHistory\.repeat calls .*harge\(\)\n\s+Only PaymentManager may do this\. Call PaymentManager instead\./, language);
    assert.match(text, /1 calls by their owners/, language);
  }
});

test('each language marks the owner in its own way', async () => {
  const java = (mark) => ({ 'Shop.java': `interface PaymentService {\n${mark}\n    Receipt chargePayment(Order order);\n}\nclass PaymentManager { private PaymentService service; Receipt pay(Order order) { return service.chargePayment(order); } }\nclass RefundManager { private PaymentService service; Receipt back(Order order) { return service.chargePayment(order); } }\n` });
  const kotlin = (mark) => ({ 'Shop.kt': `interface PaymentService {\n    ${mark} fun chargePayment(order: Order): Receipt\n}\nclass PaymentManager(private val service: PaymentService) { fun pay(order: Order): Receipt = service.chargePayment(order) }\nclass RefundManager(private val service: PaymentService) { fun back(order: Order): Receipt = service.chargePayment(order) }\n` });
  const python = { 'shop.py': 'class PaymentService(Protocol):\n    @restricted_resource(owners=["PaymentManager"])\n    @abstractmethod\n    def charge_payment(self, order: Order) -> Receipt: ...\n\n\nclass PaymentManager:\n    def __init__(self, service: PaymentService) -> None:\n        self._service = service\n\n    def pay(self, order: Order) -> Receipt:\n        return self._service.charge_payment(order)\n\n\nclass RefundManager:\n    def __init__(self, service: PaymentService) -> None:\n        self._service = service\n\n    def back(self, order: Order) -> Receipt:\n        return self._service.charge_payment(order)\n' };
  const go = { 'shop.go': 'package shop\n\ntype PaymentService interface {\n\t// ChargePayment charges an order.\n\t//\n\t//security:owner PaymentManager\n\tChargePayment(order Order) error\n}\n\ntype PaymentManager struct{ service PaymentService }\n\nfunc (m *PaymentManager) Pay(order Order) error { return m.service.ChargePayment(order) }\n\ntype RefundManager struct{ service PaymentService }\n\nfunc (m *RefundManager) Back(order Order) error { return m.service.ChargePayment(order) }\n' };
  const typescript = { 'shop.ts': 'export interface PaymentService {\n  /**\n   * Charges an order.\n   *\n   * @owner PaymentManager\n   */\n  chargePayment(order: Order): Receipt;\n}\nexport class PaymentManager { constructor(private readonly service: PaymentService) {} pay(order: Order) { return this.service.chargePayment(order); } }\nexport class RefundManager { constructor(private readonly service: PaymentService) {} back(order: Order) { return this.service.chargePayment(order); } }\n' };
  const bypassed = [java('    @RestrictedResource(owners = PaymentManager.class)'), java('    @RestrictedResource(\n        owners = {\n            PaymentManager.class\n        }\n    )\n    @Deprecated'), kotlin('@RestrictedResource(PaymentManager::class)'), kotlin('@RestrictedResource(owners = [PaymentManager::class])\n   '), python, go, typescript];

  for (const files of bypassed)
    assert.match((await checkFiles(files)).text, /CALLED PAST THE OWNER: 1\n.*RefundManager\.[Bb]ack calls [\s\S]*1 calls by their owners/, JSON.stringify(files));

  const both = await checkFiles(java('    @RestrictedResource(owners = {PaymentManager.class, RefundManager.class})'));
  assert.equal(both.isRight, true, both.text);
  assert.match((await checkFiles(java('    @RestrictedResource(owners = {})'))).text, /the mark names no owner/);
});

test('the ways around are stopped: interface, subclass, new object, handler, tsx', async () => {
  const ways = [
    ['class A { constructor(private any: PaymentService) {} go(order: Order) { this.any.charge(order); } }'],
    ['class Cheap extends PaymentManager { go(order: Order) { new CardPaymentService().charge(order); } }'],
    ["router.post('/fast', async (req, res) => { const cards = new CardPaymentService(); cards.charge(req.body); });"],
    ['export function Page() { const cards = new CardPaymentService(); return <button onClick={() => cards.charge(order)}>Pay</button>; }', 'src/page.tsx'],
  ];

  for (const [body, name] of ways)
    assert.match((await history(body, name)).text, /CALLED PAST THE OWNER: 1/, body);
});

test('an interface without an implementation is protected too', async () => {
  const { text } = await checkFiles({ 'src/payment.ts': SERVICE.split('export class Card')[0], 'src/manager.ts': MANAGER, 'src/history.ts': 'export class History { constructor(private readonly any: PaymentService) {} go(order: Order) { this.any.charge(order); } }\n' });

  assert.match(text, /CALLED PAST THE OWNER: 1\n.*History\.go calls this\.any\.charge\(\)/);
});

test('what cannot be followed is said, never passed in silence', async () => {
  const hidden = [
    ['export const go = (order: Order) => registry.get("card").charge(order);'],
    ['const run = new CardPaymentService().charge;'],
    ['(new CardPaymentService() as any)["charge"](order);'],
    ['const { charge } = new CardPaymentService();'],
    ['<script>cards.charge(order)</script>', 'src/page.vue'],
  ];

  for (const [body, name] of hidden) {
    const { isRight, text } = await history(body, name);

    assert.equal(isRight, false, body);
    assert.match(text, /NOBODY CAN TELL: 1/, body);
  }
});

test('comments, messages, tests and a wrapper are no bypass', async () => {
  const { isRight, text } = await shop({
    'src/other.ts': "// cards.charge(order)\nlog('the charge failed');\nexport const surcharge = 1;\n",
    'src/logged.ts': "import type { PaymentService } from './payment.js';\nexport class Logged implements PaymentService {\n  constructor(private inner: PaymentService) {}\n  charge(order: Order): Receipt { return this.inner.charge(order); }\n}\n",
    'test/payment.test.ts': 'new CardPaymentService().charge(order);\n',
    'src/payment.test.ts': "import { CardPaymentService } from './payment.js';\nnew CardPaymentService().charge(order);\n",
  });

  assert.equal(isRight, true, text);
});

test('a doubt is settled by a reason, a bypass is not', async () => {
  const doubt = (note) => history(`export function plug(phone: any) {\n  ${note}\n  return phone.charge(20);\n}`);

  assert.equal((await doubt('// not PaymentService.charge: this loads the battery of a phone')).isRight, true);
  assert.equal((await doubt('// not PaymentService.charge: ok')).isRight, false);
  assert.equal((await doubt('// not PaymentService.pay: this loads the battery of a phone')).isRight, false);
  assert.match((await history('class A { constructor(private cards: CardPaymentService) {}\n  // not PaymentService.charge: I know what I am doing here\n  go(order: Order) { return this.cards.charge(order); } }')).text, /CALLED PAST THE OWNER: 1/);
});

test('a class that looks like the protected one has to say what it is', async () => {
  const { text } = await shop({ 'src/stripe.ts': 'export class StripeCharger { charge(order: Order) { return stripe.send(order); } }\n' });

  assert.match(text, /StripeCharger\.charge has the same name as the protected PaymentService\.charge/);
});

test('an owner that does not exist, or twice, and a line above nothing are named', async () => {
  const text = async (service, more = {}) => (await checkFiles({ 'src/payment.ts': service, 'src/manager.ts': MANAGER, ...more })).text;

  assert.match(await text(SERVICE.replace('owner: PaymentManager', 'owner: PaymentManger')), /the owner PaymentManger is not in the code/);
  assert.match((await checkFiles({ 'src/payment.ts': SERVICE, 'src/a/manager.ts': MANAGER, 'src/b/manager.ts': MANAGER })).text, /2 things are named PaymentManager/);
  assert.match(await text(`${SERVICE}\n// owner: PaymentManager\n`), /the owner line stands above no method/);
});

test('two parts may both have a Manager', async () => {
  const part = (name, call) => `package ${name}\n\ntype Service interface {\n\t// owner: Manager\n\t${call}() error\n}\n\ntype Manager struct{ service Service }\n\nfunc (m *Manager) Do() error { return m.service.${call}() }\n`;
  const files = { 'internal/payment/payment.go': part('payment', 'ChargePayment'), 'internal/order/order.go': part('order', 'EraseOrder') };

  assert.equal((await checkFiles(files)).isRight, true, (await checkFiles(files)).text);

  const crossed = await checkFiles({ ...files, 'internal/order/order.go': part('order', 'EraseOrder').replace('service Service }', 'service Service; pay payment.Service }').replace('return m.service.EraseOrder()', 'm.pay.ChargePayment(); return m.service.EraseOrder()') });
  assert.match(crossed.text, /Manager\.Do calls m\.pay\.ChargePayment\(\)/);
  assert.equal((await checkFiles({ ...files, 'cmd/x.go': 'package main\n\ntype X struct{}\n\n// owner: order.Manager\nfunc (x X) Wipe() {}\n' })).isRight, true);
});

test('functions without a class have owners too', async () => {
  const files = { 'src/charge.ts': '// owner: payOrder\nexport async function chargeCard(order: Order) { return gateway.send(order); }\n', 'src/pay.ts': "import { chargeCard } from './charge.js';\nexport async function payOrder(order: Order) { return chargeCard(order); }\n" };

  assert.equal((await checkFiles(files)).isRight, true, (await checkFiles(files)).text);
  assert.match((await checkFiles({ ...files, 'src/retry.ts': "import { chargeCard } from './charge.js';\nexport async function retry(order: Order) { return chargeCard(order); }\n" })).text, /CALLED PAST THE OWNER: 1\n.*retry calls chargeCard\(\)/);
  assert.match((await checkFiles({ ...files, 'src/retry.ts': "import { chargeCard as go } from './charge.js';\nexport async function retry(order: Order) { return go(order); }\n" })).text, /NOBODY CAN TELL: 1/);
});
