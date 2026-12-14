# GEIGER

Native Android token risk scanner for Solana Seeker, powered by CoinGecko.

GEIGER (`com.geiger.seeker`) checks long-tail Solana tokens on Solana Seeker and Mobile Wallet Adapter (MWA) wallets before you sign a transaction. Scan a token QR code with the camera, open a mint address from Telegram or X, or shake the phone to load newly created Solana DEX pools. The app combines live CoinGecko Solana on-chain pool data with Solana RPC authority and holder checks into a deterministic `0-100` Radiation Score. High-risk pools trigger a rapid vibration pattern, armed tokens fire local Android notifications when pool metrics shift, and users can record audit receipts on-chain via SPL Memo or send Solana Pay transfers after checking pool risk.

Built for the Long Tail: Seeker Mobile Apps with CoinGecko Data hackathon (CoinGecko API, Superteam, and Solana Mobile).

## Release and media links

- Installable Android APK (GitHub Release v1.0.0): https://github.com/akuraposo/geiger-seeker/releases/download/v1.0.0/geiger-seeker-v1.0.0.apk
- Live Zero-Key CoinGecko Proxy (Cloudflare Workers HTTPS): https://geiger-seeker-proxy.agoenkcoeg4.workers.dev (`/health`)
- Demo video (1:35, 1080p): https://youtu.be/mrvGpbRWkeU
- Solana dApp Store manifest: [`dapp-store/config.yaml`](./dapp-store/config.yaml)

### Screenshots (Native Android APK on Emulator + Fake Wallet)

| Reticle (Camera HUD & Radiation Deck) | Radar (Shake-to-Sweep Explorer) | Sentinel (Watchdog & Local Alerts) | Vault (MWA, SGT/SKR & Receipts) |
| :---: | :---: | :---: | :---: |
| ![Reticle](./docs/screenshots/mumu-launch.png) | ![Radar](./docs/screenshots/mumu-radar.png) | ![Sentinel](./docs/screenshots/mumu-sentinel.png) | ![Vault](./docs/screenshots/mumu-vault-connected.png) |

## Why GEIGER belongs on a phone

GEIGER uses five Android hardware and OS APIs across four screens (`Reticle`, `Radar`, `Sentinel`, and `Vault`):

1. `Reticle` (`expo-camera`, `expo-haptics`, and Android `Vibration`): A live QR and barcode viewfinder that parses raw Solana mint addresses, `solana:` Pay URIs, and DEX or CoinGecko URLs. For desktop emulator testing without a physical camera feed, a Lens Targets drawer loads `BONK`, `JUP`, `SKR`, a live high-risk new CoinGecko pool, and a Devnet Solana Pay QR. Locking onto a token triggers one of three haptic patterns:
   - `CLEAN (0-25)`: Single light tap (`ImpactFeedbackStyle.Light`).
   - `CAUTION (26-64)`: Double warning pulse (`NotificationFeedbackType.Warning`).
   - `HAZARD (65-100)`: Rapid Geiger-counter vibration burst (`Vibration.vibrate([0, 45, 55, 45, 40, 65, 35, 90])`).
2. `Radar` (`expo-sensors` Accelerometer): Pins live quotes for `SOL`, `SKR`, and `JUP`, searches across 51M+ on-chain tokens, and uses wrist-shake detection (with a manual Sweep button for emulators) to load live `Trending Pools` and `New Pools` with pre-calculated Radiation LEDs.
3. `Sentinel` (`expo-notifications`): Stores per-token alert thresholds in `AsyncStorage` (`LIQ -20%`, `PRICE +-15%`, `SELL >3X`), checks live pool changes against `geiger-proxy`, and sends native Android notifications that deep-link back to `Reticle`. A Fire Test Alert button lets judges test notification delivery and routing in one tap.
4. `Vault` (MWA, `SGT` / `$SKR`, and native `Share`): Manages Mobile Wallet Adapter sessions, switches between `Devnet` and `Mainnet-Beta`, converts prices across five fiat currencies (`USD`, `EUR`, `IDR`, `SGD`, `JPY`), checks Seeker Genesis Token (`SGT`) ownership, values `$SKR` balances, requests Devnet SOL airdrops, and exports on-chain receipts through the Android Share sheet.

## How CoinGecko API is used

CoinGecko market prices and Solana on-chain DEX feeds supply the data on all four screens, including pool search, 24-hour OHLCV sparklines, local fiat conversion, and the server-side Radiation Score.

### Zero-key proxy architecture (`geiger-proxy/`)

An API key bundled inside an Android `.apk` can be extracted from the binary, so GEIGER keeps all credentials on the proxy server:

- The mobile client (`geiger-seeker/`) contains no CoinGecko keys, Pro API URLs, or private RPC credentials. It reads only `EXPO_PUBLIC_PROXY_URL`, which defaults to our live Cloudflare Workers proxy (`https://geiger-seeker-proxy.agoenkcoeg4.workers.dev`) so judges can install the APK and test live data immediately, and can be switched to any local or custom proxy at runtime inside `Vault`.
- The backend proxy (`geiger-proxy/`) reads `COINGECKO_API_KEY` from server environment variables.
- When `COINGECKO_API_KEY` is set, `geiger-proxy` routes requests to CoinGecko Pro/Analyst (`https://pro-api.coingecko.com/api/v3`) or Demo (`https://api.coingecko.com/api/v3`). When no key is configured, or if an upstream request returns `401` or `429`, the proxy falls back to CoinGecko's public on-chain API (`https://api.geckoterminal.com/api/v2`) and public price API (`https://api.coingecko.com/api/v3`).
- A 25-second in-memory cache with stale-while-revalidate handling absorbs repeated mobile refreshes and Shake-to-Sweep requests so fresh clones and APK installs do not hit `429` rate limits.

### CoinGecko endpoints integrated (8 upstream data feeds)

| # | Capability | `geiger-proxy` Route | CoinGecko Pro / Demo Upstream | Automatic Public Fallback Upstream |
| :-: | :--- | :--- | :--- | :--- |
| 1 | Token overview and top pool | `GET /api/token/:mint` | `GET /onchain/networks/solana/tokens/{address}?include=top_pools` | `GET https://api.geckoterminal.com/api/v2/networks/solana/tokens/{address}?include=top_pools` |
| 2 | Token metadata and trust info | `GET /api/token/:mint` *(bundled)* | `GET /onchain/networks/solana/tokens/{address}/info` | `GET https://api.geckoterminal.com/api/v2/networks/solana/tokens/{address}/info` |
| 3 | Pool reserves, age, and buy/sell counts | `GET /api/token/:mint` *(bundled)* | `GET /onchain/networks/solana/tokens/{address}/pools?page=1` | `GET https://api.geckoterminal.com/api/v2/networks/solana/tokens/{address}/pools?page=1` |
| 4 | 24h hourly OHLCV sparkline | `GET /api/pool/:pool/ohlcv` | `GET /onchain/networks/solana/pools/{pool}/ohlcv/hour?aggregate=1&limit=24` | `GET https://api.geckoterminal.com/api/v2/networks/solana/pools/{pool}/ohlcv/hour?aggregate=1&limit=24` |
| 5 | Recent pool whale trades | `GET /api/pool/:pool/trades` | `GET /onchain/networks/solana/pools/{pool}/trades` | `GET https://api.geckoterminal.com/api/v2/networks/solana/pools/{pool}/trades` |
| 6 | Trending and new Solana pools | `GET /api/radar?tab=trending\|new` | `GET /onchain/networks/solana/trending_pools` & `/new_pools` | `GET https://api.geckoterminal.com/api/v2/networks/solana/trending_pools` & `/new_pools` |
| 7 | Long-tail Solana pool search | `GET /api/search?q=<query>` | `GET /onchain/search/pools?query={q}&network=solana` | `GET https://api.geckoterminal.com/api/v2/search/pools?query={q}&network=solana` |
| 8 | Ecosystem quotes and local fiat FX | `GET /api/fx?vs=usd,eur,idr,sgd,jpy` | `GET /simple/price?ids=solana,usd-coin,jupiter-exchange-solana&vs_currencies=...` + `$SKR` token lookup | `GET https://api.coingecko.com/api/v3/simple/price` + GeckoTerminal `$SKR` lookup |

Alongside the CoinGecko routes, `geiger-proxy` serves `GET /health` for proxy mode status and `GET /api/wallet/:address/seeker?cluster=devnet|mainnet-beta` for SOL, `SGT`, and `$SKR` account lookups.

### Deterministic Radiation Score (`0-100`)

`geiger-proxy` combines CoinGecko pool metrics with Solana JSON-RPC checks (`getAccountInfo` `jsonParsed` and `getTokenLargestAccounts`) to compute a `0-100` risk score:

- Pool liquidity depth (0-25 pts): Reserve `< $10k` (`+25`), `< $50k` (`+16`), `< $250k` (`+7`), `>= $250k` (`0`).
- Pool age (0-15 pts): Created `< 24h` ago (`+15`), `< 7d` ago (`+8`), `>= 7d` (`0`).
- Sell-pressure imbalance (0-20 pts): `sells / (buys + sells)` ratio `> 0.70` (`+20`), `> 0.58` (`+10`).
- Mint, freeze, and Token-2022 extensions (0-25 pts): Active `mintAuthority` (`+8`), active `freezeAuthority` (`+8`), active Token-2022 `PermanentDelegate` or `TransferFeeConfig > 5%` (`+9`).
- Holder concentration and metadata verification (0-15 pts): Top-10 token account concentration (via `getTokenLargestAccounts`) `> 50%` (`+10`) or `> 30%` (`+5`); unverified token metadata (`+5`).

### CoinGecko attribution

Every screen (`Reticle`, `Radar`, `Sentinel`, and `Vault`) renders `CoinGeckoFooter` with a clickable "Powered by CoinGecko" link to `https://www.coingecko.com?utm_source=geiger-seeker&utm_medium=referral`. Shared Field Cards and all `geiger-proxy` JSON responses also carry CoinGecko attribution metadata.

## How Solana Mobile is used

1. Solana Mobile template scaffold: `geiger-seeker/` was created from `npx solana-mobile@latest create --template expo-web3js-wallet` and builds as a native Android React Native / Expo app (`com.geiger.seeker`) without WebView wrappers, PWAs, or webshells.
2. Mobile Wallet Adapter (MWA): `@wallet-ui/react-native-web3js` (`useMobileWallet()`) and `@solana-mobile/mobile-wallet-adapter-protocol-web3js` (`transact()`) handle wallet connect, cached `auth_token` reauthorization, and transaction signing with Fake Wallet, Seeker Seed Vault, Phantom, and Solflare on `Devnet` and `Mainnet-Beta` (with server-side `/api/rpc/blockhash` relay via Helius Mainnet and `/.well-known/assetlinks.json`).
3. Hold-to-Stamp on-chain audit memo & Safe Swap shield: Holding down the orange button on `Reticle` builds a `@solana/web3.js` `Transaction` calling the SPL Memo program (`MemoSq4gqABAXKb96qnH8TysNcWxMyWCqXgDLGmfcHr`) with `GEIGER|MINT:<mint>|RISK:<score>|LIQ:<usd>|CG`, then signs and broadcasts it via MWA. A live Jupiter Safe Swap bar (`/api/quote`) previews route impact and enforces a double-tap Radiation Shield warning on `HAZARD` tokens.
4. Solana Pay transfers: Scanning or deep-linking a `solana:<recipient>?amount=...&spl-token=...` URI runs the Radiation check first, converts the amount to local fiat via CoinGecko FX rates, and sends a `SystemProgram.transfer` or SPL `createTransferCheckedInstruction` through MWA.
5. Seeker Genesis Token (`SGT`), `$SKR`, & Wallet Portfolio Scanner: `Vault` verifies on-chain Mainnet Token-2022 `SGT` ownership (unlocking unlimited Sentinel watchlist slots, with an Emulator SGT Preview toggle for judges), prices `$SKR` balances in local fiat, and runs a **Portfolio Radiation Scanner** (`/api/wallet/:address/holdings`) across all SPL/Token-2022 tokens held by the connected wallet.
6. Phone-native Android utilities & dApp Store manifest: Includes a native **Android Home-Screen Widget** (`GeigerWidgetProvider.kt`), synthesized **PCM Geiger Audio clicks** (`GeigerHardwareModule.kt`), **Share-to-GEIGER (`ACTION_SEND`)** intent intake from Telegram/X/WhatsApp, **RWA / Tokenized Treasuries** tab in `Radar` (`USDY`, `PYUSD`, `EURC`, `USDS`, `JupSOL`), `geiger-seeker://` + `solana:` deep links, Expo config plugin (`plugins/withGeigerHardware.js`), and `dapp-store/config.yaml` (`1080×1920` screenshots).

## Repository layout

```text
seeker-coingecko/
├── geiger-seeker/          # Native Android Expo / React Native app (com.geiger.seeker)
├── geiger-proxy/           # Zero-key Node/TypeScript CoinGecko + Solana RPC proxy (port 8787)
├── dapp-store/             # Solana dApp Store publishing manifest (config.yaml)
├── design/                 # Industrial UI design system & screen specs
├── scripts/                # Live end-to-end proxy verification script (verify-live-proxy.mjs)
├── .env.example            # Workspace environment template (zero secrets committed)
├── LICENSE                 # Apache License 2.0
└── README.md
```

## Local setup and build instructions

### Prerequisites

- Node.js 20+ and `npm`
- OpenJDK 21 (`JAVA_HOME` set to JDK 21)
- Android SDK Platform 34+ / 36 with `ANDROID_HOME` configured
- Physical Solana Seeker / Android phone, or Android Studio Emulator (API 34+) with an MWA wallet installed (Solana Mobile Fake Wallet, Phantom, or Solflare)

### 1. Configure environment variables (`.env.example`)

You do not need a paid API key to run GEIGER locally. `geiger-proxy` uses CoinGecko's public endpoints by default and switches to Pro or Demo routes automatically when `COINGECKO_API_KEY` is set on the server.

```bash
# 1. Proxy server environment (server-only, never bundled in APK)
cp geiger-proxy/.env.example geiger-proxy/.env
# Optional: set COINGECKO_API_KEY, COINGECKO_PLAN=demo|pro, SOLANA_RPC_URL, and SOLANA_DEVNET_RPC_URL

# 2. Optional mobile client override (defaults to the live Cloudflare Worker:
#    https://geiger-seeker-proxy.agoenkcoeg4.workers.dev)
# You can also change the Proxy URL live inside the app's Vault tab without rebuilding.
echo "EXPO_PUBLIC_PROXY_URL=http://10.0.2.2:8787" > geiger-seeker/.env
```

### 2. Start and verify `geiger-proxy`

```bash
cd geiger-proxy
npm install
npm run typecheck
npm run build
npm start
```

The proxy listens on `http://localhost:8787` (reachable from Android Emulator at `http://10.0.2.2:8787`). On a USB-connected phone, run `adb reverse tcp:8787 tcp:8787` or set your hosted proxy URL inside `Vault`.

To check all live CoinGecko and Solana RPC routes from a second terminal:

```bash
node scripts/verify-live-proxy.mjs
```

### 3. Run `geiger-seeker` or build the Android APK locally

```bash
cd geiger-seeker
npm install
npx tsc --noEmit
npm run lint:check
```

Development build on a connected emulator or device:

```bash
npm run android
```

Standalone installable APK via Gradle (Windows, macOS, or Linux):

```bash
# Generate native Android project from app.json
npx expo prebuild --platform android

# Build Release APK (Windows PowerShell)
cd android
.\gradlew.bat assembleRelease

# On macOS / Linux:
# ./gradlew assembleRelease
```

Gradle writes the compiled APK to:
- Release: `geiger-seeker/android/app/build/outputs/apk/release/app-release.apk`
- Debug (if running `assembleDebug`): `geiger-seeker/android/app/build/outputs/apk/debug/app-debug.apk`

Install onto a running Android Emulator or USB-connected Seeker:

```bash
adb install -r android/app/build/outputs/apk/release/app-release.apk
```

## Judge testing guide (Android Emulator and Fake Wallet)

1. Install Solana Mobile Fake Wallet (or Phantom/Solflare) and the `GEIGER` APK on the Android Emulator or Solana Seeker. The release APK connects zero-setup to the live Cloudflare Worker (`https://geiger-seeker-proxy.agoenkcoeg4.workers.dev`); you can optionally point it to a local `geiger-proxy` (`http://10.0.2.2:8787`) in `Vault`.
2. Launch GEIGER (no login required). Open Lens Targets on `Reticle` and select `JUP` or `BONK` to see a `CLEAN` score, green LED, single light tap, and deep CoinGecko pool liquidity (`SKR` dynamically reflects live 1h order flow and active mint authority). Next, select the live New Hazard Pool target to compare a `HAZARD` score, red LED, rapid vibration burst, thin reserves, and authority breakdown.
3. Open `Radar` and tap Sweep (or trigger an emulator shake event) to load live CoinGecko `Trending Pools` and `New Pools`. Tap any pool to open it in `Reticle`, then tap Arm Sentinel. Switch to `Sentinel` and press Fire Test Alert to trigger the native Android notification and deep-link back to `Reticle`.
4. Open `Vault`, set the cluster toggle to `DEVNET`, and tap Connect / Reauthorize MWA to approve the session in Fake Wallet. Tap Devnet Airdrop (+1 SOL) if the wallet needs gas. Return to `Reticle`, press and hold Hold to Stamp Audit (MWA), approve the transaction in Fake Wallet, and tap the saved receipt in `Vault` to view the SPL Memo transaction on Solana Explorer (`?cluster=devnet`).

Market and on-chain pool data [Powered by CoinGecko](https://www.coingecko.com?utm_source=geiger-seeker&utm_medium=referral).
