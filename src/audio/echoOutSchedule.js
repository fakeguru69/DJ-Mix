export interface EchoOutScheduleInput {
  now: number;
  contextNow: number;
  outgoingBeatSec: number;
  incomingBeatSec: number;
}

export interface EchoOutSchedule {
  throwAt: number;
  tailEnd: number;
  feedbackStart: number;
  feedbackHoldUntil: number;
  feedbackEnd: number;
  sendPeak: number;
  sendPeakAt: number;
  sendEnd: number;
}

/** Build a finite, bounded audio-clock schedule for the outgoing echo tail. */
export function resolveEchoOutSchedule(input: EchoOutScheduleInput): EchoOutSchedule | null {
  const { now, contextNow, outgoingBeatSec, incomingBeatSec } = input;
  if (![now, contextNow, outgoingBeatSec, incomingBeatSec].every(Number.isFinite) ||
      now < 0 || contextNow < 0 || outgoingBeatSec <= 0 || incomingBeatSec <= 0) return null;
  const tailDuration = incomingBeatSec * 8;
  const throwAt = Math.max(contextNow, now - outgoingBeatSec);
  const tailEnd = now + tailDuration;
  const feedbackHoldUntil = now + incomingBeatSec * 2;
  const sendPeakAt = throwAt + 0.02;
  const sendEnd = now + incomingBeatSec * 0.5;
  if (![tailEnd, feedbackHoldUntil, sendPeakAt, sendEnd].every(Number.isFinite) ||
      tailEnd <= now || sendEnd <= now || feedbackHoldUntil > tailEnd) return null;
  return {
    throwAt,
    tailEnd,
    feedbackStart: 0.62,
    feedbackHoldUntil,
    feedbackEnd: 0.05,
    sendPeak: 1.3,
    sendPeakAt,
    sendEnd,
  };
}
