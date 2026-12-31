# Crypto

## Applies when

| Part of the product | Read |
| --- | --- |
| Smart contracts, programs or modules that you write | [contract-rules.md](crypto/contract-rules.md). Written for Solidity; on other chains the situations are the same and the code differs |
| Software that holds keys, sends transactions, credits deposits, follows a chain or asks a user to sign | Rules S1 to S21 and [transaction-intents.md](crypto/transaction-intents.md) |

Not for a product that takes crypto through a payment provider and never holds a key.

## What goes wrong

Contracts, the most frequent first:

- anyone can call a function, a callback or an initializer that moves funds or changes settings;
- the contract's own accounting: state not updated, wrong formula, solvency not checked, a reward claimed twice;
- a value taken from a price, balance or rate that one transaction can move;
- a token that changes the balance of its own liquidity pair;
- an external call before the state is final;
- an amount, account, market or list from the caller that is not checked;
- a call whose target or data the caller chooses, in a contract that holds approvals;
- a share price moved by a donation or in an empty market, and rounding in favor of the user.

Bridges fail seldom and lose the most: a message or a proof that is not fully verified.

Software around contracts, the largest losses first:

- **the signing path signs an operation that nobody checked independently, without any stolen key;**
- a key is stolen, or one key is enough;
- a weak key, or a repeated or biased signature nonce;
- a service trusts an event, a message or the answer of one node;
- a page, domain, dependency or release channel is replaced.

An audit covers only its scope, and most attacked projects with an audit were attacked outside it. List what was
not audited: deployment, roles, off-chain services, upgrades, integrations added later.

## Guarantees

Copy what applies and add `scope`. In contracts name the function as `Vault.withdraw`: the registry check looks
it up in Solidity, Vyper, Rust, Move and Cairo by name only.

```yaml
- id: G-WITHDRAWAL-ONCE
  title: One withdrawal leaves once
  claim: >
    For one withdrawal at most one transaction becomes final. This holds for parallel requests, a timeout,
    a node that does not know the transaction, a fee replacement, an expiry and a restart at any point.
  enforcement: WithdrawalManager.withdraw stores the intent; WithdrawalManager.settle allows the next attempt.
  checks: &open
    functional: {status: gap, evidence: []}
    security: {status: gap, evidence: []}
    property: {status: gap, evidence: []}
- id: G-SIGNER-POLICY
  title: The signer signs only what it can derive from an approved intent
  claim: >
    A caller with full control of the application servers cannot obtain a signature for another recipient, asset,
    contract, function or transaction type, nor for more than the limit of the hour.
  enforcement: SigningPolicy.sign verifies the approval and builds the transaction itself from the intent id.
  checks: *open
- id: G-DEPOSIT-REAL
  title: Only a final transfer to our address is credited, once
  claim: >
    An event of another contract, a failed transaction, a changed amount, a repeated event and a removed block
    credit nothing.
  enforcement: DepositManager.credit
  checks: *open
- id: G-ENTRYPOINTS
  title: Every state-changing function is protected or listed as public
  claim: A function, callback or initializer that is neither restricted nor on the list of public functions does not merge.
  enforcement: The access test of the contracts compares the compiled functions with the list.
  checks: *open
- id: G-SOLVENT
  title: The contract can pay everyone
  claim: >
    After any sequence of calls, donations and price moves the assets cover the liabilities, and nobody
    takes out more than they put in plus what they earned.
  enforcement: The accounting library is the only code that changes shares, debt and reserves.
  checks: *open
- id: G-ADMIN-DELAY
  title: One person cannot change code, roles or limits at once
  claim: >
    An upgrade, a role, a minter, an oracle, a limit or a bridge verifier changes only with several independent
    keys and after a delay in which users can leave. Pausing needs no delay.
  enforcement: Every privileged role on the chain belongs to the timelock.
  checks: *open
```

## Rules

### Contracts

Open [contract-rules.md](crypto/contract-rules.md), find what you are writing in its first table, and follow those rules. Each says
what was exploited, what to do and how to test it. Read the rules for your part, not all of them.

Do these for every contract:

- List every external function, callback and initializer. Each checks the caller or is on the list of public functions.
- Write the solvency or conservation invariant before the first function.
- Privileged roles belong to a timelock behind a multisig. One key cannot upgrade, mint or change a limit.

### Signing and keys

The signer is the executor of the operation. It must be safe when the server that calls it belongs to the attacker.

| | Rule |
| --- | --- |
| S1 | The signer is a separate service with its own machine account, store and release. It offers `sign(intentId)`, and no function that signs bytes, a hash or a finished transaction. A request from the job server or the risk control is not proof of anything. |
| S2 | The signer verifies the approval of the intent against a key that the application servers do not hold: the passkey of the user, the device of an approver, a separate risk service. Then it builds the transaction itself and refuses every type, contract, function and recipient outside its list. EIP-7702 authorizations, `delegatecall`, approvals and changes of owner are never on the list of a hot wallet. |
| S3 | A transaction that another service built is decoded, instruction by instruction, and compared with the intent. One instruction too many means refusal. |
| S4 | The signer counts amount and fee for each operation, asset and hour in its own store and stops at the limit. |
| S5 | One switch stops every signing path within a minute, and somebody has used it in an exercise. It is pulled automatically when the balances on the chain and in the books differ, or when code or a delegation appears at an own address. Signatures that are already out go on working: revoke them. |
| S6 | People approve on a device that shows recipient, amount and function, or compare the hash with one from another program on another machine. They compare the whole address. The page and the simulation on the machine that built the transaction are no evidence. A signature that "failed" is not repeated before the cause is known. |
| S7 | One key cannot upgrade, mint, grant a role, change a limit, an oracle or the trusted contract on another chain. A multisig with a delay does. The delay also covers roles and is not taken out for a migration. |
| S8 | A signed transaction that was not sent is still valid: with a durable nonce for months. List them, and advance the nonces whenever signers or threshold change. |
| S9 | The keys of one threshold lie with different people, machines and operators. Count machines, and count backups: complete sets were found in the backup of one laptop and behind one development account. How to sign with several machines: [MPC](crypto/transaction-intents.md#sign-with-several-machines-mpc). |
| S10 | A contract does not trust a valid signature without limits: minted amount against collateral, price against the last price, time of the report neither old nor in the future, outflow in a day. |
| S11 | A right ends with its purpose: the deployer, a temporary permission of a partner, an unused minter, a published test account on an access list, a deposit address of an old key. Compare the rights on the chain with the list every day. |
| S12 | Keys come from the random generator of the system or the hardware. When it is missing, the program stops; it never falls back. No vanity tool. Test in the release build which generator runs. |
| S13 | Sign only through an established library. The nonce comes from the secret key **and** the message (RFC 6979, RFC 8032, BIP 340), never from public data, a counter or a plain random call. In threshold signing the protocol makes a fresh nonce for each session: never make it deterministic there, and never reuse it. Verify each signature before it is sent, and alarm when a nonce value occurs twice. A key that signed with a bad nonce is public: move the funds, an update does not help. |
| S14 | Key shares live in a process that parses no message from outside. A new member of a signing group takes part after a delay, not for a minimum stake at once. |

### Reading a chain and other parties

| | Rule |
| --- | --- |
| S15 | An event counts only after all of this is checked: the contract or program that emitted it, the type or discriminator, success of the transaction, and the amount that arrived in the transfer. Not `msg.value` of the outer call, not a number in the message, not an inner instruction that only looks like an event. |
| S16 | Credit once per chain, transaction and log position. Wait until undoing the blocks costs more than the deposit is worth, before it can leave in another coin. A removed block takes the credit back. |
| S17 | Two independent sources must agree, or nothing is signed. When one of them fails, the service stops; it does not go on with the rest. Compare inside the signer: monitoring can be given other answers than the signer. |
| S18 | A message of a peer changes nothing before its key is checked against the one agreed at the start. Every value the other side proposes, such as a fee, has a range. Zero and negative are outside. |

### Paying out

| | Rule |
| --- | --- |
| S19 | Reserve the balance atomically before the payout. The worker that sends checks it again and stops the account when it is negative. |
| S20 | An amount carries its unit and has an upper bound, the network fee too. The sum of all credits is never above what the company holds: check it before the credit becomes visible. An unusual amount waits for a second person. |
| S21 | Everything that moves value out counts as a withdrawal: a transfer into a pool, a trade against a chosen partner, a new address. A key without the right to withdraw can do none of it. The owner of the operation checks the second factor, not the page. |

Order of a payout and what identifies it on each chain: [transaction-intents.md](crypto/transaction-intents.md).

### Page and release

- The page that asks for a signature loads no script from another origin and no version that can change; every file has a
  fixed hash. It names contract and function, and never asks for an unlimited approval.
- Lock the domain at the registry, not only at the registrar: a forged document was enough. Watch records and served files from outside.
- Publishing a package, extension or app needs two people and a hardware key. A session token, a store key in CI or the
  account of a former employee must not be enough.

## Tests

| Kind | Contracts | Software |
| --- | --- | --- |
| Functional | Each operation on a fork with the real tokens and feeds | Pay out on a local chain; replace the fee; let the transaction expire |
| Security | Call each function on the entry point list as a stranger. Call each callback directly. Donate, then deposit first. Replay on another chain id. Move the pool price inside the transaction. | Ask the signer for another recipient, type, contract and an amount above the limit. Send an event from a foreign contract, a reverted deposit, a removed block. |
| Property | Stateful invariants: assets cover liabilities; no profit from a round trip; the share price does not fall; a stranger never gains | Stop the process after **every** step of the payout and start it again. Assert on the chain: at most one final payment. |

- Invariant tests need handlers with several actors, donation, time and price moves. Check that calls do not
  mostly revert: a campaign that reverts everywhere proves nothing.
- Give the fuzzer the attack. Break the rule in the code and see the invariant fail.
- Fork tests pin the block. Test an upgrade against the deployed state, not a fresh deployment.

## Tools and checks

| Tool | Catches | Does not |
| --- | --- | --- |
| Slither: `slither . --fail-medium`, printers `entry-points` and `vars-and-auth` | Reentrancy, unprotected upgrade, arbitrary `from`, `encodePacked` collision, `msg.value` in a loop; lists the entry points | Decide whether an open function should be open |
| `slither-check-upgradeability`, OpenZeppelin Foundry Upgrades | Storage layout, initializers | Values after the upgrade |
| Semgrep with the [Decurity rules](https://github.com/Decurity/semgrep-smart-contracts) | Spot price, open callbacks, open setters, arbitrary call. **License CC BY-NC-SA: clear commercial use first.** | Anything across several functions |
| Foundry invariants, Echidna, Medusa, with [crytic/properties](https://github.com/crytic/properties) for ERC-20, 721, 4626 | Accounting, rounding, donation, solvency | Properties that nobody wrote |
| Halmos, Echidna in verification mode | All inputs of small arithmetic functions | Long sequences |

Choose one fuzzer and run it in the build with a time limit, longer at night. Aderyn is retired: do not add it.
In the ordinary build: compile, Slither, unit and invariant tests. Before a release: fork tests, and the rights on the
chain against the list.

### Two checks with these tools

**The rights on the chain are the ones you meant.** A fork test before each release and every day:

```solidity
function test_RightsMatchTheList() public {
    vm.createSelectFork(vm.envString("RPC_URL"));

    assertEq(vault.owner(), address(timelock));
    assertEq(timelock.getMinDelay(), 2 days);
    assertEq(safe.getThreshold(), 3);
    assertTrue(vault.hasRole(UPGRADER_ROLE, address(timelock)));
    assertFalse(vault.hasRole(UPGRADER_ROLE, DEPLOYER));
}
```

Name every contract, every privileged role and the deployer. Read the full list of holders from the role events
when a contract is added.

**No function opens unnoticed.** Commit the output of `slither . --print entry-points` as `entry-points.txt`. The build
prints it again and fails on a difference. A new line needs a restriction or the user's decision.

## Sources and licenses

The rules come from public incidents, their exploit code and audit reports. Only facts are used, no text.
[DeFiHackLabs](https://github.com/SunWeb3Sec/DeFiHackLabs), Apache-2.0; [ack3](https://doi.org/10.5281/zenodo.21906487), CC BY 4.0;
[Trail of Bits](https://github.com/trailofbits/publications), CC BY-SA 4.0; [Web3Bugs](https://github.com/ZhangZhuoSJTU/Web3Bugs), MIT;
[OWASP Smart Contract Top 10](https://scs.owasp.org/sctop10/), CC BY 4.0. Public reports without a license were counted only.
[TKeeper](https://github.com/tkeeper-org/tkeeper), Apache-2.0, is our own.
