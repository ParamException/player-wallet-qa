import { expect, expectError, test } from '../support/fixtures';

test.describe('Withdrawals', () => {
  test('a verified player can withdraw cash', { tag: ['@smoke', '@WDR-02'] }, async ({ createPlayer }) => {
    const { session } = await createPlayer({ verified: true });
    await session.fund('100.00');

    const response = await session.withdraw('40.00');

    expect(response.status()).toBe(201);
    expect((await session.profile()).balance.cash).toBe('60.00');
    const [latest] = await session.history();
    expect(latest).toMatchObject({ type: 'WITHDRAWAL', cash: '-40.00', cashBalance: '60.00' });
  });

  test('is refused until the player has verified their identity', { tag: '@WDR-01' }, async ({ createPlayer }) => {
    const { session } = await createPlayer({ verified: false });
    await session.fund('100.00');

    await expectError(await session.withdraw('40.00'), 403, 'VERIFICATION_REQUIRED');

    expect((await session.profile()).balance.cash).toBe('100.00');
  });

  test.describe('amount', { tag: '@WDR-02' }, () => {
    for (const { amount, accepted } of [
      { amount: '19.99', accepted: false },
      { amount: '20.00', accepted: true },
      { amount: '100.00', accepted: true },
    ]) {
      test(`${accepted ? 'accepts' : 'refuses'} ${amount} from a cash balance of 100.00`, async ({ createPlayer }) => {
        const { session } = await createPlayer({ verified: true });
        await session.fund('100.00');

        const response = await session.withdraw(amount);

        if (accepted) expect(response.status()).toBe(201);
        else await expectError(response, 422, 'AMOUNT_OUT_OF_RANGE');
      });
    }

    test('refuses more than the cash balance', async ({ createPlayer }) => {
      const { session } = await createPlayer({ verified: true });
      await session.fund('100.00');

      await expectError(await session.withdraw('100.01'), 422, 'INSUFFICIENT_FUNDS');
    });

    test('cannot include bonus funds', { tag: '@BON-01' }, async ({ createPlayer }) => {
      const { session } = await createPlayer({ verified: true, welcomeBonus: true });
      await session.fund('50.00'); // cash 50.00 + bonus 50.00

      const response = await session.withdraw('60.00', { forfeitBonus: true });

      await expectError(response, 422, 'INSUFFICIENT_FUNDS');
      expect((await session.profile()).balance).toEqual({ cash: '50.00', bonus: '50.00', total: '100.00' });
    });
  });

  test.describe('with an active bonus', { tag: '@WDR-03' }, () => {
    test('asks the player to confirm forfeiting the bonus, and changes nothing', async ({ createPlayer }) => {
      const { session } = await createPlayer({ verified: true, welcomeBonus: true });
      await session.fund('50.00');

      await expectError(await session.withdraw('20.00'), 409, 'BONUS_FORFEIT_REQUIRED');

      const profile = await session.profile();
      expect(profile.balance).toEqual({ cash: '50.00', bonus: '50.00', total: '100.00' });
      expect(profile.bonus).not.toBeNull();
    });

    test('removes the bonus once the player confirms', async ({ createPlayer }) => {
      const { session } = await createPlayer({ verified: true, welcomeBonus: true });
      await session.fund('50.00');

      const response = await session.withdraw('20.00', { forfeitBonus: true });

      expect(response.status()).toBe(201);
      const result = await response.json();
      expect(result.transactions.map((t: { type: string }) => t.type)).toEqual(['BONUS_FORFEIT', 'WITHDRAWAL']);
      expect(result.balance).toEqual({ cash: '30.00', bonus: '0.00', total: '30.00' });
      expect(result.bonus).toBeNull();
    });
  });
});
