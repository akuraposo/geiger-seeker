import { createApp } from './app.js';
import { getConfiguredMode } from './coingecko.js';

const PORT = Number(process.env.PORT ?? 8787) || 8787;
const CACHE_TTL_MS = Number(process.env.CACHE_TTL_MS ?? 25_000) || 25_000;

const app = createApp();

app.listen(PORT, '0.0.0.0', () => {
  console.log(
    `[geiger-proxy] listening on http://0.0.0.0:${PORT} (mode=${getConfiguredMode()}, ttl=${CACHE_TTL_MS}ms)`,
  );
});
