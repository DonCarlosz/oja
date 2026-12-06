export const DEFAULT_OJA_TAB = 'backtest';

export function parseOjaRoute(pathname = '/', search = '') {
  const cleanPath = String(pathname || '/').replace(/\/+$/, '') || '/';
  const params = new URLSearchParams(search || '');

  if (cleanPath === '/rwa-lp') {
    return {
      tab: 'rwa-lp',
      asset: params.get('asset') || 'nvidia',
      orderUsd: params.get('size') || '10000',
      lpDays: params.get('days') || '30',
      strategy: 'momentum_breakout',
      mint: '',
      wallet: '',
      from: params.get('from') || '',
      needsNormalize: false,
    };
  }

  if (cleanPath === '/slippage') {
    return {
      tab: 'slippage',
      asset: 'nvidia',
      orderUsd: '10000',
      lpDays: '30',
      strategy: 'momentum_breakout',
      mint: '',
      wallet: params.get('wallet') || '',
      from: params.get('from') || '',
      needsNormalize: false,
    };
  }

  if (cleanPath === '/backtest') {
    return {
      tab: 'backtest',
      asset: 'nvidia',
      orderUsd: '10000',
      lpDays: '30',
      strategy: params.get('strategy') || 'momentum_breakout',
      mint: params.get('mint') || '',
      wallet: '',
      from: params.get('from') || '',
      needsNormalize: false,
    };
  }

  // Legacy query deep links
  const legacyWallet = params.get('wallet') || '';
  if (legacyWallet) {
    return {
      tab: 'slippage',
      asset: 'nvidia',
      orderUsd: '10000',
      lpDays: '30',
      strategy: 'momentum_breakout',
      mint: '',
      wallet: legacyWallet,
      from: params.get('from') || '',
      needsNormalize: true,
    };
  }

  return {
    tab: DEFAULT_OJA_TAB,
    asset: 'nvidia',
    orderUsd: '10000',
    lpDays: '30',
    strategy: params.get('strategy') || 'momentum_breakout',
    mint: params.get('mint') || '',
    wallet: '',
    from: params.get('from') || '',
    needsNormalize: false,
  };
}

export function buildOjaUrl({
  tab = DEFAULT_OJA_TAB,
  strategy = '',
  mint = '',
  asset = '',
  orderUsd = '',
  lpDays = '',
  wallet = '',
} = {}) {
  const sp = new URLSearchParams();
  if (tab === 'rwa-lp') {
    if (asset) sp.set('asset', asset);
    if (orderUsd) sp.set('size', String(orderUsd));
    if (lpDays) sp.set('days', String(lpDays));
    const qs = sp.toString();
    return qs ? `/rwa-lp?${qs}` : '/rwa-lp';
  }
  if (tab === 'slippage') {
    if (wallet) sp.set('wallet', wallet);
    const qs = sp.toString();
    return qs ? `/slippage?${qs}` : '/slippage';
  }
  if (strategy) sp.set('strategy', strategy);
  if (mint) sp.set('mint', mint);
  const qs = sp.toString();
  return qs ? `/backtest?${qs}` : '/backtest';
}

export function syncOjaUrl(route, { replace = false } = {}) {
  if (typeof window === 'undefined') return;
  const target = buildOjaUrl(route);
  const current = `${window.location.pathname}${window.location.search}`;
  if (current === target) return;
  if (replace) {
    window.history.replaceState(null, '', target);
  } else {
    window.history.pushState(null, '', target);
  }
}
