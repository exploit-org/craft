# TypeScript

## Structure

The tree shows a network service. Leave out what the application does not have:
[project-structure.md](../common/project-structure.md).

```text
src/
  main.ts
  controller/
    payment/
      payment-controller.ts
  service/
    payment/
      payment-manager.ts              operation owner
      payment-service.ts              contract of the protected operation
      method/
        card-payment-service.ts
        balance-payment-service.ts
    seller/
      seller-manager.ts
  model/
    payment/
      payment.ts
    api/
      incoming/
        payment/
          pay-request.ts
      outgoing/
        payment/
          receipt-response.ts
  repository/
    order/
      order-repository.ts
  api/
    stripe/
      stripe-client.ts
  constant/
    error-code.ts
    payment/
      payment-limits.ts
  exception/
    application-error.ts
  config/
    application-config.ts
  factory/
    application-factory.ts
  component/
    error/
      error-mapper.ts
    payment/
      unfinished-payment-job.ts
  util/
test/
  service/
    payment/
      payment-manager.test.ts
  integration/
    functional/
    load/
```

Next.js: `app/` contains routes and pages only. A `route.ts` or a server action is a controller:
it calls an owner in `src/service`. Everything else stays under `src/`.

NestJS: keep the roles. Declare one module per use case in `factory/<use case>`.

Boundaries: workspace packages with `exports`, ESLint `no-restricted-imports` inside a package.

## Operation owner

TypeScript has no decorators on interfaces. Mark the protected method with the JSDoc tag `@owner`. Editors
show it at every call.

```ts
// src/service/payment/payment-service.ts
import type { Order } from '../../model/order/order.js';
import type { PaymentAttempt, PaymentMethod, PaymentOutcome } from '../../model/payment/payment.js';

export interface PaymentService {
  /**
   * Charges a reserved attempt.
   *
   * @owner PaymentManager
   */
  chargePayment(attempt: PaymentAttempt, order: Order, method: PaymentMethod): Promise<PaymentOutcome>;
}
```

```ts
// src/service/payment/payment-manager.ts
import { ErrorCode } from '../../constant/error-code.js';
import { ApplicationError } from '../../exception/application-error.js';
import type { PayRequest } from '../../model/api/incoming/payment/pay-request.js';
import type { PaymentMethodType, PaymentOutcome } from '../../model/payment/payment.js';
import type { User } from '../../model/user/user.js';
import type { OrderRepository } from '../../repository/order/order-repository.js';
import type { PaymentMethodRepository } from '../../repository/payment/payment-method-repository.js';
import type { SellerRepository } from '../../repository/seller/seller-repository.js';
import type { PaymentService } from './payment-service.js';

export class PaymentManager {
  constructor(
    private readonly orders: OrderRepository,
    private readonly methods: PaymentMethodRepository,
    private readonly sellers: SellerRepository,
    private readonly services: Readonly<Record<PaymentMethodType, PaymentService>>,
  ) {}

  async pay(user: User, request: PayRequest): Promise<PaymentOutcome> {
    const order = await this.orders.requirePayable(user.id, request.orderId);
    const method = await this.methods.requireOwnedBy(user.id, request.methodId);

    await this.requireActiveSeller(order.sellerId);

    const attempt = await this.orders.reservePayment(order.id, method.type);
    const outcome = await this.services[method.type].chargePayment(attempt, order, method);

    return this.orders.finishPayment(user, attempt, outcome);
  }

  private async requireActiveSeller(sellerId: string): Promise<void> {
    const seller = await this.sellers.get(sellerId);

    if (seller.isBlocked)
      throw new ApplicationError(ErrorCode.SELLER_BLOCKED);
  }
}
```

`finishPayment` stores the outcome and the audit entry in one transaction and releases the order when the
payment was declined. When `chargePayment` fails without an answer, nothing is released: the reservation stays, and
`UnfinishedPaymentJob` asks the provider and calls `PaymentManager.settle`.

## Code

- Declare `implements PaymentService` on each implementation.
- Model states as discriminated unions and check exhaustiveness with `satisfies never`.
- Derive the types of incoming data from the schema: `z.infer<typeof payRequest>`.
- Use branded types for identifiers that must not be confused.
- Await or return every promise. Enable `no-floating-promises`.
- Pass an `AbortSignal` with a deadline to outgoing calls.
- Enable `strict`, `noUncheckedIndexedAccess` and `exactOptionalPropertyTypes`. Use ESLint with type-checked
  rules and Prettier or Biome.
- Do not use `any`. It hides the callers of a protected method.

## Security

- Input: zod or valibot with strict objects. SQL: parameters or a query builder, never string templates.
- Secrets: `crypto.timingSafeEqual` on buffers of equal length, `crypto.randomBytes`.
- Commands: `execFile` with an argument array. Files: `fs.realpath` and a prefix check with the separator.
- Do not merge foreign objects into existing ones. Reject `__proto__`, `constructor` and `prototype`.
- Regular expressions from outside: `re2`. Time: `performance.now()` for durations.
- Next.js: every exported server action is a public entrance. Values passed to client components reach the
  browser.

## Tests

Vitest, fast-check with `fc.commands` for sequences, Jazzer.js for fuzzing. Temporary files: `mkdtemp`.
Unit tests in `test/<role>/<use case>/`, fixtures in `test/fixture/`.

```ts
test('no sequence of actions pays a blocked seller', async () => {
  await fc.assert(fc.asyncProperty(fc.array(action, { maxLength: 30 }), async (actions) => {
    const shop = await createShop();

    for (const next of actions) {
      const before = await shop.chargesOfBlockedSellers();
      await shop.run(next);
      expect(await shop.chargesOfBlockedSellers()).toEqual(before);
    }
  }));
});
```

### Guarantee test

```ts
test.each(PAYMENT_METHOD_TYPES)('blocked seller cannot receive %s payment', async (type) => {
  const seller = await shop.createSeller();
  const order = await shop.createUnpaidOrder(seller);
  const method = await buyer.addPaymentMethod(type, order.amount);

  await shop.block(seller);

  const result = await buyer.pay(order.id, method.id);

  expect(result).toMatchObject({ status: 'rejected', code: 'SELLER_BLOCKED' });
  expect(await gateway.charges(order.id)).toEqual([]);
  expect(await shop.isUnpaid(order.id)).toBe(true);
});
```

Evidence: `test/integration/functional/payment/blocked-seller.test.ts#blocked seller cannot receive %s payment`

## Integration tests

Packages: `testcontainers`, `vitest`. For a single database: `@testcontainers/postgresql`.

| Template | Destination |
| --- | --- |
| [Environment](../../assets/integration-tests/typescript/integration-environment.ts.template) | `test/integration/environment/integration-environment.ts` |
| [Vitest configuration](../../assets/integration-tests/typescript/vitest.integration.config.ts.template) | `vitest.integration.config.ts` |
| [Readiness test](../../assets/integration-tests/typescript/application-readiness.test.ts.template) | `test/integration/functional/application-readiness.test.ts` |

Testcontainers for Node.js addresses a Compose service by its container name: `application-1`.

Run with `vitest run --config vitest.integration.config.ts`. For load use k6 or autocannon.

## Build

Merge [package-scripts.json](../../assets/build/package-scripts.json) into `package.json`. `prebuild` runs the
owner check, so a bypass is not compiled. Use `npm run build` locally, in the Dockerfile and in CI.

## Dependencies

- `npm ci --ignore-scripts` or `pnpm install --frozen-lockfile`. List packages that need an install script.
- Cooldown: `min-release-age` in npm, `minimumReleaseAge` in pnpm. Pin the package manager with
  `packageManager`.
- Align families with `overrides`. Check the bundle for several copies of one package.
- For code in the browser read [browser-frontend.md](browser-frontend.md).
