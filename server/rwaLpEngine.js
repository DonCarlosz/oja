import {
  ProvenanceCollector,
  WRAPPED_SOL_MINT,
  buildSiblingLinks,
  getComputedFieldDisclaimer,
} from './qelvo/index.js';

export const RWA_AND_LP_ASSETS = [
  {
    id: 'nvidia',
    symbol: 'NVDAx',
    name: 'NVIDIA Tokenized Stock',
    assetType: 'RWA Stock',
    rwaId: 'nvidia',
    solanaMint: 'Xsc9qvGR1efVDFGLrVsmkzv3qi45LTBjeUKSPmx9qEh',
    spotCoinId: null,
  },
  {
    id: 'tesla',
    symbol: 'TSLAx',
    name: 'Tesla Tokenized Stock',
    assetType: 'RWA Stock',
    rwaId: 'tesla',
    solanaMint: 'XsDoVfqeBukxuZHWhdvWHBhgEHjGNst4MLodqsJHzoB',
    spotCoinId: null,
  },
  {
    id: 'apple',
    symbol: 'AAPLx',
    name: 'Apple Tokenized Stock',
    assetType: 'RWA Stock',
    rwaId: 'apple',
    solanaMint: 'XsbEhLAtcf6HdfpFZ5xEMdqW8nfAvcsP5bdudRLJzJp',
    spotCoinId: null,
  },
  {
    id: 'spy',
    symbol: 'SPYx',
    name: 'S&P 500 ETF Tokenized',
    assetType: 'RWA ETF',
    rwaId: 'spdr-s-p-500-etf-trust',
    solanaMint: 'XsoCS1TfEyfFhfvj8EtZ528L3CaKBDBRqRapnBbDF2W',
    spotCoinId: null,
  },
  {
    id: 'sol',
    symbol: 'SOL',
    name: 'Solana Native LP Pairs',
    assetType: 'Crypto Major',
    rwaId: null,
    solanaMint: WRAPPED_SOL_MINT,
    spotCoinId: 'solana',
  },
  {
    id: 'bonk',
    symbol: 'BONK',
    name: 'Bonk High-Velocity LP Pairs',
    assetType: 'Solana Ecosystem',
    rwaId: null,
    solanaMint: 'DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263',
    spotCoinId: 'bonk',
  },
  {
    id: 'jup',
    symbol: 'JUP',
    name: 'Jupiter DEX LP Pairs',
    assetType: 'Solana DeFi',
    rwaId: null,
    solanaMint: 'JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN',
    spotCoinId: 'jupiter-exchange-solana',
  },
];

function num(v, fallback = 0) {
  const n = Number(v);
  return Number.isFinite(n) ? n : fallback;
}

function round(v, d = 2) {
  const f = 10 ** d;
  return Math.round(num(v, 0) * f) / f;
}

function inferDexFeeRate(dexId = '') {
  const d = String(dexId).toLowerCase();
  if (d.includes('clmm') || d.includes('whirlpool') || d.includes('dlmm')) return 0.002; // 20 bps avg active tier
  if (d.includes('orca')) return 0.0025;
  if (d.includes('meteora')) return 0.002;
  if (d.includes('pumpswap')) return 0.0025;
  return 0.0025; // standard 25 bps Raydium / AMM fee
}

function computeImpermanentLossPct(priceRatio) {
  const k = Math.max(0.01, Number(priceRatio) || 1);
  // Standard constant-product AMM IL formula: 2*sqrt(k)/(1+k) - 1 (returned as positive % loss)
  const il = 1 - (2 * Math.sqrt(k)) / (1 + k);
  return Math.max(0, il * 100);
}

export async function analyzeRwaBasisAndLp(cg, rwaIndex, { assetId = 'nvidia', orderUsd = 10_000, lpDays = 30 } = {}) {
  const provenance = new ProvenanceCollector('Oja');
  const asset = RWA_AND_LP_ASSETS.find((a) => a.id === assetId) || RWA_AND_LP_ASSETS[0];
  const cleanOrderUsd = Math.min(1_000_000, Math.max(100, num(orderUsd, 10_000)));
  const cleanLpDays = Math.min(365, Math.max(7, Math.round(num(lpDays, 30))));

  // Ensure RWA index is loaded for accurate mint verification
  await rwaIndex.ensureLoaded().catch(() => {});

  // 1. Fetch Solana DEX pools + global CEX/spot reference price in parallel
  const [poolsRes, refRes] = await Promise.all([
    cg.getTokenPools(asset.solanaMint, { page: 1, provenance }),
    asset.rwaId
      ? cg.getRwaTickers(asset.rwaId, { depth: true, dexPairFormat: 'symbol', provenance }).catch(() => null)
      : cg.getSimplePrice(asset.spotCoinId, 'usd', { include24h: true, provenance }).catch(() => null),
  ]);

  const rawPools = Array.isArray(poolsRes.data?.data) ? poolsRes.data.data : [];

  // Parse reference CEX / CoinGecko spot price + 2% orderbook depth
  let referencePriceUsd = null;
  let referenceSource = '';
  let cexTickers = [];

  if (asset.rwaId && refRes?.data?.tickers) {
    const validTickers = refRes.data.tickers
      .filter((t) => !t.is_stale && !t.is_anomaly && num(t.converted_last?.usd) > 0)
      .sort((a, b) => num(b.converted_volume?.usd) - num(a.converted_volume?.usd));

    cexTickers = validTickers.slice(0, 6).map((t) => ({
      venue: t.market?.name || 'Venue',
      pair: `${t.base}/${t.target}`,
      priceUsd: round(num(t.converted_last?.usd), 4),
      volume24hUsd: Math.round(num(t.converted_volume?.usd)),
      spreadPct: round(num(t.bid_ask_spread_percentage), 3),
      costToMoveUp2PctUsd: t.cost_to_move_up_usd ? Math.round(num(t.cost_to_move_up_usd)) : null,
      costToMoveDown2PctUsd: t.cost_to_move_down_usd ? Math.round(num(t.cost_to_move_down_usd)) : null,
    }));

    if (cexTickers.length > 0) {
      // Volume-weighted average of top 3 deepest non-stale global tickers
      const top3 = cexTickers.slice(0, 3);
      const totalVol = top3.reduce((s, x) => s + Math.max(1, x.volume24hUsd), 0);
      referencePriceUsd = round(
        top3.reduce((s, x) => s + x.priceUsd * Math.max(1, x.volume24hUsd), 0) / totalVol,
        4
      );
      referenceSource = `CoinGecko Global RWA Reference (${top3.map((x) => x.venue).join(', ')})`;
    }
  } else if (asset.spotCoinId && refRes?.data?.[asset.spotCoinId]?.usd) {
    referencePriceUsd = num(refRes.data[asset.spotCoinId].usd);
    referenceSource = 'CoinGecko Global Spot Price';
  }

  // Filter pools that actually price our target mint as base or quote cleanly
  const topSolanaPools = rawPools
    .map((p) => {
      const a = p.attributes || {};
      const baseId = p?.relationships?.base_token?.data?.id || '';
      const isBase = baseId === `solana_${asset.solanaMint}`;
      const dexPriceUsd = isBase ? num(a.base_token_price_usd) : num(a.quote_token_price_usd);
      return {
        poolAddress: a.address || '',
        name: a.name || `${asset.symbol} Pool`,
        dexId: p?.relationships?.dex?.data?.id || 'solana-dex',
        dexPriceUsd,
        reserveUsd: Math.round(num(a.reserve_in_usd, 0)),
        volume24hUsd: Math.round(num(a.volume_usd?.h24, 0)),
        priceChange24hPct: round(num(a.price_change_percentage?.h24, 0), 2),
        buys24h: num(a.transactions?.h24?.buys, 0),
        sells24h: num(a.transactions?.h24?.sells, 0),
      };
    })
    .filter((p) => p.poolAddress && p.dexPriceUsd > 0 && p.reserveUsd >= 1000)
    .sort((a, b) => b.reserveUsd - a.reserveUsd)
    .slice(0, 6);

  if (!referencePriceUsd && topSolanaPools[0]) {
    referencePriceUsd = topSolanaPools[0].dexPriceUsd;
    referenceSource = 'Deepest Solana Pool Fallback';
  }

  // 2. Fetch real 7-day hourly OHLCV on the deepest Solana pool to compute true realized volatility & IL!
  let realizedVolatilityPct = 0;
  let observedRangeRatio = 1.05;
  let ohlcvBars = 0;

  if (topSolanaPools[0]?.poolAddress) {
    try {
      const ohlcvRes = await cg.getPoolOhlcv(topSolanaPools[0].poolAddress, {
        timeframe: 'hour',
        aggregate: 1,
        limit: 168,
        ttlMs: 30_000,
        provenance,
      });
      const list = ohlcvRes.data?.data?.attributes?.ohlcv_list || [];
      ohlcvBars = list.length;
      if (list.length >= 6) {
        const closes = list.map((c) => num(c[4])).filter((x) => x > 0).reverse();
        const logReturns = [];
        for (let i = 1; i < closes.length; i += 1) {
          logReturns.push(Math.log(closes[i] / closes[i - 1]));
        }
        const mean = logReturns.reduce((s, x) => s + x, 0) / Math.max(1, logReturns.length);
        const variance =
          logReturns.reduce((s, x) => s + (x - mean) ** 2, 0) / Math.max(1, logReturns.length - 1);
        const hourlyVol = Math.sqrt(variance);
        // Scale 7d realized hourly volatility to selected LP horizon
        const horizonVol = hourlyVol * Math.sqrt(cleanLpDays * 24);
        realizedVolatilityPct = round(hourlyVol * Math.sqrt(24 * 365) * 100, 1); // Annualized vol %
        observedRangeRatio = Math.exp(Math.min(1.5, horizonVol));
      }
    } catch {
      // keep safe default if OHLCV temporarily unavailable
    }
  }

  const estimatedIlPct = round(computeImpermanentLossPct(observedRangeRatio), 2);
  const estimatedIlUsd = round((cleanOrderUsd * estimatedIlPct) / 100, 2);

  // 3. Score every Solana pool for BOTH Trade Execution Basis AND LP Fee vs. IL Risk!
  const pools = topSolanaPools.map((p) => {
    const basisBps =
      referencePriceUsd > 0 ? round(((p.dexPriceUsd - referencePriceUsd) / referencePriceUsd) * 10_000, 1) : 0;
    const basisPct = round(basisBps / 100, 3);

    // Constant-product effective impact: orderSize / (0.5 * reserve) approximates slippage; 1% impact size = 0.005 * reserve
    const safeMaxOrder1PctUsd = Math.round(p.reserveUsd * 0.005);
    const estPriceImpactPct = round(Math.min(50, (cleanOrderUsd / Math.max(500, p.reserveUsd * 0.5)) * 100), 3);

    // LP Position Planner calculations
    const feeRate = inferDexFeeRate(p.dexId);
    const dailyPoolFeesUsd = p.volume24hUsd * feeRate;
    const lpShare = cleanOrderUsd / Math.max(1, p.reserveUsd + cleanOrderUsd);
    const estPeriodFeesUsd = round(dailyPoolFeesUsd * lpShare * cleanLpDays, 2);
    const estFeeAprPct = round(((dailyPoolFeesUsd * 365) / Math.max(1, p.reserveUsd)) * 100, 1);
    const estPeriodFeePct = round((estPeriodFeesUsd / cleanOrderUsd) * 100, 2);
    const estNetLpUsd = round(estPeriodFeesUsd - estimatedIlUsd, 2);
    const estNetLpPct = round(estPeriodFeePct - estimatedIlPct, 2);

    return {
      ...p,
      basisBps,
      basisPct,
      basisStatus:
        Math.abs(basisBps) <= 25
          ? 'FAIR_VALUE'
          : basisBps > 25
            ? 'ONCHAIN_PREMIUM'
            : 'ONCHAIN_DISCOUNT',
      safeMaxOrder1PctUsd,
      estPriceImpactPct,
      feeTierPct: round(feeRate * 100, 2),
      volumeToTvlRatio: round(p.volume24hUsd / Math.max(1, p.reserveUsd), 2),
      estFeeAprPct,
      estPeriodFeesUsd,
      estPeriodFeePct,
      estimatedIlPct,
      estimatedIlUsd,
      estNetLpUsd,
      estNetLpPct,
      lpVerdict: estNetLpUsd >= 0 ? 'FEES_OUTPACE_IL' : 'IL_RISK_WARNING',
    };
  });

  const bestExecutionPool = pools.slice().sort((a, b) => Math.abs(a.basisBps) + a.estPriceImpactPct * 100 - (Math.abs(b.basisBps) + b.estPriceImpactPct * 100))[0] || null;
  const bestLpPool = pools.slice().sort((a, b) => b.estNetLpUsd - a.estNetLpUsd)[0] || null;

  const provEnvelope = provenance.toEnvelope();
  const siblingLinks = buildSiblingLinks({
    mint: asset.solanaMint,
    source: 'oja',
    brief: {
      title: `Oja Basis & LP Report: ${asset.symbol}`,
      verdict: bestExecutionPool?.basisStatus || 'LIVE',
      symbol: asset.symbol,
      mint: asset.solanaMint,
      headline: bestExecutionPool
        ? `${asset.symbol} trades at $${bestExecutionPool.dexPriceUsd.toFixed(4)} on ${bestExecutionPool.dexId} (${bestExecutionPool.basisBps >= 0 ? '+' : ''}${bestExecutionPool.basisBps} bps vs global ref $${referencePriceUsd?.toFixed(4)}).`
        : `Live Solana execution depth for ${asset.symbol}.`,
      stats: [
        { label: 'Global Ref', value: `$${referencePriceUsd ? referencePriceUsd.toFixed(4) : 'N/A'}` },
        { label: 'Best Basis', value: bestExecutionPool ? `${bestExecutionPool.basisBps >= 0 ? '+' : ''}${bestExecutionPool.basisBps} bps` : 'N/A' },
        { label: `Est ${cleanLpDays}d IL`, value: `${estimatedIlPct}%` },
        { label: 'Best LP Net', value: bestLpPool ? `${bestLpPool.estNetLpUsd >= 0 ? '+' : ''}$${bestLpPool.estNetLpUsd}` : 'N/A' },
      ],
    },
  });

  return {
    generatedAt: new Date().toISOString(),
    asset,
    params: { orderUsd: cleanOrderUsd, lpDays: cleanLpDays },
    reference: {
      priceUsd: referencePriceUsd,
      source: referenceSource,
      cexTickers,
    },
    volatility: {
      annualizedVolPct: realizedVolatilityPct,
      ohlcvBarsSampled: ohlcvBars,
      projectedHorizonIlPct: estimatedIlPct,
      projectedHorizonIlUsd: estimatedIlUsd,
    },
    bestExecutionPool,
    bestLpPool,
    pools,
    siblingLinks,
    computedDisclaimer: getComputedFieldDisclaimer('Oja'),
    provenance: provEnvelope,
  };
}
