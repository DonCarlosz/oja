import React, { useEffect, useState } from 'react';
import {
  Activity,
  Film,
  Lock,
  PlusCircle,
  Search,
  Shield,
  TrendingDown,
  TrendingUp,
  Wallet,
} from 'lucide-react';
import { ojaApi } from '../lib/api.js';
import { shortAddress } from '../lib/wallet.js';
import { useLivePolling } from '../lib/useLivePolling.js';
import { LivePulseBar } from './LivePulseBar.jsx';
import { ProvenanceDrawer } from './CoinGeckoAttribution.jsx';

function paperStorageKey(addr) {
  return addr ? `oja_paper_trades_${addr}` : 'oja_paper_trades_guest';
}

function loadLocalPaperTrades(addr) {
  if (typeof window === 'undefined') return [];
  try {
    const raw = JSON.parse(window.localStorage.getItem(paperStorageKey(addr)) || '[]');
    return Array.isArray(raw) ? raw : [];
  } catch {
    return [];
  }
}

function saveLocalPaperTrades(addr, trades) {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(paperStorageKey(addr), JSON.stringify((trades || []).slice(0, 25)));
  } catch {
    // ignore
  }
}

function mergePaperTrades(serverTrades, localTrades) {
  const byId = new Map();
  for (const t of localTrades || []) {
    if (t?.id) byId.set(t.id, t);
  }
  for (const t of serverTrades || []) {
    if (t?.id) byId.set(t.id, t);
  }
  return [...byId.values()].sort((a, b) => Date.parse(b.createdAt || 0) - Date.parse(a.createdAt || 0));
}

export function SlippageAndPaperView({
  assets = [],
  initialWallet = '',
  wallet,
  onConnectWallet,
  onSyncRoute,
}) {
  const [sampleTraders, setSampleTraders] = useState([]);
  const [walletInput, setWalletInput] = useState(initialWallet || '');
  const [auditData, setAuditData] = useState(null);
  const [loadingAudit, setLoadingAudit] = useState(false);
  const [auditError, setAuditError] = useState('');

  const [paperAsset, setPaperAsset] = useState('nvidia');
  const [paperSide, setPaperSide] = useState('LONG');
  const [paperSizeUsd, setPaperSizeUsd] = useState('2500');
  const [paperTrades, setPaperTrades] = useState(() => loadLocalPaperTrades(wallet?.address || ''));
  const [loggingTrade, setLoggingTrade] = useState(false);
  const [paperError, setPaperError] = useState('');

  const isWalletConnected = Boolean(wallet?.address);

  const runWalletAudit = async (addr) => {
    const target = String(addr || '').trim();
    if (!target || target.length < 32) {
      setAuditError('Enter a valid Solana wallet address to audit execution quality.');
      return;
    }
    setLoadingAudit(true);
    setAuditError('');
    setWalletInput(target);
    onSyncRoute?.({ wallet: target });
    try {
      const res = await ojaApi.auditWalletSlippage(target);
      setAuditData(res);
    } catch (err) {
      setAuditError(err.message || 'Could not audit wallet swap fills.');
    } finally {
      setLoadingAudit(false);
    }
  };

  const refreshPaperTrades = async () => {
    try {
      const res = await ojaApi.listPaperTrades(wallet?.address || '');
      setPaperTrades((prev) => {
        const merged = mergePaperTrades(res.trades || [], prev);
        saveLocalPaperTrades(wallet?.address || '', merged);
        return merged;
      });
      return true;
    } catch {
      return false;
    }
  };

  useEffect(() => {
    setPaperTrades(loadLocalPaperTrades(wallet?.address || ''));
    refreshPaperTrades();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [wallet?.address]);

  useEffect(() => {
    let active = true;
    ojaApi
      .getSampleTraders()
      .then((res) => {
        if (!active) return;
        const list = res.traders || [];
        setSampleTraders(list);
        if (initialWallet) runWalletAudit(initialWallet);
        else if (list[0]?.wallet) runWalletAudit(list[0].wallet);
      })
      .catch(() => {
        if (active && initialWallet) runWalletAudit(initialWallet);
      });
    return () => {
      active = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const paperPoll = useLivePolling(refreshPaperTrades, {
    intervalMs: 20_000,
    enabled: paperTrades.length > 0,
  });

  const handleLogPaperOrder = async (e) => {
    e.preventDefault();
    if (!wallet?.address) {
      setPaperError('Connect your Solana wallet first to log and track paper positions.');
      return;
    }
    setLoggingTrade(true);
    setPaperError('');
    try {
      const res = await ojaApi.createPaperTrade({
        walletAddress: wallet.address,
        assetId: paperAsset,
        side: paperSide,
        sizeUsd: Number(paperSizeUsd),
      });
      if (res.trade) {
        setPaperTrades((prev) => {
          const next = [res.trade, ...prev.filter((x) => x.id !== res.trade.id)];
          saveLocalPaperTrades(wallet.address, next);
          return next;
        });
      }
    } catch (err) {
      setPaperError(err.message || 'Could not log paper order.');
    } finally {
      setLoggingTrade(false);
    }
  };

  const s = auditData?.summary;

  return (
    <div className="space-y-6">
      {/* Full-Width Top Wallet Audit Console */}
      <section className="desk-ledger rounded-lg p-4 sm:p-6">
        <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[#E5E2D9] pb-4">
          <div className="max-w-3xl">
            <div className="font-mono text-[10px] font-bold uppercase tracking-widest text-[#B45309]">
              DESK 03 · WALLET EXECUTION-QUALITY (&ldquo;HIDDEN SLIPPAGE&rdquo;) AUDIT
            </div>
            <h1 className="mt-1 font-display text-2xl font-bold tracking-tight text-[#18181B] sm:text-3xl">
              Compare Real Solana Swap Fills Against CoinGecko Market Midpoints
            </h1>
            <p className="mt-1 text-xs leading-relaxed text-[#57534E]">
              Audits historical wallet trades via CoinGecko On-Chain Wallet Trades against the exact pool OHLCV market
              midpoint at each swap&apos;s block timestamp, totaling hidden slippage cost in USD and basis points.
            </p>
          </div>
          <LivePulseBar isSyncing={loadingAudit || paperPoll.isSyncing} />
        </div>

        {sampleTraders.length > 0 && (
          <div className="mt-4">
            <div className="mb-2 font-mono text-[10px] font-bold uppercase text-[#78716C]">
              1-Click Live Active Solana Traders (Discovered Now via CoinGecko Trades):
            </div>
            <div className="flex flex-wrap gap-2">
              {sampleTraders.map((tr) => (
                <button
                  key={tr.wallet}
                  type="button"
                  onClick={() => runWalletAudit(tr.wallet)}
                  className={`inline-flex items-center gap-1.5 rounded border px-3 py-1.5 font-mono text-xs font-semibold transition cursor-pointer ${
                    auditData?.walletAddress === tr.wallet
                      ? 'border-[#18181B] bg-[#18181B] text-[#FAF9F5]'
                      : 'border-[#D7D3C8] bg-[#FAF9F5] text-[#18181B] hover:border-[#18181B]'
                  }`}
                >
                  <span>{tr.label}</span>
                  <span
                    className={`text-[10px] ${
                      auditData?.walletAddress === tr.wallet ? 'text-[#F59E0B]' : 'text-[#78716C]'
                    }`}
                  >
                    {shortAddress(tr.wallet)}
                  </span>
                </button>
              ))}
            </div>
          </div>
        )}

        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (!isWalletConnected) {
              setAuditError('Connect your Solana wallet above to audit custom wallet addresses.');
              return;
            }
            runWalletAudit(walletInput);
          }}
          className="mt-4 flex flex-col gap-2 sm:flex-row"
        >
          <input
            type="text"
            disabled={!isWalletConnected}
            value={walletInput}
            onChange={(e) => setWalletInput(e.target.value)}
            placeholder={
              isWalletConnected
                ? 'Paste any Solana trader wallet address to audit hidden slippage...'
                : 'Connect Solana wallet to inspect any custom wallet (or click live traders above)...'
            }
            className="flex-1 rounded border border-[#D7D3C8] bg-[#FAF9F5] px-3.5 py-2.5 font-mono text-xs text-[#18181B] disabled:cursor-not-allowed disabled:opacity-65 focus:border-[#18181B] focus:bg-white focus:outline-none"
          />
          {isWalletConnected ? (
            <button
              type="submit"
              disabled={loadingAudit}
              className="inline-flex shrink-0 items-center justify-center gap-1.5 rounded bg-[#18181B] px-5 py-2.5 font-mono text-xs font-bold uppercase text-[#FAF9F5] transition hover:bg-[#27272A] disabled:opacity-50 cursor-pointer"
            >
              <Search className="h-3.5 w-3.5 text-[#F59E0B]" />
              {loadingAudit ? 'Auditing Fills...' : 'Audit Wallet Slippage'}
            </button>
          ) : (
            <button
              type="button"
              onClick={onConnectWallet}
              className="inline-flex shrink-0 items-center justify-center gap-1.5 rounded border border-[#18181B] bg-white px-4 py-2.5 font-mono text-xs font-bold text-[#18181B] hover:bg-[#18181B] hover:text-white cursor-pointer"
            >
              <Lock className="h-3.5 w-3.5 text-[#D97706]" />
              Connect Wallet for Custom Audit
            </button>
          )}
        </form>

        {auditError && (
          <div className="mt-3 rounded border border-rose-300 bg-rose-50 px-3.5 py-2.5 text-xs font-medium text-[#BE123C]">
            {auditError}
          </div>
        )}
      </section>

      {s && (
        <>
          <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 lg:grid-cols-4">
            <div className="desk-card rounded-lg p-4">
              <div className="font-mono text-[10px] font-bold uppercase text-[#78716C]">Execution Grade</div>
              <div className="mt-1 flex items-baseline gap-2">
                <span
                  className={`font-display text-3xl font-extrabold ${
                    ['A', 'B'].includes(s.executionGrade)
                      ? 'text-[#047857]'
                      : s.executionGrade === 'C'
                        ? 'text-[#B45309]'
                        : 'text-[#BE123C]'
                  }`}
                >
                  {s.executionGrade}
                </span>
                <span className="font-mono text-xs text-[#57534E]">
                  ({s.volumeWeightedSlippageBps >= 0 ? '+' : ''}
                  {s.volumeWeightedSlippageBps} bps avg)
                </span>
              </div>
              <div className="mt-1 font-mono text-[11px] text-[#57534E]">
                {s.benchmarkedFills} benchmarked / {s.totalFillsReturned} total fills
              </div>
            </div>

            <div className="desk-card rounded-lg p-4">
              <div className="font-mono text-[10px] font-bold uppercase text-[#78716C]">
                Net Hidden Slippage Cost
              </div>
              <div
                className={`mt-1 font-mono text-2xl font-bold tabular-nums ${
                  s.netHiddenSlippageUsd <= 0 ? 'text-[#047857]' : 'text-[#BE123C]'
                }`}
              >
                {s.netHiddenSlippageUsd > 0 ? '-' : '+'}${Math.abs(s.netHiddenSlippageUsd).toFixed(2)}
              </div>
              <div className="mt-1 font-mono text-[11px] text-[#57534E]">
                Gross leak on unfavorable fills: ${s.totalNegativeLeakUsd.toFixed(2)}
              </div>
            </div>

            <div className="desk-card rounded-lg p-4">
              <div className="font-mono text-[10px] font-bold uppercase text-[#78716C]">
                Audited Swap Volume
              </div>
              <div className="mt-1 font-mono text-2xl font-bold text-[#18181B] tabular-nums">
                ${s.totalAuditedVolumeUsd.toLocaleString()}
              </div>
              <div className="mt-1 font-mono text-[11px] text-[#57534E]">
                Anomalous flagged fills: {s.anomalousFills}
              </div>
            </div>

            <div className="desk-card rounded-lg p-4">
              <div className="font-mono text-[10px] font-bold uppercase text-[#78716C]">
                Cross-App Risk Actions
              </div>
              <div className="mt-2 flex flex-wrap gap-1.5">
                {auditData.siblingLinks?.nchedoTreasury && (
                  <a
                    href={auditData.siblingLinks.nchedoTreasury}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 rounded bg-[#18181B] px-2.5 py-1.5 font-mono text-[11px] font-bold text-[#FAF9F5] hover:bg-[#27272A]"
                  >
                    <Shield className="h-3 w-3 text-[#F59E0B]" /> Guard in Nchedo
                  </a>
                )}
                {auditData.siblingLinks?.efuaBroadcast && (
                  <a
                    href={auditData.siblingLinks.efuaBroadcast}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 rounded border border-[#D7D3C8] bg-[#FAF9F5] px-2.5 py-1.5 font-mono text-[11px] font-bold text-[#18181B] hover:border-[#18181B]"
                  >
                    <Film className="h-3 w-3 text-[#B45309]" /> Broadcast
                  </a>
                )}
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
            <section className="desk-card rounded-lg p-4 sm:p-5 lg:col-span-4">
              <h3 className="mb-3 border-b border-[#E5E2D9] pb-2.5 font-display text-base font-bold text-[#18181B]">
                Execution Quality by Solana DEX
              </h3>
              {auditData.venueBreakdown?.length ? (
                <div className="space-y-2.5">
                  {auditData.venueBreakdown.map((v) => (
                    <div
                      key={v.dex}
                      className="rounded border border-[#E5E2D9] bg-[#FAF9F5] px-3.5 py-2.5 text-xs"
                    >
                      <div className="flex items-center justify-between font-mono">
                        <span className="font-bold uppercase text-[#18181B]">{v.dex}</span>
                        <span
                          className={`font-bold ${
                            v.avgSlippageBps <= 25 ? 'text-[#047857]' : 'text-[#BE123C]'
                          }`}
                        >
                          {v.avgSlippageBps >= 0 ? '+' : ''}
                          {v.avgSlippageBps} bps
                        </span>
                      </div>
                      <div className="mt-1 flex justify-between font-mono text-[10px] text-[#57534E]">
                        <span>
                          {v.fills} fills · ${v.volumeUsd.toLocaleString()} vol
                        </span>
                        <span>Cost: ${v.slippageUsd.toFixed(2)}</span>
                      </div>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="text-xs text-[#57534E]">No matched OHLCV fills found for this wallet window.</p>
              )}
            </section>

            <section className="desk-card rounded-lg p-4 sm:p-5 lg:col-span-8">
              <h3 className="mb-3 border-b border-[#E5E2D9] pb-2.5 font-display text-base font-bold text-[#18181B]">
                Historical Fills vs. CoinGecko OHLCV Midpoint
              </h3>
              <div className="overflow-x-auto">
                <table className="w-full min-w-[600px] text-left text-xs">
                  <thead>
                    <tr className="border-b border-[#E5E2D9] font-mono text-[10px] uppercase text-[#78716C]">
                      <th className="py-2 pr-2">Side / Pair</th>
                      <th className="py-2 pr-2">DEX</th>
                      <th className="py-2 pr-2 text-right">Volume</th>
                      <th className="py-2 pr-2 text-right">Fill vs Mid</th>
                      <th className="py-2 text-right">Slippage</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#F0EDE6] font-mono text-[11px] tabular-nums">
                    {(auditData.fills || []).slice(0, 12).map((f, idx) => (
                      <tr key={`${f.txHash}-${idx}`} className="hover:bg-[#FAF9F5]">
                        <td className="py-2 pr-2">
                          <span
                            className={`mr-1.5 rounded px-1.5 py-0.5 text-[9px] font-bold uppercase ${
                              f.kind === 'buy'
                                ? 'bg-[#ECFDF5] text-[#047857]'
                                : 'bg-[#FFF1F2] text-[#BE123C]'
                            }`}
                          >
                            {f.kind}
                          </span>
                          <span className="font-sans font-semibold text-[#18181B]">
                            {f.fromSymbol} -&gt; {f.toSymbol}
                          </span>
                        </td>
                        <td className="py-2 pr-2 uppercase text-[#57534E]">{f.dex}</td>
                        <td className="py-2 pr-2 text-right text-[#18181B]">${f.volumeUsd.toLocaleString()}</td>
                        <td className="py-2 pr-2 text-right text-[#57534E]">
                          {f.matchedBenchmark
                            ? `$${f.fillPriceUsd.toPrecision(4)} / $${f.marketMidUsd.toPrecision(4)}`
                            : 'Unbenchmarked'}
                        </td>
                        <td
                          className={`py-2 text-right font-bold ${
                            !f.matchedBenchmark
                              ? 'text-[#A8A29E]'
                              : f.slippageBps > 50
                                ? 'text-[#BE123C]'
                                : f.slippageBps < -10
                                  ? 'text-[#047857]'
                                  : 'text-[#18181B]'
                          }`}
                        >
                          {f.matchedBenchmark
                            ? `${f.slippageBps >= 0 ? '+' : ''}${f.slippageBps} bps ($${f.slippageCostUsd.toFixed(2)})`
                            : '--'}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          </div>
        </>
      )}

      {loadingAudit && !auditData && (
        <div className="desk-card flex items-center justify-center gap-2.5 rounded-lg p-10 font-mono text-xs text-[#57534E]">
          <Activity className="h-4 w-4 animate-spin text-[#B45309]" />
          Benchmarking wallet swap fills against live CoinGecko pool OHLCV candles...
        </div>
      )}

      {/* Full-Width Paper Trade Desk */}
      <section className="desk-card rounded-lg p-4 sm:p-6">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2 border-b border-[#E5E2D9] pb-3">
          <div>
            <h2 className="font-display text-lg font-bold text-[#18181B]">
              Paper Trade Desk (Live CoinGecko Mark-to-Market)
            </h2>
            <p className="text-xs text-[#57534E]">
              Practice sizing Solana crypto and tokenized stock positions with realistic upfront 55 bps fee + slippage
              deductions and live CoinGecko PnL tracking.
            </p>
          </div>
          {!isWalletConnected && (
            <button
              type="button"
              onClick={onConnectWallet}
              className="inline-flex items-center gap-1.5 rounded bg-[#18181B] px-3.5 py-2 font-mono text-xs font-bold text-[#FAF9F5] hover:bg-[#27272A] cursor-pointer"
            >
              <Wallet className="h-3.5 w-3.5 text-[#F59E0B]" />
              Connect Wallet to Paper Trade
            </button>
          )}
        </div>

        <form onSubmit={handleLogPaperOrder} className="grid grid-cols-1 gap-3 sm:grid-cols-4">
          <select
            disabled={!isWalletConnected}
            value={paperAsset}
            onChange={(e) => setPaperAsset(e.target.value)}
            className="rounded border border-[#D7D3C8] bg-[#FAF9F5] px-3 py-2.5 font-mono text-xs font-bold text-[#18181B] disabled:cursor-not-allowed disabled:opacity-65 focus:border-[#18181B] focus:outline-none"
          >
            {(assets.length
              ? assets
              : [
                  { id: 'nvidia', symbol: 'NVDAx', name: 'NVIDIA Tokenized Stock' },
                  { id: 'tesla', symbol: 'TSLAx', name: 'Tesla Tokenized Stock' },
                  { id: 'sol', symbol: 'SOL', name: 'Solana' },
                  { id: 'bonk', symbol: 'BONK', name: 'Bonk' },
                  { id: 'jup', symbol: 'JUP', name: 'Jupiter' },
                ]
            ).map((a) => (
              <option key={a.id} value={a.id}>
                {a.symbol} · {a.name}
              </option>
            ))}
          </select>

          <div className="grid grid-cols-2 gap-1.5">
            {['LONG', 'SHORT'].map((sOpt) => (
              <button
                key={sOpt}
                type="button"
                disabled={!isWalletConnected}
                onClick={() => setPaperSide(sOpt)}
                className={`inline-flex items-center justify-center gap-1 rounded border py-2 font-mono text-xs font-bold transition ${
                  !isWalletConnected
                    ? 'cursor-not-allowed border-[#E5E2D9] bg-[#FAF9F5] text-[#A8A29E]'
                    : paperSide === sOpt
                      ? sOpt === 'LONG'
                        ? 'border-[#047857] bg-[#047857] text-white cursor-pointer'
                        : 'border-[#BE123C] bg-[#BE123C] text-white cursor-pointer'
                      : 'border-[#D7D3C8] bg-white text-[#57534E] cursor-pointer'
                }`}
              >
                {sOpt === 'LONG' ? <TrendingUp className="h-3.5 w-3.5" /> : <TrendingDown className="h-3.5 w-3.5" />}
                {sOpt}
              </button>
            ))}
          </div>

          <input
            type="number"
            min="50"
            max="1000000"
            step="any"
            disabled={!isWalletConnected}
            value={paperSizeUsd}
            onChange={(e) => setPaperSizeUsd(e.target.value)}
            placeholder="Order size USD"
            className="rounded border border-[#D7D3C8] bg-[#FAF9F5] px-3 py-2.5 font-mono text-xs font-bold text-[#18181B] disabled:cursor-not-allowed disabled:opacity-65 focus:border-[#18181B] focus:outline-none"
          />

          <button
            type="submit"
            disabled={!isWalletConnected || loggingTrade}
            className="inline-flex items-center justify-center gap-1.5 rounded bg-[#18181B] px-4 py-2.5 font-mono text-xs font-bold uppercase text-[#FAF9F5] transition hover:bg-[#27272A] disabled:cursor-not-allowed disabled:bg-[#D7D3C8] disabled:text-[#78716C] cursor-pointer"
          >
            <PlusCircle className="h-3.5 w-3.5 text-[#F59E0B]" />
            {loggingTrade ? 'Executing Paper Fill...' : 'Log Paper Position'}
          </button>
        </form>

        {paperError && (
          <div className="mt-3 rounded border border-amber-300 bg-[#FFFBEB] px-3.5 py-2 text-xs text-[#92400E]">
            {paperError}
          </div>
        )}

        {paperTrades.length > 0 && (
          <div className="mt-4 overflow-x-auto">
            <table className="w-full min-w-[580px] text-left text-xs">
              <thead>
                <tr className="border-b border-[#E5E2D9] font-mono text-[10px] uppercase text-[#78716C]">
                  <th className="py-2 pr-2">Asset / Side</th>
                  <th className="py-2 pr-2 text-right">Size</th>
                  <th className="py-2 pr-2 text-right">Entry Price</th>
                  <th className="py-2 pr-2 text-right">Live Price</th>
                  <th className="py-2 text-right">Net Mark-to-Market PnL</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F0EDE6] font-mono text-[11px] tabular-nums">
                {paperTrades.slice(0, 10).map((pt) => (
                  <tr key={pt.id}>
                    <td className="py-2 pr-2">
                      <span
                        className={`mr-1.5 rounded px-1.5 py-0.5 text-[9px] font-bold ${
                          pt.side === 'LONG' ? 'bg-[#ECFDF5] text-[#047857]' : 'bg-[#FFF1F2] text-[#BE123C]'
                        }`}
                      >
                        {pt.side}
                      </span>
                      <strong className="font-sans text-[#18181B]">{pt.symbol}</strong>
                    </td>
                    <td className="py-2 pr-2 text-right text-[#18181B]">${Number(pt.sizeUsd).toLocaleString()}</td>
                    <td className="py-2 pr-2 text-right text-[#57534E]">
                      ${Number(pt.entryPriceUsd).toPrecision(5)}
                    </td>
                    <td className="py-2 pr-2 text-right text-[#18181B]">
                      ${Number(pt.currentPriceUsd || pt.entryPriceUsd).toPrecision(5)}
                    </td>
                    <td
                      className={`py-2 text-right font-bold ${
                        Number(pt.netPnlUsd) >= 0 ? 'text-[#047857]' : 'text-[#BE123C]'
                      }`}
                    >
                      {Number(pt.netPnlUsd) >= 0 ? '+' : ''}${Number(pt.netPnlUsd).toFixed(2)} ({pt.netReturnPct}%)
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {auditData?.provenance && <ProvenanceDrawer provenance={auditData.provenance} />}
    </div>
  );
}
