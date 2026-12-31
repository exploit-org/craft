# Documentation

## Content and location

Write for the person building, integrating or using the product.
Include the contracts, behavior, parameters, commands, conditions, error
handling and constraints they need. Include code details when
they help the reader perform that work.

Keep conversation history, drafting notes, commentary about the writing and unrelated internal
details out of documentation. Do not add unnecessary warnings unless the
user asks for them. State facts and required operating conditions directly,
without filler or repetition.

Put maintained documentation under root `docs/`, divided into sections by
reader task and subject. Choose sections the product needs; do not create
empty sections or duplicate descriptions in several documents.

## Update at the end

After checking the final behavior, update the
documentation to match the final state. Check examples, commands, settings,
messages and error codes. Remove unsupported behavior and claims the
code does not establish. Then run documentation checks.

## OpenAPI

Web applications need `openapi.yaml` at the project root. Generate it from
current contracts when the framework supports generation. Otherwise create
and maintain the specification manually.

Describe actual endpoints, request and response schemas, constraints,
authentication and error contracts. Do not invent operations or guarantees
to fill a template. Update the specification at the end of changes, validate
it and check consistency with the code.

## Vale

Use Vale on all maintained Markdown, including `docs/` and root documents.
Exclude third-party dependency trees and generated artifacts. Do not limit
the check to changed files.

Use Vale when the product publishes documentation. Copy the [configuration](../../assets/documentation/.vale.ini.template) to the
project root as `.vale.ini`, and the
[vocabulary](../../assets/documentation/styles/config/vocabularies/Project/accept.txt)
to `styles/config/vocabularies/Project/accept.txt`. Add real project terms
to the vocabulary, not misspellings intended to hide findings.

The configuration loads `Vale`, [ai-tells](https://vale.sh/explorer/ai-tells)
and [Google](https://vale.sh/explorer/google). Vale and language rules check
spelling; `ai-tells` checks formulaic wording, commentary about the writing and other prose that
needs editing. Use suitable dictionaries and rules for the documentation's
language while retaining spelling and style checks.

Rule packages are pinned to release URLs. Install them in a separate
controlled step with `vale sync`. Review rule and vocabulary changes as
dependency changes. Use matching Vale and rule versions locally and in CI.

`MinAlertLevel = warning` displays warnings and errors. Error findings make
Vale return a nonzero exit code; the display threshold does not make
warnings blocking. Review and fix valid findings. Configuration and startup
failures are failed checks. Do not use `--no-exit` to bypass a gate.

## Check

Include the documentation check in the gate. Check all maintained Markdown, links, executable examples and
OpenAPI. Install rule packages before the check. Vale checks prose, not the correctness of an API or code.
