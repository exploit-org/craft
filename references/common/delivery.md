# CI and CD

## Pipeline

| Stage | Runs | On failure |
| --- | --- | --- |
| Local build | `verify-security`, types, lint, compilation | Does not build |
| Pull request | `check`: build, unit, property, functional tests, registry with results, secrets, dependencies, image build | No merge |
| Main | Build one image tagged with the commit, sign it, deploy to staging, smoke test | Stop |
| Release | Promote the same image to production, smoke test | Roll back |
| Nightly | Load tests, long property and fuzz runs, known vulnerabilities, restore test of a backup | Issue |

- CI calls the project's own command and adds no checks of its own.
- Do not rebuild for production. Promote the tested artifact.
- Keep the pull request stage under ten minutes. Move longer runs to the nightly stage.

## Workflow rules

- Require a pull request and a green `check` for `main`. Apply this to administrators and agents.
- Require a second reviewer for changes of `GUARANTEES.yaml`, owner marks, `tools/craft/`,
  public endpoints, workflows and migrations. Use `CODEOWNERS`.
- Set `permissions: contents: read` at the top of each workflow. Grant more per job.
- Pin every action to a commit hash.
- Do not run untrusted pull request code with secrets. Do not use `pull_request_target` for builds.
- Do not interpolate titles, branch names or comments into scripts. Pass them through `env`.
- Use OIDC for cloud access. Give production credentials to the deploy job only, behind an environment
  with approval.

## Image

- Multi-stage build. The runtime stage contains the application and its runtime dependencies only.
- Pin the base image by digest. Run as a non-root user with a read-only file system.
- Exclude `.env`, tests, source maps, development tools and `.git`.
- Add a readiness endpoint that checks required dependencies and a liveness endpoint that does not.
- Produce an SBOM and provenance.

## Configuration and secrets

- Read configuration once at startup in `config`. Stop with the name of a missing or invalid value.
- Keep secrets in the secret store of the platform. Commit `.env.example` with names only.
- Use separate accounts and keys for development, staging and production.
- Rotate a leaked secret first. Then remove it from the history.
- Names with `NEXT_PUBLIC_` or `VITE_` are public.

## Database changes

- Run migrations as a separate step under a separate account.
- Keep the previous release compatible: add, write both, backfill, switch reads, remove in a later
  release.
- Set lock and statement timeouts. Create indexes concurrently.

## Rollback and recovery

- Roll back by deploying the previous image. Execute it once before launch and document the command.
- Back up the database continuously. Restore into an empty database before launch and every month.
- Define the acceptable data loss and recovery time with the user.

## Operation

- Alert on: failed critical operation, error rate, latency, queue depth, unfinished reservations, failed
  backup, cost of paid services.
- Attach the request identifier and the identifier of the target to every log entry.
- Provide an administrative action to disable a feature, a tenant and all sessions.
