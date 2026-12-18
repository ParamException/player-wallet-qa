import { expect, expectError, test } from '../support/fixtures';

test.describe('Game rounds', () => {
  test('a win pays twice the stake into cash', { tag: ['@smoke', '@GAME-03'] }, async ({ createPlayer }) => {
    const { session } = await createPlayer();
    await session.fund('50.00');

    const result = await session.round('10.00', 'win');

    expect(result).toMatchObject({ outcome: 'win', payout: '20.00' });
    expect(result.transactions.map((t) => [t.type, t.cash])).toEqual([
      ['BET', '-10.00'],
      ['WIN', '20.00'],
    ]);
    expect(result.balance.cash).toBe('60.00');
  });

  test('a loss takes the stake', { tag: '@GAME-03' }, async ({ createPlayer }) => {
    const { session } = await createPlayer();
    await session.fund('50.00');

    const result = await session.round('10.00', 'lose');

    expect(result).toMatchObject({ outcome: 'lose', payout: '0.00' });
    expect(result.balance.cash).toBe('40.00');
  });

  test.describe('stake limits', { tag: '@GAME-01' }, () => {
    for (const { stake, accepted } of [
      { stake: '0.99', accepted: false },
      { stake: '1.00', accepted: true },
      { stake: '100.00', accepted: true },
      { stake: '100.01', accepted: false },
    ]) {
      test(`${accepted ? 'accepts' : 'refuses'} a stake of ${stake}`, async ({ createPlayer }) => {
        const { session } = await createPlayer();
        await session.fund('200.00');

        const response = await session.play(stake, 'lose');

        if (accepted) expect(response.status()).toBe(201);
        else await expectError(response, 422, 'AMOUNT_OUT_OF_RANGE');
      });
    }
  });

  test('refuses a stake larger than the whole balance', { tag: '@GAME-02' }, async ({ createPlayer }) => {
    const { session } = await createPlayer({ welcomeBonus: true });
    await session.fund('10.00'); // cash 10.00 + bonus 10.00

    await expectError(await session.play('20.01', 'lose'), 422, 'INSUFFICIENT_FUNDS');
    expect((await session.play('20.00', 'lose')).status()).toBe(201);
  });
});

test.describe('Bonus wagering', () => {
  test('a stake is paid from cash first, then from bonus funds', { tag: '@BON-02' }, async ({ createPlayer }) => {
    const { session } = await createPlayer({ welcomeBonus: true });
    await session.fund('10.00'); // cash 10.00 + bonus 10.00

    const result = await session.round('15.00', 'lose');

    expect(result.transactions).toEqual([expect.objectContaining({ type: 'BET', cash: '-10.00', bonus: '-5.00' })]);
    expect(result.balance).toEqual({ cash: '0.00', bonus: '5.00', total: '5.00' });
  });

  test('every stake counts toward wagering, win or lose', { tag: '@BON-03' }, async ({ createPlayer }) => {
    const { session } = await createPlayer({ welcomeBonus: true });
    await session.fund('50.00'); // bonus 50.00, wagering 500.00

    await session.round('30.00', 'win');
    const result = await session.round('20.00', 'lose');

    expect(result.bonus).toMatchObject({ wagered: '50.00', wageringRemaining: '450.00' });
  });

  test('the bonus turns into cash once 10 times its value has been wagered', { tag: ['@smoke', '@BON-03'] }, async ({ createPlayer }) => {
    const { session } = await createPlayer({ welcomeBonus: true });
    await session.fund('10.00'); // bonus 10.00, wagering 100.00

    // Nine winning 10.00 rounds: 90.00 wagered, the bonus is still locked.
    for (let round = 1; round <= 9; round++) await session.round('10.00', 'win');
    expect((await session.profile()).bonus).toMatchObject({ wagered: '90.00', wageringRemaining: '10.00' });

    const last = await session.round('10.00', 'win');

    expect(last.transactions.map((t) => t.type)).toEqual(['BET', 'WIN', 'BONUS_CONVERT']);
    expect(last.transactions[2]).toMatchObject({ cash: '10.00', bonus: '-10.00' });
    expect(last.balance).toEqual({ cash: '120.00', bonus: '0.00', total: '120.00' });
    expect(last.bonus).toBeNull();
  });

  test('the bonus closes if its funds run out before wagering is complete', { tag: '@BON-04' }, async ({ createPlayer }) => {
    const { session } = await createPlayer({ welcomeBonus: true, verified: true });
    await session.fund('10.00'); // cash 10.00 + bonus 10.00

    const result = await session.round('20.00', 'lose');

    expect(result.balance).toEqual({ cash: '0.00', bonus: '0.00', total: '0.00' });
    expect(result.bonus).toBeNull();
    // With no bonus left there is nothing to forfeit, so a later withdrawal needs no confirmation.
    await session.fund('30.00');
    expect((await session.withdraw('20.00')).status()).toBe(201);
  });
});
