import React, { useEffect, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  CheckCircle2,
  ExternalLink,
  Layers,
  Shield,
  TrendingUp,
} from 'lucide-react';
import { ojaApi } from '../lib/api.js';
import { useLivePolling } from '../lib/useLivePolling.js';
import { LivePulseBar } from './LivePulseBar.jsx';
import { ProvenanceDrawer } from './CoinGeckoAttribution.jsx';

export function RwaLpView({
  assets = [],
  initialAsset = 'nvidia',
  initialOrderUsd = '10000',
  initialLpDays = '30',
  onSyncRoute,
}) {
  const [assetId, setAssetId] = useState(initialAsset || 'nvidia');
  const [orderUsd, setOrderUsd] = useState(Number(initialOrderUsd) || 10000);
  const [lpDays, setLpDays] = useState(Number(initialLpDays) || 30);

  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const loadAnalysis = async ({ silent = false, nextAsset = assetId, nextSize = orderUsd, nextDays = lpDays } = {}) => {
    if (!silent) {
      setLoading(true);
      setError('');
    }
    onSyncRoute?.({ asset: nextAsset, orderUsd: nextSize, lpDays: nextDays });
    try {
      const res = await ojaApi.getRwaLpAnalysis({
        asset: nextAsset,
        orderUsd: Number(nextSize) || 10000,
        lpDays: Number(nextDays) || 30,
      });
      setData(res);
      return true;
    } catch (err) {
      if (!silent) setError(err.message || 'Failed to load RWA spread & LP analysis.');
      return false;
    } finally {
      if (!silent) setLoading(false);
    }
  };

  useEffect(() => {
    loadAnalysis({ silent: false, nextAsset: assetId, nextSize: orderUsd, nextDays: lpDays });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [assetId]);

  const livePoll = useLivePolling(() => loadAnalysis({ silent: true }), {
    intervalMs: 25_000,
    enabled: !loading,
  });

  const assetList = assets.length
    ? assets
    : [
        { id: 'nvidia', symbol: 'NVDAx', assetType: 'RWA Stock' },
        { id: 'tesla', symbol: 'TSLAx', assetType: 'RWA Stock' },
        { id: 'apple', symbol: 'AAPLx', assetType: 'RWA Stock' },
        { id: 'spy', symbol: 'SPYx', assetType: 'RWA ETF' },
        { id: 'sol', symbol: 'SOL', assetType: 'Crypto Major' },
        { id: 'bonk', symbol: 'BONK', assetType: 'Solana Ecosystem' },
        { id: 'jup', symbol: 'JUP', assetType: 'Solana DeFi' },
      ];

  return (
    <div className="space-y-6">
      <section className="desk-ledger rounded-lg p-4 sm:p-6">
        <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[#E5E2D9] pb-4">
          <div className="max-w-3xl">
            <div className="font-mono text-[10px] font-bold uppercase tracking-widest text-[#B45309]">
              DESK 02 · TOKENIZED STOCK (RWA) BASIS &amp; SOLANA LP RISK PLANNER
            </div>
            <h1 className="mt-1 font-display text-2xl font-bold tracking-tight text-[#18181B] sm:text-3xl">
              Compare On-Chain RWA Spreads, Order Impact &amp; LP Fees vs. Impermanent Loss
            </h1>
            <p className="mt-1 text-xs leading-relaxed text-[#57534E]">
              Track live Solana tokenized stocks (xStocks) and major DEX pairs against CoinGecko global reference prices,
              calculate safe order size before 1% price impact, and weigh Raydium, Orca, and Meteora fee yield against
              realized OHLCV impermanent loss.
            </p>
          </div>
          <LivePulseBar isSyncing={loading || livePoll.isSyncing} />
        </div>

        {/* Asset Selector Chips */}
        <div className="mt-4 flex flex-wrap gap-2">
          {assetList.map((a) => {
            const active = assetId === a.id;
            return (
              <button
                key={a.id}
                type="button"
                onClick={() => setAssetId(a.id)}
                className={`inline-flex items-center gap-1.5 rounded border px-3.5 py-2 font-mono text-xs font-bold transition cursor-pointer ${
                  active
                    ? 'border-[#18181B] bg-[#18181B] text-[#FAF9F5]'
                    : 'border-[#D7D3C8] bg-[#FAF9F5] text-[#18181B] hover:border-[#18181B]'
                }`}
              >
                <span>{a.symbol}</span>
                <span className={`text-[10px] font-normal ${active ? 'text-[#F59E0B]' : 'text-[#78716C]'}`}>
                  {a.assetType}
                </span>
              </button>
            );
          })}
        </div>

        {/* 3-Column Sizing & Horizon Controls */}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            loadAnalysis({ silent: false });
          }}
          className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-3"
        >
          <div className="rounded border border-[#E5E2D9] bg-[#FAF9F5] p-3">
            <label className="block font-mono text-[10px] font-bold uppercase text-[#57534E]">
              Trade / LP Position Size ($)
            </label>
            <input
              type="number"
              min="100"
              max="1000000"
              step="any"
              value={orderUsd}
              onChange={(e) => setOrderUsd(e.target.value)}
              className="mt-1.5 w-full rounded border border-[#D7D3C8] bg-white px-3 py-1.5 font-mono text-xs font-bold text-[#18181B] focus:border-[#18181B] focus:outline-none"
            />
            <div className="mt-2 flex flex-wrap gap-1">
              {[1000, 10000, 50000, 100000].map((v) => (
                <button
                  key={v}
                  type="button"
                  onClick={() => {
                    setOrderUsd(v);
                    loadAnalysis({ silent: false, nextSize: v });
                  }}
                  className={`rounded px-2 py-0.5 font-mono text-[10px] font-semibold cursor-pointer ${
                    Number(orderUsd) === v
                      ? 'bg-[#18181B] text-[#F59E0B]'
                      : 'border border-[#D7D3C8] bg-white text-[#57534E] hover:border-[#18181B]'
                  }`}
                >
                  ${(v / 1000).toFixed(0)}K
                </button>
              ))}
            </div>
          </div>

          <div className="rounded border border-[#E5E2D9] bg-[#FAF9F5] p-3">
            <label className="block font-mono text-[10px] font-bold uppercase text-[#57534E]">
              LP Holding Horizon (Days)
            </label>
            <input
              type="number"
              min="7"
              max="365"
              value={lpDays}
              onChange={(e) => setLpDays(e.target.value)}
              className="mt-1.5 w-full rounded border border-[#D7D3C8] bg-white px-3 py-1.5 font-mono text-xs font-bold text-[#18181B] focus:border-[#18181B] focus:outline-none"
            />
            <div className="mt-2 flex flex-wrap gap-1">
              {[7, 30, 90, 180].map((d) => (
                <button
                  key={d}
                  type="button"
                  onClick={() => {
                    setLpDays(d);
                    loadAnalysis({ silent: false, nextDays: d });
                  }}
                  className={`rounded px-2 py-0.5 font-mono text-[10px] font-semibold cursor-pointer ${
                    Number(lpDays) === d
                      ? 'bg-[#18181B] text-[#F59E0B]'
                      : 'border border-[#D7D3C8] bg-white text-[#57534E] hover:border-[#18181B]'
                  }`}
                >
                  {d}d
                </button>
              ))}
            </div>
          </div>

          <div className="flex flex-col justify-between rounded border border-[#E5E2D9] bg-[#FAF9F5] p-3">
            <div className="text-[11px] leading-relaxed text-[#57534E]">
              Recalculates live basis spreads in bps, constant-product 1% price-impact ceilings, and OHLCV realized IL.
            </div>
            <button
              type="submit"
              disabled={loading}
              className="mt-2 inline-flex w-full items-center justify-center gap-1.5 rounded bg-[#18181B] px-4 py-2 font-mono text-xs font-bold uppercase text-[#FAF9F5] transition hover:bg-[#27272A] disabled:opacity-50 cursor-pointer"
            >
              <Layers className="h-3.5 w-3.5 text-[#F59E0B]" />
              {loading ? 'Updating Live Venues...' : 'Recalculate Spread & LP Risk'}
            </button>
          </div>
        </form>
      </section>

      {error && (
        <div className="rounded border border-rose-300 bg-rose-50 p-4 text-xs font-semibold text-[#BE123C]">
          {error}
        </div>
      )}

      {data && (
        <>
          <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 lg:grid-cols-4">
            <div className="desk-card rounded-lg p-4">
              <div className="font-mono text-[10px] font-bold uppercase text-[#78716C]">
                Global CoinGecko Reference
              </div>
              <div className="mt-1 font-mono text-2xl font-bold text-[#18181B] tabular-nums">
                ${data.reference?.priceUsd ? data.reference.priceUsd.toFixed(data.reference.priceUsd < 0.01 ? 7 : 4) : 'N/A'}
              </div>
              <div className="mt-1 truncate text-[11px] text-[#57534E]">{data.reference?.source}</div>
            </div>

            <div className="desk-card rounded-lg p-4">
              <div className="font-mono text-[10px] font-bold uppercase text-[#78716C]">
                Tightest Solana DEX Basis
              </div>
              <div
                className={`mt-1 font-mono text-2xl font-bold tabular-nums ${
                  Math.abs(data.bestExecutionPool?.basisBps || 0) <= 30 ? 'text-[#047857]' : 'text-[#B45309]'
                }`}
              >
                {data.bestExecutionPool
                  ? `${data.bestExecutionPool.basisBps >= 0 ? '+' : ''}${data.bestExecutionPool.basisBps} bps`
                  : 'N/A'}
              </div>
              <div className="mt-1 truncate font-mono text-[11px] text-[#57534E]">
                {data.bestExecutionPool ? `${data.bestExecutionPool.name} (${data.bestExecutionPool.dexId})` : 'No active pool'}
              </div>
            </div>

            <div className="desk-card rounded-lg p-4">
              <div className="font-mono text-[10px] font-bold uppercase text-[#78716C]">
                Realized Vol &amp; {data.params.lpDays}d Est. IL
              </div>
              <div className="mt-1 font-mono text-2xl font-bold text-[#B45309] tabular-nums">
                -{data.volatility.projectedHorizonIlPct}% IL
              </div>
              <div className="mt-1 font-mono text-[11px] text-[#57534E]">
                {data.volatility.annualizedVolPct}% ann. vol ({data.volatility.ohlcvBarsSampled}h OHLCV)
              </div>
            </div>

            <div className="desk-card rounded-lg p-4">
              <div className="font-mono text-[10px] font-bold uppercase text-[#78716C]">
                Top Net LP Pool ({data.params.lpDays}d)
              </div>
              <div
                className={`mt-1 font-mono text-2xl font-bold tabular-nums ${
                  (data.bestLpPool?.estNetLpUsd || 0) >= 0 ? 'text-[#047857]' : 'text-[#BE123C]'
                }`}
              >
                {data.bestLpPool
                  ? `${data.bestLpPool.estNetLpUsd >= 0 ? '+' : ''}$${data.bestLpPool.estNetLpUsd.toLocaleString()}`
                  : 'N/A'}
              </div>
              <div className="mt-1 truncate font-mono text-[11px] text-[#57534E]">
                {data.bestLpPool
                  ? `Fees $${data.bestLpPool.estPeriodFeesUsd} - IL $${data.bestLpPool.estimatedIlUsd}`
                  : 'No eligible pools'}
              </div>
            </div>
          </div>

          <section className="desk-card rounded-lg p-4 sm:p-6">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2 border-b border-[#E5E2D9] pb-3">
              <div>
                <h2 className="font-display text-lg font-bold text-[#18181B]">
                  Solana Pools Side-by-Side: Basis Spread, Safe Order Size &amp; LP Net Yield
                </h2>
                <p className="text-xs text-[#57534E]">
                  Calculated for a ${data.params.orderUsd.toLocaleString()} position over {data.params.lpDays} days.
                </p>
              </div>
              {data.siblingLinks?.nchedoAudit && (
                <a
                  href={data.siblingLinks.nchedoAudit}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 rounded border border-[#D7D3C8] bg-[#FAF9F5] px-3 py-1.5 font-mono text-xs font-semibold text-[#18181B] hover:border-[#18181B]"
                >
                  <Shield className="h-3.5 w-3.5 text-[#B45309]" />
                  Guard Swap in Nchedo
                  <ExternalLink className="h-3 w-3" />
                </a>
              )}
            </div>

            <div className="overflow-x-auto">
              <table className="w-full min-w-[780px] text-left text-xs">
                <thead>
                  <tr className="border-b border-[#E5E2D9] font-mono text-[10px] uppercase text-[#78716C]">
                    <th className="py-2 pr-3">Pool / DEX</th>
                    <th className="py-2 pr-3 text-right">DEX Price</th>
                    <th className="py-2 pr-3 text-right">Basis vs Ref</th>
                    <th className="py-2 pr-3 text-right">Reserve (TVL)</th>
                    <th className="py-2 pr-3 text-right">Safe Max (1% Impact)</th>
                    <th className="py-2 pr-3 text-right">{data.params.lpDays}d Est. Fees</th>
                    <th className="py-2 pr-3 text-right">Net LP (Fees - IL)</th>
                    <th className="py-2 text-right">Verdict</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#F0EDE6] font-mono text-[11px] tabular-nums">
                  {(data.pools || []).map((p) => (
                    <tr key={p.poolAddress} className="hover:bg-[#FAF9F5]">
                      <td className="py-2.5 pr-3 font-sans">
                        <div className="font-semibold text-[#18181B]">{p.name}</div>
                        <div className="font-mono text-[10px] text-[#78716C]">
                          {p.dexId} · Fee {p.feeTierPct}% · Vol/TVL {p.volumeToTvlRatio}x
                        </div>
                      </td>
                      <td className="py-2.5 pr-3 text-right font-semibold text-[#18181B]">
                        ${p.dexPriceUsd < 0.01 ? p.dexPriceUsd.toFixed(7) : p.dexPriceUsd.toFixed(4)}
                      </td>
                      <td
                        className={`py-2.5 pr-3 text-right font-bold ${
                          Math.abs(p.basisBps) <= 25 ? 'text-[#047857]' : 'text-[#B45309]'
                        }`}
                      >
                        {p.basisBps >= 0 ? '+' : ''}
                        {p.basisBps} bps
                      </td>
                      <td className="py-2.5 pr-3 text-right text-[#18181B]">${p.reserveUsd.toLocaleString()}</td>
                      <td className="py-2.5 pr-3 text-right text-[#57534E]">
                        ${p.safeMaxOrder1PctUsd.toLocaleString()}
                      </td>
                      <td className="py-2.5 pr-3 text-right text-[#047857]">
                        +${p.estPeriodFeesUsd.toLocaleString()} ({p.estFeeAprPct}% APR)
                      </td>
                      <td
                        className={`py-2.5 pr-3 text-right font-bold ${
                          p.estNetLpUsd >= 0 ? 'text-[#047857]' : 'text-[#BE123C]'
                        }`}
                      >
                        {p.estNetLpUsd >= 0 ? '+' : ''}${p.estNetLpUsd.toLocaleString()} ({p.estNetLpPct}%)
                      </td>
                      <td className="py-2.5 text-right">
                        {p.lpVerdict === 'FEES_OUTPACE_IL' ? (
                          <span className="inline-flex items-center gap-1 rounded bg-[#ECFDF5] px-2 py-0.5 text-[10px] font-bold text-[#047857]">
                            <CheckCircle2 className="h-3 w-3" /> FEES &gt; IL
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 rounded bg-[#FFF1F2] px-2 py-0.5 text-[10px] font-bold text-[#BE123C]">
                            <AlertTriangle className="h-3 w-3" /> IL RISK
                          </span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>

          {data.reference?.cexTickers?.length > 0 && (
            <section className="desk-card rounded-lg p-4 sm:p-6">
              <div className="mb-3 flex items-center gap-2 border-b border-[#E5E2D9] pb-2.5">
                <TrendingUp className="h-4 w-4 text-[#B45309]" />
                <h3 className="font-display text-base font-bold text-[#18181B]">
                  CoinGecko Global RWA Tickers &amp; 2% Orderbook Depth Benchmark
                </h3>
              </div>
              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
                {data.reference.cexTickers.map((tk, idx) => (
                  <div
                    key={`${tk.venue}-${tk.pair}-${idx}`}
                    className="rounded border border-[#E5E2D9] bg-[#FAF9F5] p-3 text-xs"
                  >
                    <div className="flex items-center justify-between">
                      <span className="font-bold text-[#18181B]">{tk.venue}</span>
                      <span className="font-mono text-[11px] font-bold text-[#B45309]">${tk.priceUsd}</span>
                    </div>
                    <div className="mt-1 font-mono text-[10px] text-[#57534E]">
                      {tk.pair} · Vol ${tk.volume24hUsd.toLocaleString()} · Spread {tk.spreadPct}%
                    </div>
                    {(tk.costToMoveUp2PctUsd || tk.costToMoveDown2PctUsd) && (
                      <div className="mt-1 font-mono text-[10px] text-[#047857]">
                        2% Depth: +${(tk.costToMoveUp2PctUsd || 0).toLocaleString()} / -$
                        {(tk.costToMoveDown2PctUsd || 0).toLocaleString()}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            </section>
          )}

          <ProvenanceDrawer provenance={data.provenance} />
        </>
      )}

      {loading && !data && (
        <div className="desk-card flex items-center justify-center gap-2.5 rounded-lg p-12 font-mono text-xs text-[#57534E]">
          <Activity className="h-4 w-4 animate-spin text-[#B45309]" />
          Loading live RWA reference prices, Solana pool reserves, and OHLCV volatility...
        </div>
      )}
    </div>
  );
}
