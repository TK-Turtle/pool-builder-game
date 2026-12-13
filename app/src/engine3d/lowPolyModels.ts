import * as THREE from 'three';
import type { FactionId } from '../core/balanceConfig';
import type { TerrainFeature } from '../core/gameState';
import type { FacilityKind, TileOwner } from '../core/worldState';

function flatMat(
  color: number,
  options?: { emissive?: number; emissiveIntensity?: number; metalness?: number; roughness?: number }
) {
  return new THREE.MeshStandardMaterial({
    color,
    flatShading: true,
    roughness: options?.roughness ?? 0.72,
    metalness: options?.metalness ?? 0.12,
    emissive: options?.emissive ?? 0x000000,
    emissiveIntensity: options?.emissiveIntensity ?? 0,
  });
}

function createPineTree(scale = 1): THREE.Group {
  const g = new THREE.Group();
  const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.05, 0.16, 5), flatMat(0x5c3a21));
  trunk.position.y = 0.08;
  g.add(trunk);

  const foliageColors = [0x15803d, 0x166534, 0x22c55e];
  for (let i = 0; i < 3; i++) {
    const cone = new THREE.Mesh(
      new THREE.ConeGeometry(0.16 - i * 0.035, 0.22 - i * 0.02, 6),
      flatMat(foliageColors[i])
    );
    cone.position.y = 0.21 + i * 0.12;
    cone.castShadow = true;
    g.add(cone);
  }
  g.scale.setScalar(scale);
  return g;
}

function createFlagBanner(color: number, height = 0.75): THREE.Group {
  const g = new THREE.Group();
  const pole = new THREE.Mesh(
    new THREE.CylinderGeometry(0.018, 0.02, height, 5),
    flatMat(0xd4d4d8, { metalness: 0.5 })
  );
  pole.position.y = height / 2;
  g.add(pole);

  const flag = new THREE.Mesh(
    new THREE.BoxGeometry(0.26, 0.15, 0.025),
    flatMat(color, { emissive: color, emissiveIntensity: 0.35 })
  );
  flag.position.set(0.14, height - 0.1, 0);
  g.add(flag);
  return g;
}

export function createTerrainProps(
  terrain: TerrainFeature,
  owner: TileOwner,
  ownerColor: number,
  seed: number
): THREE.Group {
  const group = new THREE.Group();
  const roofColor = owner === 'neutral' ? 0x64748b : ownerColor;

  if (terrain === 'mountain') {
    const peak1 = new THREE.Mesh(new THREE.ConeGeometry(0.42, 0.85, 6), flatMat(0x64748b, { roughness: 0.85 }));
    peak1.position.set(-0.1, 0.42, -0.05);
    peak1.rotation.y = seed;
    peak1.castShadow = true;
    group.add(peak1);

    const snow1 = new THREE.Mesh(new THREE.ConeGeometry(0.17, 0.34, 6), flatMat(0xf1f5f9, { roughness: 0.5 }));
    snow1.position.set(-0.1, 0.7, -0.05);
    snow1.rotation.y = seed;
    group.add(snow1);

    const peak2 = new THREE.Mesh(new THREE.ConeGeometry(0.3, 0.58, 5), flatMat(0x475569));
    peak2.position.set(0.28, 0.29, 0.18);
    peak2.castShadow = true;
    group.add(peak2);

    const snow2 = new THREE.Mesh(new THREE.ConeGeometry(0.12, 0.22, 5), flatMat(0xe2e8f0));
    snow2.position.set(0.28, 0.49, 0.18);
    group.add(snow2);

    const t1 = createPineTree(0.75);
    t1.position.set(-0.38, 0, 0.3);
    group.add(t1);
  } else if (terrain === 'mine') {
    const hill = new THREE.Mesh(new THREE.DodecahedronGeometry(0.38, 0), flatMat(0x57534e));
    hill.scale.set(1.15, 0.78, 1.0);
    hill.position.set(-0.12, 0.22, -0.1);
    hill.castShadow = true;
    group.add(hill);

    const tunnel = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.22, 0.12), flatMat(0x0f172a));
    tunnel.position.set(0.05, 0.11, 0.22);
    group.add(tunnel);

    const frameTop = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.05, 0.14), flatMat(0x92400e));
    frameTop.position.set(0.05, 0.23, 0.23);
    group.add(frameTop);

    const goldMat = flatMat(0xfacc15, { emissive: 0xd97706, emissiveIntensity: 0.55, metalness: 0.45 });
    const crystalCoords = [
      [-0.36, 0.12, 0.22],
      [0.34, 0.14, -0.12],
      [0.24, 0.09, 0.32],
    ];
    for (const [x, y, z] of crystalCoords) {
      const crystal = new THREE.Mesh(new THREE.OctahedronGeometry(0.11, 0), goldMat);
      crystal.position.set(x, y, z);
      crystal.rotation.set(0.4, x * 4, 0.2);
      group.add(crystal);
    }

    const derrick = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.05, 0.48, 4), flatMat(0xb45309));
    derrick.position.set(0.32, 0.24, -0.22);
    group.add(derrick);
    const arm = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.04, 0.04), flatMat(0xd97706));
    arm.position.set(0.2, 0.44, -0.22);
    group.add(arm);
  } else if (terrain === 'forest') {
    const positions = [
      [-0.36, -0.24, 0.95],
      [0.34, -0.22, 0.85],
      [-0.28, 0.3, 0.8],
      [0.32, 0.28, 1.0],
      [0.02, -0.4, 0.78],
    ];
    for (const [x, z, sc] of positions) {
      const tree = createPineTree(sc);
      tree.position.set(x, 0, z);
      group.add(tree);
    }

    const base = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.34, 0.22), flatMat(0x78716c));
    base.position.set(0, 0.17, 0.02);
    base.castShadow = true;
    group.add(base);
    const roof = new THREE.Mesh(new THREE.ConeGeometry(0.2, 0.18, 4), flatMat(roofColor));
    roof.position.set(0, 0.42, 0.02);
    roof.rotation.y = Math.PI / 4;
    group.add(roof);
  } else if (terrain === 'city') {
    const wallRing = new THREE.Mesh(
      new THREE.CylinderGeometry(0.68, 0.72, 0.16, 6, 1, true),
      flatMat(0x94a3b8)
    );
    wallRing.position.y = 0.08;
    group.add(wallRing);

    const buildings = [
      { x: 0, z: 0, w: 0.28, h: 0.56, d: 0.28 },
      { x: -0.32, z: -0.14, w: 0.22, h: 0.34, d: 0.22 },
      { x: 0.32, z: -0.1, w: 0.24, h: 0.38, d: 0.22 },
      { x: -0.22, z: 0.26, w: 0.22, h: 0.28, d: 0.2 },
      { x: 0.24, z: 0.26, w: 0.2, h: 0.3, d: 0.24 },
    ];

    for (const b of buildings) {
      const body = new THREE.Mesh(new THREE.BoxGeometry(b.w, b.h, b.d), flatMat(0xe2e8f0));
      body.position.set(b.x, b.h / 2, b.z);
      body.castShadow = true;
      group.add(body);

      const win = new THREE.Mesh(
        new THREE.BoxGeometry(b.w + 0.015, 0.06, b.d + 0.015),
        flatMat(0xfef08a, { emissive: 0xf59e0b, emissiveIntensity: 0.7 })
      );
      win.position.set(b.x, b.h * 0.62, b.z);
      group.add(win);

      const roof = new THREE.Mesh(new THREE.ConeGeometry(Math.max(b.w, b.d) * 0.8, 0.22, 4), flatMat(roofColor));
      roof.position.set(b.x, b.h + 0.11, b.z);
      roof.rotation.y = Math.PI / 4;
      group.add(roof);
    }
  } else if (terrain === 'citadel') {
    const plinth = new THREE.Mesh(new THREE.CylinderGeometry(0.74, 0.82, 0.22, 6), flatMat(0x64748b));
    plinth.position.y = 0.11;
    group.add(plinth);

    const keep = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.82, 0.46), flatMat(0xf1f5f9));
    keep.position.y = 0.22 + 0.41;
    keep.castShadow = true;
    group.add(keep);

    const keepRoof = new THREE.Mesh(
      new THREE.ConeGeometry(0.38, 0.36, 4),
      flatMat(roofColor, { emissive: roofColor, emissiveIntensity: 0.22 })
    );
    keepRoof.position.y = 0.22 + 0.82 + 0.18;
    keepRoof.rotation.y = Math.PI / 4;
    group.add(keepRoof);

    const corners = [
      [-0.42, -0.42],
      [0.42, -0.42],
      [-0.42, 0.42],
      [0.42, 0.42],
    ];
    for (const [cx, cz] of corners) {
      const tower = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.13, 0.56, 6), flatMat(0xcbd5e1));
      tower.position.set(cx, 0.22 + 0.28, cz);
      tower.castShadow = true;
      group.add(tower);

      const cap = new THREE.Mesh(new THREE.ConeGeometry(0.14, 0.18, 6), flatMat(roofColor));
      cap.position.set(cx, 0.22 + 0.56 + 0.09, cz);
      group.add(cap);
    }

    const crystal = new THREE.Mesh(
      new THREE.OctahedronGeometry(0.18, 0),
      flatMat(0xc084fc, { emissive: 0xa855f7, emissiveIntensity: 0.8 })
    );
    crystal.position.y = 1.65;
    crystal.name = 'floatingCrystal';
    group.add(crystal);
  }

  if (owner !== 'neutral') {
    const flag = createFlagBanner(ownerColor, terrain === 'citadel' ? 1.5 : 0.82);
    flag.position.set(terrain === 'citadel' ? 0.46 : 0.42, 0, terrain === 'citadel' ? 0 : 0.34);
    group.add(flag);
  }

  return group;
}

export function createFacilityLandmark(kind: FacilityKind, level: number, accentColor: number): THREE.Group {
  const g = new THREE.Group();
  if (level <= 0) return g;

  const scale = 0.8 + level * 0.2;
  if (kind === 'mine') {
    const base = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.22, 0.32), flatMat(0x78350f));
    base.position.y = 0.11;
    g.add(base);
    const ore = new THREE.Mesh(
      new THREE.OctahedronGeometry(0.16, 0),
      flatMat(0xfacc15, { emissive: 0xeab308, emissiveIntensity: 0.65 })
    );
    ore.position.y = 0.32;
    g.add(ore);
  } else if (kind === 'barracks') {
    const fort = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.26 + level * 0.08, 0.34), flatMat(0x334155));
    fort.position.y = (0.26 + level * 0.08) / 2;
    g.add(fort);
    const roof = new THREE.Mesh(
      new THREE.BoxGeometry(0.38, 0.06, 0.38),
      flatMat(accentColor, { emissive: accentColor, emissiveIntensity: 0.3 })
    );
    roof.position.y = 0.26 + level * 0.08;
    g.add(roof);
  } else if (kind === 'temple') {
    for (let i = 0; i < 3; i++) {
      const step = new THREE.Mesh(
        new THREE.CylinderGeometry(0.22 - i * 0.05, 0.25 - i * 0.05, 0.09, 6),
        flatMat(0xe2e8f0)
      );
      step.position.y = 0.045 + i * 0.09;
      g.add(step);
    }
    const orb = new THREE.Mesh(
      new THREE.OctahedronGeometry(0.13, 0),
      flatMat(0xc084fc, { emissive: 0xa855f7, emissiveIntensity: 0.85 })
    );
    orb.position.y = 0.44;
    g.add(orb);
  }

  g.scale.setScalar(scale);
  return g;
}

/**
 * Low-poly articulated character: Protagonist (Mercenary Military Consultant)
 * Has head/visor, tactical scarf & cape, torso armor, pauldrons, articulated legs, and rifle.
 */
export function createMercenaryCharacter(factionColor: number, faction: FactionId, scale = 1): THREE.Group {
  const root = new THREE.Group();

  // Legs (named for walk animation)
  const legL = new THREE.Mesh(new THREE.BoxGeometry(0.17, 0.38, 0.18), flatMat(0x1e293b));
  legL.position.set(-0.13, 0.19, 0);
  legL.name = 'legL';
  legL.castShadow = true;

  const legR = new THREE.Mesh(new THREE.BoxGeometry(0.17, 0.38, 0.18), flatMat(0x1e293b));
  legR.position.set(0.13, 0.19, 0);
  legR.name = 'legR';
  legR.castShadow = true;
  root.add(legL, legR);

  // Upper body group (for breathing/bobbing)
  const upper = new THREE.Group();
  upper.position.y = 0.38;
  upper.name = 'upperBody';
  root.add(upper);

  // Armored coat / torso
  const torso = new THREE.Mesh(
    new THREE.BoxGeometry(0.46, 0.48, 0.3),
    flatMat(0x334155, { metalness: 0.25 })
  );
  torso.position.y = 0.24;
  torso.castShadow = true;
  upper.add(torso);

  // Faction-colored chest crest & sash
  const crest = new THREE.Mesh(
    new THREE.BoxGeometry(0.28, 0.24, 0.32),
    flatMat(factionColor, { emissive: factionColor, emissiveIntensity: 0.28 })
  );
  crest.position.set(0, 0.28, 0);
  upper.add(crest);

  // Flowing tactical cape on back
  const cape = new THREE.Mesh(
    new THREE.BoxGeometry(0.42, 0.52, 0.05),
    flatMat(factionColor, { emissive: factionColor, emissiveIntensity: 0.15 })
  );
  cape.position.set(0, 0.18, -0.19);
  cape.rotation.x = 0.22;
  cape.name = 'cape';
  upper.add(cape);

  // Shoulder pauldrons
  const pauldronL = new THREE.Mesh(new THREE.DodecahedronGeometry(0.14, 0), flatMat(factionColor));
  pauldronL.position.set(-0.31, 0.41, 0);
  const pauldronR = new THREE.Mesh(new THREE.DodecahedronGeometry(0.14, 0), flatMat(factionColor));
  pauldronR.position.set(0.31, 0.41, 0);
  upper.add(pauldronL, pauldronR);

  // Left arm + Right arm holding rifle
  const armL = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.34, 0.14), flatMat(0x475569));
  armL.position.set(-0.3, 0.22, 0.04);
  armL.rotation.x = -0.25;
  armL.name = 'armL';
  upper.add(armL);

  const armR = new THREE.Group();
  armR.position.set(0.3, 0.34, 0.04);
  armR.name = 'armR';
  const armRMesh = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.32, 0.14), flatMat(0x475569));
  armRMesh.position.set(0, -0.1, 0.08);
  armRMesh.rotation.x = -Math.PI / 3;
  armR.add(armRMesh);

  // Sleek low-poly pulse rifle
  const rifleBody = new THREE.Mesh(
    new THREE.BoxGeometry(0.1, 0.12, 0.58),
    flatMat(0x94a3b8, { metalness: 0.55 })
  );
  rifleBody.position.set(0.02, -0.14, 0.36);
  const rifleCore = new THREE.Mesh(
    new THREE.BoxGeometry(0.11, 0.05, 0.22),
    flatMat(0x38bdf8, { emissive: 0x38bdf8, emissiveIntensity: 0.9 })
  );
  rifleCore.position.set(0.02, -0.12, 0.44);
  armR.add(rifleBody, rifleCore);
  upper.add(armR);

  // Head + Tactical Helmet + Glowing Visor
  const head = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.3, 0.3), flatMat(0xf1f5f9));
  head.position.y = 0.65;
  head.castShadow = true;
  upper.add(head);

  const visor = new THREE.Mesh(
    new THREE.BoxGeometry(0.28, 0.09, 0.06),
    flatMat(0x38bdf8, { emissive: 0x38bdf8, emissiveIntensity: 0.95 })
  );
  visor.position.set(0, 0.66, 0.15);
  upper.add(visor);

  // Faction headgear ornament (Crown / Horns / Tech Halo)
  if (faction === 'wealth') {
    const crown = new THREE.Mesh(
      new THREE.CylinderGeometry(0.19, 0.16, 0.1, 6),
      flatMat(0xfacc15, { emissive: 0xd97706, emissiveIntensity: 0.5, metalness: 0.6 })
    );
    crown.position.y = 0.84;
    upper.add(crown);
  } else if (faction === 'war') {
    const hornL = new THREE.Mesh(new THREE.ConeGeometry(0.055, 0.22, 4), flatMat(0xfca5a5));
    hornL.position.set(-0.14, 0.85, 0.04);
    hornL.rotation.z = 0.35;
    const hornR = new THREE.Mesh(new THREE.ConeGeometry(0.055, 0.22, 4), flatMat(0xfca5a5));
    hornR.position.set(0.14, 0.85, 0.04);
    hornR.rotation.z = -0.35;
    upper.add(hornL, hornR);
  } else {
    const halo = new THREE.Mesh(
      new THREE.TorusGeometry(0.22, 0.025, 5, 8),
      flatMat(0x38bdf8, { emissive: 0x38bdf8, emissiveIntensity: 0.9 })
    );
    halo.rotation.x = Math.PI / 2;
    halo.position.set(0, 0.88, -0.02);
    upper.add(halo);
  }

  root.scale.setScalar(scale);
  return root;
}

/**
 * Low-poly Rival Nation Commander (stands on rival territory on the 3D map)
 */
export function createRivalCommanderCharacter(scale = 1): THREE.Group {
  const root = new THREE.Group();

  const legL = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.38, 0.18), flatMat(0x18181b));
  legL.position.set(-0.14, 0.19, 0);
  const legR = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.38, 0.18), flatMat(0x18181b));
  legR.position.set(0.14, 0.19, 0);
  root.add(legL, legR);

  const torso = new THREE.Mesh(
    new THREE.BoxGeometry(0.52, 0.52, 0.34),
    flatMat(0x9f1239, { emissive: 0x4c0519, emissiveIntensity: 0.35 })
  );
  torso.position.y = 0.64;
  torso.castShadow = true;
  root.add(torso);

  const cape = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.58, 0.05), flatMat(0xe11d48));
  cape.position.set(0, 0.56, -0.2);
  cape.rotation.x = 0.2;
  root.add(cape);

  const head = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.32, 0.32), flatMat(0x27272a));
  head.position.y = 1.06;
  root.add(head);

  const eye = new THREE.Mesh(
    new THREE.BoxGeometry(0.28, 0.08, 0.06),
    flatMat(0xfb7185, { emissive: 0xf43f5e, emissiveIntensity: 1.0 })
  );
  eye.position.set(0, 1.07, 0.16);
  root.add(eye);

  // Crimson command halberd / greatsword
  const blade = new THREE.Mesh(
    new THREE.BoxGeometry(0.08, 0.85, 0.14),
    flatMat(0xfda4af, { emissive: 0xe11d48, emissiveIntensity: 0.45, metalness: 0.6 })
  );
  blade.position.set(0.36, 0.86, 0.14);
  blade.rotation.z = -0.15;
  root.add(blade);

  root.scale.setScalar(scale);
  return root;
}

/**
 * Low-poly Combat Enemy Character:
 * - Regular: Articulated Rival Trooper (humanoid soldier with crimson visor & rifle)
 * - Boss: Armored Golden Resource Carrier with escort turret & spinning crystal
 */
export function createEnemyCharacter(isBoss: boolean): THREE.Group {
  const g = new THREE.Group();

  if (isBoss) {
    // Heavy Golden Resource Carrier Mech / Convoy
    const chassis = new THREE.Mesh(
      new THREE.BoxGeometry(1.25, 0.55, 1.45),
      flatMat(0xb45309, { emissive: 0x78350f, emissiveIntensity: 0.35, metalness: 0.45 })
    );
    chassis.position.y = 0.35;
    chassis.castShadow = true;
    g.add(chassis);

    const armorTop = new THREE.Mesh(
      new THREE.BoxGeometry(0.92, 0.36, 0.95),
      flatMat(0xf59e0b, { emissive: 0xd97706, emissiveIntensity: 0.3 })
    );
    armorTop.position.y = 0.78;
    g.add(armorTop);

    const crystal = new THREE.Mesh(
      new THREE.OctahedronGeometry(0.4, 0),
      flatMat(0xfef08a, { emissive: 0xfacc15, emissiveIntensity: 0.95 })
    );
    crystal.position.y = 1.32;
    crystal.name = 'bossCrystal';
    g.add(crystal);
    return g;
  }

  // Low-poly Rival Trooper (Humanoid!)
  const legL = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.32, 0.14), flatMat(0x27272a));
  legL.position.set(-0.11, 0.16, 0);
  legL.name = 'legL';
  const legR = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.32, 0.14), flatMat(0x27272a));
  legR.position.set(0.11, 0.16, 0);
  legR.name = 'legR';
  g.add(legL, legR);

  const torso = new THREE.Mesh(
    new THREE.BoxGeometry(0.4, 0.42, 0.26),
    flatMat(0xe11d48, { emissive: 0x881337, emissiveIntensity: 0.3 })
  );
  torso.position.y = 0.52;
  torso.castShadow = true;
  g.add(torso);

  const head = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.26, 0.28), flatMat(0x3f3f46));
  head.position.y = 0.86;
  g.add(head);

  const visor = new THREE.Mesh(
    new THREE.BoxGeometry(0.24, 0.08, 0.05),
    flatMat(0xfda4af, { emissive: 0xf43f5e, emissiveIntensity: 0.95 })
  );
  visor.position.set(0, 0.87, 0.14);
  g.add(visor);

  const gun = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.08, 0.42), flatMat(0x71717a));
  gun.position.set(0.25, 0.54, 0.22);
  g.add(gun);

  return g;
}

/**
 * Low-poly Hover Support Drone with twin rotors
 */
export function createSupportDrone(): THREE.Group {
  const g = new THREE.Group();
  const core = new THREE.Mesh(
    new THREE.OctahedronGeometry(0.2, 0),
    flatMat(0x38bdf8, { emissive: 0x0284c7, emissiveIntensity: 0.75 })
  );
  g.add(core);

  const wing = new THREE.Mesh(new THREE.BoxGeometry(0.54, 0.05, 0.12), flatMat(0xe2e8f0));
  g.add(wing);

  return g;
}
