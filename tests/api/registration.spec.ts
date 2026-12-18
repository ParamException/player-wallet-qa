import { expect, expectError, test } from '../support/fixtures';
import { birthdayYearsBefore, buildPlayer, DAY, later } from '../support/players';

test.describe('Registration', () => {
  test('a new account starts unverified with zero balances', { tag: ['@smoke', '@REG-04'] }, async ({ api }) => {
    const player = buildPlayer();

    const response = await api.register(player);

    expect(response.status()).toBe(201);
    expect(await response.json()).toMatchObject({
      email: player.email,
      verified: false,
      balance: { cash: '0.00', bonus: '0.00', total: '0.00' },
      bonus: null,
      depositLimit: { daily: null, pending: null },
    });
  });

  test.describe('email', { tag: '@REG-01' }, () => {
    test('is refused when already registered, whatever the letter case', async ({ api }) => {
      const first = buildPlayer();
      expect((await api.register(first)).status()).toBe(201);

      const second = await api.register(buildPlayer({ email: first.email.toUpperCase() }));

      await expectError(second, 409, 'EMAIL_TAKEN');
    });

    for (const email of ['plainaddress', 'missing-at.example.com', 'no-domain@', 'no-dot@example', 'two@@example.com', '']) {
      test(`"${email}" is refused as malformed`, async ({ api }) => {
        await expectError(await api.register(buildPlayer({ email })), 400, 'INVALID_EMAIL');
      });
    }
  });

  test.describe('password', { tag: '@REG-02' }, () => {
    const weak = [
      { password: 'abc1234', why: '7 characters, one under the minimum' },
      { password: 'onlyletters', why: 'no number' },
      { password: '12345678', why: 'no letter' },
      { password: `a1${'x'.repeat(127)}`, why: '129 characters, one over the maximum' },
    ];
    for (const { password, why } of weak) {
      test(`is refused when it has ${why}`, async ({ api }) => {
        await expectError(await api.register(buildPlayer({ password })), 400, 'WEAK_PASSWORD');
      });
    }

    for (const { password, why } of [
      { password: 'abcdefg1', why: 'exactly 8 characters' },
      { password: `a1${'x'.repeat(126)}`, why: 'exactly 128 characters' },
    ]) {
      test(`is accepted at ${why}`, async ({ api }) => {
        expect((await api.register(buildPlayer({ password }))).status()).toBe(201);
      });
    }
  });

  test.describe('minimum age of 19', { tag: '@REG-03' }, () => {
    // The server clock is pinned so the boundary doesn't depend on the day the suite runs.
    const today = new Date('2026-06-15T12:00:00Z');

    test('accepts a player whose 19th birthday is today', async ({ api }) => {
      const player = buildPlayer({ dateOfBirth: birthdayYearsBefore(today, 19) });

      expect((await api.register(player, { now: today })).status()).toBe(201);
    });

    test('refuses a player who turns 19 tomorrow', async ({ api }) => {
      const player = buildPlayer({ dateOfBirth: birthdayYearsBefore(later(today, DAY), 19) });

      await expectError(await api.register(player, { now: today }), 422, 'UNDERAGE');
    });

    test('refuses a date of birth in the future', async ({ api }) => {
      const player = buildPlayer({ dateOfBirth: '2026-06-16' });

      await expectError(await api.register(player, { now: today }), 400, 'INVALID_DATE_OF_BIRTH');
    });

    for (const dateOfBirth of ['2003-02-29', '1990-13-01', '1990-04-31', '14/05/1990', '']) {
      test(`refuses "${dateOfBirth}", which is not a real date`, async ({ api }) => {
        await expectError(await api.register(buildPlayer({ dateOfBirth })), 400, 'INVALID_DATE_OF_BIRTH');
      });
    }

    test('accepts 29 February in a leap year', async ({ api }) => {
      expect((await api.register(buildPlayer({ dateOfBirth: '2004-02-29' }))).status()).toBe(201);
    });
  });
});
