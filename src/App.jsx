import React, { useEffect, useState } from 'react';
import { BarChart2, Layers, Menu, Scale, Wallet, X } from 'lucide-react';
import { ojaApi } from './lib/api.js';
import { parseOjaRoute, syncOjaUrl } from './lib/router.js';
import {
  connectSolanaWallet,
  disconnectSolanaWallet,
  eagerReconnectSolanaWallet,
  shortAddress,
  subscribeSolanaWalletEvents,
} from './lib/wallet.js';
import { AttributionFooter, CoinGeckoBadge } from './components/CoinGeckoAttribution.jsx';
import { BacktestView } from './components/BacktestView.jsx';
import { RwaLpView } from './components/RwaLpView.jsx';
import { SlippageAndPaperView } from './components/SlippageAndPaperView.jsx';

export default function App() {
  const initialRoute = parseOjaRoute(window.location.pathname, window.location.search);

  const [activeTab, setActiveTab] = useState(initialRoute.tab);
  const [config, setConfig] = useState(null);
  const [wallet, setWallet] = useState(null);
  const [walletNotice, setWalletNotice] = useState('');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const [backtestParams, setBacktestParams] = useState({
    strategy: initialRoute.strategy,
    mint: initialRoute.mint,
  });
  const [rwaParams, setRwaParams] = useState({
    asset: initialRoute.asset,
    orderUsd: initialRoute.orderUsd,
    lpDays: initialRoute.lpDays,
  });
  const [slippageWallet, setSlippageWallet] = useState(initialRoute.wallet);

  useEffect(() => {
    if (initialRoute.needsNormalize) {
      syncOjaUrl(initialRoute, { replace: true });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const handlePopState = () => {
      const next = parseOjaRoute(window.location.pathname, window.location.search);
      setActiveTab(next.tab);
      if (next.tab === 'backtest') {
        setBacktestParams({ strategy: next.strategy, mint: next.mint });
      } else if (next.tab === 'rwa-lp') {
        setRwaParams({ asset: next.asset, orderUsd: next.orderUsd, lpDays: next.lpDays });
      } else if (next.tab === 'slippage') {
        setSlippageWallet(next.wallet);
      }
    };
    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, []);

  useEffect(() => {
    let active = true;
    eagerReconnectSolanaWallet().then((reconnected) => {
      if (active && reconnected) setWallet(reconnected);
    });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (!wallet?.provider) return undefined;
    return subscribeSolanaWalletEvents(wallet.provider, {
      onAccountChanged: (nextAddr) => setWallet((prev) => (prev ? { ...prev, address: nextAddr } : prev)),
      onDisconnect: () => setWallet(null),
    });
  }, [wallet?.provider]);

  useEffect(() => {
    ojaApi.getConfig().then(setConfig).catch(() => {});
  }, []);

  const navigateToTab = (nextTab) => {
    setMobileMenuOpen(false);
    setActiveTab(nextTab);
    syncOjaUrl({
      tab: nextTab,
      strategy: backtestParams.strategy,
      mint: backtestParams.mint,
      asset: rwaParams.asset,
      orderUsd: rwaParams.orderUsd,
      lpDays: rwaParams.lpDays,
      wallet: slippageWallet,
    });
  };

  const handleLogoHome = (e) => {
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
    e.preventDefault();
    setMobileMenuOpen(false);
    setActiveTab('backtest');
    setBacktestParams({ strategy: 'momentum_breakout', mint: '' });
    syncOjaUrl({ tab: 'backtest', strategy: 'momentum_breakout', mint: '' });
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleConnectWallet = async () => {
    setWalletNotice('');
    try {
      const connected = await connectSolanaWallet();
      setWallet(connected);
      return connected;
    } catch (err) {
      setWalletNotice(err.message);
      return null;
    }
  };

  const handleDisconnectWallet = async () => {
    await disconnectSolanaWallet(wallet?.provider);
    setWallet(null);
  };

  const tabs = [
    { id: 'backtest', label: 'Backtester', fullLabel: 'Survivorship-Free Backtester', icon: BarChart2 },
    { id: 'rwa-lp', label: 'RWA & LP', fullLabel: 'RWA Basis & Solana LP Planner', icon: Layers },
    { id: 'slippage', label: 'Slippage & Paper', fullLabel: 'Hidden Slippage Audit & Paper Desk', icon: Scale },
  ];

  return (
    <div className="min-h-screen flex flex-col overflow-x-clip bg-[#F7F6FB] text-[#151226]">
      {/* Compact Crisp Ivory / Indigo-Violet Header */}
      <header className="sticky top-0 z-30 border-b border-[#E4E0F2] bg-white/95 backdrop-blur-md">
        <div className="mx-auto flex h-14 w-full max-w-[1440px] items-center justify-between gap-2 px-3.5 sm:h-16 sm:px-6 lg:px-10">
          <a
            href="/backtest"
            onClick={handleLogoHome}
            className="group flex shrink-0 items-center gap-2.5 rounded-xl focus:outline-none focus-visible:ring-2 focus-visible:ring-[#4F46E5]"
            title="Return to Oja Backtester"
          >
            <img
              src="/oja-icon.svg"
              alt="Oja"
              className="h-8 w-8 rounded-lg shadow-2xs transition-transform group-hover:scale-[1.03] sm:h-9 sm:w-9"
            />
            <span className="font-display text-lg font-bold tracking-tight text-[#151226]">Oja</span>
          </a>

          <nav className="hidden items-center rounded-2xl border border-[#E4E0F2] bg-[#F7F6FB] p-1 lg:flex">
            {tabs.map((t) => {
              const Icon = t.icon;
              const active = activeTab === t.id;
              return (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => navigateToTab(t.id)}
                  className={`inline-flex items-center gap-1.5 rounded-xl px-4 py-1.5 text-xs font-semibold transition cursor-pointer ${
                    active
                      ? 'bg-[#4F46E5] text-white shadow-xs'
                      : 'text-[#534D70] hover:bg-white hover:text-[#151226]'
                  }`}
                >
                  <Icon className="h-3.5 w-3.5" />
                  {t.label}
                </button>
              );
            })}
          </nav>

          <div className="flex shrink-0 items-center gap-2">
            <div className="hidden xl:block">
              <CoinGeckoBadge compact />
            </div>

            {wallet ? (
              <button
                type="button"
                onClick={handleDisconnectWallet}
                className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-200 bg-emerald-50 px-2.5 py-1.5 font-mono text-xs font-semibold text-emerald-800 hover:bg-emerald-100 sm:px-3 cursor-pointer"
                title="Click to disconnect Solana wallet"
              >
                <Wallet className="h-3.5 w-3.5 text-emerald-600" />
                <span>{shortAddress(wallet.address)}</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={handleConnectWallet}
                className="inline-flex items-center gap-1.5 rounded-xl border border-[#D8D3EB] bg-white px-3 py-1.5 text-xs font-semibold text-[#151226] transition hover:border-[#4F46E5] hover:bg-[#EEF2FF] sm:px-3.5 cursor-pointer"
              >
                <Wallet className="h-3.5 w-3.5 text-[#4F46E5]" />
                <span className="sm:hidden">Connect</span>
                <span className="hidden sm:inline">Connect Wallet</span>
              </button>
            )}

            <button
              type="button"
              aria-label="Toggle navigation menu"
              aria-expanded={mobileMenuOpen}
              onClick={() => setMobileMenuOpen((v) => !v)}
              className="inline-flex h-9 w-9 items-center justify-center rounded-xl border border-[#D8D3EB] bg-white text-[#151226] transition hover:border-[#4F46E5] lg:hidden cursor-pointer"
            >
              {mobileMenuOpen ? <X className="h-4 w-4" /> : <Menu className="h-4 w-4" />}
            </button>
          </div>
        </div>

        {/* Clean Collapsible Mobile Drawer */}
        {mobileMenuOpen && (
          <div className="border-t border-[#E4E0F2] bg-white px-3.5 py-3 shadow-sm lg:hidden">
            <nav className="grid grid-cols-1 gap-1.5">
              {tabs.map((t) => {
                const Icon = t.icon;
                const active = activeTab === t.id;
                return (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => navigateToTab(t.id)}
                    className={`flex w-full items-center gap-2.5 rounded-xl px-3.5 py-2.5 text-left text-xs font-semibold transition cursor-pointer ${
                      active
                        ? 'bg-[#4F46E5] text-white'
                        : 'bg-[#F7F6FB] text-[#534D70] hover:bg-[#EEF2FF]'
                    }`}
                  >
                    <Icon className="h-4 w-4" />
                    {t.fullLabel}
                  </button>
                );
              })}
            </nav>
            <div className="mt-3 flex items-center justify-end border-t border-[#E4E0F2] pt-3">
              <CoinGeckoBadge compact />
            </div>
          </div>
        )}
      </header>

      <main className="mx-auto w-full max-w-[1440px] flex-1 px-3.5 pt-4 sm:px-6 sm:pt-6 lg:px-10">
        {walletNotice && (
          <div className="mb-4 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-200 bg-amber-50 px-4 py-2.5 text-xs font-medium text-amber-800">
            <span>{walletNotice}</span>
            <button
              type="button"
              onClick={() => setWalletNotice('')}
              className="font-bold text-amber-900 hover:underline cursor-pointer"
            >
              Dismiss
            </button>
          </div>
        )}

        {activeTab === 'backtest' && (
          <BacktestView
            strategies={config?.strategies || []}
            initialStrategy={backtestParams.strategy}
            initialMint={backtestParams.mint}
            wallet={wallet}
            onConnectWallet={handleConnectWallet}
            onSyncRoute={({ strategy, mint }) => {
              setBacktestParams({ strategy, mint });
              syncOjaUrl({ tab: 'backtest', strategy, mint }, { replace: true });
            }}
          />
        )}

        {activeTab === 'rwa-lp' && (
          <RwaLpView
            assets={config?.rwaAndLpAssets || []}
            initialAsset={rwaParams.asset}
            initialOrderUsd={rwaParams.orderUsd}
            initialLpDays={rwaParams.lpDays}
            onSyncRoute={({ asset, orderUsd, lpDays }) => {
              setRwaParams({ asset, orderUsd, lpDays });
              syncOjaUrl({ tab: 'rwa-lp', asset, orderUsd, lpDays }, { replace: true });
            }}
          />
        )}

        {activeTab === 'slippage' && (
          <SlippageAndPaperView
            assets={config?.rwaAndLpAssets || []}
            initialWallet={slippageWallet}
            wallet={wallet}
            onConnectWallet={handleConnectWallet}
            onSyncRoute={({ wallet: nextWallet }) => {
              setSlippageWallet(nextWallet);
              syncOjaUrl({ tab: 'slippage', wallet: nextWallet }, { replace: true });
            }}
          />
        )}
      </main>

      <AttributionFooter disclaimer={config?.computedDisclaimer} />
    </div>
  );
}
