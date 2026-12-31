# Project structure

Study the hierarchy before adding a type or moving behavior: modules, package
roles, use cases and the closest existing analogue.

## Meaning before rules

Determine what the application is before choosing its roles. The folder names below describe roles that
occur in many applications. They are not a list to fill.

| Application | Entrance | Usually absent |
| --- | --- | --- |
| HTTP or RPC service | `controller` | |
| Command-line tool | `command` | `controller`, `model/api`, sessions, `openapi.yaml` |
| Library, SDK | The public types of the package. Keep them compatible, hide the rest, take limits and a logger from the caller. | `controller`, `config` from the environment, `main`, logging setup, registry unless it promises security |
| Worker, queue consumer, scheduler | `component` or `job` | `controller` |
| Bot, integration | `handler` for events of the platform | `controller`, `model/api/outgoing` |
| Desktop, mobile | `screen` with its state holder | `controller`, `repository` for remote data |
| Browser frontend | `page`, `widget` | `controller`, `repository` |
| Data or model pipeline | `stage` | `controller`, sessions |
| Game, simulation, firmware | The names of its domain: `scene`, `system`, `driver` | Most of the roles below |

- Do not create a controller where nothing sends a request. Do not create a service that only forwards.
- Take names from the domain and the framework when they say more than a general role.
- `Controller -> Operation Owner -> Executing Service` means `entrance -> owner -> executor`. A command, a job
  or an event handler is an entrance too.
- Apply authentication, sessions and OpenAPI only where a caller must be identified over a network.
- When a rule of this skill contradicts the meaning of the product, follow the meaning. State which rule
  you left out and why.

## Roles

Each role is a folder. Inside a role, group files by use case.
Use singular names.

| Folder | Responsibility |
| --- | --- |
| `controller` | Receives HTTP or RPC requests. Reads input, identifies the caller, calls one operation owner, maps the result. |
| `service` | Operation owners and the services they execute. |
| `model` | Domain models. Requests in `model/api/incoming`, responses in `model/api/outgoing`, shared API types in `model/api`. |
| `repository` | Reads and writes stored data. |
| `api` | Clients of external APIs. |
| `constant` | Limits, algorithm names, protocol values, compiled patterns, `ErrorCode`. |
| `exception` | Application errors. |
| `config` | Configuration and its types. |
| `factory` | Creation and wiring of objects. |
| `annotation` | Marks such as `RestrictedResource`. |
| `component` | Autonomous parts: error mappers, background jobs, queue consumers, middleware. |
| `util` | Helpers without domain rules. |

- Create only the roles the application uses. Add another logical role when needed.
- Do not place a model next to a service for convenience.
- Do not place a domain rule in `util`. It belongs to the operation owner.
- Do not return a stored record as a response. Map it to a type in `model/api/outgoing`.
- Keep the entry point in the root of the source tree, above all roles.
- Apply the same placement to tests.
- Preserve established module boundaries during local changes.

## Module boundaries

Start with one deployable application with these roles. Extract a module or a service only for
independent deployment, scaling, team ownership or failure isolation.

Enforce the boundary with the mechanism of the language. Calls of protected operations are checked in the
build: [operation-owner.md](operation-owner.md).

The language file shows the tree with its naming and test locations.
