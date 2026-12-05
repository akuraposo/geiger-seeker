# GEIGER demo video script (2:40 target, 3:00 max)

## Pre-recording setup checklist

1. Start `geiger-proxy` (`npm start` on port `8787`) and run `node scripts/verify-live-proxy.mjs` once to warm the cache and verify `200 OK` across all CoinGecko and Solana RPC routes.
2. Install `GEIGER` (`com.geiger.seeker`) and Solana Mobile Fake Wallet on an Android Emulator, or load the APK onto a physical Solana Seeker / Android phone with Seed Vault or Phantom.
3. Set the `Vault` cluster to `DEVNET` and fund the test wallet with at least `0.1 SOL` on Devnet ahead of time so signing does not wait on faucet rate limits during recording.
4. If filming a physical phone on a desk, keep the microphone close enough to pick up the difference between the single `CLEAN` tap and the rapid `HAZARD` vibration burst against the surface. On an emulator, keep the on-screen haptic waveform and status LED visible in frame.

## Scene-by-scene script (`2:40` total)

### Scene 1: Cold open and app layout (`0:00 - 0:20` | 20s)

On screen: Launch the app directly onto `Reticle` (no login screen). Show the matte bone frame, dark camera viewfinder, top status bar (`GEIGER 01`, `DEVNET`, fiat currency pill), and `Powered by CoinGecko` footer.

Voiceover:
> "When someone drops a Solana token address in Telegram, it's hard to check pool depth or mint authorities on a phone before signing. I built GEIGER to handle that check first. It's a native Android app started from the Solana Mobile Expo template, backed by a server proxy that pulls CoinGecko Solana on-chain data so no API keys ship in the APK."

### Scene 2: Camera Reticle and risk-graded haptics (`0:20 - 1:00` | 40s)

On screen:
1. Point the `Reticle` camera at a `JUP` or `SKR` QR code (or select `JUP` in the Lens Targets drawer). Show the green `CLEAN` LED (`Score: 08/100`), 24h hourly OHLCV SVG sparkline, CoinGecko pool liquidity, 1h buy/sell bar, and revoked `MINT / FREEZE` flags.
2. Scan or select the live New Hazard Pool target in Lens Targets. Show the red `HAZARD` LED (`Score: 78+/100`), rapid vibration indicator, thin pool reserves, recent trades feed, and active authority / Top-10 holder concentration breakdown.

Voiceover:
> "Scanning JUP brings up a score of 8 out of 100, a green LED, and a single light tap. You get CoinGecko's 24-hour OHLCV chart, pool reserves, one-hour buy and sell volume, and revoked mint and freeze authorities. Switching to a newly launched thin pool pushes the score past 78, and the phone vibrates in a rapid burst before a wallet opens. CoinGecko's pool feed flags shallow liquidity and heavy sell volume, while Solana RPC checks catch active authorities, Token-2022 extensions, and concentrated top-ten holders."

### Scene 3: Radar Shake-to-Sweep discovery (`1:00 - 1:30` | 30s)

On screen: Tap the `Radar` tab. Point out the pinned Seeker strip (`SOL`, `SKR`, and `JUP` live quotes). Shake the phone (or tap Sweep and trigger an emulator shake) to refresh `New Pools`, toggle between `Trending Pools` and `New Pools`, and tap one long-tail pool row to load it in `Reticle`.

Voiceover:
> "The Radar tab pins live CoinGecko prices for SOL, SKR, and JUP at the top and searches across 51 million on-chain tokens. Shaking the phone reads the accelerometer to pull CoinGecko's trending and newly created Solana pools, with a risk LED already calculated on each row. Tapping any pool opens it in Reticle."

### Scene 4: Sentinel threshold alerts (`1:30 - 1:55` | 25s)

On screen: Tap Arm Sentinel on `Reticle`, then switch to the `Sentinel` tab. Toggle the per-token rules (`LIQ -20%`, `PRICE +-15%`, `SELL >3X`) and press Fire Test Alert. Show the Android system notification dropping down from the status bar, then tap it to jump back to `Reticle`.

Voiceover:
> "To watch a newer pool over time, tap Arm Sentinel. On the Sentinel tab you can toggle alerts for a 20 percent liquidity drop, a 15 percent price swing, or a three-times jump in sell volume. Pressing Fire Test Alert sends a native Android notification, and tapping that notification opens the token back in Reticle."

### Scene 5: Vault MWA connect, SGT/SKR check, and on-chain SPL Memo (`1:55 - 2:40` | 45s)

On screen:
1. Open `Vault` and switch the fiat currency selector (`USD` to `IDR` or `EUR`) to show live CoinGecko FX conversion.
2. Tap Connect / Reauthorize MWA and approve in Fake Wallet (or Seeker Seed Vault). Show the connected wallet address, live SOL balance, `$SKR` valuation, and the Seeker Genesis Token (`SGT`) status card.
3. Return to `Reticle`, press and hold Hold to Stamp Audit (MWA) until the progress bar fills, and approve `signAndSendTransaction` in Fake Wallet.
4. Switch back to `Vault`, tap the new receipt to open Solana Explorer (`?cluster=devnet`) showing the confirmed SPL Memo payload (`GEIGER|MINT:...|RISK:...|LIQ:...|CG`), and tap Share Field Card to open the Android Share sheet.

Voiceover:
> "In Vault, you can switch display currencies between USD, IDR, EUR, SGD, and JPY using CoinGecko FX rates, then connect Fake Wallet on Devnet or Seed Vault on Seeker through Mobile Wallet Adapter. Vault also checks Token-2022 accounts for a Seeker Genesis Token and values your SKR balance. Back on Reticle, holding down the orange button builds an SPL Memo transaction with the token's risk score and liquidity snapshot. Once Fake Wallet signs and sends it, Vault logs the receipt with a Solana Explorer link and an Android Share card. The repo also includes the Solana dApp Store config for release."

## Timing summary

| Scene | Segment | Duration | Cumulative |
| :---: | :--- | :---: | :---: |
| 1 | Cold open and zero-key proxy | `0:20` | `0:20` |
| 2 | Camera Reticle: `CLEAN` vs. `HAZARD` pool and haptics | `0:40` | `1:00` |
| 3 | Radar: Seeker strip and Accelerometer Shake-to-Sweep | `0:30` | `1:30` |
| 4 | Sentinel: Threshold rules and native Android alert | `0:25` | `1:55` |
| 5 | Vault: MWA connect, SGT/SKR, and live SPL Memo on Explorer | `0:45` | `2:40` |
