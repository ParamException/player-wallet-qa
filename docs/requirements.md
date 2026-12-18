# Requirements

The business rules the wallet implements and the tests check. Each rule has an ID, and the tests carry
the same ID as a tag, so `npx playwright test --grep @DEP-03` runs every test for one rule.

These rules are a simplified version of the kind found on regulated online gaming platforms, written
for this project. They do not describe any real operator or jurisdiction in full.

All amounts are in dollars with two decimal places.

## Registration

| ID | Rule |
|----|------|
| REG-01 | An email must have a valid format and must not already be registered. Two emails that differ only in letter case count as the same email. |
| REG-02 | A password must be 8 to 128 characters long and contain at least one letter and one number. |
| REG-03 | The date of birth must be a real date, not in the future, and the player must be at least 19 on the day they register (19 is the minimum age in Ontario). |
| REG-04 | A new account starts unverified, with a cash balance and a bonus balance of 0.00. The player chooses at sign-up whether they want the welcome bonus. |

## Login and sessions

| ID | Rule |
|----|------|
| AUTH-01 | Every account endpoint needs a valid session. Logging out ends that session. |
| AUTH-02 | A failed login gives the same answer whether the email is unknown or the password is wrong, so the answer doesn't reveal which emails have accounts. |

## Deposits

| ID | Rule |
|----|------|
| DEP-01 | A deposit must be between 10.00 and 5,000.00. |
| DEP-02 | An amount must be a positive number with at most two decimal places. |
| DEP-03 | If the player has a daily deposit limit, the deposits in the last 24 hours plus the new deposit must not exceed it. A deposit that would go over the limit is refused in full, never partly accepted. |
| DEP-04 | A player who opted in to the welcome bonus gets 100% of their first successful deposit as bonus funds, up to 100.00. Later deposits earn no bonus. |

## Withdrawals

| ID | Rule |
|----|------|
| WDR-01 | Only a player with a verified identity can withdraw. (The demo's "Verify identity" button stands in for a real identity check.) |
| WDR-02 | A withdrawal must be at least 20.00 and no more than the cash balance. Bonus funds can't be withdrawn. |
| WDR-03 | Withdrawing while a bonus is active forfeits the remaining bonus funds. The player must confirm this, or the withdrawal is refused and nothing changes. |

## Game rounds

| ID | Rule |
|----|------|
| GAME-01 | A stake must be between 1.00 and 100.00. |
| GAME-02 | A stake can't be more than the cash and bonus balances together. |
| GAME-03 | A win pays twice the stake into the cash balance. A loss pays nothing. |

## Bonus

| ID | Rule |
|----|------|
| BON-01 | Bonus funds are kept apart from cash and can't be withdrawn. |
| BON-02 | A stake is paid from cash first and from bonus funds only when cash runs out. |
| BON-03 | The player must wager 10 times the bonus amount before it becomes cash. Every stake counts, whether it wins or loses. When the requirement is met, the remaining bonus funds move to cash. |
| BON-04 | If the bonus funds run out before the wagering requirement is met, the bonus ends. |

## Responsible gaming

| ID | Rule |
|----|------|
| RG-01 | A daily deposit limit must be between 10.00 and 10,000.00. |
| RG-02 | A limit that is stricter than the current one applies at once. A looser limit, or removing the limit, applies only after 24 hours. Setting a stricter limit cancels any pending change. |
| RG-03 | A player can take a break of 1, 7 or 30 days. The break ends all of their sessions at once, and they can't log in until it is over. |

## Transaction ledger

| ID | Rule |
|----|------|
| TXN-01 | Every change to a balance is recorded with its type, the change to cash and to bonus, the balances after it, and the time. |
| TXN-02 | Adding up the ledger from zero always gives the current balances. |

## Error responses

Errors come back as `{ "error": { "code": "...", "message": "..." } }`. The tests check the code; the
message is for people.

| Status | Meaning | Examples |
|--------|---------|----------|
| 400 | The request is malformed | `INVALID_AMOUNT`, `INVALID_EMAIL`, `WEAK_PASSWORD`, `INVALID_BREAK_LENGTH` |
| 401 | Not logged in, or wrong credentials | `UNAUTHENTICATED`, `INVALID_CREDENTIALS` |
| 403 | Not allowed for this account right now | `VERIFICATION_REQUIRED`, `ON_BREAK` |
| 409 | Conflicts with the account's state | `EMAIL_TAKEN`, `BONUS_FORFEIT_REQUIRED` |
| 422 | Well formed, but breaks a business rule | `UNDERAGE`, `AMOUNT_OUT_OF_RANGE`, `DAILY_LIMIT_EXCEEDED`, `INSUFFICIENT_FUNDS`, `LIMIT_OUT_OF_RANGE` |
