import React, { useEffect, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  CheckCircle2,
  ExternalLink,
  Film,
  Lock,
  Play,
  Shield,
  Sliders,
} from 'lucide-react';
import { ojaApi } from '../lib/api.js';
import { shortAddress, signAndSendBase64DevnetTx } from '../lib/wallet.js';
import { LivePulseBar } from './LivePulseBar.jsx';
import { ProvenanceDrawer } from './CoinGeckoAttribution.jsx';

function EquityChart({ curve = [] }) {
  if (!curve || curve.length < 2) return null;
  const w = 680;
  const h = 210;
  const padX = 48;
  const padY = 20;

  const allVals = curve.flatMap((p) => [p.grossUsd, p.netUsd, p.survivorsOnlyUsd]);
  const minVal = Math.min(...allVals);
  const maxVal = Math.max(...allVals);
  const span = Math.max(10, maxVal - minVal);

  const toX = (idx) => padX + (idx / Math.max(1, curve.length - 1)) * (w - padX * 2);
  const toY = (val) => h - padY - ((val - minVal) / span) * (h - padY * 2);

  const buildPath = (key) =>
    curve.map((pt, idx) => `${idx === 0 ? 'M' : 'L'} ${toX(idx).toFixed(1)} ${toY(pt[key]).toFixed(1)}`).join(' ');

  return (
    <div className="w-full overflow-x-auto">
      <svg viewBox={`0 0 ${w} ${h}`} className="h-52 w-full min-w-[420px]">
        {[0, 0.5, 1].map((frac) => {
          const val = minVal + span * (1 - frac);
          const y = padY + frac * (h - padY * 2);
          return (
            <g key={frac}>
              <line x1={padX} y1={y} x2={w - padX} y2={y} stroke="#E4E0F2" strokeDasharray="3 3" />
              <text x={4} y={y + 4} fill="#534D70" fontSize="10" fontFamily="JetBrains Mono, monospace">
                ${Math.round(val).toLocaleString()}
              </text>
            </g>
          );
        })}
        <path d={buildPath('survivorsOnlyUsd')} fill="none" stroke="#94A3B8" strokeWidth="2" strokeDasharray="5 4" />
        <path d={buildPath('grossUsd')} fill="none" stroke="#7C3AED" strokeWidth="2" opacity="0.7" />
        <path d={buildPath('netUsd')} fill="none" stroke="#4F46E5" strokeWidth="3" />
      </svg>
      <div className="mt-2 flex flex-wrap items-center gap-4 font-mono text-[11px] text-[#534D70]">
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-full bg-[#4F46E5]" />
          True Survivorship-Free Net Equity (After Fees &amp; Slippage)
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-full bg-[#7C3AED]" />
          Gross Equity (Before Costs)
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-full bg-[#94A3B8]" />
          Naive Survivors-Only (Hides Collapsed Pools)
        </span>
      </div>
    </div>
  );
}

export function BacktestView({
  strategies = [],
  initialStrategy = 'momentum_breakout',
  initialMint = '',
  wallet,
  onConnectWallet,
  onSyncRoute,
}) {
  const [strategy, setStrategy] = useState(initialStrategy || 'momentum_breakout');
  const [positionUsd, setPositionUsd] = useState(1000);
  const [dexFeeBps, setDexFeeBps] = useState(30);
  const [baseSlippageBps, setBaseSlippageBps] = useState(25);
  const [takeProfitPct, setTakeProfitPct] = useState(14);
  const [stopLossPct, setStopLossPct] = useState(7);
  const [minLiquidityUsd, setMinLiquidityUsd] = useState(25000);
  const [customMint, setCustomMint] = useState(initialMint || '');

  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const [attesting, setAttesting] = useState(false);
  const [attestError, setAttestError] = useState('');
  const [attestReceipt, setAttestReceipt] = useState(null);

  const runSimulation = async (overrides = {}) => {
    setLoading(true);
    setError('');
    setAttestReceipt(null);
    setAttestError('');
    const payload = {
      strategy: overrides.strategy ?? strategy,
      positionUsd: Number(overrides.positionUsd ?? positionUsd),
      dexFeeBps: Number(overrides.dexFeeBps ?? dexFeeBps),
      baseSlippageBps: Number(overrides.baseSlippageBps ?? baseSlippageBps),
      takeProfitPct: Number(overrides.takeProfitPct ?? takeProfitPct),
      stopLossPct: Number(overrides.stopLossPct ?? stopLossPct),
      minLiquidityUsd: Number(overrides.minLiquidityUsd ?? minLiquidityUsd),
      customMint: (overrides.customMint ?? customMint).trim(),
    };
    onSyncRoute?.({ strategy: payload.strategy, mint: payload.customMint });
    try {
      const res = await ojaApi.runBacktest(payload);
      setData(res);
    } catch (err) {
      setError(err.message || 'Failed to run survivorship-free backtest.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    runSimulation({ strategy: initialStrategy || 'momentum_breakout', customMint: initialMint || '' });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleAnchorBacktest = async () => {
    if (!data?.summary) return;
    setAttestError('');
    setAttesting(true);
    try {
      let activeWallet = wallet;
      if (!activeWallet?.address) activeWallet = await onConnectWallet();
      if (!activeWallet?.address) throw new Error('Connect Phantom, Solflare, or Backpack (Devnet) first.');

      const prepared = await ojaApi.prepareMemoProof({
        signerAddress: activeWallet.address,
        reportType: 'BACKTEST',
        summaryCode: data.config.strategy.slice(0, 18),
        netMetric: `${data.summary.trueNetPnlUsd >= 0 ? '+' : ''}$${data.summary.trueNetPnlUsd}`,
        callsCount: data.provenance?.totalCalls || 0,
      });

      const signature = await signAndSendBase64DevnetTx(prepared.transactionBase64, activeWallet.provider);
      const confirmed = await ojaApi.confirmMemoProof({
        signature,
        memoText: prepared.memoText,
        signerAddress: activeWallet.address,
      });
      setAttestReceipt(confirmed);
    } catch (err) {
      setAttestError(err.message || 'Failed to anchor backtest proof on Solana Devnet.');
    } finally {
      setAttesting(false);
    }
  };

  const s = data?.summary;

  return (
    <div className="space-y-6">
      {/* Intro & Guided Strategy Controls */}
      <section className="desk-card rounded-2xl p-4 sm:p-6">
        <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[#E4E0F2] pb-4">
          <div className="max-w-3xl">
            <div className="inline-flex items-center gap-2 font-mono text-[11px] font-bold uppercase tracking-wider text-[#4F46E5]">
              <span>SURVIVORSHIP-FREE SOLANA DEX BACKTESTER</span>
            </div>
            <h1 className="mt-1 font-display text-2xl font-bold tracking-tight text-[#151226] sm:text-3xl">
              Test Solana Trading Rules Against Surviving AND Collapsed Pools
            </h1>
            <p className="mt-1 text-xs leading-relaxed text-[#534D70]">
              Most backtesters hide rugged or dead pools and ignore AMM slippage. Oja pulls real hourly CoinGecko OHLCV
              across live survivors plus collapsed Solana pools, deducting explicit DEX fees and liquidity-depth slippage
              on every trade.
            </p>
          </div>
          <LivePulseBar isSyncing={loading} />
        </div>

        {/* Strategy Cards */}
        <div className="mt-4 grid grid-cols-1 gap-2.5 md:grid-cols-3">
          {(strategies.length
            ? strategies
            : [
                { id: 'momentum_breakout', label: 'Momentum Breakout', description: '6h high breakout with volume confirmation' },
                { id: 'mean_reversion_dip', label: 'Mean Reversion Dip', description: '4%+ pullback below 8h average' },
                { id: 'liquidity_guarded_trend', label: 'Liquidity-Guarded Trend', description: 'Skips pools below liquidity floor' },
              ]
          ).map((st) => {
            const active = strategy === st.id;
            return (
              <button
                key={st.id}
                type="button"
                onClick={() => {
                  setStrategy(st.id);
                  runSimulation({ strategy: st.id });
                }}
                className={`rounded-xl border p-3.5 text-left transition cursor-pointer ${
                  active
                    ? 'border-[#4F46E5] bg-[#EEF2FF] ring-1 ring-[#4F46E5]/20'
                    : 'border-[#E4E0F2] bg-[#F7F6FB] hover:border-[#4F46E5] hover:bg-white'
                }`}
              >
                <div className="flex items-center justify-between">
                  <span className="font-display text-xs font-bold text-[#151226]">{st.label}</span>
                  {active && (
                    <span className="rounded bg-[#4F46E5] px-1.5 py-0.5 font-mono text-[9px] font-bold text-white">
                      ACTIVE
                    </span>
                  )}
                </div>
                <p className="mt-1 text-[11px] leading-snug text-[#534D70]">{st.description}</p>
              </button>
            );
          })}
        </div>

        {/* Explicit Risk, Fee & Slippage Inputs */}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            runSimulation();
          }}
          className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6"
        >
          <div>
            <label className="block font-mono text-[10px] font-bold uppercase text-[#534D70]">Position ($)</label>
            <input
              type="number"
              min="100"
              max="100000"
              step="100"
              value={positionUsd}
              onChange={(e) => setPositionUsd(e.target.value)}
              className="mt-1 w-full rounded-xl border border-[#D8D3EB] bg-[#F7F6FB] px-3 py-2 font-mono text-xs font-bold text-[#151226] focus:border-[#4F46E5] focus:bg-white focus:outline-none"
            />
          </div>
          <div>
            <label className="block font-mono text-[10px] font-bold uppercase text-[#534D70]">DEX Fee (bps)</label>
            <input
              type="number"
              min="0"
              max="200"
              value={dexFeeBps}
              onChange={(e) => setDexFeeBps(e.target.value)}
              className="mt-1 w-full rounded-xl border border-[#D8D3EB] bg-[#F7F6FB] px-3 py-2 font-mono text-xs font-bold text-[#151226] focus:border-[#4F46E5] focus:bg-white focus:outline-none"
            />
          </div>
          <div>
            <label className="block font-mono text-[10px] font-bold uppercase text-[#534D70]">Base Slippage (bps)</label>
            <input
              type="number"
              min="0"
              max="500"
              value={baseSlippageBps}
              onChange={(e) => setBaseSlippageBps(e.target.value)}
              className="mt-1 w-full rounded-xl border border-[#D8D3EB] bg-[#F7F6FB] px-3 py-2 font-mono text-xs font-bold text-[#151226] focus:border-[#4F46E5] focus:bg-white focus:outline-none"
            />
          </div>
          <div>
            <label className="block font-mono text-[10px] font-bold uppercase text-[#534D70]">Take Profit (%)</label>
            <input
              type="number"
              min="2"
              max="200"
              value={takeProfitPct}
              onChange={(e) => setTakeProfitPct(e.target.value)}
              className="mt-1 w-full rounded-xl border border-[#D8D3EB] bg-[#F7F6FB] px-3 py-2 font-mono text-xs font-bold text-[#151226] focus:border-[#4F46E5] focus:bg-white focus:outline-none"
            />
          </div>
          <div>
            <label className="block font-mono text-[10px] font-bold uppercase text-[#534D70]">Stop Loss (%)</label>
            <input
              type="number"
              min="1"
              max="80"
              value={stopLossPct}
              onChange={(e) => setStopLossPct(e.target.value)}
              className="mt-1 w-full rounded-xl border border-[#D8D3EB] bg-[#F7F6FB] px-3 py-2 font-mono text-xs font-bold text-[#151226] focus:border-[#4F46E5] focus:bg-white focus:outline-none"
            />
          </div>
          <div>
            <label className="block font-mono text-[10px] font-bold uppercase text-[#534D70]">Min Pool Liq ($)</label>
            <input
              type="number"
              min="0"
              max="10000000"
              step="5000"
              value={minLiquidityUsd}
              onChange={(e) => setMinLiquidityUsd(e.target.value)}
              className="mt-1 w-full rounded-xl border border-[#D8D3EB] bg-[#F7F6FB] px-3 py-2 font-mono text-xs font-bold text-[#151226] focus:border-[#4F46E5] focus:bg-white focus:outline-none"
            />
          </div>

          <div className="col-span-2 flex flex-col gap-2 sm:col-span-3 sm:flex-row lg:col-span-6">
            <input
              type="text"
              value={customMint}
              onChange={(e) => setCustomMint(e.target.value)}
              placeholder="Optional: paste a single Solana token mint (leave blank to run live Survivor + Collapsed multi-pool cohort)"
              className="flex-1 rounded-xl border border-[#D8D3EB] bg-[#F7F6FB] px-3.5 py-2.5 font-mono text-xs text-[#151226] placeholder:text-[#787196] focus:border-[#4F46E5] focus:bg-white focus:outline-none"
            />
            <button
              type="submit"
              disabled={loading}
              className="inline-flex shrink-0 items-center justify-center gap-1.5 rounded-xl bg-[#4F46E5] px-5 py-2.5 text-xs font-bold text-white shadow-xs transition hover:bg-[#4338CA] disabled:opacity-50 cursor-pointer"
            >
              <Play className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
              {loading ? 'Running CoinGecko OHLCV Backtest...' : 'Run Backtest'}
            </button>
          </div>
        </form>

        {data?.efuaBenchmarks && (
          <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#E4E0F2] bg-[#F7F6FB] px-3.5 py-2 text-[11px] text-[#534D70]">
            <span>
              <strong className="text-[#151226]">Efua Empirical Calibration:</strong> Recommended minimum liquidity floor
              is{' '}
              <strong className="font-mono text-[#4F46E5]">
                ${Number(data.efuaBenchmarks.recommendedMinLiquidityUsd || 25000).toLocaleString()}
              </strong>
              {data.efuaBenchmarks.avg7dLiquiditySurvivalPct != null &&
                ` (Live 7d Solana pool survival: ${data.efuaBenchmarks.avg7dLiquiditySurvivalPct}%)`}
              .
            </span>
            <button
              type="button"
              onClick={() => {
                const floor = data.efuaBenchmarks.recommendedMinLiquidityUsd || 25000;
                setMinLiquidityUsd(floor);
                setStrategy('liquidity_guarded_trend');
                runSimulation({ strategy: 'liquidity_guarded_trend', minLiquidityUsd: floor });
              }}
              className="inline-flex items-center gap-1 font-mono font-bold text-[#4F46E5] hover:underline cursor-pointer"
            >
              <Sliders className="h-3 w-3" /> Apply Efua Floor
            </button>
          </div>
        )}
      </section>

      {error && (
        <div className="rounded-xl border border-rose-200 bg-rose-50 p-4 text-xs font-semibold text-rose-700">
          {error}
        </div>
      )}

      {s && (
        <>
          {/* Headline Reality Check Cards */}
          <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 lg:grid-cols-4">
            <div className="desk-card rounded-2xl p-4">
              <div className="font-mono text-[10px] font-bold uppercase text-[#534D70]">
                True Net PnL (All Pools + Costs)
              </div>
              <div
                className={`mt-1 font-mono text-2xl font-extrabold tabular-nums ${
                  s.trueNetPnlUsd >= 0 ? 'text-[#059669]' : 'text-[#E11D48]'
                }`}
              >
                {s.trueNetPnlUsd >= 0 ? '+' : ''}${s.trueNetPnlUsd.toLocaleString()}
              </div>
              <div className="mt-1 font-mono text-[11px] text-[#534D70]">
                {s.trueNetReturnPct >= 0 ? '+' : ''}
                {s.trueNetReturnPct}% on ${s.startingCapitalUsd.toLocaleString()} capital · {s.winRatePct}% win rate
              </div>
            </div>

            <div className="desk-card rounded-2xl p-4">
              <div className="font-mono text-[10px] font-bold uppercase text-[#534D70]">
                Naive Survivors-Only Net PnL
              </div>
              <div className="mt-1 font-mono text-2xl font-extrabold text-[#151226] tabular-nums">
                {s.naiveSurvivorsNetUsd >= 0 ? '+' : ''}${s.naiveSurvivorsNetUsd.toLocaleString()}
              </div>
              <div className="mt-1 font-mono text-[11px] text-amber-700">
                Survivorship gap: {s.survivorshipIllusionUsd >= 0 ? '+' : ''}${s.survivorshipIllusionUsd.toLocaleString()}
              </div>
            </div>

            <div className="desk-card rounded-2xl p-4">
              <div className="font-mono text-[10px] font-bold uppercase text-[#534D70]">
                Explicit Fee + Slippage Drag
              </div>
              <div className="mt-1 font-mono text-2xl font-extrabold text-[#E11D48] tabular-nums">
                -${(s.totalFeesUsd + s.totalSlippageUsd).toFixed(2)}
              </div>
              <div className="mt-1 font-mono text-[11px] text-[#534D70]">
                Fees ${s.totalFeesUsd.toFixed(2)} · AMM Slip ${s.totalSlippageUsd.toFixed(2)}
              </div>
            </div>

            <div className="desk-card rounded-2xl p-4">
              <div className="font-mono text-[10px] font-bold uppercase text-[#534D70]">
                Cohort Composition (Real OHLCV)
              </div>
              <div className="mt-1 font-mono text-2xl font-extrabold text-[#4F46E5] tabular-nums">
                {s.survivorPoolsCount} Live / {s.collapsedPoolsCount} Thin
              </div>
              <div className="mt-1 font-mono text-[11px] text-[#534D70]">
                {s.totalTrades} simulated fills · {s.skippedByFilterCount} pools skipped by floor
              </div>
            </div>
          </div>

          {/* Equity Curve + Ecosystem Actions + Devnet Proof */}
          <section className="desk-card rounded-2xl p-4 sm:p-6">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-3 border-b border-[#E4E0F2] pb-3">
              <div>
                <h2 className="font-display text-lg font-bold text-[#151226]">
                  Equity Curve: True Net vs. Gross vs. Naive Survivors-Only
                </h2>
                <p className="text-xs text-[#534D70]">
                  Every step applies real CoinGecko hourly OHLCV candles, {data.config.dexFeeBps} bps/leg DEX fee, and
                  reserve-weighted slippage.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {data.siblingLinks?.efuaBroadcast && (
                  <a
                    href={data.siblingLinks.efuaBroadcast}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1.5 rounded-xl border border-[#E4E0F2] bg-[#F7F6FB] px-3 py-2 text-xs font-semibold text-[#151226] hover:border-[#4F46E5]"
                  >
                    <Film className="h-3.5 w-3.5 text-[#C2410C]" />
                    Broadcast in Efua
                    <ExternalLink className="h-3 w-3" />
                  </a>
                )}
                <button
                  type="button"
                  disabled={attesting}
                  onClick={wallet?.address ? handleAnchorBacktest : onConnectWallet}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-[#4F46E5]/35 bg-[#EEF2FF] px-3.5 py-2 text-xs font-bold text-[#4338CA] transition hover:bg-[#4F46E5] hover:text-white disabled:opacity-50 cursor-pointer"
                >
                  <Lock className="h-3.5 w-3.5" />
                  {attesting
                    ? 'Signing Devnet Memo...'
                    : wallet?.address
                      ? 'Anchor Backtest Proof (Devnet)'
                      : 'Connect Wallet to Anchor Proof'}
                </button>
              </div>
            </div>

            <EquityChart curve={data.equityCurve} />

            {attestError && (
              <div className="mt-3 rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs font-medium text-amber-800">
                {attestError}
              </div>
            )}

            {attestReceipt && (
              <div className="mt-4 rounded-2xl border border-emerald-200 bg-[#F7F6FB] p-4 text-xs space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 font-display text-sm font-bold text-[#151226]">
                    <CheckCircle2 className="h-4 w-4 text-[#059669]" />
                    What Just Happened On-Chain (Solana Devnet Proof)
                  </span>
                  <span className="rounded-full bg-emerald-100 px-2.5 py-0.5 font-mono text-[10px] font-bold text-emerald-800">
                    0 SOL MOVED · {attestReceipt.confirmationStatus || 'CONFIRMED'}
                  </span>
                </div>
                <p className="text-[#534D70]">
                  Zero funds left your wallet. You signed a permanent <strong>Solana SPL Memo</strong> recording this
                  survivorship-free backtest result on Devnet so anyone can verify the timestamped audit trail.
                </p>
                <code className="block break-all rounded-lg border border-[#E4E0F2] bg-white px-3 py-1.5 font-mono text-[11px] text-[#151226]">
                  {attestReceipt.memoText}
                </code>
                <div className="flex flex-wrap gap-2">
                  <a
                    href={attestReceipt.explorerUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 rounded-lg bg-[#4F46E5] px-3 py-1.5 font-mono text-[11px] font-semibold text-white hover:bg-[#4338CA]"
                  >
                    View on Solscan <ExternalLink className="h-3 w-3" />
                  </a>
                  <a
                    href={attestReceipt.solanaExplorerUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 rounded-lg border border-[#D8D3EB] bg-white px-3 py-1.5 font-mono text-[11px] font-semibold text-[#151226] hover:border-[#4F46E5]"
                  >
                    Solana Explorer <ExternalLink className="h-3 w-3" />
                  </a>
                </div>
              </div>
            )}
          </section>

          {/* Pool Cohort Breakdown Table */}
          <section className="desk-card rounded-2xl p-4 sm:p-6">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2 border-b border-[#E4E0F2] pb-3">
              <h3 className="font-display text-base font-bold text-[#151226]">
                Pool-by-Pool Breakdown (Survivors &amp; Collapsed/Thin Pools)
              </h3>
              <span className="font-mono text-[11px] text-[#534D70]">
                Click Nchedo to audit any token&apos;s security before trading
              </span>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[680px] text-left text-xs">
                <thead>
                  <tr className="border-b border-[#E4E0F2] font-mono text-[10px] uppercase text-[#534D70]">
                    <th className="py-2 pr-3">Pool / Venue</th>
                    <th className="py-2 pr-3">Cohort</th>
                    <th className="py-2 pr-3 text-right">Reserve</th>
                    <th className="py-2 pr-3 text-right">Est. Slippage</th>
                    <th className="py-2 pr-3 text-right">Pool Max DD</th>
                    <th className="py-2 pr-3 text-right">Net PnL</th>
                    <th className="py-2 text-right">Audit</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#F0EDF8]">
                  {(data.pools || []).map((p) => (
                    <tr key={p.poolAddress} className="hover:bg-[#F7F6FB]">
                      <td className="py-2.5 pr-3">
                        <div className="font-bold text-[#151226]">{p.name}</div>
                        <div className="font-mono text-[10px] text-[#534D70]">
                          {p.dexId} · {p.candleCount}h candles
                        </div>
                      </td>
                      <td className="py-2.5 pr-3">
                        <span
                          className={`inline-flex items-center gap-1 rounded-md px-2 py-0.5 font-mono text-[10px] font-bold ${
                            p.cohort === 'SURVIVOR'
                              ? 'bg-emerald-50 text-emerald-700'
                              : 'bg-rose-50 text-rose-700'
                          }`}
                        >
                          {p.cohort === 'SURVIVOR' ? 'SURVIVOR' : 'THIN / COLLAPSED'}
                        </span>
                      </td>
                      <td className="py-2.5 pr-3 text-right font-mono tabular-nums text-[#151226]">
                        ${p.reserveUsd.toLocaleString()}
                      </td>
                      <td className="py-2.5 pr-3 text-right font-mono tabular-nums text-[#534D70]">
                        {p.skippedByLiquidityFilter ? 'Skipped' : `${p.effectiveSlippageBps} bps`}
                      </td>
                      <td className="py-2.5 pr-3 text-right font-mono tabular-nums text-rose-700">
                        -{p.poolDrawdownPct}%
                      </td>
                      <td
                        className={`py-2.5 pr-3 text-right font-mono font-bold tabular-nums ${
                          p.skippedByLiquidityFilter
                            ? 'text-[#534D70]'
                            : p.netPnlUsd >= 0
                              ? 'text-[#059669]'
                              : 'text-[#E11D48]'
                        }`}
                      >
                        {p.skippedByLiquidityFilter
                          ? '$0 (Protected)'
                          : `${p.netPnlUsd >= 0 ? '+' : ''}$${p.netPnlUsd.toFixed(2)}`}
                      </td>
                      <td className="py-2.5 text-right">
                        {p.baseTokenMint && (
                          <a
                            href={`https://nchedo-solana-agent.onrender.com/firewall?out=${encodeURIComponent(p.baseTokenMint)}&from=oja`}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex items-center gap-1 rounded-lg border border-[#E4E0F2] bg-white px-2.5 py-1 font-mono text-[10px] font-semibold text-[#4F46E5] hover:border-[#4F46E5]"
                          >
                            <Shield className="h-3 w-3" />
                            Nchedo
                          </a>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>

          {/* Transparent Trade-by-Trade Log */}
          {data.trades?.length > 0 && (
            <section className="desk-card rounded-2xl p-4 sm:p-6">
              <h3 className="mb-3 border-b border-[#E4E0F2] pb-2.5 font-display text-base font-bold text-[#151226]">
                Simulated Execution Ledger ({data.trades.length} Recent Fills)
              </h3>
              <div className="overflow-x-auto">
                <table className="w-full min-w-[660px] text-left text-xs">
                  <thead>
                    <tr className="border-b border-[#E4E0F2] font-mono text-[10px] uppercase text-[#534D70]">
                      <th className="py-2 pr-3">Pool</th>
                      <th className="py-2 pr-3">Exit Rule</th>
                      <th className="py-2 pr-3 text-right">Gross %</th>
                      <th className="py-2 pr-3 text-right">Fee + Slip</th>
                      <th className="py-2 text-right">Net PnL</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#F0EDF8] font-mono text-[11px] tabular-nums">
                    {data.trades.slice(0, 15).map((t, idx) => (
                      <tr key={`${t.poolAddress}-${idx}`} className="hover:bg-[#F7F6FB]">
                        <td className="py-2 pr-3 font-sans font-semibold text-[#151226]">
                          {t.poolName}
                          <span className="ml-2 font-mono text-[10px] text-[#534D70]">
                            ({shortAddress(t.poolAddress)})
                          </span>
                        </td>
                        <td className="py-2 pr-3 text-[#534D70]">{t.exitReason}</td>
                        <td className="py-2 pr-3 text-right text-[#534D70]">
                          {t.grossReturnPct >= 0 ? '+' : ''}
                          {t.grossReturnPct}%
                        </td>
                        <td className="py-2 pr-3 text-right text-amber-700">
                          -${(t.feesUsd + t.slippageUsd).toFixed(2)} ({t.effectiveSlippageBps} bps)
                        </td>
                        <td
                          className={`py-2 text-right font-bold ${
                            t.netPnlUsd >= 0 ? 'text-[#059669]' : 'text-[#E11D48]'
                          }`}
                        >
                          {t.netPnlUsd >= 0 ? '+' : ''}${t.netPnlUsd.toFixed(2)} ({t.netReturnPct}%)
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          )}

          <ProvenanceDrawer provenance={data.provenance} />
        </>
      )}

      {loading && !data && (
        <div className="desk-card flex items-center justify-center gap-2.5 rounded-2xl p-12 text-xs font-medium text-[#534D70]">
          <Activity className="h-4 w-4 animate-spin text-[#4F46E5]" />
          Fetching live surviving &amp; collapsed Solana pool OHLCV from CoinGecko Pro API...
        </div>
      )}

      {!loading && !data && !error && (
        <div className="desk-card flex items-center gap-2 rounded-2xl p-6 text-xs text-[#534D70]">
          <AlertTriangle className="h-4 w-4 text-amber-600" />
          Select a strategy and click Run Backtest to evaluate live Solana pools.
        </div>
      )}
    </div>
  );
}
