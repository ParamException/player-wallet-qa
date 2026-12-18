# Player Wallet QA

[![Tests](https://github.com/ParamException/player-wallet-qa/actions/workflows/tests.yml/badge.svg)](https://github.com/ParamException/player-wallet-qa/actions/workflows/tests.yml)

A small online-casino player wallet and the Playwright + TypeScript suite that tests it: sign-up and age
checks, deposits, withdrawals, bonus wagering, deposit limits and breaks.

I test regulated iGaming platforms for a living. This project takes the kinds of rules I check in that
work, rebuilds them in a small demo app of my own, and covers them with an automated suite: risk-based,
boundary-driven, and traced back to written requirements. I built it with Claude Code as my coding
assistant.

## What's covered

| Area | Rules | API tests | Browser tests |
|------|-------|-----------|---------------|
| Registration and age check | REG-01 to REG-04 | 23 | 2 |
| Login and sessions | AUTH-01, AUTH-02 | 5 | 2 |
| Deposits and welcome bonus | DEP-01, DEP-02, DEP-04 | 23 | 3 |
| Withdrawals | WDR-01 to WDR-03 | 9 | 2 |
| Game rounds and bonus wagering | GAME-01 to GAME-03, BON-01 to BON-04 | 11 | 2 |
| Deposit limits and breaks | DEP-03, RG-01 to RG-03 | 19 | 3 |
| Transaction ledger | TXN-01, TXN-02 | 2 | |
| **Total** | | **92** | **14 per browser** |

The browser tests run in Chromium, Firefox and WebKit (Safari's engine), so 134 tests run on every push.

- [docs/requirements.md](docs/requirements.md): the rules, each with an ID
- [docs/test-plan.md](docs/test-plan.md): scope, risks, approach and traceability

## Running it

You need Node.js 20 or later.

```bash
npm ci
npx playwright install chromium firefox webkit
npm test
```

Playwright starts the app by itself in test mode. Other commands:

| Command | Runs |
|---------|------|
| `npm run test:api` | API tests only (no browser, about 10 seconds) |
| `npm run test:ui` | Browser tests in all three browsers |
| `npm run test:local` | API tests plus Chromium only |
| `npm run test:smoke` | The `@smoke` subset: the main path through each area |
| `npx playwright test --grep @RG-02` | Every test for one rule |
| `npm run report` | Opens the HTML report from the last run |
| `npm start` | Runs the app at http://localhost:3000 to try it by hand |

On Windows with Smart App Control turned on, Windows blocks Playwright's builds of Firefox and WebKit.
Use `npm run test:local` there; CI runs all three browsers on Linux.

## How it's built

```
app/
  wallet.mjs           business rules (money held in whole cents)
  server.mjs           REST API (Express)
  public/              the web page (plain HTML, CSS and JavaScript)
tests/
  api/                 business rules, tested at the API
  ui/                  player journeys, tested in the browser
  pages/               page objects for the two screens
  support/             API client, fixtures and test data builders
docs/                  requirements and test plan
.github/workflows/     CI: type check, then all tests in three browsers, HTML report kept for 14 days
```

Choices worth pointing out:

- **Rules are tested at the API, journeys in the browser.** Boundaries are fast and precise at the API.
  Browser tests check what the player sees, without repeating every boundary.
- **Every test creates its own player** through the API, so tests run in parallel and never depend on
  each other.
- **Time and chance are controlled.** In test mode, an `x-test-now` header runs a request at a chosen
  moment, so 24-hour and 7-day rules are tested in milliseconds. `x-test-outcome` decides whether a
  game round wins or loses. Both are ignored outside test mode.
- **Locators work the way people do,** by role and label (`getByRole('form', { name: 'Deposit' })`).
  Test IDs are used only for balances, which have no label of their own.
- **Every test is tagged with the rules it covers,** so coverage for a rule is one `--grep` away.
- **Every refusal also checks that nothing changed:** a refused deposit leaves the balance and the
  ledger as they were.
- **The ledger is replayed** from zero after a busy session and must land exactly on the balances
  shown.
- **No retries locally.** CI retries a failed test once and keeps the trace, so a flaky test is visible,
  not hidden.
