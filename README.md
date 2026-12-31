# Craft

[Website](https://exploit.org/skills/craft) · [Start page of the skill](SKILL.md) · [Checks](references/common/checks.md)

Craft is a skill that teaches your AI to build secure software. You can launch without a security rewrite and add features
without breaking the old ones.

It works with TypeScript, Python, Go, Java and Kotlin, in a new project and in one you already have.

## Install

Clone it into the skills folder of your AI. For Claude Code:

```sh
git clone https://github.com/exploit-org/craft ~/.claude/skills/craft
```

Then ask:

```text
Build a pizza shop with Craft.
```

The checks need Node.js 22 or newer, whatever language your project uses.

## What your AI does with it

- **Gives everything its place.** Controllers, services, models and repositories have their own folders, sorted by use case.
- **Gives each important operation one owner.** Money, deletion, access and messages go through one class that checks the rules.
- **Makes repeating safe.** A double click, a retry or a crash doesn't charge, send or delete twice.
- **Writes down what it promises.** `GUARANTEES.yaml` lists every promise with the code that keeps it and the tests that prove it.
- **Tests against real services.** Database, queue and cache run in containers, in the versions you use in production.
- **Asks you first** before it does anything that makes the product less protected.
- **Explains the result:** how it works, and where to look when it fails.

A prototype or a small tool gets only structure, code style and tests.

## The build stops when somebody goes around

Say only `PaymentManager` may refund money. One line above the method says so:

```ts
export class CardPaymentService {
  /** @owner PaymentManager */
  async refund(payment: Payment): Promise<void> { /* ... */ }
}
```

Later a new job for late deliveries calls `refund` itself. The build fails before anything is compiled:

```text
CALLED PAST THE OWNER: 1
  src/job/late-delivery-job.ts:8  LateDeliveryJob.run calls this.cards.refund()
      Only PaymentManager may do this. Call PaymentManager instead.
```

Java and Kotlin use an annotation, Python a decorator, Go a comment.

| Command | Shows |
| --- | --- |
| `craft check .` | Calls that go around an owner, and promises without a working test |
| `craft map .` | Each owner, who calls it, what it guards and what is still open |
| `craft touched . --since main` | The promises that your change can break |

Your AI copies the checks into the project, so they also run in CI. [How to connect them to the build](references/common/checks.md).

## Guides for what you build

| You build | The guide covers |
| --- | --- |
| [An AI agent](references/domain/ai-agents.md) | Risky actions that wait for approval, separate rights, restoring what was deleted |
| [A product on Supabase](references/domain/saas-supabase.md) | Row level security for every table, with two ready tests |
| [Smart contracts](references/domain/crypto/contract-rules.md) | 58 rules, each with its test |
| [Crypto payouts and wallets](references/domain/crypto/transaction-intents.md) | A withdrawal that leaves once, and MPC signing with [TKeeper](https://github.com/tkeeper-org/tkeeper) |

They were written from real failures: over 1,100 crypto incidents, 73 cases of agents doing harm and 17 of exposed data.

For everything else there are guides on [security architecture](references/common/security-architecture.md),
[secure coding](references/common/secure-coding.md), [testing](references/common/testing.md),
[limits](references/common/resource-limits.md) and [delivery](references/common/delivery.md).

## What is inside

```text
SKILL.md      where the AI starts
references/   guides: common, by language, by domain
assets/       templates for the build, container tests and documentation
scripts/      the checks and their tests
```

To run the tests of Craft:

```sh
cd scripts
npm ci --ignore-scripts
npm test
```

## License

[Apache License 2.0](LICENSE)
