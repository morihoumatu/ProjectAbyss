import {
  Axis,
  Color3,
  Color4,
  Engine,
  HemisphericLight,
  Matrix,
  Mesh,
  MeshBuilder,
  Scene,
  StandardMaterial,
  Texture,
  UniversalCamera,
  Vector3,
} from "@babylonjs/core";
import { Enemy, type EnemyRuntime } from "./enemy";
import { generateDungeonLayout, getRoomColor, hasAdjacentFloor } from "./dungeon";
import { AStarPathCache } from "./pathfinding";
import {
  CELL_SIZE,
  FLOOR_COUNT,
  MAP_HEIGHT,
  MAP_WIDTH,
  THEMES,
  WALL_HEIGHT,
  type BehaviorWindow,
  type DungeonLayout,
  type FloatingText,
  type Interactable,
  type PassiveReward,
  type PlayerStats,
  type Projectile,
  type Room,
  type WeaponType,
} from "./types";
import { clamp, lerp, randomFloat, randomInt } from "./utils";
import { GameAudio } from "./audio";
import { assetUrl } from "./assets";
import { WEAPON_PROFILES, getWeaponByDigit } from "./weapons";

interface PlayerProjectile {
  mesh: Mesh;
  velocity: Vector3;
  damage: number;
  ttl: number;
  radius: number;
  color: Color3;
}

export class Game implements EnemyRuntime {
  public readonly engine: Engine;
  public readonly scene: Scene;
  public readonly camera: UniversalCamera;
  public elapsedTime = 0;

  private readonly canvas: HTMLCanvasElement;
  private readonly minimap: HTMLCanvasElement;
  private readonly minimapCtx: CanvasRenderingContext2D;
  private readonly crosshair: HTMLDivElement;
  private readonly hitMarker: HTMLDivElement;
  private readonly prompt: HTMLDivElement;
  private readonly statusOverlay: HTMLDivElement;
  private readonly floorInfo: HTMLParagraphElement;
  private readonly roomInfo: HTMLParagraphElement;
  private readonly weaponInfo: HTMLParagraphElement;
  private readonly cooldowns: HTMLParagraphElement;
  private readonly hpFill: HTMLDivElement;
  private readonly staminaFill: HTMLDivElement;
  private readonly hpLabel: HTMLParagraphElement;
  private readonly staminaLabel: HTMLParagraphElement;
  private readonly aiLogList: HTMLUListElement;
  private readonly buffList: HTMLUListElement;
  private readonly damageLayer: HTMLDivElement;

  private readonly keys = new Set<string>();
  private layout: DungeonLayout | null = null;
  private floor = 1;
  private currentTheme = THEMES[0];
  private currentRoom: Room | null = null;
  private exploredCells = new Set<string>();

  private worldMeshes: Array<{ dispose: (doNotRecurse?: boolean, disposeMaterialAndTextures?: boolean) => void }> = [];
  private interactables: Interactable[] = [];
  private projectiles: Projectile[] = [];
  private playerProjectiles: PlayerProjectile[] = [];
  private floatingTexts: FloatingText[] = [];
  private enemies: Enemy[] = [];
  private nextInteractableId = 0;
  private gameEnded = false;
  private portalUnlocked = false;

  public player: PlayerStats = this.createBasePlayer();
  private behavior: BehaviorWindow = {
    distanceSum: 0,
    distanceSamples: 0,
    attackCount: 0,
    rangedActionCount: 0,
    dodgeCount: 0,
  };

  private aiLog: string[] = [];
  private buffs: string[] = [];
  private lastBehaviorTick = 0;
  private lastDistanceSample = 0;
  private attackFeedbackUntil = -999;
  private hitFeedbackUntil = -999;
  private blockedFeedbackUntil = -999;
  private killHitFeedbackUntil = -999;

  private readonly floorMaterial: StandardMaterial;
  private readonly wallMaterial: StandardMaterial;
  private readonly wallAltMaterial: StandardMaterial;
  private readonly chestMaterial: StandardMaterial;
  private readonly audio = new GameAudio();
  private readonly pathCache = new AStarPathCache();

  public constructor() {
    this.canvas = getRequiredElement<HTMLCanvasElement>("#renderCanvas");
    this.minimap = getRequiredElement<HTMLCanvasElement>("#minimap");
    this.minimapCtx = getRequiredContext(this.minimap);
    this.crosshair = getRequiredElement<HTMLDivElement>("#crosshair");
    this.hitMarker = getRequiredElement<HTMLDivElement>("#hitMarker");
    this.prompt = getRequiredElement<HTMLDivElement>("#prompt");
    this.statusOverlay = getRequiredElement<HTMLDivElement>("#statusOverlay");
    this.floorInfo = getRequiredElement<HTMLParagraphElement>("#floorInfo");
    this.roomInfo = getRequiredElement<HTMLParagraphElement>("#roomInfo");
    this.weaponInfo = getRequiredElement<HTMLParagraphElement>("#weaponInfo");
    this.cooldowns = getRequiredElement<HTMLParagraphElement>("#cooldowns");
    this.hpFill = getRequiredElement<HTMLDivElement>("#hpFill");
    this.staminaFill = getRequiredElement<HTMLDivElement>("#staminaFill");
    this.hpLabel = getRequiredElement<HTMLParagraphElement>("#hpLabel");
    this.staminaLabel = getRequiredElement<HTMLParagraphElement>("#staminaLabel");
    this.aiLogList = getRequiredElement<HTMLUListElement>("#aiLog");
    this.buffList = getRequiredElement<HTMLUListElement>("#buffList");
    this.damageLayer = getRequiredElement<HTMLDivElement>("#damageLayer");

    this.engine = new Engine(this.canvas, true);
    this.scene = new Scene(this.engine);
    this.scene.clearColor = new Color4(0.03, 0.04, 0.08, 1);
    this.scene.collisionsEnabled = true;

    this.camera = new UniversalCamera("playerCamera", new Vector3(0, 1.75, 0), this.scene);
    this.camera.attachControl(this.canvas, true);
    this.camera.keysUp = [87];
    this.camera.keysDown = [83];
    this.camera.keysLeft = [65];
    this.camera.keysRight = [68];
    this.camera.speed = 1;
    this.camera.angularSensibility = 2800;
    this.camera.inertia = 0.2;
    this.camera.minZ = 0.05;
    this.camera.checkCollisions = true;
    this.camera.applyGravity = false;
    this.camera.ellipsoid = new Vector3(0.45, 0.9, 0.45);

    const hemi = new HemisphericLight("hemi", new Vector3(0.3, 1, 0.2), this.scene);
    hemi.intensity = 1.05;
    hemi.groundColor = new Color3(0.18, 0.21, 0.24);

    this.floorMaterial = new StandardMaterial("floor_mat", this.scene);
    this.floorMaterial.diffuseTexture = new Texture(assetUrl("assets/textures/floor_diff.jpg"), this.scene);
    this.floorMaterial.specularColor = Color3.Black();
    if (this.floorMaterial.diffuseTexture instanceof Texture) {
      this.floorMaterial.diffuseTexture.uScale = 0.4;
      this.floorMaterial.diffuseTexture.vScale = 0.4;
    }

    this.wallMaterial = new StandardMaterial("wall_mat", this.scene);
    this.wallMaterial.diffuseTexture = new Texture(assetUrl("assets/textures/wall_diff.jpg"), this.scene);
    this.wallMaterial.specularColor = new Color3(0.03, 0.03, 0.03);
    if (this.wallMaterial.diffuseTexture instanceof Texture) {
      this.wallMaterial.diffuseTexture.uScale = 0.22;
      this.wallMaterial.diffuseTexture.vScale = 0.22;
    }

    this.wallAltMaterial = new StandardMaterial("wall_alt_mat", this.scene);
    this.wallAltMaterial.diffuseTexture = new Texture(assetUrl("assets/textures/wall_alt_diff.jpg"), this.scene);
    this.wallAltMaterial.specularColor = new Color3(0.03, 0.03, 0.03);
    if (this.wallAltMaterial.diffuseTexture instanceof Texture) {
      this.wallAltMaterial.diffuseTexture.uScale = 0.22;
      this.wallAltMaterial.diffuseTexture.vScale = 0.22;
    }

    this.chestMaterial = new StandardMaterial("chest_mat", this.scene);
    this.chestMaterial.diffuseTexture = new Texture(assetUrl("assets/textures/chest_diff.jpg"), this.scene);
    this.chestMaterial.specularColor = new Color3(0.11, 0.1, 0.08);

    this.bindInput();
    this.syncRuntimeText();
    this.startNewRun();

    this.engine.runRenderLoop(() => {
      const dt = this.engine.getDeltaTime() / 1000;
      this.elapsedTime += dt;
      this.update(dt);
      this.scene.render();
    });

    window.addEventListener("resize", () => {
      this.engine.resize();
    });
  }

  public spawnEnemyProjectile(origin: Vector3, direction: Vector3, damage: number): void {
    const shot = MeshBuilder.CreateSphere(`enemy_shot_${Math.random()}`, { diameter: 0.34 }, this.scene);
    const shotMaterial = new StandardMaterial(`enemy_shot_mat_${Math.random()}`, this.scene);
    shotMaterial.emissiveColor = new Color3(0.95, 0.26, 0.24);
    shot.material = shotMaterial;
    shot.position.copyFrom(origin);
    this.audio.play("enemyRanged");
    this.projectiles.push({
      mesh: shot,
      velocity: direction.normalize().scale(16),
      damage,
      ttl: 4,
    });
  }

  public takePlayerDamage(rawDamage: number): void {
    if (this.gameEnded) {
      return;
    }
    const damage = Math.max(1, rawDamage - this.player.defense * 0.35);
    this.player.hp -= damage;
    this.audio.play("hurt");
    const front = this.camera.position.add(this.camera.getForwardRay().direction.scale(1.2));
    this.pushFloatingText(front, `-${Math.round(damage)}`, "#ff6b7f");
    if (this.player.hp <= 0) {
      this.player.hp = 0;
      this.onPlayerDeath();
    }
  }

  public pushFloatingText(position: Vector3, text: string, color: string): void {
    const element = document.createElement("span");
    element.className = "damage-number";
    element.textContent = text;
    element.style.color = color;
    this.damageLayer.append(element);
    this.floatingTexts.push({
      element,
      position: position.clone(),
      ttl: 0.85,
      riseSpeed: 1.8,
    });
  }

  public onEnemyKilled(enemy: Enemy): void {
    this.killHitFeedbackUntil = Math.max(this.killHitFeedbackUntil, this.elapsedTime + 0.2);
    if (enemy.isBoss) {
      this.portalUnlocked = true;
      this.pushLog(`Floor ${this.floor}: boss down. Portal opened.`);
      this.statusOverlay.textContent = "Boss defeated. Find the portal and press [F].";
      const portal = this.interactables.find((item) => item.type === "portal");
      if (portal) {
        portal.mesh.setEnabled(true);
      }
      return;
    }

    const dropChance = 0.08 + this.floor * 0.05;
    if (Math.random() < dropChance) {
      const heal = 6 + this.floor * 2;
      this.player.hp = clamp(this.player.hp + heal, 0, this.player.maxHp);
      this.pushFloatingText(enemy.mesh.position.add(new Vector3(0, 1.2, 0)), `+${heal} HP`, "#7dffb5");
    }
  }

  public getPathWaypoint(from: Vector3, to: Vector3): Vector3 | null {
    if (!this.layout) {
      return null;
    }
    const fromCell = this.worldToCell(from);
    const toCell = this.worldToCell(to);
    if (!fromCell || !toCell) {
      return null;
    }

    const path = this.pathCache.getPath(this.layout.grid, fromCell, toCell, this.elapsedTime);
    if (!path || path.length <= 1) {
      return null;
    }

    const next = path[1];
    const target = this.cellToWorld(next.x, next.y);
    target.y = from.y;
    return target;
  }

  private bindInput(): void {
    window.addEventListener("keydown", (event) => {
      this.audio.unlock();

      if (event.code === "KeyR" && this.gameEnded) {
        this.startNewRun();
        return;
      }

      if (this.gameEnded) {
        return;
      }

      this.keys.add(event.code);
      if (event.repeat) {
        return;
      }
      const weapon = getWeaponByDigit(event.code);
      if (weapon) {
        this.switchWeapon(weapon);
        return;
      }
      if (event.code === "ShiftLeft" || event.code === "ShiftRight") {
        this.tryDodge();
      }
      if (event.code === "KeyE") {
        this.trySkillAttack();
      }
      if (event.code === "KeyQ") {
        this.tryUltimateAttack();
      }
      if (event.code === "KeyF") {
        this.tryInteract();
      }
    });

    window.addEventListener("keyup", (event) => {
      this.keys.delete(event.code);
    });

    this.canvas.addEventListener("mousedown", (event) => {
      if (event.button === 0 && this.gameEnded) {
        this.startNewRun();
        return;
      }
      if (event.button === 0) {
        this.audio.unlock();
        this.tryMeleeAttack();
      }
    });

    this.canvas.addEventListener("click", () => {
      this.audio.unlock();
      if (document.pointerLockElement !== this.canvas) {
        this.canvas.requestPointerLock().catch(() => {
          return;
        });
      }
    });
  }

  private syncRuntimeText(): void {
    const runtimeInfo = getRequiredElement<HTMLParagraphElement>("#runtimeInfo");
    if (!window.electronAPI) {
      runtimeInfo.textContent = "Browser runtime";
      return;
    }
    const { electron, node, chrome } = window.electronAPI.versions;
    runtimeInfo.textContent = `Electron ${electron} | Node ${node} | Chrome ${chrome} | ${window.electronAPI.platform}`;
  }

  private startNewRun(): void {
    if (!this.camera.inputs.attachedToElement) {
      this.camera.attachControl(this.canvas, true);
    }
    this.player = this.createBasePlayer();
    this.buffs = [];
    this.aiLog = [];
    this.behavior = {
      distanceSum: 0,
      distanceSamples: 0,
      attackCount: 0,
      rangedActionCount: 0,
      dodgeCount: 0,
    };
    this.floor = 1;
    this.elapsedTime = 0;
    this.gameEnded = false;
    this.keys.clear();
    this.attackFeedbackUntil = -999;
    this.hitFeedbackUntil = -999;
    this.blockedFeedbackUntil = -999;
    this.killHitFeedbackUntil = -999;
    this.crosshair.classList.remove("blocked", "hit", "firing");
    this.hitMarker.classList.remove("active", "kill");
    this.statusOverlay.textContent =
      "WASD move | Mouse attack | Shift dodge | E skill | Q ultimate | F interact";
    this.updateBuffUi();
    this.updateAiLogUi();
    this.loadFloor(1);
  }

  private createBasePlayer(): PlayerStats {
    return {
      maxHp: 130,
      hp: 130,
      maxStamina: 100,
      stamina: 100,
      attack: 18,
      defense: 6,
      critRate: 0.16,
      cooldownReduction: 0,
      attackCooldown: 0.36,
      skillBaseCooldown: 5,
      ultimateBaseCooldown: 16,
      dodgeCooldown: 1.15,
      dodgeCost: 24,
      lastAttackAt: -999,
      lastSkillAt: -999,
      lastUltimateAt: -999,
      lastDodgeAt: -999,
      dodgeExplosion: false,
      weapon: "sword",
    };
  }

  private getWeaponProfile() {
    return WEAPON_PROFILES[this.player.weapon];
  }

  private switchWeapon(weapon: WeaponType): void {
    if (this.player.weapon === weapon) {
      return;
    }
    this.player.weapon = weapon;
    this.audio.playWeapon(weapon, "switch");
    this.statusOverlay.textContent = `Weapon switched: ${this.getWeaponProfile().label}`;
  }

  private loadFloor(floor: number): void {
    this.disposeFloor();
    this.floor = floor;
    this.currentTheme = THEMES[(floor - 1) % THEMES.length];
    this.layout = generateDungeonLayout(MAP_WIDTH, MAP_HEIGHT, floor);
    this.pathCache.clear();
    this.portalUnlocked = false;
    this.exploredCells.clear();
    this.buildDungeon();
    this.spawnFloorContent();
    this.movePlayerToStart();
    this.floorInfo.textContent = `Floor ${this.floor}/${FLOOR_COUNT} - ${this.currentTheme}`;
    this.roomInfo.textContent = `Room: ${this.formatRoomType("start")}`;
    this.statusOverlay.textContent = `Entering floor ${this.floor}: ${this.currentTheme}`;
    this.prompt.textContent = "Explore the floor and defeat the boss.";
  }

  private disposeFloor(): void {
    for (const mesh of this.worldMeshes) {
      // Floor/wall/chest use shared materials. Do not dispose materials/textures here.
      mesh.dispose(false, false);
    }
    this.worldMeshes = [];
    for (const enemy of this.enemies) {
      enemy.mesh.dispose(false, true);
    }
    this.enemies = [];
    for (const shot of this.projectiles) {
      shot.mesh.dispose(false, true);
    }
    this.projectiles = [];
    for (const shot of this.playerProjectiles) {
      shot.mesh.dispose(false, true);
    }
    this.playerProjectiles = [];
    // Interactable meshes are also tracked in worldMeshes and already disposed above.
    this.interactables = [];
    for (const text of this.floatingTexts) {
      text.element.remove();
    }
    this.floatingTexts = [];
  }

  private buildDungeon(): void {
    if (!this.layout) {
      return;
    }
    for (let y = 0; y < this.layout.height; y += 1) {
      for (let x = 0; x < this.layout.width; x += 1) {
        if (this.layout.grid[y][x] !== 1) {
          continue;
        }
        const floorCell = MeshBuilder.CreateBox(
          `floor_${x}_${y}`,
          { width: CELL_SIZE, depth: CELL_SIZE, height: 0.25 },
          this.scene,
        );
        floorCell.position = this.cellToWorld(x, y);
        floorCell.position.y = -0.15;
        floorCell.material = this.floor % 2 === 0 ? this.wallAltMaterial : this.floorMaterial;
        floorCell.isPickable = false;
        this.worldMeshes.push(floorCell);
      }
    }

    for (let y = 1; y < this.layout.height - 1; y += 1) {
      for (let x = 1; x < this.layout.width - 1; x += 1) {
        if (this.layout.grid[y][x] !== 0) {
          continue;
        }
        if (!hasAdjacentFloor(this.layout.grid, x, y)) {
          continue;
        }
        const wall = MeshBuilder.CreateBox(
          `wall_${x}_${y}`,
          { width: CELL_SIZE, depth: CELL_SIZE, height: WALL_HEIGHT },
          this.scene,
        );
        wall.position = this.cellToWorld(x, y);
        wall.position.y = WALL_HEIGHT * 0.5;
        wall.checkCollisions = true;
        wall.material = Math.random() > 0.8 ? this.wallAltMaterial : this.wallMaterial;
        this.worldMeshes.push(wall);
      }
    }
  }

  private spawnFloorContent(): void {
    if (!this.layout) {
      return;
    }
    const hpMul = 1 + this.floor * 0.3;
    const damageMul = 1 + this.floor * 0.15;
    let enemyId = 0;

    for (const room of this.layout.rooms) {
      if (room.type === "start" || room.type === "shop" || room.type === "chest") {
        continue;
      }

      if (room.type === "boss") {
        this.enemies.push(
          new Enemy(enemyId++, this.scene, this.randomPositionInRoom(room), {
            hp: Math.round(220 * hpMul),
            speed: 5.1,
            damage: 14 * damageMul,
            roomId: room.id,
            kind: "boss",
          }),
        );
        continue;
      }

      let count = 1;
      if (room.type === "elite" || room.type === "event") {
        count = 2;
      } else {
        count = randomInt(1, 2);
      }

      for (let i = 0; i < count; i += 1) {
        const elite = room.type === "elite";
        this.enemies.push(
          new Enemy(enemyId++, this.scene, this.randomPositionInRoom(room), {
            hp: Math.round((elite ? 88 : 62) * hpMul),
            speed: elite ? 4.7 : 4.2,
            damage: (elite ? 9 : 7) * damageMul,
            roomId: room.id,
            kind: elite ? "elite" : "normal",
          }),
        );
      }
    }

    for (const room of this.layout.rooms) {
      if (room.type === "shop") {
        this.createShop(room);
      }
      if (room.type === "chest") {
        this.createChest(room);
      }
      if (room.type === "boss") {
        this.createPortal(room);
      }
    }
  }

  private createShop(room: Room): void {
    const shrine = MeshBuilder.CreateCylinder(
      `shop_${room.id}`,
      { diameterTop: 1.7, diameterBottom: 2.2, height: 1.4 },
      this.scene,
    );
    shrine.position = this.cellToWorld(room.centerX, room.centerY);
    shrine.position.y = 0.7;
    const mat = new StandardMaterial(`shop_mat_${room.id}`, this.scene);
    mat.diffuseColor = new Color3(0.18, 0.62, 0.42);
    mat.emissiveColor = new Color3(0.06, 0.24, 0.16);
    shrine.material = mat;
    this.worldMeshes.push(shrine);

    this.interactables.push({
      id: this.nextInteractableId++,
      type: "shop",
      mesh: shrine,
      used: false,
      label: "[F] Heal and recover stamina",
      onUse: () => {
        this.player.hp = this.player.maxHp;
        this.player.stamina = this.player.maxStamina;
        this.pushLog("Shop used: full heal.");
      },
    });
  }

  private createChest(room: Room): void {
    const chest = MeshBuilder.CreateBox(
      `chest_${room.id}`,
      { width: 1.4, depth: 1.1, height: 1.1 },
      this.scene,
    );
    chest.position = this.cellToWorld(room.centerX, room.centerY);
    chest.position.y = 0.65;
    chest.material = this.chestMaterial;
    this.worldMeshes.push(chest);

    this.interactables.push({
      id: this.nextInteractableId++,
      type: "chest",
      mesh: chest,
      used: false,
      label: "[F] Open chest",
      onUse: () => {
        const reward = this.rollPassiveReward();
        reward.apply(this);
        this.buffs.push(`${reward.rarity}: ${reward.name}`);
        this.updateBuffUi();
        this.pushLog(`Chest reward: ${reward.name} (${reward.rarity})`);
      },
    });
  }

  private createPortal(room: Room): void {
    const portal = MeshBuilder.CreateTorus(
      `portal_${room.id}`,
      { diameter: 2.4, thickness: 0.42, tessellation: 28 },
      this.scene,
    );
    portal.position = this.cellToWorld(room.centerX, room.centerY);
    portal.position.y = 1.4;
    const mat = new StandardMaterial(`portal_mat_${room.id}`, this.scene);
    mat.diffuseColor = new Color3(0.34, 0.54, 0.9);
    mat.emissiveColor = new Color3(0.2, 0.34, 0.72);
    portal.material = mat;
    portal.rotation.x = Math.PI / 2;
    portal.setEnabled(false);
    this.worldMeshes.push(portal);

    this.interactables.push({
      id: this.nextInteractableId++,
      type: "portal",
      mesh: portal,
      used: false,
      label: "[F] Descend to next floor",
      onUse: () => {
        if (!this.portalUnlocked) {
          return;
        }
        if (this.floor < FLOOR_COUNT) {
          this.player.hp = clamp(this.player.hp + 22, 0, this.player.maxHp);
          this.loadFloor(this.floor + 1);
          return;
        }
        this.gameEnded = true;
        this.statusOverlay.textContent = "Run clear. Press [R] to restart.";
      },
    });
  }

  private movePlayerToStart(): void {
    const layout = this.layout;
    if (!layout) {
      return;
    }
    const startRoom = layout.rooms.find((room) => room.id === layout.startRoomId);
    if (!startRoom) {
      return;
    }
    const pos = this.cellToWorld(startRoom.centerX, startRoom.centerY);
    this.camera.position = new Vector3(pos.x, 1.75, pos.z);
    this.camera.rotation = Vector3.Zero();
  }

  private update(dt: number): void {
    this.player.stamina = clamp(this.player.stamina + 16 * dt, 0, this.player.maxStamina);
    this.camera.position.y = 1.75;

    if (!this.gameEnded) {
      for (const enemy of this.enemies) {
        enemy.update(dt, this);
      }
      this.enemies = this.enemies.filter((enemy) => enemy.alive);
      this.updateProjectiles(dt);
      this.updatePlayerProjectiles(dt);
      this.updateBehaviorModel();
      this.updateCurrentRoom();
    }

    this.updateInteractPrompt();
    this.updateFloatingTexts(dt);
    this.drawMinimap();
    this.updateHud();
    this.updateCrosshairFeedback();
  }

  private updateHud(): void {
    const weapon = this.getWeaponProfile();
    const hpRate = this.player.maxHp <= 0 ? 0 : this.player.hp / this.player.maxHp;
    const staminaRate = this.player.maxStamina <= 0 ? 0 : this.player.stamina / this.player.maxStamina;
    this.hpFill.style.width = `${Math.round(hpRate * 100)}%`;
    this.staminaFill.style.width = `${Math.round(staminaRate * 100)}%`;
    this.hpLabel.textContent = `${Math.round(this.player.hp)} / ${Math.round(this.player.maxHp)}`;
    this.staminaLabel.textContent = `${Math.round(this.player.stamina)} / ${Math.round(this.player.maxStamina)}`;
    this.weaponInfo.textContent = `Weapon [1-5]: ${weapon.label}`;
    const skillRemain = Math.max(0, this.getSkillCooldown() - (this.elapsedTime - this.player.lastSkillAt));
    const ultRemain = Math.max(0, this.getUltimateCooldown() - (this.elapsedTime - this.player.lastUltimateAt));
    this.cooldowns.textContent = `Skill(E): ${skillRemain.toFixed(1)}s | Ultimate(Q): ${ultRemain.toFixed(1)}s`;
  }

  private updateCurrentRoom(): void {
    if (!this.layout) {
      return;
    }
    const cell = this.worldToCell(this.camera.position);
    if (!cell) {
      return;
    }
    this.exploredCells.add(`${cell.x},${cell.y}`);
    this.currentRoom =
      this.layout.rooms.find(
        (room) =>
          cell.x >= room.x &&
          cell.x < room.x + room.w &&
          cell.y >= room.y &&
          cell.y < room.y + room.h,
      ) ?? null;
    this.roomInfo.textContent = this.currentRoom
      ? `Room: ${this.formatRoomType(this.currentRoom.type)}`
      : "Room: Corridor";
  }

  private updateProjectiles(dt: number): void {
    const keep: Projectile[] = [];
    for (const shot of this.projectiles) {
      shot.ttl -= dt;
      if (shot.ttl <= 0) {
        shot.mesh.dispose(false, true);
        continue;
      }
      shot.mesh.position.addInPlace(shot.velocity.scale(dt));
      if (Vector3.Distance(shot.mesh.position, this.camera.position) <= 1.25) {
        this.takePlayerDamage(shot.damage);
        shot.mesh.dispose(false, true);
        continue;
      }
      keep.push(shot);
    }
    this.projectiles = keep;
  }

  private updatePlayerProjectiles(dt: number): void {
    const keep: PlayerProjectile[] = [];
    for (const shot of this.playerProjectiles) {
      shot.ttl -= dt;
      if (shot.ttl <= 0) {
        shot.mesh.dispose(false, true);
        continue;
      }
      const previousPosition = shot.mesh.position.clone();
      shot.mesh.position.addInPlace(shot.velocity.scale(dt));
      const currentPosition = shot.mesh.position;

      let collided = false;
      for (const enemy of this.enemies) {
        if (!enemy.alive) {
          continue;
        }
        if (this.isProjectileHitEnemy(previousPosition, currentPosition, shot.radius, enemy)) {
          enemy.takeDamage(shot.damage, this, "#9ad2ff");
          this.audio.play("hit");
          this.triggerHitFeedback();
          collided = true;
          break;
        }
      }

      if (collided) {
        shot.mesh.dispose(false, true);
        continue;
      }
      keep.push(shot);
    }
    this.playerProjectiles = keep;
  }

  private isProjectileHitEnemy(
    from: Vector3,
    to: Vector3,
    projectileRadius: number,
    enemy: Enemy,
  ): boolean {
    const center = enemy.mesh.position;
    const enemyRadius = enemy.isBoss ? 1.52 : 0.98;
    const forgiveness = enemy.isBoss ? 0.18 : 0.24;
    const hitRadius = projectileRadius + enemyRadius + forgiveness;
    const hitRadiusSq = hitRadius * hitRadius;

    if (enemy.isBoss) {
      return this.segmentPointDistanceSquared(from, to, center) <= hitRadiusSq;
    }

    const upper = center.add(new Vector3(0, 0.52, 0));
    const lower = center.add(new Vector3(0, -0.42, 0));
    return (
      this.segmentPointDistanceSquared(from, to, center) <= hitRadiusSq ||
      this.segmentPointDistanceSquared(from, to, upper) <= hitRadiusSq ||
      this.segmentPointDistanceSquared(from, to, lower) <= hitRadiusSq
    );
  }

  private segmentPointDistanceSquared(a: Vector3, b: Vector3, point: Vector3): number {
    const ab = b.subtract(a);
    const ap = point.subtract(a);
    const abLenSq = ab.lengthSquared();
    if (abLenSq <= 0.000001) {
      return Vector3.DistanceSquared(a, point);
    }
    const t = clamp(Vector3.Dot(ap, ab) / abLenSq, 0, 1);
    const closest = a.add(ab.scale(t));
    return Vector3.DistanceSquared(closest, point);
  }

  private updateFloatingTexts(dt: number): void {
    const viewport = this.camera.viewport.toGlobal(
      this.engine.getRenderWidth(),
      this.engine.getRenderHeight(),
    );
    for (let i = this.floatingTexts.length - 1; i >= 0; i -= 1) {
      const text = this.floatingTexts[i];
      text.ttl -= dt;
      text.position.y += text.riseSpeed * dt;
      const projected = Vector3.Project(
        text.position,
        Matrix.Identity(),
        this.scene.getTransformMatrix(),
        viewport,
      );
      if (text.ttl <= 0 || projected.z < 0 || projected.z > 1) {
        text.element.remove();
        this.floatingTexts.splice(i, 1);
        continue;
      }
      text.element.style.left = `${projected.x}px`;
      text.element.style.top = `${projected.y}px`;
      text.element.style.opacity = `${clamp(text.ttl / 0.85, 0, 1)}`;
    }
  }

  private updateBehaviorModel(): void {
    if (this.elapsedTime - this.lastDistanceSample >= 1) {
      this.lastDistanceSample = this.elapsedTime;
      if (this.enemies.length > 0) {
        const nearest = this.enemies
          .map((enemy) => Vector3.Distance(enemy.mesh.position, this.camera.position))
          .reduce((acc, value) => Math.min(acc, value), Number.POSITIVE_INFINITY);
        this.behavior.distanceSum += nearest;
        this.behavior.distanceSamples += 1;
      }
    }

    if (this.elapsedTime - this.lastBehaviorTick < 8) {
      return;
    }

    this.lastBehaviorTick = this.elapsedTime;
    const avgDistance =
      this.behavior.distanceSamples === 0
        ? 0
        : this.behavior.distanceSum / this.behavior.distanceSamples;
    const rangedRate =
      this.behavior.attackCount === 0
        ? 0
        : this.behavior.rangedActionCount / this.behavior.attackCount;
    const dodgeFactor = clamp(this.behavior.dodgeCount / 6, 0, 1);
    const adaptationScore = clamp((avgDistance / 14) * 0.5 + rangedRate * 0.35 + dodgeFactor * 0.15, 0, 1);
    const targetWeight = 0.2 + adaptationScore * 0.72;

    for (const enemy of this.enemies) {
      enemy.rangedWeight = lerp(enemy.rangedWeight, targetWeight, 0.55);
    }

    this.pushLog(`AI shift: ranged ${(targetWeight * 100).toFixed(0)}% (dist ${avgDistance.toFixed(1)})`);
    this.behavior.distanceSum = 0;
    this.behavior.distanceSamples = 0;
    this.behavior.attackCount = 0;
    this.behavior.rangedActionCount = 0;
    this.behavior.dodgeCount = 0;
  }

  private spawnPlayerProjectile(
    origin: Vector3,
    direction: Vector3,
    damage: number,
    speed: number,
    radius = 0.26,
    color = new Color3(0.43, 0.77, 1),
  ): void {
    const mesh = MeshBuilder.CreateSphere(
      `player_shot_${Math.random()}`,
      { diameter: radius * 2 },
      this.scene,
    );
    const mat = new StandardMaterial(`player_shot_mat_${Math.random()}`, this.scene);
    mat.emissiveColor = color;
    mat.diffuseColor = color;
    mesh.material = mat;
    mesh.position.copyFrom(origin);
    this.playerProjectiles.push({
      mesh,
      velocity: direction.normalize().scale(speed),
      damage,
      ttl: 2.4,
      radius,
      color,
    });
  }

  private performDirectionalMelee(
    range: number,
    coneDot: number,
    damageMul: number,
    critBonus: number,
  ): number {
    const forward = this.camera.getForwardRay().direction.clone();
    forward.y = 0;
    const forwardDir = forward.lengthSquared() > 0.0001 ? forward.normalize() : Axis.Z.clone();
    const critRate = clamp(this.player.critRate + critBonus, 0.01, 0.75);
    let hitCount = 0;

    for (const enemy of this.enemies) {
      if (!enemy.alive) {
        continue;
      }
      const toEnemy = enemy.mesh.position.subtract(this.camera.position);
      toEnemy.y = 0;
      const distance = toEnemy.length();
      if (distance > range || toEnemy.lengthSquared() < 0.0001) {
        continue;
      }
      if (Vector3.Dot(toEnemy.normalize(), forwardDir) < coneDot) {
        continue;
      }

      const crit = Math.random() < critRate;
      const baseDamage = this.player.attack * damageMul * randomFloat(0.85, 1.15);
      const damage = baseDamage * (crit ? 1.8 : 1);
      enemy.takeDamage(damage, this, crit ? "#ffe58f" : "#ffffff");
      hitCount += 1;
    }

    return hitCount;
  }

  private performAreaSkill(radius: number, damage: number, color: string): number {
    let hitCount = 0;
    for (const enemy of this.enemies) {
      if (!enemy.alive) {
        continue;
      }
      if (Vector3.Distance(enemy.mesh.position, this.camera.position) <= radius) {
        enemy.takeDamage(damage, this, color);
        hitCount += 1;
      }
    }
    return hitCount;
  }

  private pickRangedAimDirection(origin: Vector3, fallbackDirection: Vector3): Vector3 {
    const fallback =
      fallbackDirection.lengthSquared() > 0.0001 ? fallbackDirection.normalize() : Axis.Z.clone();
    let bestDirection: Vector3 | null = null;
    let bestScore = 0.74;

    for (const enemy of this.enemies) {
      if (!enemy.alive) {
        continue;
      }

      const aimPoint = enemy.mesh.position.add(new Vector3(0, enemy.isBoss ? 0.2 : 0.35, 0));
      const toEnemy = aimPoint.subtract(origin);
      const distance = toEnemy.length();
      if (distance < 0.2 || distance > 26) {
        continue;
      }

      const dir = toEnemy.scale(1 / distance);
      const alignment = Vector3.Dot(fallback, dir);
      if (alignment < 0.72) {
        continue;
      }

      const score = alignment + (1 - clamp(distance / 26, 0, 1)) * 0.16;
      if (score > bestScore) {
        bestScore = score;
        bestDirection = dir;
      }
    }

    return bestDirection ?? fallback;
  }

  private tryMeleeAttack(): void {
    const weapon = this.getWeaponProfile();
    if (this.elapsedTime - this.player.lastAttackAt < weapon.attackCooldown) {
      this.triggerBlockedFeedback();
      return;
    }

    this.player.lastAttackAt = this.elapsedTime;
    this.behavior.attackCount += 1;
    this.triggerAttackFeedback();

    if (weapon.ranged) {
      this.behavior.rangedActionCount += 1;
      const baseForward = this.camera.getForwardRay().direction.clone();
      baseForward.y *= 0.32;
      const forward = baseForward.lengthSquared() > 0.0001 ? baseForward.normalize() : Axis.Z.clone();
      const origin = this.camera.position.add(forward.scale(0.85));
      origin.y = this.camera.position.y - 0.45;
      const direction = this.pickRangedAimDirection(origin, forward);
      this.spawnPlayerProjectile(
        origin,
        direction,
        this.player.attack * weapon.attackDamageMul,
        weapon.projectileSpeed,
        weapon.type === "staff" ? 0.34 : 0.24,
        weapon.type === "staff" ? new Color3(0.58, 0.71, 1) : new Color3(0.47, 0.88, 0.73),
      );
      this.audio.playWeapon(weapon.type, "attack");
      return;
    }

    const hitCount = this.performDirectionalMelee(
      weapon.attackRange,
      weapon.attackConeDot,
      weapon.attackDamageMul,
      weapon.critBonus,
    );
    if (hitCount > 0) {
      this.audio.playWeapon(weapon.type, "attack");
      this.triggerHitFeedback();
    }
  }

  private trySkillAttack(): void {
    if (this.elapsedTime - this.player.lastSkillAt < this.getSkillCooldown()) {
      this.triggerBlockedFeedback();
      return;
    }

    const weapon = this.getWeaponProfile();
    this.player.lastSkillAt = this.elapsedTime;
    this.behavior.attackCount += 1;
    this.triggerAttackFeedback();
    this.audio.playWeapon(weapon.type, "skill");
    let hitCount = 0;

    switch (weapon.type) {
      case "sword":
        hitCount = this.performAreaSkill(5, this.player.attack * 1.85, "#87dbff");
        break;
      case "greatsword":
        hitCount = this.performDirectionalMelee(6.2, -0.15, 2.5, -0.02);
        break;
      case "dagger":
        hitCount = this.performDirectionalMelee(4.2, 0.5, 2.15, 0.22);
        this.camera.cameraDirection.addInPlace(this.camera.getForwardRay().direction.scale(0.9));
        break;
      case "bow": {
        this.behavior.rangedActionCount += 1;
        const baseForward = this.camera.getForwardRay().direction.clone();
        baseForward.y *= 0.32;
        const baseDir = baseForward.lengthSquared() > 0.0001 ? baseForward.normalize() : Axis.Z.clone();
        const origin = this.camera.position.add(baseDir.scale(0.9));
        origin.y = this.camera.position.y - 0.42;
        const aimedDir = this.pickRangedAimDirection(origin, baseDir);
        let right = Vector3.Cross(aimedDir, Axis.Y);
        if (right.lengthSquared() <= 0.0001) {
          right = new Vector3(1, 0, 0);
        } else {
          right.normalize();
        }
        const spreads = [-0.12, 0, 0.12];
        for (const spread of spreads) {
          const dir = aimedDir.add(right.scale(spread)).normalize();
          this.spawnPlayerProjectile(origin, dir, this.player.attack * 1.25, weapon.projectileSpeed + 4, 0.22);
        }
        hitCount = 0;
        break;
      }
      case "staff":
        this.behavior.rangedActionCount += 1;
        hitCount = this.performAreaSkill(6.8, this.player.attack * 2.05, "#9ac6ff");
        break;
      default:
        break;
    }

    this.statusOverlay.textContent =
      weapon.type === "bow" ? "Skill volley fired" : hitCount > 0 ? `Skill hit ${hitCount} target(s)` : "Skill activated";
    if (hitCount > 0) {
      this.triggerHitFeedback();
    }
  }

  private tryUltimateAttack(): void {
    if (this.elapsedTime - this.player.lastUltimateAt < this.getUltimateCooldown()) {
      this.triggerBlockedFeedback();
      return;
    }

    const weapon = this.getWeaponProfile();
    this.player.lastUltimateAt = this.elapsedTime;
    this.behavior.attackCount += 1;
    this.triggerAttackFeedback();
    if (weapon.ranged) {
      this.behavior.rangedActionCount += 1;
    }
    this.audio.playWeapon(weapon.type, "ultimate");

    const ring = MeshBuilder.CreateTorus(
      `ult_ring_${Math.random()}`,
      { diameter: 2.4, thickness: 0.15, tessellation: 32 },
      this.scene,
    );
    ring.position.copyFrom(this.camera.position);
    ring.position.y = 0.2;
    ring.rotation.x = Math.PI / 2;
    const ringMat = new StandardMaterial(`ult_mat_${Math.random()}`, this.scene);
    ringMat.emissiveColor = new Color3(0.35, 0.72, 0.98);
    ring.material = ringMat;
    this.worldMeshes.push(ring);

    let hitCount = 0;
    if (weapon.type === "bow") {
      hitCount = this.performAreaSkill(12, this.player.attack * 3.2, "#97c5ff");
    } else if (weapon.type === "staff") {
      const point = this.camera.position.add(this.camera.getForwardRay().direction.normalize().scale(10));
      for (const enemy of this.enemies) {
        if (!enemy.alive) {
          continue;
        }
        if (Vector3.Distance(enemy.mesh.position, point) <= 5.5) {
          enemy.takeDamage(this.player.attack * 3.7, this, "#9dc0ff");
          hitCount += 1;
        }
      }
    } else if (weapon.type === "dagger") {
      hitCount = this.performDirectionalMelee(7.5, -0.4, 3.0, 0.3);
    } else if (weapon.type === "greatsword") {
      hitCount = this.performDirectionalMelee(8.2, -0.35, 4.2, 0);
    } else {
      hitCount = this.performAreaSkill(8.6, this.player.attack * 3.15, "#8ec6ff");
    }

    setTimeout(() => ring.dispose(false, true), 380);
    this.statusOverlay.textContent = hitCount > 0 ? `Ultimate hit ${hitCount} target(s)` : "Ultimate released";
    if (hitCount > 0) {
      this.triggerHitFeedback();
    }
  }

  private tryDodge(): void {
    if (this.elapsedTime - this.player.lastDodgeAt < this.player.dodgeCooldown) {
      return;
    }
    if (this.player.stamina < this.player.dodgeCost) {
      return;
    }

    this.player.lastDodgeAt = this.elapsedTime;
    this.player.stamina -= this.player.dodgeCost;
    this.behavior.dodgeCount += 1;

    const dir = this.getMoveDirection();
    const fallback = this.camera.getForwardRay().direction.clone();
    fallback.y = 0;
    const dashDirection =
      dir.lengthSquared() > 0.001
        ? dir.normalize()
        : fallback.lengthSquared() > 0.001
          ? fallback.normalize()
          : Axis.Z.clone();

    this.camera.cameraDirection.addInPlace(dashDirection.scale(1.55));
    if (!this.player.dodgeExplosion) {
      return;
    }

    for (const enemy of this.enemies) {
      if (enemy.alive && Vector3.Distance(enemy.mesh.position, this.camera.position) <= 3.5) {
        enemy.takeDamage(this.player.attack * 0.7, this, "#ffd08e");
      }
    }
  }

  private getMoveDirection(): Vector3 {
    const move = Vector3.Zero();
    const forward = this.camera.getForwardRay().direction.clone();
    forward.y = 0;
    const right = this.camera.getDirection(Axis.X).clone();
    right.y = 0;

    if (this.keys.has("KeyW")) move.addInPlace(forward);
    if (this.keys.has("KeyS")) move.subtractInPlace(forward);
    if (this.keys.has("KeyD")) move.addInPlace(right);
    if (this.keys.has("KeyA")) move.subtractInPlace(right);
    move.y = 0;
    return move;
  }

  private updateInteractPrompt(): void {
    const nearest = this.getNearestInteractable();
    if (!nearest) {
      this.prompt.textContent = this.gameEnded ? "Press [R] to restart." : "No interaction nearby.";
      return;
    }
    if (nearest.type === "portal" && !this.portalUnlocked) {
      this.prompt.textContent = "Boss not defeated yet.";
      return;
    }
    this.prompt.textContent = nearest.label;
  }

  private getNearestInteractable(): Interactable | null {
    let nearest: Interactable | null = null;
    let best = Number.POSITIVE_INFINITY;
    for (const interactive of this.interactables) {
      if (interactive.used && interactive.type !== "portal") continue;
      if (!interactive.mesh.isEnabled()) continue;
      const dist = Vector3.Distance(interactive.mesh.position, this.camera.position);
      if (dist > 2.9) continue;
      if (dist < best) {
        best = dist;
        nearest = interactive;
      }
    }
    return nearest;
  }

  private tryInteract(): void {
    if (this.gameEnded) {
      return;
    }

    const nearest = this.getNearestInteractable();
    if (!nearest) {
      return;
    }
    if (nearest.type === "portal" && !this.portalUnlocked) {
      return;
    }

    nearest.onUse();
    this.audio.play("interact");
    if (nearest.type !== "portal") {
      nearest.used = true;
      nearest.mesh.setEnabled(false);
    }
  }

  private drawMinimap(): void {
    if (!this.layout) {
      return;
    }

    const ctx = this.minimapCtx;
    ctx.clearRect(0, 0, this.minimap.width, this.minimap.height);
    ctx.fillStyle = "rgba(8, 12, 22, 0.9)";
    ctx.fillRect(0, 0, this.minimap.width, this.minimap.height);

    const scaleX = this.minimap.width / this.layout.width;
    const scaleY = this.minimap.height / this.layout.height;

    for (let y = 0; y < this.layout.height; y += 1) {
      for (let x = 0; x < this.layout.width; x += 1) {
        if (this.layout.grid[y][x] !== 1) continue;
        ctx.fillStyle = this.exploredCells.has(`${x},${y}`) ? "#8ca8d9" : "#1f2c43";
        ctx.fillRect(x * scaleX, y * scaleY, Math.ceil(scaleX), Math.ceil(scaleY));
      }
    }

    for (const room of this.layout.rooms) {
      ctx.strokeStyle = getRoomColor(room.type);
      ctx.lineWidth = 1;
      ctx.strokeRect(room.x * scaleX, room.y * scaleY, room.w * scaleX, room.h * scaleY);
    }

    const cell = this.worldToCell(this.camera.position);
    if (cell) {
      ctx.fillStyle = "#f64f5f";
      ctx.beginPath();
      ctx.arc((cell.x + 0.5) * scaleX, (cell.y + 0.5) * scaleY, 3.5, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  private worldToCell(position: Vector3): { x: number; y: number } | null {
    if (!this.layout) return null;
    const x = Math.round(position.x / CELL_SIZE + this.layout.width / 2);
    const y = Math.round(position.z / CELL_SIZE + this.layout.height / 2);
    if (x < 0 || x >= this.layout.width || y < 0 || y >= this.layout.height) return null;
    return { x, y };
  }

  private cellToWorld(x: number, y: number): Vector3 {
    const width = this.layout?.width ?? MAP_WIDTH;
    const height = this.layout?.height ?? MAP_HEIGHT;
    const worldX = (x - width / 2) * CELL_SIZE;
    const worldZ = (y - height / 2) * CELL_SIZE;
    return new Vector3(worldX, 0, worldZ);
  }

  private randomPositionInRoom(room: Room): Vector3 {
    const x = randomInt(room.x + 1, room.x + room.w - 2);
    const y = randomInt(room.y + 1, room.y + room.h - 2);
    const position = this.cellToWorld(x, y);
    position.y = 0;
    return position;
  }

  private getSkillCooldown(): number {
    return (
      this.player.skillBaseCooldown *
      this.getWeaponProfile().skillCooldownMul *
      (1 - this.player.cooldownReduction)
    );
  }

  private getUltimateCooldown(): number {
    return (
      this.player.ultimateBaseCooldown *
      this.getWeaponProfile().ultimateCooldownMul *
      (1 - this.player.cooldownReduction)
    );
  }

  private onPlayerDeath(): void {
    this.gameEnded = true;
    this.keys.clear();
    if (this.camera.inputs.attachedToElement) {
      this.camera.detachControl();
    }
    if (document.pointerLockElement === this.canvas) {
      void document.exitPointerLock();
    }
    this.statusOverlay.textContent = "Game Over";
    this.prompt.textContent = "You died. Press [R] to restart.";
  }

  private pushLog(message: string): void {
    this.aiLog.unshift(message);
    this.aiLog = this.aiLog.slice(0, 5);
    this.updateAiLogUi();
  }

  private updateAiLogUi(): void {
    this.aiLogList.innerHTML = "";
    const logs = this.aiLog.length === 0 ? ["No adaptation events yet."] : this.aiLog;
    for (const item of logs) {
      const li = document.createElement("li");
      li.textContent = item;
      this.aiLogList.append(li);
    }
  }

  private updateBuffUi(): void {
    this.buffList.innerHTML = "";
    const buffs = this.buffs.length === 0 ? ["No passive effects."] : this.buffs;
    for (const buff of buffs) {
      const li = document.createElement("li");
      li.textContent = buff;
      this.buffList.append(li);
    }
  }

  private rollPassiveReward(): PassiveReward {
    const roll = Math.random();
    if (roll < 0.5) {
      return {
        rarity: "Common",
        name: "Keen Edge (+4 attack)",
        apply: (game) => {
          game.player.attack += 4;
        },
      };
    }
    if (roll < 0.8) {
      return {
        rarity: "Rare",
        name: "Iron Skin (+3 defense, +20 max hp)",
        apply: (game) => {
          game.player.defense += 3;
          game.player.maxHp += 20;
          game.player.hp += 20;
        },
      };
    }
    if (roll < 0.95) {
      return {
        rarity: "Epic",
        name: "Explosive Dodge (AoE on dodge)",
        apply: (game) => {
          game.player.dodgeExplosion = true;
        },
      };
    }
    return {
      rarity: "Legendary",
      name: "Temporal Core (+25% cooldown recovery)",
      apply: (game) => {
        game.player.cooldownReduction = clamp(game.player.cooldownReduction + 0.25, 0, 0.6);
      },
    };
  }

  private triggerAttackFeedback(): void {
    this.attackFeedbackUntil = Math.max(this.attackFeedbackUntil, this.elapsedTime + 0.12);
  }

  private triggerHitFeedback(): void {
    this.hitFeedbackUntil = Math.max(this.hitFeedbackUntil, this.elapsedTime + 0.16);
  }

  private triggerBlockedFeedback(): void {
    this.blockedFeedbackUntil = Math.max(this.blockedFeedbackUntil, this.elapsedTime + 0.14);
  }

  private updateCrosshairFeedback(): void {
    const blocked = this.elapsedTime < this.blockedFeedbackUntil;
    const hit = this.elapsedTime < this.hitFeedbackUntil;
    const firing = this.elapsedTime < this.attackFeedbackUntil;
    const kill = this.elapsedTime < this.killHitFeedbackUntil;

    this.crosshair.classList.toggle("blocked", blocked);
    this.crosshair.classList.toggle("hit", !blocked && hit);
    this.crosshair.classList.toggle("firing", !blocked && firing);
    this.hitMarker.classList.toggle("active", hit || kill);
    this.hitMarker.classList.toggle("kill", kill);
  }

  private formatRoomType(type: Room["type"]): string {
    switch (type) {
      case "start":
        return "Start";
      case "normal":
        return "Normal";
      case "elite":
        return "Elite";
      case "shop":
        return "Shop";
      case "chest":
        return "Chest";
      case "event":
        return "Event";
      case "boss":
        return "Boss";
      default:
        return "Unknown";
    }
  }
}

function getRequiredElement<T extends HTMLElement>(selector: string): T {
  const element = document.querySelector<T>(selector);
  if (!element) {
    throw new Error(`Required element not found: ${selector}`);
  }
  return element;
}

function getRequiredContext(canvas: HTMLCanvasElement): CanvasRenderingContext2D {
  const context = canvas.getContext("2d");
  if (!context) {
    throw new Error("2D context for minimap was not found");
  }
  return context;
}
