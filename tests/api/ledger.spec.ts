import { expect, test } from '../support/fixtures';
import { cents } from '../support/players';

test.describe('Transaction ledger', () => {
  test('every balance change is recorded, and the records add up to the balance', { tag: ['@smoke', '@TXN-01', '@TXN-02'] }, async ({ createPlayer }) => {
    const { session } = await createPlayer({ verified: true, welcomeBonus: true });

    // A busy session that touches every kind of transaction except BONUS_CONVERT.
    await session.fund('50.00'); // DEPOSIT + BONUS_CREDIT
    await session.round('30.00', 'lose'); // BET
    await session.round('10.00', 'win'); // BET + WIN
    await session.round('35.00', 'lose'); // BET: 30.00 from cash, 5.00 from bonus funds
    await session.fund('40.00'); // DEPOSIT
    const withdrawal = await session.withdraw('25.00', { forfeitBonus: true }); // BONUS_FORFEIT + WITHDRAWAL
    expect(withdrawal.status()).toBe(201);

    const { balance } = await session.profile();
    const history = await session.history();
    const oldestFirst = [...history].reverse();

    expect(oldestFirst.map((t) => t.type)).toEqual([
      'DEPOSIT', 'BONUS_CREDIT', 'BET', 'BET', 'WIN', 'BET', 'DEPOSIT', 'BONUS_FORFEIT', 'WITHDRAWAL',
    ]);

    // Replaying the ledger from zero must land exactly on the balance the player sees.
    let cash = 0;
    let bonus = 0;
    for (const entry of oldestFirst) {
      cash += cents(entry.cash);
      bonus += cents(entry.bonus);
      expect(cents(entry.cashBalance), `cash after ${entry.type}`).toBe(cash);
      expect(cents(entry.bonusBalance), `bonus after ${entry.type}`).toBe(bonus);
    }
    expect(cash).toBe(cents(balance.cash));
    expect(bonus).toBe(cents(balance.bonus));
    expect(balance).toEqual({ cash: '15.00', bonus: '0.00', total: '15.00' });
  });

  test('lists the newest transaction first', { tag: '@TXN-01' }, async ({ createPlayer }) => {
    const { session } = await createPlayer();
    await session.fund('10.00');
    await session.fund('20.00');

    const history = await session.history();

    expect(history.map((t) => t.cash)).toEqual(['20.00', '10.00']);
  });
});
