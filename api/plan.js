// Phone posts its mix plan here. Writes to paste.rs and stores the paste id
// in a fixed public place so the plan can be read back.
const PASTE = 'https://paste.rs';
const POINTER = 'https://keyvalue.immanuel.co/api/KeyVal/UpdateValue/t0fekv92/plan';

export default async function handler(req, res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
  if (req.method === 'OPTIONS') return res.status(204).end();
  if (req.method !== 'POST') return res.status(405).json({ error: 'POST only' });

  const body = typeof req.body === 'string' ? req.body : JSON.stringify(req.body ?? {});
  const text = body.slice(0, 100000);
  if (!text || text === '{}' || text === 'null') return res.status(400).json({ error: 'empty' });

  try {
    const pasted = await fetch(PASTE, { method: 'POST', body: text });
    const url = (await pasted.text()).trim();
    const id = url.split('/').pop() || '';
    if (id) {
      // Best-effort pointer update; ignore failures
      await fetch(`${POINTER}/${encodeURIComponent(id)}`, {
        method: 'POST',
        headers: { 'Content-Length': '0' },
      }).catch(() => {});
    }
    return res.status(200).json({ ok: true, url, id });
  } catch (err) {
    return res.status(500).json({ error: String(err) });
  }
}
