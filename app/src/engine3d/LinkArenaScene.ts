import * as THREE from 'three';
import { BALANCE_CONFIG_V1, FACTIONS, type FactionId } from '../core/balanceConfig';
import {
  getCombatModifiers,
  isAdjacentToOwner,
  type CombatModifiers,
  type GameState,
  type MapTile,
} from '../core/gameState';
import {
  createEnemyCharacter,
  createFacilityLandmark,
  createMercenaryCharacter,
  createRivalCommanderCharacter,
  createSupportDrone,
  createTerrainProps,
} from './lowPolyModels';

export interface CombatLiveHud {
  timeLeft: number;
  hp: number;
  maxHp: number;
  goldEarned: number;
  enemiesDefeated: number;
  bossesDefeated: number;
}

export interface CombatFinishPayload {
  survived: boolean;
  goldEarned: number;
  enemiesDefeated: number;
  bossesDefeated: number;
}

interface ActiveEnemy {
  mesh: THREE.Group;
  hp: number;
  speed: number;
  isBoss: boolean;
}

interface ActiveBullet {
  mesh: THREE.Mesh;
  vx: number;
  vz: number;
  life: number;
  damage: number;
}

interface ActiveCoin {
  mesh: THREE.Mesh;
  value: number;
}

interface Shockwave {
  mesh: THREE.Mesh;
  age: number;
  maxAge: number;
}

interface TileVisual {
  group: THREE.Group;
  baseMesh: THREE.Mesh;
  borderRing: THREE.Mesh;
  propsGroup: THREE.Group;
  owner: MapTile['owner'];
  baseY: number;
  popTimer: number;
}

export class LinkArenaScene {
  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private rafId: number | null = null;
  private lastTime = 0;
  private elapsed = 0;

  private mapGroup = new THREE.Group();
  private facilityGroup = new THREE.Group();
  private mapCharactersGroup = new THREE.Group();
  private combatGroup = new THREE.Group();
  private mapHeroChar: THREE.Group | null = null;
  private mapRivalChar: THREE.Group | null = null;
  private tileVisuals = new Map<number, TileVisual>();
  private pickableMeshes: THREE.Mesh[] = [];
  private hoverRing!: THREE.Mesh;
  private selectRing!: THREE.Mesh;

  private mode: 'map' | 'combat' = 'map';
  private faction: FactionId = 'wealth';
  private hoveredTileId: number | null = null;
  private selectedTileId: number | null = null;

  // Fixed angled top-down camera (zero sway / zero motion sickness, framed for 61-hex vast continent)
  private readonly mapCamPos = new THREE.Vector3(0, 19.2, 17.8);
  private readonly combatCamPos = new THREE.Vector3(0, 17.8, 12.2);
  private readonly lookTarget = new THREE.Vector3(0, 0, 0);

  // Combat state
  private playerMesh!: THREE.Group;
  private droneMeshes: THREE.Group[] = [];
  private enemies: ActiveEnemy[] = [];
  private bullets: ActiveBullet[] = [];
  private coins: ActiveCoin[] = [];
  private shockwaves: Shockwave[] = [];
  private keys = new Set<string>();
  private combatActive = false;
  private combatTimeLeft: number = BALANCE_CONFIG_V1.combatDurationSec;
  private combatHp: number = BALANCE_CONFIG_V1.initialHp;
  private combatMaxHp: number = BALANCE_CONFIG_V1.initialHp;
  private combatGold = 0;
  private combatKills = 0;
  private combatBossKills = 0;
  private invulnTimer = 0;
  private fireCooldown = 0;
  private spawnCooldown = 0;
  private bossSpawned3s = false;
  private bossSpawned10s = false;
  private hudEmitTimer = 0;
  private combatMods: CombatModifiers | null = null;

  private raycaster = new THREE.Raycaster();
  private pointer = new THREE.Vector2();

  constructor(
    private container: HTMLElement,
    private callbacks: {
      onTileSelect?: (tileId: number) => void;
      onCombatHud?: (hud: CombatLiveHud) => void;
      onCombatFinish?: (result: CombatFinishPayload) => void;
    }
  ) {
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x0c1426);
    this.scene.fog = new THREE.FogExp2(0x0c1426, 0.012);

    const w = Math.max(container.clientWidth, 1);
    const h = Math.max(container.clientHeight, 1);
    this.camera = new THREE.PerspectiveCamera(42, w / h, 0.1, 140);

    this.renderer = new THREE.WebGLRenderer({ antialias: true });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.setSize(w, h);
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    container.appendChild(this.renderer.domElement);

    this.setupLights();
    this.setupMapEnvironment();
    this.scene.add(this.mapGroup);
    this.mapGroup.add(this.facilityGroup);
    this.mapGroup.add(this.mapCharactersGroup);

    this.scene.add(this.combatGroup);
    this.buildCombatArena();
    this.combatGroup.visible = false;

    window.addEventListener('resize', this.handleResize);
    window.addEventListener('keydown', this.handleKeyDown);
    window.addEventListener('keyup', this.handleKeyUp);
    this.renderer.domElement.addEventListener('pointerdown', this.handlePointerDown);
    window.addEventListener('pointermove', this.handlePointerMove);

    this.applyFixedCamera('map');
    this.lastTime = performance.now();
    this.loop(this.lastTime);
  }

  private applyFixedCamera(mode: 'map' | 'combat'): void {
    this.camera.position.copy(mode === 'map' ? this.mapCamPos : this.combatCamPos);
    this.camera.lookAt(this.lookTarget);
  }

  private setupLights(): void {
    const hemi = new THREE.HemisphereLight(0xbae6fd, 0x1e293b, 1.15);
    this.scene.add(hemi);

    const sun = new THREE.DirectionalLight(0xfff7ed, 1.75);
    sun.position.set(11, 18, 9);
    sun.castShadow = true;
    sun.shadow.mapSize.set(1024, 1024);
    sun.shadow.camera.near = 2;
    sun.shadow.camera.far = 48;
    sun.shadow.camera.left = -14;
    sun.shadow.camera.right = 14;
    sun.shadow.camera.top = 14;
    sun.shadow.camera.bottom = -14;
    this.scene.add(sun);

    const rim = new THREE.DirectionalLight(0x6366f1, 0.55);
    rim.position.set(-10, 8, -12);
    this.scene.add(rim);
  }

  private setupMapEnvironment(): void {
    // Stylized low-poly ocean with subtle shore ring (sized for vast 61-hex continent)
    const ocean = new THREE.Mesh(
      new THREE.CircleGeometry(46, 48),
      new THREE.MeshStandardMaterial({
        color: 0x0f2942,
        flatShading: true,
        roughness: 0.45,
        metalness: 0.2,
      })
    );
    ocean.rotation.x = -Math.PI / 2;
    ocean.position.y = -0.05;
    ocean.receiveShadow = true;
    this.mapGroup.add(ocean);

    const shallowRing = new THREE.Mesh(
      new THREE.RingGeometry(8.8, 11.2, 6),
      new THREE.MeshBasicMaterial({
        color: 0x1d4ed8,
        transparent: true,
        opacity: 0.16,
        side: THREE.DoubleSide,
      })
    );
    shallowRing.rotation.x = -Math.PI / 2;
    shallowRing.position.y = -0.02;
    this.mapGroup.add(shallowRing);

    // Hover & selection highlight rings
    this.hoverRing = new THREE.Mesh(
      new THREE.RingGeometry(0.95, 1.08, 6),
      new THREE.MeshBasicMaterial({ color: 0xf8fafc, transparent: true, opacity: 0.75, side: THREE.DoubleSide })
    );
    this.hoverRing.rotation.x = -Math.PI / 2;
    this.hoverRing.rotation.z = Math.PI / 6;
    this.hoverRing.visible = false;
    this.mapGroup.add(this.hoverRing);

    this.selectRing = new THREE.Mesh(
      new THREE.RingGeometry(0.98, 1.15, 6),
      new THREE.MeshBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.95, side: THREE.DoubleSide })
    );
    this.selectRing.rotation.x = -Math.PI / 2;
    this.selectRing.rotation.z = Math.PI / 6;
    this.selectRing.visible = false;
    this.mapGroup.add(this.selectRing);
  }

  public syncState(state: GameState): void {
    this.faction = state.faction;
    this.selectedTileId = state.selectedTileId;
    const playerColor = FACTIONS[state.faction].colorInt;
    const rivalColor = 0xe11d48;

    const hexRadius = 1.08;

    // Build initial 19 hex tiles once
    if (this.tileVisuals.size === 0) {
      for (const tile of state.tiles) {
        const x = hexRadius * Math.sqrt(3) * (tile.q + tile.r / 2);
        const z = hexRadius * 1.5 * tile.r;
        const height = tile.elevation * 1.15;

        const group = new THREE.Group();
        group.position.set(x, 0, z);

        // Earth/stone cliff body
        const baseColor =
          tile.terrain === 'forest'
            ? 0x2d5a3c
            : tile.terrain === 'mine'
              ? 0x5c4f42
              : tile.terrain === 'mountain'
                ? 0x475569
                : tile.terrain === 'city'
                  ? 0x4b5563
                  : 0x3f4c6b;

        const baseMesh = new THREE.Mesh(
          new THREE.CylinderGeometry(hexRadius * 0.95, hexRadius * 1.0, height, 6),
          new THREE.MeshStandardMaterial({
            color: baseColor,
            flatShading: true,
            roughness: 0.78,
            metalness: 0.08,
          })
        );
        baseMesh.position.y = height / 2;
        baseMesh.receiveShadow = true;
        baseMesh.castShadow = true;
        baseMesh.userData = { tileId: tile.id };
        group.add(baseMesh);
        this.pickableMeshes.push(baseMesh);

        // Owner / frontier border ring sitting crisply on top of the hex
        const borderRing = new THREE.Mesh(
          new THREE.RingGeometry(hexRadius * 0.72, hexRadius * 0.96, 6),
          new THREE.MeshBasicMaterial({
            color: 0xffffff,
            transparent: true,
            opacity: 0,
            depthWrite: false,
            side: THREE.DoubleSide,
          })
        );
        borderRing.rotation.x = -Math.PI / 2;
        borderRing.rotation.z = Math.PI / 6;
        borderRing.position.y = height + 0.045;
        group.add(borderRing);

        const propsGroup = new THREE.Group();
        propsGroup.position.y = height;
        group.add(propsGroup);

        this.mapGroup.add(group);
        this.tileVisuals.set(tile.id, {
          group,
          baseMesh,
          borderRing,
          propsGroup,
          owner: 'neutral',
          baseY: height,
          popTimer: 0,
        });
      }
    }

    // Update each tile's owner color, border, and low-poly 3D props
    for (const tile of state.tiles) {
      const vis = this.tileVisuals.get(tile.id);
      if (!vis) continue;

      const ownerChanged = vis.owner !== tile.owner || vis.propsGroup.children.length === 0;
      const ownerColor =
        tile.owner === 'player' ? playerColor : tile.owner === 'rival' ? rivalColor : 0x64748b;

      // Tint border ring clearly for claimed territories & player's adjacent frontier
      const borderMat = vis.borderRing.material as THREE.MeshBasicMaterial;
      const isFrontier = tile.owner !== 'player' && isAdjacentToOwner(state.tiles, tile, 'player');
      if (tile.owner === 'neutral') {
        if (isFrontier) {
          borderMat.opacity = 0.85;
          borderMat.color.setHex(0x34d399); // Bright emerald frontier highlight for claimable empty land
        } else {
          borderMat.opacity = 0.06;
          borderMat.color.setHex(0x94a3b8);
        }
      } else {
        borderMat.opacity = isFrontier ? 1.0 : 0.85;
        borderMat.color.setHex(ownerColor);
      }

      // Subtle tint on hex top for claimed land
      const baseMat = vis.baseMesh.material as THREE.MeshStandardMaterial;
      if (tile.owner === 'player') {
        baseMat.emissive.setHex(playerColor);
        baseMat.emissiveIntensity = 0.16;
      } else if (tile.owner === 'rival') {
        baseMat.emissive.setHex(rivalColor);
        baseMat.emissiveIntensity = 0.18;
      } else {
        baseMat.emissive.setHex(0x000000);
        baseMat.emissiveIntensity = 0;
      }

      if (ownerChanged || state.lastChangedTileId === tile.id) {
        while (vis.propsGroup.children.length > 0) {
          vis.propsGroup.remove(vis.propsGroup.children[0]);
        }
        const props = createTerrainProps(tile.terrain, tile.owner, ownerColor, tile.id * 1.7);
        vis.propsGroup.add(props);
        if (vis.owner !== tile.owner) {
          vis.popTimer = 0.45;
        }
        vis.owner = tile.owner;
      }
    }

    // Rebuild 3D National Facilities on player's territories
    while (this.facilityGroup.children.length > 0) {
      this.facilityGroup.remove(this.facilityGroup.children[0]);
    }
    const playerTiles = state.tiles.filter((t) => t.owner === 'player');
    const homeTile = playerTiles[0];
    if (homeTile) {
      const vis = this.tileVisuals.get(homeTile.id);
      if (vis) {
        const px = vis.group.position.x;
        const py = vis.baseY;
        const pz = vis.group.position.z;

        const mine = createFacilityLandmark('mine', state.facilities.mine, 0xfbbf24);
        mine.position.set(px - 0.45, py, pz + 0.32);
        this.facilityGroup.add(mine);

        const barracks = createFacilityLandmark('barracks', state.facilities.barracks, 0xf87171);
        barracks.position.set(px + 0.42, py, pz - 0.34);
        this.facilityGroup.add(barracks);

        const temple = createFacilityLandmark('temple', state.facilities.temple, 0xc084fc);
        temple.position.set(px, py, pz - 0.46);
        this.facilityGroup.add(temple);
      }
    }

    // Place 3D Hero Character (Mercenary Consultant) & Rival Commander on the continent map
    while (this.mapCharactersGroup.children.length > 0) {
      this.mapCharactersGroup.remove(this.mapCharactersGroup.children[0]);
    }
    this.mapHeroChar = null;
    this.mapRivalChar = null;

    const latestPlayerTile = [...playerTiles].sort((a, b) => b.capturedRound - a.capturedRound)[0];
    if (latestPlayerTile) {
      const vis = this.tileVisuals.get(latestPlayerTile.id);
      if (vis) {
        const hero = createMercenaryCharacter(playerColor, state.faction, 0.72);
        hero.position.set(vis.group.position.x + 0.08, vis.baseY + 0.02, vis.group.position.z + 0.36);
        hero.lookAt(0, vis.baseY + 0.02, 0);
        this.mapCharactersGroup.add(hero);
        this.mapHeroChar = hero;
      }
    }

    const rivalTiles = state.tiles.filter((t) => t.owner === 'rival');
    const latestRivalTile = [...rivalTiles].sort((a, b) => b.capturedRound - a.capturedRound)[0];
    if (latestRivalTile) {
      const vis = this.tileVisuals.get(latestRivalTile.id);
      if (vis) {
        const rival = createRivalCommanderCharacter(0.75);
        rival.position.set(vis.group.position.x - 0.08, vis.baseY + 0.02, vis.group.position.z + 0.34);
        rival.lookAt(0, vis.baseY + 0.02, 0);
        this.mapCharactersGroup.add(rival);
        this.mapRivalChar = rival;
      }
    }

    // Position selection ring
    if (this.selectedTileId !== null) {
      const sel = this.tileVisuals.get(this.selectedTileId);
      if (sel) {
        this.selectRing.position.set(sel.group.position.x, sel.baseY + 0.04, sel.group.position.z);
        this.selectRing.visible = true;
      }
    } else {
      this.selectRing.visible = false;
    }

    // Switch scene mode based on phase
    if (state.phase === 'combat' && this.mode !== 'combat') {
      this.startCombat(state);
    } else if (state.phase !== 'combat' && this.mode !== 'map') {
      this.mode = 'map';
      this.combatActive = false;
      this.mapGroup.visible = true;
      this.combatGroup.visible = false;
      this.applyFixedCamera('map');
    }
  }

  private buildCombatArena(): void {
    // Low-poly desert/warzone floor with rocks & boundary pillars
    const floor = new THREE.Mesh(
      new THREE.PlaneGeometry(24, 24),
      new THREE.MeshStandardMaterial({ color: 0x162033, flatShading: true, roughness: 0.92 })
    );
    floor.rotation.x = -Math.PI / 2;
    floor.receiveShadow = true;
    this.combatGroup.add(floor);

    const grid = new THREE.GridHelper(22, 22, 0x334155, 0x1e293b);
    grid.position.y = 0.01;
    this.combatGroup.add(grid);

    // Corner low-poly rock pillars for depth
    const pillarCoords = [
      [-10.5, -10.5],
      [10.5, -10.5],
      [-10.5, 10.5],
      [10.5, 10.5],
    ];
    for (const [x, z] of pillarCoords) {
      const rock = new THREE.Mesh(
        new THREE.ConeGeometry(0.9, 1.8, 5),
        new THREE.MeshStandardMaterial({ color: 0x334155, flatShading: true })
      );
      rock.position.set(x, 0.9, z);
      this.combatGroup.add(rock);
    }

    this.playerMesh = createMercenaryCharacter(FACTIONS[this.faction].colorInt, this.faction, 1.0);
    this.combatGroup.add(this.playerMesh);
  }

  private startCombat(state: GameState): void {
    this.mode = 'combat';
    this.mapGroup.visible = false;
    this.combatGroup.visible = true;
    this.combatActive = true;

    // Clear previous combat entities
    this.enemies.forEach((e) => this.combatGroup.remove(e.mesh));
    this.bullets.forEach((b) => this.combatGroup.remove(b.mesh));
    this.coins.forEach((c) => this.combatGroup.remove(c.mesh));
    this.shockwaves.forEach((s) => this.combatGroup.remove(s.mesh));
    this.droneMeshes.forEach((d) => this.combatGroup.remove(d));
    this.enemies = [];
    this.bullets = [];
    this.coins = [];
    this.shockwaves = [];
    this.droneMeshes = [];

    // Rebuild player character with current faction color & headgear
    this.combatGroup.remove(this.playerMesh);
    this.playerMesh = createMercenaryCharacter(FACTIONS[state.faction].colorInt, state.faction, 1.0);
    this.playerMesh.position.set(0, 0, 0);
    this.combatGroup.add(this.playerMesh);

    const mods = getCombatModifiers(state);
    this.combatMods = mods;
    this.combatTimeLeft = BALANCE_CONFIG_V1.combatDurationSec;
    this.combatMaxHp = mods.maxHp;
    this.combatHp = mods.maxHp;
    this.combatGold = 0;
    this.combatKills = 0;
    this.combatBossKills = 0;
    this.invulnTimer = 0;
    this.fireCooldown = 0.2;
    this.spawnCooldown = 0.4;
    this.bossSpawned3s = false;
    this.bossSpawned10s = false;
    this.hudEmitTimer = 0;

    for (let i = 0; i < mods.droneCount; i++) {
      const drone = createSupportDrone();
      this.combatGroup.add(drone);
      this.droneMeshes.push(drone);
    }

    this.applyFixedCamera('combat');
    this.emitCombatHud();
  }

  public triggerCombatSkill(skillId: string): void {
    if (!this.combatActive) return;

    if (skillId === 's_spark_nova') {
      // Expanding cyan/amber shockwave clearing nearby enemies
      const ring = new THREE.Mesh(
        new THREE.RingGeometry(0.6, 1.1, 24),
        new THREE.MeshBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.9, side: THREE.DoubleSide })
      );
      ring.rotation.x = -Math.PI / 2;
      ring.position.set(this.playerMesh.position.x, 0.2, this.playerMesh.position.z);
      this.combatGroup.add(ring);
      this.shockwaves.push({ mesh: ring, age: 0, maxAge: 0.45 });

      for (let i = this.enemies.length - 1; i >= 0; i--) {
        const e = this.enemies[i];
        if (e.mesh.position.distanceTo(this.playerMesh.position) < 7.5) {
          e.hp -= 5;
          if (e.hp <= 0) this.killEnemyAt(i);
        }
      }
    } else if (skillId === 's_coin_flare') {
      this.combatGold += 4;
      for (let i = this.coins.length - 1; i >= 0; i--) {
        this.combatGold += this.coins[i].value;
        this.combatGroup.remove(this.coins[i].mesh);
        this.coins.splice(i, 1);
      }
      this.emitCombatHud();
    }
  }

  private killEnemyAt(index: number): void {
    const e = this.enemies[index];
    if (!e) return;
    this.combatKills += 1;
    if (e.isBoss) this.combatBossKills += 1;

    const coin = new THREE.Mesh(
      new THREE.CylinderGeometry(0.24, 0.24, 0.1, 10),
      new THREE.MeshStandardMaterial({
        color: 0xfacc15,
        emissive: 0xd97706,
        emissiveIntensity: 0.55,
        flatShading: true,
      })
    );
    coin.position.set(e.mesh.position.x, 0.25, e.mesh.position.z);
    this.combatGroup.add(coin);
    this.coins.push({ mesh: coin, value: e.isBoss ? 4 : 1 });

    this.combatGroup.remove(e.mesh);
    this.enemies.splice(index, 1);
  }

  private spawnEnemy(isBoss: boolean): void {
    const angle = Math.random() * Math.PI * 2;
    const mesh = createEnemyCharacter(isBoss);
    mesh.position.set(Math.cos(angle) * 10.2, 0, Math.sin(angle) * 10.2);
    this.combatGroup.add(mesh);

    const bossHp = this.combatMods?.bossWeakened ? 4 : 7;
    this.enemies.push({
      mesh,
      hp: isBoss ? bossHp : 2,
      speed: isBoss ? 1.65 : 2.7,
      isBoss,
    });
  }

  private emitCombatHud(): void {
    this.callbacks.onCombatHud?.({
      timeLeft: Math.max(0, this.combatTimeLeft),
      hp: Math.max(0, Math.ceil(this.combatHp)),
      maxHp: this.combatMaxHp,
      goldEarned: this.combatGold,
      enemiesDefeated: this.combatKills,
      bossesDefeated: this.combatBossKills,
    });
  }

  private updateCombat(dt: number): void {
    if (!this.combatActive || !this.combatMods) return;
    const mods = this.combatMods;

    this.combatTimeLeft -= dt;
    this.invulnTimer = Math.max(0, this.invulnTimer - dt);

    const elapsedCombat = BALANCE_CONFIG_V1.combatDurationSec - this.combatTimeLeft;
    if (!this.bossSpawned3s && elapsedCombat >= 3) {
      this.bossSpawned3s = true;
      this.spawnEnemy(true);
    }
    if (!this.bossSpawned10s && elapsedCombat >= 10) {
      this.bossSpawned10s = true;
      this.spawnEnemy(true);
    }

    // Player movement
    let dx = 0;
    let dz = 0;
    if (this.keys.has('KeyW') || this.keys.has('ArrowUp')) dz -= 1;
    if (this.keys.has('KeyS') || this.keys.has('ArrowDown')) dz += 1;
    if (this.keys.has('KeyA') || this.keys.has('ArrowLeft')) dx -= 1;
    if (this.keys.has('KeyD') || this.keys.has('ArrowRight')) dx += 1;

    const isMoving = dx !== 0 || dz !== 0;
    if (isMoving) {
      const len = Math.hypot(dx, dz);
      this.playerMesh.position.x = THREE.MathUtils.clamp(
        this.playerMesh.position.x + (dx / len) * mods.moveSpeed * dt,
        -10,
        10
      );
      this.playerMesh.position.z = THREE.MathUtils.clamp(
        this.playerMesh.position.z + (dz / len) * mods.moveSpeed * dt,
        -10,
        10
      );
      this.playerMesh.rotation.y = Math.atan2(dx, dz);
    }

    // Character walk & cape animation
    const legL = this.playerMesh.getObjectByName('legL');
    const legR = this.playerMesh.getObjectByName('legR');
    const cape = this.playerMesh.getObjectByName('cape');
    const swing = isMoving ? Math.sin(this.elapsed * 14) * 0.55 : 0;
    if (legL) legL.rotation.x = swing;
    if (legR) legR.rotation.x = -swing;
    if (cape) cape.rotation.x = 0.22 + (isMoving ? 0.28 + Math.sin(this.elapsed * 10) * 0.1 : Math.sin(this.elapsed * 3) * 0.05);

    // Support drones
    this.droneMeshes.forEach((drone, idx) => {
      const angle = this.elapsed * 2.8 + (idx * Math.PI * 2) / Math.max(1, this.droneMeshes.length);
      drone.position.set(
        this.playerMesh.position.x + Math.cos(angle) * 1.45,
        0.95,
        this.playerMesh.position.z + Math.sin(angle) * 1.45
      );
      drone.rotation.y += dt * 3;
    });

    // Spawn regular enemies
    this.spawnCooldown -= dt;
    if (this.spawnCooldown <= 0 && this.enemies.length < 18) {
      this.spawnCooldown = 0.68;
      this.spawnEnemy(false);
    }

    // Auto-fire at nearest enemy
    this.fireCooldown -= dt;
    if (this.fireCooldown <= 0 && this.enemies.length > 0) {
      this.fireCooldown = mods.fireInterval;
      let nearest = this.enemies[0];
      let bestDist = Infinity;
      for (const e of this.enemies) {
        const d = e.mesh.position.distanceToSquared(this.playerMesh.position);
        if (d < bestDist) {
          bestDist = d;
          nearest = e;
        }
      }
      const dir = new THREE.Vector3()
        .subVectors(nearest.mesh.position, this.playerMesh.position)
        .setY(0)
        .normalize();
      const bullet = new THREE.Mesh(
        new THREE.SphereGeometry(0.16, 8, 8),
        new THREE.MeshBasicMaterial({ color: FACTIONS[this.faction].colorInt })
      );
      bullet.position.set(this.playerMesh.position.x, 0.55, this.playerMesh.position.z);
      this.combatGroup.add(bullet);
      this.bullets.push({ mesh: bullet, vx: dir.x * 18, vz: dir.z * 18, life: 1.2, damage: mods.damage });
    }

    // Bullets
    for (let i = this.bullets.length - 1; i >= 0; i--) {
      const b = this.bullets[i];
      b.mesh.position.x += b.vx * dt;
      b.mesh.position.z += b.vz * dt;
      b.life -= dt;

      let hit = false;
      for (let j = this.enemies.length - 1; j >= 0; j--) {
        const e = this.enemies[j];
        if (b.mesh.position.distanceTo(e.mesh.position) < (e.isBoss ? 1.1 : 0.65)) {
          e.hp -= b.damage;
          hit = true;
          if (e.hp <= 0) this.killEnemyAt(j);
          break;
        }
      }
      if (hit || b.life <= 0) {
        this.combatGroup.remove(b.mesh);
        this.bullets.splice(i, 1);
      }
    }

    // Enemies move, face player, animate walk/crystal & contact damage
    for (const e of this.enemies) {
      const dir = new THREE.Vector3()
        .subVectors(this.playerMesh.position, e.mesh.position)
        .setY(0)
        .normalize();
      e.mesh.position.x += dir.x * e.speed * dt;
      e.mesh.position.z += dir.z * e.speed * dt;
      e.mesh.rotation.y = Math.atan2(dir.x, dir.z);

      if (e.isBoss) {
        const crystal = e.mesh.getObjectByName('bossCrystal');
        if (crystal) crystal.rotation.y += dt * 3;
      } else {
        const eLegL = e.mesh.getObjectByName('legL');
        const eLegR = e.mesh.getObjectByName('legR');
        const eSwing = Math.sin(this.elapsed * 11 + e.mesh.id) * 0.5;
        if (eLegL) eLegL.rotation.x = eSwing;
        if (eLegR) eLegR.rotation.x = -eSwing;
      }

      if (this.invulnTimer <= 0 && e.mesh.position.distanceTo(this.playerMesh.position) < (e.isBoss ? 1.05 : 0.72)) {
        this.combatHp -= e.isBoss ? 24 : 14;
        this.invulnTimer = 0.55;
      }
    }

    // Coins
    for (let i = this.coins.length - 1; i >= 0; i--) {
      const c = this.coins[i];
      c.mesh.rotation.y += dt * 4.5;
      const dist = c.mesh.position.distanceTo(this.playerMesh.position);
      if (dist < mods.magnetRange) {
        const pull = new THREE.Vector3()
          .subVectors(this.playerMesh.position, c.mesh.position)
          .setY(0)
          .normalize();
        c.mesh.position.x += pull.x * 11 * dt;
        c.mesh.position.z += pull.z * 11 * dt;
      }
      if (dist < 0.8) {
        this.combatGold += c.value;
        this.combatGroup.remove(c.mesh);
        this.coins.splice(i, 1);
      }
    }

    // Shockwaves
    for (let i = this.shockwaves.length - 1; i >= 0; i--) {
      const s = this.shockwaves[i];
      s.age += dt;
      const t = s.age / s.maxAge;
      s.mesh.scale.setScalar(1 + t * 8);
      (s.mesh.material as THREE.MeshBasicMaterial).opacity = Math.max(0, 1 - t);
      if (s.age >= s.maxAge) {
        this.combatGroup.remove(s.mesh);
        this.shockwaves.splice(i, 1);
      }
    }

    this.hudEmitTimer += dt;
    if (this.hudEmitTimer >= 0.1) {
      this.hudEmitTimer = 0;
      this.emitCombatHud();
    }

    // Check finish (survived 18s or defeated at 0 HP)
    if (this.combatTimeLeft <= 0 || this.combatHp <= 0) {
      const survived = this.combatHp > 0;
      if (survived) {
        // Auto-collect remaining coins on survival (v1.0 GDD rule!)
        for (const c of this.coins) this.combatGold += c.value;
      }
      this.combatActive = false;
      this.callbacks.onCombatFinish?.({
        survived,
        goldEarned: this.combatGold,
        enemiesDefeated: this.combatKills,
        bossesDefeated: this.combatBossKills,
      });
    }
  }

  private loop = (now: number): void => {
    this.rafId = requestAnimationFrame(this.loop);
    const dt = Math.min((now - this.lastTime) / 1000, 0.05);
    this.lastTime = now;
    this.elapsed += dt;

    if (this.mode === 'map') {
      // Tile hover lift & capture pop animations (camera stays rock-solid fixed)
      for (const [id, vis] of this.tileVisuals.entries()) {
        if (vis.popTimer > 0) {
          vis.popTimer = Math.max(0, vis.popTimer - dt);
          const bounce = Math.sin((vis.popTimer / 0.45) * Math.PI) * 0.38;
          vis.group.position.y = bounce;
        } else {
          const targetY = id === this.hoveredTileId ? 0.12 : 0;
          vis.group.position.y = THREE.MathUtils.lerp(vis.group.position.y, targetY, 0.18);
        }

        const crystal = vis.propsGroup.getObjectByName('floatingCrystal');
        if (crystal) {
          crystal.rotation.y += dt * 1.8;
          crystal.position.y = 1.65 + Math.sin(this.elapsed * 3) * 0.1;
        }
      }

      // Subtle idle breathing for characters on the 3D continent map
      if (this.mapHeroChar) {
        const upper = this.mapHeroChar.getObjectByName('upperBody');
        if (upper) upper.position.y = 0.38 + Math.sin(this.elapsed * 3.2) * 0.025;
      }
      if (this.mapRivalChar) {
        this.mapRivalChar.scale.y = 0.75 * (1 + Math.sin(this.elapsed * 2.8) * 0.02);
      }
    } else {
      this.updateCombat(dt);
    }

    this.renderer.render(this.scene, this.camera);
  };

  private raycastTile(clientX: number, clientY: number): number | null {
    const rect = this.renderer.domElement.getBoundingClientRect();
    this.pointer.x = ((clientX - rect.left) / rect.width) * 2 - 1;
    this.pointer.y = -((clientY - rect.top) / rect.height) * 2 + 1;
    this.raycaster.setFromCamera(this.pointer, this.camera);
    const hits = this.raycaster.intersectObjects(this.pickableMeshes);
    if (hits.length > 0) {
      const tileId = hits[0].object.userData.tileId as number | undefined;
      return typeof tileId === 'number' ? tileId : null;
    }
    return null;
  }

  private handlePointerDown = (e: PointerEvent): void => {
    if (this.mode !== 'map') return;
    const tileId = this.raycastTile(e.clientX, e.clientY);
    if (tileId !== null) {
      this.callbacks.onTileSelect?.(tileId);
    }
  };

  private handlePointerMove = (e: PointerEvent): void => {
    if (this.mode !== 'map') return;
    const tileId = this.raycastTile(e.clientX, e.clientY);
    this.hoveredTileId = tileId;
    if (tileId !== null) {
      const vis = this.tileVisuals.get(tileId);
      if (vis) {
        this.hoverRing.position.set(vis.group.position.x, vis.baseY + 0.05, vis.group.position.z);
        this.hoverRing.visible = true;
        this.renderer.domElement.style.cursor = 'pointer';
        return;
      }
    }
    this.hoverRing.visible = false;
    this.renderer.domElement.style.cursor = 'default';
  };

  private handleResize = (): void => {
    const w = Math.max(this.container.clientWidth, 1);
    const h = Math.max(this.container.clientHeight, 1);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
  };

  private handleKeyDown = (e: KeyboardEvent): void => {
    this.keys.add(e.code);
  };

  private handleKeyUp = (e: KeyboardEvent): void => {
    this.keys.delete(e.code);
  };

  public dispose(): void {
    if (this.rafId !== null) cancelAnimationFrame(this.rafId);
    window.removeEventListener('resize', this.handleResize);
    window.removeEventListener('keydown', this.handleKeyDown);
    window.removeEventListener('keyup', this.handleKeyUp);
    this.renderer.domElement.removeEventListener('pointerdown', this.handlePointerDown);
    window.removeEventListener('pointermove', this.handlePointerMove);
    this.renderer.dispose();
    this.renderer.domElement.remove();
  }
}
