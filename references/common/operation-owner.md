# Operation owner

`Controller -> Operation Owner -> Executing Service`

The controller stands for any entrance: a command, a job, an event handler, a public method of a library.

## Rules

Ordinary operations, such as editing the own profile, listing own records, saving a local file or changing a
setting, need no owner. Write them as the language and the application suggest.

1. Every important operation has one owner. Important: moves money, deletes or overwrites shared data,
   grants or revokes access, changes an account, sends something out, spends a paid resource.
2. The owner validates input, checks rights, checks the current state, then calls the executor.
3. Only the owner calls the executor.
4. All entrances call the owner: HTTP, background jobs, queues, webhooks, admin tools, CLI, SDK, server
   actions, migrations that change data.
5. The controller makes no permission decision. The executor makes no permission decision.
6. Different conditions for another caller are a second method of the same owner. Do not add a second
   owner. Do not add a flag such as `skipChecks`.
7. Name the owner after the domain and the operation: `PaymentManager.pay`. Do not add an `Owner` suffix.
8. The protected method can be a method of a repository: the one that debits, deletes or grants. Do not add a service that
   only forwards to it.
9. Give the protected method a name that occurs nowhere else: `chargePayment`, not `send`.

## Order inside the owner

1. Load the target by identifier **and** caller: `orders.requirePayable(user.id, orderId)`.
2. Load every value used in a decision from its store. Do not use copies kept in other records.
3. Check rights for this action on this target.
4. Check the state of everything involved: the target, the recipient, the tenant.
5. Reserve atomically: a conditional update or a unique constraint. Zero changed rows means refusal. For a
   high-risk effect store an intent: [operation-intent.md](operation-intent.md).
6. Execute with the objects that were checked. Do not reload them by another key.
7. Finish in one transaction: the result, the audit entry, and the release of the reservation after a
   definite refusal, so that the user can try again.
8. When the executor fails without an answer, the result is unknown. Keep the reservation. A job asks the
   other system and finishes through the owner. Do not treat a timeout as a refusal.

The language file shows a complete owner.

## Mark the protected method

Mark the method on the interface when there is one. The mark covers every implementation.

The form of the mark is in the language file: an annotation, a decorator, a documentation tag or a
directive. In every language the comment `owner: PaymentManager` directly above the method works as well.

When two packages have a type of that name, write the folder in front in the text forms: `payment.Manager`.

## The build fails on a bypass

Install the check as [checks.md](checks.md) describes and connect it to the **build**, before
compilation. A project with a bypass does not build locally, in the image or in CI.

This is what to do when the build reports a line:

| Result | Meaning | Action |
| --- | --- | --- |
| `CALLED PAST THE OWNER` | A class other than the owner calls the method | Call the owner |
| `NOBODY CAN TELL` | The receiver has no known type, or the method is taken as a value or by name | Give the variable a type, or give the method a unique name |

A subclass of the owner, a neighbour in the same folder and a test helper in production code are not
the owner.

If a match is something else, write the reason above the line:
`// not PaymentService.chargePayment: charges the battery of a device`. This does not silence a proven
bypass.

**Do not add an owner, remove a mark or change the check to make the build pass.** Only the user
decides that.
