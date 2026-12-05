# GEIGER (`geiger-seeker`) — Shared Build Contract (`CONTRACT.md`)

**Repo Root:** `F:\hackaton\seeker-coingecko`
- **Mobile App (Native Android Expo / Solana Mobile):** `F:\hackaton\seeker-coingecko\geiger-seeker\`
- **Zero-Key CoinGecko Proxy Backend:** `F:\hackaton\seeker-coingecko\geiger-proxy\`
- **Solana dApp Store Kit:** `F:\hackaton\seeker-coingecko\dapp-store\`
- **Design System & Stitch Exports:** `F:\hackaton\seeker-coingecko\design\`
- **Reproducible Verification Scripts:** `F:\hackaton\seeker-coingecko\scripts\`

---

## 1. Security & Attribution Non-Negotiables
1. **ZERO API KEYS IN APK OR REPO:**
   - `geiger-seeker` ONLY reads `EXPO_PUBLIC_PROXY_URL` (default `http://10.0.2.2:8787` for Android Emulator / `http://localhost:8787` for web preview, configurable in Vault settings or `.env`).
   - `geiger-proxy` reads `COINGECKO_API_KEY` (optional: Pro/Analyst or Demo) and `SOLANA_RPC_URL` (default `https://api.mainnet-beta.solana.com`) strictly on the server.
   - Automatic fallback: when `COINGECKO_API_KEY` is absent or returns 401/429, `geiger-proxy` transparently falls back to CoinGecko's public onchain API (`https://api.geckoterminal.com/api/v2`) and public `https://api.coingecko.com/api/v3` with 20s in-memory TTL caching + graceful stale-while-revalidate so judges NEVER hit a broken screen.
2. **MANDATORY COINGECKO ATTRIBUTION:**
   - Every data-bearing screen (`Reticle`, `Radar`, `Sentinel`, `Vault`) MUST render the CoinGecko attribution footer (`Powered by CoinGecko` + clickable link to `https://www.coingecko.com?utm_source=geiger-seeker&utm_medium=referral`).

---

## 2. Backend Proxy API Contract (`geiger-proxy` on Port `8787`)

All responses include:
```json
{
  "ok": true,
  "source": "coingecko-pro" | "coingecko-demo" | "coingecko-public",
  "attribution": {
    "label": "Powered by CoinGecko",
    "url": "https://www.coingecko.com?utm_source=geiger-seeker&utm_medium=referral"
  },
  "fetchedAt": "2026-12-05T07:45:00.000Z"
}
```

### Endpoints:
1. `GET /health`
   - Returns `{ ok: true, service: "geiger-proxy", mode: "pro"|"demo"|"public", cacheEntries: number, uptimeSec: number }`.
2. `GET /api/token/:mint`
   - Fetches CoinGecko/GeckoTerminal token overview (`?include=top_pools`), `/info`, `/pools?page=1`, AND runs Solana RPC checks (`getAccountInfo` jsonParsed for `mintAuthority`, `freezeAuthority`, Token-2022 `permanentDelegate`/`transferFeeConfig`, plus `getTokenLargestAccounts` for `top10Pct`).
   - Computes deterministic **Radiation Score (`0–100`)** and `level`: `"CLEAN"` (`0-25`), `"CAUTION"` (`26-64`), `"HAZARD"` (`65-100`), plus `breakdown` array of human-readable risk factors.
   - Response shape:
     ```ts
     export interface TokenAuditResponse {
       ok: true;
       source: string;
       attribution: { label: string; url: string };
       fetchedAt: string;
       token: {
         mint: string;
         symbol: string;
         name: string;
         imageUrl: string | null;
         priceUsd: number;
         priceChange24h: number;
         fdvUsd: number | null;
         marketCapUsd: number | null;
         volume24hUsd: number;
         verifiedInfo: boolean;
       };
       topPool: {
         address: string;
         name: string;
         dex: string;
         reserveUsd: number;
         poolCreatedAt: string | null;
         ageHours: number | null;
         buys1h: number;
         sells1h: number;
         buys24h: number;
         sells24h: number;
         sellPressurePct: number;
       } | null;
       rpcAudit: {
         tokenProgram: 'spl-token' | 'token-2022' | 'unknown';
         mintAuthorityActive: boolean | null;
         freezeAuthorityActive: boolean | null;
         permanentDelegateActive: boolean;
         transferFeeBps: number | null;
         top10HolderPct: number | null;
       };
       radiation: {
         score: number; // 0-100
         level: 'CLEAN' | 'CAUTION' | 'HAZARD';
         summary: string;
         factors: Array<{
           id: string;
           label: string;
           points: number;
           maxPoints: number;
           severity: 'clean' | 'caution' | 'hazard';
           detail: string;
         }>;
       };
     }
     ```
3. `GET /api/pool/:pool/ohlcv`
   - Returns last 24 hourly candles: `{ ok, candles: Array<{ ts: number; open: number; high: number; low: number; close: number; volume: number }>, source, attribution, fetchedAt }`.
4. `GET /api/pool/:pool/trades`
   - Returns recent trades (up to 12): `{ ok, trades: Array<{ txHash: string; kind: 'buy'|'sell'; volumeUsd: number; priceUsd: number; timestamp: string }>, source, attribution, fetchedAt }`.
5. `GET /api/radar?tab=trending|new`
   - Returns curated long-tail Solana pools with pre-scored Radiation Score (`score`, `level`, `mint`, `symbol`, `name`, `poolAddress`, `dex`, `priceUsd`, `priceChange24h`, `reserveUsd`, `ageHours`, `buys1h`, `sells1h`, `sellPressurePct`).
6. `GET /api/search?q=<query>`
   - Searches CoinGecko/GeckoTerminal Solana pools/tokens and returns the same normalized `RadarPoolItem[]` shape.
7. `GET /api/fx?vs=usd,eur,idr,sgd,jpy`
   - Returns live SOL, USDC, JUP, and SKR prices in USD + requested fiat rates (`rates: Record<string, number>`).
8. `GET /api/wallet/:address/seeker?cluster=devnet|mainnet-beta`
   - Checks SOL balance, checks Token-2022 accounts for Seeker Genesis Token (`SGT`) metadata/mint presence, and checks `$SKR` SPL token balance. Returns `{ ok, address, cluster, solBalance, sgtVerified: boolean, sgtDetail: string, skrBalance: number }`.

---

## 3. Frontend Mobile App Contract (`geiger-seeker`)
- **4-Tab Hardware Dock (`app/(tabs)/`):**
  1. `index.tsx` -> **RETICLE** (Live Camera QR HUD + Lens Targets drawer + Clipboard Paste + Radiation Score OLED + Geiger Haptics + 2x2 Matrix + Authority Strip + 24h SVG Sparkline + Recent Trades + **Hold-to-Stamp Audit (MWA SPL Memo)** / **Audited Solana Pay** + Arm Sentinel + Share Field Card).
  2. `radar.tsx` -> **RADAR** (Pinned Seeker Ecosystem Strip `SOL / SKR / JUP` + Search 51M+ tokens + Accelerometer **Shake-to-Sweep** + manual **Sweep Pools** button + `Trending Pools` / `New Pools` tabs -> tap any pool opens it directly in `Reticle`).
  3. `sentinel.tsx` -> **SENTINEL** (AsyncStorage watchlist + per-token thresholds `LIQ -20%`, `PRICE ±15%`, `SELL >3X` + live proxy diff check + `expo-notifications` local alerts + 1-tap **"FIRE TEST ALERT"** button).
  4. `vault.tsx` -> **VAULT** (MWA Connect / Reauthorize / Disconnect via `@wallet-ui/react-native-web3js` + Devnet/Mainnet cluster toggle + Fiat currency toggle `USD/EUR/IDR/SGD/JPY` + Proxy URL status/override + **Seeker Genesis Token (SGT)** card + **`$SKR`** balance + 1-tap Devnet Airdrop + persisted On-Chain Audit & Pay Receipts with Solana Explorer links + Share Card).
- **Deep Link / Share Intake:** `geiger-seeker://scan?mint=<mint>` and `solana:<recipient>?amount=...&spl-token=...` parsed into `Reticle`.
- **Android Build:** `app.json` updated to `name: "GEIGER"`, `package: "com.geiger.seeker"`, `CAMERA` & `VIBRATE` & `POST_NOTIFICATIONS` permissions configured cleanly so `npx expo prebuild --platform android` and `.\gradlew.bat assembleRelease` (or `assembleDebug`) produce an installable APK!
