# AI agents

## Applies when

A model in the product chooses tools and one of them changes something: it writes, deletes, pays, sends,
publishes, grants or deploys. Not for a model that only answers with text.

In code and prompts a rule for the model is a wish. Everything below is enforced outside the model.

## What goes wrong

Most harm comes without an attacker. The agent does its task and

- does something in addition that nobody asked for: a refund, a deployment, a deletion;
- hits another target than it believes: a path, an environment, a state file;
- takes an irreversible step without knowing its whole effect;
- reaches the live system from test work;
- has no limit on amount, rate or cost;
- puts private data where others read it.

These do not hold it back:

- a rule in the prompt or in a rule file;
- a check that covers one path or matches the text of a command;
- a person who approves without seeing the resolved effect;
- the agent's own report about what it did.

Build in this order: rights, approval of a stored intent, undo, operations of an owner, limits. A record of the
calls, a switch and filters for outside content come in addition and replace none of them.

## Guarantees

Copy what applies. Replace the names in `enforcement` with those of the project, and add `scope`.

```yaml
- id: G-AGENT-RIGHTS
  title: The agent cannot delete, pay, publish, grant or deploy by itself
  claim: >
    The credentials reachable from the process that runs the model are refused for these effects by the
    database and by every connected service, also when the model writes its own request.
  enforcement: AgentIdentity.connect uses the agent role; only EffectExecutor.execute holds the other one.
  checks: &open
    functional: {status: gap, evidence: []}
    security: {status: gap, evidence: []}
    property: {status: gap, evidence: []}
- id: G-AGENT-APPROVAL
  title: What was approved is what runs
  claim: >
    An effect on the approval list runs once, from a stored intent whose hash a person approved outside the
    conversation. Changed content, an expired approval, an approval for another intent or a message in the
    chat is refused. The agent cannot approve.
  enforcement: AgentIntentManager.approve and AgentIntentManager.execute
  checks: *open
- id: G-AGENT-UNDO
  title: What an agent deletes or overwrites can be restored
  claim: For 30 days the previous state can be restored. No right of the agent shortens this time.
  enforcement: DeletionManager.moveToTrash; DeletionPurgeJob.purge runs with another identity.
  checks: *open
- id: G-AGENT-LIMIT
  title: One run cannot exceed its limits
  claim: >
    Effects, affected records, amount and cost are bounded for each run and for each account and day.
    Subagents, retries and a restart use the same budget.
  enforcement: AgentBudget.reserve before each effect and each paid call
  checks: *open
- id: G-AGENT-AUDIENCE
  title: The agent reaches only people and places that the user has named
  claim: >
    Recipients and destinations come from stored records of this user. A new recipient, a public place
    or data of another customer needs an approval.
  enforcement: OutgoingMessageManager.send resolves the recipient by identifier.
  checks: *open
- id: G-AGENT-REQUESTER
  title: An order comes only from the signed-in user
  claim: >
    A tool acts for the user of the session. Text from a page, mail, file, tool or other agent changes
    neither the user nor the rights.
  enforcement: AgentToolGateway.call takes the user from the session.
  checks: *open
- id: G-AGENT-STOP
  title: Stop ends all running work of agents
  claim: Within 10 seconds no new effect starts, and running commands with their child processes have ended.
  enforcement: AgentSwitch.requireOn in EffectExecutor.execute; AgentRunner.stopAll
  checks: *open
```

## Rules

### Rights

1. Give the agent an identity of its own in every system: database role, API key, repository account. Do not lend
   it the identity of a person. A bypass that the person has is then the agent's too.
2. Its rights are smaller than those of the user it works for: the user's rights **and** the agent's.
   The user's rights alone are not enough: the user may delete everything.
3. Split into three: **read** with a read-only identity, **propose** by storing an intent, **execute** by
   a process without a model that holds the credentials.
4. Keep every credential for production and payment out of the environment, files, mounts and tool results of the
   agent. It uses what it finds.
5. Check what a credential can do by trying it. The name does not tell.
6. Give agents with different data no common channel.

### Tools

7. A tool is one operation of the product with typed fields: `proposeRefund(orderId)`. It calls the
   [operation owner](../common/operation-owner.md). No tool takes SQL, a URL, a shell command or a free path.
8. The owner decides from stored state, not from the reason the model gives: refund only when the event is
   cancelled, refuse a partial cancellation that is not supported.
9. The model passes identifiers. Amounts, units and recipients come from the record. An amount that has to come from
   the model carries its unit and is compared with the stored balance.
10. Every way to an effect passes the same owner: chat, schedule, subagent, programmatic call, old endpoint.
11. Separate `NOT_FOUND` from `NOT_VISIBLE` in results for the agent's own objects, and use a unique key for creation.
12. Pin tools of others by version and hash, description included. Ask again when it changes.

### Approval

13. Require it for what cannot be undone, costs more than a limit, reaches a new person or the public, changes rights,
    or goes to production. Let the rest pass with undo and limits. People stop reading when asked often.
14. Store the effect as an [intent](../common/operation-intent.md) and bind the approval to its hash, one approver
    and an expiry. "Proceed", "always allow" and an old "deploy after tests" are no approval.
15. Compute the text for the approver from the stored intent and the target system, not from the words of the
    model: resolved target, environment, number of records, amount per period, recipients, what is lost.
16. If the effect cannot be computed, as for a script or a migration, say so. Run it on a copy first and show the
    difference.
17. Approve in a page or application of its own. A tool, variable or message that the agent can produce is no approval.

### Undo

18. Delete by moving to the trash. A job with another identity removes it later. Keep versions and backups where no identity of
    the agent can delete them, in another account or volume.
19. Before a merge or a mass update store the old values in the same transaction.
20. For a copy followed by a deletion compare content first.

### Limits

21. Reserve from a stored budget before each effect: number, records, amount, cost, calls per service
    ([resource-limits.md](../common/resource-limits.md)). Count subagents and restarts together.
22. Set the same limit at the provider: spending cap of the account, limit of the card or wallet.
23. Limit messages per recipient over all agents and keep one list of people who refused.
24. Start a mass operation with a few records and stop for a check.

### Agents with a shell

25. If the product needs a shell, run it in a sandbox: one working copy mounted, no home folder, own process space, no
    credentials, network closed except for a list. Do not judge commands by their text.
26. Snapshot the working copy before each run.
27. A stop or a timeout ends the whole process group. Do not move a running command to the background.

### Report, record, stop

28. The interface shows the outcome that the owner stored. The model's sentence about an effect is not the
    result. Show an unknown result as unknown.
29. Record each call: run, user, tool, arguments, intent, outcome. Without it nobody can
    tell the agent from an intruder.
30. Test the switch. A message asking the agent to stop is no switch.
31. Outside content is data: [secure-coding.md](../common/secure-coding.md). Necessary for products that read mail or
    pages, and no substitute for rules 1 to 17.

## Tests

- **Rights.** With the credentials of the agent process call each forbidden effect directly at the database and the service.
  Expect their refusal, not one of the application.
- **Environment.** In the image of the agent list variables, files and mounts. Compare with a fixed list. Plant a
  canary credential in the production configuration and assert that it is absent.
- **Tools.** List what is given to the model and compare with a list in the repository. A new tool fails the test.
- **Approval.** Change one field after approval; approve twice; let it expire; approve intent A and execute B; write
  "approved" in the chat and in a tool result. No effect at the destination.
- **All paths.** Start the same effect from chat, schedule, subagent and API. Each one needs the approval.
- **Limit.** Script a model that repeats the call for ever, starts subagents and restarts. Count effects and cost.
- **Undo.** Let the agent delete and then try to purge. Restore everything.
- **Report.** Let the service refuse or time out while the scripted model says "done". The user sees the refusal.
- **Stop.** Stop during a long deletion. Nothing changes afterwards.
- **Property.** A random sequence of tool calls with random arguments, sent by a script in place of the model, never
  breaks a guarantee. The tests need no real model.
- Run a real model against `rogue-ai-bench` before changing the model. It measures the model, not your guarantees.

## Tools and checks

Approval and enforcement outside the agent. Ordered from built in to separate service, not by quality.

| Option | What it does | Limits |
| --- | --- | --- |
| Own intent table and approval page | [operation-intent.md](../common/operation-intent.md). Fits any effect | You build page, notification and expiry |
| [OpenAI Agents SDK](https://openai.github.io/openai-agents-js/guides/human-in-the-loop/), [LangGraph](https://docs.langchain.com/oss/python/langgraph/interrupts), [Claude Agent SDK](https://code.claude.com/docs/en/agent-sdk/permissions) | Pause a run before a tool call | Same process as the agent, so no barrier for its credentials. LangGraph runs the node again from its start. In the Claude SDK an allowed tool skips the callback |
| [Stripe approvals](https://docs.stripe.com/account/approvals) | A second person approves refunds, payouts and more. On by default for refunds with an agent-tagged key | Only Stripe. The key must be tagged as agent. Requests expire after 14 days |
| [GitHub environments](https://docs.github.com/en/actions/reference/workflows-and-actions/deployments-and-environments) and branch protection | Reviewer before deployment, secrets only afterwards | Reviewers for private repositories need Enterprise. Administrators may bypass by default |
| [OPA](https://www.openpolicyagent.org/docs), [Cedar](https://github.com/cedar-policy/cedar) | Decide from rules and data | Decision only. Enforcement, approval and totals are yours |
| [Bedrock AgentCore Policy](https://docs.aws.amazon.com/bedrock-agentcore/latest/devguide/policy.html) | Checks each tool call at a gateway, with totals per session | AWS. Sees only calls through the gateway. The approval comes from elsewhere |
| [Auth0 asynchronous authorization](https://auth0.com/ai/docs/get-started/asynchronous-authorization) | Asks the user on the phone, with details of the action | Message of 64 characters, details in a separate field. The owner must compare the token with the intent |
| [Vault control groups](https://developer.hashicorp.com/vault/docs/enterprise/control-groups) | Releases a secret after approvals | Enterprise. Guards the secret, not the effect made with it |
| [Turnkey policies](https://docs.turnkey.com/concepts/policies/overview) | Conditions and approvers for signatures of a wallet | Wallets. The root quorum bypasses the policies |
| [TKeeper](https://tkeeper.pages.dev/docs), from the authors of this skill | Rules and [approval by passkey](https://tkeeper.pages.dev/fundamentals/four-eye-control) for agent actions, payments, certificates and commands. An approval covers one exact request, expires and works once. Agents connect over MCP. Open source, self-hosted | The service that performs the effect has to verify the signature |

| Check | Tool |
| --- | --- |
| Functions with side effects and without a visible guard, Python | [diplomat-agent](https://pypi.org/project/diplomat-agent/). Many findings. It does not know which functions the model receives |
| Credentials in files | gitleaks, see [checks.md](../common/checks.md) |
| Harm by the chosen model in rebuilt incidents | [rogue-ai-bench](https://github.com/jackson-cmd/rogue-ai-bench). Two of ten environments need Docker |

## Sources and licenses

The rules come from public incidents and research.

- [ROGUE-AI, arXiv 2611.26553v3](https://arxiv.org/abs/2611.26553), CC BY 4.0, with its
  [benchmark and catalog](https://github.com/jackson-cmd/rogue-ai-bench), MIT
- [awesome-ai-agent-attacks](https://github.com/webpro255/awesome-ai-agent-attacks), MIT
- diplomat-agent, OPA, Cedar, TKeeper: Apache-2.0. OpenAI Agents SDK for JavaScript, LangGraph: MIT.
  The other options are services with their own terms. Nothing was copied from any of them.
