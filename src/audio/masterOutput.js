/**
 * Shared master peak-guard curve. Keep production and OfflineAudioContext
 * verification on the same transfer curve so a test cannot silently drift.
 */
export const MASTER_OUTPUT_CONFIG = Object.freeze({
  headroomGain: 0.75,
  compressorThresholdDb: -4,
  compressorKneeDb: 4,
  compressorRatio: 12,
  compressorAttackSec: 0.003,
  compressorReleaseSec: 0.25,
  peakGuardOversample: '4x',
  peakGuardKneeStart: 0.72,
  peakGuardCeiling: 0.86,
});

export function buildMasterPeakGuardCurve(
  length = 65536,
  kneeStart = MASTER_OUTPUT_CONFIG.peakGuardKneeStart,
  ceiling = MASTER_OUTPUT_CONFIG.peakGuardCeiling
) {
  if (!Number.isInteger(length) || length < 2 ||
      !Number.isFinite(kneeStart) || !Number.isFinite(ceiling) ||
      kneeStart < 0 || kneeStart >= ceiling || ceiling > 1) {
    throw new RangeError('Invalid master peak-guard curve configuration');
  }
  const curve = new Float32Array(length);
  for (let i = 0; i < curve.length; i++) {
    const x = (i / (curve.length - 1)) * 2 - 1;
    const sign = Math.sign(x);
    const magnitude = Math.abs(x);
    if (magnitude <= kneeStart) {
      curve[i] = x;
    } else {
      const t = Math.min(1, (magnitude - kneeStart) / (1 - kneeStart));
      const shaped = -t * t * t + t * t + t;
      curve[i] = sign * (kneeStart + (ceiling - kneeStart) * shaped);
    }
  }
  return curve;
}
