# Code quality

## Read before changing

Read the target module's hierarchy, neighboring classes and closest analogue.
Follow the user's current code and refactors. Earlier agent-generated code
is not automatically a correct example.

Search configuration, literals and other non-code files as well.

Before adding a utility, validator, converter, codec or fixture, find the
existing code. Trace its callers, assumptions and error contract.
Reuse or extend the owner of the behavior.

Avoid repeated validation when a constructor, utility or called method already
enforces the same invariant on the same input with the required error contract.
Read its code before relying on that guarantee. New untrusted inputs
and separate protocol constraints still need their own checks.

## Responsibilities

Apply SOLID, KISS, YAGNI and DRY. Keep module boundaries and established roles.
Do not collect unrelated responsibilities in a helper or introduce a parallel
architecture for a local change.

Use `Controller -> Operation Owner -> Executing Service`. The controller
receives the request. The service responsible for the operation validates
input, checks rights and admission conditions, then calls the executor.
Important actions must not have a path that bypasses the operation owner:
[operation-owner.md](operation-owner.md).

Move shared mechanics needed by different namespaces to an appropriate utility.
Keep domain rules with their owner. Use a shared contract and separate types
for distinct variants when the task needs them. Do not grow one class
with optional fields and branches for unrelated modes of operation.

Place models in `model`, constants and compiled patterns in `constant`, with
use-case subpackages. Apply the same placement rules to tests. Compile regular
expressions once. Use RE2 or patterns without backtracking that can cause DoS.

Keep named limits, algorithms, protocol values and repeated fixed values in
their constants. Reuse standard APIs and existing project contracts. Add a
framework, interface or dependency only when the task requires it.

## Methods and formatting

- Give each method one responsibility. Split multi-stage work into named
  operations. Do not enforce an arbitrary line count or add trivial wrappers
  merely to make a method shorter.
- Separate validation, preparation, calculations, state changes and returns
  with blank lines. Group fields by purpose.
- Separate standalone control statements from adjacent code with blank lines.
  Treat linked branches such as `if/else` and `try/catch/finally` as one
  statement. The opening or closing brace of an enclosing block already
  marks a boundary.
- Use at most two conditions in one `if`. Split independent rejection reasons.
  Put calculations used by conditions into variables with descriptive names.
- Reduce nesting with early `return`, `throw` and `continue`. Present the main path in execution order.
- Use exhaustive matching over closed alternatives when the language has it.
- Name intermediate calculations. Avoid expressions containing several nested
  constructors, casts and repeated call chains.
- Move nontrivial inline functions into named ones.
- Create an interface for two or more implementations, or to replace an external system in tests.
- Pass dependencies through the constructor. Create and connect objects in `factory`.
- Wrap long signatures, arguments, builders, streams and collection literals
  by purpose. Put each entry of a large map on its own line. Close a multiline
  signature separately from its final parameter.
- Use a named set and membership check for fixed alternatives rather than
  a chain of string comparisons.
- Represent composite values with named fields rather than a positional list
  whose elements need explanation.
- Place caller-facing methods above private helpers. Use imports instead of
  fully qualified type names inside expressions when names do not conflict.

Code should make sense without explanatory comments. Keep comments for an
important assumption or a reason the code cannot show. Do not narrate the code
or turn comments into a backlog.

## Refactoring and final review

During refactoring, preserve evaluation order, short-circuit behavior, null
handling, numeric boundaries, collection order and mutability, limits,
exceptions and trust checks. Preserve error codes and meaning unless changing
diagnostics is part of the task.

Apply the Boy Scout rule: leave the touched code no dirtier. Improve the
relevant area without restructuring unrelated parts. Review the complete diff
for misplaced types, responsibility boundaries, long methods, repeated logic,
constants, imports and spacing.

Run the formatter and the linter of the project. Review grouping inside a
sequence of ordinary statements by purpose. When the checker flags a large
method or type, look for responsibilities that can move together.

Types, lint and format run in every build. Warnings fail it. A suppression needs a reason on the line:
it can also hide a caller from the owner check.
