// En dag, som den ligger i databasen: læs (fromDoc) og byg det, der skal gemmes (sessData, dayPayload).
import { F } from './fb.js';

export function fromDoc(id, d) {
  const sessions = Object.entries(d.sessions || {})
    .map(([sid, s]) => ({
      id: sid,
      type: s.type === 'night' ? 'night' : 'nap',
      start: s.start,
      end: s.end ?? null,
      manual: !!s.manual,
      excluded: !!s.excluded,
      wakings: (s.wakings || []).map(w => ({ start: w.start, end: w.end ?? null, feed: !!w.feed, ...(w.self != null ? { self: !!w.self } : {}) })),
    }))
    .filter(s => typeof s.start === 'number')
    .sort((a, b) => a.start - b.start);
  return { date: id, note: d.note || '', excluded: !!d.excluded, sessions };
}
export const sessData = s => ({
  type: s.type,
  manual: !!s.manual,
  excluded: !!s.excluded, // udeladt fra statistikken (nætter)
  start: s.start,
  end: s.end ?? null,
  wakings: (s.type === 'night' ? s.wakings || [] : []).map(w => ({
    start: w.start,
    end: w.end ?? null,
    feed: !!w.feed,
    ...(w.self != null ? { self: !!w.self } : {}), // faldt selv til ro (ikke angivet på ældre opvågninger)
  })),
});
// Det, der skal gemmes for en dag: kun de søvnperioder og felter, der er ændret fra oldDay til newDay (null = intet).
export function dayPayload(k, oldDay, newDay) {
  const payload = { date: k, updatedAt: Date.now() };
  const sess = {};
  const olds = new Map(((oldDay && oldDay.sessions) || []).map(s => [s.id, s]));
  for (const s of newDay.sessions) {
    const o = olds.get(s.id);
    const data = sessData(s);
    if (!o || JSON.stringify(sessData(o)) !== JSON.stringify(data)) sess[s.id] = data;
    olds.delete(s.id);
  }
  for (const id of olds.keys()) sess[id] = F.fs.deleteField();
  if (Object.keys(sess).length) payload.sessions = sess;
  if (((oldDay && oldDay.note) || '') !== (newDay.note || '')) payload.note = newDay.note || '';
  if (!!(oldDay && oldDay.excluded) !== !!newDay.excluded) payload.excluded = !!newDay.excluded; // dagen udeladt fra statistikken
  if (!payload.sessions && payload.note === undefined && payload.excluded === undefined) return null;
  return payload;
}
