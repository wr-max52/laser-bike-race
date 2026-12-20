// What the player owns and wears. Looks only; nothing here reaches the race rules.
// `storage` is anything with getItem and setItem (the browser's localStorage in the
// game, a plain stand-in in tests), so a reload is just a second createShop on it.
import { SHOP, SHOP_KINDS } from './config.js';

const KEY = 'lbr.shop';

export function createShop(storage, catalog = SHOP) {
  const free = (kind) => catalog.find((i) => i.kind === kind && i.price === 0);
  const item = (id) => catalog.find((i) => i.id === id) || null;
  let state;
  try { state = JSON.parse(storage.getItem(KEY)) || {}; } catch { state = {}; }
  const owned = new Set((state.owned || []).filter(item));
  const equipped = {};
  for (const { kind } of SHOP_KINDS) {
    const f = free(kind);
    if (f) owned.add(f.id);
    const want = item(state.equipped && state.equipped[kind]);
    equipped[kind] = want && want.kind === kind && owned.has(want.id) ? want.id : f ? f.id : null;
  }
  const save = () => storage.setItem(KEY, JSON.stringify({ owned: [...owned], equipped }));

  return {
    catalog,
    owns: (id) => owned.has(id),
    equippedId: (kind) => equipped[kind],
    // The style names the renderer wants: { trail, finish, wreck }.
    looks() {
      const out = {};
      for (const { kind } of SHOP_KINDS) out[kind] = item(equipped[kind])?.look || 'standard';
      return out;
    },
    // Why an item cannot be bought right now, or null if it can.
    blocked(id, balance) {
      const it = item(id);
      if (!it) return 'unknown';
      if (owned.has(id)) return 'owned';
      if (it.price > balance) return 'short';
      return null;
    },
    // Buys and equips. Returns the new balance, or the reason nothing happened.
    buy(id, balance) {
      const why = this.blocked(id, balance);
      if (why) return { ok: false, why, balance };
      const it = item(id);
      owned.add(id);
      equipped[it.kind] = id;
      save();
      return { ok: true, balance: balance - it.price };
    },
    equip(id) {
      const it = item(id);
      if (!it || !owned.has(id)) return false;
      equipped[it.kind] = id;
      save();
      return true;
    },
  };
}
