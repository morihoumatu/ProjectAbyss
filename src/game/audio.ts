import type { WeaponType } from "./types";
import { assetUrl } from "./assets";

type SfxName = "hit" | "hurt" | "interact" | "enemyRanged";
type WeaponAction = "attack" | "skill" | "ultimate" | "switch";

export class GameAudio {
  private unlocked = false;
  private readonly bgm: HTMLAudioElement;
  private readonly sfxBanks: Record<SfxName, HTMLAudioElement>;
  private readonly weaponBanks: Record<WeaponAction, Record<WeaponType, HTMLAudioElement>>;
  private readonly sfxVolume: Record<SfxName, number> = {
    hit: 0.24,
    hurt: 0.22,
    interact: 0.22,
    enemyRanged: 0.2,
  };
  private readonly weaponVolume: Record<WeaponAction, number> = {
    attack: 0.24,
    skill: 0.28,
    ultimate: 0.34,
    switch: 0.18,
  };

  public constructor() {
    this.bgm = new Audio(assetUrl("assets/audio/bgm.ogg"));
    this.bgm.loop = true;
    this.bgm.volume = 0.18;
    this.bgm.preload = "auto";

    this.sfxBanks = {
      hit: new Audio(assetUrl("assets/audio/hit.ogg")),
      hurt: new Audio(assetUrl("assets/audio/hurt.ogg")),
      interact: new Audio(assetUrl("assets/audio/interact.ogg")),
      enemyRanged: new Audio(assetUrl("assets/audio/ranged.ogg")),
    };

    this.weaponBanks = {
      attack: {
        sword: new Audio(assetUrl("assets/audio/weapons/sword_attack.wav")),
        greatsword: new Audio(assetUrl("assets/audio/weapons/greatsword_attack.wav")),
        dagger: new Audio(assetUrl("assets/audio/weapons/dagger_attack.wav")),
        bow: new Audio(assetUrl("assets/audio/weapons/bow_attack.wav")),
        staff: new Audio(assetUrl("assets/audio/weapons/staff_attack.mp3")),
      },
      skill: {
        sword: new Audio(assetUrl("assets/audio/weapons/sword_skill.wav")),
        greatsword: new Audio(assetUrl("assets/audio/weapons/greatsword_skill.wav")),
        dagger: new Audio(assetUrl("assets/audio/weapons/dagger_skill.mp3")),
        bow: new Audio(assetUrl("assets/audio/weapons/bow_skill.mp3")),
        staff: new Audio(assetUrl("assets/audio/weapons/staff_skill.wav")),
      },
      ultimate: {
        sword: new Audio(assetUrl("assets/audio/weapons/sword_ultimate.mp3")),
        greatsword: new Audio(assetUrl("assets/audio/weapons/greatsword_ultimate.wav")),
        dagger: new Audio(assetUrl("assets/audio/weapons/dagger_ultimate.wav")),
        bow: new Audio(assetUrl("assets/audio/weapons/bow_ultimate.wav")),
        staff: new Audio(assetUrl("assets/audio/weapons/staff_ultimate.mp3")),
      },
      switch: {
        sword: new Audio(assetUrl("assets/audio/weapons/sword_switch.wav")),
        greatsword: new Audio(assetUrl("assets/audio/weapons/greatsword_switch.wav")),
        dagger: new Audio(assetUrl("assets/audio/weapons/dagger_switch.mp3")),
        bow: new Audio(assetUrl("assets/audio/weapons/bow_switch.wav")),
        staff: new Audio(assetUrl("assets/audio/weapons/staff_switch.wav")),
      },
    };

    for (const sfx of Object.values(this.sfxBanks)) {
      sfx.preload = "auto";
    }
    for (const action of Object.values(this.weaponBanks)) {
      for (const sfx of Object.values(action)) {
        sfx.preload = "auto";
      }
    }
  }

  public unlock(): void {
    if (this.unlocked) {
      return;
    }
    this.unlocked = true;
    this.bgm.play().catch(() => {
      return;
    });
  }

  public play(name: SfxName): void {
    if (!this.unlocked) {
      return;
    }
    const base = this.sfxBanks[name];
    const cloned = base.cloneNode(true) as HTMLAudioElement;
    cloned.volume = this.sfxVolume[name];
    void cloned.play().catch(() => {
      return;
    });
  }

  public playWeapon(weapon: WeaponType, action: WeaponAction): void {
    if (!this.unlocked) {
      return;
    }
    const base = this.weaponBanks[action][weapon];
    const cloned = base.cloneNode(true) as HTMLAudioElement;
    cloned.volume = this.weaponVolume[action];
    void cloned.play().catch(() => {
      return;
    });
  }

  public stop(): void {
    this.bgm.pause();
    this.bgm.currentTime = 0;
  }
}
