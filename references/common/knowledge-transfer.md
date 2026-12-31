# Goals and understanding the code

Code written by an agent still needs a human who can change it and diagnose
failures. Completing a task includes transferring that understanding.

## Plan coherent goals

Before editing code, divide substantial work into goals with an observable
outcome. State the behavior, relevant guarantees, dependencies and checks
that will establish completion. Use one goal for a small change.

Use the host goal mechanism when available and authorized by the user's
request or invocation of this workflow. Respect its lifecycle and active-goal
limits. When it supports one active goal, put dependent steps in its plan
and finish goals in order. On hosts without a goal tool, record the plan in
the project's permitted workspace.

A goal should deliver a coherent piece of behavior that can be checked and
explained. Do not split work into isolated file edits that leave a broken
flow. Update the plan when evidence changes the work.

## Explain each completed goal

Use plain, friendly language at the user's technical level. Match the user's
language and degree of formality. Focus on what the user needs to maintain
and debug the result.

Explain the material parts of the result:

- What the system now does and why the change was needed.
- How the system handles a request, from its entry point and access checks
  through execution, state changes and response.
- Which mechanisms enforce the guarantees, where they act and which checks
  exercised them. State any assumptions the guarantee depends on.
- Where to investigate failures. Connect a recognizable symptom
  to the responsible class/module, useful diagnostic signal and regression test.
- Any remaining debt or unchecked condition that affects use or maintenance.

Give the user a symptom and a place to start. If the request times out before
connecting, point to the code that resolves the address and manages the
deadline. If a valid-looking payload is rejected, point to the decoder and
its limits. If permission is denied before state changes, point to the
operation owner's checks. Use the project's actual files and diagnostics.

For a small change, a few sentences can cover this. For a larger flow, use
a compact sequence or symptom-to-owner table when it makes navigation easier.
Explain how the parts connect rather than listing changed files alone.

Do not require a comprehension quiz or a new approval after each explanation.
Give the user enough context to ask a useful follow-up and continue authorized
work. A goal is complete after its outcome, checks and explanation are complete.

## Keep useful knowledge with the product

At the end, update the relevant `docs/` sections with durable contracts,
flow and troubleshooting information. Use repository-relative links in
maintained documentation. Keep conversation history, drafting notes and
temporary execution reports out of product documentation.

Generated reports belong in build directories or ignored `reports/`, never
as loose files in the repository root. Reuse an existing guarantee matrix
or maintenance document rather than creating duplicate ledgers.

If a deliberate shortcut leaves debt, state its concrete limit, consequence
and the condition that would require revisiting it. Do not hide missing
validation or a broken guarantee behind a debt label.
