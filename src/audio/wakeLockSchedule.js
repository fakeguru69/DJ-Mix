/** True only while an asynchronous screen-wake-lock request still belongs to the active playback session. */
export function isCurrentWakeLockRequest(requestGeneration, currentGeneration) {
  return Number.isSafeInteger(requestGeneration) &&
    Number.isSafeInteger(currentGeneration) &&
    requestGeneration === currentGeneration;
}
