import { describe, expect, it } from 'vitest';
import {
  buyMarketItem,
  claimMapTile,
  createInitialGameState,
  evaluateTileClaim,
  finishCombatAndAdvanceMap,
  isAdjacentToOwner,
  upgradeNationFacility,
} from '../src/core/gameState';
import { createRng } from '../src/core/rng';

describe('vast 61-hex continent & conquest difficulty rules', () => {
  it('generates a 61-hex radius-4 continent deterministically', () => {
    const a = createInitialGameState(12345, 'wealth');
    const b = createInitialGameState(12345, 'wealth');
    expect(a.tiles.length).toBe(61);
    expect(a.tiles.map((t) => t.terrain)).toEqual(b.tiles.map((t) => t.terrain));

    const rngA = createRng(99);
    const rngB = createRng(99);
    expect(rngA.next()).toBe(rngB.next());
  });

  it('requires adjacency to expand and allows claiming adjacent empty land', () => {
    let state = { ...createInitialGameState(12345, 'wealth'), gold: 40 };
    const farTile = state.tiles.find(
      (t) => t.owner === 'neutral' && !isAdjacentToOwner(state.tiles, t, 'player')
    )!;
    expect(evaluateTileClaim(state, farTile).canClaim).toBe(false);

    const adjTile = state.tiles.find(
      (t) => t.owner === 'neutral' && isAdjacentToOwner(state.tiles, t, 'player')
    )!;
    const check = evaluateTileClaim(state, adjTile);
    expect(check.canClaim).toBe(true);

    const next = claimMapTile(state, adjTile.id);
    expect(next.playerVp).toBe(state.playerVp + 1);
    expect(next.gold).toBe(state.gold - check.cost);
  });

  it('makes conquering rival territory much harder than claiming empty land', () => {
    let state = { ...createInitialGameState(12345, 'wealth'), gold: 60 };
    // Place a rival outpost right next to player to compare neutral vs rival difficulty
    const adjNeutral = state.tiles.find(
      (t) => t.owner === 'neutral' && t.kind === 'outpost' && isAdjacentToOwner(state.tiles, t, 'player')
    )!;
    const neutralCost = evaluateTileClaim(state, adjNeutral).cost;

    const adjRivalState = {
      ...state,
      tiles: state.tiles.map((t) => (t.id === adjNeutral.id ? { ...t, owner: 'rival' as const } : t)),
    };
    const rivalTile = adjRivalState.tiles.find((t) => t.id === adjNeutral.id)!;

    // 1. Blocked without siege power (Barracks Lv.2 / 2 Weapons / Sabotage)
    const blockedCheck = evaluateTileClaim(adjRivalState, rivalTile);
    expect(blockedCheck.canClaim).toBe(false);
    expect(blockedCheck.cost).toBe(neutralCost + 8); // +8G conquest surcharge!

    // 2. Unlocked once Barracks Lv.2 is built
    const siegeReadyState = upgradeNationFacility(adjRivalState, 'barracks');
    expect(siegeReadyState.facilities.barracks).toBe(2);
    const unlockedCheck = evaluateTileClaim(siegeReadyState, rivalTile);
    expect(unlockedCheck.canClaim).toBe(true);

    // 3. Sabotage reduces rival invasion cost by 6G
    const sabotagedState = buyMarketItem(
      { ...adjRivalState, marketOfferIds: ['spy_sabotage'] },
      'spy_sabotage'
    );
    const sabotageCheck = evaluateTileClaim(sabotagedState, rivalTile);
    expect(sabotageCheck.canClaim).toBe(true);
    expect(sabotageCheck.cost).toBe(neutralCost + 8 - 6);
  });

  it('advances round after combat and lets rival expand on its frontier', () => {
    const state = createInitialGameState(12345, 'wealth');
    const next = finishCombatAndAdvanceMap(state, {
      survived: true,
      goldEarned: 10,
      enemiesDefeated: 12,
      bossesDefeated: 1,
    });
    expect(next.round).toBe(2);
    expect(next.phase).toBe('round_summary');
    expect(next.rivalVp).toBeGreaterThan(state.rivalVp);
  });
});
