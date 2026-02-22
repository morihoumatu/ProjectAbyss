import {
  Color3,
  Mesh,
  MeshBuilder,
  Scene,
  StandardMaterial,
  Vector3,
} from "@babylonjs/core";
import type { EnemyConfig, EnemyState } from "./types";
import { randomFloat } from "./utils";

export interface EnemyRuntime {
  elapsedTime: number;
  camera: { position: Vector3 };
  spawnEnemyProjectile(origin: Vector3, direction: Vector3, damage: number): void;
  takePlayerDamage(rawDamage: number): void;
  pushFloatingText(position: Vector3, text: string, color: string): void;
  onEnemyKilled(enemy: Enemy): void;
  getPathWaypoint(from: Vector3, to: Vector3): Vector3 | null;
}

export class Enemy {
  public readonly id: number;
  public readonly mesh: Mesh;
  public readonly roomId: number;
  public readonly isBoss: boolean;
  public alive = true;
  public state: EnemyState = "Idle";
  public hp: number;
  public readonly maxHp: number;
  public rangedWeight = 0.32;

  private readonly speed: number;
  private readonly damage: number;
  private readonly meleeRange: number;
  private readonly detectionRange: number;
  private readonly attackCooldown: number;
  private readonly rangedCooldown: number;
  private home: Vector3;
  private wanderTarget: Vector3 | null = null;
  private lastAttackAt = -999;
  private lastRangedAt = -999;
  private lastPathAt = -999;
  private pathWaypoint: Vector3 | null = null;

  public constructor(id: number, scene: Scene, position: Vector3, config: EnemyConfig) {
    this.id = id;
    this.roomId = config.roomId;
    this.isBoss = config.kind === "boss";
    this.maxHp = config.hp;
    this.hp = config.hp;
    this.speed = config.speed;
    this.damage = config.damage;
    this.meleeRange = this.isBoss ? 2.8 : 2.1;
    this.detectionRange = this.isBoss ? 20 : 14;
    this.attackCooldown = this.isBoss ? 1.1 : 1.4;
    this.rangedCooldown = this.isBoss ? 1.8 : 2.2;
    this.home = position.clone();

    if (this.isBoss) {
      this.mesh = MeshBuilder.CreateSphere(`enemy_boss_${id}`, { diameter: 2.4 }, scene);
    } else {
      this.mesh = MeshBuilder.CreateCapsule(
        `enemy_${id}`,
        { height: 2.0, radius: config.kind === "elite" ? 0.62 : 0.5 },
        scene,
      );
    }

    this.mesh.position.copyFrom(position);
    this.mesh.position.y = this.isBoss ? 1.35 : 1.0;
    this.mesh.checkCollisions = true;
    this.mesh.ellipsoid = new Vector3(0.42, 0.95, 0.42);

    const material = new StandardMaterial(`enemy_mat_${id}`, scene);
    if (config.kind === "boss") {
      material.diffuseColor = new Color3(0.66, 0.13, 0.1);
      material.emissiveColor = new Color3(0.24, 0.06, 0.05);
    } else if (config.kind === "elite") {
      material.diffuseColor = new Color3(0.74, 0.5, 0.08);
      material.emissiveColor = new Color3(0.14, 0.1, 0.02);
    } else {
      material.diffuseColor = new Color3(0.62, 0.2, 0.16);
    }
    this.mesh.material = material;
  }

  public update(dt: number, game: EnemyRuntime): void {
    if (!this.alive) {
      return;
    }

    const playerPos = game.camera.position;
    const distance = Vector3.Distance(this.mesh.position, playerPos);

    if (!this.isBoss && this.hp <= this.maxHp * 0.2) {
      this.state = "Flee";
    }

    if (this.state === "Idle" && distance < this.detectionRange) {
      this.state = "Search";
    }

    if (this.state === "Search") {
      if (distance < this.detectionRange * 0.8) {
        this.state = "Chase";
      } else if (distance > this.detectionRange * 1.3) {
        this.state = "Idle";
      }
    }

    if (this.state === "Chase") {
      const attackRadius = this.chooseRanged(distance) ? 9.6 : this.meleeRange + 0.3;
      if (distance <= attackRadius) {
        this.state = "Attack";
      }
    }

    if (this.state === "Attack" && distance > 11) {
      this.state = "Chase";
    }

    switch (this.state) {
      case "Idle":
        this.wander(dt, 5.5);
        break;
      case "Search":
        this.wander(dt, 7.0);
        break;
      case "Chase":
        this.moveToward(this.resolvePathTarget(playerPos, game, 0.35), dt);
        break;
      case "Attack":
        this.attack(distance, game);
        break;
      case "Flee":
        this.moveAway(playerPos, dt, game);
        if (distance > 12) {
          this.state = "Search";
        }
        break;
      default:
        break;
    }
  }

  public takeDamage(amount: number, game: EnemyRuntime, color = "#ffdb6e"): void {
    if (!this.alive) {
      return;
    }

    this.hp -= amount;
    game.pushFloatingText(this.mesh.position.add(new Vector3(0, 1.8, 0)), `${Math.round(amount)}`, color);

    if (this.hp <= 0) {
      this.alive = false;
      this.mesh.dispose(false, true);
      game.onEnemyKilled(this);
      return;
    }

    if (!this.isBoss && this.hp < this.maxHp * 0.2) {
      this.state = "Flee";
    } else {
      this.state = "Chase";
    }
  }

  private chooseRanged(distance: number): boolean {
    if (distance < this.meleeRange * 1.3) {
      return false;
    }
    const weight = this.isBoss ? Math.max(this.rangedWeight, 0.45) : this.rangedWeight;
    return Math.random() < weight;
  }

  private attack(distance: number, game: EnemyRuntime): void {
    const now = game.elapsedTime;
    const playerPos = game.camera.position;
    const shouldRanged = this.chooseRanged(distance);

    if (shouldRanged && now - this.lastRangedAt >= this.rangedCooldown) {
      this.lastRangedAt = now;
      const origin = this.mesh.position.add(new Vector3(0, 1.1, 0));
      const dir = playerPos.subtract(origin);
      dir.y = 0;
      if (dir.lengthSquared() > 0.0001) {
        game.spawnEnemyProjectile(origin, dir.normalize(), this.damage * (this.isBoss ? 1.35 : 1));
      }
      return;
    }

    if (distance <= this.meleeRange && now - this.lastAttackAt >= this.attackCooldown) {
      this.lastAttackAt = now;
      game.takePlayerDamage(this.damage);
      return;
    }

    this.state = "Chase";
  }

  private wander(dt: number, radius: number): void {
    if (this.wanderTarget === null || Vector3.Distance(this.mesh.position, this.wanderTarget) < 0.8) {
      const offset = new Vector3(
        randomFloat(-radius, radius),
        0,
        randomFloat(-radius, radius),
      );
      this.wanderTarget = this.home.add(offset);
      this.wanderTarget.y = this.mesh.position.y;
    }

    this.moveToward(this.wanderTarget, dt, 0.55);
  }

  private moveToward(target: Vector3, dt: number, speedMul = 1): void {
    const step = target.subtract(this.mesh.position);
    step.y = 0;
    if (step.lengthSquared() < 0.0001) {
      return;
    }
    const velocity = step.normalize().scale(this.speed * speedMul * dt);
    this.mesh.moveWithCollisions(velocity);
    this.mesh.position.y = this.isBoss ? 1.35 : 1.0;
  }

  private moveAway(target: Vector3, dt: number, game: EnemyRuntime): void {
    const step = this.mesh.position.subtract(target);
    step.y = 0;
    if (step.lengthSquared() < 0.0001) {
      return;
    }
    const fleeTarget = this.mesh.position.add(step.normalize().scale(8));
    const navTarget = this.resolvePathTarget(fleeTarget, game, 0.45);
    this.moveToward(navTarget, dt, 1.2);
  }

  private resolvePathTarget(target: Vector3, game: EnemyRuntime, refresh: number): Vector3 {
    const now = game.elapsedTime;
    const needRefresh =
      this.pathWaypoint === null ||
      now - this.lastPathAt >= refresh ||
      Vector3.Distance(this.mesh.position, this.pathWaypoint) <= 0.8;

    if (needRefresh) {
      this.pathWaypoint = game.getPathWaypoint(this.mesh.position, target);
      this.lastPathAt = now;
    }

    return this.pathWaypoint ?? target;
  }
}
