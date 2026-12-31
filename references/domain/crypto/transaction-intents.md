# Transaction intents

An intent is the stored decision to pay once. Transactions are attempts to carry it out. One intent can need several
attempts, and at most one of them may become final.

## Identity

Keep three identities. Do not use one for another.

| | Computed from | Protects against |
| --- | --- | --- |
| Intent id | Hash of operation (order or withdrawal number), chain, sender, recipient, asset, amount | The same withdrawal accepted twice |
| Slot | What the chain itself lets happen only once, see the next table | Two attempts that both become final |
| Attempt id | Hash of chain, sender and the unsigned transaction | A repeated request that signs something else |

One intent can use several slots, one after the other. One slot can have several attempts: the same payment with a higher fee. One attempt can
have several signatures, and each may have its own transaction id.

Two equal payments to the same person are legal. Without the operation number they get the same intent id and the second
is lost. Encode the fields with their lengths before hashing.

## What identifies an attempt

| Chain | Known before signing | Known after signing | Happens only once | Where it does not hold |
| --- | --- | --- | --- | --- |
| Ethereum and EVM | Signing hash: type, chain id, nonce, fees, recipient, value, data | Transaction hash. It covers the signature. | `(chain id, sender, nonce)` | The signing hash does not contain the sender. A replacement with another fee has the same nonce, another signing hash and another transaction hash. MPC and some HSM sign with a random nonce: signing the same payload twice gives two transaction hashes. |
| ERC-4337 account | `userOpHash`: operation without signature, EntryPoint, chain id | Hash of the outer transaction, chosen by the bundler | `(account, nonce with its key)` | The outer hash does not identify the payment. |
| Bitcoin, only SegWit inputs | Transaction id | Witness id | Each spent output | A fee replacement has another transaction id. |
| Bitcoin, a legacy input | Nothing reliable | Transaction id, and others can change it until it confirms | Each spent output | Search by spent output, not by transaction id. |
| Solana | Hash of the message | First signature. This is the transaction id. | The message, while its blockhash is valid: 150 blocks | A new blockhash makes a new payment that can run beside the old one. A transaction with a durable nonce **does not expire** until the nonce advances. MPC signs with a random nonce: the same message can get two transaction ids, and one of them runs. |
| TRON | Transaction id: SHA-256 of `raw_data` | Nothing new | The transaction id, until `expiration` | A new expiration or reference block makes a new payment that can run beside the old one. |

On an EVM chain the contract can do it for every case: a payout contract that stores the intent id and refuses it the
second time, or `transferWithAuthorization` of ERC-3009 with the intent id as nonce. Prefer it when the asset and the
cost of storage allow it.

## Order

1. In one transaction of the database: reserve the balance, store the intent. The intent id is unique.
2. Reserve the slot: the account nonce, the outputs, or the blockhash with its last valid block. One allocator for each
   sender. No other program sends from this account.
3. Build the transaction. **Store the unsigned bytes with the attempt id, then ask the signer.**
4. **Store the signed bytes and the transaction id, then send.**
5. After a timeout or a restart: with stored signed bytes send **the same bytes**. Without them ask the signer again for
   **the same unsigned bytes**. Do not build anew.
6. Look for the final transaction by its slot, and compare recipient, asset and amount with the intent. Its id may be one that you
   have never seen.
7. Finish when an attempt is final. Read whether it succeeded: a reverted EVM transaction has used the nonce and has
   paid nothing.

## Sign with several machines (MPC)

MPC protects the key. Each machine holds a share, `t` of `n` sign together, and the whole key exists nowhere. Whoever takes one
machine cannot sign and cannot move the money. Use it for every hot wallet.

Use [TKeeper](https://github.com/tkeeper-org/tkeeper), our open-source MPC signer: Apache-2.0, on your own machines.

| A payout needs | In TKeeper |
| --- | --- |
| A key that is never whole | Mode `threshold`, for example 2 of 3, key created with distributed generation. ECDSA by GG20, Ed25519 and Taproot by FROST |
| Bitcoin, EVM, TRON, Solana, XRP, Stellar | An [authority](https://github.com/tkeeper-org/tkeeper/blob/main/docs/digital-assets/README.md) for each. It decodes the transaction and refuses a contract or method that is not declared |
| Only what you allow | A policy attached to the key. Each signing machine evaluates it. Leave signing of raw bytes (`arbitrary`) off |
| Only payouts that exist, and a limit for the hour | The policy asks [your service](https://github.com/tkeeper-org/tkeeper/blob/main/docs/edict/policy-decision-points.md). No answer means no signature |
| A person for large amounts | [Approval](https://github.com/tkeeper-org/tkeeper/blob/main/docs/security-model/four-eye-control.md) by passkey or key, for one exact request, once |

Place the machines on different hosts with different administrators and backups.

A policy for USDC payouts. The last line ties the signature to the stored payout:

```edict
authority "payouts:evm/usdc" {
    intent = "evm.transaction"
    version = "1.0.0"

    config {
        chainId = 1
    }

    contract token: evm {
        address = "0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48"
        fn transfer(to: address, amount: uint256)
    }

    pdp payouts {
        endpoint = "https://payout-approval.internal.example/v1"
        request approved(sender: Text, nonce: Integer, recipient: Text, amount: Integer)
    }

    let hotWallet = "0x2222222222222222222222222222222222222222"

    policy "payout" {
        allow "approved-payout" when {
            transaction.value == 0
            token.transfer.amount > 0
            token.transfer.amount <= 5000000000
            transaction.gasLimit <= 100000
            transaction.maxFeePerGas != null
            transaction.maxFeePerGas <= 200000000000
            payouts.approved(hotWallet, transaction.nonce, token.transfer.to, token.transfer.amount)
        }
    }
}
```

`hotWallet` is the address of the key that this policy is attached to.

The service behind `approved` runs apart from the application servers:

- it finds the open slot by sender and nonce, and compares recipient and amount with the approved intent. A repeated request and a higher fee
  pass, a payout that was built anew does not;
- it counts the limit once for each intent: each signing machine asks separately;
- it changes nothing when `preview` is true, and verifies the signature of the machine that asks.

Then:

- `POST /v3/commands/compose` returns the signed transaction and its id. Store both, then send. For Bitcoin put the signature of each input
  into the transaction.
- Each signature is different. When the answer is lost, ask again for the same unsigned bytes, and look for the payment by slot.
- An approval by a person covers the exact bytes. On Solana use a durable nonce, on TRON a longer expiration, so that people have time.
  A higher fee needs a new approval.
- Before the start go through the [production checklist](https://github.com/tkeeper-org/tkeeper/blob/main/docs/deployment/production-checklist.md).

## When a new attempt is allowed

| Chain | Raise the fee | Pay with a new slot |
| --- | --- | --- |
| EVM | Same nonce. Keep all attempts of this nonce and watch all. | Only when the nonce is used in a final block, and that transaction did not pay this intent |
| Bitcoin | Spend at least one of the same outputs | Only when another transaction has spent one of these outputs and is final |
| Solana | Not without a new message | Only when the **finalized** block height is above the last valid height and a search in the history finds no signature. With a durable nonce: after the nonce has advanced and the old transaction is not in the history. |
| TRON | Not without a new transaction | Only when the time of the last **solidified** block is after the expiration and the transaction is not in a block |

- "Not found", a timeout, an error of the node or a missing entry in an explorer never allow a new attempt. First check
  that the node has reached the height at which the answer means something.
- Compare with the time of the chain, not with the clock of the server.
- `nonce too low` and `already known` mean: look for the transaction in this slot. They are not failures.
- Refund the user only under the condition of the right column.
- A signed attempt that nobody sent is still money. Whoever has the bytes can send it. Cancel an EVM attempt by using its
  nonce, a Solana one by advancing the nonce.

## Store

```sql
CREATE TABLE payout_intent (
  id            TEXT PRIMARY KEY,
  operation_id  TEXT NOT NULL UNIQUE,
  chain         TEXT NOT NULL,
  sender        TEXT NOT NULL,
  recipient     TEXT NOT NULL,
  asset         TEXT NOT NULL,
  amount_units  NUMERIC NOT NULL CHECK (amount_units > 0),
  status        TEXT NOT NULL CHECK (status IN ('RESERVED', 'SENDING', 'PAID', 'REFUNDED'))
);

-- One open slot for each intent. A fee replacement reuses the slot.
CREATE TABLE payout_slot (
  chain           TEXT NOT NULL,
  sender          TEXT NOT NULL,
  slot            TEXT NOT NULL,
  intent_id       TEXT NOT NULL REFERENCES payout_intent (id),
  is_open         BOOLEAN NOT NULL,
  PRIMARY KEY (chain, sender, slot)
);
CREATE UNIQUE INDEX one_open_slot ON payout_slot (intent_id) WHERE is_open;

CREATE TABLE payout_attempt (
  attempt_id      TEXT PRIMARY KEY,
  chain           TEXT NOT NULL,
  sender          TEXT NOT NULL,
  slot            TEXT NOT NULL,
  unsigned_bytes  TEXT NOT NULL,
  status          TEXT NOT NULL CHECK (status IN ('BUILT', 'SIGNED', 'FINAL', 'REVERTED', 'DEAD')),
  FOREIGN KEY (chain, sender, slot) REFERENCES payout_slot (chain, sender, slot)
);

-- Several rows for one attempt when the signer was asked twice.
CREATE TABLE payout_signature (
  chain           TEXT NOT NULL,
  transaction_id  TEXT NOT NULL,
  attempt_id      TEXT NOT NULL REFERENCES payout_attempt (attempt_id),
  signed_bytes    TEXT NOT NULL,
  PRIMARY KEY (chain, transaction_id)
);
```

`slot` is the nonce, the first spent output, the message hash or the TRON transaction id. Amounts are whole numbers in the
smallest unit.

## Tests

- Stop the process after each step of the order and start it again. Count final payments on the chain: at most one.
- The answer of the signer is lost after it has signed. Ask again, send the first signature from outside: one payment, and it is found.
- One signing machine is taken over and asks for another recipient, amount, contract and nonce. The others refuse. The service that knows the payouts is
  switched off: nothing is signed.
- Two workers take the same intent. Two intents take the same nonce.
- The node lags, says "not found" and later includes the first attempt.
- The replacement and the original race. The original wins.
- The blockhash expires while the transaction is already in a block that is not final.
- The transaction reverts. The balance returns once.
- A block with the payment is removed.
