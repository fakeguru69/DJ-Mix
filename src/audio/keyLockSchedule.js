/**
 * Validate and bound the region that key-lock rendering will replace.
 * Returns null for invalid or too-short spans so callers can safely retain
 * the original decoded buffer instead of constructing an invalid offline context.
 */
export function resolveKeyLockRenderWindow({ entrySec, rate, holdSec, glideSec, durationSec, sampleRate }) {
  if (![entrySec, rate, holdSec, glideSec, durationSec, sampleRate].every(Number.isFinite) ||
      entrySec < 0 || rate <= 0 || holdSec < 0 || glideSec < 0 ||
      durationSec <= 0 || sampleRate <= 0 || entrySec >= durationSec) return null;
  const fromSec = Math.max(0, entrySec - 0.5);
  const holdEndSec = Math.min(durationSec, entrySec + holdSec * rate);
  const toSec = Math.min(durationSec, holdEndSec + (glideSec * (rate + 1)) / 2);
  const lengthSamples = Math.ceil((toSec - fromSec) * sampleRate);
  if (!Number.isFinite(lengthSamples) || lengthSamples <= sampleRate) return null;
  return {
    fromSec,
    holdEndSec,
    toSec,
    firstSample: Math.floor(fromSec * sampleRate),
    lengthSamples,
  };
}
