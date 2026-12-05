# GEIGER — Tactile Long-Tail Token Counter for Solana Seeker

> **Track:** Long Tail: Seeker Mobile Apps with CoinGecko Data
> **Angle:** Asymmetric Hardware-Instrument UX & Unforgettable 3-Minute Demo

---

## 1. App Name & One-Liner

**App Name:** **GEIGER** *(Solana Long-Tail Scanner · Powered by CoinGecko)*

**One-Liner:**
Point your Solana Seeker at any token QR or mint address and **physically feel** its on-chain risk through a Geiger-counter haptic pulse—powered by live CoinGecko Solana pool telemetry, Seeker SGT/SKR hardware verification, and one-thumb MWA execution.

---

## 2. Target User

**On-the-go Solana Seeker traders, conference/alpha-group degens, and mobile-first DeFi users** who discover long-tail Solana tokens on X, Telegram, laptops, or in-person QR codes—and need a 3-second gut check on real liquidity, sell pressure, pool age, and token safety **before** their thumb hits "Sign" in Seed Vault.

Most traders get rugged on mobile because checking DEX liquidity, 24h buy/sell ratios, pool age, and mint/freeze risk requires jumping across 4 laggy browser tabs. **GEIGER** turns the Seeker phone itself into a pocket-sized hardware telemetry instrument you keep on your home screen.

---

## 3. The Phone-Only Hardware Loop (Why It ONLY Makes Sense on a Phone)

A browser tab cannot replicate **GEIGER**. The entire product is built around four synchronized Android/Seeker hardware primitives:

1. **Live Camera Reticle HUD (`expo-camera`):**
   - Opens directly into a precision industrial viewfinder. Point at any Solana Pay QR, token mint QR, or address on a friend's screen/laptop.
   - Instant lock-on reticle overlays live CoinGecko price, pool liquidity, 24h volume, buy/sell pressure bar, and a `0–100` **Radiation (Risk) Index** right over the camera feed.
   - *Emulator / Desk-Judge Friendly:* Includes a one-tap **Lens Target / Paste Mint** drawer (with live trending long-tail Solana tokens + `SKR` + `BONK` + `JUP`) and Android clipboard/share-intent detection so judges testing on an Android Emulator + Fake Wallet get the exact same HUD lock-on flow without needing a physical QR in front of a webcam.
2. **Tactile Haptic Geiger Pulse (`Vibration.vibrate` + `expo-haptics`):**
   - The phone physically translates CoinGecko on-chain risk into distinct Android haptic waveforms the moment a token locks:
     - **Clean / Deep Liquidity (Risk 0–25 · Phosphor Green):** Single crisp mechanical detent click (camera-shutter feel).
     - **Caution / Thin Pool (Risk 26–64 · Signal Amber):** Double rhythmic pulse.
     - **Hazard / Rug-Profile (Risk 65–100 · Hazard Orange-Red):** Rapid staccato Geiger-counter crackle (`[0, 45, 55, 45, 40, 65, 35, 90]`) synchronized with a pulsing reticle ring.
   - Users literally *feel* a sketchy micro-cap pool before they even finish reading the numbers.
3. **Shake-to-Sweep Long-Tail Radar (`expo-sensors` Accelerometer):**
   - On the Radar screen, a physical shake of the Seeker fires a mechanical ratchet haptic burst and sweeps CoinGecko's newest & trending long-tail Solana pools in real time—sorting fresh opportunities by liquidity depth, volume velocity, and risk rating.
4. **Local Sentinel Alerts (`expo-notifications`):**
   - One tap on any scanned token arms a **Pocket Sentinel** threshold (e.g., *"Alert me if liquidity drops >20% or price moves ±10%"*). Fires native Android high-priority local notifications with custom vibration patterns that deep-link straight back into the token's live HUD.

---

## 4. CoinGecko API & On-Chain Endpoints Used

All market and long-tail intelligence is driven by **CoinGecko API v3 On-Chain (`solana` network)**, proxied cleanly through our backend with automatic graceful fallback to CoinGecko's public GeckoTerminal v2 API when running without a paid key:

| Feature | CoinGecko On-Chain / Market Endpoint | Data Extracted |
| :--- | :--- | :--- |
| **Token & Risk Lock-On** | `GET /onchain/networks/solana/tokens/{address}?include=top_pools` | Live USD price, FDV, market cap, 24h volume, total reserve USD, primary DEX pool address |
| **Token Metadata & Trust** | `GET /onchain/networks/solana/tokens/{address}/info` | GT Score, CoinGecko coin ID, verified socials, description, image, holder/metadata signals |
| **Pool Depth & Pressure** | `GET /onchain/networks/solana/tokens/{address}/pools` | Pool age (`pool_created_at`), DEX venue (Raydium/Orca/Meteora/PumpSwap), 5m/1h/24h buys vs. sells count, price change %, reserve USD |
| **Micro-Chart OHLCV** | `GET /onchain/networks/solana/pools/{pool_address}/ohlcv/hour?aggregate=1&limit=24` | 24-hour candlestick / sparkline telemetry rendered directly in the HUD |
| **Live Tape / Whale Flow** | `GET /onchain/networks/solana/pools/{pool_address}/trades` | Recent on-chain buys/sells, USD trade size, maker address snippets for sell-pressure confirmation |
| **Shake-to-Sweep Radar** | `GET /onchain/networks/solana/trending_pools` & `/new_pools` | Live long-tail Solana movers and newly launched pools |
| **Instant Search** | `GET /onchain/search/pools?query={q}&network=solana` | Search any of 51M+ long-tail tokens by ticker, name, or mint address |
| **Reference & SKR Pricing** | `GET /simple/price?ids=solana,usd-coin&vs_currencies=usd` | Reference SOL/USDC conversion for MWA transaction previews |

### Deterministic Radiation (Risk) Engine (100% Real Data)
The `0–100` Radiation Score (lower = safer, higher = radioactive) is computed transparently from live CoinGecko on-chain fields + Solana RPC mint inspection (`getParsedAccountInfo`):
- **Liquidity Depth (30 pts):** Reserve USD `< $10k` (+30), `< $50k` (+18), `< $250k` (+8), `>= $250k` (0).
- **Pool Age (20 pts):** `< 24h` (+20), `< 7d` (+10), `>= 7d` (0).
- **Sell Pressure Ratio (20 pts):** 1h/24h sells significantly exceeding buys (+10 to +20).
- **On-Chain Mint/Freeze Authority (20 pts):** Active `mintAuthority` (+10) or `freezeAuthority` (+10) read directly from Solana RPC.
- **Metadata / GT Trust Score (10 pts):** Missing verified metadata or low CoinGecko/GT score (+10).

### CoinGecko Attribution Everywhere
- Persistent, crisp attribution footer on every data screen and shared Field Telemetry Card: **CoinGecko mark + `"Powered by CoinGecko"`** linking to `https://www.coingecko.com?utm_source=geiger-seeker&utm_medium=referral`.

---

## 5. Solana MWA + Seeker SGT / SKR Flow

Built directly on `@solana-mobile/mobile-wallet-adapter-protocol-web3js` + `@solana/web3.js` from the official Solana Mobile template:

1. **One-Tap MWA Connect (Mainnet + Devnet Toggle):**
   - Connects seamlessly to **Seed Vault Wallet (Seeker)**, Phantom, Solflare, and **Solana Mobile Fake Wallet** (so judges can test every flow on an emulator in seconds).
   - Persists `auth_token` cleanly and displays truncated wallet address + live SOL balance.
2. **Seeker Hardware Identity (`SGT` + `SKR` Awareness — Bonus Points):**
   - On connect, GEIGER queries the wallet's SPL / Token-2022 accounts for:
     - **Seeker Genesis Token (SGT):** Unlocks the **"SEEKER VERIFIED"** hardware badge in the HUD header, high-frequency Sentinel alerts, and pro Radiation breakdown.
     - **`$SKR` Token Balance:** Displays live `$SKR` holdings with CoinGecko valuation right in the Wallet/Vault drawer, plus quick-inspect pinned access.
3. **Real Sign & Send On-Chain Action (Not Just a Connect Button):**
   - **Action A — Hold-to-Stamp On-Chain Safety Receipt (Memo Tx):** Users hold the tactile hardware trigger (escalating haptic ticks) to sign & broadcast a real Solana Memo transaction (`MemoSq4gqABAXKb96qnH8TysNcWxMyWCqXgDLGmfcHr`) recording a verifiable on-chain audit stamp: `GEIGER|MINT:<addr>|RISK:<score>/100|LIQ:$<usd>|CG`. Works identically on **Devnet and Mainnet** with near-zero fees and instant Solana Explorer link verification.
   - **Action B — Safe Quick-Send / Solana Pay Execution:** When scanning a Solana Pay QR (`solana:<recipient>?amount=...&spl-token=...`), GEIGER runs the token through the Radiation check *first*, then lets the user sign & send the real SOL/SPL transfer via MWA only after seeing and feeling the risk pulse.

---

## 6. Architecture & Zero-Key Proxy

```
┌────────────────────────────────────────────────────────────────┐
│  GEIGER Native Android App (Expo / React Native)               │
│  Bootstrapped from: npx solana-mobile@latest create            │
│  • Camera Reticle HUD (expo-camera)                            │
│  • Haptic Geiger Engine (Vibration + expo-haptics)             │
│  • Shake-to-Sweep (expo-sensors)                               │
│  • Sentinel Alerts (expo-notifications)                        │
│  • MWA Wallet + SGT/SKR + Memo/Pay Tx (@solana-mobile/mwa)     │
│  • ZERO API KEYS IN APK (only EXPO_PUBLIC_PROXY_URL)           │
└──────────────────────────┬─────────────────────────────────────┘
                           │ HTTPS JSON (rate-limited, cached)
                           ▼
┌────────────────────────────────────────────────────────────────┐
│  GEIGER Edge Proxy Backend (Node/Express or Netlify/CF Worker) │
│  • Reads COINGECKO_API_KEY from server env ONLY (.env.example) │
│  • Primary: pro-api.coingecko.com / api.coingecko.com/api/v3   │
│  • Automatic Fallback: api.geckoterminal.com/api/v2 (public)   │
│  • 20s TTL response cache + normalized risk telemetry schema   │
└──────────────────────────┬─────────────────────────────────────┘
                           │
                           ▼
            CoinGecko On-Chain API (Solana)
```

- **Local Windows APK Build:** `npx expo prebuild --platform android` -> `cd android && ./gradlew assembleRelease` using JDK 21 + Android SDK 34/36, producing a signed, standalone installable `.apk` uploaded to GitHub Releases.
- **Solana dApp Store Readiness (Bonus Points):** Ships with a complete `dapp-store/` directory containing `config.yaml`, 512x512 adaptive app icon, 1200x600 feature banner, and 4 phone screenshots ready for `npx dapp-store validate`.

---

## 7. 4-Screen Mobile UX (Teenage Engineering × Pocket Bloomberg)

**Visual Language (Anti-Slop):**
No generic dark-purple/neon-cyan crypto gradients. **GEIGER** looks like a physical **Teenage Engineering / Braun Dieter Rams hardware instrument**:
- **Surfaces:** Warm matte bone (`#F4F2EC`) light instrument shell paired with deep anodized carbon (`#121316`) viewfinder & telemetry panels, separated by crisp `1px` hairlines (`#D8D4C8` / `#262930`).
- **Typography:** Bold geometric grotesque headers (`Space Grotesk`) + tabular monospace telemetry (`JetBrains Mono`) so numbers never jitter as prices tick.
- **Signal Palette:** Safety Orange (`#FF4D00`), Phosphor Emerald (`#00C853`), Hazard Amber (`#FFB300`), and Signal Crimson (`#E53935`)—used *only* as physical LED indicators and risk arcs.

### Screen 1: **RETICLE** (Camera Scanner & Instant Risk HUD)
- Full-bleed live camera viewfinder with a minimalist crosshair reticle, top hardware status bar (`MWA Connected`, `SGT Verified` LED, `Devnet/Mainnet` switch), and bottom tactile slide-up **Telemetry Deck**.
- Scanning a QR or picking a target snaps the reticle into lock, fires the **Geiger Haptic Pulse**, and displays: Token Symbol, Live USD Price, **Radiation Dial (`0–100`)**, Liquidity Reserve, Pool Age, 1h Buy/Sell Ratio bar, Mint/Freeze Authority LEDs, 24h sparkline, and CoinGecko attribution.
- Bottom tactile **Hold-to-Stamp (MWA)** trigger + **Arm Sentinel** bell button.

### Screen 2: **RADAR** (Shake-to-Sweep Long-Tail Discovery)
- Live feed of CoinGecko's **Trending** and **New Solana Pools**, plus a pinned **Seeker Ecosystem (`SKR`, `SOL`, `JUP`)** strip.
- Prominent tactile indicator: **"SHAKE SEEKER TO SWEEP"** (with a manual sweep button for emulators). Shaking triggers ratchet haptics and refreshes the freshest long-tail pools, each badged with a color-coded Radiation LED (`SAFE` / `WARN` / `HAZARD`).
- Tapping any pool loads it straight into the full **Telemetry & MWA Action Sheet**.

### Screen 3: **SENTINEL** (Pocket Watchlist & Local Alerts)
- Manage active long-tail watchdogs armed from Reticle or Radar.
- Set crisp hardware-style threshold toggles (`Liq Drop -20%`, `Price +15%`, `Price -15%`, `Test Alert Now`).
- Includes a **"Fire Test Alert"** trigger so judges can immediately experience the native Android notification + custom haptic buzz during evaluation.

### Screen 4: **VAULT** (MWA Wallet, Seeker SGT/SKR & On-Chain Receipts)
- MWA Connect / Disconnect / Switch Cluster (`Devnet` / `Mainnet-Beta`).
- **Seeker Hardware Card:** Displays live on-chain **SGT (Seeker Genesis Token)** verification status and **`$SKR`** balance + CoinGecko USD value.
- **On-Chain Audit Log:** List of all tokens you've stamped on-chain via MWA Memo transactions, with one-tap **View on Solscan / Solana Explorer** links and **Share Field Card** (Android native share sheet).

---

## 8. The 3-Minute Demo Director Storyboard

| Time | Beat | What Judges See & Feel |
| :--- | :--- | :--- |
| **0:00–0:25** | **The Hook** | Hold up Seeker (or emulator). *"Every mobile trader has aped a sketchy Solana token because checking pool depth takes 4 browser tabs. Meet GEIGER—a pocket Geiger counter for Solana's long tail."* |
| **0:25–1:05** | **The Magic Moment (Camera + Haptics)** | Point camera at a sketchy micro-cap QR -> Reticle snaps crimson, **audible/visible Geiger haptic hazard burst**, Radiation `82/100` (Liquidity `$6.4k`, Pool Age `3h`, Sell Pressure `78%`, Freeze Auth `ON`). Then point at a clean token (`JUP`/`SKR`) -> Crisp single click, Radiation `12/100`, Phosphor Green. |
| **1:05–1:40** | **Shake-to-Sweep Radar** | Switch to **RADAR**, physically shake the phone -> fresh CoinGecko trending/new Solana pools cascade in with live OHLCV & trade tape. Highlight `"Powered by CoinGecko"` attribution & zero-key proxy architecture. |
| **1:40–2:30** | **Real MWA + SGT/SKR + On-Chain Tx** | Connect via MWA (Seed Vault / Fake Wallet), show **SGT Verified** badge + live `$SKR` balance. Hold the tactile **Stamp & Verify** trigger -> MWA signs & broadcasts a real Solana Memo transaction -> tap Explorer link to prove live on-chain confirmation. |
| **2:30–3:00** | **Sentinel Alert + dApp Store Ready** | Arm a Sentinel alert -> native Android notification drops down from the top bar. Flash `dapp-store/config.yaml` & installable APK release. *"GEIGER: feel the liquidity before you sign."* |

---

## 9. Why GEIGER Wins 1st Place

1. **Unmistakably Phone-Only:** Camera viewfinder HUD + custom haptic risk waveforms + accelerometer shake-to-sweep + native Android local notifications. Impossible to fake as a wrapped web app.
2. **Deep CoinGecko Long-Tail Mastery:** Uses 7+ real CoinGecko Solana on-chain endpoints (token reserves, multi-pool depth, pool age, 1h/24h buy/sell pressure, OHLCV, live trades, trending/new pools) driving a deterministic risk engine—with clean attribution everywhere and **zero API keys in the APK**.
3. **Judge-Proof MWA Execution:** Built on `npx solana-mobile@latest create`, tested end-to-end with Fake Wallet and Seeker Seed Vault, featuring real on-chain transactions (Memo Attestation + Solana Pay) that work out of the box on Devnet or Mainnet.
4. **Maximum Bonus Points:** Native **Seeker Genesis Token (SGT)** verification, **`$SKR`** token tracking, and a complete **Solana dApp Store** publishing kit (`dapp-store/config.yaml` + assets).
5. **Category-of-One Visual Identity:** Teenage Engineering × Pocket Bloomberg industrial design stands miles apart from generic dark-neon hackathon clones—making judges immediately say *"we want this on the Solana dApp Store tomorrow."*
