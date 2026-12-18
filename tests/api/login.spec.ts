import { expect, expectError, test } from '../support/fixtures';
import { uniqueEmail } from '../support/players';

test.describe('Login and sessions', () => {
  test('a registered player can log in and see their account', { tag: ['@smoke', '@AUTH-01'] }, async ({ api, createPlayer }) => {
    const player = await createPlayer();

    const token = await api.loginToken(player.email.toUpperCase(), player.password);

    expect((await api.as(token).profile()).email).toBe(player.email);
  });

  test('a wrong password and an unknown email get the same answer', { tag: '@AUTH-02' }, async ({ api, createPlayer }) => {
    // If the two answers differed, anyone could test which emails have accounts.
    const player = await createPlayer();

    const wrongPassword = await api.login(player.email, 'Wr0ngPassword');
    const unknownEmail = await api.login(uniqueEmail('nobody'), player.password);

    await expectError(wrongPassword, 401, 'INVALID_CREDENTIALS');
    await expectError(unknownEmail, 401, 'INVALID_CREDENTIALS');
    expect(await wrongPassword.json()).toEqual(await unknownEmail.json());
  });

  test.describe('protected endpoints', { tag: '@AUTH-01' }, () => {
    test('refuse a request with no token', async ({ request }) => {
      await expectError(await request.get('/api/me'), 401, 'UNAUTHENTICATED');
    });

    test('refuse a made-up token', async ({ api }) => {
      await expectError(await api.as('not-a-real-token').me(), 401, 'UNAUTHENTICATED');
    });

    test('refuse a token after logout', async ({ createPlayer }) => {
      const { session } = await createPlayer();

      expect((await session.logout()).status()).toBe(204);

      await expectError(await session.me(), 401, 'UNAUTHENTICATED');
    });
  });
});
