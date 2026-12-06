import React from 'react';

export function LivePulseBar({ isSyncing = false }) {
  return (
    <span
      className="inline-flex items-center gap-1.5 rounded border border-[#D7D3C8] bg-[#FAF9F5] px-2.5 py-1 font-mono text-[10px] font-semibold uppercase tracking-wider text-[#18181B]"
      title="Live CoinGecko market data"
    >
      <span className="relative flex h-2 w-2">
        <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-[#D97706] opacity-75" />
        <span
          className={`relative inline-flex h-2 w-2 rounded-full ${
            isSyncing ? 'bg-[#D97706]' : 'bg-[#047857]'
          }`}
        />
      </span>
      <span>Live</span>
    </span>
  );
}
