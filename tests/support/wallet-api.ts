import { expect, type APIRequestContext, type APIResponse } from '@playwright/test';
import type { NewPlayer } from './players';

export type Money = string;

export type Profile = {
  id: string;
  email: string;
  dateOfBirth: string;
  verified: boolean;
  createdAt: string;
  balance: { cash: Money; bonus: Money; total: Money };
  bonus: null | { amount: Money; wageringRequired: Money; wagered: Money; wageringRemaining: Money };
  depositLimit: DepositLimit;
};

export type DepositLimit = {
  daily: Money | null;
  usedLast24h: Money;
  remaining: Money | null;
  pending: null | { daily: Money | null; effectiveAt: string };
};

export type TransactionType = 'DEPOSIT' | 'WITHDRAWAL' | 'BET' | 'WIN' | 'BONUS_CREDIT' | 'BONUS_CONVERT' | 'BONUS_FORFEIT';

export type Transaction = {
  id: string;
  type: TransactionType;
  cash: Money;
  bonus: Money;
  cashBalance: Money;
  bonusBalance: Money;
  createdAt: string;
};

export type MoneyResult = { transactions: Transaction[]; balance: Profile['balance']; bonus: Profile['bonus'] };
export type RoundResult = MoneyResult & { outcome: 'win' | 'lose'; payout: Money };

/** Options every call accepts. `now` pins the server clock for that request (test mode only). */
export type CallOptions = { now?: Date };

const clock = ({ now }: CallOptions = {}): Record<string, string> => (now ? { 'x-test-now': now.toISOString() } : {});

/** Calls that don't need a logged-in player. */
export class WalletApi {
  constructor(private readonly request: APIRequestContext) {}

  register(player: Partial<NewPlayer>, options?: CallOptions): Promise<APIResponse> {
    return this.request.post('/api/players', { data: player, headers: clock(options) });
  }

  login(email: string, password: string, options?: CallOptions): Promise<APIResponse> {
    return this.request.post('/api/sessions', { data: { email, password }, headers: clock(options) });
  }

  async loginToken(email: string, password: string, options?: CallOptions): Promise<string> {
    const response = await this.login(email, password, options);
    expect(response.status(), await response.text()).toBe(201);
    return (await response.json()).token;
  }

  as(token: string): PlayerSession {
    return new PlayerSession(this.request, token);
  }
}

/** Calls made as one logged-in player. */
export class PlayerSession {
  constructor(
    private readonly request: APIRequestContext,
    readonly token: string,
  ) {}

  private headers(options?: CallOptions): Record<string, string> {
    return { authorization: `Bearer ${this.token}`, ...clock(options) };
  }

  me(options?: CallOptions) {
    return this.request.get('/api/me', { headers: this.headers(options) });
  }

  verify() {
    return this.request.post('/api/me/verify', { headers: this.headers() });
  }

  deposit(amount: unknown, options?: CallOptions) {
    return this.request.post('/api/me/deposits', { data: { amount }, headers: this.headers(options) });
  }

  withdraw(amount: unknown, { forfeitBonus, ...options }: CallOptions & { forfeitBonus?: boolean } = {}) {
    return this.request.post('/api/me/withdrawals', { data: { amount, forfeitBonus }, headers: this.headers(options) });
  }

  play(stake: unknown, outcome: 'win' | 'lose', options?: CallOptions) {
    return this.request.post('/api/me/rounds', {
      data: { stake },
      headers: { ...this.headers(options), 'x-test-outcome': outcome },
    });
  }

  setDailyLimit(daily: string | null, options?: CallOptions) {
    return this.request.put('/api/me/deposit-limit', { data: { daily }, headers: this.headers(options) });
  }

  takeBreak(days: unknown, options?: CallOptions) {
    return this.request.post('/api/me/break', { data: { days }, headers: this.headers(options) });
  }

  transactions() {
    return this.request.get('/api/me/transactions', { headers: this.headers() });
  }

  logout() {
    return this.request.delete('/api/sessions', { headers: this.headers() });
  }

  // ------------------------------------------------ shortcuts for setting up state

  async profile(options?: CallOptions): Promise<Profile> {
    const response = await this.me(options);
    expect(response.status(), await response.text()).toBe(200);
    return response.json();
  }

  async history(): Promise<Transaction[]> {
    const response = await this.transactions();
    expect(response.status()).toBe(200);
    return response.json();
  }

  /** Deposits and fails the test straight away if the deposit is refused. */
  async fund(amount: string, options?: CallOptions): Promise<MoneyResult> {
    const response = await this.deposit(amount, options);
    expect(response.status(), await response.text()).toBe(201);
    return response.json();
  }

  async round(stake: string, outcome: 'win' | 'lose'): Promise<RoundResult> {
    const response = await this.play(stake, outcome);
    expect(response.status(), await response.text()).toBe(201);
    return response.json();
  }
}
