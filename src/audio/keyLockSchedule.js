/** Return true when the owner has invalidated a key-lock render. */
export function isKeyLockRenderAborted(signal) {
  return signal?.aborted === true;
}

/**
 * Validate and bound the region that key-lock rendering will replace.
 * The render origin is snapped DOWN to a decoded-buffer sample boundary.
 * This keeps Signalsmith's input slice and its scheduled output timeline on
 * the same sample clock, and ensures the final sample reaches the requested
 * (clamped) end of the render window.
 */
export function resolveKeyLockRenderWindow({ entrySec, rate, holdSec, glideSec, durationSec, sampleRate }) {
  if (![entrySec, rate, holdSec, glideSec, durationSec, sampleRate].every(Number.isFinite) ||
      entrySec < 0 || rate <= 0 || holdSec < 0 || glideSec < 0 ||
      durationSec <= 0 || sampleRate <= 0 || entrySec >= durationSec) return null;
  const requestedFromSec = Math.max(0, entrySec - 0.5);
  const firstSample = Math.floor(requestedFromSec * sampleRate);
  const fromSec = firstSample / sampleRate;
  const holdEndSec = Math.min(durationSec, entrySec + holdSec * rate);
  const toSec = Math.min(durationSec, holdEndSec + (glideSec * (rate + 1)) / 2);
  const endSample = Math.ceil(toSec * sampleRate);
  const lengthSamples = endSample - firstSample;
  if (!Number.isFinite(lengthSamples) || lengthSamples <= sampleRate) return null;
  return {
    fromSec,
    holdEndSec,
    toSec,
    firstSample,
    lengthSamples,
  };
}


/**
 * Build one canonical identity for a key-lock render. Prewarm and execution
 * must call this same function so a prepared buffer cannot be reused for a
 * different source, tempo, timing span or decoded-buffer format.
 */
export function buildKeyLockCacheKey({
  incomingTrackId, outgoingTrackId, rate, entrySec, bars, outgoingBpm,
  holdSec, glideSec, sampleRate, bufferLength,
}) {
  if (typeof incomingTrackId !== 'string' || !incomingTrackId ||
      typeof outgoingTrackId !== 'string' || !outgoingTrackId ||
      ![rate, entrySec, bars, outgoingBpm, holdSec, glideSec, sampleRate, bufferLength].every(Number.isFinite) ||
      rate <= 0 || entrySec < 0 || bars <= 0 || outgoingBpm <= 0 ||
      holdSec < 0 || glideSec < 0 || sampleRate <= 0 || bufferLength <= 0) return null;
  return [
    incomingTrackId, outgoingTrackId, rate.toPrecision(8), entrySec.toPrecision(8),
    bars, outgoingBpm.toPrecision(8), holdSec.toPrecision(8), glideSec.toPrecision(8),
    sampleRate, bufferLength,
  ].join('|');
}


/**
 * Validate the offline stretcher result before copying it into a full-track
 * buffer. Worklet/WASM failures must not silently turn into NaNs or a
 * partially-rendered key-locked deck.
 */
export function isValidKeyLockRenderOutput(rendered, expectedChannels, expectedLength, expectedSampleRate) {
  if (!rendered ||
      !Number.isInteger(expectedChannels) || expectedChannels < 1 ||
      !Number.isInteger(expectedLength) || expectedLength < 1 ||
      !Number.isFinite(expectedSampleRate) || expectedSampleRate <= 0 ||
      rendered.numberOfChannels !== expectedChannels ||
      rendered.length !== expectedLength ||
      rendered.sampleRate !== expectedSampleRate ||
      typeof rendered.getChannelData !== 'function') return false;
  for (let channel = 0; channel < expectedChannels; channel++) {
    let samples;
    try { samples = rendered.getChannelData(channel); } catch { return false; }
    if (!samples || samples.length !== expectedLength) return false;
    for (let i = 0; i < samples.length; i++) {
      if (!Number.isFinite(samples[i])) return false;
    }
  }
  return true;
}


/**
 * Bound transition readiness so a stalled offline/worklet render cannot hold
 * the DJ transition state indefinitely. The underlying render is not cancelled;
 * callers must invalidate its cache identity when this rejects.
 */
export function awaitKeyLockReady(promise, timeoutMs) {
  if (!promise || typeof promise.then !== 'function' ||
      !Number.isFinite(timeoutMs) || timeoutMs <= 0) {
    return Promise.reject(new RangeError('Invalid key-lock readiness wait'));
  }
  let timeoutId;
  const timeout = new Promise((_, reject) => {
    timeoutId = setTimeout(() => reject(new Error('Key-lock render timed out')), timeoutMs);
  });
  return Promise.race([promise, timeout]).finally(() => clearTimeout(timeoutId));
}
