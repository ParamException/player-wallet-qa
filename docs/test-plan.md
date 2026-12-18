# Test plan

## Objective

Show that the wallet moves money correctly and enforces its player-protection rules, and that a player
can complete the main journeys in Chrome, Firefox and Safari.

## Scope

**In scope:** every rule in [requirements.md](requirements.md): registration, login, deposits,
withdrawals, game rounds, bonus wagering, deposit limits, breaks and the transaction ledger, through the
API and through the web page.

**Out of scope for this project:**

- Performance and load
- Security testing beyond the rules above (for example rate limiting or penetration testing)
- Real payment providers and real identity checks, which the demo stands in for
- Accessibility (planned as a separate project)
- Mobile devices

## Risks and priorities

Testing effort follows risk: the worse the consequence of a defect, the more cases the rule gets.

| Risk | Impact | Rules | How it is covered |
|------|--------|-------|-------------------|
| A deposit goes over a player's limit | Regulatory breach, harm to the player | DEP-03, RG-02 | Exact boundaries at 1 minute before and at 24 hours; a stricter limit, a looser limit, removing the limit, and a cancelled change |
| An underage player registers | Regulatory breach | REG-03 | The 19th birthday today vs. tomorrow, impossible dates, leap day, future date |
| A player on a break gets back in | Regulatory breach, harm to the player | RG-03 | Every open session ended; login refused 1 minute before the end, allowed at the end |
| Balances drift from the ledger | Money lost or created | TXN-01, TXN-02 | The ledger replayed from zero after a session that touches every transaction type |
| Bonus funds paid out as cash | Financial loss | BON-01, BON-03, WDR-02, WDR-03 | Withdrawal above cash refused; forfeit needs confirmation; conversion exactly at 10× |
| Amounts rounded wrong | Money lost or created | DEP-02 | Exact cents (10.10 + 10.20 = 20.30), malformed and three-decimal amounts refused |
| Login reveals who has an account | Privacy | AUTH-02 | Wrong password and unknown email give the same answer |

## Approach

**Two levels.** Business rules are tested at the API, where boundaries and combinations are fast to
cover and failures point straight at the rule. The web page is tested for the player journeys and for
what the player sees: messages, balances, history. The page tests don't repeat every boundary.

**Techniques:**

- Boundary value analysis: each limit is tested on both sides (9.99 / 10.00, 5,000.00 / 5,000.01,
  1 minute before 24 hours / exactly 24 hours).
- Equivalence partitioning: one representative case for each kind of invalid input.
- State transitions: deposit limits (none → set → pending → applied) and bonuses (active → converted,
  forfeited or used up).
- Negative testing: every refusal also checks that nothing changed.

**Test data.** Each test registers its own player with a unique email through the API, so tests run in
parallel without sharing state, and none depends on another.

**Controlling time and chance.** When the app runs in test mode, two request headers make it
predictable:

- `x-test-now` runs a request as if it were a given moment, so 24-hour and 7-day rules are tested in
  milliseconds.
- `x-test-outcome` decides whether a game round wins or loses.

Both are ignored outside test mode.

**Locators.** The page tests find elements the way a person would, by role and label (for example
`getByRole('form', { name: 'Deposit' })`). Test IDs are used only for values with no label of their own,
such as balances.

## Environments

| Level | Where |
|-------|-------|
| API | Node.js 24, app started by Playwright in test mode |
| Page | Chromium, Firefox and WebKit (Safari's engine), desktop size |
| CI | GitHub Actions on Ubuntu, on every push to `main` and every pull request |

## Entry and exit criteria

**Entry:** the app starts and `/api/health` answers.

**Exit:** every test passes in all three browsers on CI, with no retries needed.

## Traceability

| Rule | Test files |
|------|------------|
| REG-01 to REG-04 | `api/registration.spec.ts`, `ui/account.spec.ts` |
| AUTH-01, AUTH-02 | `api/login.spec.ts`, `ui/account.spec.ts` |
| DEP-01, DEP-02, DEP-04 | `api/deposits.spec.ts`, `ui/wallet.spec.ts` |
| DEP-03 | `api/responsible-gaming.spec.ts`, `ui/responsible-gaming.spec.ts` |
| WDR-01 to WDR-03 | `api/withdrawals.spec.ts`, `ui/wallet.spec.ts` |
| GAME-01 to GAME-03 | `api/game-and-bonus.spec.ts`, `ui/wallet.spec.ts` |
| BON-01 to BON-04 | `api/game-and-bonus.spec.ts`, `api/deposits.spec.ts`, `api/withdrawals.spec.ts` |
| RG-01 to RG-03 | `api/responsible-gaming.spec.ts`, `ui/responsible-gaming.spec.ts` |
| TXN-01, TXN-02 | `api/ledger.spec.ts` |

Every test is tagged with the rules it covers, so `npx playwright test --grep @RG-02` lists the
coverage for one rule.
