import React, { useState } from 'react';
import { ChevronDown, ChevronUp, Database, ExternalLink, TrendingUp } from 'lucide-react';

export function CoinGeckoBadge({ compact = false }) {
  return (
    <a
      href="https://www.coingecko.com/en/api"
      target="_blank"
      rel="noreferrer"
      className="inline-flex items-center gap-1.5 rounded-full border border-[#4F46E5]/30 bg-[#EEF2FF] px-3 py-1 text-xs font-semibold text-[#4338CA] transition hover:border-[#4F46E5]"
    >
      <span className="h-2 w-2 rounded-full bg-[#4F46E5]" />
      <span>{compact ? 'CoinGecko API' : 'Data by CoinGecko API'}</span>
      <ExternalLink className="h-3 w-3 opacity-80" />
    </a>
  );
}

export function ProvenanceDrawer({ provenance }) {
  const [open, setOpen] = useState(false);
  const citations = provenance?.citations || [];
  if (!citations.length) return null;

  return (
    <div className="desk-card rounded-2xl p-4 sm:p-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 font-mono text-xs text-[#534D70]">
          <Database className="h-3.5 w-3.5 text-[#4F46E5]" />
          <span>
            Verified from <strong className="text-[#151226]">{citations.length}</strong> live CoinGecko API calls
          </span>
        </div>
        <button
          type="button"
          onClick={() => setOpen((v) => !v)}
          className="inline-flex items-center gap-1 font-mono text-[11px] font-semibold text-[#4F46E5] hover:underline cursor-pointer"
        >
          {open ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
          {open ? 'Hide Provenance Log' : 'Inspect API Provenance'}
        </button>
      </div>

      {open && (
        <div className="mt-3 grid grid-cols-1 gap-2 border-t border-[#E4E0F2] pt-3 font-mono text-[11px] sm:grid-cols-2 lg:grid-cols-3">
          {citations.map((c) => (
            <a
              key={`${c.callId}-${c.endpoint}`}
              href={c.docsUrl || 'https://docs.coingecko.com'}
              target="_blank"
              rel="noreferrer"
              className="rounded-xl border border-[#E4E0F2] bg-[#F7F6FB] px-3 py-2 transition hover:border-[#4F46E5]"
            >
              <div className="flex items-center justify-between">
                <strong className="text-[#4F46E5]">{c.callId}</strong>
                <span className="text-[#534D70]">
                  {c.latencyMs}ms · {c.cacheHit ? 'CACHE' : 'LIVE'}
                </span>
              </div>
              <div className="mt-0.5 truncate text-[#151226]">{c.endpoint}</div>
              {c.summary && <div className="mt-0.5 truncate text-[10px] text-[#534D70]">{c.summary}</div>}
            </a>
          ))}
        </div>
      )}
    </div>
  );
}

export function AttributionFooter({ disclaimer }) {
  return (
    <footer className="mt-12 border-t border-[#E4E0F2] bg-white py-6 text-xs text-[#534D70]">
      <div className="mx-auto w-full max-w-[1440px] px-4 sm:px-6 lg:px-10">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex flex-wrap items-center gap-3">
            <CoinGeckoBadge />
            <a
              href="https://www.geckoterminal.com"
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1 text-[#534D70] hover:text-[#151226]"
            >
              <span>On-chain data by CoinGecko API / GeckoTerminal</span>
              <ExternalLink className="h-3 w-3" />
            </a>
          </div>
          <div className="flex items-center gap-1.5 text-[#534D70]">
            <TrendingUp className="h-3.5 w-3.5 text-[#4F46E5]" />
            <span>Oja (Yoruba: Market / Trading Floor) · Powered by open-source Qelvo analytics engine</span>
          </div>
        </div>
        <p className="mt-3 max-w-5xl leading-relaxed text-[#534D70]/90">
          {disclaimer ||
            'Backtest returns, slippage estimates, basis spreads, and impermanent loss projections are computed by Oja from live CoinGecko API market data and are not official CoinGecko fields or financial advice.'}
        </p>
      </div>
    </footer>
  );
}
