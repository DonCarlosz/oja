import { Connection, PublicKey, Transaction, TransactionInstruction } from '@solana/web3.js';

const MEMO_PROGRAM_ID = new PublicKey('MemoSq4gqABAXKb96qnH8TysNcWxMyWCqXgDLGmfcHr');
const DEFAULT_DEVNET_RPC = process.env.SOLANA_RPC_URL || 'https://api.devnet.solana.com';

export async function buildDeskAttestationTx({
  signerAddress,
  reportType = 'BACKTEST',
  summaryCode = 'OJA',
  netMetric = '0',
  callsCount = 0,
}) {
  const payer = new PublicKey(signerAddress);
  const connection = new Connection(DEFAULT_DEVNET_RPC, 'confirmed');
  const { blockhash, lastValidBlockHeight } = await connection.getLatestBlockhash('confirmed');

  const memoText = `OJA|type:${String(reportType).slice(0, 16)}|ref:${String(summaryCode).slice(0, 24)}|net:${String(netMetric).slice(0, 24)}|cg:${callsCount}`
    .replace(/[\u0000-\u001F\u007F]/g, '');

  const memoIx = new TransactionInstruction({
    keys: [{ pubkey: payer, isSigner: true, isWritable: false }],
    programId: MEMO_PROGRAM_ID,
    data: Buffer.from(memoText, 'utf8'),
  });

  const tx = new Transaction({ feePayer: payer, recentBlockhash: blockhash }).add(memoIx);
  const transactionBase64 = tx.serialize({ requireAllSignatures: false, verifySignatures: false }).toString('base64');

  return {
    transactionBase64,
    blockhash,
    lastValidBlockHeight,
    memoText,
    network: 'devnet',
  };
}

const SOLANA_SIG_REGEX = /^[1-9A-HJ-NP-Za-km-z]{64,96}$/;

export async function verifyDevnetSignature(signature) {
  const cleanSig = String(signature || '').trim();
  if (!SOLANA_SIG_REGEX.test(cleanSig)) {
    return { verified: false, confirmationStatus: 'invalid_signature_format', slot: null, explorerUrl: null };
  }
  try {
    const connection = new Connection(DEFAULT_DEVNET_RPC, 'confirmed');
    for (let attempt = 0; attempt < 3; attempt += 1) {
      const status = await connection.getSignatureStatus(cleanSig, { searchTransactionHistory: true });
      if (status?.value) {
        const verified = !status.value.err;
        return {
          verified,
          confirmationStatus: status.value.confirmationStatus || (verified ? 'confirmed' : 'failed'),
          slot: status.value.slot || null,
          explorerUrl: `https://solscan.io/tx/${cleanSig}?cluster=devnet`,
          solanaExplorerUrl: `https://explorer.solana.com/tx/${cleanSig}?cluster=devnet`,
        };
      }
      if (attempt < 2) await new Promise((resolve) => setTimeout(resolve, 1200));
    }
    return {
      verified: false,
      confirmationStatus: 'not_found_on_devnet',
      slot: null,
      explorerUrl: `https://solscan.io/tx/${cleanSig}?cluster=devnet`,
      solanaExplorerUrl: `https://explorer.solana.com/tx/${cleanSig}?cluster=devnet`,
    };
  } catch (err) {
    return {
      verified: false,
      confirmationStatus: 'rpc_check_failed',
      error: err.message,
      slot: null,
      explorerUrl: `https://solscan.io/tx/${cleanSig}?cluster=devnet`,
      solanaExplorerUrl: `https://explorer.solana.com/tx/${cleanSig}?cluster=devnet`,
    };
  }
}
