// The knockout feed: what the HUD says when a rival goes out. It has its own place and
// look, apart from the banner that boosts and shields use, and every name is in its bike's color.
const tag = (b) => `<b style="color:${b.color}">${b.name}</b>`;

// The line for one 'wreck' event, as { html, color }: the color is that of the rider who
// went out. `events` is everything that happened in the same tick. When two bikes wreck on
// each other that is one line, not two, so the second of the pair gives null.
export function knockout(e, events, bikes) {
  const find = (id) => bikes.find((b) => b.id === id);
  const out = find(e.id), { laser, bike } = e.cause;
  const by = find(laser ?? bike);
  if (!by) return { html: `${tag(out)}<span>HIT A ROADBLOCK</span>`, color: out.color };
  const back = bike === undefined ? -1 : events.findIndex((o) => o.type === 'wreck' && o.id === bike && o.cause.bike === e.id);
  if (back < 0) return { html: `${tag(by)}<span>KNOCKED OUT</span>${tag(out)}`, color: out.color };
  // The player's own wreck has a banner instead of a line, so it never speaks for the pair.
  if (by.isBot && back < events.indexOf(e)) return null;
  return { html: `${tag(out)}<span>AND</span>${tag(by)}<span>BOTH OUT</span>`, color: out.color };
}
