# Resource limits

Apply to every input from outside, every call to another system and every paid resource. A library takes the
bounds as parameters with safe defaults.

## Time and unfinished work

Share one operation deadline across all stages, including retries and nested calls. Keep connection,
read and wait timeouts within that deadline. Measure durations with a
monotonic clock.

Account for DNS, TLS, connection setup, queuing, body reads, decoding and
cleanup. A caller receiving a timeout and background work ending are separate
properties. Check what cancellation actually stops, including native calls
and work that ignores interruption.

Limit paid resources per account and for the whole product: model calls, SMS, email.
Limit authentication, recovery and code entry per account and per source address.

Bound workers, outstanding requests, queued work, calls and body sizes.
Keep those bounds after a waiter times out or cancels. Do not create a new
unbounded executor or thread for each stalled call. Capacity exhaustion
must produce a controlled failure and preserve the security decision.

Make capacity checks and admission atomic with competing submitters. Count
running and queued work separately. Cancellation of a wait must not erase
the accounting for work that remains. Release resources and counters correctly
on success, failure, cancellation and shutdown, without releasing twice.

Test repeated timeouts against a blocked dependency, limits on workers and
queue capacity, absence of late effects from expired work, and recovery once
the dependency is released. For process-wide behavior such as a resolver
provider, use a separate test process with an outer deadline and cleanup.

For incoming streams, account for slow senders, total duration, read cost and
actual cancellation/connection closure. A delayed timer must not allow an
expired result to be accepted: check the deadline at the acceptance point.
Late data cannot revive an expired operation.

## Decoding and materialization

Bound wire input, decoded shape, intermediate memory and computational work
separately. A compact valid input can expand into many objects. A late
evaluator limit does not bound the parser, mapper or allocator before it.

- Check depth, node count, fields, text/binary lengths, collections, nested
  programs and expansion between representations.
- Check sums and products without overflow. Reserve capacity before allocating
  arrays/maps/lists, copying data or performing expensive classification.
- Carry one aggregate budget through the operation. Do not reset it for each
  item, wrapper, nested mapper or representation change.
- Count repeated references each time they expand into new work or copies.
  Global identity deduplication can hide that cost.
- Reject cycles and excessive depth with a controlled error. Passing a budget
  object to arbitrary code does not interrupt that code or charge its work.
- Cover wire and in-memory inputs, direct public helpers, builders,
  typed/generic APIs, encodings, batch and nested forms.
- Check both forged lengths and expansion of valid structures in the
  selected parser version.
- Preserve exact numbers, order, wire tags, null/empty distinctions, canonical
  forms and observable fields. Charge the data actually materialized; a small
  summary is not equivalent to expanding the full source object.

A regression case should be compact, valid and within the wire-size limit
while exceeding conversion cost. Use a sentinel or inaccessible tail to prove
rejection before the expensive stage. Include a neighboring representation,
cumulative cost across items, an ordinary accepted input and correct work
after rejection.
