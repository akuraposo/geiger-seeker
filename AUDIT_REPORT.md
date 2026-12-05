# GEIGER (`geiger-seeker`) — Adversarial Rubric, Security & Code Audit Report

**Auditor Role:** CoinGecko × Solana Mobile Judge (`audit-rubric-deep`)  
**Audited Workspace:** `F:\hackaton\seeker-coingecko\` (`geiger-seeker/`, `geiger-proxy/`, `dapp-store/`, `scripts/`, `README.md`, `SUBMISSION.md`, `DEMO_SCRIPT.md`, `CONTRACT.md`, `RUBRIC.md`)  
**Verdict:** **NO-GO FOR SUBMISSION YET — 8 Must-Fix Blockers Identified** *(Zero-Key security and real SDK/CoinGecko architecture are sound, but TypeScript compilation, Android release HTTP transport, OS deep-link routing, notification routing, cold-start public 429 resilience, web hydration polyfill, dApp Store assets/APK compilation, and 2 doc-vs-code mismatches must be fixed before cutting the APK and submitting).*

> **Concurrency note:** `audit-ux-polish` was actively editing UI layout files (`app/(tabs)/index.tsx`, `app/(tabs)/_layout.tsx`, `components/geiger/*`) during the final minutes of this audit. `geiger-seeker` `tsc` / `lint` results below reflect our verified checks prior to `audit-ux-polish` completing; re-run `npx tsc --noEmit && npm run lint:check` once all edits land.

---

## 1. Automated Checks & Live Verification Ledger

| Target | Command / Check | Result | Observed Details |
| :--- | :--- | :--- | :--- |
| **Security (Zero-Key)** | `rg` key/URL scan in `geiger-seeker/` (excl. `node_modules`, `.expo`) | **PASS** | `0` CoinGecko keys, `pro-api.coingecko.com` URLs, private RPC keys, or mnemonics found. Only `.env.example` templates exist. |
| **`geiger-proxy` Typecheck & Build** | `npm run typecheck && npm run build` | **PASS** | `tsc --noEmit` exit `0`; `tsc` exit `0`. |
| **`geiger-proxy` Live Suite (Cold)** | `node scripts/verify-live-proxy.mjs` (`PORT=8788`, public mode) | **PARTIAL FAIL** | `[1/9]`–`[5/9]` passed `200 OK`; `[6/9] GET /api/radar?tab=new` returned **HTTP 502** (`CoinGecko/GeckoTerminal onchain request failed (HTTP 429)`). *(Note: port `8787` on host was already occupied by `pythonw.exe` PID `3388`.)* |
| **`geiger-proxy` Routes `[6–9]` (Spaced 4s)** | Live requests on `PORT=8799` (`/health`, `/api/radar?tab=new`, `/api/search?q=JUP`, `/api/fx`, `/api/wallet/.../seeker`) | **PASS** | All returned `200 OK` with live CoinGecko/GeckoTerminal & Solana RPC data (`SOL: $57.7`, `JUP: $0.190374`, `SKR: $0.00773`, `solBalance: 0.039869`). |
| **`geiger-seeker` TypeScript** | `npx tsc --noEmit` | **FAIL (exit 2)** | 3 `TS2345` errors in unused template file `components/account/account-ui-buttons.tsx` (`L9-L11`). |
| **`geiger-seeker` ESLint** | `npm run lint:check` | **PASS (exit 0)** | Exited `0` with no errors. |
| **`geiger-seeker` Prettier** | `npm run format:check` | **FAIL (exit 1)** | 8 files flagged (`app.json`, 4 tab files, `HardwarePrimitives.tsx`, `geiger-store.tsx`, etc.). |
| **`geiger-seeker` Web Export** | `npx expo export --platform web` | **PASS (exit 0)** | Bundled 1,927 modules (static bundle succeeds, but runtime web hydration crashes without `polyfill.web.js`). |
| **`geiger-seeker` Diagnostics** | `npx expo-doctor@latest` | **19/20 PASS** | 1 check failed: minor version mismatch on `expo`, `expo-web-browser`, `react-native-safe-area-context`, `react-native` (`0.88.0` vs `0.88.1`). |
| **Android Local Build Env** | JDK 21 / `ANDROID_HOME` / `prebuild` | **BLOCKED** | `JAVA_HOME` is JDK `21.0.7` (PASS), SDK exists at `C:\Users\AGUNG\AppData\Local\Android\Sdk` (`android-34`, `android-36`), **but** `ANDROID_HOME` env var is unset, `ndk/` and `cmake/` are missing, `geiger-seeker/android/` is not generated, and no APK exists. |

---

## 2. Must-Fix (Blockers)

### B1. `geiger-seeker` TypeScript Compilation Fails (`npx tsc --noEmit` exits 2)
- **Evidence:** `geiger-seeker/components/account/account-ui-buttons.tsx:9-11` calls `router.navigate('/(tabs)/account/airdrop')`, `'/send'`, and `'/receive'`. Those template routes do not exist in `app/(tabs)/`, causing `TS2345` under `typedRoutes: true`.
- **Impact:** Breaks `npm run build` (`tsc --noEmit && npm run android:build`), `npm run ci`, and the documented setup step in `README.md`.
- **Required Fix:** Delete unused template directories (`components/account/`, `components/demo/`, `components/settings/`, or fix/remove `account-ui-buttons.tsx` and unused references) and verify `npx tsc --noEmit` exits `0`.

### B2. Android Release APK Will Block Cleartext HTTP to Local/Emulator Proxy (`http://10.0.2.2:8787`)
- **Evidence:** `geiger-seeker/src/geiger-api.ts:17` defaults Android to `http://10.0.2.2:8787`, and `README.md` directs judges to point the release APK (`app-release.apk`) at `http://10.0.2.2:8787` or `adb reverse tcp:8787 tcp:8787` (`http://127.0.0.1:8787`). `geiger-seeker/app.json` configures **neither** `usesCleartextTraffic: true` (via `expo-build-properties`) **nor** an Android `network_security_config.xml`.
- **Impact:** On Android 9+ (API 28+), `assembleRelease` APKs block plain `http://` connections by default (`CLEARTEXT communication not permitted by network security policy`). Judges installing `app-release.apk` will see `"PROXY OFFLINE"` unless a hosted `https://` proxy is preconfigured.
- **Required Fix:** Add an Expo config plugin (e.g., `expo-build-properties` with `android: { usesCleartextTraffic: true }` or a custom `withAndroidManifest` / `network_security_config.xml` allowing `10.0.2.2`, `127.0.0.1`, `localhost`, and LAN hosts), **and/or** deploy `geiger-proxy` over `https://` for default production use.

### B3. Android Deep Links (`geiger-seeker://scan?...` & `solana:...`) Land on `+not-found.tsx`
- **Evidence:** `geiger-seeker/app.json:27-53` registers `geiger-seeker` and `solana` Android intent filters, and `src/geiger-store.tsx:242-257` parses URLs via `Linking`. However, `geiger-seeker/app/` contains **neither** `app/+native-intent.tsx` (`redirectSystemPath`) **nor** `app/scan.tsx`.
- **Impact:** Launching `geiger-seeker://scan?mint=<mint>` or `solana:<recipient>?amount=...` routes Expo Router to `/scan` or `/<recipient>`, rendering `app/+not-found.tsx` (*"This screen does not exist"*) instead of `Reticle`, even though `GeigerProvider` parsed the mint in state. Also, if a deep link arrives while on `Radar`/`Sentinel`/`Vault`, `GeigerProvider` updates `activeMint` without navigating to `/(tabs)`.
- **Required Fix:** Add `geiger-seeker/app/+native-intent.tsx` implementing `redirectSystemPath` to map `geiger-seeker://` and `solana:` URLs to `'/(tabs)'`, and navigate to `'/(tabs)'` on warm `Linking` URL events.

### B4. Sentinel Notifications Do Not Deep-Link to `Reticle` (Code vs. Docs Mismatch)
- **Evidence:** `README.md` (`L30`, `L182`), `SUBMISSION.md` (`L30`), and `DEMO_SCRIPT.md` (`L36`, `L38`) explicitly tell judges that tapping a Sentinel Android notification (including **Fire Test Alert**) deep-links straight back to `Reticle` for that token. In `geiger-seeker/app/(tabs)/sentinel.tsx:86-93`, `scheduleNotificationAsync` passes no `data: { mint }`, and **no** `addNotificationResponseReceivedListener` / `useLastNotificationResponse` listener exists anywhere in `geiger-seeker/`.
- **Impact:** Tapping the notification opens the app on whichever tab was last active without loading the alerted mint.
- **Required Fix:** Include `data: { mint }` in `scheduleNotificationAsync`, and register `Notifications.addNotificationResponseReceivedListener` (plus cold-start `getLastNotificationResponseAsync`) in `app/_layout.tsx` or `GeigerProvider` to call `setActiveMint(mint)` and `router.navigate('/(tabs)')`.

### B5. Public GeckoTerminal Fallback Triggers HTTP 429 / 502 During Cold Sequential Runs
- **Evidence:** Running `node scripts/verify-live-proxy.mjs` against a cold `geiger-proxy` (`COINGECKO_API_KEY` empty) failed at step `[6/9] GET /api/radar?tab=new` with HTTP `502`: `"CoinGecko/GeckoTerminal onchain request failed (HTTP 429)"`. Meanwhile `README.md` (`L44`) and `SUBMISSION.md` (`L36`) claim judges never hit `429` rate limits from a fresh clone or APK.
- **Impact:** A judge tapping `Reticle` (2–3 upstream calls) -> `Lens Targets` (`/api/radar?tab=new`) -> `Radar` (`/api/radar?tab=trending`) -> `Sentinel` sync loop (N tokens × 2 calls) in quick succession without an API key can hit `429`/`502` before the 25s cache warms.
- **Required Fix:** In `geiger-proxy/src/coingecko.ts`:
  1. Avoid unnecessary concurrent bursts in `getTokenAudit` when running in `coingecko-public` mode (or serialize/space `PUBLIC_MIN_GAP_MS` slightly higher, e.g. `1600ms`, and avoid calling `/info` separately if already rate-limited or cache `/info` longer).
  2. Extend `STALE_TTL_MS` (e.g., 15–30 minutes for fallback resilience) and consider a longer retry window on `429` or keeping `verify-live-proxy.mjs` delays safe for public GeckoTerminal limits (30 req/min).

### B6. Web Runtime Hydration Crash in `polyfill.js` (`react-native-quick-crypto`)
- **Evidence:** `geiger-seeker/index.js:1` imports `./polyfill`, which unconditionally imports and executes `install()` from `react-native-quick-crypto` (`TurboModuleRegistry.getEnforcing` / NitroModules C++ JSI). `polyfill.web.js` is not yet present on disk. (Already queued to `audit-ux-polish` in board `#18`.)
- **Impact:** Running `npm run web` (`expo start --web`) crashes in browser hydration, even though static Metro bundling exits `0`.
- **Required Fix:** Create `geiger-seeker/polyfill.web.js` providing browser-safe `Buffer` / WebCrypto globals without importing `react-native-quick-crypto`.

### B7. Truthful Claims & Protocol Accuracy Mismatches in Code & Docs
1. **Solana Pay SPL Transfer & Fiat Display (`README.md` L80 vs. `solana-actions.ts` L215–218 & `index.tsx` L614–635):**
   - `README.md` claims Solana Pay *"converts the amount to local fiat via CoinGecko FX rates, and sends a `SystemProgram.transfer` or SPL `createTransferCheckedInstruction` through MWA."*
   - Actual code uses `createTransferInstruction` (not `createTransferCheckedInstruction`), hardcodes standard `TOKEN_PROGRAM_ID` (so Token-2022 SPL transfers such as `$SKR` will fail on-chain unless `programId` is derived from `parsedMint.value.owner`), and `Reticle`'s `payStrip` does **not** render the fiat equivalent of `activePayRequest.amount`.
   - **Fix:** Update `buildSolanaPayTransaction` to resolve the mint's token program (`TOKEN_PROGRAM_ID` vs `TOKEN_2022_PROGRAM_ID`) and use `createTransferCheckedInstruction` (or update docs to match `createTransferInstruction`), and display the CoinGecko local-fiat conversion inside `Reticle`'s `payStrip` (for SOL and known ecosystem tokens / active token price).
2. **`Radar` Ecosystem Strip 24h Deltas Always Show `+0.0%` (`geiger-proxy/src/coingecko.ts` L592 & `radar.tsx` L151–165):**
   - `/api/fx` calls `/simple/price` without `include_24hr_change=true` and returns flat USD numbers in `pricesUsd`, causing `geiger-api.ts:269` to default `change24h` to `0` for `SOL`, `SKR`, and `JUP`.
   - **Fix:** Request `&include_24hr_change=true` in `getFxRates` (and read `price_change_percentage.h24` from the `$SKR` GeckoTerminal lookup), returning `changes24h` / structured quotes so `Radar` displays live 24h deltas.

### B8. Android APK Build Readiness & Missing `dapp-store` / Submission Artifacts
- **Evidence:**
  - `geiger-seeker/android/` has not been generated (`npx expo prebuild -p android`) and `app-release.apk` does not exist.
  - On this build host, `ANDROID_HOME` is unset and Android SDK (`C:\Users\AGUNG\AppData\Local\Android\Sdk`) lacks `ndk/` and `cmake/`, which `react-native-quick-crypto` (`android/build.gradle`) and `react-native-nitro-modules` (`android/build.gradle`) require during Gradle C++ compilation.
  - `dapp-store/config.yaml` references 6 missing files under `dapp-store/assets/` (`icon-512.png`, `banner-1200x600.png`, `screenshot-1-reticle.png`..`screenshot-4-vault.png`), a missing `PRIVACY.md`, placeholder `builders@geiger-seeker.example` / `github.com/geiger-seeker/geiger-seeker` URLs, and the missing release APK.
  - `README.md` (`L11-L19`) and `SUBMISSION.md` (`L47-L50`) still contain `[TODO]` placeholders for Repo URL, Release APK URL, Demo Video URL, X Post URL, and `./docs/screenshots/01-reticle.png`–`04-vault.png`.
- **Required Fix:** Set `ANDROID_HOME` + install Android NDK/CMake (or configure Gradle SDK auto-install), run `npx expo prebuild -p android` + `.\gradlew.bat assembleRelease`, verify installation + Fake Wallet MWA flow on emulator, generate `dapp-store/assets/*`, `docs/screenshots/*`, and `PRIVACY.md`, replace placeholder URLs/emails in `dapp-store/config.yaml`, and populate `[TODO]` links once recorded/published.

---

## 3. Nice-to-Have / Verified Pass

### Verified Passes
1. **Zero-Key-in-APK Security Boundary (PASS):**
   - `geiger-seeker/` contains zero CoinGecko API keys, zero `pro-api.coingecko.com` references, and zero private RPC keys. Only `EXPO_PUBLIC_PROXY_URL` is consumed (`src/geiger-api.ts:15`).
   - Root `.gitignore` properly ignores `.env`, `.env.*` (`!.env.example`), `**/.env`, `*.keystore`, `*.jks`, `*.p8`, `*.p12`, `dist/`, `**/dist/`, `node_modules/`, `**/node_modules/`, `*.apk`, `*.aab`, and `geiger-seeker/android/`.
2. **Real Native Hardware & Solana SDK Integration (PASS):**
   - `@wallet-ui/react-native-web3js` (`MobileWalletProvider`, `useMobileWallet` -> `connect`, `disconnect`, `signAndSendTransaction`, `account`, `connection`) is genuinely wired into `components/app-providers.tsx`, `app/(tabs)/index.tsx`, and `app/(tabs)/vault.tsx`. No fake wallet or mock tx hashes exist.
   - `@solana/web3.js` & `@solana/spl-token` build real SPL Memo (`MemoSq4gqABAXKb96qnH8TysNcWxMyWCqXgDLGmfcHr`) and SOL/SPL transfer transactions (`src/solana-actions.ts`) plus Devnet airdrops (`vault.tsx`), opening real Solana Explorer links.
   - `expo-camera`, `expo-haptics` (+ `Vibration.vibrate`), `expo-sensors` (`Accelerometer`), and `expo-notifications` are genuinely imported and wired to `Reticle`, `Radar`, and `Sentinel` with `Platform.OS !== 'web'` guards.
3. **8 CoinGecko / GeckoTerminal Endpoints & Attribution (PASS):**
   - `geiger-proxy/src/coingecko.ts` integrates all 8 upstream CoinGecko/GeckoTerminal endpoints (token overview + top pools, `/info`, `/pools`, 24h hourly OHLCV, pool trades, `trending_pools`/`new_pools`, `/search/pools`, `/simple/price` + `$SKR` lookup) with automatic Pro -> Demo -> Public fallback and deterministic `0–100` Radiation scoring (`src/radiation.ts`).
   - `geiger-proxy/src/solanaRpc.ts` verifies official `$SKR` mint (`SKRbvo6Gf7GondiT3BbTfuRDPqLWei4j2Qy2NPGZhW3`) and Token-2022 Seeker Genesis Token (`SGT`) group/metadata address (`GT22s89nU4iWFkNXj1Bw6uYhJJWDRPpShHt4Bk8f99Te`) honestly, defaulting to `"Emulator / Non-SGT Preview Mode"` when absent.
   - `CoinGeckoFooter` ("Powered by CoinGecko" + UTM referral link) is rendered on all 4 tabs (`index.tsx`, `radar.tsx`, `sentinel.tsx`, `vault.tsx`), Share Field Cards, and proxy JSON responses.

### Nice-to-Have Improvements
1. **SGT Verification on Mainnet Even While Testing on Devnet:** `index.tsx:182` and `vault.tsx:77` pass `clusterSlug` (`devnet`) to `/api/wallet/:address/seeker`, so a real Seeker wallet with a Mainnet SGT will show `"Non-SGT Preview"` while in `DEVNET` signing mode. Querying SGT ownership on `mainnet-beta` (while keeping `solBalance` on the selected cluster) improves real Seeker UX.
2. **Strip Unused `RECORD_AUDIO` Camera Permission:** Pass `recordAudioAndroid: false` to the `expo-camera` plugin in `geiger-seeker/app.json` so `expo prebuild` does not inject `android.permission.RECORD_AUDIO` (currently flagged by `expo config --type introspect`, absent from `dapp-store/config.yaml`).
3. **Subproject `.gitignore` & Git Repo Init:** Mirror `.env`, `*.keystore`, `*.apk`, `*.aab` rules inside `geiger-seeker/.gitignore` (currently only `.env*.local`) and add `geiger-proxy/.gitignore`. Initialize `.git` at `F:\hackaton\seeker-coingecko` before pushing.
4. **Update Deprecated `signAndSendTransaction` Call & Template Metadata:** Switch `useMobileWallet().signAndSendTransaction` to `signAndSendTransactions([transaction], minContextSlot)` (`@wallet-ui/react-native-web3js` v4.4.1 logs a deprecation warning in `index.native.mjs:362`); update `geiger-seeker/package.json` (`displayName`/`description`), `geiger-seeker/README.md`, `app.json` (`ios.bundleIdentifier` & `userInterfaceStyle` splash warning); run `npm run format` in `geiger-seeker/`.
5. **Document Host Port `8787` Conflict Tip:** On this machine, port `8787` was bound on `127.0.0.1` by an unrelated `pythonw.exe` process (`PID 3388`); ensure `geiger-proxy` binds cleanly on `8787` (or set `PORT` + Vault Proxy URL accordingly) during demo recording and emulator testing.
