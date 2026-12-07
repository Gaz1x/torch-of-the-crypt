import Phaser from 'phaser';
import type { GameSettings } from './settings';
import { setSynthGain } from './synth';
import bossRoarUrl from '../../assets/audio/sfx/boss_roar.mp3';
import gameOverUrl from '../../assets/audio/sfx/game_over_bad_chest.wav';
import gameSuccessUrl from '../../assets/audio/sfx/game_success.mp3';
import hurtUrl from '../../assets/audio/sfx/hurt.mp3';
import levelUpUrl from '../../assets/audio/sfx/level_up.ogg';
import uiClickUrl from '../../assets/audio/sfx/ui_click.ogg';

// ============================================================================
// ЗВУК
// Громкость файлов выровнена заранее скриптом scripts/normalize-audio.ps1:
// эффекты приведены к -16 LUFS, музыка к -18 LUFS, то есть на 2 дБ (примерно
// 20%) тише. Поэтому здесь у всех эффектов gain = 1: подгонять громкость
// повторно в коде не нужно, иначе поправка применится дважды.
// Базовые значения ниже единицы оставляют ползункам запас вверх.
// ============================================================================

export const AUDIO_BASE = {
  MUSIC: 0.6,
  SFX: 0.6,
} as const;

/** Файлы эффектов. Громкость каждого уже выровнена в самом файле. */
export const SFX_ASSETS = {
  uiClick: { url: uiClickUrl, gain: 1 },
  hurt: { url: hurtUrl, gain: 1 },
  bossRoar: { url: bossRoarUrl, gain: 1 },
  levelUp: { url: levelUpUrl, gain: 1 },
  gameOver: { url: gameOverUrl, gain: 1 },
  gameSuccess: { url: gameSuccessUrl, gain: 1 },
} as const;

export type SfxKey = keyof typeof SFX_ASSETS;

let masterGain: number = AUDIO_BASE.SFX;

/** Запоминает громкость эффектов из настроек, чтобы playSfx не читал их сам. */
export function applySfxSettings(settings: GameSettings): void {
  masterGain = settings.muted ? 0 : settings.sfxVolume * AUDIO_BASE.SFX;
  // Синтезированные звуки живут в своей шине — ей нужна та же громкость.
  setSynthGain(masterGain);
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
