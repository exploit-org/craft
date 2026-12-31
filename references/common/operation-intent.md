# Operation intent

An intent is the stored decision to perform one effect, with an identity, before the effect happens.
Repeating a request, a job or a message finds the same intent and does not repeat the effect.

## When

Use an intent for an operation that moves money or assets, sends something out, grants access, deletes shared
data, calls a paid service, or changes two systems. Do not use it for reads, for a write to one row that is
the same when repeated, or for local tools.

## Life of an intent

```text
create ──> admitted ──> executing ──> done
   │                        │   └────> refused      the resource is released
   └──> refused             └────────> unknown ──> reconcile ──> done | refused
```

1. **Create.** The entrance passes what the caller wants. The owner checks it and stores the intent with
   everything the effect needs: actor, target, amount, recipient, expiry. The content never changes afterwards.
2. **Reserve** the resource in the same transaction: the order, the balance, the seat, the quota.
3. **Take.** One worker moves it from `admitted` to `executing` with a conditional update.
4. **Execute** exactly the stored content. The executor accepts an intent and nothing else.
5. **Finish** in one transaction: outcome, audit entry, release after a refusal.
6. **Reconcile** what stays in `executing`: ask the other system by the identity of the intent. Never execute
   again because an answer is missing.

The owner performs every step. The executor is protected as in [operation-owner.md](operation-owner.md).
`reservePayment`, `chargePayment` and `finishPayment` in the language files are steps 2, 4 and 5.

### When the effect is in the same database

If the whole effect is a change in the database that also stores the key, one transaction replaces the states: insert
the key, make the change, store the outcome, commit. A crash leaves nothing behind, and there is no unknown result.
Use the full life only for an effect outside this database.

## Identity

| Source | Use when | Rule |
| --- | --- | --- |
| Key from the client | The client can repeat a request after a lost answer | Unique per actor and operation. Created before the first attempt, reused for each repetition. |
| Natural key | The product allows one effect per thing: one payment per order, one invitation per address | A unique constraint on that thing |
| Hash of the content | The effect is a message that can be computed in advance: a signature, a transaction, a file | Hash the canonical form, including the domain, the version and a nonce |
| Identifier of the event | A webhook or a queue message starts it | The identifier of the sender, unique per sender |

- Store a hash of the content next to a key from the client. The same key with other content is an error,
  `INTENT_MISMATCH`. Do not return the old result for it.
- Two equal intents can be meant: paying the same person the same amount twice. A hash of the content alone
  would merge them. Include a nonce or the key of the client.
- Pass the identity to the other system as its idempotency key. Check how long it remembers it. After that
  time ask for the state before sending again.
- Keep intents at least as long as a repetition is possible: retries, queue redelivery, restored backups.
- Return the stored outcome for a repetition, including a refusal, after checking that the caller may see it.

```sql
CREATE TABLE operation_intent (
    id           uuid        PRIMARY KEY,
    actor_id     uuid        NOT NULL,
    operation    text        NOT NULL,
    request_key  text        NOT NULL,
    content_hash text        NOT NULL,
    content      jsonb       NOT NULL,
    state        text        NOT NULL DEFAULT 'admitted'
                 CHECK (state IN ('admitted', 'executing', 'done', 'refused')),
    outcome      jsonb,
    expires_at   timestamptz NOT NULL,
    executing_at timestamptz,
    UNIQUE (actor_id, operation, request_key)
);
```

```sql
-- create: no row returned means that the intent exists. Read it and compare content_hash.
INSERT INTO operation_intent (id, actor_id, operation, request_key, content_hash, content, expires_at)
VALUES ($1, $2, $3, $4, $5, $6, $7)
ON CONFLICT (actor_id, operation, request_key) DO NOTHING
RETURNING id;

-- take: no row returned means that somebody else has it, or that it has expired.
UPDATE operation_intent SET state = 'executing', executing_at = now()
WHERE id = $1 AND state = 'admitted' AND expires_at > now()
RETURNING content;

-- finish: no row returned means that it was finished already.
UPDATE operation_intent SET state = $2, outcome = $3
WHERE id = $1 AND state = 'executing'
RETURNING id;
```

`unknown` is not stored: it is an intent that is `executing` for longer than the deadline.

## Messages computed in advance

When the effect is a signed message or a transaction, compute its identity before the irreversible step.

1. Build the canonical message from the intent and compute its signing hash. Store it.
2. Approve and sign this hash. What was approved is then what is signed.
3. Compute the transaction identifier after signing, where it depends on the signature. Store it **before**
   sending.
4. Before each send look the identifier up. Present and confirmed: finish. Absent: send the same bytes again.
   Do not build a new transaction for the same intent.
5. Reserve the nonce or the inputs for the intent. A replacement with another fee has another identifier but uses
   the same nonce or inputs: store it as another attempt of the same intent.
6. Count an effect as done after the required confirmations, and handle a reorganization.
7. Let the receiving side refuse a repetition as well: a used intent hash, a nonce, an expiry.

What identifies a transaction on each network: [transaction-intents.md](../domain/crypto/transaction-intents.md).

## Approval

When a person or another system approves, bind the approval to the hash of the intent, the approver and an
expiry. Show what will happen from the stored content, not from the request. A changed content is another
intent and needs a new approval. Approval does not replace the checks: check the state again when the
intent is taken, because the recipient may have been blocked in between.

## Guarantees

- Repeating a request, a message or a job performs the effect once.
- Two parallel requests with one key perform the effect once.
- One key with different content is refused.
- What was approved is what is executed.
- An intent without an answer is not executed again and does not stay unresolved without an alert.
- An expired intent is not executed.

## Tests

- Send the same request twice, one after another and in parallel. Count effects at the destination.
- Stop the process after each step and start it again. The effect happened at most once, and the intent ends.
- Let the other system perform the effect and lose the answer. Reconciliation finishes without a second one.
- Reuse a key with another amount. Change the content after approval. Both are refused.
- Block the recipient between approval and execution.
- Property: any sequence of repetitions, crashes and lost answers gives at most one effect for each intent.
