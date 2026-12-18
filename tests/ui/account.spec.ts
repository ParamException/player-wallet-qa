import { expect, test } from '../support/fixtures';
import { AuthPage } from '../pages/auth-page';
import { WalletPage } from '../pages/wallet-page';
import { birthdayYearsBefore, buildPlayer } from '../support/players';

test.describe('Account', () => {
  test('a new player can register and lands on an empty wallet', { tag: ['@smoke', '@REG-04'] }, async ({ page }) => {
    const auth = new AuthPage(page);
    const wallet = new WalletPage(page);
    const player = buildPlayer();

    await auth.goto();
    await auth.register(player);

    await expect(wallet.heading).toBeVisible();
    await expect(wallet.notice).toHaveText('Your account is ready.');
    await expect(page.getByText(`Logged in as ${player.email}`)).toBeVisible();
    await expect(wallet.cash).toHaveText('$0.00');
    await expect(wallet.bonus).toHaveText('$0.00');
    await expect(wallet.identityStatus).toHaveText('Not verified');
    await expect(wallet.transactionRows).toHaveCount(0);
    await expect(page.getByText('No transactions yet.')).toBeVisible();
  });

  test('a player under 19 is told why they cannot register', { tag: '@REG-03' }, async ({ page }) => {
    const auth = new AuthPage(page);

    await auth.goto();
    await auth.register(buildPlayer({ dateOfBirth: birthdayYearsBefore(new Date(), 18) }));

    await expect(auth.error).toHaveText('You must be at least 19 to register');
    await expect(auth.registerForm).toBeVisible();
  });

  test('a wrong password shows a message that does not say which part was wrong', { tag: '@AUTH-02' }, async ({ page, createPlayer }) => {
    const player = await createPlayer();
    const auth = new AuthPage(page);

    await auth.goto();
    await auth.login(player.email, 'Wr0ngPassword');

    await expect(auth.error).toHaveText('Incorrect email or password');
    await expect(auth.loginForm).toBeVisible();
  });

  test('a player can log in and log out', { tag: ['@smoke', '@AUTH-01'] }, async ({ page, createPlayer }) => {
    const player = await createPlayer();
    const auth = new AuthPage(page);
    const wallet = new WalletPage(page);

    await auth.goto();
    await auth.login(player.email, player.password);
    await expect(wallet.heading).toBeVisible();

    await wallet.logout();

    await expect(auth.notice).toHaveText("You're logged out.");
    await expect(auth.loginForm).toBeVisible();
    await expect(wallet.heading).toBeHidden();
  });
});
