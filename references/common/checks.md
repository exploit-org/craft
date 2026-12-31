# Checks

## Install

Copy `scripts/` of this skill without `test/` and `node_modules/` to `tools/craft/` in the
project and commit it. Install with `npm ci --ignore-scripts --prefix tools/craft`.
The checks run on Node.js 22 or later, whatever language the project uses.

## Commands

| Command | Checks | When |
| --- | --- | --- |
| `check .` | Calls past an operation owner. Unknown callers. Owners that do not exist. Registry entries without tests, with disabled tests, with a scope that matches nothing, or naming code that does not exist. | **Every build, before compilation** |
| `check . --results <folder>` | The same, and that every test named as evidence ran, passed, was not skipped and is newer than the code | After the tests |
| `map .` | Nothing. Draws each owner with its entrances, protected methods and guarantees. | To understand a project, and in the report to the user |
| `touched . --since main` | Lists the guarantees that a change can break | Before and after a feature |

Run them as `node tools/craft/bin/craft.js <command>`. Exit code 1 reports a
violation. Exit code 2 reports that the check could not run. Both stop the build.

## Connect to the build

The check runs before compilation and is part of the ordinary build command. The language file has the
template.

Build the image with the same command, so that a Dockerfile cannot bypass the check. Do not call the
compiler or the packager directly in CI, in a Dockerfile or in instructions.

## Test results

`--results` takes a file or a folder with JUnit files (`.xml`) and TAP output (`.tap`), for tests in the database for
example. Put the results of all suites into one folder.

## Several languages in one repository

Install the checks once in the root and keep one `GUARANTEES.yaml` there. The build of each part runs
`check` on the root. One command in the root runs the gate of every part.

## Further checks

Run these in the same `check` command.

| Check | Tool |
| --- | --- |
| Secrets in files and history | gitleaks |
| Known vulnerabilities in dependencies | osv-scanner |
| GitHub Actions workflows | zizmor |
| Module boundaries | See the language file |
| Comparison of secrets | Search for ordinary comparison near `token`, `signature`, `hash`, `secret` |
| Test detects the violation | [testing.md](testing.md), manual until a script exists |
