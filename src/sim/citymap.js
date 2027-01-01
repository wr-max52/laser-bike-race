// A picture of a city from above, as SVG text. The seed sheets in docs, the tests and the
// corner map in the game all draw a city this way. North is up: +z is down the page.
const INK = {
  road: '#1b1d2e', alley: '#171927', ground: '#0b0c16', edge: '#05060c',
  plaza: '#3a2f4a', parking: '#20283a', court: '#232a30', circle: '#3a2f4a',
  low: '#2a3050', high: '#6a78c8', rim: '#141726',
  barrier: '#ff3355', roadblock: '#ffb020', car: '#7f8aa8', mast: '#ffe9a8', monument: '#ffd84a', fountain: '#3ad8ff', planter: '#3ad890',
  boost: '#5dff8a', shield: '#ffd84a', start: '#ffffff',
};
const hex = (n) => Math.round(Math.max(0, Math.min(255, n))).toString(16).padStart(2, '0');
function blend(a, b, t) {
  const p = (c, i) => parseInt(c.slice(1 + i * 2, 3 + i * 2), 16);
  return '#' + [0, 1, 2].map((i) => hex(p(a, i) + (p(b, i) - p(a, i)) * t)).join('');
}
const f = (v) => v.toFixed(1);

// `size` is the longer side in pixels. `pickups` and `start` can be left off for the corner map.
export function cityMap(city, { size = 640, pickups = true, start = true, label = '' } = {}) {
  const g = city.grid, wide = g.w * g.cell, deep = g.h * g.cell, k = size / Math.max(wide, deep);
  const out = [`<svg xmlns="http://www.w3.org/2000/svg" width="${f(wide * k)}" height="${f(deep * k)}" viewBox="${f(g.x)} ${f(g.z)} ${f(wide)} ${f(deep)}">`];
  out.push(`<rect x="${f(g.x)}" y="${f(g.z)}" width="${f(wide)}" height="${f(deep)}" fill="${INK.edge}"/>`);
  const b = city.bounds;
  out.push(`<rect x="${f(b.x0)}" y="${f(b.z0)}" width="${f(b.x1 - b.x0)}" height="${f(b.z1 - b.z0)}" fill="${INK.road}"/>`);
  for (const p of city.places) {
    if (p.kind === 'circle') out.push(`<circle cx="${f(p.x)}" cy="${f(p.z)}" r="${f(p.r)}" fill="${INK.circle}"/>`);
    else out.push(`<rect x="${f(p.x0)}" y="${f(p.z0)}" width="${f(p.x1 - p.x0)}" height="${f(p.z1 - p.z0)}" fill="${INK[p.kind]}"/>`);
  }
  const shapes = { building: [], rest: [] };
  for (const o of city.solids) {
    const fill = o.kind === 'building' ? (o.rim ? INK.rim : blend(INK.low, INK.high, Math.min(1, o.h / 130))) : INK[o.kind];
    const s = o.poly
      ? `<polygon points="${Array.from({ length: o.poly.length / 2 }, (_, i) => f(o.poly[i * 2]) + ',' + f(o.poly[i * 2 + 1])).join(' ')}" fill="${fill}"${o.kind === 'building' ? ` stroke="${INK.ground}" stroke-width="1.2"` : ''}/>`
      : `<circle cx="${f(o.x)}" cy="${f(o.z)}" r="${f(Math.max(o.r, 2.5))}" fill="${fill}"/>`;
    shapes[o.kind === 'building' ? 'building' : 'rest'].push(s);
  }
  out.push(...shapes.building, ...shapes.rest);
  if (pickups) for (const p of city.pickups) out.push(`<circle cx="${f(p.x)}" cy="${f(p.z)}" r="4.5" fill="${INK[p.kind]}"/>`);
  if (start) {
    const s = city.start, c = Math.cos(s.a), n = Math.sin(s.a), pt = (u, v) => f(s.x + c * u - n * v) + ',' + f(s.z + n * u + c * v);
    out.push(`<polygon points="${pt(16, 0)} ${pt(-10, 9)} ${pt(-10, -9)}" fill="${INK.start}"/>`);
  }
  if (label) out.push(`<text x="${f(g.x + 16)}" y="${f(g.z + 34)}" font-family="monospace" font-size="30" fill="#8f86c9">${label}</text>`);
  out.push('</svg>');
  return out.join('');
}
