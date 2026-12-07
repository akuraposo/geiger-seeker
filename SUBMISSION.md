# Superteam Earn submission: GEIGER

Track: Long Tail: Seeker Mobile Apps with CoinGecko Data  
Organizers: CoinGecko API x Superteam x Solana Mobile  
Android Package: `com.geiger.seeker`

## One-line tagline

GEIGER is a native Android token risk scanner for Solana Seeker that scores Solana DEX pools with live CoinGecko data and RPC authority checks, triggers risk-graded haptics before signing, and records audit receipts on-chain via Mobile Wallet Adapter.

## Project description

When someone shares a Solana mint address in Telegram or X on mobile, checking it usually means opening desktop DEX tables in a small browser tab or pasting the address straight into a wallet. Thin pool reserves, heavy sell volume, and active Token-2022 extensions like `PermanentDelegate` are easy to miss before signing.

GEIGER (`Reticle`, `Radar`, `Sentinel`, and `Vault`) checks tokens before a wallet opens. Point the camera at a token QR code or `solana:` Pay URI, open an address from an Android deep link, or shake the phone on `Radar` to pull newly created Solana pools. For each token, GEIGER combines live CoinGecko Solana on-chain pool metrics with Solana RPC checks on mint authority, freeze authority, Token-2022 extensions, and top-ten holder concentration to calculate a deterministic `0-100` Radiation Score:

- `CLEAN (0-25)`: Single light tap, green LED, established pool depth, and revoked authorities.
- `CAUTION (26-64)`: Double warning pulse, amber LED, newer pool or concentrated holders.
- `HAZARD (65-100)`: Rapid vibration burst and red LED when reserves are shallow, sell pressure dominates, or dangerous authorities remain active.

From `Reticle`, users can arm local Android threshold alerts (`Sentinel`), share a formatted summary card through the Android Share sheet, send a `solana:` Pay transfer after checking risk, or press and hold to record an SPL Memo audit receipt on-chain via Mobile Wallet Adapter (`Vault`).

## Why GEIGER belongs on a phone

Every workflow in GEIGER relies on native Android hardware or OS APIs:

1. Camera viewfinder (`expo-camera`): Scans physical `solana:` Pay QR codes and token mint QR codes live, with a Lens Targets drawer included so desktop emulator judges can test without a webcam.
2. Risk-graded haptics (`expo-haptics` and Android `Vibration`): Maps CoinGecko liquidity depth and sell-pressure risk to distinct vibration patterns felt before wallet signing.
3. Accelerometer Shake-to-Sweep (`expo-sensors`): Shaking the phone refreshes live CoinGecko `Trending Pools` and `New Pools` on `Radar`.
4. Local threshold notifications (`expo-notifications`): Watches armed pools for liquidity drops (`-20%`), price moves (`+-15%`), or sell surges (`>3x`) and dispatches native Android notifications that deep-link back into `Reticle`.
5. Android deep links and Share sheet: Handles `solana:` and `geiger-seeker://` intents from mobile chats and exports Field Cards to Telegram, WhatsApp, or X.

## How CoinGecko API is used

- Eight upstream CoinGecko and GeckoTerminal Solana feeds: Token overview with top pools (`/tokens/{address}?include=top_pools`), token verification metadata (`/tokens/{address}/info`), multi-pool depth and 1h/24h buy-sell counts (`/tokens/{address}/pools`), 24h hourly OHLCV sparklines (`/pools/{pool}/ohlcv/hour`), recent trades (`/pools/{pool}/trades`), trending and newly created pools (`/trending_pools` and `/new_pools`), 51M+ token pool search (`/search/pools`), and multi-fiat FX quotes (`USD`, `EUR`, `IDR`, `SGD`, `JPY`) alongside `$SKR`, `SOL`, `USDC`, and `JUP` pricing (`/simple/price`).
- Zero-key APK proxy (`geiger-proxy/`): No API keys ship in the Android APK or client repo. The mobile client calls `geiger-proxy`, which keeps `COINGECKO_API_KEY` on the server, supports Pro/Analyst and Demo plans, and falls back to CoinGecko's public endpoints with a 25-second TTL cache so judges can test immediately without `429` errors.
- CoinGecko attribution: All four screens render `Powered by CoinGecko` with a referral link, and every proxy JSON response includes attribution metadata.

## How Solana Mobile is used

- Solana Mobile template scaffold: Created with `npx solana-mobile@latest create --template expo-web3js-wallet` (`com.geiger.seeker`) and compiled to an installable Android `.apk` with Gradle and OpenJDK 21.
- MWA signing on Fake Wallet and Seed Vault: Connects, reauthorizes cached sessions, and signs `Devnet` and `Mainnet-Beta` transactions through Mobile Wallet Adapter, covering `Hold-to-Stamp` SPL Memo audit transactions and `solana:` Pay SOL/SPL transfers.
- Seeker integration and dApp Store config: Checks Token-2022 accounts for the Seeker Genesis Token (`SGT`, showing `"Emulator / Non-SGT Preview"` on non-Seeker emulators), values `$SKR` balances in local fiat via CoinGecko, pins a `SOL / SKR / JUP` strip on `Radar`, and ships a Solana dApp Store manifest in `dapp-store/config.yaml`.

## Submission checklist and links

- GitHub Repository: https://github.com/akuraposo/geiger-seeker
- Installable Android APK (GitHub Release v1.0.0): https://github.com/akuraposo/geiger-seeker/releases/download/v1.0.0/geiger-seeker-v1.0.0.apk
- Live Public Zero-Key CoinGecko Proxy (Cloudflare Workers): https://geiger-seeker-proxy.agoenkcoeg4.workers.dev
- Demo Video (1:35, 1080p): https://youtu.be/mrvGpbRWkeU
- Build-in-Public X Post: https://x.com/balapanmlayu/status/2129159267148300718
