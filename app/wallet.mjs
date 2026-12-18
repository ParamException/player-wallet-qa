// Player wallet business rules. Requirement IDs (REG-01, DEP-03, ...) refer to docs/requirements.md.
//
// Money is held in integer cents so that 0.10 + 0.20 is exactly 0.30. Amounts are written
// dollars_cents for readability: 10_00 is $10.00.
import { randomBytes, randomInt, randomUUID, scryptSync, timingSafeEqual } from 'node:crypto';

const DAY_MS = 24 * 60 * 60 * 1000;

export const RULES = Object.freeze({
  minAgeYears: 19,
  minDepositCents: 10_00,
  maxDepositCents: 5_000_00,
  minWithdrawalCents: 20_00,
  minStakeCents: 1_00,
  maxStakeCents: 100_00,
  winMultiplier: 2,
  welcomeBonusCapCents: 100_00,
  wageringMultiplier: 10,
  minDailyLimitCents: 10_00,
  maxDailyLimitCents: 10_000_00,
  limitIncreaseDelayMs: DAY_MS,
  depositWindowMs: DAY_MS,
  breakDays: [1, 7, 30],
});

export class WalletError extends Error {
  constructor(status, code, message) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

const fail = (status, code, message) => {
  throw new WalletError(status, code, message);
};

// ---------------------------------------------------------------- money

const AMOUNT_PATTERN = /^\d+(\.\d{1,2})?$/;

export function toCents(value, label = 'Amount') {
  const text = typeof value === 'number' ? String(value) : value;
  if (typeof text !== 'string' || !AMOUNT_PATTERN.test(text)) {
    fail(400, 'INVALID_AMOUNT', `${label} must be a number with at most 2 decimal places`);
  }
  const [whole, fraction = ''] = text.split('.');
  const cents = Number(whole) * 100 + Number(fraction.padEnd(2, '0'));
  if (!Number.isSafeInteger(cents)) fail(400, 'INVALID_AMOUNT', `${label} is too large`);
  return cents;
}

export const formatCents = (cents) => (cents / 100).toFixed(2);

const formatUtc = (ms) => `${new Date(ms).toISOString().slice(0, 16).replace('T', ' ')} UTC`;

// ---------------------------------------------------------------- registration helpers

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function checkEmail(email) {
  if (typeof email !== 'string' || !EMAIL_PATTERN.test(email)) {
    fail(400, 'INVALID_EMAIL', 'Enter a valid email address');
  }
}

function checkPassword(password) {
  const strong =
    typeof password === 'string' &&
    password.length >= 8 &&
    password.length <= 128 &&
    /[A-Za-z]/.test(password) &&
    /\d/.test(password);
  if (!strong) fail(400, 'WEAK_PASSWORD', 'Password must be 8 to 128 characters and include a letter and a number');
}

function parseDateOfBirth(value, now) {
  const invalid = () => fail(400, 'INVALID_DATE_OF_BIRTH', 'Enter a real date of birth (YYYY-MM-DD)');
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) invalid();
  const [year, month, day] = value.split('-').map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));
  // Date.UTC rolls 2007-02-29 over to March 1st; a real date survives the round trip.
  if (date.getUTCFullYear() !== year || date.getUTCMonth() !== month - 1 || date.getUTCDate() !== day) invalid();
  if (date.getTime() > now) invalid();
  return { year, month, day };
}

function ageOn({ year, month, day }, now) {
  const today = new Date(now);
  const [thisMonth, thisDay] = [today.getUTCMonth() + 1, today.getUTCDate()];
  const hadBirthday = thisMonth > month || (thisMonth === month && thisDay >= day);
  return today.getUTCFullYear() - year - (hadBirthday ? 0 : 1);
}

const hashPassword = (password, salt) => scryptSync(password, salt, 32);
const DUMMY_SALT = randomBytes(16);
const DUMMY_HASH = hashPassword('not-a-real-password-1', DUMMY_SALT);

// ---------------------------------------------------------------- service

export class WalletService {
  #players = new Map(); // player id -> player
  #playersByEmail = new Map(); // lower-cased email -> player
  #sessions = new Map(); // token -> player id

  // ------------------------------------------------ accounts

  register(body, now) {
    const { email, password, dateOfBirth, welcomeBonus = false } = body;
    checkEmail(email);
    checkPassword(password);
    const dob = parseDateOfBirth(dateOfBirth, now);
    if (typeof welcomeBonus !== 'boolean') fail(400, 'INVALID_WELCOME_BONUS', 'welcomeBonus must be true or false');
    if (ageOn(dob, now) < RULES.minAgeYears) {
      fail(422, 'UNDERAGE', `You must be at least ${RULES.minAgeYears} to register`);
    }
    const emailKey = email.toLowerCase();
    if (this.#playersByEmail.has(emailKey)) fail(409, 'EMAIL_TAKEN', 'An account with this email already exists');

    const salt = randomBytes(16);
    const player = {
      id: randomUUID(),
      email,
      dateOfBirth,
      salt,
      passwordHash: hashPassword(password, salt),
      createdAt: now,
      verified: false,
      cashCents: 0,
      bonusCents: 0,
      welcomeBonusOptIn: welcomeBonus,
      hasDeposited: false,
      bonus: null, // { amountCents, wageringRequiredCents, wageredCents }
      dailyLimitCents: null,
      pendingLimit: null, // { amountCents (null = remove), effectiveAt }
      breakUntil: null,
      transactions: [],
    };
    this.#players.set(player.id, player);
    this.#playersByEmail.set(emailKey, player);
    return this.profile(player, now);
  }

  login(body, now) {
    const { email, password } = body;
    const player = typeof email === 'string' ? this.#playersByEmail.get(email.toLowerCase()) : undefined;
    const attempt = typeof password === 'string' ? password : '';
    // Hash even when the email is unknown, so response time doesn't reveal which emails exist (AUTH-02).
    const matches = player
      ? timingSafeEqual(hashPassword(attempt, player.salt), player.passwordHash)
      : timingSafeEqual(hashPassword(attempt, DUMMY_SALT), DUMMY_HASH) && false;
    if (!player || !matches) fail(401, 'INVALID_CREDENTIALS', 'Incorrect email or password');
    if (player.breakUntil !== null && now < player.breakUntil) {
      fail(403, 'ON_BREAK', `You are taking a break until ${formatUtc(player.breakUntil)}. You can log in after that.`);
    }
    const token = randomBytes(24).toString('hex');
    this.#sessions.set(token, player.id);
    return { token };
  }

  logout(token) {
    this.#sessions.delete(token);
  }

  playerForToken(token) {
    const id = token ? this.#sessions.get(token) : undefined;
    if (!id) fail(401, 'UNAUTHENTICATED', 'Log in to continue');
    return this.#players.get(id);
  }

  verify(player, now) {
    // Stands in for a real identity (KYC) check, which this demo does not perform.
    player.verified = true;
    return this.profile(player, now);
  }

  // ------------------------------------------------ money movement

  deposit(player, amount, now) {
    const cents = toCents(amount, 'Deposit amount');
    if (cents < RULES.minDepositCents || cents > RULES.maxDepositCents) {
      fail(422, 'AMOUNT_OUT_OF_RANGE', `Deposits must be between ${formatCents(RULES.minDepositCents)} and ${formatCents(RULES.maxDepositCents)}`);
    }
    const limit = this.#currentLimit(player, now);
    if (limit !== null) {
      const remaining = Math.max(0, limit - this.#depositedInWindow(player, now));
      if (cents > remaining) {
        fail(422, 'DAILY_LIMIT_EXCEEDED', `This deposit would go over your daily limit. You can deposit up to ${formatCents(remaining)} right now.`);
      }
    }

    const start = player.transactions.length;
    this.#record(player, 'DEPOSIT', cents, 0, now);
    if (!player.hasDeposited) {
      player.hasDeposited = true;
      if (player.welcomeBonusOptIn) {
        const bonus = Math.min(cents, RULES.welcomeBonusCapCents);
        player.bonus = { amountCents: bonus, wageringRequiredCents: bonus * RULES.wageringMultiplier, wageredCents: 0 };
        this.#record(player, 'BONUS_CREDIT', 0, bonus, now);
      }
    }
    return this.#moneyResult(player, start);
  }

  withdraw(player, body, now) {
    if (!player.verified) fail(403, 'VERIFICATION_REQUIRED', 'Verify your identity before withdrawing');
    const cents = toCents(body.amount, 'Withdrawal amount');
    if (cents < RULES.minWithdrawalCents) {
      fail(422, 'AMOUNT_OUT_OF_RANGE', `The minimum withdrawal is ${formatCents(RULES.minWithdrawalCents)}`);
    }
    if (cents > player.cashCents) {
      fail(422, 'INSUFFICIENT_FUNDS', `You can withdraw up to ${formatCents(player.cashCents)}. Bonus funds can't be withdrawn.`);
    }
    if (player.bonus && body.forfeitBonus !== true) {
      fail(409, 'BONUS_FORFEIT_REQUIRED', `Withdrawing now forfeits your active bonus of ${formatCents(player.bonusCents)}. Confirm to continue.`);
    }

    const start = player.transactions.length;
    if (player.bonus) {
      this.#record(player, 'BONUS_FORFEIT', 0, -player.bonusCents, now);
      player.bonus = null;
    }
    this.#record(player, 'WITHDRAWAL', -cents, 0, now);
    return this.#moneyResult(player, start);
  }

  playRound(player, stake, now, outcome = randomInt(100) < 48 ? 'win' : 'lose') {
    const cents = toCents(stake, 'Stake');
    if (cents < RULES.minStakeCents || cents > RULES.maxStakeCents) {
      fail(422, 'AMOUNT_OUT_OF_RANGE', `Stakes must be between ${formatCents(RULES.minStakeCents)} and ${formatCents(RULES.maxStakeCents)}`);
    }
    if (cents > player.cashCents + player.bonusCents) {
      fail(422, 'INSUFFICIENT_FUNDS', 'Your balance is too low for this stake');
    }

    const start = player.transactions.length;
    // Cash is spent before bonus funds (BON-02).
    const fromCash = Math.min(cents, player.cashCents);
    this.#record(player, 'BET', -fromCash, -(cents - fromCash), now);

    const payout = outcome === 'win' ? cents * RULES.winMultiplier : 0;
    if (payout > 0) this.#record(player, 'WIN', payout, 0, now);

    if (player.bonus) {
      player.bonus.wageredCents += cents;
      if (player.bonus.wageredCents >= player.bonus.wageringRequiredCents) {
        this.#record(player, 'BONUS_CONVERT', player.bonusCents, -player.bonusCents, now);
        player.bonus = null;
      } else if (player.bonusCents === 0) {
        player.bonus = null; // BON-04: bonus funds ran out before wagering finished.
      }
    }
    return { outcome, payout: formatCents(payout), ...this.#moneyResult(player, start) };
  }

  // ------------------------------------------------ responsible gaming

  setDailyLimit(player, daily, now) {
    const requested = daily === null ? null : toCents(daily, 'Daily limit');
    if (requested !== null && (requested < RULES.minDailyLimitCents || requested > RULES.maxDailyLimitCents)) {
      fail(422, 'LIMIT_OUT_OF_RANGE', `Daily limit must be between ${formatCents(RULES.minDailyLimitCents)} and ${formatCents(RULES.maxDailyLimitCents)}`);
    }
    const current = this.#currentLimit(player, now);
    const tighter = requested !== null && (current === null || requested <= current);
    if (tighter) {
      // A stricter limit protects the player, so it applies at once (RG-02).
      player.dailyLimitCents = requested;
      player.pendingLimit = null;
    } else if (requested === current) {
      player.pendingLimit = null;
    } else {
      // A looser limit, or removing it, waits out a cooling-off period (RG-02).
      player.pendingLimit = { amountCents: requested, effectiveAt: now + RULES.limitIncreaseDelayMs };
    }
    return this.#limitView(player, now);
  }

  takeBreak(player, days, now) {
    if (!RULES.breakDays.includes(days)) fail(400, 'INVALID_BREAK_LENGTH', 'A break can be 1, 7 or 30 days');
    player.breakUntil = now + days * DAY_MS;
    for (const [token, id] of this.#sessions) {
      if (id === player.id) this.#sessions.delete(token);
    }
    return { breakUntil: new Date(player.breakUntil).toISOString() };
  }

  // ------------------------------------------------ views

  profile(player, now) {
    return {
      id: player.id,
      email: player.email,
      dateOfBirth: player.dateOfBirth,
      verified: player.verified,
      createdAt: new Date(player.createdAt).toISOString(),
      balance: this.#balanceView(player),
      bonus: this.#bonusView(player),
      depositLimit: this.#limitView(player, now),
    };
  }

  transactions(player) {
    return player.transactions.map(transactionView).reverse();
  }

  // ------------------------------------------------ internals

  // The only place balances change, so every change lands in the ledger (TXN-01).
  #record(player, type, cashDelta, bonusDelta, now) {
    player.cashCents += cashDelta;
    player.bonusCents += bonusDelta;
    player.transactions.push({
      id: randomUUID(),
      type,
      cashDelta,
      bonusDelta,
      cashAfter: player.cashCents,
      bonusAfter: player.bonusCents,
      createdAt: now,
    });
  }

  // Applies a pending limit change once its cooling-off period is over.
  #currentLimit(player, now) {
    if (player.pendingLimit && now >= player.pendingLimit.effectiveAt) {
      player.dailyLimitCents = player.pendingLimit.amountCents;
      player.pendingLimit = null;
    }
    return player.dailyLimitCents;
  }

  // Deposits in the rolling 24 hours before `now` (DEP-03).
  #depositedInWindow(player, now) {
    const since = now - RULES.depositWindowMs;
    return player.transactions
      .filter((t) => t.type === 'DEPOSIT' && t.createdAt > since && t.createdAt <= now)
      .reduce((sum, t) => sum + t.cashDelta, 0);
  }

  #moneyResult(player, start) {
    return {
      transactions: player.transactions.slice(start).map(transactionView),
      balance: this.#balanceView(player),
      bonus: this.#bonusView(player),
    };
  }

  #balanceView(player) {
    return {
      cash: formatCents(player.cashCents),
      bonus: formatCents(player.bonusCents),
      total: formatCents(player.cashCents + player.bonusCents),
    };
  }

  #bonusView(player) {
    if (!player.bonus) return null;
    const { amountCents, wageringRequiredCents, wageredCents } = player.bonus;
    return {
      amount: formatCents(amountCents),
      wageringRequired: formatCents(wageringRequiredCents),
      wagered: formatCents(wageredCents),
      wageringRemaining: formatCents(wageringRequiredCents - wageredCents),
    };
  }

  #limitView(player, now) {
    const limit = this.#currentLimit(player, now);
    const used = this.#depositedInWindow(player, now);
    const pending = player.pendingLimit;
    return {
      daily: limit === null ? null : formatCents(limit),
      usedLast24h: formatCents(used),
      remaining: limit === null ? null : formatCents(Math.max(0, limit - used)),
      pending: pending && {
        daily: pending.amountCents === null ? null : formatCents(pending.amountCents),
        effectiveAt: new Date(pending.effectiveAt).toISOString(),
      },
    };
  }
}

function transactionView(t) {
  return {
    id: t.id,
    type: t.type,
    cash: formatCents(t.cashDelta),
    bonus: formatCents(t.bonusDelta),
    cashBalance: formatCents(t.cashAfter),
    bonusBalance: formatCents(t.bonusAfter),
    createdAt: new Date(t.createdAt).toISOString(),
  };
}
