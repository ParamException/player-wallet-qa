import { expect, type Locator, type Page } from '@playwright/test';

export class WalletPage {
  readonly heading: Locator;
  readonly cash: Locator;
  readonly bonus: Locator;
  readonly total: Locator;
  readonly bonusProgress: Locator;
  readonly identityStatus: Locator;
  readonly limitStatus: Locator;
  readonly limitPending: Locator;
  readonly transactionRows: Locator;
  readonly error: Locator;
  readonly notice: Locator;

  constructor(private readonly page: Page) {
    this.heading = page.getByRole('heading', { name: 'Your wallet' });
    this.cash = page.getByTestId('cash-balance');
    this.bonus = page.getByTestId('bonus-balance');
    this.total = page.getByTestId('total-balance');
    this.bonusProgress = page.getByTestId('bonus-progress');
    this.identityStatus = page.getByTestId('identity-status');
    this.limitStatus = page.getByTestId('limit-status');
    this.limitPending = page.getByTestId('limit-pending');
    this.transactionRows = page.getByRole('table', { name: 'Transaction history' }).locator('tbody tr');
    this.error = page.getByRole('alert');
    this.notice = page.getByRole('status');
  }

  /**
   * Opens the wallet already logged in, using a session created through the API.
   * Logging in through the form is covered by its own tests; repeating it here would only slow these down.
   */
  async openAs(token: string): Promise<void> {
    await this.page.addInitScript((value) => {
      if (!sessionStorage.getItem('wallet-token')) sessionStorage.setItem('wallet-token', value);
    }, token);
    await this.page.goto('/');
    await expect(this.heading).toBeVisible();
  }

  async deposit(amount: string): Promise<void> {
    const form = this.page.getByRole('form', { name: 'Deposit' });
    await form.getByLabel('Deposit amount').fill(amount);
    await form.getByRole('button', { name: 'Deposit', exact: true }).click();
  }

  async withdraw(amount: string, { forfeitBonus = false } = {}): Promise<void> {
    const form = this.page.getByRole('form', { name: 'Withdraw' });
    await form.getByLabel('Withdrawal amount').fill(amount);
    if (forfeitBonus) await form.getByLabel('forfeits my active bonus').check();
    await form.getByRole('button', { name: 'Withdraw', exact: true }).click();
  }

  async play(stake: string): Promise<void> {
    const form = this.page.getByRole('form', { name: 'Play a round' });
    await form.getByLabel('Stake').fill(stake);
    await form.getByRole('button', { name: 'Play', exact: true }).click();
  }

  async verifyIdentity(): Promise<void> {
    await this.page.getByRole('button', { name: 'Verify identity' }).click();
  }

  async setDailyLimit(amount: string): Promise<void> {
    const form = this.page.getByRole('form', { name: 'Daily deposit limit' });
    await form.getByLabel('New daily limit').fill(amount);
    await form.getByRole('button', { name: 'Save limit' }).click();
  }

  async takeBreak(length: '1 day' | '7 days' | '30 days'): Promise<void> {
    const form = this.page.getByRole('form', { name: 'Take a break' });
    await form.getByLabel('Break length').selectOption({ label: length });
    await form.getByLabel("I understand I can't log in").check();
    await form.getByRole('button', { name: 'Start break' }).click();
  }

  async logout(): Promise<void> {
    await this.page.getByRole('button', { name: 'Log out' }).click();
  }
}
