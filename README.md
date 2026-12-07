# Oja (Yoruba: Market / Trading Floor)

**Survivorship-Free Solana DEX Strategy Backtester, Tokenized Stock (RWA) Spread & LP Risk Planner, and Wallet Hidden-Slippage Execution Audit.**

Built for **Track 1: Trading & Financial Markets with CoinGecko Data** at the CoinGecko x Superteam "Long Tail" Hackathon on Solana.

---

## Live Production URLs

- **Web App (Render HTTPS):** https://oja-solana-desk.onrender.com
- **Health Check:** https://oja-solana-desk.onrender.com/api/health
- **Live RWA Basis & LP Endpoint:** https://oja-solana-desk.onrender.com/api/rwa-lp?asset=nvidia&orderUsd=10000&lpDays=30
- **Active Trader Discovery:** https://oja-solana-desk.onrender.com/api/slippage/sample-traders

> Render Free tier instances spin down after 15 minutes of inactivity and take ~30 seconds to wake on the first visit.

---

## Screenshots

![Oja Survivorship-Free DEX Backtester](./docs/screenshots/backtester.png)

![Oja RWA Basis and Solana LP Planner](./docs/screenshots/rwa-lp-planner.png)

---

## Core Modules

### 1. Survivorship-Free DEX Strategy Backtester (`/backtest`)
- Queries real CoinGecko Pro hourly pool OHLCV across **both active surviving Solana pools AND real collapsed/thin pools** that CoinGecko retains in history.
- Deducts explicit DEX fees (editable in bps) and dynamic liquidity-depth slippage (`baseSlippage + orderSize / poolReserve`) on every simulated fill.
- Plots **True Net Equity vs. Gross Equity vs. Naive Survivors-Only Equity** side-by-side so traders see exact survivorship bias and fee/slippage drag.
- Integrates live empirical liquidity mortality floors from Efua (`/api/public/benchmarks`) and supports optional 0-SOL Solana Devnet SPL Memo proof anchoring.

### 2. Tokenized Stock (RWA) Spread & Solana LP Risk Planner (`/rwa-lp`)
- Tracks live Solana tokenized equities (`NVDAx`, `TSLAx`, `AAPLx`, `SPYx`) and major Solana crypto pairs (`SOL`, `BONK`, `JUP`) against CoinGecko global CEX/RWA reference tickers (`/rwas/{id}/tickers?depth=true`).
- Calculates exact on-chain basis premium/discount in bps, safe maximum order size before 1% price impact, and CoinGecko 2% orderbook depth.
- Compares Raydium, Orca, and Meteora pools side-by-side: projected fee income APR vs. constant-product Impermanent Loss (IL) calculated from real 7-day hourly OHLCV volatility.

### 3. Wallet Hidden-Slippage Execution Audit & Paper Trade Desk (`/slippage`)
- Audits historical wallet swap fills via CoinGecko `/onchain/networks/solana/wallets/{address}/trades` against the exact pool OHLCV market midpoint at each trade's block timestamp.
- Computes total hidden slippage cost in USD and volume-weighted basis points, assigns an Execution Grade (`A` to `F`), and ranks execution quality by Solana DEX.
- Includes a wallet-gated live mark-to-market **Paper Trade Desk** (with realistic upfront 55 bps fee + slippage deductions) persisted locally and via browser storage.

---

## How CoinGecko API Is Used

All CoinGecko Pro API requests run strictly **server-side** through the Express proxy (`server/qelvo/cgClient.js`) with TTL caching, in-flight coalescing, and clickable API provenance. `COINGECKO_API_KEY` is never exposed to browser code or `dist/`.

- `GET /onchain/pools/megafilter`: Queries surviving and thin/collapsed Solana launchpad pools to build survivorship-free backtest cohorts.
- `GET /onchain/networks/solana/pools/{pool_address}/ohlcv/{timeframe}`: Hourly OHLCV candles powering backtest entry/exit simulation, realized 7-day volatility & Impermanent Loss (IL) math, and fill-time execution midpoint benchmarking.
- `GET /rwas/{id}/tickers?depth=true&dex_pair_format=symbol`, `/rwas/issuers/list`, and `/rwas/issuers/{id}`: Global CEX/DEX reference pricing, 2% orderbook depth, and regulated RWA issuer verification for Solana tokenized equities (`NVDAx`, `TSLAx`, `AAPLx`, `SPYx`).
- `GET /onchain/networks/solana/tokens/{address}/pools` and `/onchain/simple/networks/solana/token_price/{addresses}`: Live Solana DEX pool reserves, 24h volume, fee tiers, and live mark-to-market prices for the Paper Trade Desk.
- `GET /onchain/networks/solana/tokens/{address}/trades`, `/onchain/networks/solana/wallets/{address}/trades`, and `/onchain/wallets/{address}/pnl`: Live active Solana trader discovery and historical wallet swap fills for the Hidden-Slippage Execution Audit.
- `GET /simple/price`: Reference spot pricing for major crypto pairs (`SOL`, `BONK`, `JUP`).

---

## How Solana Is Used

- **Solana DEX & RWA Pool Analytics:** Compares real liquidity depth, basis spreads, constant-product 1% price-impact ceilings, and LP net yields across Solana venues (**Raydium CLMM/AMM**, **Orca**, and **Meteora**) for both SPL crypto pairs and Solana xStocks.
- **Solana Wallet Connection & Guarded Actions:** Connects natively to Phantom, Solflare, and Backpack wallets to unlock custom wallet slippage audits and persistent live mark-to-market paper trading.
- **On-Chain Solana Devnet SPL Memo Proof Anchoring:** Builds real `@solana/web3.js` 0-SOL SPL Memo transactions (`server/solanaDeskTx.js`) signed by the user's Devnet wallet and verified against Solana Devnet RPC (`getSignatureStatuses`), returning permanent clickable **Solscan Devnet** and **Solana Explorer** receipts for backtest and slippage audit summaries.

---

## Local Setup & Production Run

### 1. Install Dependencies
```bash
git clone https://github.com/DonCarlosz/oja.git
cd oja
npm install --include=dev
```

### 2. Configure Environment
```bash
cp .env.example .env
```
Add your `COINGECKO_API_KEY` inside `.env`.

### 3. Run in Development or Production Mode
Development (Express API on `http://localhost:4004`, Vite UI on `http://localhost:5174`):
```bash
npm run dev
```

Production (single server serving both built React UI and API on `http://localhost:4004`):
```bash
npm run build
npm run audit:secrets
npm start
```

---

## Deploying Your Own Copy on Render

Oja deploys as a single full-stack Node Web Service on Render (see `render.yaml`):
1. Connect `DonCarlosz/oja` in Render -> **New + -> Web Service**.
2. **Build Command:** `npm install --include=dev && npm run build`
3. **Start Command:** `npm start`
4. **Health Check Path:** `/api/health`
5. Set environment variables:
   - `NODE_ENV` = `production`
   - `PORT` = `10000`
   - `COINGECKO_API_KEY` = your CoinGecko Pro key
   - `COINGECKO_API_BASE_URL` = `https://pro-api.coingecko.com/api/v3`

---

## Attribution & Disclaimer

- Market & on-chain data provided by [CoinGecko API](https://www.coingecko.com/en/api) / [GeckoTerminal](https://www.geckoterminal.com).
- Backtest returns, slippage estimates, basis spreads, and impermanent loss projections are computed by Oja from live CoinGecko API market data and are not official CoinGecko fields or financial advice.

MIT License.
