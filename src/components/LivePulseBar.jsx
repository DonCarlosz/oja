import React from 'react';

export function LivePulseBar({ isSyncing = false }) {
  return (
    <span
      className="inline-flex items-center gap-1.5 rounded-full border border-[#E4E0F2] bg-white px-2.5 py-1 text-[11px] font-semibold text-[#151226]"
      title="Live CoinGecko market data"
    >
      <span className="relative flex h-2 w-2">
        <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-[#4F46E5] opacity-75" />
        <span
          className={`relative inline-flex h-2 w-2 rounded-full ${
            isSyncing ? 'bg-[#7C3AED]' : 'bg-[#059669]'
          }`}
        />
      </span>
      <span>Live</span>
    </span>
  );
}
