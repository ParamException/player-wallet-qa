import { expect, test } from '../support/fixtures';
import { WalletPage } from '../pages/wallet-page';

test.describe('Wallet', () => {
  test('a deposit updates the balance and the history', { tag: ['@smoke', '@DEP-01'] }, async ({ page, createPlayer }) => {
    const player = await createPlayer();
    const wallet = new WalletPage(page);
    await wallet.openAs(player.token);

    await wallet.deposit('50.00');

    await expect(wallet.notice).toHaveText('Deposited $50.00.');
    await expect(wallet.cash).toHaveText('$50.00');
    await expect(wallet.total).toHaveText('$50.00');
    await expect(wallet.transactionRows).toHaveCount(1);
    await expect(wallet.transactionRows.first().getByRole('cell')).toContainText(['Deposit', '$50.00', '$0.00', '$50.00']);
  });

  test('a deposit below the minimum is explained and changes nothing', { tag: '@DEP-01' }, async ({ page, createPlayer }) => {
    const player = await createPlayer();
    const wallet = new WalletPage(page);
    await wallet.openAs(player.token);

    await wallet.deposit('9.99');

    await expect(wallet.error).toHaveText('Deposits must be between 10.00 and 5000.00');
    await expect(wallet.cash).toHaveText('$0.00');
  });

  test('the welcome bonus shows with its wagering progress', { tag: '@DEP-04' }, async ({ page, createPlayer }) => {
    const player = await createPlayer({ welcomeBonus: true });
    const wallet = new WalletPage(page);
    await wallet.openAs(player.token);

    await wallet.deposit('40.00');

    await expect(wallet.notice).toHaveText('Deposited $40.00. Welcome bonus of $40.00 added.');
    await expect(wallet.bonus).toHaveText('$40.00');
    await expect(wallet.total).toHaveText('$80.00');
    await expect(wallet.bonusProgress).toHaveText('Bonus wagering: $0.00 of $400.00');
  });

  test('a withdrawal needs a verified identity', { tag: ['@smoke', '@WDR-01'] }, async ({ page, createPlayer }) => {
    const player = await createPlayer();
    await player.session.fund('50.00');
    const wallet = new WalletPage(page);
    await wallet.openAs(player.token);

    await wallet.withdraw('20.00');
    await expect(wallet.error).toHaveText('Verify your identity before withdrawing');
    await expect(wallet.cash).toHaveText('$50.00');

    await wallet.verifyIdentity();
    await expect(wallet.identityStatus).toHaveText('Verified');
    await wallet.withdraw('20.00');

    await expect(wallet.notice).toHaveText('Withdrew $20.00.');
    await expect(wallet.cash).toHaveText('$30.00');
  });

  test('withdrawing with an active bonus needs the player to accept losing it', { tag: '@WDR-03' }, async ({ page, createPlayer }) => {
    const player = await createPlayer({ verified: true, welcomeBonus: true });
    await player.session.fund('50.00');
    const wallet = new WalletPage(page);
    await wallet.openAs(player.token);

    await wallet.withdraw('20.00');
    await expect(wallet.error).toContainText('forfeits your active bonus of 50.00');
    await expect(wallet.bonus).toHaveText('$50.00');

    await wallet.withdraw('20.00', { forfeitBonus: true });

    await expect(wallet.notice).toHaveText('Withdrew $20.00. Your bonus was forfeited.');
    await expect(wallet.cash).toHaveText('$30.00');
    await expect(wallet.bonus).toHaveText('$0.00');
    await expect(wallet.bonusProgress).toBeHidden();
  });

  for (const { outcome, message, cash } of [
    { outcome: 'win', message: 'You won $20.00.', cash: '$60.00' },
    { outcome: 'lose', message: 'You lost $10.00.', cash: '$40.00' },
  ]) {
    test(`a ${outcome} shows the result and updates the balance`, { tag: '@GAME-03' }, async ({ page, createPlayer }) => {
      const player = await createPlayer();
      await player.session.fund('50.00');
      // The game is random; in test mode this header decides the result.
      await page.setExtraHTTPHeaders({ 'x-test-outcome': outcome });
      const wallet = new WalletPage(page);
      await wallet.openAs(player.token);

      await wallet.play('10.00');

      await expect(wallet.notice).toHaveText(message);
      await expect(wallet.cash).toHaveText(cash);
    });
  }
});
