import express from 'express';
import { fileURLToPath } from 'node:url';
import { WalletError, WalletService } from './wallet.mjs';

const sendError = (res, status, code, message) => res.status(status).json({ error: { code, message } });

/**
 * Builds the wallet app. With testMode on, two request headers let automated tests control
 * what they otherwise couldn't:
 *   x-test-now: <ISO date>      run the request as if it were that moment (cooling-off periods, breaks)
 *   x-test-outcome: win | lose  decide the result of a game round
 * Both are ignored outside test mode.
 */
export function createApp({ testMode = false, wallet = new WalletService() } = {}) {
  const app = express();
  app.use(express.json());
  app.use(express.static(fileURLToPath(new URL('./public', import.meta.url))));

  app.use((req, res, next) => {
    req.now = Date.now();
    if (testMode) {
      const pinned = req.get('x-test-now');
      if (pinned) {
        req.now = Date.parse(pinned);
        if (Number.isNaN(req.now)) return sendError(res, 400, 'BAD_TEST_CLOCK', 'x-test-now must be an ISO date');
      }
      const outcome = req.get('x-test-outcome');
      if (outcome === 'win' || outcome === 'lose') req.forcedOutcome = outcome;
    }
    next();
  });

  const signedIn = (req, res, next) => {
    req.token = req.get('authorization')?.replace(/^Bearer\s+/i, '');
    req.player = wallet.playerForToken(req.token);
    next();
  };
  const body = (req) => req.body ?? {};

  app.get('/api/health', (req, res) => res.json({ status: 'ok' }));

  app.post('/api/players', (req, res) => res.status(201).json(wallet.register(body(req), req.now)));
  app.post('/api/sessions', (req, res) => res.status(201).json(wallet.login(body(req), req.now)));
  app.delete('/api/sessions', signedIn, (req, res) => {
    wallet.logout(req.token);
    res.status(204).end();
  });

  app.get('/api/me', signedIn, (req, res) => res.json(wallet.profile(req.player, req.now)));
  app.post('/api/me/verify', signedIn, (req, res) => res.json(wallet.verify(req.player, req.now)));
  app.get('/api/me/transactions', signedIn, (req, res) => res.json(wallet.transactions(req.player)));

  app.post('/api/me/deposits', signedIn, (req, res) =>
    res.status(201).json(wallet.deposit(req.player, body(req).amount, req.now)),
  );
  app.post('/api/me/withdrawals', signedIn, (req, res) =>
    res.status(201).json(wallet.withdraw(req.player, body(req), req.now)),
  );
  app.post('/api/me/rounds', signedIn, (req, res) =>
    res.status(201).json(wallet.playRound(req.player, body(req).stake, req.now, req.forcedOutcome)),
  );

  app.put('/api/me/deposit-limit', signedIn, (req, res) =>
    res.json(wallet.setDailyLimit(req.player, body(req).daily, req.now)),
  );
  app.post('/api/me/break', signedIn, (req, res) => res.json(wallet.takeBreak(req.player, body(req).days, req.now)));

  app.use('/api', (req, res) => sendError(res, 404, 'NOT_FOUND', 'No such endpoint'));

  app.use((err, req, res, next) => {
    if (err instanceof WalletError) return sendError(res, err.status, err.code, err.message);
    if (err.type === 'entity.parse.failed') return sendError(res, 400, 'BAD_JSON', 'Request body must be valid JSON');
    console.error(err);
    return sendError(res, 500, 'INTERNAL', 'Something went wrong');
  });

  return app;
}
