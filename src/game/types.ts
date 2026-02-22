import type { Mesh, Scene, UniversalCamera, Vector3 } from "@babylonjs/core";

export const THEMES = ["Ruins", "Prison", "Lava", "Void", "Abyss Core"];
export const FLOOR_COUNT = 5;
export const CELL_SIZE = 3;
export const MAP_WIDTH = 48;
export const MAP_HEIGHT = 48;
export const WALL_HEIGHT = 3.2;

export type RoomType =
  | "start"
  | "normal"
  | "elite"
  | "shop"
  | "chest"
  | "event"
  | "boss";

export type EnemyState = "Idle" | "Search" | "Chase" | "Attack" | "Flee";

export type WeaponType = "sword" | "greatsword" | "dagger" | "bow" | "staff";

export interface Room {
  id: number;
  x: number;
  y: number;
  w: number;
  h: number;
  centerX: number;
  centerY: number;
  type: RoomType;
}

export interface DungeonLayout {
  width: number;
  height: number;
  grid: number[][];
  rooms: Room[];
  startRoomId: number;
  bossRoomId: number;
}

export interface Leaf {
  x: number;
  y: number;
  w: number;
  h: number;
  left?: Leaf;
  right?: Leaf;
}

export interface EnemyConfig {
  hp: number;
  speed: number;
  damage: number;
  roomId: number;
  kind: "normal" | "elite" | "boss";
}

export interface Projectile {
  mesh: Mesh;
  velocity: Vector3;
  damage: number;
  ttl: number;
}

export interface Interactable {
  id: number;
  type: "chest" | "shop" | "portal";
  mesh: Mesh;
  used: boolean;
  label: string;
  onUse: () => void;
}

export interface FloatingText {
  element: HTMLSpanElement;
  position: Vector3;
  ttl: number;
  riseSpeed: number;
}

export interface PlayerStats {
  maxHp: number;
  hp: number;
  maxStamina: number;
  stamina: number;
  attack: number;
  defense: number;
  critRate: number;
  cooldownReduction: number;
  attackCooldown: number;
  skillBaseCooldown: number;
  ultimateBaseCooldown: number;
  dodgeCooldown: number;
  dodgeCost: number;
  lastAttackAt: number;
  lastSkillAt: number;
  lastUltimateAt: number;
  lastDodgeAt: number;
  dodgeExplosion: boolean;
  weapon: WeaponType;
}

export interface BehaviorWindow {
  distanceSum: number;
  distanceSamples: number;
  attackCount: number;
  rangedActionCount: number;
  dodgeCount: number;
}

export interface PassiveReward {
  rarity: "Common" | "Rare" | "Epic" | "Legendary";
  name: string;
  apply: (game: PassiveGameContext) => void;
}

export interface PassiveGameContext {
  player: PlayerStats;
}

export interface EnemyRuntime {
  camera: UniversalCamera;
  elapsedTime: number;
  spawnEnemyProjectile(origin: Vector3, direction: Vector3, damage: number): void;
  takePlayerDamage(rawDamage: number): void;
  pushFloatingText(position: Vector3, text: string, color: string): void;
  onEnemyKilled(enemy: { isBoss: boolean; mesh: Mesh }): void;
  getPathWaypoint(from: Vector3, to: Vector3): Vector3 | null;
}

export interface EnemyFactoryContext {
  scene: Scene;
}
