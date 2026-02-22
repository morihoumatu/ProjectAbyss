import type { WeaponType } from "./types";

export interface WeaponProfile {
  type: WeaponType;
  label: string;
  attackCooldown: number;
  attackRange: number;
  attackDamageMul: number;
  attackConeDot: number;
  critBonus: number;
  projectileSpeed: number;
  ranged: boolean;
  skillCooldownMul: number;
  ultimateCooldownMul: number;
}

export const WEAPON_ORDER: WeaponType[] = [
  "sword",
  "greatsword",
  "dagger",
  "bow",
  "staff",
];

export const WEAPON_PROFILES: Record<WeaponType, WeaponProfile> = {
  sword: {
    type: "sword",
    label: "Sword",
    attackCooldown: 0.36,
    attackRange: 3.1,
    attackDamageMul: 1.0,
    attackConeDot: 0.2,
    critBonus: 0,
    projectileSpeed: 0,
    ranged: false,
    skillCooldownMul: 1,
    ultimateCooldownMul: 1,
  },
  greatsword: {
    type: "greatsword",
    label: "Greatsword",
    attackCooldown: 0.62,
    attackRange: 3.8,
    attackDamageMul: 1.65,
    attackConeDot: -0.05,
    critBonus: -0.03,
    projectileSpeed: 0,
    ranged: false,
    skillCooldownMul: 1.05,
    ultimateCooldownMul: 1.1,
  },
  dagger: {
    type: "dagger",
    label: "Dagger",
    attackCooldown: 0.22,
    attackRange: 2.6,
    attackDamageMul: 0.78,
    attackConeDot: 0.35,
    critBonus: 0.16,
    projectileSpeed: 0,
    ranged: false,
    skillCooldownMul: 0.85,
    ultimateCooldownMul: 0.9,
  },
  bow: {
    type: "bow",
    label: "Bow",
    attackCooldown: 0.44,
    attackRange: 18,
    attackDamageMul: 0.96,
    attackConeDot: -1,
    critBonus: 0.02,
    projectileSpeed: 22,
    ranged: true,
    skillCooldownMul: 0.95,
    ultimateCooldownMul: 1,
  },
  staff: {
    type: "staff",
    label: "Magic Staff",
    attackCooldown: 0.54,
    attackRange: 15,
    attackDamageMul: 1.08,
    attackConeDot: -1,
    critBonus: 0.05,
    projectileSpeed: 18,
    ranged: true,
    skillCooldownMul: 1,
    ultimateCooldownMul: 1.05,
  },
};

export function getWeaponByDigit(code: string): WeaponType | null {
  switch (code) {
    case "Digit1":
      return "sword";
    case "Digit2":
      return "greatsword";
    case "Digit3":
      return "dagger";
    case "Digit4":
      return "bow";
    case "Digit5":
      return "staff";
    default:
      return null;
  }
}
