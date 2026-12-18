const TOKEN_KEY = 'wallet-token';

const $ = (selector) => document.querySelector(selector);
const money = (amount) => `$${amount}`;
const utc = (iso) => `${iso.slice(0, 16).replace('T', ' ')} UTC`;

const TYPE_LABELS = {
  DEPOSIT: 'Deposit',
  WITHDRAWAL: 'Withdrawal',
  BET: 'Bet',
  WIN: 'Win',
  BONUS_CREDIT: 'Bonus credited',
  BONUS_CONVERT: 'Bonus converted to cash',
  BONUS_FORFEIT: 'Bonus forfeited',
};

class ApiError extends Error {
  constructor(status, code, message) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

async function api(method, path, body) {
  const headers = { 'content-type': 'application/json' };
  const token = sessionStorage.getItem(TOKEN_KEY);
  if (token) headers.authorization = `Bearer ${token}`;
  const response = await fetch(path, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
  if (response.status === 204) return null;
  const data = await response.json();
  if (!response.ok) throw new ApiError(response.status, data.error?.code, data.error?.message ?? 'Request failed');
  return data;
}

// ---------------------------------------------------------------- messages

function showNotice(text) {
  $('#error').textContent = '';
  $('#notice').textContent = text;
}

function showError(text) {
  $('#notice').textContent = '';
  $('#error').textContent = text;
}

// ---------------------------------------------------------------- views

function showAuth() {
  $('#wallet-view').hidden = true;
  $('#auth-view').hidden = false;
}

async function showWallet() {
  const [profile, transactions] = await Promise.all([api('GET', '/api/me'), api('GET', '/api/me/transactions')]);
  renderProfile(profile);
  renderTransactions(transactions);
  $('#auth-view').hidden = true;
  $('#wallet-view').hidden = false;
}

function renderProfile(profile) {
  $('#player-email').textContent = profile.email;
  $('[data-testid="cash-balance"]').textContent = money(profile.balance.cash);
  $('[data-testid="bonus-balance"]').textContent = money(profile.balance.bonus);
  $('[data-testid="total-balance"]').textContent = money(profile.balance.total);

  const progress = $('[data-testid="bonus-progress"]');
  progress.hidden = !profile.bonus;
  progress.textContent = profile.bonus
    ? `Bonus wagering: ${money(profile.bonus.wagered)} of ${money(profile.bonus.wageringRequired)}`
    : '';
  $('#forfeit-option').hidden = !profile.bonus;
  if (!profile.bonus) $('#withdraw-form').forfeitBonus.checked = false;

  $('[data-testid="identity-status"]').textContent = profile.verified ? 'Verified' : 'Not verified';
  $('#verify').hidden = profile.verified;

  const limit = profile.depositLimit;
  $('[data-testid="limit-status"]').textContent =
    limit.daily === null
      ? 'No daily deposit limit set.'
      : `Daily deposit limit: ${money(limit.daily)} (${money(limit.usedLast24h)} used in the last 24 hours)`;
  const pending = $('[data-testid="limit-pending"]');
  pending.hidden = !limit.pending;
  if (limit.pending) {
    pending.textContent =
      limit.pending.daily === null
        ? `Your limit will be removed on ${utc(limit.pending.effectiveAt)}.`
        : `Your new limit of ${money(limit.pending.daily)} starts on ${utc(limit.pending.effectiveAt)}.`;
  }
}

function renderTransactions(transactions) {
  const body = $('#transactions tbody');
  body.replaceChildren(
    ...transactions.map((t) => {
      const row = document.createElement('tr');
      for (const value of [utc(t.createdAt), TYPE_LABELS[t.type] ?? t.type, money(t.cash), money(t.bonus), money(t.cashBalance)]) {
        const cell = document.createElement('td');
        cell.textContent = value;
        row.append(cell);
      }
      return row;
    }),
  );
  $('#no-transactions').hidden = transactions.length > 0;
}

// ---------------------------------------------------------------- actions

// Runs an action, shows its message, and keeps the screen in step with the server.
async function run(action) {
  showNotice('');
  try {
    const message = await action();
    if (sessionStorage.getItem(TOKEN_KEY)) await showWallet();
    if (message) showNotice(message);
  } catch (error) {
    if (error.status === 401 && sessionStorage.getItem(TOKEN_KEY)) {
      sessionStorage.removeItem(TOKEN_KEY);
      showAuth();
    }
    showError(error.message);
  }
}

async function logIn(email, password) {
  const { token } = await api('POST', '/api/sessions', { email, password });
  sessionStorage.setItem(TOKEN_KEY, token);
}

function onSubmit(selector, handler) {
  const form = $(selector);
  form.addEventListener('submit', (event) => {
    event.preventDefault();
    run(() => handler(form));
  });
}

onSubmit('#register-form', async (form) => {
  const details = {
    email: form.email.value.trim(),
    password: form.password.value,
    dateOfBirth: form.dateOfBirth.value,
    welcomeBonus: form.welcomeBonus.checked,
  };
  await api('POST', '/api/players', details);
  await logIn(details.email, details.password);
  form.reset();
  return 'Your account is ready.';
});

onSubmit('#login-form', async (form) => {
  await logIn(form.email.value.trim(), form.password.value);
  form.reset();
  return null;
});

onSubmit('#deposit-form', async (form) => {
  const result = await api('POST', '/api/me/deposits', { amount: form.amount.value.trim() });
  form.reset();
  const [deposit, bonus] = result.transactions;
  return bonus
    ? `Deposited ${money(deposit.cash)}. Welcome bonus of ${money(bonus.bonus)} added.`
    : `Deposited ${money(deposit.cash)}.`;
});

onSubmit('#withdraw-form', async (form) => {
  const result = await api('POST', '/api/me/withdrawals', {
    amount: form.amount.value.trim(),
    forfeitBonus: form.forfeitBonus.checked,
  });
  form.reset();
  const withdrawal = result.transactions.find((t) => t.type === 'WITHDRAWAL');
  const forfeited = result.transactions.some((t) => t.type === 'BONUS_FORFEIT');
  return `Withdrew ${money(withdrawal.cash.replace('-', ''))}.${forfeited ? ' Your bonus was forfeited.' : ''}`;
});

onSubmit('#play-form', async (form) => {
  const stake = form.stake.value.trim();
  const result = await api('POST', '/api/me/rounds', { stake });
  const converted = result.transactions.find((t) => t.type === 'BONUS_CONVERT');
  const outcome = result.outcome === 'win' ? `You won ${money(result.payout)}.` : `You lost ${money(Number(stake).toFixed(2))}.`;
  return converted ? `${outcome} Bonus wagering complete: ${money(converted.cash)} moved to cash.` : outcome;
});

onSubmit('#limit-form', async (form) => {
  const limit = await api('PUT', '/api/me/deposit-limit', { daily: form.daily.value.trim() });
  form.reset();
  return limit.pending
    ? `Your new limit of ${money(limit.pending.daily)} starts on ${utc(limit.pending.effectiveAt)}.`
    : `Daily deposit limit set to ${money(limit.daily)}.`;
});

$('#remove-limit').addEventListener('click', () =>
  run(async () => {
    const limit = await api('PUT', '/api/me/deposit-limit', { daily: null });
    return limit.pending ? `Your limit will be removed on ${utc(limit.pending.effectiveAt)}.` : 'No daily deposit limit set.';
  }),
);

onSubmit('#break-form', async (form) => {
  if (!form.confirm.checked) throw new ApiError(400, 'CONFIRM_BREAK', 'Tick the box to confirm your break.');
  const { breakUntil } = await api('POST', '/api/me/break', { days: Number(form.days.value) });
  form.reset();
  sessionStorage.removeItem(TOKEN_KEY);
  showAuth();
  return `Your break has started. You can log in again after ${utc(breakUntil)}.`;
});

$('#verify').addEventListener('click', () =>
  run(async () => {
    await api('POST', '/api/me/verify');
    return 'Your identity is verified.';
  }),
);

$('#logout').addEventListener('click', () =>
  run(async () => {
    await api('DELETE', '/api/sessions');
    sessionStorage.removeItem(TOKEN_KEY);
    showAuth();
    return "You're logged out.";
  }),
);

// ---------------------------------------------------------------- start

if (sessionStorage.getItem(TOKEN_KEY)) {
  run(() => null);
} else {
  showAuth();
}
