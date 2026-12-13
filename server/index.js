import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import cors from 'cors';

import {
  COINGECKO_ATTRIBUTION,
  CoinGeckoClient,
  RwaMintIndex,
  apiErrorHandler,
  apiNotFoundHandler,
  assertValidSolanaAddress,
  createRateLimiter,
  getComputedFieldDisclaimer,
  loadLocalEnv,
  sanitizeText,
  securityHeaders,
} from './qelvo/index.js';
import { BACKTEST_STRATEGIES, runSurvivorshipFreeBacktest } from './backtestEngine.js';
import { RWA_AND_LP_ASSETS, analyzeRwaBasisAndLp } from './rwaLpEngine.js';
import { auditWalletExecutionQuality, discoverActiveSampleTraders } from './slippageEngine.js';
import { buildDeskAttestationTx, verifyDevnetSignature } from './solanaDeskTx.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, '..');
const DATA_DIR = path.join(repoRoot, 'data');
const PAPER_STORE = path.join(DATA_DIR, 'paper-trades.json');

loadLocalEnv(path.join(repoRoot, '.env'));
loadLocalEnv(path.resolve(repoRoot, '../.env'));

const PORT = Number(process.env.PORT || 4004);
const cg = new CoinGeckoClient();
const rwaIndex = new RwaMintIndex(cg);

rwaIndex.ensureLoaded().catch(() => {});

// Persistent Paper Trade Log (local JSON + mirrored on client localStorage for Render resilience)
let paperTrades = [];
try {
  if (fs.existsSync(PAPER_STORE)) {
    const parsed = JSON.parse(fs.readFileSync(PAPER_STORE, 'utf8'));
    if (Array.isArray(parsed)) paperTrades = parsed.slice(0, 120);
  }
} catch {
  paperTrades = [];
}

function persistPaperTrades() {
  try {
    fs.mkdirSync(DATA_DIR, { recursive: true });
    fs.writeFileSync(PAPER_STORE, JSON.stringify(paperTrades.slice(0, 120), null, 2), 'utf8');
  } catch {
    // Non-fatal in ephemeral containers
  }
}

export const app = express();
app.set('trust proxy', 1);
app.use(securityHeaders());
app.use(cors());
app.use(express.json({ limit: '128kb' }));

const apiLimiter = createRateLimiter({ windowMs: 60_000, max: 120, label: 'Oja API' });
const heavyLimiter = createRateLimiter({ windowMs: 60_000, max: 35, label: 'Oja Quantitative Engine' });
app.use('/api', apiLimiter);

app.get('/api/health', (_req, res) => {
  res.json({
    ok: true,
    app: 'Oja',
    track: 'Trading & Financial Markets',
    attribution: COINGECKO_ATTRIBUTION,
    disclaimer: getComputedFieldDisclaimer('Oja'),
    stats: cg.getStats(),
  });
});

app.get('/api/config', (_req, res) => {
  res.json({
    appName: 'Oja',
    meaning: 'Yoruba: Market / Trading Floor',
    strategies: BACKTEST_STRATEGIES,
    rwaAndLpAssets: RWA_AND_LP_ASSETS,
    siblingUrls: {
      talvo: (process.env.TALVO_PUBLIC_URL || 'https://talvo-pay.onrender.com').replace(/\/+$/, ''),
      nchedo: (process.env.NCHEDO_PUBLIC_URL || 'https://nchedo-solana-agent.onrender.com').replace(/\/+$/, ''),
      efua: (process.env.EFUA_PUBLIC_URL || 'https://efua-solana-observatory.onrender.com').replace(/\/+$/, ''),
    },
    attribution: COINGECKO_ATTRIBUTION,
    computedDisclaimer: getComputedFieldDisclaimer('Oja'),
  });
});

app.post('/api/backtest/run', heavyLimiter, async (req, res) => {
  try {
    const result = await runSurvivorshipFreeBacktest(cg, req.body || {});
    res.json(result);
  } catch (err) {
    res.status(400).json({ error: err.message || 'Failed to run survivorship-free backtest.' });
  }
});

app.get('/api/rwa-lp', heavyLimiter, async (req, res) => {
  try {
    const assetId = sanitizeText(req.query.asset || 'nvidia', 32).toLowerCase();
    const orderUsd = Number(req.query.orderUsd || 10_000);
    const lpDays = Number(req.query.lpDays || 30);
    const result = await analyzeRwaBasisAndLp(cg, rwaIndex, { assetId, orderUsd, lpDays });
    res.json(result);
  } catch (err) {
    res.status(400).json({ error: err.message || 'Failed to analyze RWA spread & LP risk.' });
  }
});

app.get('/api/slippage/sample-traders', async (_req, res) => {
  try {
    const data = await discoverActiveSampleTraders(cg);
    res.json(data);
  } catch (err) {
    res.status(500).json({ error: err.message || 'Failed to discover active Solana traders.' });
  }
});

app.get('/api/slippage/wallet/:address', heavyLimiter, async (req, res) => {
  try {
    const cleanWallet = assertValidSolanaAddress(req.params.address, 'Solana wallet address');
    const result = await auditWalletExecutionQuality(cg, cleanWallet);
    res.json(result);
  } catch (err) {
    res.status(400).json({ error: err.message || 'Failed to audit wallet execution quality.' });
  }
});

// Paper Trade Desk (Mark-to-Market live CoinGecko pricing, explicitly paper-trading compliant for the Trading & Financial Markets track)
app.get('/api/paper-trades', async (req, res) => {
  try {
    const filterWallet = req.query.wallet ? assertValidSolanaAddress(req.query.wallet, 'wallet') : '';
    const subset = filterWallet
      ? paperTrades.filter((p) => p.walletAddress === filterWallet)
      : paperTrades.slice(0, 20);

    // Enrich open paper positions with live CoinGecko onchain token prices for real-time mark-to-market PnL
    const uniqueMints = [...new Set(subset.map((p) => p.mint).filter(Boolean))];
    let livePrices = {};
    if (uniqueMints.length > 0) {
      try {
        const pxRes = await cg.getOnchainTokenPrices(uniqueMints, { ttlMs: 12_000 });
        livePrices = pxRes.data?.data?.attributes?.token_prices || {};
      } catch {
        // non-fatal
      }
    }

    const enriched = subset.map((tr) => {
      const currentPriceUsd = Number(livePrices[tr.mint] || tr.entryPriceUsd);
      const rawMovePct =
        tr.entryPriceUsd > 0
          ? ((currentPriceUsd - tr.entryPriceUsd) / tr.entryPriceUsd) * (tr.side === 'SHORT' ? -1 : 1)
          : 0;
      const grossPnlUsd = tr.sizeUsd * rawMovePct;
      const netPnlUsd = grossPnlUsd - tr.estimatedCostUsd;
      return {
        ...tr,
        currentPriceUsd,
        netPnlUsd: Math.round(netPnlUsd * 100) / 100,
        netReturnPct: Math.round((netPnlUsd / tr.sizeUsd) * 10000) / 100,
      };
    });

    res.json({ trades: enriched });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

app.post('/api/paper-trades', async (req, res) => {
  try {
    const { walletAddress, assetId = 'nvidia', side = 'LONG', sizeUsd = 1000 } = req.body || {};
    const cleanWallet = assertValidSolanaAddress(walletAddress, 'walletAddress');
    const cleanSide = String(side).toUpperCase() === 'SHORT' ? 'SHORT' : 'LONG';
    const cleanSize = Number(sizeUsd);
    if (!Number.isFinite(cleanSize) || cleanSize < 50 || cleanSize > 1_000_000) {
      return res.status(400).json({ error: 'Paper order size must be between $50 and $1,000,000.' });
    }
    const asset = RWA_AND_LP_ASSETS.find((a) => a.id === assetId) || RWA_AND_LP_ASSETS[0];
    const pxRes = await cg.getOnchainTokenPrices([asset.solanaMint], { ttlMs: 10_000 });
    const entryPriceUsd = Number(pxRes.data?.data?.attributes?.token_prices?.[asset.solanaMint] || 0);
    if (!entryPriceUsd || entryPriceUsd <= 0) {
      return res.status(502).json({ error: `Live CoinGecko price unavailable for ${asset.symbol}.` });
    }

    // Deduct realistic 0.30% DEX fee + 0.25% slippage upfront on paper execution
    const estimatedCostUsd = Math.round(cleanSize * 0.0055 * 100) / 100;
    const entry = {
      id: `oja-${crypto.randomBytes(3).toString('hex')}`,
      walletAddress: cleanWallet,
      assetId: asset.id,
      symbol: asset.symbol,
      mint: asset.solanaMint,
      side: cleanSide,
      sizeUsd: Math.round(cleanSize * 100) / 100,
      entryPriceUsd,
      estimatedCostUsd,
      createdAt: new Date().toISOString(),
    };

    paperTrades.unshift(entry);
    if (paperTrades.length > 120) paperTrades.length = 120;
    persistPaperTrades();

    res.status(201).json({ trade: { ...entry, currentPriceUsd: entryPriceUsd, netPnlUsd: -estimatedCostUsd, netReturnPct: -0.55 } });
  } catch (err) {
    res.status(400).json({ error: err.message || 'Failed to log paper trade.' });
  }
});

// Devnet 0-SOL SPL Memo Attestation (anchors backtest or execution audit proof on-chain)
app.post('/api/solana/attest/prepare', async (req, res) => {
  try {
    const { signerAddress, reportType = 'BACKTEST', summaryCode = 'OJA', netMetric = '0', callsCount = 0 } = req.body || {};
    const cleanSigner = assertValidSolanaAddress(signerAddress, 'signerAddress');
    const prepared = await buildDeskAttestationTx({
      signerAddress: cleanSigner,
      reportType: sanitizeText(reportType, 16),
      summaryCode: sanitizeText(summaryCode, 24),
      netMetric: sanitizeText(netMetric, 24),
      callsCount: Number.isFinite(Number(callsCount)) ? Math.max(0, Math.min(999, Math.round(Number(callsCount)))) : 0,
    });
    res.json(prepared);
  } catch (err) {
    res.status(400).json({ error: err.message || 'Failed to build Devnet attestation transaction.' });
  }
});

app.post('/api/solana/attest/confirm', async (req, res) => {
  try {
    const { signature, memoText = '', signerAddress = '' } = req.body || {};
    const cleanSig = String(signature || '').trim();
    if (!cleanSig) return res.status(400).json({ error: 'signature is required.' });
    const verification = await verifyDevnetSignature(cleanSig);
    if (!verification.verified) {
      return res.status(400).json({
        error: `Signature could not be verified on Solana Devnet (${verification.confirmationStatus}).`,
        ...verification,
      });
    }
    res.json({
      signature: cleanSig,
      memoText: sanitizeText(memoText, 180),
      signerAddress: signerAddress ? assertValidSolanaAddress(signerAddress, 'signerAddress') : '',
      ...verification,
    });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

const distDir = path.join(repoRoot, 'dist');
if (fs.existsSync(distDir)) {
  app.use(express.static(distDir));
  app.get('*', (req, res, next) => {
    if (req.path.startsWith('/api')) return next();
    res.sendFile(path.join(distDir, 'index.html'));
  });
}

app.use(apiNotFoundHandler);
app.use(apiErrorHandler);

app.listen(PORT, () => {
  console.log(`[Oja] Trading, RWA Basis & Slippage Desk running at http://localhost:${PORT}`);
});
