import { Connection, Transaction } from '@solana/web3.js';

const DEVNET_RPC = 'https://api.devnet.solana.com';

export function detectSolanaProvider() {
  if (typeof window === 'undefined') return null;
  if (window.phantom?.solana?.isPhantom) return { name: 'Phantom', provider: window.phantom.solana };
  if (window.solflare?.isSolflare) return { name: 'Solflare', provider: window.solflare };
  if (window.backpack?.isBackpack) return { name: 'Backpack', provider: window.backpack };
  if (window.solana) return { name: 'Solana Wallet', provider: window.solana };
  return null;
}

export async function connectSolanaWallet() {
  const detected = detectSolanaProvider();
  if (!detected) {
    throw new Error('No Solana wallet detected. Install Phantom, Solflare, or Backpack (switch to Devnet).');
  }
  const resp = await detected.provider.connect();
  const address = resp?.publicKey?.toString() || detected.provider.publicKey?.toString();
  if (!address) throw new Error('Wallet connected without returning a public key.');
  return { name: detected.name, address, provider: detected.provider };
}

export async function eagerReconnectSolanaWallet() {
  const detected = detectSolanaProvider();
  if (!detected) return null;
  try {
    if (detected.provider.isConnected && detected.provider.publicKey) {
      return { name: detected.name, address: detected.provider.publicKey.toString(), provider: detected.provider };
    }
    const resp = await detected.provider.connect({ onlyIfTrusted: true });
    const address = resp?.publicKey?.toString() || detected.provider.publicKey?.toString();
    if (!address) return null;
    return { name: detected.name, address, provider: detected.provider };
  } catch {
    return null;
  }
}

export function subscribeSolanaWalletEvents(provider, { onAccountChanged, onDisconnect } = {}) {
  if (!provider || typeof provider.on !== 'function') return () => {};
  const handleAccountChanged = (nextPubkey) => {
    if (nextPubkey) onAccountChanged?.(nextPubkey.toString());
    else onDisconnect?.();
  };
  const handleDisconnect = () => onDisconnect?.();
  provider.on('accountChanged', handleAccountChanged);
  provider.on('disconnect', handleDisconnect);
  return () => {
    try {
      provider.removeListener?.('accountChanged', handleAccountChanged);
      provider.removeListener?.('disconnect', handleDisconnect);
    } catch {
      // ignore cleanup errors
    }
  };
}

export async function disconnectSolanaWallet(provider) {
  try {
    await provider?.disconnect?.();
  } catch {
    // ignore
  }
}

export function shortAddress(addr) {
  if (!addr) return '';
  const s = String(addr);
  return s.length <= 12 ? s : `${s.slice(0, 4)}...${s.slice(-4)}`;
}

export async function signAndSendBase64DevnetTx(txBase64, provider) {
  if (!provider) throw new Error('Connect Phantom, Solflare, or Backpack on Solana Devnet first.');
  const rawBytes = Uint8Array.from(atob(txBase64), (c) => c.charCodeAt(0));
  const tx = Transaction.from(rawBytes);

  if (typeof provider.signAndSendTransaction === 'function') {
    const res = await provider.signAndSendTransaction(tx);
    return typeof res === 'string' ? res : res.signature;
  }
  if (typeof provider.signTransaction === 'function') {
    const signed = await provider.signTransaction(tx);
    const conn = new Connection(DEVNET_RPC, 'confirmed');
    return await conn.sendRawTransaction(signed.serialize());
  }
  throw new Error('Wallet provider does not support transaction signing.');
}
