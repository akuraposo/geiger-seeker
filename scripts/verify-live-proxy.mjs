#!/usr/bin/env node
/**
 * Live end-to-end verification script for geiger-proxy.
 * Exercises all 8 API routes + Base58 validation against real CoinGecko/GeckoTerminal
 * and Solana RPC endpoints.
 */

const PROXY_URL = (process.env.PROXY_URL || 'http://127.0.0.1:8787').replace(/\/$/, '');
const BONK_MINT = 'DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263';
const SAMPLE_WALLET = 'vines1vzrYbzLMRdu58ou5XTby4qAqVRLmqo36NKPTg';

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function requestJson(path) {
  const url = `${PROXY_URL}${path}`;
  const res = await fetch(url, { signal: AbortSignal.timeout(40000) });
  const text = await res.text();
  let json;
  try {
    json = JSON.parse(text);
  } catch {
    throw new Error(`Non-JSON response from ${path} (${res.status}): ${text.slice(0, 200)}`);
  }
  return { status: res.status, headers: res.headers, json };
}

function assert(condition, message, detail) {
  if (!condition) {
    const suffix = detail ? ` | detail=${JSON.stringify(detail)}` : '';
    throw new Error(`Assertion failed: ${message}${suffix}`);
  }
}

async function main() {
  console.log(`\n=== GEIGER Proxy Live Verification (${PROXY_URL}) ===\n`);

  // 1. /health
  const health = await requestJson('/health');
  assert(health.status === 200 && health.json.ok === true, '/health must return 200 ok:true');
  assert(health.json.service === 'geiger-proxy', '/health service mismatch');
  console.log('[1/9] GET /health ->', JSON.stringify(health.json));

  // 2. /api/token/:mint (BONK)
  const token = await requestJson(`/api/token/${BONK_MINT}`);
  assert(token.status === 200 && token.json.ok === true, '/api/token/:mint failed', {
    status: token.status,
    body: token.json,
  });
  assert(token.json.token?.mint === BONK_MINT, 'BONK mint mismatch');
  assert(typeof token.json.radiation?.score === 'number', 'Missing radiation.score');
  assert(token.json.rpcAudit?.tokenProgram === 'spl-token', 'BONK should be spl-token');
  assert(token.json.attribution?.label === 'Powered by CoinGecko', 'Missing CoinGecko attribution');
  const topPoolAddr = token.json.topPool?.address;
  assert(Boolean(topPoolAddr), 'Missing topPool.address on BONK');
  console.log(
    '[2/9] GET /api/token/BONK ->',
    JSON.stringify({
      source: token.json.source,
      symbol: token.json.token.symbol,
      priceUsd: token.json.token.priceUsd,
      topPool: topPoolAddr,
      reserveUsd: token.json.topPool.reserveUsd,
      rpcAudit: token.json.rpcAudit,
      radiation: {
        score: token.json.radiation.score,
        level: token.json.radiation.level,
      },
    }),
  );

  await sleep(3000);

  // 3. /api/pool/:pool/ohlcv
  const ohlcv = await requestJson(`/api/pool/${topPoolAddr}/ohlcv`);
  assert(ohlcv.status === 200 && ohlcv.json.ok === true, '/api/pool/:pool/ohlcv failed', {
    status: ohlcv.status,
    body: ohlcv.json,
  });
  assert(Array.isArray(ohlcv.json.candles) && ohlcv.json.candles.length > 0, 'Empty OHLCV candles');
  console.log(
    '[3/9] GET /api/pool/:pool/ohlcv ->',
    JSON.stringify({
      source: ohlcv.json.source,
      candleCount: ohlcv.json.candles.length,
      latestCandle: ohlcv.json.candles[ohlcv.json.candles.length - 1],
    }),
  );

  await sleep(3000);

  // 4. /api/pool/:pool/trades
  const trades = await requestJson(`/api/pool/${topPoolAddr}/trades`);
  assert(trades.status === 200 && trades.json.ok === true, '/api/pool/:pool/trades failed', {
    status: trades.status,
    body: trades.json,
  });
  assert(Array.isArray(trades.json.trades) && trades.json.trades.length > 0, 'Empty trades list');
  console.log(
    '[4/9] GET /api/pool/:pool/trades ->',
    JSON.stringify({
      source: trades.json.source,
      tradeCount: trades.json.trades.length,
      sampleTrade: trades.json.trades[0],
    }),
  );

  await sleep(3000);

  // 5. /api/radar?tab=trending
  const trending = await requestJson('/api/radar?tab=trending');
  assert(
    trending.status === 200 && trending.json.ok === true,
    '/api/radar?tab=trending failed',
    { status: trending.status, body: trending.json },
  );
  assert(Array.isArray(trending.json.pools) && trending.json.pools.length > 0, 'Empty trending pools');
  console.log(
    '[5/9] GET /api/radar?tab=trending ->',
    JSON.stringify({
      source: trending.json.source,
      count: trending.json.pools.length,
      firstPool: trending.json.pools[0],
    }),
  );

  await sleep(3000);

  // 6. /api/radar?tab=new
  const newest = await requestJson('/api/radar?tab=new');
  assert(newest.status === 200 && newest.json.ok === true, '/api/radar?tab=new failed', {
    status: newest.status,
    body: newest.json,
  });
  assert(Array.isArray(newest.json.pools) && newest.json.pools.length > 0, 'Empty new pools');
  console.log(
    '[6/9] GET /api/radar?tab=new ->',
    JSON.stringify({
      source: newest.json.source,
      count: newest.json.pools.length,
      firstPool: newest.json.pools[0],
    }),
  );

  await sleep(3000);

  // 7. /api/search?q=JUP
  const search = await requestJson('/api/search?q=JUP');
  assert(search.status === 200 && search.json.ok === true, '/api/search?q=JUP failed', {
    status: search.status,
    body: search.json,
  });
  assert(Array.isArray(search.json.pools) && search.json.pools.length > 0, 'Empty search results for JUP');
  console.log(
    '[7/9] GET /api/search?q=JUP ->',
    JSON.stringify({
      source: search.json.source,
      count: search.json.pools.length,
      firstMatch: search.json.pools[0],
    }),
  );

  await sleep(3000);

  // 8. /api/fx?vs=usd,eur,idr,sgd,jpy
  const fx = await requestJson('/api/fx?vs=usd,eur,idr,sgd,jpy');
  assert(fx.status === 200 && fx.json.ok === true, '/api/fx failed', {
    status: fx.status,
    body: fx.json,
  });
  assert(fx.json.pricesUsd?.SOL > 0, 'Missing SOL USD price');
  assert(fx.json.rates?.idr > 0, 'Missing IDR FX rate');
  console.log(
    '[8/9] GET /api/fx?vs=usd,eur,idr,sgd,jpy ->',
    JSON.stringify({
      source: fx.json.source,
      pricesUsd: fx.json.pricesUsd,
      rates: fx.json.rates,
    }),
  );

  // 9. /api/wallet/:address/seeker?cluster=mainnet-beta + invalid address check
  const wallet = await requestJson(`/api/wallet/${SAMPLE_WALLET}/seeker?cluster=mainnet-beta`);
  assert(wallet.status === 200 && wallet.json.ok === true, '/api/wallet/:address/seeker failed');
  assert(typeof wallet.json.solBalance === 'number', 'Missing solBalance');
  assert(typeof wallet.json.sgtVerified === 'boolean', 'Missing sgtVerified');
  assert(typeof wallet.json.skrBalance === 'number', 'Missing skrBalance');
  console.log(
    '[9/9] GET /api/wallet/:address/seeker ->',
    JSON.stringify({
      address: wallet.json.address,
      cluster: wallet.json.cluster,
      solBalance: wallet.json.solBalance,
      sgtVerified: wallet.json.sgtVerified,
      sgtDetail: wallet.json.sgtDetail,
      skrBalance: wallet.json.skrBalance,
    }),
  );

  // Input validation check
  const badMint = await requestJson('/api/token/invalid_mint_0OIl');
  assert(badMint.status === 400 && badMint.json.ok === false, 'Invalid mint must return HTTP 400');
  console.log('[EXTRA] Invalid Base58 validation -> HTTP 400 ok:false verified');

  // Cache hit check
  const cachedHealth = await requestJson('/api/fx?vs=usd,eur,idr,sgd,jpy');
  console.log('[EXTRA] Second /api/fx X-Geiger-Cache header ->', cachedHealth.headers.get('x-geiger-cache'));

  console.log('\nALL LIVE PROXY CHECKS PASSED!\n');
}

main().catch((err) => {
  console.error('\nVERIFICATION FAILED:', err);
  process.exit(1);
});
