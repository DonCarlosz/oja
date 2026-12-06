import React, { useState } from 'react';
import { ChevronDown, ChevronUp, Database, ExternalLink } from 'lucide-react';

export function CoinGeckoBadge({ compact = false }) {
  return (
    <a
      href="https://www.coingecko.com/en/api"
      target="_blank"
      rel="noreferrer"
      className="inline-flex items-center gap-1.5 rounded border border-[#D7D3C8] bg-[#FAF9F5] px-2.5 py-1 font-mono text-[11px] font-semibold text-[#18181B] transition hover:border-[#B45309] hover:text-[#B45309]"
    >
      <span className="h-1.5 w-1.5 rounded-full bg-[#D97706]" />
      <span>{compact ? 'CoinGecko API' : 'Data by CoinGecko API'}</span>
      <ExternalLink className="h-3 w-3 opacity-70" />
    </a>
  );
}

export function ProvenanceDrawer({ provenance }) {
  const [open, setOpen] = useState(false);
  const citations = provenance?.citations || [];
  if (!citations.length) return null;

  return (
    <div className="desk-card rounded-lg p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 font-mono text-[11px] text-[#57534E]">
          <Database className="h-3.5 w-3.5 text-[#B45309]" />
          <span>
            Verified from <strong className="text-[#18181B]">{citations.length}</strong> live CoinGecko API calls
          </span>
        </div>
        <button
          type="button"
          onClick={() => setOpen((v) => !v)}
          className="inline-flex items-center gap-1 font-mono text-[11px] font-semibold text-[#B45309] hover:underline cursor-pointer"
        >
          {open ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
          {open ? 'Hide Provenance Log' : 'Inspect API Provenance'}
        </button>
      </div>

      {open && (
        <div className="mt-3 grid grid-cols-1 gap-2 border-t border-[#E5E2D9] pt-3 font-mono text-[11px] sm:grid-cols-2 lg:grid-cols-3">
          {citations.map((c) => (
            <a
              key={`${c.callId}-${c.endpoint}`}
              href={c.docsUrl || 'https://docs.coingecko.com'}
              target="_blank"
              rel="noreferrer"
              className="rounded border border-[#E5E2D9] bg-[#FAF9F5] px-3 py-2 transition hover:border-[#18181B]"
            >
              <div className="flex items-center justify-between">
                <strong className="text-[#B45309]">{c.callId}</strong>
                <span className="text-[#57534E]">
                  {c.latencyMs}ms · {c.cacheHit ? 'CACHE' : 'LIVE'}
                </span>
              </div>
              <div className="mt-0.5 truncate text-[#18181B]">{c.endpoint}</div>
              {c.summary && <div className="mt-0.5 truncate text-[10px] text-[#57534E]">{c.summary}</div>}
            </a>
          ))}
        </div>
      )}
    </div>
  );
}

export function AttributionFooter({ disclaimer }) {
  return (
    <footer className="mt-12 border-t border-[#D7D3C8] bg-[#FAF9F5] py-6 text-xs text-[#57534E]">
      <div className="mx-auto w-full max-w-[1440px] px-4 sm:px-6 lg:px-10">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex flex-wrap items-center gap-3">
            <CoinGeckoBadge />
            <a
              href="https://www.geckoterminal.com"
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1 font-mono text-[11px] text-[#57534E] hover:text-[#18181B]"
            >
              <span>On-chain data by CoinGecko API / GeckoTerminal</span>
              <ExternalLink className="h-3 w-3" />
            </a>
          </div>
          <div className="flex items-center gap-2 font-mono text-[11px] text-[#57534E]">
            <span className="h-2 w-2 rotate-45 bg-[#D97706]" />
            <span>Oja (Yoruba: Market / Trading Floor) · Qelvo Solana Suite</span>
          </div>
        </div>
        <p className="mt-3 max-w-5xl leading-relaxed text-[#78716C]">
          {disclaimer ||
            'Backtest returns, slippage estimates, basis spreads, and impermanent loss projections are computed by Oja from live CoinGecko API market data and are not official CoinGecko fields or financial advice.'}
        </p>
      </div>
    </footer>
  );
}
