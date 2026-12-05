# Hackathon Rubric & Competitor Landscape
**Track:** Long Tail: Seeker Mobile Apps with CoinGecko Data
**URL:** https://superteam.fun/earn/listing/long-tail-seeker-mobile-apps-with-coingecko-data
**Organizers:** CoinGecko API × Superteam × Solana Mobile
**Deadline:** December 15, 2026, 23:59:59 UTC (Winners announced Dec 22, 2026)
**Current Competition:** Only 7 submissions so far (high EV, low competition).

---

## 1. Prize Pool ($16,442 USD Total Value)
- **1st Place ($6,048):** $3,000 USDC + 3 Seeker devices ($1,500) + 1-year CoinGecko API Analyst plan ($1,548)
- **2nd Place ($4,548):** $2,000 USDC + 2 Seeker devices ($1,000) + 1-year CoinGecko API Analyst plan ($1,548)
- **3rd Place ($3,298):** $1,250 USDC + 1 Seeker device ($500) + 1-year CoinGecko API Analyst plan ($1,548)
- **4th Place ($1,274):** 1 Seeker device ($500) + 6-month Analyst plan ($774)
- **5th Place ($1,274):** 1 Seeker device ($500) + 6-month Analyst plan ($774)

---

## 2. Hard Requirements (Disqualification If Violated)
1. **Native Android App ONLY (Expo, React Native, or Kotlin):**
   - MUST start from an official Solana Mobile template (`npx solana-mobile@latest create` / `templates.solanamobile.com`).
   - **DISQUALIFIED:** Web apps, PWAs, Bubblewrap, Solana Mobile webshell, or wrapped web apps of any kind.
2. **Working Wallet Flow via MWA or Seeker Connect:**
   - Must connect and sign through **Mobile Wallet Adapter (MWA)** or **Seeker Connect**.
   - Judges WILL install the APK on a Seeker / Android device / emulator with Fake Wallet and run the connect & sign flow themselves.
   - Devnet or Mainnet are both accepted.
3. **CoinGecko API at the Core + Attribution:**
   - CoinGecko market/onchain data must drive the core product (21k+ coins, 51M+ onchain tokens via `solana` network, DEX pools, OHLCV, token security/holders, wallet PnL, RWA).
   - **Attribution required** wherever CoinGecko data is shown (following CoinGecko attribution guide: logo/text "Powered by CoinGecko" + link).
4. **Zero API Keys in APK or Repo (CRITICAL DISQUALIFIER):**
   - "Keep your API key out of the APK. Anything bundled in an APK can be extracted, and a leaked key takes an entry out of the running."
   - MUST route CoinGecko API calls through a lightweight proxy/backend we control (which reads `COINGECKO_API_KEY` from server env, supporting both Pro/Analyst `pro-api.coingecko.com` and automatic fallback to public CoinGecko + GeckoTerminal on-chain APIs so judges can run the APK immediately even without setting a paid key).
   - Never commit real keys; include `.env.example`.
5. **Phone-Only Native Utility ("Only Makes Sense on a Phone"):**
   - Must use real phone hardware/OS features a browser tab cannot replicate well: Camera (QR/address scanner), NFC / Tap-to-Pay, Local/Push Notifications, Haptics, Android Home-Screen Widget, Share Intent, Location, or Biometrics.
6. **Installable APK + Honest Code:**
   - Must deliver an installable Android APK (can be built locally with JDK 21 + Android SDK or Expo prebuild + Gradle `assembleRelease`/`assembleDebug`).
   - No fabricated claims, no template-with-a-new-skin, no slides-only builds.

---

## 3. Judging Criteria & Bonus Points
1. **Usefulness:** Real problem for a specific user. Would someone keep it on their home screen next week?
2. **CoinGecko Data at Work:** Data drives the product deeply (not just a static price ticker). Long-tail Solana onchain tokens, pools, liquidity, holder concentration, security flags, RWA parity, or OHLCV/trades.
3. **Execution:** Works end-to-end. Judges install the APK and run connect + sign themselves.
4. **Solana Integration:** Meaningful Solana use through MWA / Seeker Connect: real wallet connect, sign message / sign & send transaction (SOL/SPL transfer, Jupiter swap / Solana Pay / memo / on-chain proof), or on-chain data.
5. **Design & Demo:** Clear, anti-slop mobile UX and a crisp 3-minute story.
6. **Track Lens:** "Does it only make sense on a phone, and does the wallet flow work when a judge installs the APK?"
7. **BONUS POINTS:**
   - **Seeker-specific features:** **SKR** token awareness/support, **Seeker Genesis Token (SGT)** on-chain verification badge/unlocks, and **Solana dApp Store readiness** (`dapp-store` publishing metadata, icon/banner assets, config.yaml).

---

## 4. Sponsor Prompt Ideas (For Inspiration — Differentiate Above Generic Implementations)
The sponsor listed 5 example prompts:
1. Price alerts that actually arrive (push notifications + one-tap swap)
2. Scan before you buy (camera QR/address -> liquidity, pool age, mint/freeze authority, holder concentration, sell pressure -> buy)
3. Tap to pay with any token (NFC/QR POS priced in local fiat, pay with any token, settled in USDC)
4. Home-screen portfolio widget (wallet PnL + movers in Android widget)
5. Tokenized stocks in your pocket (Solana RWA tokenized stocks/treasuries vs reference asset + liquidity)

**Competitor Gap Analysis:**
Most of the 7 early submissions will likely be thin clones of prompt #1 (basic price alert list) or prompt #2 (basic QR scanner with raw JSON). A winning 1st-place entry should:
- Feel like a flagship, tactile, **dApp-Store-ready Seeker native app** (editorial anti-slop design, zero generic dark-neon crypto slop).
- Combine **2+ real phone-native hardware capabilities** (e.g., Camera + Haptics + Local Push Notifications + Share/NFC or Home Widget) seamlessly into one cohesive daily-driver workflow.
- Go deep on **CoinGecko long-tail on-chain Solana data** (real-time pool liquidity, buy/sell pressure, pool age, holder concentration, mint/freeze authority + CoinGecko attribution everywhere).
- Execute a **real, verifiable Solana MWA transaction flow** (connect, verify Seeker Genesis Token / SKR balance, sign & send real devnet/mainnet tx or Solana Pay / Jupiter swap intent) through a **secure backend proxy** (0 API keys in APK).
- Ship a **complete dApp Store submission kit** (`dapp-store/config.yaml`, release metadata, icons) for maximum bonus points.

---

## 5. Required Deliverables
1. Public GitHub repo (`README.md` with setup steps, `.env.example`, "How CoinGecko API is used", "How Solana Mobile is used", 2-4 screenshots/GIFs).
2. Installable Android APK (linked from README / GitHub Release).
3. Demo video up to 3 minutes showing real wallet flow on Android/Seeker/Emulator + Fake Wallet.
4. CoinGecko API attribution wherever data is shown.
5. Backend proxy so zero API keys exist in the APK.
