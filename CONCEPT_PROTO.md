# Concept Pitch: AEGIS — Pre-Trade Risk & Execution Instrument for Seeker

## 1. App Name
**AEGIS** *(Protocol-Grade Mobile Risk Scanner & MWA Execution Terminal for Solana Seeker)*

---

## 2. One-Liner
Point your Seeker camera (or share any token link) to run a real-time CoinGecko on-chain liquidity + Solana RPC rug-risk audit with tactile haptic alerts, then execute audited Jupiter swaps, Solana Pay checkouts, or on-chain attestation memos via Mobile Wallet Adapter—with zero API keys in the APK.

---

## 3. Target User
- **Active Seeker & Solana Mobile Traders ("Trench & IRL Explorers"):** Users scanning token QRs at meetups/events, receiving alpha links in Telegram/X/Discord, or checking long-tail SPL/Token-2022 tokens on the move where opening 4 desktop tabs (DEXScreener + RugCheck + Jupiter + Wallet) is slow and error-prone.
- **Seeker Genesis Token (SGT) & SKR Holders:** Hardware-native Solana users who want a daily-driver security gatekeeper on their home screen that leverages Seeker's Seed Vault / MWA and rewards SGT/SKR holders with pro-tier telemetry.
- **Merchants & P2P Senders:** Anyone scanning a `solana:` Solana Pay QR who wants instant CoinGecko fiat-to-token parity and recipient/token verification before signing.

---

## 4. Phone-Only Hardware Loop
AEGIS is engineered around a closed-loop **Sense → Feel → Verify → Act** workflow that only makes sense on a handheld Android device:

1. **Camera Viewfinder HUD + Android Share Intent (`expo-camera`, `expo-linking`):**
   - **Live QR & URI Scanner:** Instantly decodes raw Solana mint addresses, `solana:<recipient>?amount=...&spl-token=...` (Solana Pay), or DEX/explorer URLs.
   - **OS-Level Share Sheet Interception:** Configured in `AndroidManifest.xml` (`ACTION_SEND` / `text/plain` + deep links) so sharing any token address or link from Telegram, X, or WhatsApp launches straight into AEGIS's audit screen.
2. **Tactile Haptic Risk Pulse (`expo-haptics`):**
   - Before the user even reads the numbers, the phone communicates risk physically:
     - **SAFE (Score 80–100):** Single crisp confirmation tap (`Light`).
     - **CAUTION (Score 45–79):** Double warning pulse (`Warning`).
     - **DANGER / RUG RISK (Score 0–44):** Urgent triple heavy buzz (`Error`) triggered immediately if `mintAuthority` or `freezeAuthority` is active, Token-2022 `PermanentDelegate` is present, pool liquidity is `< $5,000`, or CoinGecko M5/H1 sell pressure spikes `> 3.5x`.
3. **Background Liquidity & Sell-Pressure Watchdog (`expo-notifications`):**
   - Users can pin any scanned long-tail token to their **Watchdog**.
   - Local push notifications fire with distinct haptic patterns when CoinGecko on-chain data detects a `> 25%` liquidity drop, a `> 3.5x` sell-to-buy surge, or a price threshold breach—with a deep-link action straight to the MWA Exit/Swap sheet.
4. **NFC Tap-to-Verify (NDEF Intent, Zero-Bloat):**
   - Supports Android NDEF tag/beam intents for reading `solana:` payment or token audit URIs via tap, with clean fallback on devices/emulators without NFC hardware.

---

## 5. CoinGecko Endpoints Used (With Attribution)
All market, pool, and long-tail on-chain intelligence is powered by **CoinGecko API & GeckoTerminal Solana Onchain API** via our zero-key proxy, with **"Powered by CoinGecko"** + clickable CoinGecko attribution rendered in the header/footer of every data screen, audit card, and shared receipt.

| Capability | CoinGecko Pro / Onchain Endpoint | Public Fallback Endpoint (Zero-Config for Judges) | Data Extracted |
| :--- | :--- | :--- | :--- |
| **Token Overview & Metadata** | `GET /api/v3/onchain/networks/solana/tokens/{address}` | `GET https://api.geckoterminal.com/api/v2/networks/solana/tokens/{address}` | Price USD, FDV, market cap, 24h volume, top pool address, symbol/decimals |
| **Token Security & Info** | `GET /api/v3/onchain/networks/solana/tokens/{address}/info` | `GET https://api.geckoterminal.com/api/v2/networks/solana/tokens/{address}/info` | GT Score, CoinGecko listing status, holder metadata, verified socials/websites |
| **Pools, Liquidity & Buy/Sell Pressure** | `GET /api/v3/onchain/networks/solana/tokens/{address}/pools` | `GET https://api.geckoterminal.com/api/v2/networks/solana/tokens/{address}/pools` | `reserve_in_usd`, `pool_created_at` (pool age), DEX (Raydium/Orca/Meteora), M5/H1/H24 `transactions.buys` vs `sells` & buyer/seller counts |
| **OHLCV Price Action** | `GET /api/v3/onchain/networks/solana/pools/{pool}/ohlcv/{timeframe}` | `GET https://api.geckoterminal.com/api/v2/networks/solana/pools/{pool}/ohlcv/{timeframe}` | `minute` / `hour` / `day` OHLCV candles for native SVG sparkline & volatility calculation |
| **Recent Trades Feed** | `GET /api/v3/onchain/networks/solana/pools/{pool}/trades` | `GET https://api.geckoterminal.com/api/v2/networks/solana/pools/{pool}/trades` | Whale trade size, buy/sell direction, maker wallet concentration |
| **Multi-Token & SKR/SOL Parity** | `GET /api/v3/simple/price` & `/simple/token_price/solana` | `GET https://api.coingecko.com/api/v3/simple/price` | Live SOL, USDC, and **SKR** USD/local-fiat conversion for Solana Pay & portfolio |
| **Trending Long-Tail Discovery** | `GET /api/v3/onchain/networks/solana/trending_pools` | `GET https://api.geckoterminal.com/api/v2/networks/solana/trending_pools` | Live trending Solana pools for immediate 1-tap demo scanning |

### Protocol-Level Hybrid Risk Engine (CoinGecko + On-Chain RPC)
To guarantee protocol correctness (not just wrapper heuristics), our backend combines CoinGecko on-chain market signals with **direct Solana RPC state verification**:
1. **Mint & Freeze Authority Check (`getParsedAccountInfo`):** Flags if `mintAuthority !== null` (unlimited inflation risk) or `freezeAuthority !== null` (honeypot/account freeze risk).
2. **Token-2022 Extension Audit:** Inspects `TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb` extensions for `PermanentDelegate` or hidden `TransferFeeConfig` (>5%).
3. **Top-10 Holder Concentration (`getTokenLargestAccounts`):** Computes top-10 non-LP holder percentage to catch bundled dev wallets.
4. **CoinGecko Market Health:** Scores pool liquidity (`reserve_in_usd`), pool age (`pool_created_at`), FDV-to-liquidity ratio, and M5/H1 buy-vs-sell pressure imbalance.

---

## 6. Solana MWA + Seeker SGT/SKR Flow
Every wallet interaction uses **`@solana-mobile/mobile-wallet-adapter-protocol-web3js`** (`transact()`) so it works identically on a physical **Seeker (Seed Vault)**, **Phantom/Solflare**, or the **Solana Mobile Fake Wallet** on an Android emulator.

### A. Connect & Seeker-Native Verification (`SGT` + `SKR`)
1. User taps **Connect Wallet** → MWA `authorize()` returns `publicKey` and `auth_token` (persisted securely in `expo-secure-store` for silent re-auth).
2. **On-Chain Seeker Genesis Token (SGT) Verification:** App/proxy queries the wallet's Token-2022 accounts for the official Seeker Genesis Token Mint Authority / Metadata group. Verified holders unlock a **"Seeker Genesis Verified"** hardware badge and **Pro Telemetry** (5-minute OHLCV, whale trade alerts, multi-token Watchdog).
3. **SKR Balance & Tiering:** Queries the user's **SKR** SPL token account balance and prices it live via CoinGecko, displaying SKR holdings in the header and unlocking fee-free/priority attestation perks.

### B. Real Transaction Execution Flows (Devnet + Mainnet Ready)
1. **Audited Swap (Mainnet):**
   - If the scanned token passes (or user overrides Caution), AEGIS fetches a **Jupiter v6** swap quote (`SOL/USDC -> Target Mint`) sized with live CoinGecko USD pricing, builds a `VersionedTransaction`, and signs & sends via MWA `signAndSendTransactions()`.
2. **Solana Pay Checkout (Devnet & Mainnet):**
   - Scanning a `solana:` URI parses `recipient`, `amount`, `spl-token`, and `label`, displays the live CoinGecko fiat equivalent, and constructs a verified `SystemProgram.transfer` or `createTransferCheckedInstruction` signed via MWA.
3. **On-Chain Audit Attestation Memo (100% Judge-Testable on Devnet & Mainnet):**
   - On any scanned token (even with zero DEX liquidity or on Devnet), the user can tap **"Notarize Audit On-Chain"**.
   - AEGIS builds a real Solana transaction containing an **SPL Memo (`MemoSq4gqABAXKb96qnH8TysNcWxMyWCqXgDLGmfcHr`)** encoding `{app:"AEGIS", mint, score, liquidityUsd, cgTimestamp}` and executes it via MWA `signAndSendTransactions()`, returning a clickable **Solana Explorer** tx signature. This guarantees judges using Fake Wallet on Devnet can always complete a real end-to-end connect + sign + send flow!

---

## 7. Architecture & Zero-Key Proxy
**Strict Zero-Key Guarantee:** The Android APK and mobile source tree contain **zero** CoinGecko API keys, **zero** Pro URLs, and **zero** secret env vars.

```text
+---------------------------------------------------------------+
|  AEGIS Native Android App (Expo / React Native + MWA)         |
|  - expo-camera (QR) + Share Intent + expo-haptics             |
|  - @solana-mobile/mobile-wallet-adapter-protocol-web3js       |
|  - Local Watchdog (expo-notifications)                        |
|  - Env: EXPO_PUBLIC_PROXY_URL only (0 API keys in APK)        |
+------------------------------+--------------------------------+
                               | HTTPS (JSON)
                               v
+---------------------------------------------------------------+
|  AEGIS Edge Proxy (Node.js / Hono or Cloudflare Worker)       |
|  - Reads COINGECKO_API_KEY from server environment (.env)     |
|  - Dual-Mode Upstream Router:                                 |
|      1) If COINGECKO_API_KEY present -> pro-api.coingecko.com |
|      2) If absent / rate-limited -> api.geckoterminal.com     |
|         + api.coingecko.com/api/v3 (auto-fallback!)           |
|  - In-Memory / Redis TTL Cache (15s pools, 30s OHLCV, 60s info)|
|  - Parallel Solana RPC Auditor (Mint/Freeze/Token-2022/Holders)|
|  - Computes deterministic Risk Score (0-100) + flags          |
+---------------------------------------------------------------+
```

**Why This Proxy Architecture Wins:**
- **Zero-Config Judge Testing:** Even if a judge builds the APK from source without configuring a paid CoinGecko key, the proxy's automatic fallback to public CoinGecko + GeckoTerminal endpoints works out of the box.
- **Rate-Limit Shield:** 15–60s response caching prevents 429 errors during demos and multi-device testing.
- **Windows Local Buildability:** Mobile app starts from `npx solana-mobile@latest create` using standard Expo SDK modules (`expo-camera`, `expo-haptics`, `expo-notifications`, `expo-secure-store`, `react-native-svg`)—no fragile NDK C++ dependencies—and compiles cleanly to `app-release.apk` / `app-debug.apk` on Windows with **JDK 21 + Android SDK 34/36**.

---

## 8. 4-Screen Mobile UX
Designed with a **tactile hardware-instrument aesthetic** (high-contrast obsidian/slate surfaces, crisp monospace telemetry, zero generic neon-gradient slop, and persistent CoinGecko attribution):

1. **Screen 1: Scanner & Live Feed (`Scan`)**
   - Full-bleed hardware viewfinder HUD with corner reticles, flash toggle, and paste/share quick-bar.
   - Bottom drawer showing **Live Trending Solana Pools** (from CoinGecko/GeckoTerminal) so a user or judge can tap a trending token immediately even without a physical QR code in front of them.
2. **Screen 2: Protocol Audit & Risk Sheet (`Verdict`)**
   - **Hero Risk Gauge (0–100)** with color-coded status (`SAFE` / `CAUTION` / `DANGER`) and instant haptic pulse on load.
   - **On-Chain Security Matrix:** Mint Authority, Freeze Authority, Token-2022 Extensions, Top-10 Holder %, Pool Age, Liquidity USD.
   - **CoinGecko Market Telemetry:** Interactive SVG OHLCV sparkline, M5/H1/H24 Buy vs. Sell pressure bar, and `"Powered by CoinGecko"` attribution badge.
   - **Primary Action Bar:** `Audited Swap` (Jupiter) / `Pay` (Solana Pay) / `Notarize Audit` (MWA Memo) + `Pin to Watchdog`.
3. **Screen 3: Watchdog & Alerts (`Watch`)**
   - Pinned long-tail tokens with live CoinGecko price & liquidity deltas.
   - Configurable local push alert triggers: Liquidity Drop (`-25%`), Sell-Pressure Spike (`>3.5x`), or Price Target, plus **Test Alert** button for instant demo verification.
4. **Screen 4: Seeker Passport & Wallet (`Wallet`)**
   - MWA connection card (supports Seed Vault, Phantom, Solflare, Fake Wallet) with **Devnet / Mainnet** toggle.
   - **Seeker Genesis Token (SGT)** verified hardware badge + **SKR** live balance (valued in USD via CoinGecko).
   - Recent MWA transaction & on-chain audit memo history with one-tap Explorer links.

---

## 9. Why It Wins 1st Place
1. **Hits Every Rubric Requirement & Bonus Point:** Native `solana-mobile` Expo build, real MWA connect + sign & send (both Devnet-safe Memo/Solana Pay and Mainnet Jupiter swap), deep CoinGecko on-chain data with attribution everywhere, zero keys in APK, and native **SGT + SKR + dApp Store** readiness.
2. **Unbeatable Track Fit ("Only Makes Sense on a Phone"):** Camera QR viewfinder + OS Share Sheet interception + tactile haptic risk pulses + local push liquidity watchdogs create a physical, pocket-first security loop a desktop browser tab cannot replicate.
3. **Judge-Proof Execution:** Judges can install the APK on a Seeker or Android Emulator with Fake Wallet, tap a trending pool or scan a QR, feel the haptic verdict, and sign a real Devnet/Mainnet transaction in under 60 seconds with zero setup friction.
4. **Protocol Depth Over Generic Clones:** While typical entries wrap `/simple/price` into a static list, AEGIS fuses CoinGecko's on-chain pool/liquidity/buy-sell-pressure graph with live Solana RPC `mintAuthority`/`freezeAuthority`/Token-2022/`topHolders` verification—solving the #1 real problem on Solana mobile: *not getting rugged while trading on the go.*
