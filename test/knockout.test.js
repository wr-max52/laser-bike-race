import test from 'node:test';
import assert from 'node:assert/strict';
import { knockout } from '../src/knockout.js';

const bikes = [
  { id: 'you', name: 'YOU', color: '#00f0ff', isBot: false },
  { id: 'a', name: 'VOLT', color: '#ff7a00', isBot: true },
  { id: 'b', name: 'NYX', color: '#39ff14', isBot: true },
];
const wreck = (id, cause) => ({ type: 'wreck', id, cause });
const text = (k) => k.html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();

test('a wreck on a laser wall names its owner first, each name in its own color', () => {
  const e = wreck('b', { laser: 'a' }), k = knockout(e, [e], bikes);
  assert.equal(text(k), 'VOLT KNOCKED OUT NYX');
  assert.match(k.html, /color:#ff7a00">VOLT/);
  assert.match(k.html, /color:#39ff14">NYX/);
  assert.equal(k.color, '#39ff14');
});

test('a wreck on another bike credits that bike, the player included', () => {
  const e = wreck('b', { bike: 'you' });
  assert.equal(text(knockout(e, [e], bikes)), 'YOU KNOCKED OUT NYX');
});

test('a roadblock has nobody to credit', () => {
  const e = wreck('a', { barrier: true });
  assert.equal(text(knockout(e, [e], bikes)), 'VOLT HIT A ROADBLOCK');
});

test('two rivals wrecking on each other give one line', () => {
  const evs = [wreck('a', { bike: 'b' }), wreck('b', { bike: 'a' })];
  assert.equal(text(knockout(evs[0], evs, bikes)), 'VOLT AND NYX BOTH OUT');
  assert.equal(knockout(evs[1], evs, bikes), null);
});

test('a rival that wrecks together with the player still gets a line', () => {
  const evs = [wreck('you', { bike: 'a' }), wreck('a', { bike: 'you' })];
  assert.equal(text(knockout(evs[1], evs, bikes)), 'VOLT AND YOU BOTH OUT');
});
