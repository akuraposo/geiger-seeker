# Adversarial Judge Verdict — CoinGecko API × Solana Mobile × Superteam

**Track:** Long Tail: Seeker Mobile Apps with CoinGecko Data  
**Evaluated Pitches:**
1. `CONCEPT_PROTO.md` — **AEGIS** (Pre-Trade Risk & Execution Instrument)
2. `CONCEPT_PRODUCT.md` — **TENDER** (Skim & Spend Long-Tail Gains in Local Fiat)
3. `CONCEPT_CREATIVE.md` — **GEIGER** (Tactile Long-Tail Token Counter for Solana Seeker)

---

## 1. Ruthless Comparative Score Matrix (1–10 per Criterion)

| Judging Criterion | AEGIS (`PROTO`) | TENDER (`PRODUCT`) | GEIGER (`CREATIVE`) | Adversarial Judge Notes |
| :--- | :---: | :---: | :---: | :--- |
| **1. Usefulness & Home-Screen Stickiness** | 8.0 | **9.0** | 8.0 | **TENDER** has the strongest daily consumer habit (local-fiat spending & bill splitting). **AEGIS** and **GEIGER** solve high-stakes mobile pre-trade checks; **AEGIS** gains daily stickiness via OS Share Intent from Telegram/X, whereas **GEIGER** needs Share Intent to match that frequency. |
| **2. CoinGecko Data at Work & Attribution** | 9.0 | 8.0 | **9.5** | **GEIGER** deploys 8 CoinGecko/GeckoTerminal Solana endpoints (overview, `/info`, multi-pools, OHLCV, trades, `trending_pools`, `new_pools`, search, `simple/price`) across every screen for long-tail discovery + risk scoring. **TENDER** leans heavily on fiat FX and relies on simulated Devnet "demo bag" balances. |
| **3. Execution & APK Feasibility (Windows JDK 21 + SDK 34/36 + Fake Wallet)** | 7.0 | 6.0 | **9.5** | **GEIGER** uses pure Expo SDK modules (`expo-camera`, `expo-haptics`, `expo-sensors`, `expo-notifications`, `react-native-svg`) + MWA `transact()`. **TENDER** introduces `react-native-nfc-manager` (broken on emulators, risky native Gradle builds) and Jupiter ExactOut swap-to-USDC friction. **AEGIS** overreaches with Jupiter v6 Mainnet swaps + NFC NDEF + background watchdog + Token-2022 parsing in one sprint. |
| **4. Solana Integration (MWA + SGT/SKR + dApp Store)** | **9.0** | 7.0 | 8.5 | **AEGIS** brings the deepest protocol verification (Mint/Freeze authority, Token-2022 `PermanentDelegate`/`TransferFee`, Top-10 holder concentration) + MWA Memo + Solana Pay + SGT/SKR. **GEIGER** has the cleanest Devnet/Fake-Wallet-guaranteed MWA flow (Hold-to-Stamp Memo + Solana Pay) without untestable Mainnet swap dependencies. **TENDER**'s "pay with any long-tail token" breaks down into simulated bags on Devnet. |
| **5. Phone-Only Track Lens** | 8.0 | 8.0 | **9.5** | **GEIGER** is impossible in a browser tab: live Camera Reticle HUD + custom Android Geiger-counter haptic waveforms + Accelerometer Shake-to-Sweep + native local alerts. **TENDER**'s NFC loop cannot be demonstrated on standard Android Emulators. |
| **6. Design & 3-Minute Demo Wow Factor** | 7.0 | 8.0 | **9.5** | Against 7 early competitors (mostly Prompt #1/#2 dark-UI clones), **GEIGER**'s Teenage Engineering × Pocket Bloomberg aesthetic and visceral *"point camera -> feel rapid Geiger crackle on sketchy pool vs crisp shutter click on safe pool -> shake phone to sweep pools -> hold to stamp on-chain"* is an unmistakable 1st-place demo. **AEGIS** visually risks blending into generic dark security scanners. |
| **TOTAL SCORE (Max 60)** | **48.0** | **46.0** | **54.5** | **Winner: GEIGER (`54.5 / 60`)** |

---

## 2. Winning Decision & Surgical Upgrades

### Winning App
- **App Name:** **GEIGER** *(Solana Long-Tail Counter · Powered by CoinGecko)*
- **Folder Slug:** `geiger-seeker`
- **Android Package ID:** `com.geiger.seeker`

### Why GEIGER Wins (and How We Make It Unbeatable)
GEIGER turns a generic "scan before you buy" idea into a **category-of-one tactile hardware instrument**, hits **8 CoinGecko Solana on-chain endpoints**, avoids fragile native NFC/NDK dependencies that wreck Windows APK builds, and guarantees a **100% live, verifiable MWA transaction flow on both Fake Wallet (Devnet) and Seeker Seed Vault (Mainnet)**.

To eliminate GEIGER's two blind spots without bloating scope, we apply **exactly 2 surgical upgrades** from the runner-up pitches:

1. **Surgical Upgrade #1 (from AEGIS — Protocol Rigor + OS Share Intent):**
   - **Proxy RPC Depth:** Upgrade GEIGER's deterministic Radiation Engine inside the proxy with two high-signal Solana RPC checks: **Token-2022 Extension Audit** (`PermanentDelegate` and `TransferFeeConfig > 5%`) and **Top-10 Holder Concentration** (`getTokenLargestAccounts`), alongside `mintAuthority` and `freezeAuthority`.
   - **Android Deep Link & Share Intake:** Configure `AndroidManifest.xml` / `expo-linking` so tapping or sharing Solana mint addresses, `solana:` Pay URIs, or CoinGecko/GeckoTerminal/DEX URLs routes directly into GEIGER's Reticle HUD—fixing the daily-retention gap when alpha arrives in Telegram/X on the same phone.
2. **Surgical Upgrade #2 (from TENDER — Multi-Fiat Sanity + Native Share Card):**
   - **Multi-Fiat Reference Toggle:** Add a lightweight fiat unit selector (`USD`, `EUR`, `IDR`, `SGD`, `JPY`) powered by CoinGecko `/simple/price` on Solana Pay QR checkouts and Wallet SKR/SOL balances so physical-world values read naturally anywhere.
   - **Shareable Field Telemetry Card:** Use React Native's built-in `Share` API to export a crisp text/link audit receipt (token, Radiation Score, CoinGecko pool liquidity, Explorer tx link, CoinGecko attribution) to Telegram/WhatsApp/X—giving GEIGER zero-cost viral distribution.

---

## 3. Exact Final Scope (Ship-Ready Blueprint)

### A. 4-Screen Mobile UX (Max 4 Screens — No Hidden Flows)
**Design Language:** Teenage Engineering × Braun Dieter Rams pocket instrument. Warm matte bone (`#F4F2EC`) instrument shell paired with deep anodized carbon (`#121316`) viewfinder/telemetry surfaces, `1px` hairlines (`#D8D4C8` / `#262930`), geometric grotesque headers + tabular monospace figures (`fontVariant: ['tabular-nums']`), and LED status accents: Safety Orange (`#FF4D00`), Phosphor Green (`#00C853`), Hazard Amber (`#FFB300`), Signal Crimson (`#E53935`). **Zero purple/neon Web3 gradients.**

1. **Screen 1: `Reticle` (Live Camera HUD & Radiation Deck)**
   - **Top Hardware Bar:** MWA wallet status pill, `SGT VERIFIED` hardware LED, `DEVNET / MAINNET` cluster indicator, and fiat unit pill (`USD`/`EUR`/`IDR`/`SGD`/`JPY`).
   - **Viewfinder HUD (`expo-camera`):** Live QR/barcode scanner parsing raw Solana mints, `solana:<recipient>?amount=...&spl-token=...` URIs, and DEX/CoinGecko URLs; includes flash toggle, clipboard paste button, and an emulator/desk-judge **"Lens Targets"** drawer (live CoinGecko high-risk new pool, `JUP`, `SKR`, and a sample Devnet `solana:` Solana Pay QR).
   - **Tactile Telemetry Deck (Slide-Up):**
     - **Radiation Score (`0–100`)** + status LED (`0–25 CLEAN`, `26–64 CAUTION`, `65–100 HAZARD`), firing custom Android Geiger haptic waveforms (`Vibration.vibrate` + `expo-haptics`) on target lock.
     - **Protocol & Pool Matrix:** Pool Liquidity USD, Pool Age, 1h/24h Buy vs. Sell Pressure bar, Mint Authority, Freeze Authority, Token-2022 Extensions (`PermanentDelegate` / `TransferFee`), Top-10 Holder %.
     - **Market Telemetry:** Native `react-native-svg` 24h OHLCV sparkline + latest whale trades list.
     - **Hardware Triggers:** **Hold-to-Stamp Audit (MWA SPL Memo)** (or **Audited Pay** for `solana:` Pay QR) + **Arm Sentinel** + **Share Field Card**.
     - **Attribution Footer:** CoinGecko mark + `"Powered by CoinGecko"` clickable link.

2. **Screen 2: `Radar` (Shake-to-Sweep Long-Tail Pool Explorer)**
   - **Pinned Seeker Ecosystem Strip:** Live CoinGecko quotes for `SKR`, `SOL`, and `JUP`.
   - **Search & Sweep Controls:** Instant search bar across 51M+ Solana tokens + **Accelerometer Shake-to-Sweep (`expo-sensors`)** with mechanical ratchet haptic burst (plus manual **"Sweep Pools"** button for emulators).
   - **Tabbed Long-Tail Feed:** `Trending Pools` vs. `New Pools` from CoinGecko Solana Onchain API, each row displaying USD price, 24h delta, pool reserve USD, pool age, 1h buy/sell ratio, and pre-scored Radiation LED. Tapping any row opens it straight in `Reticle`.

3. **Screen 3: `Sentinel` (Pocket Watchlist & Native Local Alerts)**
   - Persisted `AsyncStorage` list of armed long-tail tokens.
   - Per-token alert thresholds: `Liquidity Drop (-20%)`, `Price Move (±15%)`, `Sell Surge (>3x)`.
   - Evaluates live diffs against the proxy when active/polled and dispatches high-priority `expo-notifications` local alerts with distinct hazard haptics and deep-link routing back to `Reticle`.
   - Dedicated **"Fire Test Alert"** button so judges can immediately trigger and inspect the native Android notification + custom haptic burst + deep-link tap in seconds.

4. **Screen 4: `Vault` (MWA Wallet, Seeker SGT/SKR & On-Chain Receipts)**
   - **MWA Session Control:** Connect / Reauthorize / Disconnect via `@solana-mobile/mobile-wallet-adapter-protocol-web3js` (`transact()`), supporting **Fake Wallet**, **Seeker Seed Vault**, **Phantom**, and **Solflare** with cached `auth_token`.
   - **Cluster & Judge Readiness:** Clean `Devnet` / `Mainnet-Beta` switcher, live SOL balance + fiat equivalent, and 1-tap Devnet Faucet / Airdrop button (with graceful fallback error message if public Devnet RPC rate-limits).
   - **Seeker Hardware Identity Card:** Live Token-2022 **Seeker Genesis Token (`SGT`)** verification badge (with honest `"Emulator / Non-SGT Preview Mode"` indicator when absent) + live **`$SKR`** balance priced in USD/local fiat via CoinGecko.
   - **On-Chain Audit & Payment Receipts:** Persisted log of signed SPL Memo attestations and Solana Pay transactions with clickable Solana Explorer links (`?cluster=devnet` or Mainnet) and 1-tap `Share` Field Card export.

---

### B. Exact CoinGecko Endpoints via Zero-Key Proxy (`geiger-proxy/`)

**Strict Zero-Key Rule:** The Android APK (`geiger-seeker`) stores **only** `EXPO_PUBLIC_PROXY_URL`. Zero CoinGecko keys, zero Pro URLs, and zero private RPC credentials exist in the APK or client bundle.

The edge proxy reads `COINGECKO_API_KEY` (optional; supports Pro/Analyst `pro-api.coingecko.com/api/v3` or Demo `api.coingecko.com/api/v3`) and `SOLANA_RPC_URL` from server env only, with **automatic public fallback** (`api.geckoterminal.com/api/v2` + `api.coingecko.com/api/v3`) and **15–30s TTL response caching** so judges testing from a fresh clone or deployed APK never hit setup blockers or 429 failures.

| App Capability | Proxy Route | CoinGecko Pro/Demo Onchain Upstream | Automatic Public Fallback Upstream |
| :--- | :--- | :--- | :--- |
| **Token Overview & Top Pool** | `GET /api/token/:mint` | `GET /onchain/networks/solana/tokens/{address}?include=top_pools` | `GET https://api.geckoterminal.com/api/v2/networks/solana/tokens/{address}?include=top_pools` |
| **Token Trust & Metadata** | *(bundled in `/api/token/:mint`)* | `GET /onchain/networks/solana/tokens/{address}/info` | `GET https://api.geckoterminal.com/api/v2/networks/solana/tokens/{address}/info` |
| **Pool Depth, Age & Buy/Sell Pressure** | *(bundled in `/api/token/:mint`)* | `GET /onchain/networks/solana/tokens/{address}/pools?page=1` | `GET https://api.geckoterminal.com/api/v2/networks/solana/tokens/{address}/pools?page=1` |
| **24h OHLCV Sparkline** | `GET /api/pool/:pool/ohlcv` | `GET /onchain/networks/solana/pools/{pool}/ohlcv/hour?aggregate=1&limit=24` | `GET https://api.geckoterminal.com/api/v2/networks/solana/pools/{pool}/ohlcv/hour?aggregate=1&limit=24` |
| **Live Recent Trades** | `GET /api/pool/:pool/trades` | `GET /onchain/networks/solana/pools/{pool}/trades` | `GET https://api.geckoterminal.com/api/v2/networks/solana/pools/{pool}/trades` |
| **Trending & New Long-Tail Radar** | `GET /api/radar?tab=trending\|new` | `GET /onchain/networks/solana/trending_pools` & `/new_pools` | `GET https://api.geckoterminal.com/api/v2/networks/solana/trending_pools` & `/new_pools` |
| **Long-Tail Token Search** | `GET /api/search?q=...` | `GET /onchain/search/pools?query={q}&network=solana` | `GET https://api.geckoterminal.com/api/v2/search/pools?query={q}&network=solana` |
| **SOL / USDC / SKR + Local Fiat FX** | `GET /api/fx?vs=usd,eur,idr,sgd,jpy` | `GET /simple/price?ids=solana,usd-coin&vs_currencies=...` + SKR Solana mint lookup | `GET https://api.coingecko.com/api/v3/simple/price` + GeckoTerminal SKR token lookup |

**Deterministic Radiation Score (`0–100`, computed server-side by proxy):**
- **Pool Liquidity Depth (0–25 pts):** `< $10k` (+25), `< $50k` (+16), `< $250k` (+7), `>= $250k` (0).
- **Pool Age (0–15 pts):** `< 24h` (+15), `< 7d` (+8), `>= 7d` (0).
- **Sell-Pressure Imbalance (0–20 pts):** M5/H1/H24 `sells / (buys + sells)` > `0.70` (+20), > `0.58` (+10).
- **Solana RPC Authorities & Token-2022 Extensions (0–25 pts):** Active `mintAuthority` (+8), active `freezeAuthority` (+8), Token-2022 `PermanentDelegate` or `TransferFee > 5%` (+9).
- **Top-10 Holder Concentration & Metadata Trust (0–15 pts):** Top-10 non-LP concentration `> 50%` (+10) or `> 30%` (+5); missing CoinGecko/GT verified info (+5).

---

### C. Exact Phone-Native Hardware Features
1. **Camera Viewfinder HUD (`expo-camera`):** Real-time QR scanning for raw mints, `solana:` Pay URIs, and explorer URLs, paired with an emulator-friendly **Lens Targets** drawer.
2. **Geiger Haptic Waveform Engine (`Vibration.vibrate` + `expo-haptics`):**
   - `CLEAN (0–25)`: Single crisp mechanical detent click (`ImpactFeedbackStyle.Light`).
   - `CAUTION (26–64)`: Double rhythmic pulse (`NotificationFeedbackType.Warning`).
   - `HAZARD (65–100)`: Staccato Geiger-counter crackle (`Vibration.vibrate([0, 45, 55, 45, 40, 65, 35, 90])`).
   - Tactile hold-progression ticks when pressing **Hold-to-Stamp Audit**.
3. **Accelerometer Shake-to-Sweep (`expo-sensors`):** Threshold-gated shake detection on `Radar` triggers ratchet haptic feedback and fetches fresh trending/new CoinGecko pools.
4. **Native Local Alerts (`expo-notifications`):** Actionable Sentinel threshold notifications with custom haptic patterns and deep-link navigation back into `Reticle`, plus a 1-tap `"Fire Test Alert"` button.
5. **OS Deep Link / Share Intent + Native `Share` Export:** Intercepts `solana:` / `geiger:` / shared token strings via `expo-linking` + `AndroidManifest.xml`, and exports Field Telemetry Cards via RN `Share`.

---

### D. Exact Solana MWA, Seeker SGT/SKR & dApp Store Deliverables
1. **Official Template & Local Windows Build:**
   - Bootstrapped from `npx solana-mobile@latest create` inside `F:\hackaton\seeker-coingecko\geiger-seeker`.
   - Compiled locally on Windows with OpenJDK 21 + Android SDK 34/36 (`npx expo prebuild --platform android` -> `.\gradlew.bat assembleRelease`), producing a verified installable `.apk`.
2. **Real MWA Flows (`Fake Wallet` / Devnet + Mainnet Ready):**
   - `authorize()` + persisted `auth_token` reauthorization.
   - **Action A — Hold-to-Stamp Audit Attestation:** Real `Transaction` invoking `MemoSq4gqABAXKb96qnH8TysNcWxMyWCqXgDLGmfcHr` with payload `GEIGER|MINT:<mint>|RISK:<score>|LIQ:<usd>|CG`, signed & sent via MWA `signAndSendTransactions()`. Works reliably on **Devnet (`Fake Wallet`)** and **Mainnet** with near-zero SOL cost.
   - **Action B — Audited Solana Pay Transfer:** Parses `solana:<recipient>?amount=...&spl-token=...`, enforces Radiation check first, then signs & sends a real `SystemProgram.transfer` or SPL `createTransferCheckedInstruction` via MWA.
3. **Seeker Bonus Kit:**
   - On-chain **Seeker Genesis Token (`SGT`)** Token-2022 check + **`$SKR`** balance/CoinGecko valuation on `Vault`.
   - Complete **`dapp-store/`** publishing bundle: `config.yaml`, 512×512 app icon, 1200×600 feature graphic, and 4 portrait screenshots (`1080×1920`) ready for `dapp-store validate`.

---

## 4. Explicit Non-Goals (Do NOT Build)

To ship a **10/10, crash-free, leak-free native APK** before the deadline, the build team MUST strictly exclude:
1. **NO Jupiter Swap / DEX Aggregation (`VersionedTransaction`):** Fails on Devnet/Fake Wallet, introduces Mainnet slippage/liquidity failures during judge testing, and bloats scope. Execution is strictly **SPL Memo Audit Attestation** and **Solana Pay SOL/SPL Transfer**.
2. **NO Hardware NFC (`react-native-nfc-manager`):** Unverifiable on Android emulators, introduces native manifest/Gradle failure risk on Windows, and adds zero value over Camera QR + OS Deep Links.
3. **NO Merchant POS Keypad or Multiplayer Bill-Splitting:** Keep GEIGER purely focused as a high-precision long-tail risk & telemetry instrument.
4. **NO Native Android Home-Screen Glance/Kotlin Widget:** Do not add custom Kotlin AppWidgetProviders that complicate Expo prebuild/Gradle compilation.
5. **NO User Accounts, Auth Backends, or Firebase/FCM Keys:** Sentinel notifications must remain 100% local (`expo-notifications`).
6. **NO Secrets in APK:** Do not bundle `COINGECKO_API_KEY`, private RPC keys, or paid proxy tokens anywhere in the mobile app or `.env` files shipped with client builds.
