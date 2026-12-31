# Integration-test environment

Use Testcontainers. Both suites, `functional` and `load`, use one environment described by one
[docker-compose.yml](../../assets/integration-tests/docker-compose.yml.template). Apply the rules in
[testing.md](testing.md). The language file has the templates that start it.

## Rules

- Start the environment once per suite. Stop it and remove its volumes at the end, also after a failure.
- Wait for the readiness endpoint over HTTP with a startup timeout. Do not wait with a fixed delay.
- Read host and port from Testcontainers. Do not publish fixed host ports.
- Pin image versions. Use the application image built from the current code.
- Fail when the container runtime is unavailable. Do not skip.
- Isolate scenarios by creating a new tenant or account in each. Do not depend on their order.
- For one dependency only, such as a repository test, start that container alone.

## Parameters

| Parameter | Value |
| --- | --- |
| `@APPLICATION_IMAGE@` | Current application image |
| `@APPLICATION_PORT@` | Application port inside its container |
| `@HEALTH_PATH@` | Actual HTTP readiness endpoint |

## macOS Colima

Use Colima's Docker runtime and installed Docker Compose V2. Start the
`default` profile with its gRPC port forwarder:

```shell
colima start --runtime docker --port-forwarder grpc
docker compose version
```

[Colima](https://github.com/abiosoft/colima/blob/main/cmd/start.go) provides
the `--port-forwarder` option. Check `colima status --json` before the
tests. The status check has a timeout and fails when the runtime
is unavailable. Set these variables for the test process:

| Setting | Value |
| --- | --- |
| `DOCKER_HOST` | `unix://` plus `COLIMA_SOCKET_ENV`, otherwise the user's `.colima/default/docker.sock` |
| `TESTCONTAINERS_DOCKER_SOCKET_OVERRIDE` | `/var/run/docker.sock` inside the VM |
| `TESTCONTAINERS_HOST_OVERRIDE` | Existing environment value, otherwise `127.0.0.1` for forwarded ports |

For another Colima profile, align the socket, status check and reachable host.
Keep setup in the shared harness so both suites use the same environment.
On Linux, retain the CI/runtime Docker settings.

Load and race scenarios introduce parallel requests inside their own test.
Do not turn an unavailable container runtime into a successful skipped suite.
Rebuild images after changing code, dependencies or Dockerfiles.
