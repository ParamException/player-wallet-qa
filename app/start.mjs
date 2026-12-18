import { createApp } from './server.mjs';

const port = Number(process.env.PORT ?? 3000);
const testMode = process.env.TEST_MODE === '1';

createApp({ testMode }).listen(port, () => {
  console.log(`Player wallet running at http://localhost:${port}${testMode ? ' (test mode)' : ''}`);
});
