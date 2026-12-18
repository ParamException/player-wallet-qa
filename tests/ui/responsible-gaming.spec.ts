import { expect, test } from '../support/fixtures';
import { AuthPage } from '../pages/auth-page';
import { WalletPage } from '../pages/wallet-page';

test.describe('Responsible gaming', () => {
  test('a daily limit is shown and stops a deposit that would go over it', { tag: ['@smoke', '@RG-02', '@DEP-03'] }, async ({ page, createPlayer }) => {
    const player = await createPlayer();
    const wallet = new WalletPage(page);
    await wallet.openAs(player.token);

    await wallet.setDailyLimit('50.00');
    await expect(wallet.notice).toHaveText('Daily deposit limit set to $50.00.');
    await expect(wallet.limitStatus).toHaveText('Daily deposit limit: $50.00 ($0.00 used in the last 24 hours)');

    await wallet.deposit('30.00');
    await expect(wallet.limitStatus).toContainText('$30.00 used');
    await wallet.deposit('25.00');

    await expect(wallet.error).toHaveText('This deposit would go over your daily limit. You can deposit up to 20.00 right now.');
    await expect(wallet.cash).toHaveText('$30.00');
  });

  test('a higher limit is shown as pending, not applied', { tag: '@RG-02' }, async ({ page, createPlayer }) => {
    const player = await createPlayer();
    await player.session.setDailyLimit('50.00');
    const wallet = new WalletPage(page);
    await wallet.openAs(player.token);

    await wallet.setDailyLimit('200.00');

    await expect(wallet.notice).toContainText('Your new limit of $200.00 starts on');
    await expect(wallet.limitPending).toContainText('Your new limit of $200.00 starts on');
    await expect(wallet.limitStatus).toContainText('Daily deposit limit: $50.00');
  });

  test('taking a break logs the player out and keeps them out', { tag: ['@smoke', '@RG-03'] }, async ({ page, createPlayer }) => {
    const player = await createPlayer();
    const wallet = new WalletPage(page);
    const auth = new AuthPage(page);
    await wallet.openAs(player.token);

    await wallet.takeBreak('7 days');

    await expect(auth.notice).toContainText('Your break has started. You can log in again after');
    await expect(auth.loginForm).toBeVisible();

    await auth.login(player.email, player.password);

    await expect(auth.error).toContainText('You are taking a break until');
    await expect(wallet.heading).toBeHidden();
  });
});
