# Build-in-public X post drafts

## Option A: Single post (with demo video attached)

Built GEIGER for @solanamobile Seeker: a native Android token risk scanner powered by @coingecko_api for the @superteam Long Tail hackathon.

Scan any Solana token QR code or shake your phone to check new pools before signing:
- 0-100 Radiation Score from 8 CoinGecko Solana on-chain feeds + RPC authority and Token-2022 checks
- Risk-graded haptics (single tap on established pools, rapid vibration burst on thin or high-risk pools)
- Local Android threshold alerts + MWA Hold-to-Stamp on-chain SPL Memo receipts
- SGT + $SKR support, with zero API keys bundled in the APK

APK + repo: `[TODO: INSERT GITHUB REPO / RELEASE URL]`
`[ATTACH: <= 2:45 DEMO VIDEO]`

## Option B: 3-post thread (video, screenshots, and repo)

1/3
Built GEIGER (`com.geiger.seeker`), a native Android token risk scanner for @solanamobile Seeker powered by @coingecko_api for the @superteam Long Tail hackathon.

Scan a Solana token QR code or paste a mint from Telegram to check CoinGecko pool depth, buy/sell volume, and mint authorities before opening your wallet. Thin or high-risk pools trigger a rapid vibration burst right away.

`[ATTACH: <= 2:45 DEMO VIDEO]`

2/3
What's inside the build:
- Started from `npx solana-mobile@latest create` (native Expo Android + Mobile Wallet Adapter, no WebView wrapper)
- Server proxy calling 8 @coingecko_api Solana on-chain and FX endpoints (reserves, pool age, 1h buy/sell counts, OHLCV, trades, new and trending pools, search, local fiat)
- Solana RPC checks for Mint and Freeze authorities, Token-2022 extensions, and Top-10 holders
- Accelerometer Shake-to-Sweep + native Android Sentinel alerts

`[ATTACH: 4 PORTRAIT SCREENSHOTS - RETICLE, RADAR, SENTINEL, VAULT]`

3/3
Wallet flow and Seeker support:
- Connect Fake Wallet (Devnet) or Seed Vault (Mainnet) via Mobile Wallet Adapter
- Hold-to-Stamp signs an on-chain SPL Memo risk receipt + checks risk before Solana Pay transfers
- Seeker Genesis Token (SGT) check, $SKR multi-fiat valuation, and `dapp-store/config.yaml` manifest

Repo: `[TODO: INSERT GITHUB REPO URL]`
Release APK: `[TODO: INSERT GITHUB RELEASE APK URL]`
