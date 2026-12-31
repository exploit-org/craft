# Testing

## Derive tests from guarantees

Unit-test every mechanism that can affect application correctness, including
simple underlying operations. A passing high-level scenario does not replace
checking the guarantees of its parts. Apply this to test infrastructure too.

Derive cases from the mechanism's contract, invariants and misuse paths.
For each guarantee, specify valid behavior, rejection conditions and effects
that must not occur on rejection. Assume the service will be attacked.
Cover applicable permission bypasses, alternate entrances, context substitution,
boundaries, replay, races and dependency failures.

Check observable behavior and invariants. Use independent vectors or an
independent oracle for cryptographic formats; an encoder and decoder sharing
the same bug do not establish correctness together. Test affected consumers
when a shared contract changes. State whether a check used a mock, a real
service, a browser or physical hardware.

Record concrete tests in `GUARANTEES.yaml`: [guarantees.md](guarantees.md). Distinguish a test existing
from a successful run. Record skipped checks and checks that did not run.

## Three kinds for each guarantee

| Kind | Proves | Assert |
| --- | --- | --- |
| Functional | The permitted operation works for every supported variant | The effect occurred exactly once |
| Security | The forbidden effect did not occur | The refusal code **and** the absence of the effect at its destination: no request at the gateway, no debit, no row, no message |
| Property / fuzzing | The guarantee holds for sequences and inputs nobody listed | An invariant after every step, compared with a simple model in the test |

Security cases for each guarantee, where applicable:

- another user, another tenant, no authentication, a lower role;
- every entrance that reaches the operation;
- the state changed between creation and use: blocked, removed, expired, already paid;
- the same request twice, and two requests in parallel;
- a dependency that fails before, during and after the effect, and one that never answers;
- changed identifiers, amounts and fields that the client must not control;
- values at a limit, one above it, and many parts that are each below it.

Create the state before the change: place the order, then block the seller. Otherwise an earlier check
refuses and the tested one never runs. Assert the exact error code.

Property tests: generate sequences of actions with their arguments, run them against the system and the
model, and compare. Fuzz every parser, decoder and importer with random and damaged input under a time
and memory bound. Turn each minimal failing case into a named regression test.

## Where a guarantee is tested

| Test | Runs against | Covers |
| --- | --- | --- |
| Unit | Stubs, no containers | Decisions of the owner, calculations, parsers, bounds |
| Functional integration | The application with real database and queue, recording stubs outside | Every guarantee that depends on a constraint, a lock, several entrances, parallel requests or an external effect |

Name the functional test as evidence when both exist.

## Prove that a test detects the violation

For each security test: remove the enforcing check from the owner, run the test, confirm that it fails,
restore the check. When several layers keep one guarantee, such as a check in the owner and a constraint in
the database, remove them together, and name in `enforcement` which one decides. A test that stays green without all of
them is not evidence. Report the result for each guarantee.

## Test types

- Unit tests check individual mechanisms and their guarantees.
- Functional integration tests check the system under real conditions,
  including component interactions and observable results through its APIs.
- Load integration tests check behavior under load. Check functional and
  security guarantees as well as latency and throughput.

Integration tests have two types: `functional` and `load`. Build the environment
with Testcontainers. Use Testcontainers with Docker Compose for a topology of
related services. Define readiness and manage startup, failure and shutdown.
Rules for the environment: [integration-test-environment.md](integration-test-environment.md).

- Run the real database, queue and cache in containers, in the version used in production. Do not replace
  them with an in-memory implementation: constraints, locks and isolation are part of the guarantees.
- Run the application from its release image.
- Replace external systems with a recording stub that can delay, fail and lose an answer. Assert what it
  received.
- Test every endpoint without authentication. Take the list from the framework and compare it with the
  list of public endpoints. A new endpoint is then covered automatically.

## Machine independence and reports

Keep tests independent of files on a developer's machine, including
other checkouts, downloaded fixtures and personal keys or certificates. Store fixtures as project resources or generate them in
temporary directories of the test framework. Pass build artifact paths
from the build system. A clean checkout and CI must have all required inputs.

The launch harness supplies the Docker or Colima connection settings.

Write results in the JUnit format for the registry check:
[checks.md](checks.md). Put generated test and coverage reports in build directories. Do not create loose reports in the repository root.
If top-level placement is needed, use `reports/` and include `/reports/`
in the root `.gitignore` by default. Use the
[ignore fragment](../../assets/integration-tests/.gitignore.fragment).

## Time

Account for deadline boundaries and clock differences between processes,
containers and the host. Fix a clock in the test environment when needed.
Clock injection in production is prohibited; test control must not become
a production time-override mechanism.

Use a clock consistent with the application when checking container deadlines.
Do not substitute host time for container time. Bound waits and measure
durations with a monotonic clock. A failed clock read must not silently switch
to another environment's clock.

Keep test clock readers with the test fixtures. Unit-test changing time,
malformed responses, read failures and bounded deadline waits. Test helpers
must not override the production application's clock.

## Layout

Tests mirror the roles and use cases of the code. Integration tests are separate, with one shared
environment for both suites.

```text
<unit tests>          mirror the code, at the place the language prescribes
fixture               shared builders, clients and stubs
integration/
  docker/             docker-compose.yml
  environment/        start, readiness, stop
  functional/         by use case
  load/
```

The language file has the exact locations.

## Execution

The infrastructure owns environment lifecycle; scenarios use prepared clients
and fixtures. Isolate mutable state between scenarios. Run the
files of one suite sequentially when they share a mutable environment.
Exercise concurrent requests explicitly inside race and load scenarios.

Run against the current artifact. Rebuild ready-made images after changing
code, dependencies or Dockerfiles. Make build dependencies explicit. A cached
result is not evidence of a fresh system execution.

The commands are in the language file. Run load with k6 or the tool of the language against the same
environment.

Use the target project's tasks. Keep test bypasses, failure injection and time control in the test modules.

For load tests, define volume and concurrency, separate warmup, check
unexpected failures and latency bounds, and retain product guarantees.
Choose conditions and limits from product requirements and describe the
measurement environment.
