#!/usr/bin/env node
/**
 * LINK ARENA v1.0 Headless Balance Simulator
 * - Extracts BALANCE_CONFIG, CATALOG, FACTIONS, FACILITIES, SUPPLY_IDS directly from index.html.
 * - Mode 1 (vsCPU Standard): 3 Factions x 4 Strategies x 50 matches = 600 matches against v1.0 Standard CPU.
 * - Mode 1b (vsCPU Hard): 3 Factions x 4 Strategies x 25 matches = 300 matches against v1.0 Hard CPU.
 * - Mode 2 (PvP League): Symmetric 2-player league across all 12 archetypes (3 Factions x 4 Strategies),
 *   all 66 cross-archetype pairs x 10 matches (5 first / 5 second) = 660 matches (1,320 player-games).
 *
 * Usage:
 *   node scripts/balance_sim.mjs [--out /path/to/results.json]
 */
import fs from 'fs';
import path from 'path';
import vm from 'vm';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const REPO_ROOT = path.resolve(__dirname, '..');
const INDEX_HTML_PATH = path.join(REPO_ROOT, 'index.html');

const outArgIdx = process.argv.indexOf('--out');
const OUT_JSON_PATH = outArgIdx !== -1 && process.argv[outArgIdx + 1]
  ? path.resolve(process.argv[outArgIdx + 1])
  : '/tmp/link_arena_qa/sim_v10_results.json';

// ==================== 1. EXTRACT CONSTANTS FROM index.html ====================
function extractGameData() {
  const html = fs.readFileSync(INDEX_HTML_PATH, 'utf-8');
  const scriptMatch = html.match(/<script[^>]*>([\s\S]*?)<\/script>/);
  if (!scriptMatch) throw new Error('Script tag not found in index.html');
  const src = scriptMatch[1];

  const startIdx = src.indexOf('const BALANCE_CONFIG =');
  const endIdx = src.indexOf('// ==================== GAME STATE');
  if (startIdx === -1 || endIdx === -1) throw new Error('BALANCE_CONFIG section bounds not found');

  const constBlock = src.slice(startIdx, endIdx);
  const sandbox = {};
  vm.runInNewContext(
    `${constBlock}
    this.DATA = {
      BALANCE_CONFIG, TARGET_VP, TOTAL_PLAYERS, MARKET_SLOTS, ROUND_SECONDS,
      BASE_UNEQUIP_COST, BASE_TRASH_COST, BASE_PRAY_COST, BASE_JAM_COST,
      FAITH_THRESHOLDS, UNARMED_WEAPON, CATALOG, SUPPLY_IDS,
      FACTIONS, FACILITIES
    };`,
    sandbox
  );
  return sandbox.DATA;
}

const DATA = extractGameData();
const {
  BALANCE_CONFIG, TARGET_VP, TOTAL_PLAYERS, MARKET_SLOTS, ROUND_SECONDS,
  BASE_UNEQUIP_COST, BASE_TRASH_COST, BASE_PRAY_COST, BASE_JAM_COST,
  FAITH_THRESHOLDS, UNARMED_WEAPON, CATALOG, SUPPLY_IDS,
  FACTIONS, FACILITIES
} = DATA;

// ==================== 2. DETERMINISTIC RNG (Mulberry32) ====================
function createRng(seed) {
  let a = (seed >>> 0) || 1;
  return function () {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function shuffle(arr, rng) {
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
}

// ==================== 3. PLAYER STATE & SHARED WORLD ENGINE ====================
function createPlayerState(uidRef, rng) {
  const makeInstance = (catalogId) => ({ uid: uidRef.v++, id: catalogId });
  const starterPoolIds = [
    'old_ammo', 'old_ammo', 'old_ammo',
    'old_pouch', 'old_pouch',
    'coin_pouch',
    'spark_burst', 'spark_burst',
    'coin_flare', 'power_up', 'ter_outpost'
  ];
  const stock = starterPoolIds.map(makeInstance);
  shuffle(stock, rng);

  return {
    gold: 0,
    baptism: null,
    faith: 0,
    facilities: { mine: 0, arsenal: 0, temple: 0 },
    nextDrawBonus: 0,
    lobbyDiscount: 0,
    nextCombatDmgBonus: 0,
    roundSkillFaithCount: 0,
    roundCraftSkillGoldUsed: false,
    instantUsedOnce: {},
    unequipCount: 0,
    trashCount: 0,
    jammedThisRound: false,
    // Incoming debuffs from opponent (used in PvP mode)
    jamGoldPenalty: 0,
    jamHalveIncome: false,
    jamCostPenalty: 0,
    jamBlockTarget: false,
    jamTargetPenalty: 0,
    equip: { main: makeInstance('basic_shot'), sub: null, basePassives: [], linkedPassives: [] },
    stock,
    cooldown: [],
    altar: [],
    offered: [],
    roundSkills: [],
    heldUids: [],
    boughtItems: new Set(),
    defeatCount: 0,
    totalGoldEarned: 0
  };
}

function makePlayerOps(P, uidRef, rng) {
  const makeInstance = (catalogId) => ({ uid: uidRef.v++, id: catalogId });
  const getFaithLevel = () => {
    if (!P.baptism) return 0;
    let lv = 1;
    for (let i = 2; i <= 5; i++) if (P.faith >= FAITH_THRESHOLDS[i]) lv = i;
    return lv;
  };
  const getPassiveSlotLimit = () => 1 + P.facilities.arsenal;
  const getAltarLimit = () => P.facilities.temple + (P.baptism === 'wealth' ? (getFaithLevel() >= 4 ? BALANCE_CONFIG.factions.wealth.lv4Altar : BALANCE_CONFIG.factions.wealth.lv1Altar) : 0);
  const getDiscount = () => (P.baptism === 'wealth' && getFaithLevel() >= 3) ? BALANCE_CONFIG.factions.wealth.lv3Discount : 0;
  const getCost = (base, isNation = false) => {
    const pen = P.jamCostPenalty || 0;
    return Math.max(1, base + pen - getDiscount() - (isNation ? (P.lobbyDiscount || 0) : 0));
  };
  const getUnequipCost = () => Math.min(BALANCE_CONFIG.maxUnequipCost, BASE_UNEQUIP_COST + P.unequipCount);
  const getTrashCost = () => Math.max(1, BASE_TRASH_COST + P.trashCount * BALANCE_CONFIG.trashCostStep - getDiscount());
  const getSeizeCost = (id) => {
    const base = CATALOG[id].cost + BALANCE_CONFIG.seizePremium;
    const warDisc = (P.baptism === 'war' && getFaithLevel() >= 5) ? BALANCE_CONFIG.factions.war.lv5SeizeDiscount : 0;
    return Math.max(1, getCost(base, true) - warDisc);
  };
  const getAllEquipped = () => [P.equip.main, P.equip.sub, ...P.equip.basePassives, ...P.equip.linkedPassives].filter(Boolean);
  const getAllOwned = () => [...P.stock, ...P.cooldown, ...P.altar, ...P.offered, ...getAllEquipped()];
  const getDeckPoolCount = () => P.stock.length + P.cooldown.length + P.offered.length;
  const countOwnedColor = (color) => getAllOwned().filter(i => CATALOG[i.id].color === color).length;
  const getVp = () => getAllOwned().reduce((a, i) => a + (CATALOG[i.id].vp || 0), 0);
  const countTerritory = (id) => getAllOwned().filter(i => i.id === id).length;
  const removeOneTerritory = (id) => {
    for (const arr of [P.cooldown, P.stock, P.altar, P.offered]) {
      const i = arr.findIndex(x => x.id === id);
      if (i !== -1) {
        const rem = arr.splice(i, 1)[0];
        P.heldUids = P.heldUids.filter(u => u !== rem.uid);
        return true;
      }
    }
    return false;
  };
  const getDrawCount = () => {
    let base = 6;
    if (P.baptism === 'craft') {
      const lv = getFaithLevel();
      base = lv >= 5 ? BALANCE_CONFIG.factions.craft.lv5Draw : lv >= 3 ? BALANCE_CONFIG.factions.craft.lv3Draw : BALANCE_CONFIG.factions.craft.lv1Draw;
    }
    return base + P.nextDrawBonus;
  };
  const getMainColor = () => P.equip.main ? CATALOG[P.equip.main.id].color : 'white';
  const canLinkColor = (color) => (P.baptism === 'craft' && getFaithLevel() >= 5) || color === 'white' || color === getMainColor();
  const findOffered = (uid) => P.offered.find(x => x.uid === uid) || null;
  const getActiveLinkCount = () => {
    let c = 0;
    [P.equip.sub, ...P.equip.basePassives, ...P.equip.linkedPassives].filter(Boolean).forEach(inst => {
      if (canLinkColor(CATALOG[inst.id].color)) c++;
    });
    P.roundSkills.forEach(uid => {
      const inst = findOffered(uid);
      if (inst && canLinkColor(CATALOG[inst.id].color)) c++;
    });
    return c;
  };
  const moveVpToAltarIfPossible = () => {
    const lim = getAltarLimit();
    if (lim <= P.altar.length) return;
    for (const arr of [P.stock, P.cooldown, P.offered]) {
      for (let i = arr.length - 1; i >= 0 && P.altar.length < lim; i--) {
        if (CATALOG[arr[i].id].type === 'vp') {
          const vp = arr.splice(i, 1)[0];
          P.heldUids = P.heldUids.filter(u => u !== vp.uid);
          P.altar.push(vp);
        }
      }
    }
  };
  const addFaith = (amount) => {
    if (!P.baptism || amount <= 0) return false;
    const prev = getFaithLevel();
    P.faith += amount;
    const next = getFaithLevel();
    if (next > prev && P.baptism === 'wealth' && next >= 4) moveVpToAltarIfPossible();
    return next > prev;
  };
  const grantCraftFirstSkillGold = () => {
    if (P.baptism === 'craft' && !P.roundCraftSkillGoldUsed) {
      P.roundCraftSkillGoldUsed = true;
      const b = BALANCE_CONFIG.factions.craft.lv1FirstSkillGold;
      P.gold += b;
      P.totalGoldEarned += b;
      return b;
    }
    return 0;
  };
  const drawForRound = () => {
    moveVpToAltarIfPossible();
    const kept = [];
    for (const uid of P.heldUids) {
      const idx = P.offered.findIndex(x => x.uid === uid);
      if (idx !== -1) kept.push(P.offered.splice(idx, 1)[0]);
    }
    while (P.offered.length > 0) {
      const item = P.offered.pop();
      if (CATALOG[item.id].type !== 'noise') P.cooldown.push(item);
    }
    P.heldUids = [];
    P.roundSkills = [];
    P.roundSkillFaithCount = 0;
    P.roundCraftSkillGoldUsed = false;
    P.instantUsedOnce = {};
    P.jammedThisRound = false;

    const need = getDrawCount();
    P.nextDrawBonus = 0;
    const drawn = [];
    for (let i = 0; i < need; i++) {
      if (P.stock.length === 0) {
        if (P.cooldown.length === 0) break;
        P.stock = P.cooldown.splice(0);
        shuffle(P.stock, rng);
        moveVpToAltarIfPossible();
        if (P.stock.length === 0) break;
      }
      drawn.push(P.stock.pop());
    }
    P.offered = [...kept, ...drawn];
  };
  const buildCombatStats = () => {
    const E = P.equip;
    const fLv = getFaithLevel();
    const passives = [...E.basePassives, ...E.linkedPassives].map(i => CATALOG[i.id]);
    const arsenalDmg = BALANCE_CONFIG.facilities.arsenal.dmgBonus[P.facilities.arsenal];
    let dmgMult = 1.0 + arsenalDmg + (P.baptism === 'war' && fLv >= 2 ? BALANCE_CONFIG.factions.war.lv2DmgBonus : 0) + (P.nextCombatDmgBonus || 0);
    let vpDmgMult = 1.0 + (P.baptism === 'war' ? (fLv >= 4 ? BALANCE_CONFIG.factions.war.lv4VpDmgBonus : BALANCE_CONFIG.factions.war.lv1VpDmgBonus) : 0);
    let cdMult = 1.0 * (P.baptism === 'war' && fLv >= 4 ? BALANCE_CONFIG.factions.war.lv4CdMult : 1.0);
    if (P.baptism === 'craft' && fLv >= 3) {
      const linkCnt = getActiveLinkCount();
      cdMult *= Math.max(0.50, 1.0 - linkCnt * 0.08 - 0.08);
    }
    let extraShots = 0;
    let dropChanceBonus = BALANCE_CONFIG.facilities.mine.dropBonus[P.facilities.mine] + ((P.baptism === 'wealth' && fLv >= 2) ? BALANCE_CONFIG.factions.wealth.lv2DropBonus : 0);
    let roundEndGoldBonus = 0;
    let magnetRange = 68 * ((P.baptism === 'wealth' && fLv >= 2) ? BALANCE_CONFIG.factions.wealth.lv2MagnetMult : 1.0);
    let skillMult = (P.baptism === 'craft' && fLv >= 2) ? BALANCE_CONFIG.factions.craft.lv2CombatSkillMult : 1.0;
    let takenDmgMult = (P.baptism === 'wealth' && fLv >= 2) ? BALANCE_CONFIG.factions.wealth.lv2TakenDmgMult : 1.0;
    let allPierce = (P.baptism === 'war' && fLv >= 5);
    const blueCount = countOwnedColor('blue');

    for (const p of passives) {
      if (p.id === 'power_up') dmgMult += 0.25;
      if (p.id === 'weakpoint_pass') vpDmgMult += 0.6;
      if (p.id === 'multi_pass') extraShots += 1;
      if (p.id === 'berserk_circuit') { cdMult *= 0.8; dmgMult += 0.2; }
      if (p.id === 'old_pouch') dropChanceBonus += 0.05;
      if (p.id === 'coin_pouch') { dropChanceBonus += 0.15; roundEndGoldBonus += 1; }
      if (p.id === 'magnet_field') { magnetRange += 135; dropChanceBonus += 0.2; }
      if (p.id === 'volume_link') {
        cdMult *= 0.90;
        if (blueCount >= 3) { cdMult *= 0.85; dmgMult += 0.2; }
      }
    }
    const hasWeapon = !!E.main || !!E.sub;
    const droneCount = BALANCE_CONFIG.facilities.arsenal.drones[P.facilities.arsenal];
    return {
      mainItem: E.main ? CATALOG[E.main.id] : (hasWeapon ? null : UNARMED_WEAPON),
      subItem: E.sub ? CATALOG[E.sub.id] : null,
      dmgMult, vpDmgMult, cdMult, extraShots, dropChanceBonus, roundEndGoldBonus, magnetRange, skillMult, takenDmgMult, allPierce, droneCount
    };
  };

  return {
    P, makeInstance, getFaithLevel, getPassiveSlotLimit, getAltarLimit, getDiscount, getCost,
    getUnequipCost, getTrashCost, getSeizeCost, getAllEquipped, getAllOwned, getDeckPoolCount,
    countOwnedColor, getVp, countTerritory, removeOneTerritory, getDrawCount, canLinkColor,
    moveVpToAltarIfPossible, addFaith, grantCraftFirstSkillGold, drawForRound, buildCombatStats
  };
}

function applyInstantSkill(ops, oppTarget, inst) {
  const P = ops.P;
  const item = CATALOG[inst.id];
  const kind = item.skillKind;
  const fMult = (P.baptism === 'craft' && ops.getFaithLevel() >= 2) ? BALANCE_CONFIG.factions.craft.lv2InstantSkillMult : 1.0;
  if (P.baptism && P.roundSkillFaithCount < 2) {
    const fac = FACTIONS.find(f => f.id === P.baptism);
    if (fac && fac.color === item.color) { P.roundSkillFaithCount++; ops.addFaith(1); }
  }
  ops.grantCraftFirstSkillGold();

  if (kind === 'spy_embezzle') {
    const steal = Math.min(oppTarget.gold, Math.round(2 * fMult));
    oppTarget.gold -= steal;
    P.gold += steal;
    P.totalGoldEarned += steal;
    if (P.baptism) ops.addFaith(1);
  } else if (kind === 'spy_leak') {
    const drain = Math.min(oppTarget.gold, Math.round(1 * fMult));
    oppTarget.gold -= drain;
    oppTarget.jamTargetPenalty += 0.25;
    oppTarget.jamCostPenalty += 1;
    P.nextDrawBonus += 1;
  } else if (kind === 'spy_lobby') {
    P.lobbyDiscount += Math.round(2 * fMult);
  } else if (kind === 'spy_resell') {
    const targetArr = P.cooldown.find(x => CATALOG[x.id].isJunk) ? P.cooldown :
                      P.stock.find(x => CATALOG[x.id].isJunk) ? P.stock : null;
    if (targetArr) {
      const tIdx = targetArr.findIndex(x => CATALOG[x.id].isJunk);
      targetArr.splice(tIdx, 1);
      const gain = Math.round(2 * fMult);
      P.gold += gain;
      P.totalGoldEarned += gain;
    } else {
      P.gold += 1;
      P.totalGoldEarned += 1;
    }
  } else if (kind === 'ev_pact') {
    oppTarget.jamTargetPenalty += 0.35;
    if (P.baptism) ops.addFaith(1);
    P.nextCombatDmgBonus += Math.round(25 * fMult) / 100;
  } else if (kind === 'ev_monopoly') {
    const g = Math.round(2 * fMult);
    P.gold += g;
    P.totalGoldEarned += g;
    P.lobbyDiscount += 1;
  } else if (kind === 'ev_intel_net') {
    const drain = Math.min(oppTarget.gold, Math.round(1 * fMult));
    oppTarget.gold -= drain;
    if (P.baptism) ops.addFaith(1);
    P.nextDrawBonus += 2;
  }
}

function simulatePlayerCombat(ops, oppTarget, round, rng) {
  const P = ops.P;
  const usesPerSkill = (P.baptism === 'craft' && ops.getFaithLevel() >= 4) ? BALANCE_CONFIG.factions.craft.lv4CombatSkillUses : 1;
  const maxInstantUses = (P.baptism === 'craft' && ops.getFaithLevel() >= 4) ? BALANCE_CONFIG.factions.craft.lv4InstantSkillUses : 1;
  const activeSkills = [];
  let sabotageWeakness = false;
  let sabotageBurstDmg = 0;

  const selectedUids = P.roundSkills.slice();
  for (const uid of selectedUids) {
    const idx = P.offered.findIndex(x => x.uid === uid);
    if (idx === -1) continue;
    const inst = P.offered[idx];
    const item = CATALOG[inst.id];
    if (!item) continue;
    if (item.instantSkill) {
      const remUses = (maxInstantUses >= 2 && !P.instantUsedOnce[uid]) ? 2 : 1;
      delete P.instantUsedOnce[uid];
      P.offered.splice(idx, 1);
      P.roundSkills = P.roundSkills.filter(x => x !== uid);
      P.heldUids = P.heldUids.filter(x => x !== uid);
      P.cooldown.push(inst);
      for (let u = 0; u < remUses; u++) applyInstantSkill(ops, oppTarget, inst);
    } else if (item.autoCombatStart) {
      sabotageWeakness = true;
      oppTarget.jamHalveIncome = true;
      const statsTmp = ops.buildCombatStats();
      sabotageBurstDmg += 20 * statsTmp.skillMult * usesPerSkill;
      if (P.baptism && P.roundSkillFaithCount < 2) {
        const fac = FACTIONS.find(f => f.id === P.baptism);
        if (fac && fac.color === item.color) { P.roundSkillFaithCount++; ops.addFaith(1); }
      }
    } else {
      activeSkills.push({ item, uses: usesPerSkill });
    }
  }

  const S = ops.buildCombatStats();
  const R = round;

  const weaponDps = (w, isMain) => {
    if (!w) return { single: 0, crowd: 0, vpDps: 0, safety: 0 };
    const cd = Math.max(isMain ? 0.16 : 0.18, w.cd * S.cdMult);
    const count = 1 + S.extraShots;
    const dmg = w.dmg * S.dmgMult;
    const rate = 1 / cd;
    let hitCount = count;
    let crowdMult = 1.0;
    let safety = 0.0;
    if (w.kind === 'shot') crowdMult = S.allPierce ? 2.1 : 1.0;
    else if (w.kind === 'laser') crowdMult = 2.4;
    else if (w.kind === 'heavy') { crowdMult = 2.2; safety = 0.1; }
    else if (w.kind === 'wave') { crowdMult = 3.1; safety = 0.45; }
    else if (w.kind === 'homing') { hitCount = count * 2; crowdMult = S.allPierce ? 1.9 : 1.15; safety = 0.15; }
    const single = dmg * hitCount * rate;
    return { single, crowd: single * crowdMult, vpDps: single * S.vpDmgMult * (w.vpMult || 1.0), safety };
  };

  const mW = weaponDps(S.mainItem, true);
  const sW = weaponDps(S.subItem, false);
  const droneSingle = S.droneCount > 0 ? (12 * S.dmgMult * S.droneCount * (S.allPierce ? 1.5 : 1.0)) / 0.68 : 0;

  let skillCrowdDmg = sabotageBurstDmg * 3.5;
  let skillVpBurst = 0;
  let skillGold = 0;
  let soulHuntBonus = 0;
  let odDuration = 0;
  let slowDuration = 0;
  let scrapPending = 0;
  let coinMagnetBoost = false;

  for (const sk of activeSkills) {
    const kind = sk.item.skillKind;
    for (let u = 0; u < sk.uses; u++) {
      ops.grantCraftFirstSkillGold();
      if (P.baptism && P.roundSkillFaithCount < 2) {
        const fac = FACTIONS.find(f => f.id === P.baptism);
        if (fac && fac.color === sk.item.color) { P.roundSkillFaithCount++; ops.addFaith(1); }
      }
      const m = S.skillMult;
      if (kind === 'old_ammo') skillCrowdDmg += 16 * m * 2.5;
      else if (kind === 'burst') skillCrowdDmg += 36 * m * 3.5;
      else if (kind === 'coin_flare') { skillGold += Math.max(1, Math.round(1 * m)); coinMagnetBoost = true; }
      else if (kind === 'meteor') { skillCrowdDmg += 75 * m * 5.0; skillVpBurst += 75 * m * S.vpDmgMult; }
      else if (kind === 'soul_hunt') { skillVpBurst += 110 * m * S.vpDmgMult; soulHuntBonus += 4; }
      else if (kind === 'overdrive') odDuration += 5.0 * m;
      else if (kind === 'golden_rain') { skillGold += Math.round(3 * m); skillCrowdDmg += 20 * m * 6.0; skillVpBurst += 20 * m * S.vpDmgMult; }
      else if (kind === 'noise_jammer') { skillCrowdDmg += 25 * m * 3.5; oppTarget.jamGoldPenalty += 2; oppTarget.jamTargetPenalty += 0.35; }
      else if (kind === 'gold_drain') {
        const steal = Math.min(oppTarget.gold, Math.round(2 * m));
        oppTarget.gold -= steal; skillGold += steal; coinMagnetBoost = true;
      }
      else if (kind === 'time_lock') { slowDuration += 3.5 * m; oppTarget.jamTargetPenalty += 0.50; }
      else if (kind === 'scrap_cannon') { skillCrowdDmg += 45 * m * 4.0; scrapPending++; }
      else if (kind === 'elite_call') { skillCrowdDmg += 25 * m * 3.2; P.nextDrawBonus += 2; }
      else if (kind === 'total_war') {
        const redCnt = ops.countOwnedColor('red');
        const d = Math.round(40 * (1 + redCnt * 0.25) * m);
        skillCrowdDmg += d * 5.2; skillVpBurst += d * S.vpDmgMult;
      }
      else if (kind === 'grand_convoy') {
        const poolSz = ops.getDeckPoolCount();
        skillGold += Math.round((poolSz >= 14 ? 5 : 2) * m);
      }
    }
  }

  const odFactor = 1.0 + Math.min(ROUND_SECONDS, odDuration) / ROUND_SECONDS;
  const totalCrowdDps = (mW.crowd + sW.crowd + droneSingle * 1.1) * odFactor;
  const totalVpDps = (mW.vpDps + sW.vpDps + droneSingle * S.vpDmgMult) * odFactor;

  const initCount = Math.min(14, 4 + R);
  const spawnInterval = Math.max(0.45, 1.25 - R * 0.09);
  const spawnBatch = R >= 7 ? 3 : R >= 4 ? 2 : 1;
  const totalPossibleEnemies = Math.min(65, initCount + Math.floor(ROUND_SECONDS / spawnInterval) * spawnBatch);

  // Fixed v1.0 spawn distribution (big reachable in R3+)
  const pElite = R >= 5 ? 0.18 : 0;
  const pFast = R >= 5 ? 0.20 : R >= 3 ? 0.24 : 0;
  const pBig = R >= 5 ? 0.20 : R >= 3 ? 0.22 : 0.25;
  const pNorm = 1 - pElite - pFast - pBig;
  const avgEnemyHp = pElite * (32 + R * 8) + pFast * (8 + R * 3) + pBig * (19 + R * 5) + pNorm * (10 + Math.round(R * 3.5));
  const avgBaseDrop = pElite * 1.0 * 2 + pBig * BALANCE_CONFIG.enemyDropBig + (pFast + pNorm) * BALANCE_CONFIG.enemyDropNormal;

  const enemyThreat = (12 + R * 4.2 + (R >= 5 ? 5 : 0)) * (1 - Math.min(0.45, slowDuration / 14));
  const playerDefensePower = (totalCrowdDps * 0.16 + skillCrowdDmg * 0.012) * (1 + mW.safety + sW.safety + (odDuration > 0 ? 0.2 : 0));
  const pressureRatio = enemyThreat / Math.max(8, playerDefensePower + 12);
  const expectedHits = Math.max(0.3, pressureRatio * 8.2 * (0.75 + rng() * 0.5));
  const avgHitDmg = (8.5 + (R >= 5 ? 2.5 : 0)) * S.takenDmgMult;
  const totalDmgTaken = expectedHits * avgHitDmg;
  const maxHp = BALANCE_CONFIG.playerMaxHp;
  const defeated = totalDmgTaken >= maxHp;
  const surviveFrac = defeated ? Math.max(0.42, Math.min(0.92, maxHp / Math.max(maxHp + 1, totalDmgTaken))) : 1.0;
  const effTime = ROUND_SECONDS * surviveFrac;

  const totalCrowdOutput = totalCrowdDps * effTime * 0.72 + skillCrowdDmg;
  const kills = Math.max(1, Math.min(Math.floor(totalPossibleEnemies * surviveFrac), Math.floor(totalCrowdOutput / Math.max(8, avgEnemyHp))));

  const vpHp = Math.round((46 + R * 11) * (sabotageWeakness ? 0.65 : 1));
  let vpKilled = 0;
  let vpGold = 0;
  const warLv = P.baptism === 'war' ? ops.getFaithLevel() : 0;
  const perVpGoldBase = BALANCE_CONFIG.vpTargetBaseGold + (P.baptism === 'war' ? BALANCE_CONFIG.factions.war.lv1VpKillGold : 0) + (P.baptism === 'war' && warLv >= 3 ? BALANCE_CONFIG.factions.war.lv3VpKillGold : 0);

  const targetPen = P.jamTargetPenalty || 0;
  if (!P.jamBlockTarget) {
    if (effTime > 4.0) {
      const dmgWindow1 = totalVpDps * Math.min(9.0, effTime - 3.0) * 0.55 + skillVpBurst;
      const killProb1 = Math.min(0.98, Math.max(0.03, dmgWindow1 / (vpHp * 1.05) - targetPen));
      if (rng() < killProb1) { vpKilled++; vpGold += perVpGoldBase + (soulHuntBonus > 0 ? 4 : 0); ops.addFaith(1); }
    }
    if (effTime > 11.5) {
      const dmgWindow2 = totalVpDps * Math.min(6.5, effTime - 10.0) * 0.52 + skillVpBurst * 0.3;
      const killProb2 = Math.min(0.95, Math.max(0.02, dmgWindow2 / (vpHp * 1.1) - targetPen));
      if (rng() < killProb2) { vpKilled++; vpGold += perVpGoldBase; ops.addFaith(1); }
    }
  }

  if (kills + vpKilled >= 25) ops.addFaith(1);

  // Auto-collect remaining coins when surviving boosts pickup rate near 1.0 for late coins
  const pickupRate = !defeated
    ? (coinMagnetBoost ? 0.98 : Math.min(0.97, 0.72 + (S.magnetRange - 68) * 0.0018))
    : (coinMagnetBoost ? 0.90 : Math.min(0.88, 0.58 + (S.magnetRange - 68) * 0.0018));
  const effDropPerKill = Math.min(1.0 + pElite, avgBaseDrop + S.dropChanceBonus);
  const enemyCoins = Math.round(kills * effDropPerKill * pickupRate);

  let containerGold = 0;
  const mineLv = P.facilities.mine;
  for (const c of BALANCE_CONFIG.facilities.mine.containers[mineLv]) {
    if (effTime >= c.time && rng() < 0.88) containerGold += c.val;
  }

  const templeFaith = P.baptism ? BALANCE_CONFIG.facilities.temple.autoFaith[P.facilities.temple] : 0;
  if (templeFaith > 0) ops.addFaith(templeFaith);

  const fLv = ops.getFaithLevel();
  let actionGold = enemyCoins + Math.round(vpGold * (!defeated ? 0.98 : pickupRate)) + containerGold + skillGold;
  if (P.baptism === 'wealth' && fLv >= 5) actionGold = Math.round(actionGold * BALANCE_CONFIG.factions.wealth.lv5ActionGoldMult);
  let autoIncome = BALANCE_CONFIG.facilities.mine.autoGold[P.facilities.mine] + S.roundEndGoldBonus
    + (P.baptism === 'wealth' ? (fLv >= 5 ? BALANCE_CONFIG.factions.wealth.lv5AutoGold : fLv >= 3 ? BALANCE_CONFIG.factions.wealth.lv3AutoGold : BALANCE_CONFIG.factions.wealth.lv1AutoGold) : 0);
  if (P.jamHalveIncome) autoIncome = Math.floor(autoIncome / 2);
  let totalGold = Math.max(1, actionGold + autoIncome - (P.jamGoldPenalty || 0));

  P.gold += totalGold;
  P.totalGoldEarned += totalGold;

  P.jamGoldPenalty = 0;
  P.jamHalveIncome = false;
  P.jamBlockTarget = false;
  P.jamTargetPenalty = 0;

  if (defeated) {
    P.defeatCount++;
    const rawLoss = Math.ceil(P.gold * BALANCE_CONFIG.defeatLossRate);
    const lostG = P.gold > 0 ? Math.min(P.gold, Math.min(BALANCE_CONFIG.defeatLossMax, Math.max(BALANCE_CONFIG.defeatLossMin, rawLoss))) : 0;
    P.gold = Math.max(0, P.gold - lostG);
  }

  for (let k = 0; k < scrapPending; k++) {
    const findJunk = (arr) => {
      const i = arr.findIndex(x => CATALOG[x.id].isJunk);
      return i !== -1 ? arr.splice(i, 1)[0] : null;
    };
    const removed = findJunk(P.cooldown) || findJunk(P.stock);
    const bonus = removed ? 2 : 1;
    P.gold += bonus;
    P.totalGoldEarned += bonus;
  }
}

function runPlayerCustomPhase(ops, world, oppTarget, oppOpsOrCpu, facId, strategy, rng) {
  const P = ops.P;

  const equipAndSelectSkills = () => {
    const E = P.equip;
    const offeredWeapons = P.offered.filter(x => CATALOG[x.id].type === 'weapon');
    for (const w of offeredWeapons) {
      if (!E.sub) {
        const idx = P.offered.findIndex(x => x.uid === w.uid);
        if (idx !== -1) E.sub = P.offered.splice(idx, 1)[0];
      } else if (E.main && E.main.id === 'basic_shot' && P.gold >= ops.getUnequipCost() + 4) {
        P.gold -= ops.getUnequipCost();
        P.unequipCount++;
        P.cooldown.push(E.main);
        const idx = P.offered.findIndex(x => x.uid === w.uid);
        if (idx !== -1) E.main = P.offered.splice(idx, 1)[0];
      }
    }
    const offeredPassives = P.offered
      .filter(x => CATALOG[x.id].type === 'passive' && !CATALOG[x.id].isJunk)
      .sort((a, b) => CATALOG[b.id].cost - CATALOG[a.id].cost);
    for (const p of offeredPassives) {
      const idx = P.offered.findIndex(x => x.uid === p.uid);
      if (idx === -1) continue;
      if (E.basePassives.length < ops.getPassiveSlotLimit()) E.basePassives.push(P.offered.splice(idx, 1)[0]);
      else if (ops.canLinkColor(CATALOG[p.id].color)) E.linkedPassives.push(P.offered.splice(idx, 1)[0]);
    }
    const maxInstantUses = (P.baptism === 'craft' && ops.getFaithLevel() >= 4) ? BALANCE_CONFIG.factions.craft.lv4InstantSkillUses : 1;
    const instants = P.offered.filter(x => CATALOG[x.id].instantSkill);
    for (const inst of instants) {
      const idx = P.offered.findIndex(x => x.uid === inst.uid);
      if (idx === -1) continue;
      P.offered.splice(idx, 1);
      P.cooldown.push(inst);
      for (let u = 0; u < maxInstantUses; u++) applyInstantSkill(ops, oppTarget, inst);
    }
    const skills = P.offered
      .filter(x => CATALOG[x.id].type === 'skill' && !CATALOG[x.id].instantSkill)
      .sort((a, b) => (CATALOG[b.id].isJunk ? 0 : 10 + CATALOG[b.id].cost) - (CATALOG[a.id].isJunk ? 0 : 10 + CATALOG[a.id].cost));
    for (const sk of skills) {
      if (P.roundSkills.length < 2 || ops.canLinkColor(CATALOG[sk.id].color)) P.roundSkills.push(sk.uid);
    }
  };

  const tryBuyTerritory = (id) => {
    const item = CATALOG[id];
    if (item.requiresBaptism && !P.baptism) return false;
    const stock = world.marketStock[id] || 0;
    if (stock > 0) {
      const cost = ops.getCost(item.cost, true);
      if (P.gold < cost) return false;
      P.gold -= cost;
      if (P.lobbyDiscount > 0) P.lobbyDiscount = 0;
      world.marketStock[id]--;
      const inst = ops.makeInstance(id);
      if (P.altar.length < ops.getAltarLimit()) P.altar.push(inst); else P.cooldown.push(inst);
      return true;
    } else {
      const oppHas = oppOpsOrCpu.isCpu ? (oppOpsOrCpu.territories[id] || 0) : oppOpsOrCpu.countTerritory(id);
      if (oppHas <= 0) return false;
      const seizeCost = ops.getSeizeCost(id);
      if (P.gold < seizeCost) return false;
      P.gold -= seizeCost;
      if (P.lobbyDiscount > 0) P.lobbyDiscount = 0;
      if (oppOpsOrCpu.isCpu) oppOpsOrCpu.territories[id]--;
      else oppOpsOrCpu.removeOneTerritory(id);
      const inst = ops.makeInstance(id);
      if (P.altar.length < ops.getAltarLimit()) P.altar.push(inst); else P.cooldown.push(inst);
      return true;
    }
  };

  const tryUpgradeFacility = (fid) => {
    const fac = FACILITIES.find(f => f.id === fid);
    const lv = P.facilities[fid];
    if (lv >= 3) return false;
    const cost = ops.getCost(fac.costs[lv], true);
    if (P.gold < cost) return false;
    P.gold -= cost;
    if (P.lobbyDiscount > 0) P.lobbyDiscount = 0;
    P.facilities[fid]++;
    if (fid === 'temple') ops.moveVpToAltarIfPossible();
    return true;
  };

  const tryBuyMarket = (entry) => {
    const idx = world.marketDisplay.findIndex(x => x.muid === entry.muid);
    if (idx === -1) return false;
    const cost = ops.getCost(CATALOG[entry.id].cost);
    if (P.gold < cost) return false;
    P.gold -= cost;
    world.marketDisplay.splice(idx, 1);
    P.offered.push(ops.makeInstance(entry.id));
    P.boughtItems.add(entry.id);
    return true;
  };

  const tryTrashJunk = () => {
    const cost = ops.getTrashCost();
    if (P.gold < cost) return false;
    for (const arr of [P.cooldown, P.stock]) {
      const idx = arr.findIndex(x => CATALOG[x.id].isJunk);
      if (idx !== -1) { P.gold -= cost; P.trashCount++; arr.splice(idx, 1); return true; }
    }
    return false;
  };

  const scoreItem = (id) => {
    const item = CATALOG[id];
    const facColor = FACTIONS.find(f => f.id === facId).color;
    let s = 10;
    if (item.type === 'weapon') {
      const haveStrong = (P.equip.main && P.equip.main.id !== 'basic_shot') || !!P.equip.sub;
      s += haveStrong ? 2 : 16;
    }
    if (item.type === 'passive') s += 11;
    if (item.color === facColor) s += 5;
    if (strategy === 'thin') {
      if (id === 'scrap_cannon' || id === 'spy_resell' || id === 'elite_call') s += 18;
      if (id === 'ev_intel_net' || id === 'ev_monopoly' || id === 'spy_lobby') s += 10;
      if (id === 'total_war' || id === 'grand_convoy' || id === 'volume_link') s -= 8;
    } else if (strategy === 'thick') {
      if (id === 'total_war' || id === 'grand_convoy' || id === 'volume_link') s += 20;
      if (item.type === 'weapon' || item.type === 'passive') s += 8;
      if (id === 'scrap_cannon' || id === 'spy_resell') s -= 10;
    } else if (strategy === 'facility') {
      if (id === 'spy_lobby' || id === 'ev_monopoly' || id === 'golden_rain' || id === 'magnet_field') s += 14;
      if (item.type === 'passive') s += 10;
    } else if (strategy === 'spy') {
      if (item.subType === 'spy' || item.subType === 'event') s += 22;
      if (id === 'noise_jammer' || id === 'gold_drain' || id === 'time_lock') s += 16;
    }
    return s + rng() * 4;
  };

  equipAndSelectSkills();

  if (!P.baptism && P.gold >= BALANCE_CONFIG.baptismCost) {
    P.gold -= BALANCE_CONFIG.baptismCost;
    P.baptism = facId;
    P.faith = 0;
    ops.moveVpToAltarIfPossible();
  }

  const oppVp = oppOpsOrCpu.isCpu
    ? (oppOpsOrCpu.territories.ter_outpost + oppOpsOrCpu.territories.ter_city * 2 + oppOpsOrCpu.territories.ter_citadel * 4)
    : oppOpsOrCpu.getVp();

  const needVp = TARGET_VP - ops.getVp();
  if (needVp <= 4 && tryBuyTerritory('ter_citadel')) { P.jamCostPenalty = 0; return; }
  if (needVp <= 2 && tryBuyTerritory('ter_city')) { P.jamCostPenalty = 0; return; }
  if (needVp <= 1 && tryBuyTerritory('ter_outpost')) { P.jamCostPenalty = 0; return; }

  if (strategy === 'facility') {
    if (P.facilities.mine < 2) tryUpgradeFacility('mine');
    if (P.facilities.arsenal < 2) tryUpgradeFacility('arsenal');
    if (P.facilities.temple < 2 && world.round >= 3) tryUpgradeFacility('temple');
    if (world.round >= 5 && P.facilities.mine < 3 && oppVp < 14) tryUpgradeFacility('mine');
    if (world.round >= 5 && P.facilities.arsenal < 3 && oppVp < 14) tryUpgradeFacility('arsenal');
  } else if (strategy === 'thin') {
    if (P.facilities.temple < 2 && world.round >= 2) tryUpgradeFacility('temple');
    if (P.facilities.arsenal < 1 && world.round >= 3) tryUpgradeFacility('arsenal');
    if (P.trashCount < 4) tryTrashJunk();
  } else if (strategy === 'thick') {
    if (P.facilities.arsenal < 2 && world.round >= 3) tryUpgradeFacility('arsenal');
    if (P.facilities.mine < 1 && world.round >= 3) tryUpgradeFacility('mine');
  } else if (strategy === 'spy') {
    if (!P.jammedThisRound && world.round >= 3 && oppTarget.gold >= 5 && P.gold >= ops.getCost(BASE_JAM_COST) + 4) {
      P.gold -= ops.getCost(BASE_JAM_COST);
      P.jammedThisRound = true;
      oppTarget.jamGoldPenalty += 3;
      oppTarget.jamTargetPenalty += 0.45;
    }
    if (P.facilities.mine < 1 && world.round >= 3) tryUpgradeFacility('mine');
    if (P.facilities.arsenal < 1 && world.round >= 4) tryUpgradeFacility('arsenal');
  }

  const poolTarget = strategy === 'thin' ? 10 : strategy === 'thick' ? 19 : strategy === 'spy' ? 15 : 13;
  const maxBuys = strategy === 'thick' ? 3 : strategy === 'spy' ? 2 : 1;
  let buys = 0;
  if (ops.getDeckPoolCount() < poolTarget || world.round <= 4) {
    const scored = world.marketDisplay.map(e => ({ entry: e, score: scoreItem(e.id) })).sort((a, b) => b.score - a.score);
    for (const { entry, score } of scored) {
      if (buys >= maxBuys) break;
      if (strategy === 'thin' && score < 20 && world.round > 2) continue;
      if (world.round >= 6 && oppVp >= 12 && P.gold < 15) break;
      if (tryBuyMarket(entry)) buys++;
    }
    if (buys > 0) equipAndSelectSkills();
  }

  if (P.baptism && ops.getFaithLevel() < 5 && world.round >= 4 && world.round <= 8) {
    const nextReq = FAITH_THRESHOLDS[ops.getFaithLevel() + 1];
    if (nextReq - P.faith <= 2 && P.gold >= ops.getCost(BASE_PRAY_COST) + 6) {
      P.gold -= ops.getCost(BASE_PRAY_COST);
      ops.addFaith(2);
    }
  }

  const shouldBuyVp = P.baptism && (world.round >= 4 || oppVp >= 7 || P.gold >= 15);
  if (shouldBuyVp) {
    for (let k = 0; k < 2; k++) {
      if (ops.getVp() >= TARGET_VP) break;
      if (tryBuyTerritory('ter_citadel')) continue;
      if (ops.getVp() + 2 >= TARGET_VP || world.round >= 6 || oppVp >= 11) {
        if (tryBuyTerritory('ter_city')) continue;
      }
      if (ops.getVp() + 1 >= TARGET_VP || (world.marketStock.ter_citadel <= 0 && world.marketStock.ter_city <= 0)) {
        if (tryBuyTerritory('ter_outpost')) continue;
      }
      break;
    }
  }
  P.jamCostPenalty = 0;
}

function createWorld(uidRef, rng) {
  const marketDeck = [];
  for (const id of SUPPLY_IDS) {
    for (let c = 0; c < TOTAL_PLAYERS; c++) marketDeck.push({ muid: uidRef.v++, id });
  }
  shuffle(marketDeck, rng);
  const world = {
    round: 1,
    marketDeck,
    marketDisplay: [],
    marketStock: { ...BALANCE_CONFIG.territoryStock }
  };
  const refreshMarket = () => {
    if (world.marketDisplay.length > 0) {
      world.marketDeck.push(...world.marketDisplay);
      world.marketDisplay = [];
    }
    shuffle(world.marketDeck, rng);
    const count = Math.min(MARKET_SLOTS, world.marketDeck.length);
    for (let i = 0; i < count; i++) world.marketDisplay.push(world.marketDeck.pop());
  };
  return { world, refreshMarket };
}

// ==================== 4. MODE 1: vs CPU (v1.0 Standard / Hard) ====================
function playVsCpu(facId, strategy, seed, difficulty = 'standard') {
  const rng = createRng(seed);
  const uidRef = { v: 1 };
  const { world, refreshMarket } = createWorld(uidRef, rng);
  const P = createPlayerState(uidRef, rng);
  const ops = makePlayerOps(P, uidRef, rng);
  const cfg = BALANCE_CONFIG.cpu[difficulty] || BALANCE_CONFIG.cpu.standard;
  const cpu = {
    isCpu: true,
    territories: { ter_outpost: 1, ter_city: 0, ter_citadel: 0 },
    gold: 0, baptism: null, faithLevel: 0, mineLv: 0, arsenalLv: 0,
    econPower: 1, combatPower: 1, boughtCount: 0,
    jamGoldPenalty: 0, jamHalveIncome: false, jamCostPenalty: 0, jamBlockTarget: false, jamTargetPenalty: 0
  };
  const getCpuVp = () => cpu.territories.ter_outpost + cpu.territories.ter_city * 2 + cpu.territories.ter_citadel * 4;

  const runCpuTurn = () => {
    const roundScale = Math.min(cfg.roundIncomeCap, Math.floor(world.round / cfg.roundIncomeDiv));
    const wealthFaithBonus = cpu.baptism === 'wealth' ? (cpu.faithLevel >= 5 ? 4 : cpu.faithLevel >= 3 ? 2 : 1) : 0;
    const craftFaithBonus = (cpu.baptism === 'craft' && cpu.faithLevel >= 2) ? cfg.craftBonusGold : 0;
    const mineIncome = BALANCE_CONFIG.facilities.mine.autoGold[cpu.mineLv] || 0;
    let baseEarned = cfg.baseIncome + roundScale + mineIncome + Math.floor(cpu.econPower * cfg.econScale) + Math.floor(rng() * 2) + wealthFaithBonus + craftFaithBonus;
    if (cpu.jamHalveIncome) baseEarned = Math.max(1, Math.floor(baseEarned / 2));
    cpu.gold += Math.max(1, baseEarned - cpu.jamGoldPenalty);

    const warBonusChance = cpu.baptism === 'war' ? (0.06 * cpu.faithLevel) : 0;
    if (!cpu.jamBlockTarget) {
      const targetChance = Math.max(0.05, Math.min(cfg.targetMaxChance, cfg.targetBaseChance + cpu.combatPower * cfg.targetCombatScale + warBonusChance - cpu.jamTargetPenalty));
      if (rng() < targetChance) {
        const bonusG = 5 + (cpu.baptism === 'war' ? (cpu.faithLevel >= 3 ? 4 : 2) : 0);
        cpu.gold += bonusG;
        if (cpu.baptism && cpu.faithLevel < 5 && rng() < 0.65) cpu.faithLevel++;
      }
    }
    const costPen = cpu.jamCostPenalty || 0;
    cpu.jamGoldPenalty = 0; cpu.jamHalveIncome = false; cpu.jamCostPenalty = 0; cpu.jamBlockTarget = false; cpu.jamTargetPenalty = 0;

    const noiseChance = cfg.noiseChance + (cpu.baptism === 'craft' && cpu.faithLevel >= 3 ? 0.12 : 0);
    if (world.round >= 3 && rng() < noiseChance) P.cooldown.push(ops.makeInstance('noise_junk'));

    if (!cpu.baptism && cpu.gold >= BALANCE_CONFIG.baptismCost) {
      cpu.gold -= BALANCE_CONFIG.baptismCost;
      const others = FACTIONS.filter(f => f.id !== P.baptism);
      cpu.baptism = others[Math.floor(rng() * others.length)].id;
      cpu.faithLevel = 1;
    } else if (cpu.baptism && cpu.faithLevel < 5 && world.round % 2 === 0) {
      cpu.faithLevel++;
    }

    const cpuDisc = (cpu.baptism === 'wealth' && cpu.faithLevel >= 3) ? 1 : 0;
    const cpuCost = (base) => Math.max(1, base + costPen - cpuDisc);

    const cpuMineCost = cpuCost(BALANCE_CONFIG.facilities.mine.costs[cpu.mineLv] || 99);
    const cpuArsenalCost = cpuCost(BALANCE_CONFIG.facilities.arsenal.costs[cpu.arsenalLv] || 99);
    const nearWin = getCpuVp() >= 10 || ops.getVp() >= 10;
    if (cpu.baptism && !nearWin && cpu.mineLv < cfg.maxFacLv && cpu.gold >= cpuMineCost && cpu.gold < cpuCost(CATALOG.ter_citadel.cost) && world.round <= 5) {
      cpu.gold -= cpuMineCost; cpu.mineLv++;
    } else if (cpu.baptism && !nearWin && cpu.arsenalLv < cfg.maxFacLv && cpu.gold >= cpuArsenalCost && cpu.gold < cpuCost(CATALOG.ter_citadel.cost) && world.round <= 5) {
      cpu.gold -= cpuArsenalCost; cpu.arsenalLv++; cpu.combatPower += 0.95;
    }

    const seizePrem = BALANCE_CONFIG.seizePremium - (cpu.baptism === 'war' && cpu.faithLevel >= 5 ? BALANCE_CONFIG.factions.war.lv5SeizeDiscount : 0);
    for (let step = 0; step < 2; step++) {
      const rushVp = cpu.baptism || ops.getVp() >= 10 || world.round >= 5;
      if (rushVp) {
        const citCost = cpuCost(CATALOG.ter_citadel.cost);
        const cityCost = cpuCost(CATALOG.ter_city.cost);
        const outCost = cpuCost(CATALOG.ter_outpost.cost);
        if (cpu.baptism && cpu.gold >= citCost && world.marketStock.ter_citadel > 0) { cpu.gold -= citCost; world.marketStock.ter_citadel--; cpu.territories.ter_citadel++; continue; }
        if (cpu.baptism && world.marketStock.ter_citadel > 0 && cpu.gold >= citCost - 3 && getCpuVp() + 2 < TARGET_VP && world.round >= 4) break;
        if (cpu.gold >= cityCost && world.marketStock.ter_city > 0) { cpu.gold -= cityCost; world.marketStock.ter_city--; cpu.territories.ter_city++; continue; }
        if (cpu.gold >= outCost && world.marketStock.ter_outpost > 0 && (getCpuVp() + 1 >= TARGET_VP || world.marketStock.ter_city <= 0)) { cpu.gold -= outCost; world.marketStock.ter_outpost--; cpu.territories.ter_outpost++; continue; }
        const seizeCitCost = cpuCost(CATALOG.ter_citadel.cost + seizePrem);
        const seizeCityCost = cpuCost(CATALOG.ter_city.cost + seizePrem);
        const seizeOutCost = cpuCost(CATALOG.ter_outpost.cost + seizePrem);
        if (cpu.baptism && world.marketStock.ter_citadel <= 0 && cpu.gold >= seizeCitCost && ops.countTerritory('ter_citadel') > 0) { cpu.gold -= seizeCitCost; ops.removeOneTerritory('ter_citadel'); cpu.territories.ter_citadel++; continue; }
        if (world.marketStock.ter_city <= 0 && cpu.gold >= seizeCityCost && ops.countTerritory('ter_city') > 0) { cpu.gold -= seizeCityCost; ops.removeOneTerritory('ter_city'); cpu.territories.ter_city++; continue; }
        if (world.marketStock.ter_outpost <= 0 && cpu.gold >= seizeOutCost && ops.countTerritory('ter_outpost') > 0) { cpu.gold -= seizeOutCost; ops.removeOneTerritory('ter_outpost'); cpu.territories.ter_outpost++; continue; }
      }
      const dispAff = world.marketDisplay.filter(e => cpuCost(CATALOG[e.id].cost) <= cpu.gold);
      const deckAff = dispAff.length > 0 ? dispAff : world.marketDeck.filter(e => cpuCost(CATALOG[e.id].cost) <= cpu.gold);
      if (deckAff.length > 0 && cpu.boughtCount < cfg.maxBuys) {
        const picked = deckAff[Math.floor(rng() * deckAff.length)];
        const item = CATALOG[picked.id];
        cpu.gold -= cpuCost(item.cost); cpu.boughtCount++;
        world.marketDisplay = world.marketDisplay.filter(e => e.muid !== picked.muid);
        world.marketDeck = world.marketDeck.filter(e => e.muid !== picked.muid);
        if (item.color === 'yellow') cpu.econPower += 1.1; else cpu.combatPower += 1.1;
      } else break;
    }
  };

  ops.drawForRound();
  refreshMarket();
  let winner = null;
  while (world.round <= 25) {
    runPlayerCustomPhase(ops, world, cpu, cpu, facId, strategy, rng);
    if (ops.getVp() >= TARGET_VP) { winner = 'player'; break; }
    simulatePlayerCombat(ops, cpu, world.round, rng);
    runCpuTurn();
    const yv = ops.getVp(), cv = getCpuVp();
    if (yv >= TARGET_VP || cv >= TARGET_VP) {
      winner = (yv > cv || (yv === cv && P.gold >= cpu.gold)) ? 'player' : 'cpu';
      break;
    }
    P.nextCombatDmgBonus = 0;
    world.round++;
    ops.drawForRound();
    refreshMarket();
  }
  if (!winner) winner = ops.getVp() >= getCpuVp() ? 'player' : 'cpu';
  return {
    faction: facId, strategy, winner, rounds: world.round,
    youVp: ops.getVp(), cpuVp: getCpuVp(),
    endPoolSize: ops.getDeckPoolCount(), defeatCount: P.defeatCount,
    faithLevel: ops.getFaithLevel()
  };
}

// ==================== 5. MODE 2: SYMMETRIC PvP LEAGUE ====================
function playPvpMatch(a1, a2, seed) {
  const rng = createRng(seed);
  const uidRef = { v: 1 };
  const { world, refreshMarket } = createWorld(uidRef, rng);
  const P1 = createPlayerState(uidRef, rng);
  const P2 = createPlayerState(uidRef, rng);
  const ops1 = makePlayerOps(P1, uidRef, rng);
  const ops2 = makePlayerOps(P2, uidRef, rng);

  ops1.drawForRound();
  ops2.drawForRound();
  refreshMarket();

  let winnerIdx = -1;
  while (world.round <= 25) {
    const order = (world.round % 2 === 1) ? [[ops1, P2, ops2, a1, 0], [ops2, P1, ops1, a2, 1]] : [[ops2, P1, ops1, a2, 1], [ops1, P2, ops2, a1, 0]];
    for (const [myOps, oppState, oppOps, arch, idx] of order) {
      runPlayerCustomPhase(myOps, world, oppState, oppOps, arch.faction, arch.strategy, rng);
      if (myOps.getVp() >= TARGET_VP) { winnerIdx = idx; break; }
    }
    if (winnerIdx !== -1) break;

    simulatePlayerCombat(ops1, P2, world.round, rng);
    simulatePlayerCombat(ops2, P1, world.round, rng);

    const v1 = ops1.getVp(), v2 = ops2.getVp();
    if (v1 >= TARGET_VP || v2 >= TARGET_VP) {
      winnerIdx = (v1 > v2 || (v1 === v2 && P1.gold >= P2.gold)) ? 0 : 1;
      break;
    }
    P1.nextCombatDmgBonus = 0;
    P2.nextCombatDmgBonus = 0;
    world.round++;
    ops1.drawForRound();
    ops2.drawForRound();
    refreshMarket();
  }
  if (winnerIdx === -1) {
    const v1 = ops1.getVp(), v2 = ops2.getVp();
    winnerIdx = (v1 > v2 || (v1 === v2 && P1.gold >= P2.gold)) ? 0 : 1;
  }

  return {
    rounds: world.round,
    winnerIdx,
    players: [
      { faction: a1.faction, strategy: a1.strategy, won: winnerIdx === 0, vp: ops1.getVp(), endPoolSize: ops1.getDeckPoolCount(), defeatCount: P1.defeatCount, faithLevel: ops1.getFaithLevel(), boughtItems: Array.from(P1.boughtItems) },
      { faction: a2.faction, strategy: a2.strategy, won: winnerIdx === 1, vp: ops2.getVp(), endPoolSize: ops2.getDeckPoolCount(), defeatCount: P2.defeatCount, faithLevel: ops2.getFaithLevel(), boughtItems: Array.from(P2.boughtItems) }
    ]
  };
}

// ==================== 6. RUN ALL MODES & OUTPUT REPORT ====================
const FACTION_IDS = ['wealth', 'war', 'craft'];
const STRATEGIES = ['thin', 'thick', 'facility', 'spy'];
const ARCHETYPES = [];
for (const faction of FACTION_IDS) for (const strategy of STRATEGIES) ARCHETYPES.push({ faction, strategy });

let seed = 20261212;
const cpuStdMatches = [];
for (const fac of FACTION_IDS) {
  for (const st of STRATEGIES) {
    for (let m = 0; m < 50; m++) cpuStdMatches.push(playVsCpu(fac, st, seed++, 'standard'));
  }
}

const cpuHardMatches = [];
for (const fac of FACTION_IDS) {
  for (const st of STRATEGIES) {
    for (let m = 0; m < 25; m++) cpuHardMatches.push(playVsCpu(fac, st, seed++, 'hard'));
  }
}

const pvpMatches = [];
for (let i = 0; i < ARCHETYPES.length; i++) {
  for (let j = i + 1; j < ARCHETYPES.length; j++) {
    for (let m = 0; m < 10; m++) {
      const a1 = (m % 2 === 0) ? ARCHETYPES[i] : ARCHETYPES[j];
      const a2 = (m % 2 === 0) ? ARCHETYPES[j] : ARCHETYPES[i];
      pvpMatches.push(playPvpMatch(a1, a2, seed++));
    }
  }
}

const pct = (v) => `${(v * 100).toFixed(1)}%`;

function summarizeCpu(matches) {
  return {
    matches: matches.length,
    playerWr: matches.filter(r => r.winner === 'player').length / matches.length,
    avgRounds: matches.reduce((a, r) => a + r.rounds, 0) / matches.length,
    avgCpuVp: matches.reduce((a, r) => a + r.cpuVp, 0) / matches.length,
    avgDefeatsPerMatch: matches.reduce((a, r) => a + r.defeatCount, 0) / matches.length,
    earlyRate: matches.filter(r => r.rounds <= 5).length / matches.length,
    targetBandRate: matches.filter(r => r.rounds >= 8 && r.rounds <= 12).length / matches.length,
    slogRate: matches.filter(r => r.rounds >= 18).length / matches.length
  };
}

const vsCpuStd = summarizeCpu(cpuStdMatches);
const vsCpuHard = summarizeCpu(cpuHardMatches);

const pgames = pvpMatches.flatMap(m => m.players.map(p => ({ ...p, rounds: m.rounds })));
const pvpRounds = pvpMatches.map(m => m.rounds).sort((a, b) => a - b);
const pvpAvgR = pvpRounds.reduce((a, b) => a + b, 0) / pvpMatches.length;
const pvpMedR = pvpRounds[Math.floor(pvpMatches.length / 2)];
const pvpEarly = pvpMatches.filter(m => m.rounds <= 5).length / pvpMatches.length;
const pvpTargetBand = pvpMatches.filter(m => m.rounds >= 8 && m.rounds <= 12).length / pvpMatches.length;
const pvpSlog = pvpMatches.filter(m => m.rounds >= 18).length / pvpMatches.length;
const pvpAvgDef = pgames.reduce((a, p) => a + p.defeatCount, 0) / pgames.length;

const pvpFactions = {};
for (const fac of FACTION_IDS) {
  const sub = pgames.filter(p => p.faction === fac);
  const wins = sub.filter(p => p.won).length;
  pvpFactions[fac] = {
    games: sub.length,
    wr: wins / sub.length,
    avgRounds: sub.reduce((a, p) => a + p.rounds, 0) / sub.length,
    avgFaithLv: sub.reduce((a, p) => a + p.faithLevel, 0) / sub.length,
    avgDefeats: sub.reduce((a, p) => a + p.defeatCount, 0) / sub.length
  };
}
const sumFacWr = FACTION_IDS.reduce((a, f) => a + pvpFactions[f].wr, 0);
for (const fac of FACTION_IDS) pvpFactions[fac].share3 = pvpFactions[fac].wr / sumFacWr;

const pvpStrategies = {};
for (const st of STRATEGIES) {
  const sub = pgames.filter(p => p.strategy === st);
  const wins = sub.filter(p => p.won).length;
  pvpStrategies[st] = {
    games: sub.length,
    wr: wins / sub.length,
    avgRounds: sub.reduce((a, p) => a + p.rounds, 0) / sub.length,
    avgEndPool: sub.reduce((a, p) => a + p.endPoolSize, 0) / sub.length,
    avgDefeats: sub.reduce((a, p) => a + p.defeatCount, 0) / sub.length
  };
}

const thinB = pgames.filter(p => p.endPoolSize <= 11);
const thickB = pgames.filter(p => p.endPoolSize >= 16);
const thinBWr = thinB.length ? thinB.filter(p => p.won).length / thinB.length : null;
const thickBWr = thickB.length ? thickB.filter(p => p.won).length / thickB.length : null;

const pvpMatrix = {};
for (const fac of FACTION_IDS) {
  pvpMatrix[fac] = {};
  for (const st of STRATEGIES) {
    const sub = pgames.filter(p => p.faction === fac && p.strategy === st);
    pvpMatrix[fac][st] = {
      wr: sub.filter(p => p.won).length / sub.length,
      avgRounds: sub.reduce((a, p) => a + p.rounds, 0) / sub.length
    };
  }
}

const partStats = SUPPLY_IDS.map(id => {
  const picked = pgames.filter(p => p.boughtItems.includes(id));
  const wins = picked.filter(p => p.won).length;
  const pickRate = picked.length / pgames.length;
  const gihWr = picked.length > 0 ? wins / picked.length : 0;
  return {
    id, name: CATALOG[id].name, color: CATALOG[id].color, type: CATALOG[id].type, cost: CATALOG[id].cost,
    picks: picked.length, pickRate, gihWr, deltaWr: gihWr - 0.5
  };
}).sort((a, b) => b.deltaWr - a.deltaWr);

const summary = {
  version: BALANCE_CONFIG.version,
  vsCpu: vsCpuStd,
  vsCpuHard,
  pvpLeague: {
    matches: pvpMatches.length, playerGames: pgames.length,
    avgRounds: pvpAvgR, medianRounds: pvpMedR,
    earlyRate: pvpEarly, targetBandRate: pvpTargetBand, slogRate: pvpSlog,
    avgDefeatsPerMatch: pvpAvgDef,
    factions: pvpFactions,
    strategies: pvpStrategies,
    poolBuckets: {
      thinLe11: { count: thinB.length, wr: thinBWr },
      thickGe16: { count: thickB.length, wr: thickBWr },
      diff: (thinBWr !== null && thickBWr !== null) ? thinBWr - thickBWr : null
    },
    matrix: pvpMatrix,
    partStats
  }
};

fs.mkdirSync(path.dirname(OUT_JSON_PATH), { recursive: true });
fs.writeFileSync(OUT_JSON_PATH, JSON.stringify(summary, null, 2), 'utf-8');

console.log(`=== MODE 1A: vs CPU STANDARD (${vsCpuStd.matches} matches, v${BALANCE_CONFIG.version}) ===`);
console.log(`Player WR: ${pct(vsCpuStd.playerWr)} | Avg Rounds: ${vsCpuStd.avgRounds.toFixed(2)} | CPU Avg End VP: ${vsCpuStd.avgCpuVp.toFixed(2)} | Defeats/M: ${vsCpuStd.avgDefeatsPerMatch.toFixed(3)}`);
console.log(`Round Dist -> <=5R: ${pct(vsCpuStd.earlyRate)} | 8-12R: ${pct(vsCpuStd.targetBandRate)} | >=18R: ${pct(vsCpuStd.slogRate)}`);

console.log(`\n=== MODE 1B: vs CPU HARD (${vsCpuHard.matches} matches, v${BALANCE_CONFIG.version}) ===`);
console.log(`Player WR: ${pct(vsCpuHard.playerWr)} | Avg Rounds: ${vsCpuHard.avgRounds.toFixed(2)} | CPU Avg End VP: ${vsCpuHard.avgCpuVp.toFixed(2)} | Defeats/M: ${vsCpuHard.avgDefeatsPerMatch.toFixed(3)}`);
console.log(`Round Dist -> <=5R: ${pct(vsCpuHard.earlyRate)} | 8-12R: ${pct(vsCpuHard.targetBandRate)} | >=18R: ${pct(vsCpuHard.slogRate)}`);

console.log(`\n=== MODE 2: SYMMETRIC PvP LEAGUE (${pvpMatches.length} matches / ${pgames.length} player-games) ===`);
console.log(`Avg Rounds: ${pvpAvgR.toFixed(2)} (Median: ${pvpMedR}) | <=5R: ${pct(pvpEarly)} | 8-12R: ${pct(pvpTargetBand)} | >=18R: ${pct(pvpSlog)}`);
console.log(`Avg Combat Defeats/Player-Game: ${pvpAvgDef.toFixed(3)}`);

console.log('\n--- Faction Balance (PvP League) ---');
for (const fac of FACTION_IDS) {
  const s = pvpFactions[fac];
  console.log(`  ${fac.padEnd(7)} | WinRate: ${pct(s.wr).padStart(5)} | 3-Way Share: ${pct(s.share3).padStart(5)} | AvgR: ${s.avgRounds.toFixed(2)} | FaithLv: ${s.avgFaithLv.toFixed(2)} | Def/M: ${s.avgDefeats.toFixed(2)}`);
}

console.log('\n--- Strategy Balance (PvP League) ---');
for (const st of STRATEGIES) {
  const s = pvpStrategies[st];
  console.log(`  ${st.padEnd(9)} | WinRate: ${pct(s.wr).padStart(5)} | AvgR: ${s.avgRounds.toFixed(2)} | AvgEndPool: ${s.avgEndPool.toFixed(1)} | Def/M: ${s.avgDefeats.toFixed(2)}`);
}
if (thinBWr !== null && thickBWr !== null) {
  console.log(`  Pool <=11 (n=${thinB.length}): ${pct(thinBWr)} vs Pool >=16 (n=${thickB.length}): ${pct(thickBWr)} | Diff: ${((thinBWr - thickBWr) * 100).toFixed(1)}pt`);
}

console.log('\n--- Faction x Strategy Matrix (PvP WR) ---');
for (const fac of FACTION_IDS) {
  const row = STRATEGIES.map(st => `${st}:${pct(pvpMatrix[fac][st].wr)}`).join(' | ');
  console.log(`  ${fac.padEnd(7)} | ${row}`);
}

console.log('\n--- Top 6 Parts by GIH ΔWR ---');
for (const p of partStats.slice(0, 6)) {
  console.log(`  ${p.id.padEnd(16)} (${p.name}) | Pick:${pct(p.pickRate).padStart(5)} | GIH WR:${pct(p.gihWr).padStart(5)} | ΔWR:${(p.deltaWr >= 0 ? '+' : '') + pct(p.deltaWr)}`);
}

console.log('\n--- Bottom 6 Parts by GIH ΔWR ---');
for (const p of partStats.slice(-6).reverse()) {
  console.log(`  ${p.id.padEnd(16)} (${p.name}) | Pick:${pct(p.pickRate).padStart(5)} | GIH WR:${pct(p.gihWr).padStart(5)} | ΔWR:${(p.deltaWr >= 0 ? '+' : '') + pct(p.deltaWr)}`);
}
