import type {
  FactorSeverity,
  RadiationFactor,
  RadiationLevel,
  RadiationReport,
  RpcAuditResult,
} from './types.js';

export interface RadiationInput {
  reserveUsd: number | null;
  volume24hUsd?: number;
  ageHours: number | null;
  buys1h: number;
  sells1h: number;
  buys24h?: number;
  sells24h?: number;
  verifiedInfo: boolean;
  rpcAudit: RpcAuditResult;
}

function classifyLevel(score: number): RadiationLevel {
  if (score <= 25) return 'CLEAN';
  if (score <= 64) return 'CAUTION';
  return 'HAZARD';
}

function severityFromPoints(points: number, cautionAt: number, hazardAt: number): FactorSeverity {
  if (points >= hazardAt) return 'hazard';
  if (points >= cautionAt) return 'caution';
  return 'clean';
}

function scoreLiquidity(reserveUsd: number | null, volume24hUsd?: number): RadiationFactor {
  const maxPoints = 25;
  if (reserveUsd === null || !Number.isFinite(reserveUsd)) {
    return {
      id: 'liquidity',
      label: 'Pool Liquidity Depth',
      points: 25,
      maxPoints,
      severity: 'hazard',
      detail: 'No active liquidity pool detected on Solana DEXs',
    };
  }
  let points = 0;
  let detail = `Deep pool liquidity ($${Math.round(reserveUsd).toLocaleString('en-US')})`;
  if (reserveUsd < 10_000) {
    points = 25;
    detail = `Ultra-thin liquidity ($${Math.round(reserveUsd).toLocaleString('en-US')} < $10k)`;
  } else if (reserveUsd < 50_000) {
    points = 16;
    detail = `Thin long-tail liquidity ($${Math.round(reserveUsd).toLocaleString('en-US')} < $50k)`;
  } else if (reserveUsd < 250_000) {
    points = 7;
    detail = `Moderate pool depth ($${Math.round(reserveUsd).toLocaleString('en-US')} < $250k)`;
  } else if (volume24hUsd !== undefined && Number.isFinite(volume24hUsd) && volume24hUsd < 1_000) {
    points = 16;
    detail = `Nominal CLMM reserve ($${Math.round(reserveUsd).toLocaleString('en-US')}) with negligible 24h volume`;
  }
  return {
    id: 'liquidity',
    label: 'Pool Liquidity Depth',
    points,
    maxPoints,
    severity: severityFromPoints(points, 7, 20),
    detail,
  };
}

function scorePoolAge(ageHours: number | null): RadiationFactor {
  const maxPoints = 15;
  if (ageHours === null || !Number.isFinite(ageHours)) {
    return {
      id: 'age',
      label: 'Pool Age',
      points: 8,
      maxPoints,
      severity: 'caution',
      detail: 'Pool creation timestamp unavailable',
    };
  }
  let points = 0;
  let detail = `Established pool (${Math.round(ageHours / 24)}d old)`;
  if (ageHours < 24) {
    points = 15;
    detail = `Freshly launched pool (${ageHours.toFixed(1)}h < 24h)`;
  } else if (ageHours < 168) {
    points = 8;
    detail = `Young pool (${(ageHours / 24).toFixed(1)}d < 7d)`;
  }
  return {
    id: 'age',
    label: 'Pool Age',
    points,
    maxPoints,
    severity: severityFromPoints(points, 8, 15),
    detail,
  };
}

function scoreSellPressure(
  buys1h: number,
  sells1h: number,
  buys24h = 0,
  sells24h = 0,
): RadiationFactor {
  const maxPoints = 20;
  const total1h = buys1h + sells1h;
  const use24h = total1h === 0 && buys24h + sells24h > 0;
  const buys = use24h ? buys24h : buys1h;
  const sells = use24h ? sells24h : sells1h;
  const total = buys + sells;
  const windowLabel = use24h ? '24h' : '1h';

  if (total === 0) {
    return {
      id: 'sell_pressure',
      label: 'Sell-Pressure Imbalance',
      points: 0,
      maxPoints,
      severity: 'clean',
      detail: `No ${windowLabel} swap flow recorded`,
    };
  }

  const ratio = sells / total;
  const pct = Math.round(ratio * 100);
  let points = 0;
  let detail = `Balanced ${windowLabel} order flow (${pct}% sells)`;
  if (ratio > 0.7 && total >= 5) {
    points = 20;
    detail = `Heavy ${windowLabel} sell dominance (${pct}% sells > 70%)`;
  } else if (ratio > 0.58) {
    points = 10;
    detail =
      total < 5
        ? `Low-sample ${windowLabel} sell skew (${sells}/${total} swaps)`
        : `Elevated ${windowLabel} sell pressure (${pct}% sells > 58%)`;
  }

  return {
    id: 'sell_pressure',
    label: 'Sell-Pressure Imbalance',
    points,
    maxPoints,
    severity: severityFromPoints(points, 10, 20),
    detail,
  };
}

function scoreRpcAuthorities(rpc: RpcAuditResult): RadiationFactor {
  const maxPoints = 25;
  let points = 0;
  const notes: string[] = [];

  if (rpc.mintAuthorityActive === true) {
    points += 8;
    notes.push('Mint authority active (+8)');
  } else if (rpc.mintAuthorityActive === null) {
    points += 8;
    notes.push('Mint authority unverified via RPC (+8)');
  }
  if (rpc.freezeAuthorityActive === true) {
    points += 8;
    notes.push('Freeze authority active (+8)');
  } else if (rpc.freezeAuthorityActive === null) {
    points += 6;
    notes.push('Freeze authority unverified via RPC (+6)');
  }
  if (rpc.permanentDelegateActive) {
    points += 9;
    notes.push('Token-2022 PermanentDelegate (+9)');
  } else if (rpc.transferFeeBps !== null && rpc.transferFeeBps > 500) {
    points += 9;
    notes.push(`Transfer fee ${(rpc.transferFeeBps / 100).toFixed(1)}% > 5% (+9)`);
  }

  points = Math.min(maxPoints, points);
  const detail =
    notes.length > 0
      ? notes.join('; ')
      : 'Mint & Freeze revoked; no risky Token-2022 extensions';

  return {
    id: 'rpc_authorities',
    label: 'On-Chain Authorities & Token-2022',
    points,
    maxPoints,
    severity: severityFromPoints(points, 8, 16),
    detail,
  };
}

function scoreHoldersAndTrust(top10HolderPct: number | null, verifiedInfo: boolean): RadiationFactor {
  const maxPoints = 15;
  let points = 0;
  const notes: string[] = [];

  if (top10HolderPct !== null && Number.isFinite(top10HolderPct)) {
    if (top10HolderPct > 50) {
      points += 10;
      notes.push(`Top-10 hold ${top10HolderPct.toFixed(1)}% > 50% (+10)`);
    } else if (top10HolderPct > 30) {
      points += 5;
      notes.push(`Top-10 hold ${top10HolderPct.toFixed(1)}% > 30% (+5)`);
    } else {
      notes.push(`Top-10 hold ${top10HolderPct.toFixed(1)}%`);
    }
  } else {
    notes.push('Holder distribution unavailable');
  }

  if (!verifiedInfo) {
    points += 5;
    notes.push('Unverified metadata on CoinGecko/GT (+5)');
  }

  points = Math.min(maxPoints, points);
  return {
    id: 'concentration_trust',
    label: 'Holder Concentration & Trust',
    points,
    maxPoints,
    severity: severityFromPoints(points, 5, 10),
    detail: notes.join('; '),
  };
}

/**
 * Deterministic 0-100 Radiation Score computed server-side from CoinGecko
 * market depth/flow + Solana RPC mint/freeze/Token-2022/holder checks.
 */
export function computeRadiationScore(input: RadiationInput): RadiationReport {
  const factors: RadiationFactor[] = [
    scoreLiquidity(input.reserveUsd, input.volume24hUsd),
    scorePoolAge(input.ageHours),
    scoreSellPressure(input.buys1h, input.sells1h, input.buys24h, input.sells24h),
    scoreRpcAuthorities(input.rpcAudit),
    scoreHoldersAndTrust(input.rpcAudit.top10HolderPct, input.verifiedInfo),
  ];

  const rawScore = Math.min(
    100,
    Math.max(
      0,
      factors.reduce((sum, f) => sum + f.points, 0),
    ),
  );
  // Fail-closed: never classify a token as CLEAN when RPC authority verification failed
  const rpcUnverified =
    input.rpcAudit.mintAuthorityActive === null || input.rpcAudit.tokenProgram === 'unknown';
  const score = rpcUnverified ? Math.max(26, rawScore) : rawScore;
  const level = classifyLevel(score);

  const topRisk = [...factors].sort((a, b) => b.points - a.points)[0];
  const summary =
    level === 'CLEAN'
      ? 'Low radiation profile: healthy pool depth and clean on-chain signals.'
      : level === 'CAUTION'
        ? `Elevated caution (${score}/100): ${topRisk?.detail ?? 'verify pool metrics before signing'}.`
        : `High hazard (${score}/100): ${topRisk?.detail ?? 'thin liquidity or elevated protocol risk'}.`;

  return { score, level, summary, factors };
}

/**
 * Lightweight pre-score for Radar/Search pool lists where full per-mint RPC
 * inspection would exceed rate limits across 20 pools.
 */
export function computePoolQuickRadiation(params: {
  reserveUsd: number;
  ageHours: number | null;
  buys1h: number;
  sells1h: number;
}): { score: number; level: RadiationLevel } {
  const liq = scoreLiquidity(params.reserveUsd).points;
  const age = scorePoolAge(params.ageHours).points;
  const sell = scoreSellPressure(params.buys1h, params.sells1h).points;
  // Scale 60-pt market telemetry slice gently into 0-100 range for list badge
  const raw = liq + age + sell;
  const score = Math.min(100, Math.round(raw * 1.25));
  return { score, level: classifyLevel(score) };
}
