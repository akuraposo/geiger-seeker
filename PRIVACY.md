# Privacy Policy — GEIGER (`com.geiger.seeker`)

Effective Date: December 5, 2026

GEIGER is a non-custodial Solana Seeker mobile app that displays market and on-chain token telemetry through a self-hostable proxy.

## Data We Do Not Collect
- No user accounts, emails, phone numbers, or analytics SDKs.
- No private keys or seed phrases. Wallet signing happens strictly inside your Mobile Wallet Adapter (MWA) wallet (such as Solana Seeker Seed Vault, Phantom, Solflare, or Fake Wallet).
- Camera frames used for QR scanning are processed locally on-device and never uploaded or stored.

## Local Device Storage
GEIGER stores your Sentinel watchlist, alert thresholds, selected fiat display currency, custom proxy URL, and on-chain receipt history locally on your Android device via AsyncStorage. Uninstalling the app removes this data.

## Network Requests
When you scan or search a Solana token, GEIGER sends the public token mint address, pool address, or public wallet address to the configured `geiger-proxy` endpoint to retrieve CoinGecko market data and public Solana RPC account state.

## Contact
Questions can be opened via the project's public GitHub repository issues.
