import type { RpcAuditResult } from './types.js';

export const SPL_TOKEN_PROGRAM_ID = 'TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA';
export const TOKEN_2022_PROGRAM_ID = 'TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb';
export const SKR_MINT_ADDRESS = 'SKRbvo6Gf7GondiT3BbTfuRDPqLWei4j2Qy2NPGZhW3';
export const SGT_GROUP_ADDRESS = 'GT22s89nU4iWFkNXj1Bw6uYhJJWDRPpShHt4Bk8f99Te';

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

function getRpcUrl(cluster: 'devnet' | 'mainnet-beta' = 'mainnet-beta'): string {
  if (cluster === 'devnet') {
    return process.env.SOLANA_DEVNET_RPC_URL?.trim() || 'https://api.devnet.solana.com';
  }
  return process.env.SOLANA_RPC_URL?.trim() || 'https://api.mainnet-beta.solana.com';
}

async function rpcCall<T>(
  rpcUrl: string,
  method: string,
  params: unknown[],
): Promise<T | null> {
  try {
    const res = await fetch(rpcUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }),
      signal: AbortSignal.timeout(7000),
    });
    if (!res.ok) return null;
    const json = (await res.json()) as JsonRpcResponse<T>;
    if (json.error || json.result === undefined) return null;
    return json.result;
  } catch {
    return null;
  }
}

function parseToken2022Extensions(extensions?: ParsedExtension[]): {
  permanentDelegateActive: boolean;
  transferFeeBps: number | null;
  sgtMatch: boolean;
} {
  let permanentDelegateActive = false;
  let transferFeeBps: number | null = null;
  let sgtMatch = false;

  if (!Array.isArray(extensions)) {
    return { permanentDelegateActive, transferFeeBps, sgtMatch };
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

    if (
      (name === 'tokenGroupMember' && state.group === SGT_GROUP_ADDRESS) ||
      (name === 'groupMemberPointer' && state.groupAddress === SGT_GROUP_ADDRESS) ||
      (name === 'metadataPointer' && state.metadataAddress === SGT_GROUP_ADDRESS) ||
      (name === 'tokenMetadata' &&
        typeof state.name === 'string' &&
        state.name.toLowerCase().includes('seeker genesis'))
    ) {
      sgtMatch = true;
    }
  }

  return { permanentDelegateActive, transferFeeBps, sgtMatch };
}

/**
 * Inspects a Solana SPL / Token-2022 mint on mainnet-beta for mint/freeze
 * authorities, Token-2022 risky extensions, and top-10 holder share.
 */
export async function auditTokenMintRpc(mint: string): Promise<RpcAuditResult> {
  const rpcUrl = getRpcUrl('mainnet-beta');

  const [accountRes, largestRes] = await Promise.all([
    rpcCall<{ value: MintAccountInfoValue | null }>(rpcUrl, 'getAccountInfo', [
      mint,
      { encoding: 'jsonParsed' },
    ]),
    rpcCall<{ value: LargestAccountEntry[] }>(rpcUrl, 'getTokenLargestAccounts', [mint]),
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
      const extResult = parseToken2022Extensions(info.extensions);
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
 * Checks wallet SOL balance, Token-2022 Seeker Genesis Token (SGT) presence,
 * and $SKR SPL token balance on the requested Solana cluster.
 */
export async function getWalletSeekerStatus(
  address: string,
  cluster: 'devnet' | 'mainnet-beta',
): Promise<{
  solBalance: number;
  sgtVerified: boolean;
  sgtDetail: string;
  skrBalance: number;
}> {
  const rpcUrl = getRpcUrl(cluster);

  const [balRes, t22Res, skrRes] = await Promise.all([
    rpcCall<{ value: number }>(rpcUrl, 'getBalance', [address]),
    rpcCall<{ value: TokenAccountEntry[] }>(rpcUrl, 'getTokenAccountsByOwner', [
      address,
      { programId: TOKEN_2022_PROGRAM_ID },
      { encoding: 'jsonParsed' },
    ]),
    rpcCall<{ value: TokenAccountEntry[] }>(rpcUrl, 'getTokenAccountsByOwner', [
      address,
      { mint: SKR_MINT_ADDRESS },
      { encoding: 'jsonParsed' },
    ]),
  ]);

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

  // Inspect non-zero Token-2022 holdings for SGT group membership
  const t22Mints = (t22Res?.value ?? [])
    .filter((entry) => {
      const amt = entry.account?.data?.parsed?.info?.tokenAmount?.uiAmount;
      return typeof amt === 'number' && amt >= 1;
    })
    .map((entry) => entry.account?.data?.parsed?.info?.mint)
    .filter((mint): mint is string => typeof mint === 'string' && mint.length > 0)
    .slice(0, 8);

  let sgtVerified = false;
  let sgtDetail = 'No SGT Token-2022 detected (Emulator / Non-SGT Preview Mode)';

  if (t22Mints.length > 0) {
    const mintInfos = await Promise.all(
      t22Mints.map((mint) =>
        rpcCall<{ value: MintAccountInfoValue | null }>(rpcUrl, 'getAccountInfo', [
          mint,
          { encoding: 'jsonParsed' },
        ]).then((res) => ({ mint, res })),
      ),
    );

    for (const { mint, res } of mintInfos) {
      const exts = res?.value?.data?.parsed?.info?.extensions;
      const parsed = parseToken2022Extensions(exts);
      if (parsed.sgtMatch) {
        sgtVerified = true;
        sgtDetail = `Seeker Genesis Token verified (Mint ${mint.slice(0, 6)}...${mint.slice(-4)})`;
        break;
      }
    }
  }

  return { solBalance, sgtVerified, sgtDetail, skrBalance };
}
