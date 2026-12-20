// The shop: buying, owning and wearing looks.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createShop } from '../src/shop.js';
import { SHOP } from '../src/config.js';

const fakeStorage = () => { const m = new Map(); return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)) }; };
const item = SHOP.find((i) => i.price === 2500);

test('with 10,000 credits, a 2,500 item leaves 7,500, is owned after a reload, and cannot be bought twice', () => {
  const storage = fakeStorage();
  const shop = createShop(storage);
  assert.equal(shop.owns(item.id), false);
  const res = shop.buy(item.id, 10000);
  assert.deepEqual(res, { ok: true, balance: 7500 });
  const again = createShop(storage);   // a reload
  assert.equal(again.owns(item.id), true);
  assert.equal(again.equippedId(item.kind), item.id, 'buying an item puts it on');
  const second = again.buy(item.id, 7500);
  assert.equal(second.ok, false);
  assert.equal(second.why, 'owned');
  assert.equal(second.balance, 7500);
});

test('an item that costs more than the balance cannot be bought', () => {
  const shop = createShop(fakeStorage());
  const res = shop.buy(item.id, 2499);
  assert.deepEqual(res, { ok: false, why: 'short', balance: 2499 });
  assert.equal(shop.owns(item.id), false);
});

test('everyone starts with the free item of each kind, and only owned items can be worn', () => {
  const shop = createShop(fakeStorage());
  assert.deepEqual(shop.looks(), { trail: 'standard', finish: 'standard', wreck: 'standard' });
  assert.equal(shop.equip(item.id), false);
  shop.buy(item.id, 5000);
  assert.equal(shop.looks()[item.kind], item.look);
  const free = SHOP.find((i) => i.kind === item.kind && i.price === 0);
  assert.equal(shop.equip(free.id), true);
  assert.equal(shop.looks()[item.kind], 'standard');
});

test('damaged or stale saved data falls back to the free items', () => {
  const storage = fakeStorage();
  storage.setItem('lbr.shop', '{"owned":["gone-item"],"equipped":{"trail":"gone-item"}}');
  const shop = createShop(storage);
  assert.equal(shop.looks().trail, 'standard');
  storage.setItem('lbr.shop', 'not json');
  assert.equal(createShop(storage).looks().finish, 'standard');
});

test('the catalog has a free item and at least three to buy of each kind', () => {
  for (const kind of ['trail', 'finish', 'wreck']) {
    const of = SHOP.filter((i) => i.kind === kind);
    assert.equal(of.filter((i) => i.price === 0).length, 1);
    assert.ok(of.filter((i) => i.price > 0).length >= 3);
  }
  assert.equal(new Set(SHOP.map((i) => i.id)).size, SHOP.length);
});
