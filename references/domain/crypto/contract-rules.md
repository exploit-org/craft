# Contract rules

Find what you are writing, read those rules, write their tests. `Not` is the form that was exploited, `But` the form to write.
The code assumes OpenZeppelin Contracts 5.

| You write | Rules |
| --- | --- |
| Any external function | 1 to 10 |
| A token | 11 to 17 |
| A router, zap, swap helper or bot | 3, 4, 18 to 21 |
| A pool, a flash loan or a hook | 21 to 23 |
| A proxy, a clone or an upgrade | 24, 25 |
| A vault or lending | 26 to 35, 45 to 49 |
| Staking, dividends or referrals | 27, 28, 35 to 42 |
| A presale, launch or buyback | 20, 43 to 45 |
| Anything that uses a price | 45 to 49 |
| Signatures, permits, a bridge | 50 to 54 |
| Voting, a game, arithmetic | 55 to 58 |

## Any external function

**1. A function is `internal` until a stranger has a reason to call it.** Exposed were: helpers with an address parameter (`_burn`, `_transfer`, a fee handler,
an approve or `transferFrom` helper), setters of price, router, token, signer or root, role grants, "rescue" and "marketing" payouts, registration that overwrites an entry, `mint`.
Test: a stranger calls every function that is not `view`, with a victim, the pair and the contract as address. Balances, allowances, roles and settings stay.

**2. A check must be seen failing.** Checks that let everybody pass: `sender != owner || sender != admin`, the modifier only in a comment, an owner that is zero after renouncing, a key written in the
bytecode, a guard whose slot is used for something else. A guarded function is open too when a public function of the trusted contract calls it.
Test: one refused call for each guard, also through each contract that may call it.

**3. Who pays is `msg.sender`.** A parameter `from`, `account`, `buyer`, `holder` or `solver` lets a stranger spend the approval that somebody else gave.

```solidity
// Not
function deposit(address account, uint256 amount) external {
    token.safeTransferFrom(account, address(this), amount);
// But: the caller pays, somebody else may receive
function deposit(uint256 amount, address receiver) external {
    token.safeTransferFrom(msg.sender, address(this), amount);
```

Test: Alice approves the contract. Bob calls every function with her address in each address parameter. Her balance and allowance stay.

**4. A contract named by the caller is hostile.** Pool, market, router, factory, payment token, staking contract, old contract of a migration, wallet: it answers every question as the attacker wants, also "are you
registered", "who is the owner" and "how much did you pay". Look it up in your own list or compute it from your own factory address, and compare it with what is recorded for this position.
On Solana the same holds for every account that is passed in: check its address, owner and type, and tie the chain of accounts to a stored root, not only to each other.

```solidity
// Not
require(IPool(pool).factory() == factory);
// But
require(IFactory(factory).getPair(tokenA, tokenB) == pair && pair != address(0), UnknownPair());
```

Test: a fake that returns the real token addresses, answers `true` and pays nothing, in every address parameter.

**5. A contract that passes on calls of others has no rights of its own.** A public multicall, forwarder or batch executor must not be owner, trusted sender, module or delegate of an account, and must not trust calls from
itself. With ERC-2771, a multicall that uses `delegatecall` lets the caller append any sender: use `ERC2771Context` together with the `Multicall` of the same library.
Test: every guarded function through the forwarder, through a nested multicall, and as a call of the contract to itself.

**6. An address is not a person.** A limit, bonus, free mint or cooldown for each address is repeated from fresh contracts. `tx.origin == msg.sender` and `code.length == 0` do not
exclude contracts: accounts can carry code (EIP-7702), and a constructor has none. Limit the total, or make the action worthless when repeated.
Test: one actor repeats the action from a hundred fresh contracts, also from their constructors. The total stays within the limit.

**7. A list is checked as a whole.** Parts sum to the total that was paid, percentages to at most 100. No identifier twice. Not empty where at least one signature or item is needed.

```solidity
for (uint256 i; i < ids.length; ++i) {
    require(i == 0 || ids[i] > ids[i - 1], DuplicateOrUnsorted());
    sum += amounts[i];
}
require(ids.length > 0 && sum == total, WrongTotal());
```

Test: the same identifier twice, an empty list, lists of different length, parts that sum to one more and one less than the total.

**8. Zero, one wei, negative and huge are ordinary inputs.** A transfer of zero needs no approval and still runs the hook. A sale of zero NFTs costs zero, an offer of zero stays open, a stake of zero starts the clock,
a lock of three billion days multiplies the reward, a negative fee pays out. Reject them or do nothing at all, bookkeeping included.
Test: each number at 0, 1, its maximum and, if signed, below zero. The call reverts, or no balance and no record changes.

**9. `msg.value` is spent once.** It is the same in each turn of a loop and each part of a multicall. Calculate what is due and really compare it. Compare the sum of all parts once, refund once, and never pay for the caller from the contract's own coin.
Test: two parts for the price of one, and a call without value against a contract that holds some.

**10. Success is not payment.** A token can take a fee, return `false`, have no code at the address, or accept every call. Use `SafeERC20`, check that the token has code, and credit `balanceAfter - balanceBefore`, under
a lock, so that no deposit during the call is counted twice. No branch skips the transfer because another function "has already paid".
Test: a token with a fee, one that returns `false`, one whose `transferFrom` does nothing, and an address without code.

## A token

**11. Never take tokens from the pair.** No burn, "recycle", reward or compensation out of its balance and no `sync()`: not in the hook, not deferred to the next transfer, not in a public daily function. The seller
then sells at the price that this very sale has raised. Do not mint to the pair either: it counts what arrives as payment.

```solidity
// Not
if (to == pair) { super._update(pair, DEAD, value); IPair(pair).sync(); }
// But: a fee is a part of what moves
uint256 fee = to == pair ? value * SELL_FEE_BPS / 10_000 : 0;
if (fee > 0) super._update(from, treasury, fee);
super._update(from, to, value - fee);
```

Test: sell, transfer between two people, transfer zero, a thousand times. The balance of the pair never falls except by a swap.

**12. A transfer to or from the pair is not a trade.** Anybody sends tokens there and takes them back with `skim`, also to the pair itself, to the router and to the dead address. Whoever sends, the balance falls by exactly
`value`: no fee on top. Count no sale, no reward and no pending burn from it.
Test: transfer to the pair and `skim` in a loop, `skim(pair)`, one wei of the other token sent first.

**13. In a token with reflection the pair is excluded, and supply and reflected supply change together.** A public `deliver()` lifts the balance of a pair that is not excluded; a `burn()` that lowers only the total supply shrinks it to nothing.
Test: a stranger calls `deliver()` and `burn()` with everything they own. The balance of the pair stays, and the sum of all balances is not above the supply.

**14. A transfer to yourself changes nothing.** Two balances read first and written one after another credit the sender. The same holds when one branch handles the sender and another the receiver.
Test: `transfer(self, x)` and `transferFrom(self, self, x)`, for a person, the pair and the token itself. No balance grows.

**15. Do not write balance and allowance code.** Hand-written versions swapped owner and spender, skipped the check for a "tax wallet", subtracted without a check, overwrote a balance for a fake airdrop, or credited fees that nobody had paid. Inherit it. All credits of a transfer sum to its debit.
Test: `transferFrom` by a stranger with 0, 1 and everything; more than the balance; approve the pair, then `burnFrom(pair)`.

**16. A transfer hook only moves tokens.** Claims, conversions, dividends, referral payouts, bonus draws and purchases inside it are triggered by anyone, with zero tokens, for others, and before the state is final. Use a function that
the holder calls and that checks who owns the item.
Test: a stranger sends 0 and 1 to a holder, to the pair and to the token. Only the two balances and the fee change.

**17. In a token that is also an NFT, amount and identifier are never the same parameter.** Restrict identifiers to those that exist, and clear the approval of an identifier when it moves or burns.
Test: transfer an amount equal to an identifier that somebody else owns, and an identifier that does not exist. Move an item: its old approval no longer works.

## A router, zap, swap helper or bot

**18. A contract that holds approvals, tokens, NFTs or a role makes no free call.** Target and data from the caller mean `token.transferFrom(victim, attacker)`. A list of targets is not enough when a token is on it. With a fixed target the data still chooses token, amount and
receiver: compare the balances before and after.

```solidity
// Not
(bool ok,) = target.call(data);
// But: approvals go to a contract that only pulls from the caller; the executor holds nothing
puller.pull(tokenIn, msg.sender, address(executor), amountIn);   // callable only by this router
require(allowed[target][bytes4(data)], CallNotAllowed());
```

Never allow a token, the puller, or `approve`, `permit` and `multicall`. This includes routes inside a leverage helper, a bridge, a settlement and an ERC-6492 signature.
Test: a victim approves the router; each token is passed as target with an encoded `transferFrom`.

**19. Leave no approval and no balance behind.** `forceApprove` the exact amount, set it to zero after the call, also when the other side took less, and on cancel. Return the rest. Do not call `approve` for a contract that the caller named.
Test: after every call, also one where the other side takes only half, the allowance of the contract to each target and its token balance are what they were before.

**20. A trade with the contract's own money has a limit from outside the pool.** Harvest, buyback, fee conversion, auto-liquidity, rebalancing and the sale inside a transfer hook are called by the attacker between two trades of
his own. `minOut = 0` is a gift, and a minimum computed from the same pool in the same transaction is no limit. Take it from a feed or an average, bound the amount for each call, or let only a keeper call.
Test: push the pool, trigger, push back. The attacker has no profit.

**21. In a callback check who calls and that you asked for it.** For swap, mint and flash callbacks, `onFlashLoan`, hooks of a pool manager and NFT receivers. A real lender also calls when a stranger names your contract as the receiver. Factory
address and init code hash are constants, never part of the data.

```solidity
// Not: token and payer from data, or IPool(msg.sender).token0()
// But: stored before the call, cleared at once
require(msg.sender == expectedPool && expectedPool != address(0), UnexpectedCallback());
address payer = swapPayer;
expectedPool = address(0);
```

Test: call it directly, from a fake pool, and by a flash loan that a stranger starts for this contract.

## A pool, a flash loan or a hook

**22. A flash loan is repaid by a transfer, not by a balance.** If only the balance is compared, the borrower deposits the loan, receives shares and has "repaid". Pull the repayment, and let one lock cover the loan, deposit, mint, withdraw and swap.
Test: in the callback deposit, mint, add liquidity and swap.

**23. There and back never gives more.** Broken by: a different scale of the fee on the two sides of the product check, 112-bit numbers multiplied without widening, token in equal to token out, LP of a base pool taken at 1 instead of its
virtual price, reserves updated with another amount than the one priced, one tick or bin updated of several, a fee averaged over the price range instead of the amount, mint and redemption at different rates. Refuse a deposit while a reserve is nearly empty. In a fork change fee constants together.
Test: fuzz swap and swap back, with deposits and withdrawals between them, split one swap into many, exact-in against exact-out, reserves of a few wei.

## A proxy, a clone or an upgrade

**24. Initialize in the transaction that deploys, once.** Modifier `initializer`, `_disableInitializers()` in the constructor of the implementation, the call in the constructor of the proxy. Deploy and initialize a clone in one function. A flag in transient
storage lasts longer than the constructor.
Test: a stranger calls each `init*` function on proxy, implementation, clone and shared library.

**25. An upgrade is tested against the state on the chain.** Compare the storage layout, also of the proxy itself in slot 0. Call every initializer that was added since, in the upgrade transaction. Afterwards assert owner, thresholds, trusted roots, decimals, and
that `initialize` reverts. Take rights from the old contract, claim gateway and approvals.
Test: fork the chain, upgrade, then read every stored value again: each equals the value before. `initialize` reverts, and the old contract can no longer move anything.

## A vault or lending

**26. Whatever weakens a position ends with the solvency check.** Borrow, withdraw, transfer of a share or a debt, donation to reserves, emergency exit, a trade in a margin account, unstaking of collateral, batch. Check at the end, from fresh values; a flag that says "check later"
was overwritten by the next action.

```solidity
modifier solventAfter(address account) {
    _;
    require(_isSolvent(account), Insolvent());
}
```

Test: call all functions in any order; nobody is insolvent. Borrower and liquidator are the same account, collateral and debt the same asset.

**27. Leaving closes everything, and every step checks the state it starts from.** Emergency exit, cancel, burn and withdraw clear shares, stake, debt, order, pending reward and approvals before paying. Fill, modify, borrow, refresh and claim require the state in which they are allowed: a public refresh must not
turn a request into an approval, and a filled order cannot be cancelled.
Test: leave, then call every function with the same identifier, also inside a list with one fresh identifier.

**28. Nobody takes out more than is recorded for them.** Compare the amount with the stake or shares of the caller, never with the balance of the contract. The special branch for "no liquidity" or "last user" pays the share as well, not everything.
Test: an account without a stake asks for 0, 1 and everything.

**29. State first, then the call, under one lock.** Native coin, ERC-777, ERC-677, ERC-721 and ERC-1155 call the receiver, a swap can too. The lock covers all functions and all markets that share the collateral, and the shares are burned before the payout.
Test: a receiver that calls every function, moves its shares away, and changes the order that is being settled.

**30. Overriding a part of a standard leaves the rest open.** An own `withdraw(assets, receiver, owner)` lost the allowance check; an own `deposit` for native coin left the inherited `mint` free of charge. List all inherited entrances and test each.
Test: a stranger calls each inherited function that mints, withdraws or transfers, with a victim as the owner and without paying.

**31. The first deposit is yours.** In an empty market, also one that was emptied again, a donation makes one share worth everything, and a fee divided by a tiny supply lifts the index. Mint and lock shares in the transaction that opens the market, before it counts as collateral, and do not let a stranger run the steps of the opening one by one. A rate of zero reverts; it does not pass the solvency check. Utilization ends at 100 percent.
In ERC-4626 virtual shares with offset 0 take the profit from the attacker, but the second depositor can still lose: use a larger `_decimalsOffset()` or let the depositor name a minimum of shares.
Test: deposit 1 wei, donate, let a victim deposit. The attacker does not gain, and the victim's loss stays within your bound.

**32. Round against the user in every step.** Shares for a deposit down, shares burned for a withdrawal up, debt up, required input up. An amount above zero never costs zero.

```solidity
shares = Math.mulDiv(assets, totalShares, totalAssets);                          // deposit
shares = Math.mulDiv(assets, totalShares, totalAssets, Math.Rounding.Ceil);      // withdraw an amount
```

Calculate from the totals once; a rounded price multiplied again loses twice. Two places that decide the same question round the same way. A direction that is safe once can be unsafe when the step is repeated.
Test: a thousand round trips of 1 to 10 wei, and the pool drained to a few wei.

**33. The share price contains each asset once, all of it, at what it is worth.** Pending profit outside the price is taken by a deposit just before a public `harvest`: collect it before pricing, or release it over hours. Idle money counted and paid again, a
depegged coin at par, a missing price taken as zero, an item counted in every vault of its owner, two share classes on one balance and assets that others can add for you make it wrong. New shares cost the current value per share.
Test: deposit, harvest, withdraw in one transaction gives nothing.

**34. A total and its parts change in one place.** Debt fell without debt shares, a payment left the pool but not the record, a donation entered the balance but not the reserve, a repeated loan was priced at a reserve that was never updated. Keep recorded amounts and let one function change both.
Invariant: the sum of the parts equals the total, and the record is not above the balance.

**35. A movement is booked once, by what really moved.** A deposit was credited in the receive hook and again in the function; a bonus was paid out and also credited; the input was paid out instead of the output; debt fell by a payment that was only due. `maxWithdraw` is a limit, not a balance.
Test: compare the balance before and after with the change of the books, for every function.

## Staking, dividends or referrals

**36. Settle before every change.** Stake, top up, unstake, transfer of the share, change of the rate: first book what was earned, for sender and receiver, then change the amount. Read the index again after settling, not from a copy in memory. A new account starts at the current index, never at zero.

```solidity
function _update(address from, address to, uint256 value) internal override {
    _settle(from);
    _settle(to);
    super._update(from, to, value);
}
```

Test: stake 0, wait, stake much, claim. Move the share through ten fresh addresses and claim with each.

**37. A reward does not depend on what somebody holds at this moment.** Paid by the current balance of tokens, LP or NFTs, it is paid again to every address the tokens move to, and to a flash loan. Use a reward per share over time, or a snapshot from before the announcement. The current block is no snapshot, it can still change.
Test: claim, move the tokens to a fresh address, claim again. Borrow a large amount, claim and return it in one transaction. Both give nothing more.

**38. A claim is marked before it is paid, on the thing that is claimed.** Mark the NFT, the round, the order, not only the address. A part of the stake takes a part of the reward. Nothing sets a claimed state back.
Test: claim twice, withdraw 1 wei a hundred times, name an item twice in one call, join again after a claim.

**39. Money for holders is released over time.** A donation, fee or dividend that is credited at once goes to whoever bought in the same transaction, and to the person who paid it.
Test: buy, donate, claim and sell in one transaction. The attacker ends with less than at the start.

**40. What comes in is not profit until you say so.** Measuring a surplus as balance minus supply counts the deposit that just arrived, a direct transfer, and the same coin twice. Measure before you pull the deposit, and keep principal, rewards and refunds in separate records.
Test: send tokens directly to the contract, then deposit. Neither is booked as profit, and the principal of all users can still be withdrawn.

**41. Time is checked and moved to now.** A public function for a period requires that the period is over and sets the time to the last full period, not one step per call. Do not add an increment to a time that has passed, do not charge the same gap twice, and bound every duration from the caller.
Test: call it a hundred times in one transaction, and once after a year.

**42. A referral pays from money that stays.** The inviter is the invitee. A commission on a stake that can be withdrawn, or on a price that is refunded, is paid by the others. Count only stake that is still inside, and pay one stake once, not to each level. Pay it from the fee after the stake is final.
Test: invite yourself through a second address, stake, collect the commission, withdraw. The two addresses together have no profit.

## A presale, launch or buyback

**43. Do not sell or buy at a price that differs from the market.** A fixed price, an old order, one to one between two different coins, a fixed reward that costs less to obtain, and a free bonus are bought and sold in one transaction. When the contract also buys back, the price has to fall with each sale as it rose with each purchase, and splitting must not change the sum.
Lock what was bought, or limit the total for each period.
Test: buy and sell back in one transaction, in one part and in a hundred, with the market price at half and at double. No profit.

**44. The pool for the launch may already exist, at a false price.** Create and initialize it at the start and block it until the launch, or check its price before adding liquidity. Set real minimum amounts. Send LP tokens and call the pair in the same transaction.
Test: create the pair before the launch at a price a thousand times too high and too low, with one wei in it. The launch reverts or uses the right price.

## Anything that uses a price

**45. The state of a pool is not a price.** `getAmountsOut`, `getAmountsIn`, `getReserves`, `slot0`, `balanceOf(pool)`, the value of an LP token or position from them, the average of the current block and a short average of a thin pool are set by the attacker. This holds for
rewards, burns for coin, presales, fixed amounts in dollars, mint of shares and migrations as much as for collateral. A check in one function does not protect the others.
Test: swap a flash loan through the pool, call the function, swap back, for every function that uses the price. The attacker has no profit.

**46. A price read in the middle of an operation is half finished.** The virtual price of a pool is wrong while it sends native coin, and the assets of another vault are wrong while it works. Trigger the lock of that contract before reading, and test that it is really triggered for this one.
Test: withdraw from the other pool to a receiver that calls your function while it is being paid. Your function reverts.

**47. The share price of a vault is a price that a donation moves.** Before you accept a share as collateral, cap how fast its rate may rise, or value it by recorded assets.
Test: donate the value of the whole vault to it, then borrow against one share. The limit hardly moves.

**48. Read a feed completely, and compare it once with reality.**

```solidity
(, int256 answer,, uint256 updatedAt,) = feed.latestRoundData();
require(answer > 0 && block.timestamp - updatedAt <= maxAge, StalePrice());
uint256 price = uint256(answer) * 1e18 / 10 ** feed.decimals();
```

Wrong were: the feed of another asset, a ratio without the second factor, missing decimals, a wrapped coin taken for its base, a stored price nobody refreshed, an old signed report accepted after a newer one, and a report that anyone may give without time for a dispute.
Test: assert at deployment that each configured price lies within a few percent of a second source. Then: old answer, zero, 6 and 18 decimals.

**49. Bound the damage of a wrong price.** Cap borrowing against each asset by what its market can absorb, own token and unrealized profit included. Stop when the price moves more than it can in an hour. A rate that the owner sets moves in bounded steps, after a delay.
Test: set the feed to ten times and to a tenth of the price. The loss stays below the cap that you wrote down.

## Signatures, permits, a bridge

**50. A signature is for one use, one place, one person and every field.** Exploited were: no record of use, the signature's bytes as the record, a field outside the signed data, a signer that is any valid address or the one of the wrong side, a signer from a contract that the caller names, an unset signer
equal to the zero that `ecrecover` returns, fewer signatures than required, and a contract signature whose call had failed. The leaf of a Merkle list needs the same: account, amount, use.

```solidity
require(block.timestamp <= order.deadline, Expired());
bytes32 digest = _hashTypedDataV4(keccak256(abi.encode(ORDER_TYPEHASH, order.maker, order.taker, order.amount, _useNonce(order.maker), order.deadline)));
require(SignatureChecker.isValidSignatureNow(order.maker, digest, signature), BadSignature());
```

The maker is the account whose assets move. Join variable fields with `abi.encode`, never `encodePacked`.
Test: twice, another chain, another contract, each field changed, empty, all zero, signed by the attacker.

**51. A `permit` that does not revert proves nothing.** Some tokens accept every call. Check the allowance after it, and take from `msg.sender`.
Test: a token whose fallback accepts every call and a victim with an open approval. The call reverts, and the victim keeps everything.

**52. A message from another chain is checked completely, and marked before it acts.** Endpoint, source chain, source contract, identifier, and the amount that was really locked or burned there. The value for "unknown" is zero and must never be trusted. The executor may not call the bridge's own managers, a token, or a target it has rights on.
Test: unknown sender, own fake chain, the zero root, twice, two in one transaction, the bridge itself as target.

**53. A proof is tested with false proofs.** Verifiers failed at the edges: default setup values left in place, an index outside the tree, a node that was ignored, a public input that no constraint bound, a cached result without its context, malformed input read as valid.
Test: change each byte and each public input of a valid proof; every change is refused.

**54. An address without code belongs to nobody.** The address of a multisig on one chain can be taken by another person on the next. Check the code there before you send or approve.
Test: on a fork of the other chain, sending and approving to an address without code reverts.

## Voting, a game, arithmetic

**55. Votes come from the past, execution waits.** `getPastVotes` from before the proposal, an absolute minimum of votes that costs more than the treasury holds, a timelock, and somebody who watches and can veto. An abandoned organization with rights is the cheapest target.
Test: borrow the votes, propose, vote and execute in one transaction, and again with a delay but a tiny turnout. Both fail.

**56. A result that the caller can compute or undo is not random.** Block values are known in the same transaction, and a contract reverts when it loses. Commit first, settle later from a verifiable source, and let an expired round lose, not fall back to block values.
Test: a contract computes the result first and reverts when it loses; another settles only after the round has expired. Neither wins more often than chance.

**57. Overflow hides where the compiler does not look.** Casts to smaller types, shifts, `unchecked`, assembly, exponents and compilers before 0.8. Use `SafeCast`. Do not use the cast value for the payment and the full value for the record.
Test each at its limit and one above.

**58. A number has a unit.** Token amount, basis points, shares, value in dollars, 6, 8 or 18 decimals: put the unit into the name, and convert in one function. Exploited were an amount passed as basis points, a value in dollars paid as coins, shares withdrawn as assets, and a price scaled twice.
Test: run each formula with tokens of 6, 8 and 18 decimals and compare with a result calculated by hand.
