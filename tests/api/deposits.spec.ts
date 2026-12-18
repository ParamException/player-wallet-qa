import { expect, expectError, test } from '../support/fixtures';

test.describe('Deposits', () => {
  test('a deposit adds to cash and is recorded', { tag: ['@smoke', '@DEP-01', '@TXN-01'] }, async ({ createPlayer }) => {
    const { session } = await createPlayer();

    const response = await session.deposit('50.00');

    expect(response.status()).toBe(201);
    expect((await session.profile()).balance).toEqual({ cash: '50.00', bonus: '0.00', total: '50.00' });
    const [latest] = await session.history();
    expect(latest).toMatchObject({ type: 'DEPOSIT', cash: '50.00', bonus: '0.00', cashBalance: '50.00' });
  });

  test.describe('amount limits', { tag: '@DEP-01' }, () => {
    for (const { amount, accepted } of [
      { amount: '0', accepted: false },
      { amount: '9.99', accepted: false },
      { amount: '10.00', accepted: true },
      { amount: '5000.00', accepted: true },
      { amount: '5000.01', accepted: false },
    ]) {
      test(`${accepted ? 'accepts' : 'refuses'} ${amount}`, async ({ createPlayer }) => {
        const { session } = await createPlayer();

        const response = await session.deposit(amount);

        if (accepted) {
          expect(response.status()).toBe(201);
          expect((await session.profile()).balance.cash).toBe(amount);
        } else {
          await expectError(response, 422, 'AMOUNT_OUT_OF_RANGE');
          expect((await session.profile()).balance.cash).toBe('0.00');
        }
      });
    }
  });

  test.describe('amount format', { tag: '@DEP-02' }, () => {
    for (const amount of ['10.001', '-10', 'ten', '', ' 10', '10,00', '1e3', null, true]) {
      test(`refuses ${JSON.stringify(amount)}`, async ({ createPlayer }) => {
        const { session } = await createPlayer();

        await expectError(await session.deposit(amount), 400, 'INVALID_AMOUNT');
        expect(await session.history()).toHaveLength(0);
      });
    }

    test('accepts a JSON number and keeps exact cents', async ({ createPlayer }) => {
      const { session } = await createPlayer();

      await session.fund('10.10');
      expect((await session.deposit(10.2)).status()).toBe(201);

      // 10.10 + 10.20 in floating point is 20.299999999999997.
      expect((await session.profile()).balance.cash).toBe('20.30');
    });
  });

  test.describe('welcome bonus', { tag: ['@DEP-04', '@BON-01'] }, () => {
    test('matches the first deposit 100% when the player opted in', async ({ createPlayer }) => {
      const { session } = await createPlayer({ welcomeBonus: true });

      const result = await session.fund('40.00');

      expect(result.transactions.map((t) => t.type)).toEqual(['DEPOSIT', 'BONUS_CREDIT']);
      expect(result.balance).toEqual({ cash: '40.00', bonus: '40.00', total: '80.00' });
      expect(result.bonus).toEqual({ amount: '40.00', wageringRequired: '400.00', wagered: '0.00', wageringRemaining: '400.00' });
    });

    for (const { deposit, bonus } of [
      { deposit: '100.00', bonus: '100.00' },
      { deposit: '100.01', bonus: '100.00' },
      { deposit: '250.00', bonus: '100.00' },
    ]) {
      test(`is capped at 100.00: a ${deposit} deposit earns ${bonus}`, async ({ createPlayer }) => {
        const { session } = await createPlayer({ welcomeBonus: true });

        const result = await session.fund(deposit);

        expect(result.balance.bonus).toBe(bonus);
      });
    }

    test('is given on the first deposit only', async ({ createPlayer }) => {
      const { session } = await createPlayer({ welcomeBonus: true });

      await session.fund('20.00');
      const second = await session.fund('30.00');

      expect(second.transactions.map((t) => t.type)).toEqual(['DEPOSIT']);
      expect(second.balance.bonus).toBe('20.00');
    });

    test('is not given to a player who did not opt in', async ({ createPlayer }) => {
      const { session } = await createPlayer({ welcomeBonus: false });

      const result = await session.fund('40.00');

      expect(result.balance.bonus).toBe('0.00');
      expect(result.bonus).toBeNull();
    });

    test('still applies when an earlier deposit attempt was refused', async ({ createPlayer }) => {
      const { session } = await createPlayer({ welcomeBonus: true });

      await expectError(await session.deposit('5.00'), 422, 'AMOUNT_OUT_OF_RANGE');
      const result = await session.fund('20.00');

      expect(result.balance.bonus).toBe('20.00');
    });
  });
});
