import { useEffect, useMemo, useRef, useState } from 'react';
import { BALANCE_CONFIG_V1, FACTIONS, type FactionId } from '../core/balanceConfig';
import { MARKET_CATALOG } from '../core/gameData';
import {
  buyMarketItem,
  claimMapTile,
  createInitialGameState,
  evaluateTileClaim,
  finishCombatAndAdvanceMap,
  getFacilityUpgradeCost,
  isAdjacentToOwner,
  signFactionContract,
  upgradeNationFacility,
  type GameState,
  type MapTile,
} from '../core/gameState';
import type { FacilityKind } from '../core/worldState';
import { LinkArenaScene, type CombatLiveHud } from '../engine3d/LinkArenaScene';
import { platformBridge } from '../platform/bridge';
import styles from './App.module.css';
import { WeaponLoadoutHud } from './WeaponLoadoutHud';

type DockTab = 'market' | 'territory' | 'nation' | 'log';

const TERRAIN_LABEL: Record<MapTile['terrain'], string> = {
  mine: '⛏️ 鉱山・鉱脈',
  mountain: '🏔️ 山岳要衝',
  forest: '🌲 森林前哨',
  city: '🏙️ 資源都市',
  citadel: '🏰 王都・聖域要塞',
};

export function App() {
  const hostRef = useRef<HTMLDivElement | null>(null);
  const sceneRef = useRef<LinkArenaScene | null>(null);

  const [game, setGame] = useState<GameState>(() => createInitialGameState(12345, 'wealth'));
  const [menuOpen, setMenuOpen] = useState<boolean>(true);
  const [dockTab, setDockTab] = useState<DockTab>('market');
  const [combatHud, setCombatHud] = useState<CombatLiveHud>({
    timeLeft: BALANCE_CONFIG_V1.combatDurationSec,
    hp: BALANCE_CONFIG_V1.initialHp,
    maxHp: BALANCE_CONFIG_V1.initialHp,
    goldEarned: 0,
    enemiesDefeated: 0,
    bossesDefeated: 0,
  });
  const [usedSkills, setUsedSkills] = useState<string[]>([]);

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    const scene = new LinkArenaScene(host, {
      onTileSelect: (tileId) => {
        setGame((prev) => ({
          ...prev,
          selectedTileId: tileId,
        }));
        setDockTab('territory');
        setMenuOpen(true);
      },
      onCombatHud: (hud) => setCombatHud(hud),
      onCombatFinish: (result) => {
        setGame((prev) => finishCombatAndAdvanceMap(prev, result));
      },
    });
    sceneRef.current = scene;
    return () => {
      scene.dispose();
      sceneRef.current = null;
    };
  }, []);

  useEffect(() => {
    sceneRef.current?.syncState(game);
  }, [game]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (game.phase !== 'combat') return;
      if (e.key === '1' || e.key === '2') {
        const idx = Number(e.key) - 1;
        const skillId = game.activeSkillIds[idx];
        if (skillId && !usedSkills.includes(skillId)) {
          setUsedSkills((prev) => [...prev, skillId]);
          sceneRef.current?.triggerCombatSkill(skillId);
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [game.phase, game.activeSkillIds, usedSkills]);

  const selectedTile = useMemo(
    () => game.tiles.find((t) => t.id === game.selectedTileId) ?? null,
    [game.tiles, game.selectedTileId]
  );

  const frontierTiles = useMemo(
    () =>
      game.tiles
        .filter((t) => t.owner !== 'player' && isAdjacentToOwner(game.tiles, t, 'player'))
        .sort((a, b) => {
          // Neutral empty land first, then rival territory
          if (a.owner !== b.owner) return a.owner === 'neutral' ? -1 : 1;
          return evaluateTileClaim(game, a).cost - evaluateTileClaim(game, b).cost;
        }),
    [game]
  );

  const marketItems = useMemo(
    () =>
      game.marketOfferIds
        .map((id) => MARKET_CATALOG.find((x) => x.id === id))
        .filter((x): x is NonNullable<typeof x> => Boolean(x)),
    [game.marketOfferIds]
  );

  const handleLaunchCombat = () => {
    setMenuOpen(false);
    setUsedSkills([]);
    setGame((prev) => ({ ...prev, phase: 'combat', selectedTileId: null }));
  };

  const handleUseSkill = (skillId: string) => {
    if (usedSkills.includes(skillId)) return;
    setUsedSkills((prev) => [...prev, skillId]);
    sceneRef.current?.triggerCombatSkill(skillId);
  };

  const handleLoadSave = async () => {
    const loaded = await platformBridge.load<GameState>();
    if (loaded) setGame(loaded);
  };

  const playerPct = Math.min(100, (game.playerVp / BALANCE_CONFIG_V1.targetVp) * 100);
  const rivalPct = Math.min(100, (game.rivalVp / BALANCE_CONFIG_V1.targetVp) * 100);

  return (
    <div className={styles.root}>
      <div ref={hostRef} className={styles.canvasHost} />

      {/* Minimal Read-Only Status Pill (Top-Left) */}
      {game.phase !== 'combat' && (
        <div className={styles.statusCorner}>
          <span className={styles.roundBadge}>R{game.round}</span>
          <div>
            <div className={styles.factionTitle}>
              {game.baptized ? FACTIONS[game.faction].name : 'フリー軍事顧問'}
            </div>
            <div className={styles.factionSub}>
              {game.baptized ? `${FACTIONS[game.faction].godName} / 信仰 ${game.faith}` : '未契約'}
            </div>
          </div>

          <div className={styles.raceCompact}>
            <div className={styles.raceLabels}>
              <span>👑 自国 {game.playerVp}/{BALANCE_CONFIG_V1.targetVp}</span>
              <span>⚔️ 敵国 {game.rivalVp}/{BALANCE_CONFIG_V1.targetVp}</span>
            </div>
            <div className={styles.raceTracks}>
              <div className={styles.track}>
                <div className={styles.fillPlayer} style={{ width: `${playerPct}%` }} />
              </div>
              <div className={styles.track}>
                <div className={styles.fillRival} style={{ width: `${rivalPct}%` }} />
              </div>
            </div>
          </div>

          <div className={styles.goldBox}>
            <span>💰 {game.gold}G</span>
            {game.discountNextBuy > 0 && (
              <span className={styles.discountTag}>-{game.discountNextBuy}G</span>
            )}
          </div>
        </div>
      )}

      {/* Unified Top-Right Strategy Menu (ALL controls live inside here!) */}
      {game.phase !== 'combat' && (
        <div className={styles.topRightMenuWrap}>
          <button
            className={styles.menuToggleBtn}
            onClick={() => setMenuOpen((prev) => !prev)}
          >
            <span>{menuOpen ? '✕ メニューを閉じる' : '☰ 戦略メニュー'}</span>
            {!menuOpen && <span className={styles.menuBadge}>闇市 {marketItems.length}</span>}
          </button>

          {menuOpen && (
            <aside className={styles.menuPanel}>
              <div className={styles.dockTabs}>
                <button
                  className={`${styles.dockTab} ${dockTab === 'market' ? styles.dockTabActive : ''}`}
                  onClick={() => setDockTab('market')}
                >
                  🛒 闇市
                </button>
                <button
                  className={`${styles.dockTab} ${dockTab === 'territory' ? styles.dockTabActive : ''}`}
                  onClick={() => setDockTab('territory')}
                >
                  🗺️ 領土
                </button>
                <button
                  className={`${styles.dockTab} ${dockTab === 'nation' ? styles.dockTabActive : ''}`}
                  onClick={() => setDockTab('nation')}
                >
                  🏰 内政
                </button>
                <button
                  className={`${styles.dockTab} ${dockTab === 'log' ? styles.dockTabActive : ''}`}
                  onClick={() => setDockTab('log')}
                >
                  📰 戦況
                </button>
              </div>

              <div className={styles.dockBody}>
                {dockTab === 'market' && (
                  <>
                    <WeaponLoadoutHud game={game} variant="menu" />

                    <div className={styles.sectionLabel}>
                      <span>今ラウンドの闇市</span>
                      <span>購入で即反映</span>
                    </div>
                    {marketItems.map((item) => (
                      <div key={item.id} className={`${styles.itemCard} ${styles[`stripe_${item.color}`]}`}>
                        <div className={styles.itemMeta}>
                          <div className={styles.itemName}>
                            {item.icon} {item.name}
                          </div>
                          <div className={styles.itemDesc}>{item.shortDesc}</div>
                        </div>
                        <button
                          className={styles.buyBtn}
                          disabled={game.gold < item.cost || game.phase !== 'prep'}
                          onClick={() => setGame((prev) => buyMarketItem(prev, item.id))}
                        >
                          {item.cost}G
                        </button>
                      </div>
                    ))}
                  </>
                )}

                {dockTab === 'territory' && (
                  <>
                    {selectedTile && (() => {
                      const check = evaluateTileClaim(game, selectedTile);
                      const vp = BALANCE_CONFIG_V1.territories[selectedTile.kind].vp;
                      return (
                        <div className={styles.selectedTileCard}>
                          <div className={styles.inspectorHeader}>
                            <div>
                              <div className={styles.tileTitle}>{selectedTile.name}</div>
                              <div className={styles.factionSub}>
                                {TERRAIN_LABEL[selectedTile.terrain]}
                                {selectedTile.terrain === 'mountain' && '（山岳要害 +2G）'}
                              </div>
                            </div>
                            <span className={`${styles.ownerBadge} ${styles[`owner_${selectedTile.owner}`]}`}>
                              {selectedTile.owner === 'player'
                                ? '自国領'
                                : selectedTile.owner === 'rival'
                                  ? '⚔️ 敵国領（高難度）'
                                  : '🌱 空の領土'}
                            </span>
                          </div>
                          <div className={styles.itemDesc}>
                            獲得覇権点：<strong>+{vp} VP</strong> ／ 必要資金：<strong>{check.cost}G</strong>
                            {selectedTile.owner === 'rival' && (
                              <div>※他国領の侵攻は大幅コスト増＋侵攻戦力が必要（相手 -VP）</div>
                            )}
                          </div>
                          {selectedTile.owner !== 'player' && (
                            <button
                              className={styles.captureBtn}
                              disabled={game.phase !== 'prep' || !check.canClaim}
                              onClick={() => setGame((prev) => claimMapTile(prev, selectedTile.id))}
                            >
                              {!check.canClaim
                                ? `🔒 ${check.reason}`
                                : check.isRival
                                  ? `⚔️ 敵国領へ侵攻・奪取（${check.cost}G）`
                                  : `🌱 空の領土を開拓（${check.cost}G）`}
                            </button>
                          )}
                        </div>
                      );
                    })()}

                    <div className={styles.sectionLabel}>
                      <span>隣接する進軍候補（全61領土）</span>
                      <span>緑枠＝開拓可</span>
                    </div>
                    {frontierTiles.map((tile) => {
                      const check = evaluateTileClaim(game, tile);
                      const vp = BALANCE_CONFIG_V1.territories[tile.kind].vp;
                      return (
                        <div key={tile.id} className={styles.itemCard}>
                          <div
                            className={styles.itemMeta}
                            style={{ cursor: 'pointer' }}
                            onClick={() => setGame((prev) => ({ ...prev, selectedTileId: tile.id }))}
                          >
                            <div className={styles.itemName}>
                              {tile.name}{' '}
                              <span className={`${styles.ownerBadge} ${styles[`owner_${tile.owner}`]}`}>
                                {tile.owner === 'rival' ? '⚔️ 敵領' : '🌱 空地'}
                              </span>
                            </div>
                            <div className={styles.itemDesc}>
                              {TERRAIN_LABEL[tile.terrain]} / +{vp}VP
                              {!check.canClaim && check.reason ? `・${check.reason}` : ''}
                            </div>
                          </div>
                          <button
                            className={styles.buyBtn}
                            disabled={game.phase !== 'prep' || !check.canClaim}
                            onClick={() => setGame((prev) => claimMapTile(prev, tile.id))}
                          >
                            {check.isRival ? `侵攻 ${check.cost}G` : `開拓 ${check.cost}G`}
                          </button>
                        </div>
                      );
                    })}
                  </>
                )}

                {dockTab === 'nation' && (
                  <>
                    {!game.baptized && (
                      <>
                        <div className={styles.sectionLabel}>
                          <span>専属契約 ＆ 神の洗礼</span>
                          <span>{BALANCE_CONFIG_V1.baptismCostG}G</span>
                        </div>
                        {(Object.keys(FACTIONS) as FactionId[]).map((fid) => (
                          <div key={fid} className={styles.facilityCard}>
                            <div className={styles.facilityRow}>
                              <strong>{FACTIONS[fid].name}</strong>
                              <button
                                className={styles.buyBtn}
                                disabled={game.gold < BALANCE_CONFIG_V1.baptismCostG || game.phase !== 'prep'}
                                onClick={() => setGame((prev) => signFactionContract(prev, fid))}
                              >
                                契約 {BALANCE_CONFIG_V1.baptismCostG}G
                              </button>
                            </div>
                            <div className={styles.itemDesc}>{FACTIONS[fid].tagline}</div>
                          </div>
                        ))}
                      </>
                    )}

                    <div className={styles.sectionLabel}>
                      <span>生産設備（3Dマップに建設）</span>
                      <span>毎R強化</span>
                    </div>
                    {(['mine', 'barracks', 'temple'] as FacilityKind[]).map((kind) => {
                      const lv = game.facilities[kind];
                      const cost = getFacilityUpgradeCost(game, kind);
                      const desc =
                        kind === 'mine'
                          ? '毎R自動収入 +2/+4/+6G'
                          : kind === 'barracks'
                            ? '火力UP ＋ 支援ドローン増'
                            : '毎R自動信仰 ＋ 領土支援';
                      return (
                        <div key={kind} className={styles.facilityCard}>
                          <div className={styles.facilityRow}>
                            <strong>{BALANCE_CONFIG_V1.facilities[kind].name}</strong>
                            <div className={styles.pips}>
                              {[1, 2, 3].map((n) => (
                                <span
                                  key={n}
                                  className={`${styles.pip} ${lv >= n ? styles.pipFilled : ''}`}
                                />
                              ))}
                            </div>
                          </div>
                          <div className={styles.facilityRow}>
                            <span className={styles.itemDesc}>{desc}</span>
                            <button
                              className={styles.buyBtn}
                              disabled={cost === null || game.gold < cost || game.phase !== 'prep'}
                              onClick={() => setGame((prev) => upgradeNationFacility(prev, kind))}
                            >
                              {cost === null ? 'MAX' : `強化 ${cost}G`}
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </>
                )}

                {dockTab === 'log' && (
                  <>
                    <div className={styles.sectionLabel}>
                      <span>大陸戦況タイムライン</span>
                    </div>
                    {game.warLog.map((line, i) => (
                      <div key={i} className={styles.logItem}>
                        {line}
                      </div>
                    ))}
                  </>
                )}
              </div>

              {/* Unified Action Footer inside the Top-Right Menu */}
              <div className={styles.menuActionArea}>
                <button
                  className={styles.menuLaunchBtn}
                  disabled={game.phase !== 'prep'}
                  onClick={handleLaunchCombat}
                >
                  ⚔️ 戦場へ出撃（18秒戦闘）
                </button>
                <div className={styles.menuFooterRow}>
                  <button className={styles.utilBtn} onClick={() => platformBridge.save(game)}>
                    💾 セーブ
                  </button>
                  <button className={styles.utilBtn} onClick={handleLoadSave}>
                    📂 ロード
                  </button>
                  <button className={styles.utilBtn} onClick={() => platformBridge.toggleFullscreen()}>
                    ⛶ 全画面
                  </button>
                </div>
              </div>
            </aside>
          )}
        </div>
      )}

      {/* Combat Live HUD */}
      {game.phase === 'combat' && (
        <>
          <div className={styles.combatTopHud}>
            <div className={styles.timerText}>{combatHud.timeLeft.toFixed(1)}s</div>
            <div className={styles.hpWrap}>
              <div className={styles.raceLabels}>
                <span>HP {combatHud.hp} / {combatHud.maxHp}</span>
                <span>撃破 {combatHud.enemiesDefeated}</span>
              </div>
              <div className={styles.hpTrack}>
                <div
                  className={styles.hpFill}
                  style={{ width: `${Math.max(0, (combatHud.hp / combatHud.maxHp) * 100)}%` }}
                />
              </div>
            </div>
            <div className={styles.goldBox}>+{combatHud.goldEarned}G</div>
          </div>

          <WeaponLoadoutHud game={game} variant="combat" />

          <div className={styles.skillBar}>
            {game.activeSkillIds.map((id, idx) => {
              const sk = MARKET_CATALOG.find((x) => x.id === id);
              if (!sk) return null;
              const used = usedSkills.includes(id);
              return (
                <button
                  key={id}
                  className={styles.skillBtn}
                  disabled={used}
                  onClick={() => handleUseSkill(id)}
                >
                  [{idx + 1}] {sk.icon} {sk.name} {used ? '(使用済)' : ''}
                </button>
              );
            })}
          </div>
        </>
      )}

      {/* Post-Combat War Update Banner */}
      {game.phase === 'round_summary' && game.lastSummary && (
        <div className={styles.summaryBanner}>
          <div className={styles.facilityRow}>
            <strong>
              {game.lastSummary.survived ? '✅ 戦場生還！ 戦果精算 ＆ 大陸情勢更新' : '⚠️ 緊急撤退（所持金ロスト）'}
            </strong>
            <button
              className={styles.buyBtn}
              onClick={() => {
                setGame((prev) => ({ ...prev, phase: 'prep' }));
                setMenuOpen(true);
              }}
            >
              Round {game.round} 準備へ →
            </button>
          </div>
          <div className={styles.summaryGrid}>
            <div className={styles.summaryStat}>
              戦場獲得<br />
              <strong>+{game.lastSummary.goldEarned}G</strong>
            </div>
            <div className={styles.summaryStat}>
              設備自動収入<br />
              <strong>+{game.lastSummary.facilityIncome}G</strong>
            </div>
            <div className={styles.summaryStat}>
              撃破数 / 撤退損<br />
              <strong>
                {game.lastSummary.enemiesDefeated}体 / -{game.lastSummary.goldLost}G
              </strong>
            </div>
          </div>
          <div className={styles.rivalAlert}>📡 {game.lastSummary.rivalActionText}</div>
        </div>
      )}

      {/* Victory / Defeat Modal */}
      {(game.phase === 'victory' || game.phase === 'defeat') && (
        <div className={styles.modalBackdrop}>
          <div className={styles.modalCard}>
            <h2>{game.phase === 'victory' ? '👑 大陸覇権 達成！' : '💀 敵国が覇権を掌握…'}</h2>
            <p className={styles.itemDesc}>
              最終スコア：自国 {game.playerVp}VP vs 敵国 {game.rivalVp}VP（Round {game.round}）
            </p>
            <button
              className={styles.menuLaunchBtn}
              onClick={() => setGame(createInitialGameState(Date.now() % 100000, game.faction))}
            >
              🔄 新たな戦役を開始
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
