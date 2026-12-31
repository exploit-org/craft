# Browser frontend

Apply these guarantees when changing frontend dependencies, bundlers,
environment configuration or packaging.

| Level | Applies to | Sections |
| --- | --- | --- |
| Base | Every product with a frontend | Dependencies before execution, Browser policy, Runtime package |
| High | Wallets, keys, payments or administration in the browser | All sections |

## Dependencies before execution

- Pin exact direct versions and a matching lockfile. Check manifest/lock
  consistency, integrity, approved registries and paths for every package,
  including transitive dependencies.
- Install without lifecycle scripts and retain this in package-manager
  configuration. For npm use `npm ci --ignore-scripts`. Separate registry
  access during installation from the offline isolated build.
- List owned vendored modules explicitly. Check their source, version and
  permitted links; reject arbitrary `file:`/git sources or a registry switch.
- Before importing third-party build tools, check the installed tree for
  unexpected packages, symlinks and altered `.bin` shims. Use trusted paths to invoke Node, the package manager and sandbox tools.
- Compare installed file bytes with reviewed hashes to catch changes
  that leave the lockfile intact. Include nested module
  resolution paths and executable shims.

Update approved hashes and permissions through a separate review. Normal
builds reject changes and preserve the accepted baseline. Do not automatically
replace the baseline to make a check pass.

## Build-process isolation

Use one protected build entry point. It prepares a temporary copy of required
inputs, verifies dependencies and runs build tools inside an OS sandbox.

- Source, dependencies and build inputs are read-only. Write access is limited
  to temporary storage and staged output.
- Install dependencies before entering the offline sandbox.
- Home directories, credentials, SSH/cloud settings, `.env` and files outside
  the declared input set are unavailable.
- Child processes receive an allowlisted environment and trusted Node/system
  executable paths. Do not inherit secrets, `NODE_OPTIONS`, preloads or
  replaceable executable paths.
- On macOS a deny-by-default `sandbox-exec` profile can enforce this. On Linux,
  use bubblewrap with network isolation and read-only mounts. Fail when the
  required sandbox is unavailable.

Probe the actual sandbox before loading build tools: private-canary reads,
input writes and network connections must fail. A connection timing out does
not establish that network access was denied.

Run type checking, unit tests, generated-contract checks and production
bundling inside the sandbox. Use a separate controlled stage for browser/server
checks. Make output available for distribution after every required check passes.

## Browser dependency permissions

The OS sandbox protects the build environment. Separately restrict the
capabilities of third-party browser code.

Build dependencies into compartments with an explicit permission policy,
such as LavaMoat with SES lockdown. Grant each package the APIs it needs.
Compare generated permissions with reviewed policy; a permission change must
stop the normal build. Generating a policy candidate is a separate review step.

Reject bypasses through direct `node_modules` inclusion in application or
worker chunks and external imports. Check imports at runtime, production bundle
contents, runtime versions and integrity. Keep development/showcase dependencies
and test bypasses out of distribution.

## Browser policy

Set production CSP and security headers according to application behavior.
Restrict network destinations. Workers without network needs must not make
requests or create nested workers. Recognize encoded worker asset URLs.

## Evidence

Extend the guarantee matrix with concrete scenarios:

| Guarantee | Check |
| --- | --- |
| Tampering is found before imports | Changed bytes with unchanged version/lock; extra package; symlink; replaced `.bin` |
| Build tools cannot read secrets or alter inputs | Canary probes inside the OS sandbox and environment checks |
| The build cannot use the network | A denied connection from the build worker |
| Expanded runtime permissions stop the build | Changed policy and an independent check of the accepted baseline |
| Bundling cannot bypass compartments | Direct dependency/worker import and external runtime import |
| Restrictions remain after page load | Activate a dependency probe in a real browser after initialization |
| Required behavior works under restrictions | Rendering, parsing and relevant auth flows under production CSP/lockdown |
| The runtime package contains approved files | Contents/hashes; no secrets, symlinks or development/test artifacts |

Browser probes should exercise applicable DOM, storage, network, WebSocket,
credentials, prototype mutation, constructor escape and privileged-import
restrictions. Verify the absence of a request at its destination, not just
an exception in the caller.

Build probes with the production policy and compartment mechanism. Checking
the CSP text or configuration alone does not establish browser behavior.

## Runtime package

Package an allowlist of regular files from verified output. Reject symlinks
and unexpected assets. Include license notices and a file-hash manifest such
as `SHA256SUMS`.

When a frontend server uses standard Node APIs, the runtime package should
start without installing `node_modules`. Third-party browser code remains
in verified compartment bundles. Test package startup and rejection of
requests for sources, secrets and development/test files.

Connect these checks to the gate. Record separate results for build
isolation, browser restrictions and packaging. Use reviewed dependencies as the baseline for hash checks.
