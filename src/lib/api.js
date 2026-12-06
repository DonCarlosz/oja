const API_BASE = (import.meta.env.VITE_API_BASE_URL || '').replace(/\/+$/, '');

async function request(path, options = {}) {
  const res = await fetch(`${API_BASE}${path}`, {
    headers: { 'Content-Type': 'application/json', ...(options.headers || {}) },
    ...options,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || data.message || `Request failed (${res.status})`);
  return data;
}

export const ojaApi = {
  getConfig: () => request('/api/config'),
  runBacktest: (payload) => request('/api/backtest/run', { method: 'POST', body: JSON.stringify(payload) }),
  getRwaLpAnalysis: ({ asset = 'nvidia', orderUsd = 10000, lpDays = 30 }) => {
    const sp = new URLSearchParams({ asset, orderUsd: String(orderUsd), lpDays: String(lpDays) });
    return request(`/api/rwa-lp?${sp.toString()}`);
  },
  getSampleTraders: () => request('/api/slippage/sample-traders'),
  auditWalletSlippage: (walletAddress) =>
    request(`/api/slippage/wallet/${encodeURIComponent(walletAddress)}`),
  listPaperTrades: (walletAddress = '') => {
    const qs = walletAddress ? `?wallet=${encodeURIComponent(walletAddress)}` : '';
    return request(`/api/paper-trades${qs}`);
  },
  createPaperTrade: (payload) =>
    request('/api/paper-trades', { method: 'POST', body: JSON.stringify(payload) }),
  prepareMemoProof: (payload) =>
    request('/api/solana/attest/prepare', { method: 'POST', body: JSON.stringify(payload) }),
  confirmMemoProof: (payload) =>
    request('/api/solana/attest/confirm', { method: 'POST', body: JSON.stringify(payload) }),
};
