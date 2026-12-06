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
    <div className="space-y-6">
      {/* Full-Width Top Strategy Console */}
      <section className="desk-ledger rounded-lg p-4 sm:p-6">
        <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[#E5E2D9] pb-4">
          <div className="max-w-3xl">
            <div className="font-mono text-[10px] font-bold uppercase tracking-widest text-[#B45309]">
              DESK 01 · SURVIVORSHIP-FREE SOLANA DEX BACKTESTER
            </div>
            <h1 className="mt-1 font-display text-2xl font-bold tracking-tight text-[#18181B] sm:text-3xl">
              Test Solana Trading Rules Against Surviving AND Collapsed Pools
            </h1>
            <p className="mt-1 text-xs leading-relaxed text-[#57534E]">
              Most backtesters hide rugged or dead pools and ignore AMM slippage. Oja pulls real hourly CoinGecko OHLCV
              across live survivors plus collapsed Solana pools, deducting explicit DEX fees and liquidity-depth slippage
              on every trade.
            </p>
          </div>
          <LivePulseBar isSyncing={loading} />
        </div>

        {/* 3-Column Strategy Selector Cards */}
        <div className="mt-4 grid grid-cols-1 gap-2.5 md:grid-cols-3">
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
                className={`rounded border p-3.5 text-left transition cursor-pointer ${
                  active
                    ? 'border-[#18181B] bg-[#18181B] text-[#FAF9F5]'
                    : 'border-[#E5E2D9] bg-[#FAF9F5] text-[#18181B] hover:border-[#18181B] hover:bg-white'
                }`}
              >
                <div className="flex items-center justify-between">
                  <span className="font-mono text-xs font-bold">{st.label}</span>
                  {active && <span className="h-2 w-2 rotate-45 bg-[#F59E0B]" />}
                </div>
                <p className={`mt-1 text-[11px] leading-snug ${active ? 'text-[#D6D3D1]' : 'text-[#57534E]'}`}>
                  {st.description}
                </p>
              </button>
            );
          })}
        </div>

        {/* 6-Column Parameter Strip + Mint Override */}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            runSimulation();
          }}
          className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6"
        >
          <div>
            <label className="block font-mono text-[10px] font-bold uppercase text-[#57534E]">Position ($)</label>
            <input
              type="number"
              min="100"
              max="100000"
              step="100"
              value={positionUsd}
              onChange={(e) => setPositionUsd(e.target.value)}
              className="mt-1 w-full rounded border border-[#D7D3C8] bg-[#FAF9F5] px-3 py-2 font-mono text-xs font-bold text-[#18181B] focus:border-[#18181B] focus:bg-white focus:outline-none"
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
              className="mt-1 w-full rounded border border-[#D7D3C8] bg-[#FAF9F5] px-3 py-2 font-mono text-xs font-bold text-[#18181B] focus:border-[#18181B] focus:bg-white focus:outline-none"
            />
          </div>
          <div>
            <label className="block font-mono text-[10px] font-bold uppercase text-[#57534E]">Base Slippage (bps)</label>
            <input
              type="number"
              min="0"
              max="500"
              value={baseSlippageBps}
              onChange={(e) => setBaseSlippageBps(e.target.value)}
              className="mt-1 w-full rounded border border-[#D7D3C8] bg-[#FAF9F5] px-3 py-2 font-mono text-xs font-bold text-[#18181B] focus:border-[#18181B] focus:bg-white focus:outline-none"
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
              className="mt-1 w-full rounded border border-[#D7D3C8] bg-[#FAF9F5] px-3 py-2 font-mono text-xs font-bold text-[#18181B] focus:border-[#18181B] focus:bg-white focus:outline-none"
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
              className="mt-1 w-full rounded border border-[#D7D3C8] bg-[#FAF9F5] px-3 py-2 font-mono text-xs font-bold text-[#18181B] focus:border-[#18181B] focus:bg-white focus:outline-none"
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
              className="mt-1 w-full rounded border border-[#D7D3C8] bg-[#FAF9F5] px-3 py-2 font-mono text-xs font-bold text-[#18181B] focus:border-[#18181B] focus:bg-white focus:outline-none"
            />
          </div>

          <div className="col-span-2 flex flex-col gap-2 sm:col-span-3 sm:flex-row lg:col-span-6">
            <input
              type="text"
              value={customMint}
              onChange={(e) => setCustomMint(e.target.value)}
              placeholder="Optional: paste a single Solana token mint (leave blank to run live Survivor + Collapsed multi-pool cohort)"
              className="flex-1 rounded border border-[#D7D3C8] bg-[#FAF9F5] px-3.5 py-2.5 font-mono text-xs text-[#18181B] placeholder:text-[#A8A29E] focus:border-[#18181B] focus:bg-white focus:outline-none"
            />
            <button
              type="submit"
              disabled={loading}
              className="inline-flex shrink-0 items-center justify-center gap-1.5 rounded bg-[#18181B] px-5 py-2.5 font-mono text-xs font-bold uppercase tracking-wide text-[#FAF9F5] transition hover:bg-[#27272A] disabled:opacity-50 cursor-pointer"
            >
              <Play className={`h-3.5 w-3.5 text-[#F59E0B] ${loading ? 'animate-spin' : ''}`} />
              {loading ? 'Running CoinGecko OHLCV Backtest...' : 'Run Backtest'}
            </button>
          </div>
        </form>

        {data?.efuaBenchmarks && (
          <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded border border-[#D97706]/35 bg-[#FFFBEB] px-3.5 py-2 text-[11px] text-[#78350F]">
            <span>
              <strong className="text-[#18181B]">Efua Empirical Calibration:</strong> Recommended minimum liquidity floor
              is{' '}
              <strong className="font-mono text-[#B45309]">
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
              className="inline-flex items-center gap-1 font-mono font-bold text-[#18181B] underline cursor-pointer"
            >
              <Sliders className="h-3 w-3 text-[#B45309]" /> Apply Efua Floor
            </button>
          </div>
        )}
      </section>

      {error && (
        <div className="rounded border border-rose-300 bg-rose-50 p-4 text-xs font-semibold text-[#BE123C]">
          {error}
        </div>
      )}

      {s && (
        <>
          {/* 4-Column KPI Summary Strip */}
          <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 lg:grid-cols-4">
            <div className="desk-card rounded-lg p-4">
              <div className="font-mono text-[10px] font-bold uppercase text-[#78716C]">
                True Net PnL (All Pools + Costs)
              </div>
              <div
                className={`mt-1 font-mono text-2xl font-bold tabular-nums ${
                  s.trueNetPnlUsd >= 0 ? 'text-[#047857]' : 'text-[#BE123C]'
                }`}
              >
                {s.trueNetPnlUsd >= 0 ? '+' : ''}${s.trueNetPnlUsd.toLocaleString()}
              </div>
              <div className="mt-1 font-mono text-[11px] text-[#57534E]">
                {s.trueNetReturnPct >= 0 ? '+' : ''}
                {s.trueNetReturnPct}% on ${s.startingCapitalUsd.toLocaleString()} capital · {s.winRatePct}% win rate
              </div>
            </div>

            <div className="desk-card rounded-lg p-4">
              <div className="font-mono text-[10px] font-bold uppercase text-[#78716C]">
                Naive Survivors-Only Net PnL
              </div>
              <div className="mt-1 font-mono text-2xl font-bold text-[#18181B] tabular-nums">
                {s.naiveSurvivorsNetUsd >= 0 ? '+' : ''}${s.naiveSurvivorsNetUsd.toLocaleString()}
              </div>
              <div className="mt-1 font-mono text-[11px] text-[#B45309]">
                Survivorship gap: {s.survivorshipIllusionUsd >= 0 ? '+' : ''}${s.survivorshipIllusionUsd.toLocaleString()}
              </div>
            </div>

            <div className="desk-card rounded-lg p-4">
              <div className="font-mono text-[10px] font-bold uppercase text-[#78716C]">
                Explicit Fee + Slippage Drag
              </div>
              <div className="mt-1 font-mono text-2xl font-bold text-[#BE123C] tabular-nums">
                -${(s.totalFeesUsd + s.totalSlippageUsd).toFixed(2)}
              </div>
              <div className="mt-1 font-mono text-[11px] text-[#57534E]">
                Fees ${s.totalFeesUsd.toFixed(2)} · AMM Slip ${s.totalSlippageUsd.toFixed(2)}
              </div>
            </div>

            <div className="desk-card rounded-lg p-4">
              <div className="font-mono text-[10px] font-bold uppercase text-[#78716C]">
                Cohort Composition (Real OHLCV)
              </div>
              <div className="mt-1 font-mono text-2xl font-bold text-[#18181B] tabular-nums">
                {s.survivorPoolsCount} Live / {s.collapsedPoolsCount} Thin
              </div>
              <div className="mt-1 font-mono text-[11px] text-[#57534E]">
                {s.totalTrades} simulated fills · {s.skippedByFilterCount} skipped by floor
              </div>
            </div>
          </div>

          {/* Full-Width Equity Curve + Proof Panel */}
          <section className="desk-card rounded-lg p-4 sm:p-6">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-3 border-b border-[#E5E2D9] pb-3">
              <div>
                <h2 className="font-display text-lg font-bold text-[#18181B]">
                  Equity Curve: True Net vs. Gross vs. Naive Survivors-Only
                </h2>
                <p className="text-xs text-[#57534E]">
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
                    className="inline-flex items-center gap-1.5 rounded border border-[#D7D3C8] bg-[#FAF9F5] px-3 py-2 font-mono text-xs font-semibold text-[#18181B] hover:border-[#18181B]"
                  >
                    <Film className="h-3.5 w-3.5 text-[#B45309]" />
                    Broadcast in Efua
                    <ExternalLink className="h-3 w-3" />
                  </a>
                )}
                <button
                  type="button"
                  disabled={attesting}
                  onClick={wallet?.address ? handleAnchorBacktest : onConnectWallet}
                  className="inline-flex items-center gap-1.5 rounded border border-[#18181B] bg-[#18181B] px-3.5 py-2 font-mono text-xs font-semibold text-[#FAF9F5] transition hover:bg-[#27272A] disabled:opacity-50 cursor-pointer"
                >
                  <Lock className="h-3.5 w-3.5 text-[#F59E0B]" />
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
              <div className="mt-3 rounded border border-amber-300 bg-[#FFFBEB] px-3.5 py-2.5 text-xs font-medium text-[#92400E]">
                {attestError}
              </div>
            )}

            {attestReceipt && (
              <div className="mt-4 rounded border border-[#047857]/35 bg-[#FAF9F5] p-4 text-xs space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 font-display text-sm font-bold text-[#18181B]">
                    <CheckCircle2 className="h-4 w-4 text-[#047857]" />
                    What Just Happened On-Chain (Solana Devnet Proof)
                  </span>
                  <span className="rounded bg-[#047857]/10 px-2.5 py-0.5 font-mono text-[10px] font-bold text-[#047857]">
                    0 SOL MOVED · {attestReceipt.confirmationStatus || 'CONFIRMED'}
                  </span>
                </div>
                <p className="text-[#57534E]">
                  Zero funds left your wallet. You signed a permanent <strong>Solana SPL Memo</strong> recording this
                  survivorship-free backtest result on Devnet so anyone can verify the timestamped audit trail.
                </p>
                <code className="block break-all rounded border border-[#D7D3C8] bg-white px-3 py-1.5 font-mono text-[11px] text-[#18181B]">
                  {attestReceipt.memoText}
                </code>
                <div className="flex flex-wrap gap-2">
                  <a
                    href={attestReceipt.explorerUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 rounded bg-[#18181B] px-3 py-1.5 font-mono text-[11px] font-semibold text-white hover:bg-[#27272A]"
                  >
                    View on Solscan <ExternalLink className="h-3 w-3" />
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

          {/* Pool Cohort Breakdown Table */}
          <section className="desk-card rounded-lg p-4 sm:p-6">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2 border-b border-[#E5E2D9] pb-3">
              <h3 className="font-display text-base font-bold text-[#18181B]">
                Pool-by-Pool Breakdown (Survivors &amp; Collapsed/Thin Pools)
              </h3>
              <span className="font-mono text-[11px] text-[#78716C]">
                Click Nchedo to audit any token&apos;s security before trading
              </span>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[680px] text-left text-xs">
                <thead>
                  <tr className="border-b border-[#E5E2D9] font-mono text-[10px] uppercase text-[#78716C]">
                    <th className="py-2 pr-3">Pool / Venue</th>
                    <th className="py-2 pr-3">Cohort</th>
                    <th className="py-2 pr-3 text-right">Reserve</th>
                    <th className="py-2 pr-3 text-right">Est. Slippage</th>
                    <th className="py-2 pr-3 text-right">Pool Max DD</th>
                    <th className="py-2 pr-3 text-right">Net PnL</th>
                    <th className="py-2 text-right">Audit</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#F0EDE6]">
                  {(data.pools || []).map((p) => (
                    <tr key={p.poolAddress} className="hover:bg-[#FAF9F5]">
                      <td className="py-2.5 pr-3">
                        <div className="font-semibold text-[#18181B]">{p.name}</div>
                        <div className="font-mono text-[10px] text-[#78716C]">
                          {p.dexId} · {p.candleCount}h candles
                        </div>
                      </td>
                      <td className="py-2.5 pr-3">
                        <span
                          className={`inline-flex items-center gap-1 rounded px-2 py-0.5 font-mono text-[10px] font-bold ${
                            p.cohort === 'SURVIVOR'
                              ? 'bg-[#ECFDF5] text-[#047857]'
                              : 'bg-[#FFF1F2] text-[#BE123C]'
                          }`}
                        >
                          {p.cohort === 'SURVIVOR' ? 'SURVIVOR' : 'THIN / COLLAPSED'}
                        </span>
                      </td>
                      <td className="py-2.5 pr-3 text-right font-mono tabular-nums text-[#18181B]">
                        ${p.reserveUsd.toLocaleString()}
                      </td>
                      <td className="py-2.5 pr-3 text-right font-mono tabular-nums text-[#57534E]">
                        {p.skippedByLiquidityFilter ? 'Skipped' : `${p.effectiveSlippageBps} bps`}
                      </td>
                      <td className="py-2.5 pr-3 text-right font-mono tabular-nums text-[#BE123C]">
                        -{p.poolDrawdownPct}%
                      </td>
                      <td
                        className={`py-2.5 pr-3 text-right font-mono font-bold tabular-nums ${
                          p.skippedByLiquidityFilter
                            ? 'text-[#78716C]'
                            : p.netPnlUsd >= 0
                              ? 'text-[#047857]'
                              : 'text-[#BE123C]'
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
                            className="inline-flex items-center gap-1 rounded border border-[#D7D3C8] bg-white px-2.5 py-1 font-mono text-[10px] font-semibold text-[#18181B] hover:border-[#18181B]"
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
            <section className="desk-card rounded-lg p-4 sm:p-6">
              <h3 className="mb-3 border-b border-[#E5E2D9] pb-2.5 font-display text-base font-bold text-[#18181B]">
                Simulated Execution Ledger ({data.trades.length} Recent Fills)
              </h3>
              <div className="overflow-x-auto">
                <table className="w-full min-w-[660px] text-left text-xs">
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
                    {data.trades.slice(0, 15).map((t, idx) => (
                      <tr key={`${t.poolAddress}-${idx}`} className="hover:bg-[#FAF9F5]">
                        <td className="py-2 pr-3 font-sans font-semibold text-[#18181B]">
                          {t.poolName}
                          <span className="ml-2 font-mono text-[10px] text-[#78716C]">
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

      {loading && !data && (
        <div className="desk-card flex items-center justify-center gap-2.5 rounded-lg p-12 font-mono text-xs text-[#57534E]">
          <Activity className="h-4 w-4 animate-spin text-[#B45309]" />
          Fetching live surviving &amp; collapsed Solana pool OHLCV from CoinGecko Pro API...
        </div>
      )}

      {!loading && !data && !error && (
        <div className="desk-card flex items-center gap-2 rounded-lg p-6 text-xs text-[#57534E]">
          <AlertTriangle className="h-4 w-4 text-[#B45309]" />
          Select a strategy and click Run Backtest to evaluate live Solana pools.
        </div>
      )}
    </div>
  );
}
