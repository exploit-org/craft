# Build and dependencies

## Supply chain risk

Dependencies belong to the attack surface of the application and build.
Use local code for simple operations the project or standard library can handle. Search the project and standard library first. Do not add
a dependency for a few simple operations. Check local implementations against
the same guarantees as other code.

Cryptographic primitives, protocols and complex security mechanisms are not
simple helper operations. Use the appropriate established libraries and checks.

Before adding a dependency, examine its purpose, direct and transitive
dependencies, runtime compatibility and version alignment. Include build
plugins, generators, annotation processors and native artifacts in that review.
Connect the modules the task needs.

Compilation does not establish runtime compatibility. Inspect the resolved
graph and packaged artifacts for conflicting classes, embedded dependencies,
providers, service metadata and native libraries.

## Version consistency

Do not permit version conflicts. Align direct and transitive dependencies
for each runtime through the project's alignment mechanism, constraints and locks.
Do not pin a local module version around the family's alignment mechanism.

Review why the resolver selected each version, then check API and ABI compatibility. Find the conflict's source
and compatible versions before applying exclusions, forcing versions or deleting
classes.

The distribution must not contain accidental copies of several versions
of one library. Inspect the packaged artifact, including embedded copies that
are absent from the resolved graph.
Check related modules and selected runtime providers together.

Check for duplicate entries, stale copies and native library conflicts. Include these checks in the gate
and in artifact preparation.

## Supply chain controls

| Control | Requirement |
| --- | --- |
| Lock | The build installs exactly the locked versions and fails when the lock is stale |
| Integrity | Hashes of every package are verified |
| Install scripts | Off. Packages that need one are listed with the reason. |
| Cooldown | Versions younger than seven days are not installed, except for security fixes |
| Families | Modules of one library family have one aligned version |

The settings are in the language file.

- Verify that a package exists, has the intended name and is maintained before adding it. Coding agents
  invent plausible names, and attackers register them.
- Commit the lockfile. A build that changes it fails.
- Pin the versions of the runtime, the package manager and the build tool.
- Update dependencies weekly in one pull request. Fix an exposed vulnerability immediately.
- Use one registry. Reserve internal package names or scopes there.

## One gate

Provide one command that determines release readiness: `check`. It aggregates checks
and fails when a required stage fails. Publication and deployment are separate
actions with their own authorization.

Include the applicable product checks:

- `verify-security` before compilation and the registry with test results after the tests:
  [checks.md](checks.md).
- Unit tests of every module, including test helpers.
- Executable documentation, examples and generated-contract checks.
- Vale across maintained Markdown and OpenAPI consistency for web applications.
- Packaged-runtime checks and isolation from test bypasses, development
  authentication, failure injection and time overrides.
- Current test artifacts and images.
- Functional integration tests through real system interfaces.
- Frontend dependency checks, isolated production build, runtime restrictions
  and deployment-package tests.

Run load tests separately and use their results to check guarantees under load.

A run excluding required tasks is not a complete gate. Distinguish success,
failure, skipped work and environment blockers. Do not weaken checks to make
the gate pass.

See [checks.md](checks.md) for the owner check, [delivery.md](delivery.md) for the pipeline and [documentation.md](documentation.md) for prose and OpenAPI.
