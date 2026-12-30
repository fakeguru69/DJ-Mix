/** A second opinion on a song's key, from the small S-KEY model: see public/models/keys/NOTICE.txt. */
import * as ort from 'onnxruntime-web/wasm';

/** Camelot code for the model's answer: 0-11 are major keys from A, 12-23 minor keys from B */
function camelot(index: number): string {
  const minor = index >= 12;
  const pitch = minor ? (11 + index - 12) % 12 : (9 + index) % 12; // semitones above C
  const major = minor ? (pitch + 3) % 12 : pitch;
  return `${((7 * major + 7) % 12) + 1}${minor ? 'A' : 'B'}`;
}

export async function findKey(mono22k: Float32Array, base: string): Promise<string> {
  const res = await fetch(`${base}models/keys/skey.onnx`);
  if (!res.ok) throw new Error(`key model: ${res.status}`);
  const session = await ort.InferenceSession.create(new Uint8Array(await res.arrayBuffer()), { executionProviders: ['wasm'], enableCpuMemArena: false });
  try {
    const out = await session.run({ audio: new ort.Tensor('float32', mono22k, [1, mono22k.length]) });
    const scores = Object.values(out)[0].data as Float32Array;
    return camelot(scores.indexOf(Math.max(...scores)));
  } finally {
    await session.release();
  }
}
