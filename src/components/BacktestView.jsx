import React, { useEffect, useState } from 'react';
import {
  Activity,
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
  const padX = 52;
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
              <line x1={padX} y1={y} x2={w - padX} y2={y} stroke="#E5E2D9" strokeDasharray="2 3" />
              <text x={4} y={y + 4} fill="#57534E" fontSize="10" fontFamily="IBM Plex Mono, monospace">
                ${Math.round(val).toLocaleString()}
              </text>
            </g>
          );
        })}
        <path d={buildPath('survivorsOnlyUsd')} fill="none" stroke="#A8A29E" strokeWidth="2" strokeDasharray="5 4" />
        <path d={buildPath('grossUsd')} fill="none" stroke="#D97706" strokeWidth="2" opacity="0.85" />
        <path d={buildPath('netUsd')} fill="none" stroke="#18181B" strokeWidth="2.8" />
      </svg>
      <div className="mt-2 flex flex-wrap items-center gap-4 font-mono text-[11px] text-[#57534E]">
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 bg-[#18181B]" />
          True Survivorship-Free Net Equity (After Fees &amp; Slippage)
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 bg-[#D97706]" />
          Gross Equity (Before Costs)
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 bg-[#A8A29E]" />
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
  const strategyList = strategies.length
    ? strategies
    : [
        { id: 'momentum_breakout', label: 'Momentum Breakout', description: '6h high breakout with volume confirmation' },
        { id: 'mean_reversion_dip', label: 'Mean Reversion Dip', description: '4%+ pullback below 8h average' },
        { id: 'liquidity_guarded_trend', label: 'Liquidity-Guarded Trend', description: 'Skips pools below liquidity floor' },
      ];

  return (
    <div className="space-y-5">
      {/* Compact Desk Title Strip */}
      <div className="flex flex-wrap items-end justify-between gap-3 border-b border-[#D7D3C8] pb-3.5">
        <div>
          <div className="font-mono text-[10px] font-bold uppercase tracking-widest text-[#B45309]">
            DESK 01 · SURVIVORSHIP-FREE SOLANA STRATEGY BACKTESTER
          </div>
          <h1 className="mt-0.5 font-display text-2xl font-bold tracking-tight text-[#18181B] sm:text-3xl">
            Historical DEX Strategy Reality Check
          </h1>
        </div>
        <LivePulseBar isSyncing={loading} />
      </div>

      {/* Asymmetric Trading Desk Split: Left Strategy Ticket (4 cols) + Right Quant Terminal (8 cols) */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12 lg:items-start">
        {/* LEFT RAIL: Vertical Quantitative Parameter Ticket */}
        <aside className="desk-ledger rounded-lg p-4 sm:p-5 lg:sticky lg:top-20 lg:col-span-4 space-y-4">
          <div className="flex items-center justify-between border-b border-[#E5E2D9] pb-2.5">
            <span className="font-mono text-xs font-bold uppercase tracking-wider text-[#18181B]">
              Strategy Ticket
            </span>
            <span className="font-mono text-[10px] text-[#78716C]">REAL OHLCV + SLIPPAGE</span>
          </div>

          <div className="space-y-2">
            <label className="block font-mono text-[10px] font-bold uppercase text-[#57534E]">
              1. Execution Rule
            </label>
            {strategyList.map((st) => {
              const active = strategy === st.id;
              return (
                <button
                  key={st.id}
                  type="button"
                  onClick={() => {
                    setStrategy(st.id);
                    runSimulation({ strategy: st.id });
                  }}
                  className={`w-full rounded border px-3 py-2.5 text-left transition cursor-pointer ${
                    active
                      ? 'border-[#18181B] bg-[#18181B] text-[#FAF9F5]'
                      : 'border-[#E5E2D9] bg-[#FAF9F5] text-[#18181B] hover:border-[#18181B]'
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <span className="font-mono text-xs font-bold">{st.label}</span>
                    {active && <span className="h-2 w-2 rotate-45 bg-[#F59E0B]" />}
                  </div>
                  <p className={`mt-0.5 text-[11px] leading-snug ${active ? 'text-[#D6D3D1]' : 'text-[#57534E]'}`}>
                    {st.description}
                  </p>
                </button>
              );
            })}
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              runSimulation();
            }}
            className="space-y-3 border-t border-[#E5E2D9] pt-3"
          >
            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label className="block font-mono text-[10px] font-bold uppercase text-[#57534E]">Position ($)</label>
                <input
                  type="number"
                  min="100"
                  max="100000"
                  step="100"
                  value={positionUsd}
                  onChange={(e) => setPositionUsd(e.target.value)}
                  className="mt-1 w-full rounded border border-[#D7D3C8] bg-[#FAF9F5] px-2.5 py-1.5 font-mono text-xs font-bold text-[#18181B] focus:border-[#18181B] focus:bg-white focus:outline-none"
                />
              </div>
              <div>
                <label className="block font-mono text-[10px] font-bold uppercase text-[#57534E]">Min Pool Liq ($)</label>
                <input
                  type="number"
                  min="0"
                  max="10000000"
                  step="5000"
                  value={minLiquidityUsd}
                  onChange={(e) => setMinLiquidityUsd(e.target.value)}
                  className="mt-1 w-full rounded border border-[#D7D3C8] bg-[#FAF9F5] px-2.5 py-1.5 font-mono text-xs font-bold text-[#18181B] focus:border-[#18181B] focus:bg-white focus:outline-none"
                />
              </div>
              <div>
                <label className="block font-mono text-[10px] font-bold uppercase text-[#57534E]">DEX Fee (bps)</label>
                <input
                  type="number"
                  min="0"
                  max="200"
                  value={dexFeeBps}
                  onChange={(e) => setDexFeeBps(e.target.value)}
                  className="mt-1 w-full rounded border border-[#D7D3C8] bg-[#FAF9F5] px-2.5 py-1.5 font-mono text-xs font-bold text-[#18181B] focus:border-[#18181B] focus:bg-white focus:outline-none"
                />
              </div>
              <div>
                <label className="block font-mono text-[10px] font-bold uppercase text-[#57534E]">Base Slip (bps)</label>
                <input
                  type="number"
                  min="0"
                  max="500"
                  value={baseSlippageBps}
                  onChange={(e) => setBaseSlippageBps(e.target.value)}
                  className="mt-1 w-full rounded border border-[#D7D3C8] bg-[#FAF9F5] px-2.5 py-1.5 font-mono text-xs font-bold text-[#18181B] focus:border-[#18181B] focus:bg-white focus:outline-none"
                />
              </div>
              <div>
                <label className="block font-mono text-[10px] font-bold uppercase text-[#57534E]">Take Profit (%)</label>
                <input
                  type="number"
                  min="2"
                  max="200"
                  value={takeProfitPct}
                  onChange={(e) => setTakeProfitPct(e.target.value)}
                  className="mt-1 w-full rounded border border-[#D7D3C8] bg-[#FAF9F5] px-2.5 py-1.5 font-mono text-xs font-bold text-[#18181B] focus:border-[#18181B] focus:bg-white focus:outline-none"
                />
              </div>
              <div>
                <label className="block font-mono text-[10px] font-bold uppercase text-[#57534E]">Stop Loss (%)</label>
                <input
                  type="number"
                  min="1"
                  max="80"
                  value={stopLossPct}
                  onChange={(e) => setStopLossPct(e.target.value)}
                  className="mt-1 w-full rounded border border-[#D7D3C8] bg-[#FAF9F5] px-2.5 py-1.5 font-mono text-xs font-bold text-[#18181B] focus:border-[#18181B] focus:bg-white focus:outline-none"
                />
              </div>
            </div>

            <div>
              <label className="block font-mono text-[10px] font-bold uppercase text-[#57534E]">
                Optional Single Mint Override
              </label>
              <input
                type="text"
                value={customMint}
                onChange={(e) => setCustomMint(e.target.value)}
                placeholder="Leave blank for live Survivor + Collapsed cohort"
                className="mt-1 w-full rounded border border-[#D7D3C8] bg-[#FAF9F5] px-2.5 py-2 font-mono text-[11px] text-[#18181B] placeholder:text-[#A8A29E] focus:border-[#18181B] focus:bg-white focus:outline-none"
              />
            </div>

            <button
              type="submit"
              disabled={loading}
              className="flex w-full items-center justify-center gap-1.5 rounded bg-[#18181B] px-4 py-2.5 font-mono text-xs font-bold uppercase tracking-wide text-[#FAF9F5] transition hover:bg-[#27272A] disabled:opacity-50 cursor-pointer"
            >
              <Play className={`h-3.5 w-3.5 text-[#F59E0B] ${loading ? 'animate-spin' : ''}`} />
              {loading ? 'Running OHLCV Backtest...' : 'Run Survivorship-Free Test'}
            </button>
          </form>

          {data?.efuaBenchmarks && (
            <div className="rounded border border-[#D97706]/35 bg-[#FFFBEB] p-3 text-[11px] text-[#78350F]">
              <div className="font-mono text-[10px] font-bold uppercase text-[#B45309]">
                Efua Empirical Calibration
              </div>
              <p className="mt-1 leading-snug">
                Live recommended liquidity floor:{' '}
                <strong className="font-mono">
                  ${Number(data.efuaBenchmarks.recommendedMinLiquidityUsd || 25000).toLocaleString()}
                </strong>
                {data.efuaBenchmarks.avg7dLiquiditySurvivalPct != null &&
                  ` (${data.efuaBenchmarks.avg7dLiquiditySurvivalPct}% 7d survival)`}
                .
              </p>
              <button
                type="button"
                onClick={() => {
                  const floor = data.efuaBenchmarks.recommendedMinLiquidityUsd || 25000;
                  setMinLiquidityUsd(floor);
                  setStrategy('liquidity_guarded_trend');
                  runSimulation({ strategy: 'liquidity_guarded_trend', minLiquidityUsd: floor });
                }}
                className="mt-2 inline-flex items-center gap-1 font-mono text-[10px] font-bold uppercase text-[#18181B] underline cursor-pointer"
              >
                <Sliders className="h-3 w-3" /> Apply Efua Floor &amp; Re-Run
              </button>
            </div>
          )}
        </aside>

        {/* RIGHT CANVAS: Flush Hairline KPI Ledger + Equity Curve + Cohort Matrix */}
        <div className="space-y-5 lg:col-span-8">
          {error && (
            <div className="rounded border border-rose-300 bg-rose-50 p-4 text-xs font-semibold text-[#BE123C]">
              {error}
            </div>
          )}

          {loading && !data && (
            <div className="desk-card flex items-center justify-center gap-2.5 rounded-lg p-14 font-mono text-xs text-[#57534E]">
              <Activity className="h-4 w-4 animate-spin text-[#B45309]" />
              Fetching surviving &amp; collapsed Solana pool OHLCV from CoinGecko Pro API...
            </div>
          )}

          {s && (
            <>
              {/* Flush 4-Cell Swiss Ledger KPI Ribbon */}
              <div className="desk-ledger grid grid-cols-2 divide-y divide-[#E5E2D9] rounded-lg sm:grid-cols-4 sm:divide-x sm:divide-y-0">
                <div className="p-4">
                  <div className="font-mono text-[10px] font-bold uppercase text-[#78716C]">True Net PnL</div>
                  <div
                    className={`mt-1 font-mono text-xl font-bold tabular-nums ${
                      s.trueNetPnlUsd >= 0 ? 'text-[#047857]' : 'text-[#BE123C]'
                    }`}
                  >
                    {s.trueNetPnlUsd >= 0 ? '+' : ''}${s.trueNetPnlUsd.toLocaleString()}
                  </div>
                  <div className="mt-0.5 font-mono text-[10px] text-[#57534E]">
                    {s.trueNetReturnPct >= 0 ? '+' : ''}
                    {s.trueNetReturnPct}% · {s.winRatePct}% win
                  </div>
                </div>

                <div className="p-4">
                  <div className="font-mono text-[10px] font-bold uppercase text-[#78716C]">Survivors-Only PnL</div>
                  <div className="mt-1 font-mono text-xl font-bold text-[#18181B] tabular-nums">
                    {s.naiveSurvivorsNetUsd >= 0 ? '+' : ''}${s.naiveSurvivorsNetUsd.toLocaleString()}
                  </div>
                  <div className="mt-0.5 font-mono text-[10px] text-[#B45309]">
                    Illusion: {s.survivorshipIllusionUsd >= 0 ? '+' : ''}${s.survivorshipIllusionUsd.toLocaleString()}
                  </div>
                </div>

                <div className="p-4">
                  <div className="font-mono text-[10px] font-bold uppercase text-[#78716C]">Fees + AMM Slippage</div>
                  <div className="mt-1 font-mono text-xl font-bold text-[#BE123C] tabular-nums">
                    -${(s.totalFeesUsd + s.totalSlippageUsd).toFixed(2)}
                  </div>
                  <div className="mt-0.5 font-mono text-[10px] text-[#57534E]">
                    Fee ${s.totalFeesUsd.toFixed(0)} · Slip ${s.totalSlippageUsd.toFixed(0)}
                  </div>
                </div>

                <div className="p-4">
                  <div className="font-mono text-[10px] font-bold uppercase text-[#78716C]">Pools Sampled</div>
                  <div className="mt-1 font-mono text-xl font-bold text-[#18181B] tabular-nums">
                    {s.survivorPoolsCount} Live / {s.collapsedPoolsCount} Thin
                  </div>
                  <div className="mt-0.5 font-mono text-[10px] text-[#57534E]">
                    {s.totalTrades} fills · {s.skippedByFilterCount} filtered
                  </div>
                </div>
              </div>

              {/* Equity Curve Panel */}
              <section className="desk-card rounded-lg p-4 sm:p-5">
                <div className="mb-3 flex flex-wrap items-center justify-between gap-2 border-b border-[#E5E2D9] pb-3">
                  <div>
                    <h2 className="font-display text-base font-bold text-[#18181B]">
                      Equity Curve: True Net vs. Gross vs. Survivors-Only
                    </h2>
                    <p className="text-xs text-[#57534E]">
                      Explicit {data.config.dexFeeBps} bps/leg DEX fee + reserve-depth AMM slippage applied on every fill.
                    </p>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {data.siblingLinks?.efuaBroadcast && (
                      <a
                        href={data.siblingLinks.efuaBroadcast}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1.5 rounded border border-[#D7D3C8] bg-[#FAF9F5] px-3 py-1.5 font-mono text-[11px] font-semibold text-[#18181B] hover:border-[#18181B]"
                      >
                        <Film className="h-3.5 w-3.5 text-[#B45309]" />
                        Broadcast
                        <ExternalLink className="h-3 w-3" />
                      </a>
                    )}
                    <button
                      type="button"
                      disabled={attesting}
                      onClick={wallet?.address ? handleAnchorBacktest : onConnectWallet}
                      className="inline-flex items-center gap-1.5 rounded border border-[#18181B] bg-white px-3 py-1.5 font-mono text-[11px] font-semibold text-[#18181B] transition hover:bg-[#18181B] hover:text-white disabled:opacity-50 cursor-pointer"
                    >
                      <Lock className="h-3 w-3 text-[#D97706]" />
                      {attesting
                        ? 'Signing Memo...'
                        : wallet?.address
                          ? 'Anchor Proof (Devnet)'
                          : 'Connect to Anchor'}
                    </button>
                  </div>
                </div>

                <EquityChart curve={data.equityCurve} />

                {attestError && (
                  <div className="mt-3 rounded border border-amber-300 bg-[#FFFBEB] px-3.5 py-2 text-xs text-[#92400E]">
                    {attestError}
                  </div>
                )}

                {attestReceipt && (
                  <div className="mt-4 rounded border border-[#047857]/35 bg-[#FAF9F5] p-4 text-xs space-y-2">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-1.5 font-display text-sm font-bold text-[#18181B]">
                        <CheckCircle2 className="h-4 w-4 text-[#047857]" />
                        What Just Happened On-Chain (Solana Devnet Proof)
                      </span>
                      <span className="rounded bg-[#047857]/10 px-2 py-0.5 font-mono text-[10px] font-bold text-[#047857]">
                        0 SOL MOVED · {attestReceipt.confirmationStatus || 'CONFIRMED'}
                      </span>
                    </div>
                    <p className="text-[#57534E]">
                      Zero funds left your wallet. You signed a permanent <strong>Solana SPL Memo</strong> recording this
                      backtest result on Devnet so any auditor can independently verify the timestamped run.
                    </p>
                    <code className="block break-all rounded border border-[#D7D3C8] bg-white px-2.5 py-1.5 font-mono text-[11px] text-[#18181B]">
                      {attestReceipt.memoText}
                    </code>
                    <div className="flex flex-wrap gap-2">
                      <a
                        href={attestReceipt.explorerUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1 rounded bg-[#18181B] px-3 py-1.5 font-mono text-[11px] font-semibold text-white hover:bg-[#27272A]"
                      >
                        Solscan Devnet <ExternalLink className="h-3 w-3" />
                      </a>
                      <a
                        href={attestReceipt.solanaExplorerUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1 rounded border border-[#D7D3C8] bg-white px-3 py-1.5 font-mono text-[11px] font-semibold text-[#18181B] hover:border-[#18181B]"
                      >
                        Solana Explorer <ExternalLink className="h-3 w-3" />
                      </a>
                    </div>
                  </div>
                )}
              </section>

              {/* Cohort Breakdown Table */}
              <section className="desk-card rounded-lg p-4 sm:p-5">
                <div className="mb-3 flex flex-wrap items-center justify-between gap-2 border-b border-[#E5E2D9] pb-2.5">
                  <h3 className="font-display text-sm font-bold uppercase tracking-wide text-[#18181B]">
                    Pool Cohort Ledger (Survivors + Collapsed/Thin Pools)
                  </h3>
                  <span className="font-mono text-[10px] text-[#78716C]">LIVE COINGECKO HOURLY OHLCV</span>
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[620px] text-left text-xs">
                    <thead>
                      <tr className="border-b border-[#E5E2D9] font-mono text-[10px] uppercase text-[#78716C]">
                        <th className="py-2 pr-3">Pool / Venue</th>
                        <th className="py-2 pr-3">Cohort</th>
                        <th className="py-2 pr-3 text-right">Reserve</th>
                        <th className="py-2 pr-3 text-right">Est. Slip</th>
                        <th className="py-2 pr-3 text-right">Max DD</th>
                        <th className="py-2 pr-3 text-right">Net PnL</th>
                        <th className="py-2 text-right">Guard</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#F0EDE6]">
                      {(data.pools || []).map((p) => (
                        <tr key={p.poolAddress} className="hover:bg-[#FAF9F5]">
                          <td className="py-2 pr-3">
                            <div className="font-semibold text-[#18181B]">{p.name}</div>
                            <div className="font-mono text-[10px] text-[#78716C]">
                              {p.dexId} · {p.candleCount}h
                            </div>
                          </td>
                          <td className="py-2 pr-3">
                            <span
                              className={`inline-block rounded px-1.5 py-0.5 font-mono text-[10px] font-bold ${
                                p.cohort === 'SURVIVOR'
                                  ? 'bg-[#ECFDF5] text-[#047857]'
                                  : 'bg-[#FFF1F2] text-[#BE123C]'
                              }`}
                            >
                              {p.cohort === 'SURVIVOR' ? 'SURVIVOR' : 'THIN / DEAD'}
                            </span>
                          </td>
                          <td className="py-2 pr-3 text-right font-mono tabular-nums text-[#18181B]">
                            ${p.reserveUsd.toLocaleString()}
                          </td>
                          <td className="py-2 pr-3 text-right font-mono tabular-nums text-[#57534E]">
                            {p.skippedByLiquidityFilter ? 'Skipped' : `${p.effectiveSlippageBps} bps`}
                          </td>
                          <td className="py-2 pr-3 text-right font-mono tabular-nums text-[#BE123C]">
                            -{p.poolDrawdownPct}%
                          </td>
                          <td
                            className={`py-2 pr-3 text-right font-mono font-bold tabular-nums ${
                              p.skippedByLiquidityFilter
                                ? 'text-[#78716C]'
                                : p.netPnlUsd >= 0
                                  ? 'text-[#047857]'
                                  : 'text-[#BE123C]'
                            }`}
                          >
                            {p.skippedByLiquidityFilter
                              ? '$0 (Safe)'
                              : `${p.netPnlUsd >= 0 ? '+' : ''}$${p.netPnlUsd.toFixed(2)}`}
                          </td>
                          <td className="py-2 text-right">
                            {p.baseTokenMint && (
                              <a
                                href={`https://nchedo-solana-agent.onrender.com/firewall?out=${encodeURIComponent(p.baseTokenMint)}&from=oja`}
                                target="_blank"
                                rel="noreferrer"
                                className="inline-flex items-center gap-1 rounded border border-[#D7D3C8] bg-white px-2 py-0.5 font-mono text-[10px] font-semibold text-[#18181B] hover:border-[#18181B]"
                              >
                                <Shield className="h-3 w-3 text-[#B45309]" />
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

              {data.trades?.length > 0 && (
                <section className="desk-card rounded-lg p-4 sm:p-5">
                  <h3 className="mb-3 border-b border-[#E5E2D9] pb-2.5 font-display text-sm font-bold uppercase tracking-wide text-[#18181B]">
                    Simulated Execution Blotter ({data.trades.length} Recent Fills)
                  </h3>
                  <div className="overflow-x-auto">
                    <table className="w-full min-w-[600px] text-left text-xs">
                      <thead>
                        <tr className="border-b border-[#E5E2D9] font-mono text-[10px] uppercase text-[#78716C]">
                          <th className="py-2 pr-3">Pool</th>
                          <th className="py-2 pr-3">Exit Rule</th>
                          <th className="py-2 pr-3 text-right">Gross %</th>
                          <th className="py-2 pr-3 text-right">Fee + Slip</th>
                          <th className="py-2 text-right">Net PnL</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#F0EDE6] font-mono text-[11px] tabular-nums">
                        {data.trades.slice(0, 12).map((t, idx) => (
                          <tr key={`${t.poolAddress}-${idx}`} className="hover:bg-[#FAF9F5]">
                            <td className="py-2 pr-3 font-sans font-semibold text-[#18181B]">
                              {t.poolName}
                              <span className="ml-1.5 font-mono text-[10px] text-[#78716C]">
                                ({shortAddress(t.poolAddress)})
                              </span>
                            </td>
                            <td className="py-2 pr-3 text-[#57534E]">{t.exitReason}</td>
                            <td className="py-2 pr-3 text-right text-[#57534E]">
                              {t.grossReturnPct >= 0 ? '+' : ''}
                              {t.grossReturnPct}%
                            </td>
                            <td className="py-2 pr-3 text-right text-[#B45309]">
                              -${(t.feesUsd + t.slippageUsd).toFixed(2)} ({t.effectiveSlippageBps} bps)
                            </td>
                            <td
                              className={`py-2 text-right font-bold ${
                                t.netPnlUsd >= 0 ? 'text-[#047857]' : 'text-[#BE123C]'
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
        </div>
      </div>
    </div>
  );
}
