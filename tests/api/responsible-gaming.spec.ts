import { expect, expectError, test } from '../support/fixtures';
import { DAY, HOUR, later, MINUTE } from '../support/players';

// Each test pins the server clock, so 24-hour rules can be checked in milliseconds rather than days.
const T0 = new Date('2030-03-01T09:00:00Z');
const at = (ms: number) => ({ now: later(T0, ms) });

test.describe('Daily deposit limit', () => {
  test('a first limit applies straight away and blocks deposits above it', { tag: ['@smoke', '@RG-02', '@DEP-03'] }, async ({ createPlayer }) => {
    const { session } = await createPlayer();

    const set = await session.setDailyLimit('50.00', at(0));

    expect(set.status()).toBe(200);
    expect(await set.json()).toMatchObject({ daily: '50.00', remaining: '50.00', pending: null });
    await session.fund('30.00', at(0));
    await expectError(await session.deposit('20.01', at(1 * MINUTE)), 422, 'DAILY_LIMIT_EXCEEDED');
    expect((await session.deposit('20.00', at(2 * MINUTE))).status()).toBe(201);
  });

  test('a refused deposit is refused in full, not partly accepted', { tag: '@DEP-03' }, async ({ createPlayer }) => {
    const { session } = await createPlayer();
    await session.setDailyLimit('50.00', at(0));
    await session.fund('40.00', at(0));

    const refused = await session.deposit('25.00', at(MINUTE));

    await expectError(refused, 422, 'DAILY_LIMIT_EXCEEDED');
    expect((await refused.json()).error.message).toContain('10.00');
    expect((await session.profile(at(MINUTE))).balance.cash).toBe('40.00');
  });

  test('counts deposits over a rolling 24 hours', { tag: '@DEP-03' }, async ({ createPlayer }) => {
    const { session } = await createPlayer();
    await session.setDailyLimit('50.00', at(0));
    await session.fund('50.00', at(0));

    await expectError(await session.deposit('10.00', at(DAY - MINUTE)), 422, 'DAILY_LIMIT_EXCEEDED');
    expect((await session.deposit('10.00', at(DAY))).status()).toBe(201);
  });

  test('a lower limit applies straight away', { tag: '@RG-02' }, async ({ createPlayer }) => {
    const { session } = await createPlayer();
    await session.setDailyLimit('100.00', at(0));

    const lowered = await session.setDailyLimit('40.00', at(HOUR));

    expect(await lowered.json()).toMatchObject({ daily: '40.00', pending: null });
    await expectError(await session.deposit('40.01', at(HOUR)), 422, 'DAILY_LIMIT_EXCEEDED');
  });

  test('a higher limit waits 24 hours before it applies', { tag: ['@smoke', '@RG-02'] }, async ({ createPlayer }) => {
    const { session } = await createPlayer();
    await session.setDailyLimit('50.00', at(0));

    const raised = await session.setDailyLimit('200.00', at(HOUR));

    expect(await raised.json()).toMatchObject({
      daily: '50.00',
      pending: { daily: '200.00', effectiveAt: later(T0, HOUR + DAY).toISOString() },
    });
    await expectError(await session.deposit('60.00', at(HOUR + DAY - MINUTE)), 422, 'DAILY_LIMIT_EXCEEDED');
    expect((await session.deposit('60.00', at(HOUR + DAY))).status()).toBe(201);
    expect((await session.profile(at(HOUR + DAY))).depositLimit).toMatchObject({ daily: '200.00', pending: null });
  });

  test('removing the limit also waits 24 hours', { tag: '@RG-02' }, async ({ createPlayer }) => {
    const { session } = await createPlayer();
    await session.setDailyLimit('50.00', at(0));

    const removed = await session.setDailyLimit(null, at(0));

    expect(await removed.json()).toMatchObject({ daily: '50.00', pending: { daily: null } });
    await expectError(await session.deposit('60.00', at(DAY - MINUTE)), 422, 'DAILY_LIMIT_EXCEEDED');
    expect((await session.deposit('60.00', at(DAY))).status()).toBe(201);
  });

  test('lowering the limit cancels a pending increase', { tag: '@RG-02' }, async ({ createPlayer }) => {
    const { session } = await createPlayer();
    await session.setDailyLimit('50.00', at(0));
    await session.setDailyLimit('200.00', at(0));

    const lowered = await session.setDailyLimit('30.00', at(HOUR));

    expect(await lowered.json()).toMatchObject({ daily: '30.00', pending: null });
    expect((await session.profile(at(2 * DAY))).depositLimit.daily).toBe('30.00');
  });

  test.describe('allowed range', { tag: '@RG-01' }, () => {
    for (const { daily, accepted } of [
      { daily: '9.99', accepted: false },
      { daily: '10.00', accepted: true },
      { daily: '10000.00', accepted: true },
      { daily: '10000.01', accepted: false },
    ]) {
      test(`${accepted ? 'accepts' : 'refuses'} ${daily}`, async ({ createPlayer }) => {
        const { session } = await createPlayer();

        const response = await session.setDailyLimit(daily);

        if (accepted) expect(response.status()).toBe(200);
        else await expectError(response, 422, 'LIMIT_OUT_OF_RANGE');
      });
    }
  });
});

test.describe('Take a break', { tag: '@RG-03' }, () => {
  test('ends the current session and blocks login until the break is over', { tag: '@smoke' }, async ({ api, createPlayer }) => {
    const player = await createPlayer();

    const started = await player.session.takeBreak(7, at(0));

    expect(await started.json()).toEqual({ breakUntil: later(T0, 7 * DAY).toISOString() });
    await expectError(await player.session.me(at(MINUTE)), 401, 'UNAUTHENTICATED');
    await expectError(await api.login(player.email, player.password, at(7 * DAY - MINUTE)), 403, 'ON_BREAK');
    expect((await api.login(player.email, player.password, at(7 * DAY))).status()).toBe(201);
  });

  test('ends every session the player has open', async ({ api, createPlayer }) => {
    const player = await createPlayer();
    const otherDevice = api.as(await api.loginToken(player.email, player.password));

    await player.session.takeBreak(1);

    await expectError(await otherDevice.me(), 401, 'UNAUTHENTICATED');
  });

  test('does not reveal the break to someone with the wrong password', async ({ api, createPlayer }) => {
    const player = await createPlayer();
    await player.session.takeBreak(1, at(0));

    await expectError(await api.login(player.email, 'Wr0ngPassword', at(HOUR)), 401, 'INVALID_CREDENTIALS');
  });

  for (const days of [0, 2, 365, '7', null]) {
    test(`refuses a break of ${JSON.stringify(days)} days`, async ({ createPlayer }) => {
      const { session } = await createPlayer();

      await expectError(await session.takeBreak(days), 400, 'INVALID_BREAK_LENGTH');
      expect((await session.me()).status()).toBe(200);
    });
  }
});
