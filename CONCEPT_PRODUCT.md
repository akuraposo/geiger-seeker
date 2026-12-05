# CONCEPT_PRODUCT: TENDER
**Role:** `concept-product` (UX / Distribution / User Wedge Strategist)  
**Track:** Long Tail: Seeker Mobile Apps with CoinGecko Data  

---

## 1. App Name & One-Liner

- **App Name:** **Tender**
- **One-Liner:** **Skim and spend your long-tail Solana gains in local currency** — a native Seeker checkout, bill-split, and profit-alert companion that prices everyday life in 40+ local fiats, checks live CoinGecko DEX pool liquidity so thin bags never wreck you on slippage, and settles via Solana Pay + MWA in one tap.

---

## 2. Target User & Retention Wedge ("Why Keep It on the Home Screen Next Week?")

### Who It Serves
**The Everyday Seeker Holder (150,000+ Solana Mobile users & global Superteam members in Jakarta, Singapore, Tokyo, Lagos, Berlin, and NYC)** whose mobile wallet looks like reality — not a clean institutional portfolio:
- A small core of `SOL` and `USDC`, plus `SKR` and **8–20 volatile "long-tail" Solana tokens** (`BONK`, `JUP`, `WIF`, `PENGU`, Meteora/Raydium micro-caps, and tokenized RWAs like `USDY`/`OUSG`/`xStocks`).
- Meanwhile, 100% of their daily expenses — coffee, lunch splits with friends, coworking passes, hackathon side-event merch — are priced in **local fiat (`IDR`, `USD`, `SGD`, `EUR`, `JPY`, `NGN`, `BRL`)**.

### The Real Everyday Problem
1. **Paper Gains Die Unspent:** Users watch a long-tail Solana token pump `+26%` on Tuesday, never skim `$15` of "house money" because manually checking DEX liquidity + swapping + calculating fiat value takes 4 apps, and ride it back down `-40%` by Friday.
2. **"Pay With Any Token" Is Dangerous Without Pool Intelligence:** Half of long-tail Solana tokens sit in thin DEX pools (`<$15k` reserve) or carry active Freeze/Mint authorities. Blindly spending or accepting `$40` of an illiquid SPL token either eats `14%` price impact or sticks a friend/merchant with an un-sellable token.
3. **Crypto Bill-Splitting Has Zero Consumer UX:** Standard Solana Pay QR codes assume static `USDC` or `SOL` amounts without live multi-currency FX conversion, per-person dinner splitting, or cryptographic fiat receipts.

### The High-Frequency Weekly Retention Loop + Viral Distribution Wedge
- **Morning / Background Loop (Solo Retention — 5x/week):** Tender tracks the user's long-tail Solana bags in their **home fiat currency** and sends local Android notifications when a liquid bag hits a "Spendable Gain" threshold (*"🟢 Your $JUP bag is up +Rp 285,000 ($18.10) today on $14.2M pool liquidity — tap to skim or spend"*).
- **Social / Checkout Loop (Built-In K-Factor — 3x/week):** Whenever **one** Seeker owner uses Tender to split a `$48` dinner tab (`÷ 4 = $12.00/each`) via QR, NFC tap, or shared WhatsApp/Telegram receipt card, **three friends at the table interact with Tender and see `"Live FX & Liquidity Powered by CoinGecko"`**. Every split bill is an organic product demo.

---

## 3. Phone-Only Hardware Loop ("Why This Could Never Be a Browser Tab")

Tender weaves **five native Android / Seeker capabilities** into one cohesive physical-world payment workflow:

| Phone Hardware / OS Capability | Expo / Android Implementation | Exact Role in Tender's User Loop |
| :--- | :--- | :--- |
| **1. Camera Viewfinder (`QR & Address HUD`)** | `expo-camera` (`CameraView` barcode scanner) | Instantly scans merchant **Solana Pay (`solana:...`) QR codes** or friend split-bill QRs at a counter or dinner table in `<300ms`, immediately opening the Smart Bag Spend Sheet. |
| **2. NFC Tap-to-Pay / Tap-to-Split** | Android OS `NDEF_DISCOVERED` intent filter (`solana:` URI) + `react-native-nfc-manager` (with graceful emulator fallback) | Tap two Android/Seeker phones or an NFC coaster at a booth to beam/ingest a fiat-locked Solana Pay request without even opening the camera. |
| **3. Tactile Haptic Vocabulary** | `expo-haptics` | **Mechanical detents** while dialing a bill split (`÷ 2`, `÷ 3`, `÷ 4`); **double-pulse warning buzz** if the user selects a thin-liquidity pool (`<$15k` reserve or `>3%` impact); **crisp confirmation chord** the millisecond MWA broadcasts the signed tx. |
| **4. Local "Spendable Gain" Push Alerts** | `expo-notifications` (100% local/background — zero brittle Firebase key dependency) | Fires actionable pocket alerts when a watched long-tail Solana token crosses a user's fiat profit target *and* passes CoinGecko's liquidity floor; tapping deep-links straight to the Skim/Spend sheet. |
| **5. Native Share Sheet & Deep Links** | React Native `Share` + `expo-linking` (`solana://` & `tender://`) | Shares split-bill payment links and signed thermal-style cryptographic receipts directly to WhatsApp, Telegram, or X in one tap. |

---

## 4. CoinGecko API & On-Chain Solana Endpoints Used

CoinGecko is not decorative ticker wallpaper in Tender — **CoinGecko is the pricing oracle, slippage-safety engine, and token-legitimacy gatekeeper** behind every single tap.

All requests flow through Tender's Zero-Key Backend Proxy with mandatory **"Powered by CoinGecko"** visual attribution + deep links on every data surface:

1. **Multi-Fiat FX & Reference Pricing — `GET /api/v3/simple/price` & `GET /api/v3/simple/supported_vs_currencies`**
   - Converts `SOL`, `USDC`, `SKR`, and CoinGecko-listed Solana assets simultaneously into **40+ real-world local currencies** (`usd`, `idr`, `sgd`, `eur`, `jpy`, `gbp`, `ngn`, `brl`, `php`, `inr`, `krw`), including `include_24hr_change=true` and `include_last_updated_at=true` to lock live FX quotes on bills.
2. **Long-Tail Solana Token Intelligence (51M+ Tokens) — `GET /api/v3/onchain/networks/solana/tokens/multi/{addresses}`**
   - Prices *any* arbitrary SPL mint in the user's wallet (including brand-new Raydium, Orca, Meteora, or PumpSwap tokens not listed on centralized exchanges), returning live USD price, `total_reserve_in_usd`, `volume_usd.h24`, and `fdv_usd`.
3. **DEX Pool Liquidity & Spendability Scoring — `GET /api/v3/onchain/networks/solana/tokens/{address}/pools`**
   - Inspects the top active Solana DEX pools for each token (`reserve_in_usd`, `price_change_percentage.h1`, `price_change_percentage.h24`, `transactions.h1.buys` vs `sells`).
   - Powers Tender's proprietary **Spendability Score (`0–100`) & Effective Bill Slippage Estimator**: calculates `bill_usd / (pool_reserve_usd * 0.5)` to warn users *before* spending from a shallow pool or catching a falling knife during heavy 1h sell pressure.
4. **Token Legitimacy, RWA Parity & Security Metadata — `GET /api/v3/onchain/networks/solana/tokens/{address}/info`** *(combined with Solana RPC `getParsedAccountInfo` for Mint/Freeze Authority)*
   - Surfaces CoinGecko GT Score, holder/pool metadata, RWA reference parity (ensuring tokenized treasuries/stocks like `USDY` or `xStocks` aren't spent at a DEX discount to NAV), and blocks illiquid honeypot tokens from being accepted in Merchant/Split mode.
5. **Micro-Trend OHLCV Sparklines — `GET /api/v3/onchain/networks/solana/pools/{pool_address}/ohlcv/hour?limit=24`**
   - Renders lightweight native SVG 24-hour price/volume sparklines inside the Spend Picker so users visually confirm momentum before skimming gains.
6. **Long-Tail Discovery & Search — `GET /api/v3/onchain/search/pools?query={q}&network=solana` & `GET /api/v3/onchain/networks/solana/trending_pools`**
   - Lets users search and pin *any* long-tail Solana token or trending pool to their Spendable Bags watchtower (and feeds realistic live Solana long-tail bags in Judge Sandbox Mode).

### Attribution Compliance
Every screen displaying price, FX conversion, sparklines, or pool liquidity renders a compliant **CoinGecko Attribution Badge** (`"Data powered by CoinGecko"` with official mark, tapping through to the specific token's CoinGecko / GeckoTerminal page or `https://www.coingecko.com`).

---

## 5. Solana MWA + Seeker SGT/SKR Flow (Effortless Judge & Daily-User Onboarding)

### Frictionless Mobile Wallet Adapter (`MWA`) Lifecycle
- Built directly from `npx solana-mobile@latest create` (Expo React Native template) using `@solana-mobile/mobile-wallet-adapter-protocol-web3js` (`transact`) and `@solana/web3.js`.
- **1-Tap Connect + Cached `auth_token` Reauthorization:** First launch performs `wallet.authorize({ identity, chain })` and securely caches `auth_token` in `AsyncStorage`. Subsequent checkouts call `wallet.reauthorize` silently inside a single `transact()` session — **connecting and signing takes one biometric tap, just like Apple Pay / Google Pay.**

### Judge-Proof Dual Execution Mode (`Fake Wallet` / Devnet + Mainnet Live)
Judges test APKs using **Fake Wallet** on Android Emulators or un-funded test Seeker devices. Tender guarantees a **100% working, zero-dead-end judge run** alongside full Mainnet utility:

1. **Out-of-the-Box Judge Sandbox (`solana:devnet` + Fake Wallet Compatible):**
   - Connects cleanly to **Solana Mobile Fake Wallet**, Seed Vault Wallet, Phantom, or Solflare.
   - Automatically checks Devnet SOL balance and triggers a 1-tap `requestAirdrop` fallback (with secondary public Devnet faucet fallback / minimal-lamport self-transfer mode if RPC airdrop rate-limits) so signing **never fails due to `0 SOL`**.
   - Populates a clearly labeled **"Live CoinGecko Demo Bag"** (`SOL`, `SKR`, `BONK`, `JUP`, `WIF`, `USDY`) driven by **100% real-time Mainnet CoinGecko FX & DEX pool liquidity data**, so judges experience real dynamic slippage/skim recommendations even on an empty Fake Wallet.
   - Executes a **real, verifiable on-chain Solana Devnet transaction** combining `SystemProgram.transfer` + **`SPL Memo v2` (`MemoSq4gqABAXKb96qnH8TysNcWxMyWCqXgDLGmfcHr`)** recording a deterministic cryptographic payment proof:
     `{"app":"tender/v1","fiat":"12.50 USD","fx_src":"coingecko","token":"BONK","pool_liq_usd":14200000,"sgt":true}`
   - Returns a live clickable **Solana Explorer (`?cluster=devnet`)** signature on the Thermal Receipt screen.
2. **Mainnet Live Mode (`solana:mainnet` Toggle):**
   - Reads real wallet SPL holdings via `getParsedTokenAccountsByOwner` (`Tokenkeg...` + `TokenzQd...` Token-2022).
   - Builds standard **Solana Pay** native `SOL` / `SPL` transfer transactions (and optional Jupiter v6 ExactOut swap-to-USDC settlement route when spending a volatile long-tail token to a USDC-preferring recipient), signed & sent via MWA `signAndSendTransactions`.

### Native Seeker Bonus Integration (`SGT` + `SKR` + dApp Store Kit)
- **Seeker Genesis Token (`SGT`) On-Chain Verification:** Queries Token-2022 accounts on wallet connect to verify ownership of the official Solana Mobile **Seeker Genesis Token** group/mint authority (with an honest `"Preview Seeker SGT Perks"` inspector mode for judges testing on Fake Wallet). Verified Seeker holders unlock:
  - **Seeker Verified Gold Stamp** on every shared split-bill & thermal receipt.
  - **0% Smart-Route Fee Tier** & unlimited local profit-skim alerts.
- **`SKR` Token First-Class Citizen:** Dedicated live CoinGecko tracking for **`SKR`** (Seeker ecosystem token), a 1-tap **`Pay / Tip in SKR`** button in the Ring-Up POS calculator, and `SKR` loyalty tally tracking.
- **Complete Solana dApp Store Readiness (`dapp-store/`):** Repository ships with a production-ready `dapp-store/config.yaml` (`publisher`, `app`, `release`, Android package metadata, 512×512 icon, 1200×600 feature banner, 4 portrait 1080×1920 screenshots, and Gradle release-signing scripts).

---

## 6. Architecture & Zero-Key Proxy Design

```
┌─────────────────────────────────────────────────────────────────────────┐
│  TENDER ANDROID APK (Expo RN • Solana Mobile Template • 0 API Keys)     │
│  ┌──────────────┐ ┌──────────────┐ ┌──────────────┐ ┌────────────────┐  │
│  │ Camera / NFC │ │ Spend Engine │ │ MWA Transact │ │ Local Alerts & │  │
│  │ QR Scanner   │ │ & Fiat Calc  │ │ + FakeWallet │ │ AsyncStorage   │  │
│  └──────┬───────┘ └──────┬───────┘ └──────┬───────┘ └────────────────┘  │
└─────────┼────────────────┼────────────────┼─────────────────────────────┘
          │ HTTPS (JSON)   │                │ JSON-RPC + MWA Intent
          ▼                ▼                ▼
┌──────────────────────────────────┐   ┌──────────────────────────────────┐
│  TENDER ZERO-KEY EDGE PROXY      │   │  SOLANA BLOCKCHAIN & WALLET      │
│  (Cloudflare Worker / Netlify)   │   │  • Fake Wallet / Seed Vault MWA  │
│  • Server-only COINGECKO_API_KEY │   │  • Devnet (Transfer + SPL Memo)  │
│  • 30s Edge Cache + Rate Guard   │   │  • Mainnet (SPL / Solana Pay +   │
│  • Pro/Demo CG -> Public Onchain │   │    SGT Token-2022 Verification)  │
│    automatic failover            │   └──────────────────────────────────┘
└─────────────────┬────────────────┘
                  ▼
┌──────────────────────────────────┐
│  COINGECKO REST & ONCHAIN API    │
│  • /simple/price (40+ Fiats)     │
│  • /onchain/.../solana/tokens    │
│  • /onchain/.../pools & /ohlcv   │
└──────────────────────────────────┘
```

### How Zero-Key Security & Judge Reliability Are Guaranteed
1. **Strict Zero-Secret APK Policy:** The mobile app only knows `EXPO_PUBLIC_PROXY_URL` (pointing to our live deployed HTTPS Edge Proxy, with `.env.example` documented for self-hosting). A pre-release CI/build script scans the compiled Hermes/JS bundle and APK resources to verify **zero occurrences** of `CG-`, `x-cg-pro-api-key`, or `x-cg-demo-api-key`.
2. **Resilient Dual-Upstream Proxy (`/proxy`):**
   - Injects `process.env.COINGECKO_API_KEY` server-side (`pro-api.coingecko.com/api/v3` or `api.coingecko.com/api/v3`).
   - **Zero-Config Judge Fallback:** If someone clones the repo and runs the proxy locally *without* pasting a paid key, the proxy seamlessly falls back to public CoinGecko + GeckoTerminal Solana Onchain endpoints (`api.geckoterminal.com/api/v2/networks/solana/...`) normalized into the exact same response schema, backed by a 30-second in-memory/edge SWR cache so rate limits never break a live judge review.
3. **100% Clean Windows Local APK Compilation:**
   - Uses pure Expo SDK prebuild (`npx expo prebuild --platform android`) + Gradle `./gradlew assembleRelease` under **JDK 21 + Android SDK 34/36** on Windows — zero fragile NDK/C++ dependencies.

---

## 7. 4-Screen Anti-Slop Mobile UX ("Warm Thermal Paper × Precision Fintech")

Instead of generic dark-purple Web3 neon slop, Tender uses a **tactile consumer fintech aesthetic** inspired by Wise, Cash App, and Teenage Engineering thermal receipts: high-contrast **Warm Alabaster (`#F7F5F0`) & Deep Ink (`#111315`)** surfaces, tabular monospaced figures for exact FX & pool reserves, emerald/amber liquidity pills, and perforated receipt cards.

### Screen 1: `Bags & Skim` (Home Screen)
- **Header:** Local Fiat selector pill (`🇮🇩 IDR` / `🇺🇸 USD` / `🇸🇬 SGD` / `🇪🇺 EUR`), MWA Wallet pill + **Seeker `SGT` Badge**, and `Devnet Sandbox ⇄ Mainnet` pill.
- **Hero Card:** **"Liquid & Spendable Today"** in local fiat (`Rp 4,820,000` / `$304.50`), calling out **"🟢 Today's Skimmable Green: +Rp 310,000 (+19.4% on $BONK)"** with a 1-tap **`Skim / Spend Gain`** CTA.
- **Spendable Bags List:** Every wallet token (plus `SKR` & pinned long-tail/RWA tokens) ranked by **CoinGecko Spendability Score**:
  - Displays live local fiat value, 24h % change, 24h SVG sparkline, **Pool Depth Pill** (`$14.2M Liq • 0.03% slip` vs `⚠️ $8.1k Thin Pool`), and a **Profit-Alert Bell** (sets a 1-tap local notification trigger, with an instant `"Test Alert"` button for judges).
- **Sticky Attribution Footer:** `"Live FX & Solana Pool Data Powered by CoinGecko"`.

### Screen 2: `Scan & Pay` (Camera QR + NFC Checkout)
- **Live Camera Viewfinder:** Crisp reticle scanning any `solana:` Solana Pay QR code or wallet address + top **NFC Tap Ready** pulse + bottom **`⚡ Load Sample Café Bill ($6.50 / Rp 102k)`** pill so solo emulator judges can trigger a realistic scan flow in 1 tap.
- **Smart Token Spend Sheet (Slide-Up):**
  - Displays bill amount in local fiat, auto-selecting the optimal token from the user's wallet (*"Recommended: Spend +19.4% $BONK gain — keeps your SOL untouched"*), with horizontal pills to switch to `SKR`, `USDC`, `SOL`, or any long-tail token.
  - **CoinGecko Liquidity & Safety Drawer:** Shows top DEX pool (e.g., Raydium/Meteora), Pool Reserve USD, 1h Buy/Sell ratio (`64% Buys`), estimated price impact for this exact bill, and Mint/Freeze Authority check.
  - **Primary CTA:** **`Pay $6.50 via MWA`** -> triggers native MWA `transact` -> haptic success chord -> transitions to Screen 4.

### Screen 3: `Ring Up & Split` (Local Fiat POS + NFC/QR Generator)
- **Tactile Keypad:** Enter any amount in local currency (`$48.00` or `Rp 240,000`), pick a quick category tag (`☕ Coffee`, `🍕 Dinner Split`, `🎟️ Merch`), and dial the **Haptic Split Stepper (`÷ 1` to `÷ 8`)** -> shows exact per-person fiat + live CoinGecko `USDC` / `SOL` / `SKR` equivalents.
- **Live Request Card:** Generates a scannable **Solana Pay QR Code** + activates **Android NFC NDEF URI** + **`Share Split Card`** (native Android Share Sheet) + **`Pay My Share Now (MWA)`** so a single tester can ring up a split bill and immediately settle Share #1 on the same device.

### Screen 4: `Receipts & Seeker Perks` (Cryptographic Thermal Receipt)
- **Perforated Thermal Receipt Card:** Displays item memo, local fiat settled, token spent, locked CoinGecko FX timestamp & pool liquidity snapshot, verified **Seeker `SGT` Gold Stamp**, `SKR` reward points earned, clickable **Solana Explorer Tx Hash**, and CoinGecko attribution mark — ready to export via Android Share Sheet.
- **Seeker Readiness & Activity Ledger:** Past local receipts + live **Seeker `SGT` / `SKR` Status Card** + `dApp Store` build info.

---

## 8. Why Tender Wins 1st Place ($6,048)

1. **Solves Criterion #1 ("Next-Week Home Screen Retention") Better Than Scanners or Tickers:** Most entries will build generic token scanners or static price alerts (Prompts #1 & #2). Tender captures an **everyday, emotional, multiplayer financial habit** — turning paper meme/long-tail gains into real-world coffee and dinner splits in your own local currency.
2. **Deep, Indispensable CoinGecko Integration:** Uses 6 distinct CoinGecko REST & Solana Onchain endpoints together (40+ local fiat FX + 51M long-tail token pricing + DEX pool reserves + 1h buy/sell pressure + OHLCV sparklines + GT security metadata). Without CoinGecko, the product literally cannot safely quote or route a long-tail payment.
3. **Zero-Friction 45-Second Judge Experience on `Fake Wallet`:** A judge on an Android Emulator with `Fake Wallet` and `0` mainnet funds can connect via MWA, inspect live CoinGecko Mainnet pool intelligence, tap `"Load Sample Café Bill"` or ring up a `÷ 3` dinner split in their local currency, sign a real on-chain Devnet transfer + SPL Memo receipt, test a local push alert, and inspect the Explorer link in **under 45 seconds**.
4. **Unmistakably Phone-Only + Maximum Seeker Bonus Points:** Combines **Camera + NFC + Haptics + Local Push Notifications + Android Share Sheet**, first-class **`SKR`** utility, **`SGT`** Token-2022 verification, a strict **Zero-Key Edge Proxy**, and a complete **`dapp-store/`** publishing kit.
