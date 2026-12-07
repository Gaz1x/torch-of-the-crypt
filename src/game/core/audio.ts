import Phaser from 'phaser';
import type { GameSettings } from './settings';
import bossRoarUrl from '../../assets/audio/sfx/boss_roar.mp3';
import gameOverUrl from '../../assets/audio/sfx/game_over_bad_chest.wav';
import gameSuccessUrl from '../../assets/audio/sfx/game_success.mp3';
import hurtUrl from '../../assets/audio/sfx/hurt.mp3';
import levelUpUrl from '../../assets/audio/sfx/level_up.ogg';
import shootUrl from '../../assets/audio/sfx/shoot.mp3';
import uiClickUrl from '../../assets/audio/sfx/ui_click.ogg';

// ============================================================================
// ЗВУК
// Базовые громкости намеренно ниже единицы: ползунок в настройках должен
// оставлять запас в обе стороны, а не упираться в максимум уже на 50%.
// ============================================================================

export const AUDIO_BASE = {
  MUSIC: 0.45,
  SFX: 0.6,
} as const;

/** Файлы эффектов и их относительная громкость внутри общего канала. */
export const SFX_ASSETS = {
  uiClick: { url: uiClickUrl, gain: 0.35 },
  shoot: { url: shootUrl, gain: 0.22 },
  hurt: { url: hurtUrl, gain: 0.65 },
  bossRoar: { url: bossRoarUrl, gain: 0.75 },
  levelUp: { url: levelUpUrl, gain: 0.55 },
  gameOver: { url: gameOverUrl, gain: 0.7 },
  gameSuccess: { url: gameSuccessUrl, gain: 0.7 },
} as const;

export type SfxKey = keyof typeof SFX_ASSETS;

let masterGain: number = AUDIO_BASE.SFX;

/** Запоминает громкость эффектов из настроек, чтобы playSfx не читал их сам. */
export function applySfxSettings(settings: GameSettings): void {
  masterGain = settings.muted ? 0 : settings.sfxVolume * AUDIO_BASE.SFX;
}

/** Итоговая громкость музыки с учётом базового понижения. */
export function musicVolume(settings: GameSettings): number {
  return settings.muted ? 0 : settings.musicVolume * AUDIO_BASE.MUSIC;
}

/** Проигрывает эффект, если канал не выключен. */
export function playSfx(scene: Phaser.Scene, key: SfxKey): void {
  const volume = Phaser.Math.Clamp(masterGain * SFX_ASSETS[key].gain, 0, 1);
  if (volume <= 0.001) return;
  scene.sound.play(key, { volume });
}
