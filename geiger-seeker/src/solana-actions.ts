import { Buffer } from 'buffer'
import {
  createAssociatedTokenAccountIdempotentInstruction,
  createTransferCheckedInstruction,
  getAssociatedTokenAddress,
  TOKEN_2022_PROGRAM_ID,
  TOKEN_PROGRAM_ID,
} from '@solana/spl-token'
import {
  Connection,
  LAMPORTS_PER_SOL,
  PublicKey,
  SystemProgram,
  Transaction,
  TransactionInstruction,
} from '@solana/web3.js'

export const MEMO_PROGRAM_ID = new PublicKey('MemoSq4gqABAXKb96qnH8TysNcWxMyWCqXgDLGmfcHr')

export interface SolanaPayPayload {
  kind: 'solana-pay'
  raw: string
  recipient: string
  amount: number
  splToken?: string
  references?: string[]
  label?: string
  message?: string
  memo?: string
}

export interface MintScanPayload {
  kind: 'mint'
  raw: string
  mint: string
}

export type ParsedScanPayload = SolanaPayPayload | MintScanPayload

export function isValidSolanaPublicKey(value: string): boolean {
  const trimmed = value.trim()
  if (trimmed.length < 32 || trimmed.length > 48) return false
  try {
    const pk = new PublicKey(trimmed)
    return pk.toBase58().length >= 32
  } catch {
    return false
  }
}

export function parseSolanaPayUri(rawInput: string): SolanaPayPayload | null {
  const raw = rawInput.trim()
  if (!raw.toLowerCase().startsWith('solana:')) return null

  const withoutScheme = raw.slice('solana:'.length)
  const [recipientPart, queryPart = ''] = withoutScheme.split('?')
  const recipient = decodeURIComponent(recipientPart || '').trim()
  if (!isValidSolanaPublicKey(recipient)) return null

  const params = new URLSearchParams(queryPart)
  const amountRaw = params.get('amount')
  const parsedAmount = amountRaw ? Number(amountRaw) : 0.01
  const amount = Number.isFinite(parsedAmount) && parsedAmount > 0 ? parsedAmount : 0.01
  const splTokenCandidate = params.get('spl-token')?.trim()
  if (splTokenCandidate && !isValidSolanaPublicKey(splTokenCandidate)) {
    return null
  }
  const splToken = splTokenCandidate ? new PublicKey(splTokenCandidate).toBase58() : undefined
  const references = params
    .getAll('reference')
    .map((r) => r.trim())
    .filter((r) => isValidSolanaPublicKey(r))
    .map((r) => new PublicKey(r).toBase58())

  return {
    kind: 'solana-pay',
    raw,
    recipient,
    amount,
    splToken,
    references: references.length > 0 ? references : undefined,
    label: params.get('label') || undefined,
    message: params.get('message') || undefined,
    memo: params.get('memo') || undefined,
  }
}

export function parseScanInput(rawInput: string): ParsedScanPayload | null {
  const raw = rawInput.trim()
  if (!raw) return null

  // 1. Solana Pay URI: solana:<recipient>?amount=...&spl-token=...
  const payPayload = parseSolanaPayUri(raw)
  if (payPayload) return payPayload

  // 2. Direct Base58 Solana mint
  if (isValidSolanaPublicKey(raw)) {
    return { kind: 'mint', raw, mint: new PublicKey(raw).toBase58() }
  }

  // 3. Deep link: geiger-seeker://scan?mint=<mint> or URL query params
  try {
    const url = new URL(raw)
    const mintParam = url.searchParams.get('mint') || url.searchParams.get('token') || url.searchParams.get('address')
    if (mintParam && isValidSolanaPublicKey(mintParam)) {
      return { kind: 'mint', raw, mint: new PublicKey(mintParam).toBase58() }
    }
    // Check URL path segments (e.g. solscan.io/token/<mint>, pump.fun/<mint>, dexscreener.com/solana/<mint>)
    const segments = url.pathname.split('/').filter(Boolean)
    for (let i = segments.length - 1; i >= 0; i -= 1) {
      if (isValidSolanaPublicKey(segments[i])) {
        return { kind: 'mint', raw, mint: new PublicKey(segments[i]).toBase58() }
      }
    }
  } catch {
    // Not a valid URL, fall through to regex token extraction
  }

  // 4. Fallback: extract first Base58 pubkey substring from pasted text
  const base58Candidates = raw.match(/[1-9A-HJ-NP-Za-km-z]{32,44}/g) ?? []
  for (const candidate of base58Candidates) {
    if (isValidSolanaPublicKey(candidate)) {
      return { kind: 'mint', raw, mint: new PublicKey(candidate).toBase58() }
    }
  }

  return null
}

export function createMemoInstruction(payer: PublicKey, payload: string): TransactionInstruction {
  return new TransactionInstruction({
    keys: [{ pubkey: payer, isSigner: true, isWritable: false }],
    programId: MEMO_PROGRAM_ID,
    data: Buffer.from(payload, 'utf8'),
  })
}

export async function buildAuditMemoTransaction({
  payer,
  connection,
  mint,
  score,
  liquidityUsd,
}: {
  payer: PublicKey
  connection: Connection
  mint: string
  score: number
  liquidityUsd: number
}): Promise<{
  transaction: Transaction
  memoPayload: string
  latestBlockhash: { blockhash: string; lastValidBlockHeight: number }
  minContextSlot: number
}> {
  const {
    context: { slot: minContextSlot },
    value: latestBlockhash,
  } = await connection.getLatestBlockhashAndContext()

  const roundedLiq = Math.max(0, Math.round(liquidityUsd || 0))
  const memoPayload = `GEIGER|MINT:${mint}|RISK:${Math.round(score)}|LIQ:${roundedLiq}|CG`

  const transaction = new Transaction({
    feePayer: payer,
    blockhash: latestBlockhash.blockhash,
    lastValidBlockHeight: latestBlockhash.lastValidBlockHeight,
  })
  transaction.add(createMemoInstruction(payer, memoPayload))

  return {
    transaction,
    memoPayload,
    latestBlockhash,
    minContextSlot,
  }
}

export async function buildSolanaPayTransaction({
  payer,
  connection,
  payload,
  riskScore,
}: {
  payer: PublicKey
  connection: Connection
  payload: SolanaPayPayload
  riskScore: number
}): Promise<{
  transaction: Transaction
  memoPayload: string
  latestBlockhash: { blockhash: string; lastValidBlockHeight: number }
  minContextSlot: number
}> {
  const {
    context: { slot: minContextSlot },
    value: latestBlockhash,
  } = await connection.getLatestBlockhashAndContext()

  const recipientPubkey = new PublicKey(payload.recipient)
  const transaction = new Transaction({
    feePayer: payer,
    blockhash: latestBlockhash.blockhash,
    lastValidBlockHeight: latestBlockhash.lastValidBlockHeight,
  })

  const referenceMetas = (payload.references ?? []).map((ref) => ({
    pubkey: new PublicKey(ref),
    isSigner: false,
    isWritable: false,
  }))

  if (payload.splToken) {
    const mintPubkey = new PublicKey(payload.splToken)
    const parsedMint = await connection.getParsedAccountInfo(mintPubkey)
    const ownerStr = parsedMint.value?.owner?.toBase58()
    if (ownerStr !== TOKEN_PROGRAM_ID.toBase58() && ownerStr !== TOKEN_2022_PROGRAM_ID.toBase58()) {
      throw new Error('SPL token mint not found or invalid on the selected Solana cluster.')
    }
    const tokenProgramId = ownerStr === TOKEN_2022_PROGRAM_ID.toBase58() ? TOKEN_2022_PROGRAM_ID : TOKEN_PROGRAM_ID
    const data = parsedMint.value?.data
    const parsedDecimals =
      data && typeof data === 'object' && 'parsed' in data
        ? Number((data.parsed as { info?: { decimals?: number } })?.info?.decimals)
        : NaN
    if (!Number.isFinite(parsedDecimals) || parsedDecimals < 0 || parsedDecimals > 12) {
      throw new Error('Unable to read SPL token decimals from on-chain mint account.')
    }
    const decimals = parsedDecimals

    const senderAta = await getAssociatedTokenAddress(mintPubkey, payer, false, tokenProgramId)
    const recipientAta = await getAssociatedTokenAddress(mintPubkey, recipientPubkey, false, tokenProgramId)
    const rawAmount = BigInt(Math.max(1, Math.round(payload.amount * 10 ** decimals)))

    const transferIx = createTransferCheckedInstruction(
      senderAta,
      mintPubkey,
      recipientAta,
      payer,
      rawAmount,
      decimals,
      [],
      tokenProgramId,
    )
    if (referenceMetas.length > 0) {
      transferIx.keys.push(...referenceMetas)
    }

    transaction.add(
      createAssociatedTokenAccountIdempotentInstruction(
        payer,
        recipientAta,
        recipientPubkey,
        mintPubkey,
        tokenProgramId,
      ),
      transferIx,
    )
  } else {
    const lamports = Math.max(1, Math.round(payload.amount * LAMPORTS_PER_SOL))
    const solTransferIx = SystemProgram.transfer({
      fromPubkey: payer,
      toPubkey: recipientPubkey,
      lamports,
    })
    if (referenceMetas.length > 0) {
      solTransferIx.keys.push(...referenceMetas)
    }
    transaction.add(solTransferIx)
  }

  if (payload.memo?.trim()) {
    transaction.add(createMemoInstruction(payer, payload.memo.trim()))
  }

  const targetTag = payload.splToken ? payload.splToken : 'SOL'
  const memoPayload = `GEIGER|PAY:${targetTag}|RISK:${Math.round(riskScore)}|CG`
  transaction.add(createMemoInstruction(payer, memoPayload))

  return {
    transaction,
    memoPayload,
    latestBlockhash,
    minContextSlot,
  }
}

export async function requestDevnetAirdrop(connection: Connection, address: PublicKey, sol = 1): Promise<string> {
  const latestBlockhash = await connection.getLatestBlockhash()
  const signature = await connection.requestAirdrop(address, Math.round(sol * LAMPORTS_PER_SOL))
  await connection.confirmTransaction({ signature, ...latestBlockhash }, 'confirmed')
  return signature
}
