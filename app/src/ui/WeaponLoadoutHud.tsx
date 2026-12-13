import { FACTIONS } from '../core/balanceConfig';
import { MARKET_CATALOG, type MarketItemDef } from '../core/gameData';
import { getCombatModifiers, hasSiegePowerForRival, type GameState } from '../core/gameState';
import styles from './WeaponLoadoutHud.module.css';

interface Props {
  game: GameState;
  variant: 'menu' | 'combat';
}

export function WeaponLoadoutHud({ game, variant }: Props) {
  const ownedItems = game.ownedItemIds
    .map((id) => MARKET_CATALOG.find((x) => x.id === id))
    .filter((x): x is MarketItemDef => Boolean(x));

  const weapons = ownedItems.filter((x) => x.category === 'weapon');
  const mainWeapon = weapons[0] ?? null;
  const subWeapon = weapons[1] ?? null;

  const hasArmor = ownedItems.some((x) => x.id === 'p_reactive_armor');
  const hasMagnet = ownedItems.some((x) => x.id === 'p_magnet_core');
  const hasThruster = ownedItems.some((x) => x.id === 'p_thruster');

  const mods = getCombatModifiers(game);
  const siegeReady = hasSiegePowerForRival(game);
  const accent = FACTIONS[game.faction].colorHex;

  return (
    <div className={`${styles.hudCard} ${variant === 'combat' ? styles.combatOverlay : ''}`}>
      <div className={styles.headerRow}>
        <span>MERCENARY LOADOUT</span>
        <div className={styles.statPills}>
          <span>⚔️{mods.damage.toFixed(1)}</span>
          <span>⚡{(1 / mods.fireInterval).toFixed(1)}/s</span>
          <span>❤️{mods.maxHp}</span>
        </div>
      </div>

      {/* Paper-Doll Character Figure + Direct Body-Part Equipment Callouts */}
      <div className={styles.rigStage}>
        {/* Left side callouts (Left Shoulder / Chest / Waist) */}
        <div className={styles.colLeft}>
          <div className={`${styles.node} ${subWeapon ? styles.nodeWeapon : styles.nodeEmpty}`}>
            <span className={styles.partTag}>左肩・サブ武装</span>
            <span className={styles.partName}>
              {subWeapon ? `${subWeapon.icon} ${subWeapon.name}` : '未装備'}
            </span>
          </div>

          <div className={`${styles.node} ${hasArmor ? styles.nodeEquipped : styles.nodeEmpty}`}>
            <span className={styles.partTag}>胸部アーマー</span>
            <span className={styles.partName}>{hasArmor ? '🛡️ 反応装甲' : '標準ベスト'}</span>
          </div>

          <div className={`${styles.node} ${hasMagnet ? styles.nodeEquipped : styles.nodeEmpty}`}>
            <span className={styles.partTag}>腰部コア</span>
            <span className={styles.partName}>{hasMagnet ? '🧲 マグネット' : '未装備'}</span>
          </div>
        </div>

        {/* Center Full-Body Mercenary Character SVG with Live Equipped Visuals */}
        <div className={styles.figureWrap}>
          <svg width="124" height="174" viewBox="0 0 124 174" fill="none">
            {/* Holographic pedestal */}
            <ellipse cx="62" cy="162" rx="38" ry="8" fill={accent} fillOpacity="0.16" stroke={accent} strokeOpacity="0.5" strokeWidth="1" />
            <ellipse cx="62" cy="162" rx="22" ry="4" fill={accent} fillOpacity="0.22" />

            {/* Subtle tactical callout connector lines */}
            <line x1="2" y1="36" x2="36" y2="52" stroke={subWeapon ? '#fbbf24' : '#475569'} strokeWidth="1" strokeDasharray="3 2" />
            <line x1="2" y1="88" x2="48" y2="78" stroke={hasArmor ? '#38bdf8' : '#475569'} strokeWidth="1" strokeDasharray="3 2" />
            <line x1="2" y1="138" x2="50" y2="104" stroke={hasMagnet ? '#fbbf24' : '#475569'} strokeWidth="1" strokeDasharray="3 2" />
            <line x1="122" y1="36" x2="88" y2="48" stroke="#38bdf8" strokeWidth="1" strokeDasharray="3 2" />
            <line x1="122" y1="88" x2="94" y2="88" stroke="#fbbf24" strokeWidth="1" strokeDasharray="3 2" />
            <line x1="122" y1="138" x2="76" y2="146" stroke={hasThruster ? '#38bdf8' : '#475569'} strokeWidth="1" strokeDasharray="3 2" />

            {/* Flowing Cape behind body */}
            <path d="M44 50 L80 50 L90 128 L34 128 Z" fill={accent} fillOpacity="0.26" stroke={accent} strokeOpacity="0.55" strokeWidth="1" />

            {/* Orbiting Support Drones beside right shoulder */}
            {Array.from({ length: Math.min(3, mods.droneCount) }).map((_, i) => (
              <g key={i} transform={`translate(${88 + i * 9}, ${30 + (i % 2) * 12})`}>
                <polygon points="0,-6 6,0 0,6 -6,0" fill="#38bdf8" stroke="#e0f2fe" strokeWidth="1" />
                <line x1="-9" y1="0" x2="9" y2="0" stroke="#cbd5e1" strokeWidth="1.5" />
              </g>
            ))}

            {/* Left Shoulder Sub-Weapon Mount (visually appears when subWeapon is equipped!) */}
            {subWeapon && (
              <g>
                <rect x="24" y="42" width="18" height="10" rx="2" fill="#1e293b" stroke="#fbbf24" strokeWidth="1.5" />
                <rect x="16" y="45" width="10" height="4" fill="#fbbf24" />
              </g>
            )}

            {/* Head + Helmet + Glowing Visor */}
            <rect x="50" y="22" width="24" height="22" rx="5" fill="#e2e8f0" stroke="#94a3b8" strokeWidth="1.2" />
            <rect x="53" y="29" width="18" height="6" rx="2" fill="#38bdf8" />
            {/* Faction headgear */}
            {game.faction === 'wealth' && (
              <polygon points="51,22 55,14 62,19 69,14 73,22" fill="#facc15" stroke="#ca8a04" strokeWidth="1" />
            )}
            {game.faction === 'war' && (
              <>
                <polygon points="50,24 44,12 54,20" fill="#fb7185" />
                <polygon points="74,24 80,12 70,20" fill="#fb7185" />
              </>
            )}
            {game.faction === 'craft' && (
              <ellipse cx="62" cy="17" rx="14" ry="3.5" stroke="#38bdf8" strokeWidth="2" fill="none" />
            )}

            {/* Torso & Pauldrons */}
            <path d="M44 48 L80 48 L76 96 L48 96 Z" fill="#334155" stroke="#64748b" strokeWidth="1.2" />
            <circle cx="42" cy="54" r="7" fill={accent} stroke="#f8fafc" strokeOpacity="0.4" strokeWidth="1" />
            <circle cx="82" cy="54" r="7" fill={accent} stroke="#f8fafc" strokeOpacity="0.4" strokeWidth="1" />

            {/* Chest Reactive Armor Plates (lights up when equipped!) */}
            {hasArmor ? (
              <g>
                <path d="M48 54 L76 54 L73 82 L51 82 Z" fill="#0ea5e9" fillOpacity="0.35" stroke="#38bdf8" strokeWidth="1.6" />
                <line x1="62" y1="54" x2="62" y2="82" stroke="#bae6fd" strokeWidth="1.2" />
              </g>
            ) : (
              <path d="M52 56 L72 56 L69 78 L55 78 Z" fill={accent} fillOpacity="0.55" />
            )}

            {/* Waist Magnet Core (glows when equipped!) */}
            <rect x="49" y="92" width="26" height="8" rx="2" fill={hasMagnet ? '#facc15' : '#1e293b'} stroke={hasMagnet ? '#fef08a' : '#475569'} strokeWidth="1.2" />
            {hasMagnet && (
              <ellipse cx="62" cy="96" rx="22" ry="6" stroke="#facc15" strokeOpacity="0.7" strokeWidth="1.4" strokeDasharray="4 3" fill="none" />
            )}

            {/* Left Arm */}
            <path d="M40 58 L33 90 L41 92 L46 64" fill="#475569" stroke="#64748b" strokeWidth="1" />

            {/* Right Arm + Visually Rendered Equipped Main Weapon in Hand! */}
            <path d="M84 58 L90 84 L82 86 L78 64" fill="#475569" stroke="#64748b" strokeWidth="1" />
            {mainWeapon?.id === 'w_rail_cannon' ? (
              <g>
                <rect x="76" y="79" width="42" height="4" rx="1" fill="#1e293b" stroke="#fb7185" strokeWidth="1.4" />
                <rect x="76" y="86" width="42" height="4" rx="1" fill="#1e293b" stroke="#fb7185" strokeWidth="1.4" />
                <line x1="80" y1="84.5" x2="118" y2="84.5" stroke="#fda4af" strokeWidth="2" />
              </g>
            ) : mainWeapon?.id === 'w_twin_blaster' ? (
              <g>
                <rect x="78" y="78" width="32" height="5" rx="2" fill="#1e293b" stroke="#38bdf8" strokeWidth="1.4" />
                <rect x="82" y="86" width="32" height="5" rx="2" fill="#1e293b" stroke="#38bdf8" strokeWidth="1.4" />
                <circle cx="114" cy="80.5" r="2.5" fill="#38bdf8" />
                <circle cx="117" cy="88.5" r="2.5" fill="#38bdf8" />
              </g>
            ) : mainWeapon?.id === 'w_pulse_rifle' ? (
              <g>
                <path d="M76 81 L114 81 L118 85 L114 89 L84 89 L80 94 L76 94 Z" fill="#1e293b" stroke="#fb7185" strokeWidth="1.4" />
                <rect x="88" y="83" width="18" height="3" fill="#fb7185" />
              </g>
            ) : (
              <g>
                <path d="M78 82 L110 82 L114 85 L110 88 L82 88 Z" fill="#1e293b" stroke="#cbd5e1" strokeWidth="1.3" />
                <rect x="104" y="83.5" width="8" height="2" fill="#38bdf8" />
              </g>
            )}

            {/* Legs & Boots */}
            <rect x="48" y="102" width="11" height="48" rx="3" fill="#1e293b" stroke="#475569" strokeWidth="1" />
            <rect x="65" y="102" width="11" height="48" rx="3" fill="#1e293b" stroke="#475569" strokeWidth="1" />
            <rect x="46" y="144" width="14" height="10" rx="2" fill={hasThruster ? '#0284c7' : '#334155'} stroke={hasThruster ? '#38bdf8' : '#64748b'} strokeWidth="1.2" />
            <rect x="64" y="144" width="14" height="10" rx="2" fill={hasThruster ? '#0284c7' : '#334155'} stroke={hasThruster ? '#38bdf8' : '#64748b'} strokeWidth="1.2" />

            {/* Thruster Exhaust Glow when equipped! */}
            {hasThruster && (
              <>
                <polygon points="48,154 53,165 58,154" fill="#38bdf8" fillOpacity="0.85" />
                <polygon points="66,154 71,165 76,154" fill="#38bdf8" fillOpacity="0.85" />
              </>
            )}
          </svg>
        </div>

        {/* Right side callouts (Drones / Right Hand Weapon / Boots) */}
        <div className={styles.colRight}>
          <div className={`${styles.node} ${styles.nodeEquipped}`}>
            <span className={styles.partTag}>随伴ドローン</span>
            <span className={styles.partName}>🛸 支援機 ×{mods.droneCount}</span>
          </div>

          <div className={`${styles.node} ${styles.nodeWeapon}`}>
            <span className={styles.partTag}>右手・主力武器</span>
            <span className={styles.partName}>
              {mainWeapon ? `${mainWeapon.icon} ${mainWeapon.name}` : '🔫 標準ライフル'}
            </span>
          </div>

          <div className={`${styles.node} ${hasThruster ? styles.nodeEquipped : styles.nodeEmpty}`}>
            <span className={styles.partTag}>脚部ブースター</span>
            <span className={styles.partName}>{hasThruster ? '🚀 戦術ブースタ' : '標準ブーツ'}</span>
          </div>
        </div>
      </div>

      {/* Enemy Territory Siege Readiness Indicator */}
      <div className={`${styles.siegeRow} ${siegeReady ? styles.siegeReady : ''}`}>
        <span>敵国領への侵攻戦力</span>
        <span>{siegeReady ? '✅ 侵攻可能' : '🔒 兵器廠Lv2 / 武器2 / 工作が必要'}</span>
      </div>
    </div>
  );
}
