import { BALANCE_CONFIG_V1, FACTIONS, type FactionId } from './balanceConfig';
import { getTileDisplayName, MARKET_CATALOG, type MarketItemDef } from './gameData';
import { createRng } from './rng';
import type { FacilityKind, TerritoryKind, TileOwner } from './worldState';

export type GamePhase = 'prep' | 'combat' | 'round_summary' | 'victory' | 'defeat';

export type TerrainFeature = 'mine' | 'forest' | 'mountain' | 'city' | 'citadel';

export interface MapTile {
  id: number;
  q: number;
  r: number;
  name: string;
  elevation: number;
  kind: TerritoryKind;
  terrain: TerrainFeature;
  owner: TileOwner;
  capturedRound: number;
}

export interface CombatSummary {
  survived: boolean;
  goldEarned: number;
  goldLost: number;
  enemiesDefeated: number;
  bossesDefeated: number;
  facilityIncome: number;
  rivalActionText: string;
  rivalCapturedTileId: number | null;
}

export interface GameState {
  seed: number;
  round: number;
  phase: GamePhase;
  gold: number;
  rivalGold: number;
  playerVp: number;
  rivalVp: number;
  faction: FactionId;
  baptized: boolean;
  faith: number;
  discountNextBuy: number;
  rivalSabotaged: boolean;
  facilities: Record<FacilityKind, number>;
  tiles: MapTile[];
  selectedTileId: number | null;
  marketOfferIds: string[];
  ownedItemIds: string[];
  activeSkillIds: string[];
  lastSummary: CombatSummary | null;
  warLog: string[];
  lastChangedTileId: number | null;
}

export interface CombatModifiers {
  damage: number;
  fireInterval: number;
  moveSpeed: number;
  magnetRange: number;
  maxHp: number;
  droneCount: number;
  coinDropBonus: number;
  bossWeakened: boolean;
}

export interface TileClaimCheck {
  canClaim: boolean;
  cost: number;
  isRival: boolean;
  isAdjacent: boolean;
  reason: string | null;
}

const HEX_DIRS: readonly [number, number][] = [
  [1, 0],
  [1, -1],
  [0, -1],
  [-1, 0],
  [-1, 1],
  [0, 1],
];

export function isAdjacentToOwner(tiles: readonly MapTile[], tile: MapTile, owner: TileOwner): boolean {
  for (const [dq, dr] of HEX_DIRS) {
    const nq = tile.q + dq;
    const nr = tile.r + dr;
    if (tiles.some((t) => t.q === nq && t.r === nr && t.owner === owner)) {
      return true;
    }
  }
  return false;
}

function rollMarketOffers(seed: number, round: number, ownedIds: string[]): string[] {
  const rng = createRng(seed + round * 97);
  const pool = MARKET_CATALOG.filter(
    (item) => item.category === 'spy' || item.category === 'skill' || !ownedIds.includes(item.id)
  );
  const shuffled = [...pool];
  for (let i = shuffled.length - 1; i > 0; i--) {
    const j = Math.floor(rng.next() * (i + 1));
    [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
  }
  return shuffled.slice(0, 5).map((i) => i.id);
}

export function createInitialGameState(seed = 12345, faction: FactionId = 'wealth'): GameState {
  const rng = createRng(seed);
  const radius = BALANCE_CONFIG_V1.mapRadius; // 4 => 61 hexes!
  const tiles: MapTile[] = [];
  let id = 0;
  let outpostIdx = 0;
  let cityIdx = 0;

  for (let q = -radius; q <= radius; q++) {
    const r1 = Math.max(-radius, -q - radius);
    const r2 = Math.min(radius, -q + radius);
    for (let r = r1; r <= r2; r++) {
      const dist = Math.max(Math.abs(q), Math.abs(r), Math.abs(q + r));

      let kind: TerritoryKind;
      if (dist === 0) {
        kind = 'citadel';
      } else if (dist === 2 && (Math.abs(q) === 2 || Math.abs(r) === 2) && (q + r) % 2 === 0) {
        kind = 'city';
      } else if (dist === 1) {
        kind = 'city';
      } else {
        kind = 'outpost';
      }

      let terrain: TerrainFeature;
      if (kind === 'citadel') {
        terrain = 'citadel';
      } else if (kind === 'city') {
        terrain = 'city';
      } else {
        const roll = rng.next();
        terrain = roll < 0.34 ? 'mine' : roll < 0.66 ? 'mountain' : 'forest';
      }

      const elevation =
        kind === 'citadel'
          ? 1.15
          : kind === 'city'
            ? 0.56 + rng.next() * 0.14
            : terrain === 'mountain'
              ? 0.52 + rng.next() * 0.22
              : 0.26 + rng.next() * 0.16;

      // Player starts in the far West; Rival starts in the far East with a small beachhead
      let owner: TileOwner = 'neutral';
      if (q === -4 && r === 2) owner = 'player';
      if (q === 4 && r === -2) owner = 'rival';
      if (q === 3 && r === -2) owner = 'rival'; // Rival starts with 2 tiles for early pressure

      const name =
        kind === 'citadel'
          ? getTileDisplayName('citadel', 0)
          : kind === 'city'
            ? getTileDisplayName('city', cityIdx++)
            : getTileDisplayName('outpost', outpostIdx++);

      tiles.push({
        id: id++,
        q,
        r,
        name,
        elevation,
        kind,
        terrain,
        owner,
        capturedRound: owner === 'neutral' ? 0 : 1,
      });
    }
  }

  return {
    seed,
    round: 1,
    phase: 'prep',
    gold: 16,
    rivalGold: 14,
    playerVp: 1,
    rivalVp: 2,
    faction,
    baptized: false,
    faith: 0,
    discountNextBuy: 0,
    rivalSabotaged: false,
    facilities: { mine: 1, barracks: 1, temple: 0 },
    tiles,
    selectedTileId: null,
    marketOfferIds: rollMarketOffers(seed, 1, []),
    ownedItemIds: [],
    activeSkillIds: ['s_spark_nova'],
    lastSummary: null,
    warLog: ['R1 開戦：広大な大陸（61領土）での覇権戦争が始まった！まずは隣接する空の領土を開拓せよ'],
    lastChangedTileId: null,
  };
}

export function getCombatModifiers(state: GameState): CombatModifiers {
  let damage = 1 + state.facilities.barracks * 0.4;
  let fireRateBonus = 0;
  let speedBonus = 0;
  let magnetBonus = 0;
  let maxHp = BALANCE_CONFIG_V1.initialHp;

  for (const id of state.ownedItemIds) {
    const item = MARKET_CATALOG.find((x) => x.id === id);
    if (!item) continue;
    if (item.damageBonus) damage += item.damageBonus;
    if (item.fireRateBonus) fireRateBonus += item.fireRateBonus;
    if (item.speedBonus) speedBonus += item.speedBonus;
    if (item.magnetBonus) magnetBonus += item.magnetBonus;
    if (item.maxHpBonus) maxHp += item.maxHpBonus;
  }

  if (state.baptized && state.faction === 'war') {
    damage *= 1.3;
  }

  return {
    damage,
    fireInterval: Math.max(0.12, 0.34 / (1 + fireRateBonus)),
    moveSpeed: 6.4 + speedBonus,
    magnetRange: 4.0 + magnetBonus + (state.baptized && state.faction === 'wealth' ? 1.5 : 0),
    maxHp,
    droneCount: Math.max(1, state.facilities.barracks),
    coinDropBonus: state.facilities.mine * 0.15,
    bossWeakened: state.rivalSabotaged,
  };
}

export function hasSiegePowerForRival(state: GameState): boolean {
  const weaponCount = state.ownedItemIds.filter((id) => {
    const it = MARKET_CATALOG.find((x) => x.id === id);
    return it?.category === 'weapon';
  }).length;
  return state.facilities.barracks >= 2 || weaponCount >= 2 || state.rivalSabotaged;
}

export function getTileCost(state: GameState, tile: MapTile): number {
  const base = BALANCE_CONFIG_V1.territories[tile.kind].cost;
  const mountainExtra = tile.terrain === 'mountain' ? BALANCE_CONFIG_V1.mountainFortificationExtraG : 0;
  const rivalExtra =
    tile.owner === 'rival' ? BALANCE_CONFIG_V1.rivalConquestSurcharge[tile.kind] : 0;
  const sabotageDiscount =
    tile.owner === 'rival' && state.rivalSabotaged ? BALANCE_CONFIG_V1.sabotageInvasionDiscountG : 0;
  const warFactionDiscount =
    tile.owner === 'rival' && state.baptized && state.faction === 'war' ? 3 : 0;

  return Math.max(
    1,
    base + mountainExtra + rivalExtra - sabotageDiscount - warFactionDiscount - state.discountNextBuy
  );
}

export function evaluateTileClaim(state: GameState, tile: MapTile): TileClaimCheck {
  const isRival = tile.owner === 'rival';
  const cost = getTileCost(state, tile);
  const isAdjacent = isAdjacentToOwner(state.tiles, tile, 'player');

  if (tile.owner === 'player') {
    return { canClaim: false, cost, isRival: false, isAdjacent: true, reason: 'すでに自国領です' };
  }
  if (!isAdjacent) {
    return {
      canClaim: false,
      cost,
      isRival,
      isAdjacent: false,
      reason: '自国領に隣接していないため進軍不可',
    };
  }
  if (tile.kind === 'citadel' && !state.baptized) {
    return {
      canClaim: false,
      cost,
      isRival,
      isAdjacent: true,
      reason: '王都制圧には国家との専属契約が必要',
    };
  }
  if (isRival && !hasSiegePowerForRival(state)) {
    return {
      canClaim: false,
      cost,
      isRival: true,
      isAdjacent: true,
      reason: '敵国領への侵攻には「兵器廠Lv.2 / 武器2装備 / サボタージュ」のいずれかが必要',
    };
  }
  if (state.gold < cost) {
    return {
      canClaim: false,
      cost,
      isRival,
      isAdjacent: true,
      reason: `資金不足（必要 ${cost}G / 所持 ${state.gold}G）`,
    };
  }
  return { canClaim: true, cost, isRival, isAdjacent: true, reason: null };
}

export function getFacilityUpgradeCost(state: GameState, kind: FacilityKind): number | null {
  const lv = state.facilities[kind];
  const costs = BALANCE_CONFIG_V1.facilities[kind].costs;
  if (lv >= costs.length) return null;
  return Math.max(1, costs[lv] - state.discountNextBuy);
}

export function signFactionContract(state: GameState, faction: FactionId): GameState {
  if (state.baptized) return state;
  const cost = BALANCE_CONFIG_V1.baptismCostG;
  if (state.gold < cost) return state;
  return {
    ...state,
    gold: state.gold - cost,
    faction,
    baptized: true,
    faith: state.faith + 2,
    warLog: [
      `R${state.round}：${FACTIONS[faction].name}と専属契約＆「${FACTIONS[faction].godName}」の洗礼！`,
      ...state.warLog.slice(0, 11),
    ],
  };
}

export function buyMarketItem(state: GameState, itemId: string): GameState {
  const item: MarketItemDef | undefined = MARKET_CATALOG.find((x) => x.id === itemId);
  if (!item || !state.marketOfferIds.includes(itemId)) return state;
  if (state.gold < item.cost) return state;

  let next: GameState = {
    ...state,
    gold: state.gold - item.cost,
    marketOfferIds: state.marketOfferIds.filter((id) => id !== itemId),
  };

  if (item.category === 'spy') {
    if (item.spyKind === 'embezzle') {
      const stolen = Math.min(3, next.rivalGold);
      next = {
        ...next,
        gold: next.gold + stolen,
        rivalGold: next.rivalGold - stolen,
        faith: next.faith + 1,
        warLog: [
          `R${state.round} 🕵️ 機密・資源横流し：敵国から ${stolen}G を強奪！`,
          ...next.warLog.slice(0, 11),
        ],
      };
    } else if (item.spyKind === 'lobby') {
      next = {
        ...next,
        discountNextBuy: next.discountNextBuy + 3,
        warLog: [
          `R${state.round} 📜 軍事予算ロビー工作：次の領土/設備コスト -3G！`,
          ...next.warLog.slice(0, 11),
        ],
      };
    } else if (item.spyKind === 'sabotage') {
      next = {
        ...next,
        rivalSabotaged: true,
        warLog: [
          `R${state.round} 💣 補給線サボタージュ：敵領侵攻コスト-6G＆侵攻条件突破＆ボス弱体化！`,
          ...next.warLog.slice(0, 11),
        ],
      };
    }
    return next;
  }

  if (item.category === 'skill') {
    const skills = next.activeSkillIds.includes(item.id)
      ? next.activeSkillIds
      : [...next.activeSkillIds, item.id].slice(-2);
    return {
      ...next,
      activeSkillIds: skills,
      warLog: [`R${state.round} 戦闘スキル「${item.name}」をセット`, ...next.warLog.slice(0, 11)],
    };
  }

  return {
    ...next,
    ownedItemIds: [...next.ownedItemIds, item.id],
    warLog: [`R${state.round} 装備装着：「${item.name}」を実戦装備！`, ...next.warLog.slice(0, 11)],
  };
}

export function claimMapTile(state: GameState, tileId: number): GameState {
  const tile = state.tiles.find((t) => t.id === tileId);
  if (!tile) return state;

  const check = evaluateTileClaim(state, tile);
  if (!check.canClaim) return state;

  const vp = BALANCE_CONFIG_V1.territories[tile.kind].vp;
  const wasRival = tile.owner === 'rival';
  const nextPlayerVp = state.playerVp + vp;
  const nextRivalVp = wasRival ? Math.max(0, state.rivalVp - vp) : state.rivalVp;

  return {
    ...state,
    gold: state.gold - check.cost,
    discountNextBuy: 0,
    playerVp: nextPlayerVp,
    rivalVp: nextRivalVp,
    phase: nextPlayerVp >= BALANCE_CONFIG_V1.targetVp ? 'victory' : state.phase,
    lastChangedTileId: tileId,
    tiles: state.tiles.map((t) =>
      t.id === tileId ? { ...t, owner: 'player', capturedRound: state.round } : t
    ),
    warLog: [
      `R${state.round} ${wasRival ? '⚔️ 敵国領を侵攻奪取' : '🌱 空の領土を開拓'}：「${tile.name}」(+${vp}VP)`,
      ...state.warLog.slice(0, 11),
    ],
  };
}

export function upgradeNationFacility(state: GameState, kind: FacilityKind): GameState {
  const cost = getFacilityUpgradeCost(state, kind);
  if (cost === null || state.gold < cost) return state;

  const nextLv = state.facilities[kind] + 1;
  return {
    ...state,
    gold: state.gold - cost,
    discountNextBuy: 0,
    facilities: { ...state.facilities, [kind]: nextLv },
    warLog: [
      `R${state.round} 🏗️ ${BALANCE_CONFIG_V1.facilities[kind].name} Lv.${nextLv} 建設完了！`,
      ...state.warLog.slice(0, 11),
    ],
  };
}

export function finishCombatAndAdvanceMap(
  state: GameState,
  result: { survived: boolean; goldEarned: number; enemiesDefeated: number; bossesDefeated: number }
): GameState {
  const mineIncome = [0, 2, 4, 6][state.facilities.mine] ?? 2;
  const baptismBonus = state.baptized && state.faction === 'wealth' ? 2 : 0;
  const facilityIncome = mineIncome + baptismBonus;

  let goldLost = 0;
  let nextGold = state.gold + result.goldEarned + facilityIncome;
  if (!result.survived) {
    goldLost = Math.min(
      BALANCE_CONFIG_V1.defeatLossMaxG,
      Math.max(BALANCE_CONFIG_V1.defeatLossMinG, Math.floor(nextGold * BALANCE_CONFIG_V1.defeatLossRate))
    );
    nextGold = Math.max(0, nextGold - goldLost);
  }

  // Rival nation AI expands along its own frontier on the 61-hex continent!
  const rng = createRng(state.seed + state.round * 313);
  const rivalIncome = state.rivalSabotaged ? 5 : 9 + Math.min(6, Math.floor(state.round * 0.9));
  let nextRivalGold = state.rivalGold + rivalIncome;
  let nextRivalVp = state.rivalVp;
  let nextPlayerVp = state.playerVp;
  let nextTiles = state.tiles;
  let rivalActionText = '敵国は前線に軍資金を集結させている…';
  let rivalCapturedTileId: number | null = null;

  // Adjacent neutral tiles first (preferring tiles closer to center / higher VP)
  const adjacentNeutral = state.tiles
    .filter((t) => t.owner === 'neutral' && isAdjacentToOwner(state.tiles, t, 'rival'))
    .sort((a, b) => {
      const distA = Math.max(Math.abs(a.q), Math.abs(a.r), Math.abs(a.q + a.r));
      const distB = Math.max(Math.abs(b.q), Math.abs(b.r), Math.abs(b.q + b.r));
      return distA - distB;
    });

  const affordableNeutral = adjacentNeutral.find((t) => {
    if (t.kind === 'citadel' && state.round < 5) return false;
    const c =
      BALANCE_CONFIG_V1.territories[t.kind].cost +
      (t.terrain === 'mountain' ? BALANCE_CONFIG_V1.mountainFortificationExtraG : 0);
    return nextRivalGold >= c;
  });

  if (affordableNeutral) {
    const c =
      BALANCE_CONFIG_V1.territories[affordableNeutral.kind].cost +
      (affordableNeutral.terrain === 'mountain' ? BALANCE_CONFIG_V1.mountainFortificationExtraG : 0);
    const vp = BALANCE_CONFIG_V1.territories[affordableNeutral.kind].vp;
    nextRivalGold -= c;
    nextRivalVp += vp;
    rivalCapturedTileId = affordableNeutral.id;
    nextTiles = state.tiles.map((t) =>
      t.id === affordableNeutral.id ? { ...t, owner: 'rival', capturedRound: state.round } : t
    );
    rivalActionText = `敵国が空の領土「${affordableNeutral.name}」を開拓！（敵 +${vp}VP）`;
  } else {
    // Try invading an adjacent player tile if rich enough (rival also pays the conquest surcharge!)
    const adjPlayer = state.tiles.find(
      (t) =>
        t.owner === 'player' &&
        t.kind === 'outpost' &&
        isAdjacentToOwner(state.tiles, t, 'rival')
    );
    const invadeCost =
      BALANCE_CONFIG_V1.territories.outpost.cost + BALANCE_CONFIG_V1.rivalConquestSurcharge.outpost;
    if (
      adjPlayer &&
      state.tiles.filter((t) => t.owner === 'player').length > 1 &&
      nextRivalGold >= invadeCost &&
      rng.next() < 0.65
    ) {
      nextRivalGold -= invadeCost;
      nextRivalVp += 1;
      nextPlayerVp = Math.max(0, nextPlayerVp - 1);
      rivalCapturedTileId = adjPlayer.id;
      nextTiles = state.tiles.map((t) =>
        t.id === adjPlayer.id ? { ...t, owner: 'rival', capturedRound: state.round } : t
      );
      rivalActionText = `⚠️ 敵国が自国領「${adjPlayer.name}」へ侵攻・強奪！（自国 -1VP / 敵 +1VP）`;
    }
  }

  const nextRound = state.round + 1;
  const nextPhase: GamePhase =
    nextPlayerVp >= BALANCE_CONFIG_V1.targetVp
      ? 'victory'
      : nextRivalVp >= BALANCE_CONFIG_V1.targetVp
        ? 'defeat'
        : 'round_summary';

  const summary: CombatSummary = {
    survived: result.survived,
    goldEarned: result.goldEarned,
    goldLost,
    enemiesDefeated: result.enemiesDefeated,
    bossesDefeated: result.bossesDefeated,
    facilityIncome,
    rivalActionText,
    rivalCapturedTileId,
  };

  return {
    ...state,
    round: nextRound,
    phase: nextPhase,
    gold: nextGold,
    rivalGold: nextRivalGold,
    playerVp: nextPlayerVp,
    rivalVp: nextRivalVp,
    faith: state.faith + (state.baptized ? state.facilities.temple : 0) + result.bossesDefeated,
    rivalSabotaged: false,
    tiles: nextTiles,
    marketOfferIds: rollMarketOffers(state.seed, nextRound, state.ownedItemIds),
    lastSummary: summary,
    lastChangedTileId: rivalCapturedTileId,
    warLog: [
      `R${state.round} 戦闘${result.survived ? '生還' : '撤退'}（+${result.goldEarned}G / 設備+${facilityIncome}G）→ ${rivalActionText}`,
      ...state.warLog.slice(0, 11),
    ],
  };
}
