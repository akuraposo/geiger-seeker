# GEIGER — Anti-Slop Industrial Design System (`design.md`)
**Aesthetic Direction:** Teenage Engineering CALC-1 × Braun Dieter Rams × Pocket Bloomberg Field Instrument  
**Target Platform:** Native Android (Solana Seeker, 390×844 portrait reference, 1080×2400 Seeker OLED)

---

## 1. Typography
- **Display / Chassis Labels:** `Space Grotesk` (fallback `Inter` / `System Sans-Serif`)
  - Hardware Wordmark (`GEIGER · 01`): `13px`, Weight `600`, tracking `+0.16em`, uppercase.
  - Screen Title: `20px`, Weight `500`, tracking `-0.02em`.
  - Section Micro-Label: `10px`, Weight `600`, tracking `+0.14em`, uppercase (`#6B6A65`).
- **Telemetry / Numeric Readouts:** `JetBrains Mono` (fallback `monospace`), `font-variant-numeric: tabular-nums`
  - Hero Radiation Score (`0–100`): `52px`, Weight `400` (refined Regular — never heavy bold), tight line-height `1.0`.
  - Primary Token Price / Balance: `26px`, Weight `500`, `tabular-nums`.
  - Matrix Metrics (Liquidity, Age, Buy/Sell, Top-10%): `14px`, Weight `500`, `tabular-nums`.
  - Hairline Badges / Timestamps / Mint Truncation: `11px`, Weight `500`, `tabular-nums`.

---

## 2. Color System (Exact Hex Tokens)
- **Chassis & Light Surfaces (Matte Bone / Anodized Aluminum):**
  - `--bg-chassis`: `#F4F2EC` (primary app background — warm matte bone)
  - `--bg-keycap`: `#FFFFFF` (crisp tactile card / module surface)
  - `--bg-keycap-pressed`: `#EAE7DF` (active/pressed tactile surface)
  - `--bg-track`: `#E5E2D9` (subtle progress tracks, meter troughs, pill backgrounds)
- **Recessed Carbon OLED Telemetry Screen:**
  - `--bg-oled`: `#121316` (recessed viewfinder & hero telemetry display)
  - `--bg-oled-elevated`: `#1B1D22` (sub-cards inside OLED panel)
  - `--border-oled`: `#2A2D35` (`1px` hairline inside carbon OLED)
- **Hairline Borders (Flat-First, Zero Muddy Shadows):**
  - `--border-chassis`: `#D8D4C8` (`1px` structural grid hairlines)
  - `--border-strong`: `#B9B4A6` (active module outline)
- **Ink Hierarchy:**
  - `--ink-primary`: `#121316` (on matte bone)
  - `--ink-secondary`: `#5C5B56` (secondary labels on bone)
  - `--ink-muted`: `#8A8880` (micro-labels, attribution)
  - `--ink-oled-primary`: `#F8F9FA` (primary numerals on carbon OLED)
  - `--ink-oled-secondary`: `#9CA0AA` (secondary telemetry labels on OLED)
- **Hardware Accent & Semantic LEDs:**
  - `--accent-orange`: `#FF4D00` (Safety Orange — primary hardware trigger button, active tab LED, hold-to-stamp CTA. **Max 1 orange hero trigger per screen.**)
  - `--led-clean`: `#00C853` (Phosphor Green — `0–25 CLEAN` risk LED, buy pressure, SGT verified)
  - `--led-caution`: `#FFB300` (Hazard Amber — `26–64 CAUTION` risk LED, medium liquidity warning)
  - `--led-hazard`: `#E53935` (Signal Crimson — `65–100 HAZARD` risk LED, active mint/freeze authority, sell surge)

---

## 3. Spacing, Grid & Radii
- **Base Unit:** `4px`
- **Screen Horizontal Padding:** `16px`
- **Module Gap:** `10px` (tight industrial instrument grid)
- **Card Internal Padding:** `14px` (standard telemetry tile), `18px` (recessed OLED panel)
- **Radii:**
  - Recessed OLED Display: `16px`
  - Tactile Module Card / Keycap: `12px`
  - Primary Hardware Action Button: `12px`
  - Micro LED Pill / Chip: `6px` (industrial rectangular pill, not bloated rounded-full)
  - Bottom Hardware Tab Bar: `0px` top border `1px solid #D8D4C8`, flat matte bone `#F4F2EC`, 4 equal tactile keys with `4px` active orange LED bar at top edge.

---

## 4. Anti-Slop Guardrails
1. **Zero Purple/Blue Crypto Gradients:** Never use dark-purple glassmorphism, glowing neon rings, or blurred blobs.
2. **Flat-First Hardware Contrast:** Separate modules with crisp `1px solid #D8D4C8` hairlines and subtle recessed OLED contrast (`#121316` inside `#F4F2EC`), never muddy drop shadows.
3. **Max 1 Safety-Orange Hero Control Per Screen:** Keeps visual hierarchy razor-sharp like a Braun / Teenage Engineering physical device.
4. **Mandatory CoinGecko Attribution:** Every data-bearing screen displays a clean monochrome/muted footer pill: `DATA · COINGECKO API` with CoinGecko mark + clickable link.
5. **Consistent 4-Tab Hardware Dock:** `RETICLE` · `RADAR` · `SENTINEL` · `VAULT` across all 4 screens.
