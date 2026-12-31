# Guarantees

A guarantee states what cannot happen in the product and can be tested.
`Payments are secure` is not a guarantee. `A blocked seller cannot receive new payments` is.

## Collect

Before the first code, and again for each feature with a new effect:

1. List assets, actors, entrances and permitted actions.
2. For each operation state who may perform it, under which conditions, with which effect.
3. Write a security story and an abuser story for each. Ask for every guarantee how it can be bypassed:
   an old session, a second account, a repeated or parallel request, another entrance, an older client,
   an export, a restored backup.
4. Propose the list to the user in plain words. Ask only about product decisions the code would
   otherwise make by accident.
5. If the user does not answer, choose the safer behavior and record it in `gaps` as undecided.

Cover these areas:

| Area | Guarantees to consider |
| --- | --- |
| Money | Charged once. The amount comes from the server. No payment to a blocked party. A plan is not bought twice. |
| Access | Each user reaches only their own data. Each tenant is isolated. Only an admin grants rights. The last admin remains. |
| Revocation | After a block, removal or password change, sessions, refresh tokens, API keys and open connections stop. |
| Deletion | Shared data stays while something uses it. A deletion can be attributed. |
| Resources | One request, account or tenant cannot exhaust the service. Paid calls have a limit per account and in total. |
| Integrity | Repeated and concurrent requests do not repeat the effect. A failure halfway leaves a known state. |
| Outgoing | Each message is sent once and only to the intended recipient. |

## Registry

Keep `GUARANTEES.yaml` in the project root.

```yaml
- id: G-PAYMENT-RECIPIENT
  title: Blocked sellers cannot receive new payments
  claim: >
    If the seller was blocked before the payment request, the request is rejected
    without initiating a charge. This includes orders created before the block.
  scope:
    - src/**/payment/**
    - src/**/seller/**
  enforcement: >
    PaymentManager.pay checks the current seller status before PaymentService.chargePayment.
  checks:
    functional:
      status: covered
      evidence:
        - "test/integration/functional/payment/blocked-seller.test.ts#active seller receives %s payment"
    security:
      status: partial
      evidence:
        - "test/integration/functional/payment/blocked-seller.test.ts#blocked seller cannot receive %s payment"
    property:
      status: gap
      evidence: []
  gaps:
    - Repeat payment from order history after a bank decline
```

| Field | Rule |
| --- | --- |
| `claim` | The complete promise with its conditions and the state it covers |
| `scope` | Paths whose change can break it. Each pattern must match a file. |
| `enforcement` | `Type.method` that enforces it. The names must exist in the code. |
| `checks` | All three kinds, each with a status |
| `evidence` | `file#test name`, exactly as in the source |
| `gaps` | What is not tested or not decided |

| Status | Requires |
| --- | --- |
| `covered` | Tests that ran and passed; no known bypass |
| `partial` | At least one test and an entry in `gaps` |
| `gap` | Nothing yet |
| `n/a` | `reason` |

## For each feature

1. Run `touched` from [checks.md](checks.md) and read the entries it lists. Read the titles of the rest.
2. State which guarantees the feature affects before writing code.
3. Add a guarantee when the feature has a new harmful effect.
4. After the change update `scope`, `enforcement`, `evidence` and `gaps`.

If the code cannot keep a claim, report it. Do not narrow the claim, remove the entry, or delete, skip
or loosen a test named as evidence without the user's decision.
