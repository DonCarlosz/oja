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
    { id: 'backtest', label: '01 / Backtester', fullLabel: '01 · Survivorship-Free Backtester', icon: BarChart2 },
    { id: 'rwa-lp', label: '02 / RWA & LP', fullLabel: '02 · RWA Basis & Solana LP Planner', icon: Layers },
    { id: 'slippage', label: '03 / Slippage & Paper', fullLabel: '03 · Hidden Slippage Audit & Paper Desk', icon: Scale },
  ];

  return (
    <div className="min-h-screen flex flex-col overflow-x-clip bg-[#F3F1EC] text-[#18181B]">
      {/* Swiss Financial Terminal Masthead (Graphite + Bullion Gold, Flush Underline Tabs) */}
      <header className="sticky top-0 z-30 border-t-2 border-t-[#18181B] border-b border-b-[#D7D3C8] bg-[#FAF9F5]">
        <div className="mx-auto flex h-14 w-full max-w-[1440px] items-stretch justify-between gap-4 px-3.5 sm:h-15 sm:px-6 lg:px-10">
          <div className="flex items-stretch gap-7">
            <a
              href="/backtest"
              onClick={handleLogoHome}
              className="group flex shrink-0 items-center gap-2.5 focus:outline-none"
              title="Return to Oja Trading Floor"
            >
              <img
                src="/oja-icon.svg"
                alt="Oja"
                className="h-8 w-8 transition-transform group-hover:scale-[1.04]"
              />
              <span className="font-display text-xl font-extrabold tracking-tight text-[#18181B]">
                OJA
              </span>
            </a>

            {/* Left-Aligned Flush Architectural Terminal Tabs (Distinct from centered pill navs!) */}
            <nav className="hidden items-stretch gap-1 lg:flex">
              {tabs.map((t) => {
                const active = activeTab === t.id;
                return (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => navigateToTab(t.id)}
                    className={`relative inline-flex items-center gap-2 px-3.5 font-mono text-xs font-semibold uppercase tracking-wide transition cursor-pointer ${
                      active
                        ? 'text-[#18181B]'
                        : 'text-[#78716C] hover:text-[#18181B]'
                    }`}
                  >
                    {active && <span className="h-1.5 w-1.5 rotate-45 bg-[#D97706]" />}
                    <span>{t.label}</span>
                    {active && <span className="absolute inset-x-0 bottom-0 h-[2.5px] bg-[#18181B]" />}
                  </button>
                );
              })}
            </nav>
          </div>

          <div className="flex shrink-0 items-center gap-2">
            <div className="hidden xl:block">
              <CoinGeckoBadge compact />
            </div>

            {wallet ? (
              <button
                type="button"
                onClick={handleDisconnectWallet}
                className="inline-flex items-center gap-1.5 rounded border border-[#18181B] bg-[#18181B] px-2.5 py-1.5 font-mono text-xs font-semibold text-[#FAF9F5] transition hover:bg-[#27272A] sm:px-3 cursor-pointer"
                title="Click to disconnect Solana wallet"
              >
                <span className="h-1.5 w-1.5 rounded-full bg-[#34D399]" />
                <span>{shortAddress(wallet.address)}</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={handleConnectWallet}
                className="inline-flex items-center gap-1.5 rounded border border-[#18181B] bg-[#18181B] px-3 py-1.5 font-mono text-xs font-semibold text-[#FAF9F5] transition hover:bg-[#27272A] sm:px-3.5 cursor-pointer"
              >
                <Wallet className="h-3.5 w-3.5 text-[#F59E0B]" />
                <span className="sm:hidden">Connect</span>
                <span className="hidden sm:inline">Connect Wallet</span>
              </button>
            )}

            <button
              type="button"
              aria-label="Toggle navigation menu"
              aria-expanded={mobileMenuOpen}
              onClick={() => setMobileMenuOpen((v) => !v)}
              className="inline-flex h-9 w-9 items-center justify-center rounded border border-[#D7D3C8] bg-white text-[#18181B] transition hover:border-[#18181B] lg:hidden cursor-pointer"
            >
              {mobileMenuOpen ? <X className="h-4 w-4" /> : <Menu className="h-4 w-4" />}
            </button>
          </div>
        </div>

        {/* Clean Mobile Drawer */}
        {mobileMenuOpen && (
          <div className="border-t border-[#D7D3C8] bg-white px-3.5 py-3 lg:hidden">
            <nav className="grid grid-cols-1 gap-1.5">
              {tabs.map((t) => {
                const Icon = t.icon;
                const active = activeTab === t.id;
                return (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => navigateToTab(t.id)}
                    className={`flex w-full items-center gap-2.5 rounded px-3.5 py-2.5 text-left font-mono text-xs font-semibold transition cursor-pointer ${
                      active
                        ? 'bg-[#18181B] text-[#FAF9F5]'
                        : 'bg-[#F3F1EC] text-[#44403C] hover:bg-[#E7E5DF]'
                    }`}
                  >
                    <Icon className={`h-4 w-4 ${active ? 'text-[#F59E0B]' : ''}`} />
                    {t.fullLabel}
                  </button>
                );
              })}
            </nav>
            <div className="mt-3 flex items-center justify-end border-t border-[#E5E2D9] pt-3">
              <CoinGeckoBadge compact />
            </div>
          </div>
        )}
      </header>

      <main className="mx-auto w-full max-w-[1440px] flex-1 px-3.5 pt-4 sm:px-6 sm:pt-6 lg:px-10">
        {walletNotice && (
          <div className="mb-4 flex flex-wrap items-center justify-between gap-2 rounded border border-[#D97706]/40 bg-[#FFFBEB] px-4 py-2.5 text-xs font-medium text-[#92400E]">
            <span>{walletNotice}</span>
            <button
              type="button"
              onClick={() => setWalletNotice('')}
              className="font-mono font-bold underline cursor-pointer"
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
