import type { RpcAuditResult } from './types.js';

export const SPL_TOKEN_PROGRAM_ID = 'TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA';
export const TOKEN_2022_PROGRAM_ID = 'TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb';
export const SKR_MINT_ADDRESS = 'SKRbvo6Gf7GondiT3BbTfuRDPqLWei4j2Qy2NPGZhW3';
export const SGT_GROUP_ADDRESS = 'GT22s89nU4iWFkNXj1Bw6uYhJJWDRPpShHt4Bk8f99Te';
export const SGT_MINT_AUTHORITY = 'GT2zuHVaZQYZSyQMgJPLzvkmyztfyXg2NJunqFp4p3A4';

const BASE58_ALPHABET = '123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz';
const BASE58_REGEX = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;

/**
 * Strictly validates that a string is a 32-byte Solana Base58 public key.
 */
export function isValidSolanaAddress(value: string): boolean {
  if (!value || !BASE58_REGEX.test(value)) return false;

  const bytes: number[] = [0];
  for (const ch of value) {
    const idx = BASE58_ALPHABET.indexOf(ch);
    if (idx < 0) return false;
    let carry = idx;
    for (let j = 0; j < bytes.length; j += 1) {
      carry += bytes[j] * 58;
      bytes[j] = carry & 0xff;
      carry >>= 8;
    }
    while (carry > 0) {
      bytes.push(carry & 0xff);
      carry >>= 8;
    }
  }

  let leadingZeros = 0;
  for (const ch of value) {
    if (ch === '1') leadingZeros += 1;
    else break;
  }

  return bytes.length + leadingZeros === 32 || (bytes.length === 1 && bytes[0] === 0 && leadingZeros === 32);
}

interface JsonRpcResponse<T> {
  result?: T;
  error?: { code: number; message: string };
}

interface ParsedExtension {
  extension?: string;
  state?: Record<string, unknown>;
}

interface MintAccountInfoValue {
  owner?: string;
  data?: {
    program?: string;
    parsed?: {
      type?: string;
      info?: {
        decimals?: number;
        supply?: string;
        mintAuthority?: string | null;
        freezeAuthority?: string | null;
        extensions?: ParsedExtension[];
      };
    };
  };
}

interface LargestAccountEntry {
  address: string;
  amount: string;
  decimals: number;
  uiAmount: number | null;
}

interface TokenAccountEntry {
  pubkey: string;
  account: {
    data?: {
      parsed?: {
        info?: {
          mint?: string;
          tokenAmount?: {
            amount?: string;
            decimals?: number;
            uiAmount?: number | null;
          };
        };
      };
    };
  };
}

function getRpcUrls(cluster: 'devnet' | 'mainnet-beta' = 'mainnet-beta'): string[] {
  if (cluster === 'devnet') {
    const custom = process.env.SOLANA_DEVNET_RPC_URL?.trim();
    return Array.from(new Set([custom, 'https://api.devnet.solana.com'].filter(Boolean) as string[]));
  }
  const custom = process.env.SOLANA_RPC_URL?.trim();
  return Array.from(
    new Set(
      [custom, 'https://solana-rpc.publicnode.com', 'https://api.mainnet-beta.solana.com'].filter(
        Boolean,
      ) as string[],
    ),
  );
}

async function rpcCall<T>(
  cluster: 'devnet' | 'mainnet-beta',
  method: string,
  params: unknown[],
): Promise<T | null> {
  const urls = getRpcUrls(cluster);
  for (const rpcUrl of urls) {
    try {
      const res = await fetch(rpcUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }),
        signal: AbortSignal.timeout(7000),
      });
      if (!res.ok) continue;
      const json = (await res.json()) as JsonRpcResponse<T>;
      if (json.error || json.result === undefined) continue;
      return json.result;
    } catch {
      continue;
    }
  }
  return null;
}

function parseToken2022Extensions(
  extensions?: ParsedExtension[],
  mintAuthority?: string | null,
): {
  permanentDelegateActive: boolean;
  transferFeeBps: number | null;
  sgtMatch: boolean;
} {
  let permanentDelegateActive = false;
  let transferFeeBps: number | null = null;
  let hasSgtGroup = false;

  if (!Array.isArray(extensions)) {
    return { permanentDelegateActive, transferFeeBps, sgtMatch: false };
  }

  for (const ext of extensions) {
    const name = ext.extension;
    const state = ext.state;
    if (!state) continue;

    if (name === 'permanentDelegate' && typeof state.delegate === 'string' && state.delegate.length > 0) {
      permanentDelegateActive = true;
    }

    if (name === 'transferFeeConfig') {
      const newer = (state.newerTransferFee as { transferFeeBasisPoints?: number } | undefined)
        ?.transferFeeBasisPoints;
      const older = (state.olderTransferFee as { transferFeeBasisPoints?: number } | undefined)
        ?.transferFeeBasisPoints;
      const bps = typeof newer === 'number' ? newer : typeof older === 'number' ? older : null;
      if (bps !== null) {
        transferFeeBps = transferFeeBps === null ? bps : Math.max(transferFeeBps, bps);
      }
    }

    if (name === 'tokenGroupMember' && state.group === SGT_GROUP_ADDRESS) {
      hasSgtGroup = true;
    }
  }

  // Strictly require both official SGT Token-2022 group AND official SGT mint authority (anti-spoof)
  const sgtMatch = hasSgtGroup && mintAuthority === SGT_MINT_AUTHORITY;
  return { permanentDelegateActive, transferFeeBps, sgtMatch };
}

/**
 * Inspects a Solana SPL / Token-2022 mint on mainnet-beta for mint/freeze
 * authorities, Token-2022 risky extensions, and top-10 holder share.
 */
export async function auditTokenMintRpc(mint: string): Promise<RpcAuditResult> {
  const [accountRes, largestRes] = await Promise.all([
    rpcCall<{ value: MintAccountInfoValue | null }>('mainnet-beta', 'getAccountInfo', [
      mint,
      { encoding: 'jsonParsed' },
    ]),
    rpcCall<{ value: LargestAccountEntry[] }>('mainnet-beta', 'getTokenLargestAccounts', [mint]),
  ]);

  const value = accountRes?.value;
  let tokenProgram: RpcAuditResult['tokenProgram'] = 'unknown';
  let mintAuthorityActive: boolean | null = null;
  let freezeAuthorityActive: boolean | null = null;
  let permanentDelegateActive = false;
  let transferFeeBps: number | null = null;
  let totalSupply: bigint | null = null;

  if (value) {
    const programStr = value.data?.program;
    if (value.owner === TOKEN_2022_PROGRAM_ID || programStr === 'spl-token-2022') {
      tokenProgram = 'token-2022';
    } else if (value.owner === SPL_TOKEN_PROGRAM_ID || programStr === 'spl-token') {
      tokenProgram = 'spl-token';
    }

    const info = value.data?.parsed?.info;
    if (info) {
      mintAuthorityActive = info.mintAuthority !== null && info.mintAuthority !== undefined;
      freezeAuthorityActive = info.freezeAuthority !== null && info.freezeAuthority !== undefined;
      if (typeof info.supply === 'string' && /^\d+$/.test(info.supply)) {
        totalSupply = BigInt(info.supply);
      }
      const extResult = parseToken2022Extensions(info.extensions, info.mintAuthority);
      permanentDelegateActive = extResult.permanentDelegateActive;
      transferFeeBps = extResult.transferFeeBps;
    }
  }

  let top10HolderPct: number | null = null;
  if (largestRes?.value && Array.isArray(largestRes.value) && totalSupply && totalSupply > 0n) {
    const top10Sum = largestRes.value.slice(0, 10).reduce((acc, item) => {
      if (typeof item.amount === 'string' && /^\d+$/.test(item.amount)) {
        return acc + BigInt(item.amount);
      }
      return acc;
    }, 0n);
    const pct = Number((top10Sum * 10_000n) / totalSupply) / 100;
    if (Number.isFinite(pct)) {
      top10HolderPct = Math.min(100, Math.max(0, Number(pct.toFixed(2))));
    }
  }

  return {
    tokenProgram,
    mintAuthorityActive,
    freezeAuthorityActive,
    permanentDelegateActive,
    transferFeeBps,
    top10HolderPct,
  };
}

/**
 * Checks wallet SOL balance on the requested cluster, while always querying
 * mainnet-beta for canonical Seeker Genesis Token (SGT) & $SKR ownership.
 */
export async function getWalletSeekerStatus(
  address: string,
  cluster: 'devnet' | 'mainnet-beta',
): Promise<{
  solBalance: number;
  sgtVerified: boolean;
  sgtDetail: string;
  skrBalance: number;
  rpcDegraded: boolean;
}> {
  const [balRes, t22Res, skrRes] = await Promise.all([
    rpcCall<{ value: number }>(cluster, 'getBalance', [address]),
    rpcCall<{ value: TokenAccountEntry[] }>('mainnet-beta', 'getTokenAccountsByOwner', [
      address,
      { programId: TOKEN_2022_PROGRAM_ID },
      { encoding: 'jsonParsed' },
    ]),
    rpcCall<{ value: TokenAccountEntry[] }>('mainnet-beta', 'getTokenAccountsByOwner', [
      address,
      { mint: SKR_MINT_ADDRESS },
      { encoding: 'jsonParsed' },
    ]),
  ]);

  const rpcDegraded = t22Res === null || skrRes === null;

  const solBalance =
    typeof balRes?.value === 'number' ? Number((balRes.value / 1_000_000_000).toFixed(6)) : 0;

  let skrBalance = 0;
  for (const entry of skrRes?.value ?? []) {
    const uiAmt = entry.account?.data?.parsed?.info?.tokenAmount?.uiAmount;
    if (typeof uiAmt === 'number' && Number.isFinite(uiAmt)) {
      skrBalance += uiAmt;
    }
  }
  skrBalance = Number(skrBalance.toFixed(4));

  // Inspect ALL non-zero Token-2022 holdings on mainnet-beta using batched getMultipleAccounts
  const t22Mints = Array.from(
    new Set(
      (t22Res?.value ?? [])
        .filter((entry) => {
          const amt = entry.account?.data?.parsed?.info?.tokenAmount?.uiAmount;
          return typeof amt === 'number' && amt >= 1;
        })
        .map((entry) => entry.account?.data?.parsed?.info?.mint)
        .filter((mint): mint is string => typeof mint === 'string' && mint.length > 0),
    ),
  );

  let sgtVerified = false;
  let sgtDetail =
    t22Res === null
      ? 'Mainnet RPC temporarily unavailable — tap Refresh to retry'
      : 'No SGT Token-2022 detected on Mainnet (Emulator / Non-SGT Preview Mode)';

  for (let i = 0; i < t22Mints.length && !sgtVerified; i += 50) {
    const batch = t22Mints.slice(i, i + 50);
    const multiRes = await rpcCall<{ value: Array<MintAccountInfoValue | null> }>(
      'mainnet-beta',
      'getMultipleAccounts',
      [batch, { encoding: 'jsonParsed' }],
    );
    const accounts = multiRes?.value ?? [];
    for (let j = 0; j < accounts.length; j += 1) {
      const info = accounts[j]?.data?.parsed?.info;
      const parsed = parseToken2022Extensions(info?.extensions, info?.mintAuthority);
      if (parsed.sgtMatch) {
        const mint = batch[j];
        sgtVerified = true;
        sgtDetail = `Seeker Genesis Token verified on Mainnet (Mint ${mint.slice(0, 6)}...${mint.slice(-4)})`;
        break;
      }
    }
  }

  return { solBalance, sgtVerified, sgtDetail, skrBalance, rpcDegraded };
}

/**
 * Lightweight read-only blockhash relay so mobile clients on Mainnet do not get
 * blocked (HTTP 403/429) by api.mainnet-beta.solana.com before MWA signing.
 */
export async function getLatestBlockhashRpc(
  cluster: 'devnet' | 'mainnet-beta',
): Promise<{ blockhash: string; lastValidBlockHeight: number; minContextSlot: number } | null> {
  const res = await rpcCall<{
    context?: { slot?: number };
    value?: { blockhash?: string; lastValidBlockHeight?: number };
  }>(cluster, 'getLatestBlockhash', [{ commitment: 'confirmed' }]);

  const blockhash = res?.value?.blockhash;
  const lastValidBlockHeight = res?.value?.lastValidBlockHeight;
  if (!blockhash || typeof lastValidBlockHeight !== 'number') return null;
  return {
    blockhash,
    lastValidBlockHeight,
    minContextSlot: typeof res?.context?.slot === 'number' ? res.context.slot : 0,
  };
}

export interface WalletRawHolding {
  mint: string;
  balance: number;
  decimals: number;
  tokenProgram: 'spl-token' | 'token-2022';
}

/**
 * Lists non-zero fungible SPL & Token-2022 token balances for a wallet (excludes 0-decimal NFTs).
 */
export async function getWalletTokenHoldingsRpc(
  address: string,
  cluster: 'devnet' | 'mainnet-beta',
): Promise<WalletRawHolding[]> {
  const [splRes, t22Res] = await Promise.all([
    rpcCall<{ value: TokenAccountEntry[] }>(cluster, 'getTokenAccountsByOwner', [
      address,
      { programId: SPL_TOKEN_PROGRAM_ID },
      { encoding: 'jsonParsed' },
    ]),
    rpcCall<{ value: TokenAccountEntry[] }>(cluster, 'getTokenAccountsByOwner', [
      address,
      { programId: TOKEN_2022_PROGRAM_ID },
      { encoding: 'jsonParsed' },
    ]),
  ]);

  const map = new Map<string, WalletRawHolding>();
  const ingest = (entries: TokenAccountEntry[], program: 'spl-token' | 'token-2022') => {
    for (const entry of entries) {
      const info = entry.account?.data?.parsed?.info;
      const mint = info?.mint;
      const decimals = info?.tokenAmount?.decimals ?? 0;
      const uiAmount = info?.tokenAmount?.uiAmount ?? 0;
      if (!mint || !Number.isFinite(uiAmount) || uiAmount <= 0 || decimals === 0) continue;
      const prev = map.get(mint);
      if (prev) {
        prev.balance += uiAmount;
      } else {
        map.set(mint, { mint, balance: uiAmount, decimals, tokenProgram: program });
      }
    }
  };

  ingest(splRes?.value ?? [], 'spl-token');
  ingest(t22Res?.value ?? [], 'token-2022');
  return Array.from(map.values()).slice(0, 12);
}
