# Security Architecture

## Establish guarantees

Identify the product's assets, trusted actors, entry points and permitted
actions. For each operation, state who may access the asset, under which
conditions and with which effects. Use security and abuser stories to define
testable guarantees. State the expected and forbidden effects under each
condition, along with the resource bound.

Trace the complete execution path for each guarantee:

1. Enumerate entrances and representations: HTTP, SDK, background work,
   internal calls, public mappers/decoders, builders, wire input and in-memory
   objects.
2. Split the path into preparation, parsing, conversion, dependency work,
   network/storage calls, background tasks and cleanup. Find work performed
   before and after the apparent check.
3. Determine what the caller controls and the work, memory, time, threads,
   connections and queue capacity each stage can consume. Count intermediate
   representations and the total operation cost.
4. Enforce the bound before the dangerous action. Identify the budget owner,
   resource lifetime, overload behavior and release conditions. Check alternative
   paths for bypasses.
5. Inspect the API and resolved dependency version. A field named `timeout`,
   a `Budget` parameter or an access annotation is not evidence that the
   relevant work is controlled.
6. Test the guarantee through observable behavior: rejection, absence of the
   forbidden effect, bounded cost and correct subsequent work. Link this
   evidence to the guarantee matrix.

Distinguish application enforcement, dependency behavior and environment
conditions. Each part needs an actual mechanism: code, checked configuration
or a required environment control. Support safe environment configuration
rather than obstructing it.

## Design principles

Apply each principle through a mechanism. A principle without one is a gap in the registry.

| Principle | Required mechanism |
| --- | --- |
| Least privilege | The application's database account reads and writes rows; schema changes run under a separate account. Each external key has only the scope it needs. Each module reads only its own data. Analytics receives anonymized data. |
| No trust by network location | Every service call authenticates the caller and authorizes the action on the resource, also inside the private network. Workload identities are short-lived and rotate. |
| Secure by default | Every endpoint requires authentication. Public endpoints are listed explicitly in one place. A new installation is safe without extra configuration. |
| Fail securely | When a dependency cannot give a reliable authorization decision, deny. Reject or roll back into a known state. |
| Defense in depth | A bypass of one check still meets another: authentication at the entrance, admission in the owner, constraints in the database. |
| Open design | Security does not depend on hidden URLs, identifiers or algorithms. |
| Simplicity | One deployable application with explicit modules until isolation, scaling or ownership justifies a separate service. |
| Small attack surface | No unused endpoint, debug handler, admin console or open port in production. |
| Assume compromise | For each component state what an attacker reaches after taking it over. Reduce that before adding detection. |
| Redundancy | No single instance, key, update channel or person whose loss stops the critical operation. |

## Audit and events

Write an audit entry for each important operation in the transaction of the operation: actor, action,
target, time, result. Write refused attempts outside the rolled-back transaction. The application can
append and read audit entries, not change them.

Record security events: successful and failed authentication, changes of access rights, creation and
revocation of keys, refused access, exceeded limits.

Send errors and security events to a central, access-controlled system with alerting. Every log entry of
a request carries the request identifier. Never log passwords, tokens, keys, card data or complete
request bodies.

## Access and effects

The operation owner validates input, checks rights and admits an important
operation. Protect the action through every entrance, including background
and internal calls. The executor must not expose another entrance that skips
admission.

Use language visibility, contracts and architecture checks to restrict access.
When ownership is expressed through annotations or declarations, provide an
effective build-time or runtime check for them.

Do not perform forbidden effects before admission. Preserve atomicity,
context binding and replay protection across retries, competing requests and
state changes between checking and execution. Identity, action, arguments,
operation identifier and hash must refer to the authorized operation.
Validation and execution must use consistent data; later mutation or
conversion must not substitute a different authorized action.

Defaults and configuration must be safe and usable. Configuration loading,
secrets, trust stores, proxies and egress controls must support the secure
mechanisms of the environment. Do not bypass them by disabling TLS,
hostname verification or access control.

When access is revoked, end everything issued earlier: sessions, refresh tokens, API keys, open
connections, pending invitations and scheduled work of that actor.

Handle errors in one central mapper. Return errors as `{ "code": "NAME", "details": "safe message" }`.
Keep codes in `ErrorCode` under `constant`. Classify an error by its cause
and the operation contract: a parser exception may represent bad input or
an internal fault depending on the source. Do not expose stack traces,
secrets or internal details in the response. Map unknown errors to `INTERNAL_ERROR` with the request
identifier, and log the cause.

Bounds on time, size and cost: [resource-limits.md](resource-limits.md).

## Check the complete claim

For each guarantee, record its path, enforcement point, assumptions, test and
observed result. Different properties require different evidence:

| Guarantee                                           | Mechanism                                     | Observable evidence                                |
|-----------------------------------------------------|-----------------------------------------------|----------------------------------------------------|
| An action requires permission                       | Operation-owner admission and closed bypasses | All entrances reject and the effect does not occur |
| A stalled dependency cannot exhaust the application | Deadline and separate worker/queue bounds     | Repeated stalls, bounded cost and recovery         |
| A decoder rejects before expansion                  | Shared budget before allocation/traversal     | Compact valid input and an unreached sentinel      |
| Expired results cannot be accepted                  | Deadline check at acceptance                  | Delayed timer, late result and no admission        |
| Packaging preserves the selected runtime            | Version alignment and artifact checks         | Duplicate or substituted classes are detected      |

After finding a missing bound, inspect other entrances, representations and
mechanisms with the same cause. Improve the enforcement approach and add a
regression test for the concrete case. Improve performance while retaining
or strengthening these guarantees.

See [testing.md](testing.md) for coverage and reports, and
[build-and-dependencies.md](build-and-dependencies.md) for dependency and
artifact checks.
