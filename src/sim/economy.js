// Antes and payouts. Everyone antes the same amount; the house takes its cut from
// every ante; whoever is still alive at the end splits what is left.
import { ECONOMY, FINISH, STREET } from '../config.js';

export function settle(racerIds, survivorIds, ante = ECONOMY.ANTE, cut = ECONOMY.HOUSE_CUT, finisher = null, bonus = FINISH.BONUS, leader = null) {
  const antes = racerIds.length * ante;
  const houseTake = Math.round(antes * cut);
  const pot = antes - houseTake;
  const payouts = {};
  for (const id of racerIds) payouts[id] = 0;

  let share = 0;
  if (survivorIds.length > 0) {
    share = Math.floor(pot / survivorIds.length);
    for (const id of survivorIds) payouts[id] = share;
  } else if (ECONOMY.NO_SURVIVORS === 'refund') {
    share = Math.floor(pot / racerIds.length);
    for (const id of racerIds) payouts[id] = share;
  }
  // The finish line bonus is paid by the league, on top of the pot. If nobody made the
  // line, the rider in front when the race ended gets a share of it, in whole credits.
  const bonuses = [];
  if (finisher !== null && finisher in payouts) {
    payouts[finisher] += bonus;
    bonuses.push({ id: finisher, name: 'Finish line', amount: bonus });
  } else if (leader !== null && leader in payouts) {
    const amount = Math.floor(bonus * FINISH.LEADER_SHARE);
    payouts[leader] += amount;
    bonuses.push({ id: leader, name: 'Leader', amount });
  }
  return { ante, antes, houseTake, pot, share, payouts, survivors: survivorIds.length, bonuses };
}

// What the big button does: with less than the bet it hands out the free refill,
// so a player who runs dry is never left without a way to race. The refill is only for a
// player who can't cover the standard bet: one who is merely short of a bigger bet is
// offered the standard one instead, or mayhem mode would be free to lose.
export function mainButton(balance, ante = ECONOMY.ANTE) {
  if (balance >= ante) return { action: 'race' };
  return { action: balance < ECONOMY.ANTE ? 'refill' : 'lower' };
}

// An Open Street run, in coins: what it cost to join, what the wrecks paid, and the two
// together. Each wreck is paid as it happens, so `net` is what the run did to the wallet.
export function streetRun(wrecks, ante = STREET.ANTE, bounty = STREET.BOUNTY) {
  const earned = wrecks * bounty;
  return { ante, bounty, wrecks, earned, net: earned - ante, even: Math.ceil(ante / bounty) };
}
