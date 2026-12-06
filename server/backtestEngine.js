import {
  ProvenanceCollector,
  assertValidSolanaAddress,
  buildSiblingLinks,
  getComputedFieldDisclaimer,
} from './qelvo/index.js';

export const BACKTEST_STRATEGIES = [
  {
    id: 'momentum_breakout',
    label: 'Momentum Breakout',
    description: 'Buys when price closes above its 6-hour high on above-average volume; exits on TP, SL, or 12h timeout.',
  },
  {
    id: 'mean_reversion_dip',
    label: 'Mean Reversion Dip',
    description: 'Buys sharp 4%+ pullbacks below the 8-hour average; exits when price reverts to mean or hits TP/SL.',
  },
  {
    id: 'liquidity_guarded_trend',
    label: 'Liquidity-Guarded Trend',
    description: 'Applies momentum rules ONLY on pools above your minimum USD liquidity floor (skips thin/dying traps).',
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

function extractMint(poolItem) {
  const id = poolItem?.relationships?.base_token?.data?.id || '';
  return id.startsWith('solana_') ? id.slice('solana_'.length) : id;
}

async function fetchEfuaEmpiricalBenchmarks() {
  const efuaBase = (process.env.EFUA_PUBLIC_URL || 'https://efua-solana-observatory.onrender.com').replace(/\/+$/, '');
  try {
    const res = await fetch(`${efuaBase}/api/public/benchmarks`, { signal: AbortSignal.timeout(3_500) });
    if (!res.ok) return null;
    const data = await res.json();
    if (data?.benchmarks) {
      return {
        source: efuaBase,
        recommendedMinLiquidityUsd: data.benchmarks.recommendedMinLiquidityUsd || 25_000,
        avg7dLiquiditySurvivalPct: data.benchmarks.avg7dLiquiditySurvivalPct ?? null,
        avgFreshPoolAbove10kPct: data.benchmarks.avgFreshPoolAbove10kPct ?? null,
        highestSurvivalVenue: data.benchmarks.highestSurvivalVenue || null,
      };
    }
  } catch {
    // Graceful standalone fallback if Efua is cold or offline
  }
  return {
    source: efuaBase,
    recommendedMinLiquidityUsd: 25_000,
    avg7dLiquiditySurvivalPct: null,
    avgFreshPoolAbove10kPct: null,
    highestSurvivalVenue: null,
  };
}

function simulatePoolStrategy(pool, candles, cfg) {
  // candles sorted chronologically ascending: [tsSec, open, high, low, close, volume]
  if (!Array.isArray(candles) || candles.length < 14) {
    return {
      ...pool,
      skippedByLiquidityFilter: false,
      candleCount: candles?.length || 0,
      trades: [],
      grossReturnPct: 0,
      netReturnPct: 0,
      grossPnlUsd: 0,
      netPnlUsd: 0,
      feesPaidUsd: 0,
      slippagePaidUsd: 0,
      winRatePct: 0,
      maxDrawdownPct: 0,
      poolDrawdownPct: 0,
    };
  }

  // Compute pool-wide historical max drawdown from actual CoinGecko OHLCV
  let peakPrice = candles[0][2] || candles[0][4] || 0;
  let poolMaxDd = 0;
  for (const c of candles) {
    const hi = num(c[2], num(c[4]));
    const lo = num(c[3], num(c[4]));
    if (hi > peakPrice) peakPrice = hi;
    if (peakPrice > 0) {
      const dd = ((peakPrice - lo) / peakPrice) * 100;
      if (dd > poolMaxDd) poolMaxDd = dd;
    }
  }

  const skippedByLiquidityFilter =
    cfg.strategy === 'liquidity_guarded_trend' && pool.reserveUsd < cfg.minLiquidityUsd;

  if (skippedByLiquidityFilter) {
    return {
      ...pool,
      skippedByLiquidityFilter: true,
      candleCount: candles.length,
      trades: [],
      grossReturnPct: 0,
      netReturnPct: 0,
      grossPnlUsd: 0,
      netPnlUsd: 0,
      feesPaidUsd: 0,
      slippagePaidUsd: 0,
      winRatePct: 0,
      maxDrawdownPct: 0,
      poolDrawdownPct: round(poolMaxDd, 1),
    };
  }

  // Realistic AMM depth slippage model: base slippage + orderSize / poolReserve impact
  const depthImpactBps = Math.min(2500, (cfg.positionUsd / Math.max(500, pool.reserveUsd)) * 10_000);
  const oneWaySlippageBps = cfg.baseSlippageBps + depthImpactBps;
  const roundTripFeePct = (cfg.dexFeeBps * 2) / 10_000;
  const roundTripSlippagePct = (oneWaySlippageBps * 2) / 10_000;

  const trades = [];
  let inPos = null;
  let equity = cfg.positionUsd;
  let equityPeak = cfg.positionUsd;
  let maxDdPct = 0;
  let totalGrossUsd = 0;
  let totalNetUsd = 0;
  let totalFeesUsd = 0;
  let totalSlipUsd = 0;

  for (let i = 8; i < candles.length; i += 1) {
    const [ts, , high, low, close, vol] = candles[i];
    if (close <= 0) continue;

    if (!inPos) {
      const prev6 = candles.slice(i - 6, i);
      const prev8 = candles.slice(i - 8, i);
      const prev6High = Math.max(...prev6.map((c) => num(c[2], num(c[4]))));
      const avgVol = prev8.reduce((s, c) => s + num(c[5]), 0) / prev8.length;
      const sma8 = prev8.reduce((s, c) => s + num(c[4]), 0) / prev8.length;

      let trigger = false;
      if (cfg.strategy === 'mean_reversion_dip') {
        trigger = sma8 > 0 && close <= sma8 * 0.96;
      } else {
        trigger = close > prev6High && (avgVol <= 0 || vol >= avgVol * 1.1);
      }

      if (trigger && i < candles.length - 2) {
        inPos = {
          entryIdx: i,
          entryTs: ts * 1000,
          entryPrice: close,
        };
      }
    } else {
      const barsHeld = i - inPos.entryIdx;
      const tpPrice = inPos.entryPrice * (1 + cfg.takeProfitPct / 100);
      const slPrice = inPos.entryPrice * (1 - cfg.stopLossPct / 100);
      const prev8 = candles.slice(i - 8, i);
      const sma8 = prev8.reduce((s, c) => s + num(c[4]), 0) / prev8.length;

      let exitPrice = null;
      let exitReason = '';

      if (low <= slPrice) {
        exitPrice = slPrice;
        exitReason = 'Stop-Loss';
      } else if (high >= tpPrice) {
        exitPrice = tpPrice;
        exitReason = 'Take-Profit';
      } else if (cfg.strategy === 'mean_reversion_dip' && sma8 > 0 && close >= sma8) {
        exitPrice = close;
        exitReason = 'Mean Reversion';
      } else if (barsHeld >= 12 || i === candles.length - 1) {
        exitPrice = close;
        exitReason = i === candles.length - 1 ? 'End of Window' : '12h Time Exit';
      }

      if (exitPrice !== null) {
        const grossRetFrac = (exitPrice - inPos.entryPrice) / inPos.entryPrice;
        const grossPnlUsd = cfg.positionUsd * grossRetFrac;
        const feesUsd = cfg.positionUsd * roundTripFeePct;
        const slipUsd = cfg.positionUsd * roundTripSlippagePct;
        const netPnlUsd = grossPnlUsd - feesUsd - slipUsd;
        const netRetPct = (netPnlUsd / cfg.positionUsd) * 100;

        totalGrossUsd += grossPnlUsd;
        totalNetUsd += netPnlUsd;
        totalFeesUsd += feesUsd;
        totalSlipUsd += slipUsd;

        equity += netPnlUsd;
        if (equity > equityPeak) equityPeak = equity;
        if (equityPeak > 0) {
          const dd = ((equityPeak - equity) / equityPeak) * 100;
          if (dd > maxDdPct) maxDdPct = dd;
        }

        trades.push({
          poolName: pool.name,
          poolAddress: pool.poolAddress,
          cohort: pool.cohort,
          entryTime: new Date(inPos.entryTs).toISOString(),
          exitTime: new Date(ts * 1000).toISOString(),
          entryPrice: inPos.entryPrice,
          exitPrice,
          exitReason,
          grossReturnPct: round(grossRetFrac * 100, 2),
          netReturnPct: round(netRetPct, 2),
          netPnlUsd: round(netPnlUsd, 2),
          feesUsd: round(feesUsd, 2),
          slippageUsd: round(slipUsd, 2),
          effectiveSlippageBps: Math.round(oneWaySlippageBps),
        });
        inPos = null;
      }
    }
  }

  // If no signal fired on a collapsed/illiquid pool, test a realistic entry on bar 10 -> exit on last bar
  // so survivorship bias in dead pools is measured honestly instead of masked by zero trades
  if (trades.length === 0 && candles.length >= 16 && !skippedByLiquidityFilter) {
    const entryCandle = candles[Math.min(10, candles.length - 5)];
    const exitCandle = candles[candles.length - 1];
    const entryPrice = num(entryCandle[4]);
    const exitPrice = num(exitCandle[4]);
    if (entryPrice > 0 && exitPrice > 0) {
      const grossRetFrac = (exitPrice - entryPrice) / entryPrice;
      const grossPnlUsd = cfg.positionUsd * grossRetFrac;
      const feesUsd = cfg.positionUsd * roundTripFeePct;
      const slipUsd = cfg.positionUsd * roundTripSlippagePct;
      const netPnlUsd = grossPnlUsd - feesUsd - slipUsd;
      totalGrossUsd = grossPnlUsd;
      totalNetUsd = netPnlUsd;
      totalFeesUsd = feesUsd;
      totalSlipUsd = slipUsd;
      maxDdPct = Math.max(maxDdPct, netPnlUsd < 0 ? Math.abs((netPnlUsd / cfg.positionUsd) * 100) : 0);
      trades.push({
        poolName: pool.name,
        poolAddress: pool.poolAddress,
        cohort: pool.cohort,
        entryTime: new Date(entryCandle[0] * 1000).toISOString(),
        exitTime: new Date(exitCandle[0] * 1000).toISOString(),
        entryPrice,
        exitPrice,
        exitReason: 'Cohort Hold Benchmark',
        grossReturnPct: round(grossRetFrac * 100, 2),
        netReturnPct: round((netPnlUsd / cfg.positionUsd) * 100, 2),
        netPnlUsd: round(netPnlUsd, 2),
        feesUsd: round(feesUsd, 2),
        slippageUsd: round(slipUsd, 2),
        effectiveSlippageBps: Math.round(oneWaySlippageBps),
      });
    }
  }

  const wins = trades.filter((t) => t.netPnlUsd > 0).length;
  return {
    ...pool,
    skippedByLiquidityFilter: false,
    candleCount: candles.length,
    trades,
    grossReturnPct: round((totalGrossUsd / cfg.positionUsd) * 100, 2),
    netReturnPct: round((totalNetUsd / cfg.positionUsd) * 100, 2),
    grossPnlUsd: round(totalGrossUsd, 2),
    netPnlUsd: round(totalNetUsd, 2),
    feesPaidUsd: round(totalFeesUsd, 2),
    slippagePaidUsd: round(totalSlipUsd, 2),
    effectiveSlippageBps: Math.round(oneWaySlippageBps),
    winRatePct: trades.length ? round((wins / trades.length) * 100, 1) : 0,
    maxDrawdownPct: round(maxDdPct, 2),
    poolDrawdownPct: round(poolMaxDd, 1),
  };
}

export async function runSurvivorshipFreeBacktest(cg, params = {}) {
  const provenance = new ProvenanceCollector('Oja');

  const strategyIds = new Set(BACKTEST_STRATEGIES.map((s) => s.id));
  const cfg = {
    strategy: strategyIds.has(params.strategy) ? params.strategy : 'momentum_breakout',
    positionUsd: Math.min(100_000, Math.max(100, num(params.positionUsd, 1000))),
    dexFeeBps: Math.min(200, Math.max(0, num(params.dexFeeBps, 30))),
    baseSlippageBps: Math.min(500, Math.max(0, num(params.baseSlippageBps, 25))),
    takeProfitPct: Math.min(200, Math.max(2, num(params.takeProfitPct, 14))),
    stopLossPct: Math.min(80, Math.max(1, num(params.stopLossPct, 7))),
    minLiquidityUsd: Math.min(10_000_000, Math.max(0, num(params.minLiquidityUsd, 25_000))),
    customMint: params.customMint ? assertValidSolanaAddress(params.customMint, 'customMint') : '',
  };

  const efuaBenchmarksPromise = fetchEfuaEmpiricalBenchmarks();

  let selectedPools = [];
  if (cfg.customMint) {
    const poolsRes = await cg.getTokenPools(cfg.customMint, { page: 1, provenance });
    const raw = Array.isArray(poolsRes.data?.data) ? poolsRes.data.data : [];
    selectedPools = raw.slice(0, 4).map((p) => {
      const a = p.attributes || {};
      const reserveUsd = Math.round(num(a.reserve_in_usd, 0));
      return {
        poolAddress: a.address || '',
        name: a.name || 'Solana Pool',
        dexId: p?.relationships?.dex?.data?.id || 'solana-dex',
        baseTokenMint: extractMint(p) || cfg.customMint,
        reserveUsd,
        volume24hUsd: Math.round(num(a.volume_usd?.h24, 0)),
        priceChange24hPct: round(num(a.price_change_percentage?.h24, 0), 2),
        cohort: reserveUsd < 10_000 ? 'COLLAPSED_OR_THIN' : 'SURVIVOR',
      };
    });
  } else {
    // Pull BOTH live surviving Solana pools AND real collapsed/dying Solana pools retained by CoinGecko!
    const [survivorsRes, collapsedRes] = await Promise.all([
      cg.getMegafilterPools(
        {
          reserve_in_usd_min: 100_000,
          pool_created_hour_min: 168,
          sort: 'h24_volume_usd_desc',
          page: 1,
        },
        { ttlMs: 45_000, provenance }
      ),
      cg.getMegafilterPools(
        {
          reserve_in_usd_min: 600,
          reserve_in_usd_max: 12_000,
          pool_created_hour_min: 48,
          sort: 'h24_price_change_percentage_asc',
          page: 1,
        },
        { ttlMs: 45_000, provenance }
      ),
    ]);

    const parsePool = (p, cohort) => {
      const a = p.attributes || {};
      return {
        poolAddress: a.address || '',
        name: a.name || 'Solana Pool',
        dexId: p?.relationships?.dex?.data?.id || 'solana-dex',
        baseTokenMint: extractMint(p),
        reserveUsd: Math.round(num(a.reserve_in_usd, 0)),
        volume24hUsd: Math.round(num(a.volume_usd?.h24, 0)),
        priceChange24hPct: round(num(a.price_change_percentage?.h24, 0), 2),
        cohort,
      };
    };

    const seen = new Set();
    const pickUnique = (arr, cohort, count) => {
      const out = [];
      for (const item of arr || []) {
        const parsed = parsePool(item, cohort);
        if (!parsed.poolAddress || seen.has(parsed.poolAddress)) continue;
        // Skip stablecoin-only pairs so strategies test volatile Solana trading assets
        if (/^(USDC|USDT)\s*\/\s*(USDC|USDT)/i.test(parsed.name)) continue;
        seen.add(parsed.poolAddress);
        out.push(parsed);
        if (out.length >= count) break;
      }
      return out;
    };

    const survivors = pickUnique(survivorsRes.data?.data, 'SURVIVOR', 4);
    const collapsed = pickUnique(collapsedRes.data?.data, 'COLLAPSED_OR_THIN', 3);
    selectedPools = [...survivors, ...collapsed];
  }

  // Fetch true historical hourly OHLCV for every pool (both survivors and collapsed pools)
  const ohlcvSettled = await Promise.allSettled(
    selectedPools.map((pool) =>
      cg.getPoolOhlcv(pool.poolAddress, {
        timeframe: 'hour',
        aggregate: 1,
        limit: 120,
        ttlMs: 30_000,
        provenance,
      })
    )
  );

  const poolResults = selectedPools.map((pool, idx) => {
    const res = ohlcvSettled[idx];
    const rawList =
      res.status === 'fulfilled' ? res.value?.data?.data?.attributes?.ohlcv_list || [] : [];
    const ascCandles = rawList.slice().reverse();
    return simulatePoolStrategy(pool, ascCandles, cfg);
  });

  const allTrades = poolResults
    .flatMap((p) => p.trades)
    .sort((a, b) => Date.parse(a.exitTime) - Date.parse(b.exitTime));

  const survivorPools = poolResults.filter((p) => p.cohort === 'SURVIVOR');
  const collapsedPools = poolResults.filter((p) => p.cohort !== 'SURVIVOR');

  const sum = (arr, key) => arr.reduce((acc, x) => acc + num(x[key], 0), 0);

  const naiveSurvivorsNetUsd = round(sum(survivorPools, 'netPnlUsd'), 2);
  const naiveSurvivorsGrossUsd = round(sum(survivorPools, 'grossPnlUsd'), 2);
  const trueGrossPnlUsd = round(sum(poolResults, 'grossPnlUsd'), 2);
  const trueNetPnlUsd = round(sum(poolResults, 'netPnlUsd'), 2);
  const totalFeesUsd = round(sum(poolResults, 'feesPaidUsd'), 2);
  const totalSlippageUsd = round(sum(poolResults, 'slippagePaidUsd'), 2);
  const collapsedDragUsd = round(sum(collapsedPools, 'netPnlUsd'), 2);
  const survivorshipIllusionUsd = round(naiveSurvivorsNetUsd - trueNetPnlUsd, 2);

  // Build transparent step-by-step equity curves (Gross vs Net vs Survivors-Only)
  const startingCapital = cfg.positionUsd * Math.max(1, poolResults.length);
  let cumGross = startingCapital;
  let cumNet = startingCapital;
  let cumSurvivorsOnly = startingCapital;
  const equityCurve = [
    {
      step: 0,
      label: 'Start',
      grossUsd: round(startingCapital, 2),
      netUsd: round(startingCapital, 2),
      survivorsOnlyUsd: round(startingCapital, 2),
    },
  ];
  allTrades.forEach((tr, idx) => {
    const grossDelta = tr.netPnlUsd + tr.feesUsd + tr.slippageUsd;
    cumGross += grossDelta;
    cumNet += tr.netPnlUsd;
    if (tr.cohort === 'SURVIVOR') cumSurvivorsOnly += tr.netPnlUsd;
    equityCurve.push({
      step: idx + 1,
      label: tr.poolName.slice(0, 14),
      grossUsd: round(cumGross, 2),
      netUsd: round(cumNet, 2),
      survivorsOnlyUsd: round(cumSurvivorsOnly, 2),
    });
  });

  const wins = allTrades.filter((t) => t.netPnlUsd > 0).length;
  const efuaBenchmarks = await efuaBenchmarksPromise;
  const provEnvelope = provenance.toEnvelope();

  const leadMint = poolResults[0]?.baseTokenMint || null;
  const siblingLinks = buildSiblingLinks({
    mint: leadMint,
    source: 'oja',
    brief: {
      title: `Oja Survivorship-Free Backtest (${cfg.strategy})`,
      verdict: trueNetPnlUsd >= 0 ? 'NET_POSITIVE' : 'NET_NEGATIVE',
      headline: `True Net PnL $${trueNetPnlUsd} vs Survivors-Only $${naiveSurvivorsNetUsd} across ${poolResults.length} Solana pools (Fees $${totalFeesUsd}, Slippage $${totalSlippageUsd}).`,
      stats: [
        { label: 'True Net PnL', value: `${trueNetPnlUsd >= 0 ? '+' : ''}$${trueNetPnlUsd}` },
        { label: 'Survivors-Only', value: `${naiveSurvivorsNetUsd >= 0 ? '+' : ''}$${naiveSurvivorsNetUsd}` },
        { label: 'Fee + Slip Drag', value: `$${round(totalFeesUsd + totalSlippageUsd, 2)}` },
        { label: 'Pools Tested', value: `${survivorPools.length} live / ${collapsedPools.length} thin` },
      ],
    },
  });

  return {
    generatedAt: new Date().toISOString(),
    config: cfg,
    efuaBenchmarks,
    summary: {
      startingCapitalUsd: round(startingCapital, 2),
      poolsTested: poolResults.length,
      survivorPoolsCount: survivorPools.length,
      collapsedPoolsCount: collapsedPools.length,
      skippedByFilterCount: poolResults.filter((p) => p.skippedByLiquidityFilter).length,
      totalTrades: allTrades.length,
      winRatePct: allTrades.length ? round((wins / allTrades.length) * 100, 1) : 0,
      naiveSurvivorsGrossUsd,
      naiveSurvivorsNetUsd,
      trueGrossPnlUsd,
      trueNetPnlUsd,
      trueNetReturnPct: round((trueNetPnlUsd / startingCapital) * 100, 2),
      totalFeesUsd,
      totalSlippageUsd,
      collapsedDragUsd,
      survivorshipIllusionUsd,
    },
    equityCurve,
    pools: poolResults,
    trades: allTrades.slice(-30).reverse(),
    siblingLinks,
    computedDisclaimer: getComputedFieldDisclaimer('Oja'),
    provenance: provEnvelope,
  };
}
