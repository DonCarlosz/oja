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
      <section className="desk-card rounded-2xl p-4 sm:p-6">
        <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[#E4E0F2] pb-4">
          <div className="max-w-3xl">
            <div className="font-mono text-[11px] font-bold uppercase tracking-wider text-[#4F46E5]">
              TOKENIZED STOCK (RWA) BASIS &amp; SOLANA LP RISK PLANNER
            </div>
            <h1 className="mt-1 font-display text-2xl font-bold tracking-tight text-[#151226] sm:text-3xl">
              Compare On-Chain RWA Spreads, Order Impact &amp; LP Fees vs. Impermanent Loss
            </h1>
            <p className="mt-1 text-xs leading-relaxed text-[#534D70]">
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
                className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-bold transition cursor-pointer ${
                  active
                    ? 'bg-[#4F46E5] text-white shadow-xs'
                    : 'border border-[#E4E0F2] bg-[#F7F6FB] text-[#151226] hover:border-[#4F46E5]'
                }`}
              >
                <span>{a.symbol}</span>
                <span className={`font-mono text-[10px] ${active ? 'text-indigo-100' : 'text-[#534D70]'}`}>
                  {a.assetType}
                </span>
              </button>
            );
          })}
        </div>

        {/* Guided Sizing & LP Horizon Controls */}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            loadAnalysis({ silent: false });
          }}
          className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-3"
        >
          <div className="rounded-xl border border-[#E4E0F2] bg-[#F7F6FB] p-3">
            <label className="block font-mono text-[10px] font-bold uppercase text-[#534D70]">
              Trade / LP Position Size ($)
            </label>
            <div className="mt-1.5 flex items-center gap-1.5">
              <input
                type="number"
                min="100"
                max="1000000"
                step="500"
                value={orderUsd}
                onChange={(e) => setOrderUsd(e.target.value)}
                className="w-full rounded-lg border border-[#D8D3EB] bg-white px-3 py-1.5 font-mono text-xs font-bold text-[#151226] focus:border-[#4F46E5] focus:outline-none"
              />
            </div>
            <div className="mt-2 flex flex-wrap gap-1">
              {[1000, 10000, 50000, 100000].map((v) => (
                <button
                  key={v}
                  type="button"
                  onClick={() => {
                    setOrderUsd(v);
                    loadAnalysis({ silent: false, nextSize: v });
                  }}
                  className={`rounded-md px-2 py-0.5 font-mono text-[10px] font-semibold cursor-pointer ${
                    Number(orderUsd) === v
                      ? 'bg-[#4F46E5] text-white'
                      : 'border border-[#D8D3EB] bg-white text-[#534D70] hover:border-[#4F46E5]'
                  }`}
                >
                  ${(v / 1000).toFixed(0)}K
                </button>
              ))}
            </div>
          </div>

          <div className="rounded-xl border border-[#E4E0F2] bg-[#F7F6FB] p-3">
            <label className="block font-mono text-[10px] font-bold uppercase text-[#534D70]">
              LP Holding Horizon (Days)
            </label>
            <input
              type="number"
              min="7"
              max="365"
              value={lpDays}
              onChange={(e) => setLpDays(e.target.value)}
              className="mt-1.5 w-full rounded-lg border border-[#D8D3EB] bg-white px-3 py-1.5 font-mono text-xs font-bold text-[#151226] focus:border-[#4F46E5] focus:outline-none"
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
                  className={`rounded-md px-2 py-0.5 font-mono text-[10px] font-semibold cursor-pointer ${
                    Number(lpDays) === d
                      ? 'bg-[#4F46E5] text-white'
                      : 'border border-[#D8D3EB] bg-white text-[#534D70] hover:border-[#4F46E5]'
                  }`}
                >
                  {d}d
                </button>
              ))}
            </div>
          </div>

          <div className="flex flex-col justify-between rounded-xl border border-[#E4E0F2] bg-[#F7F6FB] p-3">
            <div className="text-[11px] leading-relaxed text-[#534D70]">
              Recalculates live basis spreads in bps, constant-product 1% price-impact ceilings, and OHLCV realized IL.
            </div>
            <button
              type="submit"
              disabled={loading}
              className="mt-2 inline-flex w-full items-center justify-center gap-1.5 rounded-xl bg-[#4F46E5] px-4 py-2 text-xs font-bold text-white transition hover:bg-[#4338CA] disabled:opacity-50 cursor-pointer"
            >
              <Layers className="h-3.5 w-3.5" />
              {loading ? 'Updating Live Venues...' : 'Recalculate Spread & LP Risk'}
            </button>
          </div>
        </form>
      </section>

      {error && (
        <div className="rounded-xl border border-rose-200 bg-rose-50 p-4 text-xs font-semibold text-rose-700">
          {error}
        </div>
      )}

      {data && (
        <>
          {/* Summary Strip */}
          <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 lg:grid-cols-4">
            <div className="desk-card rounded-2xl p-4">
              <div className="font-mono text-[10px] font-bold uppercase text-[#534D70]">
                Global CoinGecko Reference
              </div>
              <div className="mt-1 font-mono text-2xl font-extrabold text-[#151226] tabular-nums">
                ${data.reference?.priceUsd ? data.reference.priceUsd.toFixed(data.reference.priceUsd < 0.01 ? 7 : 4) : 'N/A'}
              </div>
              <div className="mt-1 truncate text-[11px] text-[#534D70]">{data.reference?.source}</div>
            </div>

            <div className="desk-card rounded-2xl p-4">
              <div className="font-mono text-[10px] font-bold uppercase text-[#534D70]">
                Tightest Solana DEX Basis
              </div>
              <div
                className={`mt-1 font-mono text-2xl font-extrabold tabular-nums ${
                  Math.abs(data.bestExecutionPool?.basisBps || 0) <= 30 ? 'text-[#059669]' : 'text-amber-700'
                }`}
              >
                {data.bestExecutionPool
                  ? `${data.bestExecutionPool.basisBps >= 0 ? '+' : ''}${data.bestExecutionPool.basisBps} bps`
                  : 'N/A'}
              </div>
              <div className="mt-1 truncate font-mono text-[11px] text-[#534D70]">
                {data.bestExecutionPool ? `${data.bestExecutionPool.name} (${data.bestExecutionPool.dexId})` : 'No active pool'}
              </div>
            </div>

            <div className="desk-card rounded-2xl p-4">
              <div className="font-mono text-[10px] font-bold uppercase text-[#534D70]">
                Realized Vol &amp; {data.params.lpDays}d Est. IL
              </div>
              <div className="mt-1 font-mono text-2xl font-extrabold text-amber-700 tabular-nums">
                -{data.volatility.projectedHorizonIlPct}% IL
              </div>
              <div className="mt-1 font-mono text-[11px] text-[#534D70]">
                {data.volatility.annualizedVolPct}% ann. vol ({data.volatility.ohlcvBarsSampled}h OHLCV)
              </div>
            </div>

            <div className="desk-card rounded-2xl p-4">
              <div className="font-mono text-[10px] font-bold uppercase text-[#534D70]">
                Top Net LP Pool ({data.params.lpDays}d)
              </div>
              <div
                className={`mt-1 font-mono text-2xl font-extrabold tabular-nums ${
                  (data.bestLpPool?.estNetLpUsd || 0) >= 0 ? 'text-[#059669]' : 'text-[#E11D48]'
                }`}
              >
                {data.bestLpPool
                  ? `${data.bestLpPool.estNetLpUsd >= 0 ? '+' : ''}$${data.bestLpPool.estNetLpUsd.toLocaleString()}`
                  : 'N/A'}
              </div>
              <div className="mt-1 truncate font-mono text-[11px] text-[#534D70]">
                {data.bestLpPool
                  ? `Fees $${data.bestLpPool.estPeriodFeesUsd} - IL $${data.bestLpPool.estimatedIlUsd}`
                  : 'No eligible pools'}
              </div>
            </div>
          </div>

          {/* Solana DEX Side-by-Side Execution & LP Comparison */}
          <section className="desk-card rounded-2xl p-4 sm:p-6">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2 border-b border-[#E4E0F2] pb-3">
              <div>
                <h2 className="font-display text-lg font-bold text-[#151226]">
                  Solana Pools Side-by-Side: Basis Spread, Safe Order Size &amp; LP Net Yield
                </h2>
                <p className="text-xs text-[#534D70]">
                  Calculated for a ${data.params.orderUsd.toLocaleString()} position over {data.params.lpDays} days.
                </p>
              </div>
              <div className="flex flex-wrap gap-2">
                {data.siblingLinks?.nchedoAudit && (
                  <a
                    href={data.siblingLinks.nchedoAudit}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 rounded-xl border border-[#E4E0F2] bg-[#F7F6FB] px-3 py-1.5 text-xs font-semibold text-[#151226] hover:border-[#4F46E5]"
                  >
                    <Shield className="h-3.5 w-3.5 text-[#2563EB]" />
                    Guard Swap in Nchedo
                    <ExternalLink className="h-3 w-3" />
                  </a>
                )}
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full min-w-[780px] text-left text-xs">
                <thead>
                  <tr className="border-b border-[#E4E0F2] font-mono text-[10px] uppercase text-[#534D70]">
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
                <tbody className="divide-y divide-[#F0EDF8] font-mono text-[11px] tabular-nums">
                  {(data.pools || []).map((p) => (
                    <tr key={p.poolAddress} className="hover:bg-[#F7F6FB]">
                      <td className="py-2.5 pr-3 font-sans">
                        <div className="font-bold text-[#151226]">{p.name}</div>
                        <div className="font-mono text-[10px] text-[#534D70]">
                          {p.dexId} · Fee {p.feeTierPct}% · Vol/TVL {p.volumeToTvlRatio}x
                        </div>
                      </td>
                      <td className="py-2.5 pr-3 text-right font-semibold text-[#151226]">
                        ${p.dexPriceUsd < 0.01 ? p.dexPriceUsd.toFixed(7) : p.dexPriceUsd.toFixed(4)}
                      </td>
                      <td
                        className={`py-2.5 pr-3 text-right font-bold ${
                          Math.abs(p.basisBps) <= 25
                            ? 'text-[#059669]'
                            : p.basisBps > 25
                              ? 'text-amber-700'
                              : 'text-[#4F46E5]'
                        }`}
                      >
                        {p.basisBps >= 0 ? '+' : ''}
                        {p.basisBps} bps
                      </td>
                      <td className="py-2.5 pr-3 text-right text-[#151226]">${p.reserveUsd.toLocaleString()}</td>
                      <td className="py-2.5 pr-3 text-right text-[#534D70]">
                        ${p.safeMaxOrder1PctUsd.toLocaleString()}
                      </td>
                      <td className="py-2.5 pr-3 text-right text-[#059669]">
                        +${p.estPeriodFeesUsd.toLocaleString()} ({p.estFeeAprPct}% APR)
                      </td>
                      <td
                        className={`py-2.5 pr-3 text-right font-bold ${
                          p.estNetLpUsd >= 0 ? 'text-[#059669]' : 'text-[#E11D48]'
                        }`}
                      >
                        {p.estNetLpUsd >= 0 ? '+' : ''}${p.estNetLpUsd.toLocaleString()} ({p.estNetLpPct}%)
                      </td>
                      <td className="py-2.5 text-right">
                        {p.lpVerdict === 'FEES_OUTPACE_IL' ? (
                          <span className="inline-flex items-center gap-1 rounded-md bg-emerald-50 px-2 py-0.5 text-[10px] font-bold text-emerald-700">
                            <CheckCircle2 className="h-3 w-3" /> FEES &gt; IL
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 rounded-md bg-rose-50 px-2 py-0.5 text-[10px] font-bold text-rose-700">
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

          {/* Global CEX Orderbook Reference Depth (for RWA stocks!) */}
          {data.reference?.cexTickers?.length > 0 && (
            <section className="desk-card rounded-2xl p-4 sm:p-6">
              <div className="mb-3 flex items-center gap-2 border-b border-[#E4E0F2] pb-2.5">
                <TrendingUp className="h-4 w-4 text-[#4F46E5]" />
                <h3 className="font-display text-base font-bold text-[#151226]">
                  CoinGecko Global RWA Tickers &amp; 2% Orderbook Depth Benchmark
                </h3>
              </div>
              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
                {data.reference.cexTickers.map((tk, idx) => (
                  <div
                    key={`${tk.venue}-${tk.pair}-${idx}`}
                    className="rounded-xl border border-[#E4E0F2] bg-[#F7F6FB] p-3 text-xs"
                  >
                    <div className="flex items-center justify-between">
                      <span className="font-bold text-[#151226]">{tk.venue}</span>
                      <span className="font-mono text-[11px] font-bold text-[#4F46E5]">${tk.priceUsd}</span>
                    </div>
                    <div className="mt-1 font-mono text-[10px] text-[#534D70]">
                      {tk.pair} · Vol ${tk.volume24hUsd.toLocaleString()} · Spread {tk.spreadPct}%
                    </div>
                    {(tk.costToMoveUp2PctUsd || tk.costToMoveDown2PctUsd) && (
                      <div className="mt-1 font-mono text-[10px] text-[#059669]">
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
        <div className="desk-card flex items-center justify-center gap-2.5 rounded-2xl p-12 text-xs font-medium text-[#534D70]">
          <Activity className="h-4 w-4 animate-spin text-[#4F46E5]" />
          Loading live RWA reference prices, Solana pool reserves, and OHLCV volatility...
        </div>
      )}
    </div>
  );
}
