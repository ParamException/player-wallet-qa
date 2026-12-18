import type { Locator, Page } from '@playwright/test';

export class AuthPage {
  readonly registerForm: Locator;
  readonly loginForm: Locator;
  readonly error: Locator;
  readonly notice: Locator;

  constructor(private readonly page: Page) {
    this.registerForm = page.getByRole('form', { name: 'Create an account' });
    this.loginForm = page.getByRole('form', { name: 'Log in' });
    this.error = page.getByRole('alert');
    this.notice = page.getByRole('status');
  }

  async goto(): Promise<void> {
    await this.page.goto('/');
  }

  async register(details: { email: string; password: string; dateOfBirth: string; welcomeBonus?: boolean }): Promise<void> {
    const form = this.registerForm;
    await form.getByLabel('Email').fill(details.email);
    await form.getByLabel('Password').fill(details.password);
    await form.getByLabel('Date of birth').fill(details.dateOfBirth);
    await form.getByLabel('Claim the welcome bonus').setChecked(details.welcomeBonus ?? false);
    await form.getByRole('button', { name: 'Create account' }).click();
  }

  async login(email: string, password: string): Promise<void> {
    await this.loginForm.getByLabel('Email').fill(email);
    await this.loginForm.getByLabel('Password').fill(password);
    await this.loginForm.getByRole('button', { name: 'Log in' }).click();
  }
}
