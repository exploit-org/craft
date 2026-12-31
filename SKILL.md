---
name: craft
description: Build software with a clear structure, one owner for each important operation, a registry of security guarantees, functional, security and property tests, Testcontainers environments and a build that fails on a bypass. Use when starting a product or service, adding a feature, refactoring, or setting up tests, build, CI/CD or dependencies, and whenever the repository has a GUARANTEES.yaml. TypeScript, Python, Go, Java, Kotlin. Not for a throwaway script or a cosmetic change.
---

# Craft

Follow the user's task and project rules. Read the relevant repository
guidance and source before making changes.

## How much of it

| Project or change | Use |
| --- | --- |
| No network entrance, no data of other people, nothing important to protect: a small tool, a game, a prototype | The language file: Structure, Code, Tests. **No owner, registry, containers or `AGENTS.md`.** |
| A library | The language file, [resource-limits.md](references/common/resource-limits.md), and [secure-coding.md](references/common/secure-coding.md) for input it reads |
| A service or an application with accounts, money, shared data or paid resources | Everything below |
| A small change in such a project | `touched`, the owner if the operation has one, tests, `check` |

## Read in this order

1. **What is the application?** Use the table in
   [project-structure.md](references/common/project-structure.md). It decides which roles, entrances and
   protections exist at all.
2. **Which language do the changed files have?** Open the file of each language you change, and no other:
   [Java](references/language/java.md) · [Kotlin](references/language/kotlin.md) ·
   [Python](references/language/python.md) · [TypeScript](references/language/typescript.md) ·
   [Go](references/language/go.md). When you change dependencies, bundling or packaging of code for the browser,
   add [browser-frontend.md](references/language/browser-frontend.md).
3. **Does the product belong to a domain below?** Open its guide before the design. It has ready guarantees,
   rules and tests from real failures in that field.

   | The product | Domain guide |
   | --- | --- |
   | A model calls tools that change something | [ai-agents.md](references/domain/ai-agents.md) |
   | The browser or a mobile application reaches Postgres itself, as with Supabase | [saas-supabase.md](references/domain/saas-supabase.md) |
   | Smart contracts, or software that holds keys, signs, pays out or follows a chain | [crypto.md](references/domain/crypto.md), for contracts [contract-rules.md](references/domain/crypto/contract-rules.md), for payouts [transaction-intents.md](references/domain/crypto/transaction-intents.md) |

   Several can apply. If none does, continue without one.
4. **What is the task?** Open the common guides from the table below.

`common/` says what must hold everywhere, `language/` how this language does it, `domain/` what goes wrong in
this field. Do not carry a form from one language into another.

When instructions disagree: the user, then the meaning of the product, then the conventions of the project, then
the domain guide, then the language file, then the common guide. The rules and checklists on this page rank as
a common guide. Read only the section you need.

| Task | Common guide | Section of the language file |
| --- | --- | --- |
| Start a project, add or move files | [project-structure.md](references/common/project-structure.md) | Structure |
| Operation that moves money, deletes, grants, sends or spends | [operation-owner.md](references/common/operation-owner.md) | Operation owner |
| The same, when it must not happen twice or can lose its answer | [operation-intent.md](references/common/operation-intent.md) | Operation owner |
| New feature, new promise, the registry | [guarantees.md](references/common/guarantees.md) | Tests |
| The build says `CALLED PAST THE OWNER` or `NOBODY CAN TELL` | [operation-owner.md](references/common/operation-owner.md), last section | |
| Refactor, or write a larger piece of code | [code-quality.md](references/common/code-quality.md) | Code |
| Design of a service, access, audit | [security-architecture.md](references/common/security-architecture.md) | Security |
| Uploads, archives, parsing, timeouts, queues, paid calls | [resource-limits.md](references/common/resource-limits.md) | Security |
| Input, sessions, authorization, files, webhooks, updates, cryptography | [secure-coding.md](references/common/secure-coding.md) | Security |
| Unit, functional, security, property, fuzz and load tests | [testing.md](references/common/testing.md) | Tests |
| Testcontainers | [integration-test-environment.md](references/common/integration-test-environment.md) | Integration tests |
| Owner and registry check in the build | [checks.md](references/common/checks.md) | Build |
| Add or update a dependency, versions, release gate | [build-and-dependencies.md](references/common/build-and-dependencies.md) | Dependencies |
| CI, images, secrets, migrations, rollback | [delivery.md](references/common/delivery.md) | Build |
| Documentation, OpenAPI | [documentation.md](references/common/documentation.md) | |
| Plan the work, explain the result | [knowledge-transfer.md](references/common/knowledge-transfer.md) | |

## Core rules

0. **Meaning comes before rules.** A library has no controller, a command-line tool has no session. When a
   rule contradicts the meaning of the product, follow the meaning and say so.
1. Roles are folders, use cases are subfolders: [project-structure.md](references/common/project-structure.md).
2. `Controller -> Operation Owner -> Executing Service`. Only the owner calls the executor:
   [operation-owner.md](references/common/operation-owner.md).
3. A high-risk effect is stored as an intent before it happens, and repeating it changes nothing:
   [operation-intent.md](references/common/operation-intent.md).
4. A call past the owner does not build: [checks.md](references/common/checks.md).
5. Every promise is in `GUARANTEES.yaml` with its enforcement and tests:
   [guarantees.md](references/common/guarantees.md).
6. Every guarantee states its functional, security and property tests, or the gap: [testing.md](references/common/testing.md).
7. Every network endpoint requires authentication unless it is listed as public.
8. Every external input has a bound on size, count, time and cost.

## New project

1. Ask what the product does, for whom, and what must never happen. Propose the guarantees, starting from those of
   the domain guide.
2. Choose the roles by the kind of application and create the structure for the language.
3. Install the checks and connect them to the build before the first feature.
4. Set up types, lint and format with warnings as errors.
5. If the application uses a database, a queue or another service, set up Testcontainers with a readiness test: [integration-test-environment.md](references/common/integration-test-environment.md).
6. For a network service add deny-by-default authentication and the test over all endpoints.
7. Add the central error mapper, configuration, audit and request identifiers.
8. Add `check` and the pipeline: [delivery.md](references/common/delivery.md).
9. Write `AGENTS.md` from the [template](assets/AGENTS.md.template). Keep the lines that apply. For Claude Code add `CLAUDE.md` with
   `@AGENTS.md`.

Finish each step with a passing build. The tools named in the language file are defaults: a project that has chosen others,
or none, keeps its choice, and the report says which check is missing.

## Existing project

1. List operations that move money, delete, grant access, change accounts, send or spend, with all their callers.
2. Give an operation its owner before adding a caller. Mark the protected method.
3. Record existing guarantees and gaps. Do not restructure unrelated code.

## Feature

1. Run `touched`. State the affected guarantees and new ones.
2. Trace the current code and its callers. Reuse the owner, validators, clients and helpers that exist.
3. Plan goals with an observable outcome: [knowledge-transfer.md](references/common/knowledge-transfer.md).
4. If the operation is important, implement it through its owner, with refusal, failure and unknown result.
   Otherwise add no owner.
5. Write the tests. Prove that each security test detects the violation.
6. Run `check`.
7. Update `GUARANTEES.yaml`, `openapi.yaml` and `docs/`.
8. Report: behavior, affected guarantees with their evidence, untested parts, where to look when it fails.

## Requires the user's decision

- a second owner for an operation that has one, or removing an owner mark;
- adding a public endpoint;
- narrowing a claim or removing an entry;
- deleting, skipping or loosening a test named as evidence;
- disabling a check or removing it from the build;
- a new dependency with access to secrets, the network or the build.

Without an answer keep the guarantee and report what is blocked.
