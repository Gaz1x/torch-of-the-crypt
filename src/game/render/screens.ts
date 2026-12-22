import Phaser from 'phaser';
import {
  calculateRank,
  RANK_TITLES,
  VICTORY_RANKS,
  type Profile,
  type RankLetter,
  type RankResult,
} from '../core/profile';
import {
  DEFAULT_SETTINGS,
  type AimAssistLevel,
  type GameSettings,
} from '../core/settings';
import { track } from '../core/analytics';
import { playSynth } from '../core/synth';
import type { BoonDefinition, BoonKey, BoonRarity } from '../core/boons';
import {
  getUpgradeCost,
  getUpgradeMaxLevel,
  UPGRADE_ORDER,
  UPGRADE_SPECIAL_VALUES,
  UPGRADES,
  type UpgradeKey,
} from '../core/upgrades';
import { getMastery, MASTERY_STEPS } from '../core/mastery';
import { getDepthEffects, MAX_DEPTH } from '../core/depth';
import { ACHIEVEMENTS, countUnlocked, getAchievement } from '../core/achievements';
import {
  getNextPalette,
  getPalette,
  isPaletteUnlocked,
  PALETTES,
} from '../core/cosmetics';
import { BESTIARY_ENTRIES, countDiscovered } from '../core/bestiary';
import { GAME_CONFIG, type EnemyTypeKey } from '../core/gameConfig';
import { BOSS_CONFIG, type BossTypeKey } from '../core/bosses';
import { LEVELS } from '../core/waves';
import {
  GUARD_CLASS_ORDER,
  GUARD_CLASSES,
  type GuardClassKey,
} from '../core/guardClasses';
import {
  DAILY_ECHO_BONUS,
  formatDailyKey,
  getDailyKey,
  getDailyRun,
} from '../core/daily';
import { createEnemyVisual } from './enemyArt';
import { createBossVisual } from './bossArt';
import { applyPlayerPalette, createPlayer } from './playerArt';
import {
  getTrialMultiplier,
  TRIAL_ORDER,
  TRIALS,
  type TrialKey,
} from '../core/trials';
import { drawHubBackground } from './hubBackground';
import {
  createButton,
  createDivider,
  createIcon,
  createMedallion,
  createPanel,
  createSlider,
  createVignette,
  ensureGlowTexture,
  spawnEmbers,
  UI_COLORS,
  UI_FONT,
  type IconKind,
} from './uiKit';

// ============================================================================
// ЭКРАНЫ (лагерь, улучшения, памятка, пауза, победа и поражение)
// Вёрстка рассчитана сразу на 1280×720. Вся статистика и очистка поля
// остаются в GameScene — здесь только отрисовка.
// ============================================================================

const FLOOR_ROMAN = ['I', 'II', 'III'] as const;
const LEVEL_ROMAN = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X'] as const;
const WORLD_WIDTH = GAME_CONFIG.WORLD.WIDTH;
const WORLD_HEIGHT = GAME_CONFIG.WORLD.HEIGHT;

/** На сенсорных экранах подсказки про клавиши заменяются на жесты. */
export function isTouchUi(): boolean {
  return typeof window.matchMedia === 'function'
    ? window.matchMedia('(pointer: coarse)').matches
    : false;
}

// ============================================================================
// РЕЕСТР ОТКРЫТЫХ ОКОН
// ESC на компьютере сначала закрывает верхнее окно и только потом ставит
// паузу. Запись удаляется вместе с контейнером, чтобы после перерисовки
// лагеря реестр не держал уничтоженные объекты.
// ============================================================================

interface OpenModalEntry {
  container: Phaser.GameObjects.Container;
  close: () => void;
}

const openModals: OpenModalEntry[] = [];

function registerModal(container: Phaser.GameObjects.Container, close: () => void): void {
  openModals.push({ container, close });
  container.once('destroy', () => {
    const index = openModals.findIndex((entry) => entry.container === container);
    if (index >= 0) openModals.splice(index, 1);
  });
}

/** Закрывает верхнее видимое окно. Возвращает true, если что-то закрыли. */
export function closeTopModal(): boolean {
  for (let i = openModals.length - 1; i >= 0; i--) {
    const entry = openModals[i];
    if (!entry.container.active) {
      openModals.splice(i, 1);
      continue;
    }
    if (entry.container.visible && entry.container.alpha > 0.05) {
      entry.close();
      return true;
    }
  }
  return false;
}

/** Маленький крестик в правом верхнем углу панели. */
function createCloseX(
  scene: Phaser.Scene,
  x: number,
  y: number,
  onClose: () => void
): Phaser.GameObjects.Container {
  return createButton(scene, x, y, 34, 34, '×', {
    variant: 'ghost',
    accent: UI_COLORS.brass,
    accentHex: '#f0c674',
    onClick: onClose,
    fontSize: 20,
  }).container;
}

/** Клик по затемнению вне панели закрывает окно. */
function addBackdropClose(
  backdrop: Phaser.GameObjects.Rectangle,
  panel: { left: number; top: number; right: number; bottom: number },
  close: () => void
): void {
  backdrop.on('pointerup', (pointer: Phaser.Input.Pointer) => {
    const inside =
      pointer.worldX >= panel.left &&
      pointer.worldX <= panel.right &&
      pointer.worldY >= panel.top &&
      pointer.worldY <= panel.bottom;
    if (!inside) close();
  });
}


/** «II / III» — этап, на котором закончился спуск. */
function formatFloor(floor: number): string {
  return `${FLOOR_ROMAN[floor - 1] ?? 'I'} / ${FLOOR_ROMAN[FLOOR_ROMAN.length - 1]}`;
}

/**
 * Шеврон для селектора локаций. Тонкий штрих (2 px) совпадает по весу
 * с рамками панелей и не спорит с подписью. direction: -1 — влево, 1 — вправо.
 */
function createChevron(scene: Phaser.Scene, direction: number): Phaser.GameObjects.Graphics {
  const graphics = scene.add.graphics();
  const back = -direction * 4;
  const tip = direction * 3.5;
  graphics.lineStyle(2, UI_COLORS.brassBright, 1);
  graphics.beginPath();
  graphics.moveTo(back, -6.5);
  graphics.lineTo(tip, 0);
  graphics.lineTo(back, 6.5);
  graphics.strokePath();
  return graphics;
}

/**
 * Сегмент-стрелка внутри полоски выбора локации. Виден только шеврон,
 * а зона нажатия шире него — под палец. Плашки и тени не рисуются,
 * чтобы стрелки не выглядели отдельными кнопками.
 */
function createLevelArrow(
  scene: Phaser.Scene,
  direction: number,
  onClick: () => void,
  offset = 140
): { container: Phaser.GameObjects.Container; hit: Phaser.GameObjects.Rectangle } {
  const container = scene.add.container(direction * offset, 0);
  const chevron = createChevron(scene, direction).setAlpha(0.7);
  const hit = scene.add
    .rectangle(0, 0, 40, 30, 0x000000, 0)
    .setInteractive({ useHandCursor: true });

  hit.on('pointerover', () => chevron.setAlpha(1));
  hit.on('pointerout', () => chevron.setAlpha(0.7));
  hit.on('pointerdown', () => chevron.setAlpha(0.5));
  hit.on('pointerup', () => {
    chevron.setAlpha(1);
    onClick();
  });

  container.add([hit, chevron]);
  return { container, hit };
}

/** Лучшее время локации: «—», секунды или «м:сс». */
function formatRunTime(seconds: number): string {
  if (seconds <= 0) return '—';
  if (seconds < 60) return `${Math.round(seconds)}с`;
  const whole = Math.floor(seconds);
  return `${Math.floor(whole / 60)}:${String(whole % 60).padStart(2, '0')}`;
}

/** «1 240» — разряды через пробел, чтобы числа читались с одного взгляда. */
function formatNumber(value: number): string {
  return Math.max(0, Math.round(value)).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
}

interface RankStyle {
  accent: number;
  hex: string;
}

/** Цвета рангов: от стали к белому пламени. */
const RANK_STYLES: Record<RankLetter, RankStyle> = {
  B: { accent: 0x94a3b8, hex: '#94a3b8' },
  A: { accent: 0x38bdf8, hex: '#7dd3fc' },
  S: { accent: 0xfbbf24, hex: '#fbbf24' },
  SS: { accent: 0xfb923c, hex: '#fb923c' },
  'SS+': { accent: 0xf87171, hex: '#f87171' },
  SSS: { accent: 0xa78bfa, hex: '#a78bfa' },
  'SSS+': { accent: 0xe2e8f0, hex: '#e2e8f0' },
};

/** Длинный ранг не должен вылезать за медальон: уменьшаем кегль. */
function rankFontSize(letter: string, base: number, step: number): number {
  return Math.max(16, base - (letter.length - 1) * step);
}

/** Статистика, показываемая на экране победы или поражения. */
export interface GameOverStats {
  score: number;
  killsCount: number;
  survivalTime: number;
  manaCollected: number;
  accuracy: number;
  wave: number;
  wavesTotal: number;
  /** Номер этажа, на котором закончился спуск (1–3). */
  floor: number;
  /** Глубина спуска (0 — обычная, до 5). */
  depth: number;
  bossesKilled: number;
  hp: number;
  maxHp: number;
  /** Сколько Эха принёс этот спуск. */
  echoGained: number;
  /** Множитель Эха за спуск (улучшение, мастерство и локация): 1 — без бонусов. */
  echoMultiplier: number;
  /** Множитель очков за включённые испытания: 1 — без испытаний. */
  trialMultiplier: number;
  /** Сколько испытаний было включено на старте спуска. */
  trialsCount: number;
  /** Сколько Эха всего накоплено в профиле. */
  echoTotal: number;
  victory: boolean;
  /** Спуск был ежедневным: на итогах показываем отдельную отметку. */
  daily: boolean;
  /** Номер локации, открытой этой победой (если открылась новая). */
  newlyUnlockedLevel: number | null;
  /** Достижения, открытые именно этим спуском. */
  newAchievements: string[];
}

/** Выбор локации на главном экране. */
export interface LevelSelectState {
  /** Выбранная локация (0 — первая). */
  index: number;
  /** Сколько локаций открыто. */
  unlocked: number;
  /** Названия всех локаций по порядку. */
  levels: string[];
  onChange: (index: number) => void;
  /** Выбранная глубина спуска в текущей локации. */
  depth: number;
  /** Максимально открытая глубина по каждой локации. */
  maxDepths: number[];
  onDepthChange: (depth: number) => void;
}

/** Выбор класса стража перед спуском: живёт в GameScene, экран только рисует. */
export interface ClassSelectState {
  selected: GuardClassKey;
  onChange: (key: GuardClassKey) => void;
}

/** Настройки живут в GameScene, экраны только показывают их и меняют. */
export interface SettingsController {
  settings: GameSettings;
  update: (next: GameSettings) => void;
}

/** Профиль и покупки тоже живут в GameScene, хаб только вызывает их. */
export interface ProfileController {
  getProfile: () => Profile;
  buyUpgrade: (key: UpgradeKey) => { ok: boolean; message: string };
  setTrials: (trials: TrialKey[]) => void;
  selectAppearance: (id: string) => void;
  /** Запускает ежедневный спуск, если попытка ещё не потрачена. */
  startDaily: () => void;
}

/** Затемнение, виньетка и угли — общий фон всех меню. */
function createScreenBase(
  scene: Phaser.Scene,
  overlay: Phaser.GameObjects.Container,
  accent: number
): Phaser.GameObjects.Container {
  const screen = scene.add.container(0, 0);
  const backdrop = scene.add.container(0, 0);
  const width = WORLD_WIDTH;
  const height = WORLD_HEIGHT;

  const dim = scene.add.rectangle(width / 2, height / 2, width, height, UI_COLORS.void, 0.72);
  const vignette = createVignette(scene, width, height, UI_COLORS.void, 0.85);
  const glow = scene.add.circle(width / 2, height / 2, 300, accent, 0.05);

  backdrop.add([dim, vignette, glow]);
  spawnEmbers(scene, backdrop, width, height, 26);

  // Фон проявляется мягко, а карточка поверх него выезжает отдельно.
  backdrop.setAlpha(0);
  scene.tweens.add({
    targets: backdrop,
    alpha: 1,
    duration: 320,
    ease: 'Quad.easeOut',
  });

  screen.add(backdrop);
  overlay.add(screen);
  return screen;
}

function animateCardIn(scene: Phaser.Scene, card: Phaser.GameObjects.Container): void {
  const targetY = card.y;
  card.setY(targetY + 18);
  card.setAlpha(0);
  card.setScale(0.95);

  scene.tweens.add({
    targets: card,
    y: targetY,
    alpha: 1,
    scale: 1,
    duration: 320,
    ease: 'Cubic.easeOut',
  });
}

// ============================================================================
// СТАРТОВЫЙ ЭКРАН
// ============================================================================

interface HelpModal {
  open: () => void;
}

function createHelpModal(scene: Phaser.Scene, screen: Phaser.GameObjects.Container): HelpModal {
  const modal = scene.add.container(WORLD_WIDTH / 2, WORLD_HEIGHT / 2);
  modal.setVisible(false).setAlpha(0);

  const backdrop = scene.add.rectangle(
    0,
    0,
    WORLD_WIDTH * 1.1,
    WORLD_HEIGHT * 1.1,
    UI_COLORS.void,
    0.6
  ).setInteractive();
  modal.add(backdrop);

  const panel = createPanel(scene, -420, -300, 840, 600, UI_COLORS.mana);
  modal.add(panel);

  const title = scene.add.text(0, -260, 'ПАМЯТКА СТРАЖА', {
    fontFamily: UI_FONT.display,
    fontSize: '26px',
    fontStyle: 'bold',
    color: '#dbeafe',
    letterSpacing: 1,
  }).setOrigin(0.5);

  const divider = createDivider(scene, 0, -226, 560, UI_COLORS.mana);

  const headers = (x: number, y: number, text: string): Phaser.GameObjects.Text =>
    scene.add.text(x, y, text, {
      fontFamily: UI_FONT.body,
      fontSize: '11px',
      fontStyle: 'bold',
      color: '#7dd3fc',
      letterSpacing: 2,
    });

  const body = (x: number, y: number, text: string): Phaser.GameObjects.Text =>
    scene.add.text(x, y, text, {
      fontFamily: UI_FONT.body,
      fontSize: '12px',
      color: '#c3cedd',
      lineSpacing: 4,
      wordWrap: { width: 360 },
    });

  const leftX = -380;
  const rightX = 20;
  const rows: Phaser.GameObjects.GameObject[] = [];
  let cursor = -196;

  // Разделитель ставится по фактической высоте самого длинного текста ряда,
  // поэтому перенос строк больше не наезжает на линии и кнопку.
  const addRow = (
    leftTitle: string,
    leftText: string,
    rightTitle: string,
    rightText: string
  ): void => {
    const leftHeader = headers(leftX, cursor, leftTitle);
    const rightHeader = headers(rightX, cursor, rightTitle);
    const bodyTop = cursor + 22;
    const leftBody = body(leftX, bodyTop, leftText);
    const rightBody = body(rightX, bodyTop, rightText);
    const bottom = Math.max(leftBody.y + leftBody.height, rightBody.y + rightBody.height);
    const dividerY = bottom + 16;
    const rowDivider = createDivider(scene, 0, dividerY, 660, UI_COLORS.mana);

    rows.push(leftHeader, rightHeader, leftBody, rightBody, rowDivider);
    cursor = dividerY + 16;
  };

  // Ряд 1: управление и свет.
  addRow(
    'УПРАВЛЕНИЕ',
    isTouchUi()
      ? 'Левая половина — стик движения\n' +
          'Правая — прицел, огонь и линия прицела\n' +
          'Рывок слева, вспышка справа — ниже HUD\n' +
          'Помощь прицела — в настройках\n' +
          'Пауза — кнопка II в HUD'
      : 'WASD или стрелки — движение\n' +
          'Мышь — прицел, ЛКМ или Пробел — выстрел\n' +
          'Shift — рывок, Q — вспышка факела\n' +
          'ESC — пауза',
    'СВЕТ И ФАЗЫ',
    'Светлый круг 200 px замедляет теней\n' +
      'Во тьме свет 90 px и −15% скорости\n' +
      'Факел гаснет на 25 очках, возвращается на 15'
  );

  // Ряд 2: бой и типы теней.
  addRow(
    'БОЙ И МАНА',
    '4 HP · выстрел 15 маны · перезарядка 0,42 с\n' +
      'Мана восстанавливается на 6 в секунду\n' +
      'После урона — 1 с неуязвимости\n' +
      'Касание врага бьёт не чаще раза в 1,2 с',
    'ТЕНИ',
    'Плевуны, стражи, жрецы и жнецы бьют издалека\n' +
      'Мученики и светоеды взрываются после фитиля\n' +
      'Переписчики телепортируются, шлаковики льют лужи\n' +
      'Элиты крепче, быстрее и дают больше наград'
  );

  // Ряд 3: спуск и долгий прогресс.
  addRow(
    'СПУСК И ДАРЫ',
    'Три этажа по три волны, затем босс локации\n' +
      'Последняя волна этажа — ритуал\n' +
      'Глубина 0–5: крепче тени, больше Эха\n' +
      'После этажа — один из трёх даров',
    'ЭХО, ЛАГЕРЬ И ПРОГРЕСС',
    'Эхо = (очки / 2 + 20 за босса) × множители\n' +
      'Победа — полностью, смерть — половина\n' +
      'Множители: локация, глубина, мастерство, «Спуск дня»\n' +
      '8 улучшений · 24 достижения · 27 записей · ранги A–SSS+'
  );

  const closeButton = createButton(scene, 0, 268, 220, 46, 'ЗАКРЫТЬ', {
    variant: 'secondary',
    onClick: () => close(),
    fontSize: 14,
  });
  const closeX = createCloseX(scene, 398, -272, () => close());

  modal.add([title, divider, ...rows, closeX, closeButton.container]);
  screen.add(modal);

  addBackdropClose(
    backdrop,
    { left: 220, top: 60, right: 1060, bottom: 660 },
    () => close()
  );
  registerModal(modal, () => close());

  const open = (): void => {
    modal.setVisible(true);
    modal.setAlpha(0);
    modal.setScale(0.96);
    scene.tweens.add({
      targets: modal,
      alpha: 1,
      scale: 1,
      duration: 240,
      ease: 'Cubic.easeOut',
    });
  };

  function close(): void {
    scene.tweens.add({
      targets: modal,
      alpha: 0,
      duration: 140,
      onComplete: () => modal.setVisible(false),
    });
  }

  return { open };
}

// ============================================================================
// НАСТРОЙКИ
// ============================================================================

interface SettingsModal {
  open: () => void;
}

function createSettingsModal(
  scene: Phaser.Scene,
  screen: Phaser.GameObjects.Container,
  controller: SettingsController
): SettingsModal {
  const width = WORLD_WIDTH;
  const height = WORLD_HEIGHT;
  // На телефоне добавляется строка помощи прицела, поэтому панель выше.
  const touch = isTouchUi();
  const panelHeight = touch ? 475 : 455;
  const muteY = touch ? 526 : 486;
  const buttonsY = touch ? 582 : 554;

  // Контейнер стоит в (0, 0), чтобы координаты слайдеров совпадали
  // с мировыми координатами указателя.
  const modal = scene.add.container(0, 0);
  modal.setVisible(false).setAlpha(0);

  const backdrop = scene.add
    .rectangle(width / 2, height / 2, width, height, UI_COLORS.void, 0.6)
    .setInteractive();
  modal.add(backdrop);

  const panel = createPanel(scene, 330, 145, 620, panelHeight, UI_COLORS.mana);
  modal.add(panel);

  const title = scene.add.text(width / 2, 192, 'НАСТРОЙКИ', {
    fontFamily: UI_FONT.display,
    fontSize: '30px',
    fontStyle: 'bold',
    color: '#dbeafe',
    letterSpacing: 2,
  }).setOrigin(0.5);

  const divider = createDivider(scene, width / 2, 226, 400, UI_COLORS.mana);

  const labelColor = '#7dd3fc';
  const valueColor = '#e2e8f0';

  const makeLabel = (y: number, text: string): Phaser.GameObjects.Text =>
    scene.add.text(430, y, text, {
      fontFamily: UI_FONT.body,
      fontSize: '11px',
      fontStyle: 'bold',
      color: labelColor,
      letterSpacing: 2,
    }).setOrigin(0, 0.5);

  const makeValue = (y: number): Phaser.GameObjects.Text =>
    scene.add.text(850, y, '', {
      fontFamily: UI_FONT.body,
      fontSize: '13px',
      fontStyle: 'bold',
      color: valueColor,
    }).setOrigin(1, 0.5);

  const musicLabel = makeLabel(288, 'МУЗЫКА');
  const musicValue = makeValue(288);
  const sfxLabel = makeLabel(376, 'ЗВУКИ');
  const sfxValue = makeValue(376);

  let current: GameSettings = { ...controller.settings };

  const refreshValues = (): void => {
    musicValue.setText(`${Math.round(current.musicVolume * 100)}%`);
    sfxValue.setText(`${Math.round(current.sfxVolume * 100)}%`);
  };

  const AIM_LABELS: Record<AimAssistLevel, string> = {
    off: 'ВЫКЛ',
    weak: 'СЛАБАЯ',
    strong: 'СИЛЬНАЯ',
  };
  const AIM_ORDER: AimAssistLevel[] = ['off', 'weak', 'strong'];
  let aimButton: ReturnType<typeof createButton> | null = null;

  const refreshAim = (): void => {
    aimButton?.label.setText(`ПОМОЩЬ ПРИЦЕЛА: ${AIM_LABELS[current.aimAssist]}`);
  };

  const apply = (next: GameSettings): void => {
    current = next;
    refreshValues();
    controller.update(current);
  };

  const musicSlider = createSlider(scene, width / 2, 322, 360, {
    value: current.musicVolume,
    accent: UI_COLORS.ember,
    onChange: (value) => apply({ ...current, musicVolume: value }),
  });

  const sfxSlider = createSlider(scene, width / 2, 410, 360, {
    value: current.sfxVolume,
    accent: UI_COLORS.mana,
    onChange: (value) => apply({ ...current, sfxVolume: value }),
  });

  if (touch) {
    aimButton = createButton(scene, width / 2, 470, 360, 38, '', {
      variant: 'ghost',
      accent: UI_COLORS.mana,
      accentHex: '#7dd3fc',
      onClick: () => {
        const next = AIM_ORDER[(AIM_ORDER.indexOf(current.aimAssist) + 1) % AIM_ORDER.length];
        current = { ...current, aimAssist: next };
        refreshAim();
        controller.update(current);
      },
      fontSize: 12,
    });
  }

  const muteButton = createButton(scene, width / 2, muteY, 280, 44, '', {
    variant: 'secondary',
    onClick: () => {
      current = { ...current, muted: !current.muted };
      refreshMute();
      controller.update(current);
    },
    fontSize: 13,
  });

  function refreshMute(): void {
    muteButton.label.setText(current.muted ? 'ЗВУК ВЫКЛЮЧЕН' : 'ЗВУК ВКЛЮЧЁН');
    muteButton.label.setColor(current.muted ? '#fca5a5' : '#e2e8f0');
  }

  const resetButton = createButton(scene, width / 2 - 130, buttonsY, 220, 46, 'СБРОСИТЬ', {
    variant: 'ghost',
    accent: UI_COLORS.brass,
    accentHex: '#f0c674',
    onClick: () => {
      current = { ...DEFAULT_SETTINGS };
      musicSlider.setValue(current.musicVolume);
      sfxSlider.setValue(current.sfxVolume);
      refreshValues();
      refreshMute();
      refreshAim();
      controller.update(current);
    },
    fontSize: 12,
  });

  const closeButton = createButton(scene, width / 2 + 130, buttonsY, 220, 46, 'ЗАКРЫТЬ', {
    variant: 'secondary',
    onClick: () => close(),
    fontSize: 13,
  });
  const closeX = createCloseX(scene, 928, 170, () => close());

  modal.add([
    title,
    divider,
    musicLabel,
    musicValue,
    sfxLabel,
    sfxValue,
    musicSlider.container,
    sfxSlider.container,
    muteButton.container,
    resetButton.container,
    closeButton.container,
    closeX,
  ]);
  if (aimButton) modal.add(aimButton.container);
  screen.add(modal);

  addBackdropClose(
    backdrop,
    { left: 330, top: 145, right: 950, bottom: 145 + panelHeight },
    () => close()
  );
  registerModal(modal, () => close());

  refreshValues();
  refreshMute();
  refreshAim();

  const open = (): void => {
    current = { ...controller.settings };
    musicSlider.setValue(current.musicVolume);
    sfxSlider.setValue(current.sfxVolume);
    refreshValues();
    refreshMute();
    refreshAim();
    modal.setVisible(true);
    modal.setAlpha(0);
    scene.tweens.add({
      targets: modal,
      alpha: 1,
      duration: 220,
      ease: 'Quad.easeOut',
    });
  };

  function close(): void {
    scene.tweens.add({
      targets: modal,
      alpha: 0,
      duration: 140,
      onComplete: () => modal.setVisible(false),
    });
  }

  return { open };
}

// ============================================================================
// УЛУЧШЕНИЯ
// ============================================================================

interface UpgradesModal {
  open: () => void;
}

interface UpgradeCardRef {
  key: UpgradeKey;
  container: Phaser.GameObjects.Container;
  baseY: number;
  levelText: Phaser.GameObjects.Text;
  specialText: Phaser.GameObjects.Text | null;
  buyButton: ReturnType<typeof createButton>;
}

function createUpgradesModal(
  scene: Phaser.Scene,
  screen: Phaser.GameObjects.Container,
  controller: ProfileController,
  onProfileChanged: () => void
): UpgradesModal {
  const width = WORLD_WIDTH;
  const height = WORLD_HEIGHT;
  const modal = scene.add.container(0, 0).setVisible(false).setAlpha(0);

  const backdrop = scene.add
    .rectangle(width / 2, height / 2, width, height, UI_COLORS.void, 0.72)
    .setInteractive();
  modal.add(backdrop);

  const panel = createPanel(scene, 160, 48, 960, 624, UI_COLORS.ember, { glow: true });
  modal.add(panel);

  const title = scene.add.text(640, 94, 'УЛУЧШЕНИЯ', {
    fontFamily: UI_FONT.display,
    fontSize: '32px',
    fontStyle: 'bold',
    color: '#f4ecd8',
    letterSpacing: 2,
  }).setOrigin(0.5);

  const divider = createDivider(scene, 640, 128, 520, UI_COLORS.ember);

  // Кошелёк и сообщение о покупке сдвинуты левее крестика (он занимает
  // правый верхний угол), чтобы текст с ним не пересекался.
  const echoText = scene.add.text(1060, 94, '', {
    fontFamily: UI_FONT.body,
    fontSize: '14px',
    fontStyle: 'bold',
    color: '#f0c674',
    letterSpacing: 1,
  }).setOrigin(1, 0.5);

  // Сообщение о покупке живёт рядом с кошельком: снизу место заняли карточки.
  const statusText = scene.add.text(1060, 116, '', {
    fontFamily: UI_FONT.body,
    fontSize: '11px',
    fontStyle: 'bold',
    color: '#94a3b8',
  }).setOrigin(1, 0.5);

  const iconByKey: Record<
    UpgradeKey,
    'banner' | 'shield' | 'crystal' | 'flame' | 'bolt' | 'star' | 'dash' | 'move'
  > = {
    MANA_REGEN: 'flame',
    MANA_RESERVE: 'crystal',
    BRIGHT_TORCH: 'flame',
    SWIFT_HAND: 'bolt',
    EMBER: 'star',
    DASH: 'dash',
    FLEET: 'move',
    RESILIENCE: 'shield',
  };

  // Восемь улучшений занимают ровные две колонки по четыре ряда.
  // Карточки компактнее, но сохраняют описание, эффект и особое свойство.
  const CARD_W = 453;
  const CARD_H = 108;
  const cards: UpgradeCardRef[] = UPGRADE_ORDER.map((key, index) => {
    const definition = UPGRADES[key];
    const column = index % 2;
    const row = Math.floor(index / 2);
    const cardX = column === 0 ? 180 : 647;
    const y = 134 + row * 114;
    const iconKind = iconByKey[key];

    const cardContainer = scene.add.container(0, y);
    const cardPanel = createPanel(scene, cardX, 0, CARD_W, CARD_H, 0x4b5d77);
    const icon = createIcon(scene, cardX + 30, 34, iconKind, 24, UI_COLORS.emberBright);

    const textX = cardX + 56;
    const name = scene.add.text(textX, 5, definition.name, {
      fontFamily: UI_FONT.display,
      fontSize: '14px',
      fontStyle: 'bold',
      color: '#f0c674',
      letterSpacing: 1,
    });

    const description = scene.add.text(textX, 23, definition.description, {
      fontFamily: UI_FONT.body,
      fontSize: '10px',
      color: '#c3cedd',
      wordWrap: { width: 383 },
    });

    const effect = scene.add.text(textX, 39, definition.effect, {
      fontFamily: UI_FONT.body,
      fontSize: '10px',
      fontStyle: 'bold',
      color: '#7dd3fc',
    });

    // Особое свойство 3 уровня: серым до открытия, янтарным после.
    const specialText =
      definition.specialName && definition.specialEffect
        ? scene.add.text(
            textX,
            55,
            `${definition.specialName} · ${definition.specialEffect}`,
            {
              fontFamily: UI_FONT.body,
              fontSize: '10px',
              fontStyle: 'bold',
              color: '#64748b',
              wordWrap: { width: 250 },
            }
          )
        : null;

    const levelText = scene.add.text(cardX + CARD_W - 12, 7, '', {
      fontFamily: UI_FONT.body,
      fontSize: '9px',
      fontStyle: 'bold',
      color: '#94a3b8',
      letterSpacing: 1,
    }).setOrigin(1, 0);

    const buyButton = createButton(
      scene,
      cardX + CARD_W - 8 - 66,
      84,
      132,
      26,
      '',
      {
        variant: 'primary',
        accent: UI_COLORS.ember,
        accentHex: '#1a1205',
        onClick: () => handleBuy(key),
        fontSize: 10,
      }
    );

    cardContainer.add([
      cardPanel,
      icon,
      name,
      description,
      effect,
      ...(specialText ? [specialText] : []),
      levelText,
      buyButton.container,
    ]);
    modal.add(cardContainer);

    return {
      key,
      container: cardContainer,
      baseY: y,
      levelText,
      specialText,
      buyButton,
    };
  });

  const refresh = (): void => {
    const profile = controller.getProfile();
    echoText.setText(`ЭХО: ${profile.echo}`);

    for (const card of cards) {
      const level = profile.upgrades[card.key];
      const cost = getUpgradeCost(card.key, level, profile.unlockedLevels);
      card.levelText.setText(
        `УРОВЕНЬ ${level} / ${getUpgradeMaxLevel(card.key, profile.unlockedLevels)}`
      );
      if (card.specialText) {
        const unlocked = level >= UPGRADE_SPECIAL_VALUES.LEVEL;
        card.specialText.setColor(unlocked ? '#fbbf24' : '#64748b');
        card.specialText.setAlpha(unlocked ? 1 : 0.75);
      }

      if (cost === null) {
        card.buyButton.label.setText('МАКСИМУМ');
        card.buyButton.label.setColor('#64748b');
        card.buyButton.background.setFillStyle(0x1e293b, 0.9);
        card.buyButton.background.disableInteractive();
        card.buyButton.container.setAlpha(0.7);
        continue;
      }

      card.buyButton.label.setText(`КУПИТЬ · ${cost}`);

      if (profile.echo >= cost) {
        card.buyButton.label.setColor('#1a1205');
        card.buyButton.background.setFillStyle(UI_COLORS.ember, 0.96);
        card.buyButton.background.setInteractive({ useHandCursor: true });
        card.buyButton.container.setAlpha(1);
      } else {
        card.buyButton.label.setColor('#94a3b8');
        card.buyButton.background.setFillStyle(0x1e293b, 0.9);
        card.buyButton.background.disableInteractive();
        card.buyButton.container.setAlpha(0.8);
      }
    }
  };

  function handleBuy(key: UpgradeKey): void {
    // Данные «до покупки» нужны для события Метрики: какой уровень куплен и за сколько.
    const before = controller.getProfile();
    const cost = getUpgradeCost(key, before.upgrades[key], before.unlockedLevels);
    const result = controller.buyUpgrade(key);
    statusText.setText(result.message);
    statusText.setColor(result.ok ? '#fbbf24' : '#fca5a5');
    if (result.ok) {
      playSynth(scene, 'buy');
      track('upgrade_buy', {
        key,
        // Уровень строкой: в «Параметрах событий» так считается
        // количество покупок по уровням, а не среднее.
        level: String(before.upgrades[key] + 1),
        cost: cost ?? 0,
        echo_left: controller.getProfile().echo,
      });
      onProfileChanged();
      refresh();
    }
  }

  const closeButton = createButton(scene, 640, 626, 220, 46, 'ЗАКРЫТЬ', {
    variant: 'secondary',
    onClick: () => close(),
    fontSize: 13,
  });
  const closeX = createCloseX(scene, 1098, 74, () => close());

  modal.add([title, divider, echoText, statusText, closeButton.container, closeX]);
  screen.add(modal);

  addBackdropClose(
    backdrop,
    { left: 160, top: 48, right: 1120, bottom: 672 },
    () => close()
  );
  registerModal(modal, () => close());

  const open = (): void => {
    track('upgrades_opened', { echo: controller.getProfile().echo });
    statusText.setText('');
    statusText.setColor('#94a3b8');
    refresh();
    modal.setVisible(true);
    modal.setAlpha(0);
    scene.tweens.add({
      targets: modal,
      alpha: 1,
      duration: 220,
      ease: 'Quad.easeOut',
    });

    // Карточки поднимаются по очереди, чтобы окно «раскрывалось».
    cards.forEach((card, index) => {
      scene.tweens.killTweensOf(card.container);
      card.container.setAlpha(0);
      card.container.y = card.baseY + 14;
      scene.tweens.add({
        targets: card.container,
        y: card.baseY,
        alpha: 1,
        delay: 80 + index * 60,
        duration: 280,
        ease: 'Cubic.easeOut',
      });
    });
  };

  function close(): void {
    scene.tweens.add({
      targets: modal,
      alpha: 0,
      duration: 140,
      onComplete: () => modal.setVisible(false),
    });
  }

  return { open };
}

// ============================================================================
// ИСПЫТАНИЯ
// ============================================================================

interface TrialsModal {
  open: () => void;
}

interface TrialToggle {
  container: Phaser.GameObjects.Container;
  setEnabled: (enabled: boolean) => void;
}

interface TrialCardRef {
  key: TrialKey;
  container: Phaser.GameObjects.Container;
  baseY: number;
  toggle: TrialToggle;
}

function createTrialsModal(
  scene: Phaser.Scene,
  screen: Phaser.GameObjects.Container,
  controller: ProfileController,
  onTrialsChanged: () => void
): TrialsModal {
  const width = WORLD_WIDTH;
  const height = WORLD_HEIGHT;
  const modal = scene.add.container(0, 0).setVisible(false).setAlpha(0);

  const backdrop = scene.add
    .rectangle(width / 2, height / 2, width, height, UI_COLORS.void, 0.72)
    .setInteractive();
  modal.add(backdrop);

  const panel = createPanel(scene, 160, 48, 960, 624, UI_COLORS.mana, { glow: true });
  modal.add(panel);

  const title = scene.add.text(640, 94, 'ИСПЫТАНИЯ', {
    fontFamily: UI_FONT.display,
    fontSize: '32px',
    fontStyle: 'bold',
    color: '#f4ecd8',
    letterSpacing: 2,
  }).setOrigin(0.5);

  const divider = createDivider(scene, 640, 128, 520, UI_COLORS.mana);

  // Итоговый множитель живёт в правом верхнем углу, как кошелёк в улучшениях,
  // и так же сдвинут левее крестика.
  const multiplierText = scene.add.text(1060, 94, '', {
    fontFamily: UI_FONT.body,
    fontSize: '14px',
    fontStyle: 'bold',
    color: '#7dd3fc',
    letterSpacing: 1,
  }).setOrigin(1, 0.5);

  const hintText = scene.add.text(1060, 116, 'действуют на следующий спуск', {
    fontFamily: UI_FONT.body,
    fontSize: '10px',
    color: '#94a3b8',
  }).setOrigin(1, 0.5);

  const iconByKey: Record<TrialKey, 'banner' | 'flame' | 'clock' | 'skull' | 'bolt'> = {
    GLASS: 'banner',
    DIM_TORCH: 'flame',
    FAST_DARK: 'clock',
    CROWD: 'skull',
    SWIFT_SHADOWS: 'bolt',
  };

  /**
   * Переключатель испытания. createButton здесь не подходит: при pointerout
   * он возвращает цвет, заданный при создании, и включённая кнопка снова
   * выглядит серой. Поэтому цвет хранится вместе с состоянием.
   */
  const createTrialToggle = (
    x: number,
    y: number,
    onClick: () => void
  ): TrialToggle => {
    const container = scene.add.container(x, y);
    const background = scene.add
      .rectangle(0, 0, 170, 34, 0x1e293b, 0.9)
      .setStrokeStyle(2, 0x64748b, 0.95)
      .setInteractive({ useHandCursor: true });
    const label = scene.add.text(0, 0, 'ВЫКЛЮЧЕНО', {
      fontFamily: UI_FONT.body,
      fontSize: '11px',
      fontStyle: 'bold',
      color: '#94a3b8',
      letterSpacing: 1,
    }).setOrigin(0.5);

    container.add([background, label]);

    let enabled = false;
    let pressed = false;

    const paint = (hover: boolean): void => {
      if (enabled) {
        background.setFillStyle(hover ? 0x7dd3fc : UI_COLORS.mana, 0.96);
        background.setStrokeStyle(2, 0x7dd3fc, 0.95);
        label.setColor('#04121f');
      } else {
        background.setFillStyle(hover ? 0x27364b : 0x1e293b, 0.9);
        background.setStrokeStyle(2, 0x64748b, 0.95);
        label.setColor('#94a3b8');
      }
    };

    background.on('pointerover', () => {
      container.setScale(1.02);
      paint(true);
    });
    background.on('pointerout', () => {
      container.setScale(1);
      pressed = false;
      paint(false);
    });
    background.on('pointerdown', () => {
      pressed = true;
      container.setScale(0.98);
    });
    background.on('pointerup', () => {
      container.setScale(1.02);
      if (!pressed) return;
      pressed = false;
      onClick();
    });

    return {
      container,
      setEnabled: (value: boolean) => {
        enabled = value;
        label.setText(value ? 'ВКЛЮЧЕНО' : 'ВЫКЛЮЧЕНО');
        paint(false);
      },
    };
  };

  const cards: TrialCardRef[] = TRIAL_ORDER.map((key, index) => {
    const definition = TRIALS[key];
    const y = 132 + index * 94;
    const iconKind = iconByKey[key];

    const cardContainer = scene.add.container(0, y);
    const cardPanel = createPanel(scene, 220, 0, 840, 86, 0x4b5d77);
    const icon = createIcon(scene, 264, 43, iconKind, 26, UI_COLORS.mana);

    const name = scene.add.text(296, 6, definition.name, {
      fontFamily: UI_FONT.display,
      fontSize: '16px',
      fontStyle: 'bold',
      color: '#7dd3fc',
      letterSpacing: 1,
    });

    const description = scene.add.text(296, 28, definition.description, {
      fontFamily: UI_FONT.body,
      fontSize: '11px',
      color: '#c3cedd',
      lineSpacing: 2,
      wordWrap: { width: 430 },
    });

    const effect = scene.add.text(296, 58, definition.effect, {
      fontFamily: UI_FONT.body,
      fontSize: '11px',
      fontStyle: 'bold',
      color: '#f0c674',
    });

    const multiplier = scene.add.text(1040, 8, `×${definition.multiplier.toFixed(2)}`, {
      fontFamily: UI_FONT.body,
      fontSize: '10px',
      fontStyle: 'bold',
      color: '#94a3b8',
      letterSpacing: 1,
    }).setOrigin(1, 0);

    const toggle = createTrialToggle(960, 50, () => handleToggle(key));

    cardContainer.add([
      cardPanel,
      icon,
      name,
      description,
      effect,
      multiplier,
      toggle.container,
    ]);
    modal.add(cardContainer);

    return { key, container: cardContainer, baseY: y, toggle };
  });

  const refresh = (): void => {
    const active = new Set(controller.getProfile().activeTrials);
    multiplierText.setText(`МНОЖИТЕЛЬ ×${getTrialMultiplier(active).toFixed(2)}`);

    for (const card of cards) {
      const enabled = active.has(card.key);
      card.toggle.setEnabled(enabled);
      card.container.setAlpha(enabled ? 1 : 0.82);
    }
  };

  function handleToggle(key: TrialKey): void {
    const active = new Set(controller.getProfile().activeTrials);
    if (active.has(key)) {
      active.delete(key);
    } else {
      active.add(key);
    }

    // Порядок фиксирован, чтобы профиль не зависел от кликов.
    const next = TRIAL_ORDER.filter((trial) => active.has(trial));
    controller.setTrials(next);
    track('trials_changed', {
      trials: next.join(','),
      multiplier: Number(getTrialMultiplier(next).toFixed(2)),
    });
    refresh();
    onTrialsChanged();
  }

  const closeButton = createButton(scene, 640, 626, 220, 46, 'ЗАКРЫТЬ', {
    variant: 'secondary',
    onClick: () => close(),
    fontSize: 13,
  });
  const closeX = createCloseX(scene, 1098, 74, () => close());

  modal.add([title, divider, multiplierText, hintText, closeButton.container, closeX]);
  screen.add(modal);

  addBackdropClose(
    backdrop,
    { left: 160, top: 48, right: 1120, bottom: 672 },
    () => close()
  );
  registerModal(modal, () => close());

  const open = (): void => {
    refresh();
    modal.setVisible(true);
    modal.setAlpha(0);
    scene.tweens.add({
      targets: modal,
      alpha: 1,
      duration: 220,
      ease: 'Quad.easeOut',
    });

    cards.forEach((card, index) => {
      scene.tweens.killTweensOf(card.container);
      card.container.setAlpha(0);
      card.container.y = card.baseY + 14;
      scene.tweens.add({
        targets: card.container,
        y: card.baseY,
        alpha: 1,
        delay: 80 + index * 60,
        duration: 280,
        ease: 'Cubic.easeOut',
      });
    });
  };

  function close(): void {
    scene.tweens.add({
      targets: modal,
      alpha: 0,
      duration: 140,
      onComplete: () => modal.setVisible(false),
    });
  }

  return { open };
}

// ============================================================================
// КНИГА СТРАЖА
// Четыре вкладки: достижения, бестиарий, мастерство и облик. Книга только
// читает профиль; единственное изменение — выбор облика (косметика).
// ============================================================================

type BookTab = 'ACHIEVEMENTS' | 'BESTIARY' | 'MASTERY' | 'LOOK';

interface GuardBookModal {
  open: () => void;
}

function createGuardBookModal(
  scene: Phaser.Scene,
  screen: Phaser.GameObjects.Container,
  controller: ProfileController
): GuardBookModal {
  const width = WORLD_WIDTH;
  const height = WORLD_HEIGHT;
  const modal = scene.add.container(0, 0).setVisible(false).setAlpha(0);

  const backdrop = scene.add
    .rectangle(width / 2, height / 2, width, height, UI_COLORS.void, 0.72)
    .setInteractive();
  modal.add(backdrop);

  const panel = createPanel(scene, 160, 48, 960, 624, UI_COLORS.brass, { glow: true });
  const title = scene.add.text(640, 88, 'КНИГА СТРАЖА', {
    fontFamily: UI_FONT.display,
    fontSize: '30px',
    fontStyle: 'bold',
    color: '#f4ecd8',
    letterSpacing: 2,
  }).setOrigin(0.5);

  const subtitle = scene.add.text(640, 116, 'ДОСТИЖЕНИЯ · БЕСТИАРИЙ · МАСТЕРСТВО · ОБЛИК', {
    fontFamily: UI_FONT.body,
    fontSize: '9px',
    fontStyle: 'bold',
    color: '#7c8ba1',
    letterSpacing: 2,
  }).setOrigin(0.5);

  const divider = createDivider(scene, 640, 136, 520, UI_COLORS.brass);

  // Область карточек: заголовки вкладок остаются сверху, а содержимое
  // прокручивается. В Phaser 4 геометрическая маска в WebGL не работает,
  // поэтому карточки рисуются в RenderTexture — он честно обрезает край.
  const BOOK_VIEW = { x: 180, y: 196, width: 920, height: 462 } as const;

  // Контейнер с карточками сам не отображается: в RenderTexture попадает
  // только активная вкладка.
  const viewport = scene.add.container(0, 0).setVisible(false);

  const viewScale = 2;
  const viewTexture = scene.make
    .renderTexture(
      {
        x: BOOK_VIEW.x,
        y: BOOK_VIEW.y,
        width: BOOK_VIEW.width * viewScale,
        height: BOOK_VIEW.height * viewScale,
      },
      false
    )
    .setOrigin(0, 0)
    .setDisplaySize(BOOK_VIEW.width, BOOK_VIEW.height);

  // Текстура рисуется в удвоенном разрешении, а показывается в логическом
  // размере: камера сцены не растягивает текст книги.
  viewTexture.camera.setZoom(viewScale);
  viewTexture.camera.setScroll(-BOOK_VIEW.width / 2, -BOOK_VIEW.height / 2);

  // Тонкая полоса прокрутки справа от области карточек.
  const scrollTrack = scene.add
    .rectangle(
      1106,
      BOOK_VIEW.y + BOOK_VIEW.height / 2,
      4,
      BOOK_VIEW.height,
      UI_COLORS.panelLine,
      0.35
    )
    .setVisible(false);
  const scrollThumb = scene.add
    .rectangle(1106, BOOK_VIEW.y, 6, 40, UI_COLORS.brass, 0.85)
    .setOrigin(0.5, 0)
    .setVisible(false);

  // Заголовки вкладок не прокручиваются вместе с карточками.
  const headerLayers: Record<BookTab, Phaser.GameObjects.Container> = {
    ACHIEVEMENTS: scene.add.container(0, 0),
    BESTIARY: scene.add.container(0, 0),
    MASTERY: scene.add.container(0, 0),
    LOOK: scene.add.container(0, 0),
  };

  // Арт врагов создаётся с бесконечными твинами. В книге они не нужны:
  // без остановки твины копились бы при каждом пересоздании лагеря.
  const freezeVisual = (object: Phaser.GameObjects.GameObject): void => {
    scene.tweens.killTweensOf(object);
    if (object instanceof Phaser.GameObjects.Container) {
      for (const child of object.list) {
        freezeVisual(child as Phaser.GameObjects.GameObject);
      }
    }
  };

  const tabDefs: { id: BookTab; label: string }[] = [
    { id: 'ACHIEVEMENTS', label: 'ДОСТИЖЕНИЯ' },
    { id: 'BESTIARY', label: 'БЕСТИАРИЙ' },
    { id: 'MASTERY', label: 'МАСТЕРСТВО' },
    { id: 'LOOK', label: 'ОБЛИК' },
  ];

  const tabButtons = tabDefs.map(({ id, label }, index) => {
    const container = scene.add.container(322 + index * 212, 160);
    const bg = scene.add
      .rectangle(0, 0, 200, 32, 0x0f1626, 0.95)
      .setStrokeStyle(2, UI_COLORS.brass, 0.8)
      .setInteractive({ useHandCursor: true });
    const text = scene.add.text(0, 0, label, {
      fontFamily: UI_FONT.body,
      fontSize: '11px',
      fontStyle: 'bold',
      color: '#f0c674',
      letterSpacing: 1,
    }).setOrigin(0.5);

    bg.on('pointerdown', () => setTab(id));
    container.add([bg, text]);
    return { id, container, bg, text };
  });

  // ---------------------------------------------------------------- ДОСТИЖЕНИЯ
  const achievementsContent = scene.add.container(0, 0);
  const achievementsHeader = scene.add.text(206, 182, '', {
    fontFamily: UI_FONT.body,
    fontSize: '10px',
    fontStyle: 'bold',
    color: '#f0c674',
    letterSpacing: 1,
  });
  const achievementsHint = scene.add.text(1074, 182, '', {
    fontFamily: UI_FONT.body,
    fontSize: '9px',
    color: '#7c8ba1',
  }).setOrigin(1, 0);

  // Двадцать четыре карточки — восемь рядов по три. Высота не влезает
  // в книгу целиком, поэтому область карточек прокручивается.
  const achievementCards = ACHIEVEMENTS.map((definition, index) => {
    const column = index % 3;
    const row = Math.floor(index / 3);
    const card = scene.add.container(350 + column * 290, 198 + row * 78);
    const cardPanel = createPanel(scene, -140, 0, 280, 72, 0x4b5d77, { alpha: 0.95 });
    const diamond = scene.add.rectangle(-116, 24, 10, 10, UI_COLORS.panelLine, 0.6).setAngle(45);
    const name = scene.add.text(-96, 12, definition.name, {
      fontFamily: UI_FONT.body,
      fontSize: '11px',
      fontStyle: 'bold',
      color: '#7c8ba1',
      letterSpacing: 1,
    });
    const description = scene.add.text(-96, 32, definition.description, {
      fontFamily: UI_FONT.body,
      fontSize: '9px',
      color: '#64748b',
      wordWrap: { width: 214 },
    });
    const status = scene.add.text(124, 12, '', {
      fontFamily: UI_FONT.body,
      fontSize: '9px',
      fontStyle: 'bold',
      color: '#64748b',
    }).setOrigin(1, 0);

    card.add([cardPanel, diamond, name, description, status]);
    achievementsContent.add(card);
    return { definition, card, cardPanel, diamond, name, description, status };
  });

  const refreshAchievements = (): void => {
    const profile = controller.getProfile();
    const unlocked = new Set(profile.achievements);
    const count = countUnlocked(profile);
    achievementsHeader.setText(`ОТКРЫТО ${count} / ${ACHIEVEMENTS.length}`);
    const next = getNextPalette(count);
    achievementsHint.setText(
      next
        ? `СЛЕДУЮЩИЙ ОБЛИК: «${next.palette.name}» · ЕЩЁ ${next.remaining}`
        : 'ВСЕ ОБЛИКИ ОТКРЫТЫ'
    );

    for (const card of achievementCards) {
      const done = unlocked.has(card.definition.id);
      card.card.setAlpha(done ? 1 : 0.6);
      card.name.setColor(done ? '#f0c674' : '#7c8ba1');
      card.description.setColor(done ? '#c3cedd' : '#64748b');
      card.diamond.setFillStyle(
        done ? UI_COLORS.brassBright : UI_COLORS.panelLine,
        done ? 1 : 0.6
      );
      card.status.setText(done ? 'ОТКРЫТО' : 'ЗАКРЫТО');
      card.status.setColor(done ? '#f0c674' : '#64748b');
    }
  };

  // ----------------------------------------------------------------- БЕСТИАРИЙ
  const bestiaryContent = scene.add.container(0, 0);
  const bestiaryHeader = scene.add.text(206, 182, '', {
    fontFamily: UI_FONT.body,
    fontSize: '10px',
    fontStyle: 'bold',
    color: '#f0c674',
    letterSpacing: 1,
  });
  const bestiaryHint = scene.add.text(1074, 182, 'УБЕЙТЕ ВРАГА, ЧТОБЫ ЗАПИСАТЬ ЕГО', {
    fontFamily: UI_FONT.body,
    fontSize: '9px',
    color: '#7c8ba1',
  }).setOrigin(1, 0);

  // Двадцать семь записей: пять колонок по шесть рядов. Карточки вернулись
  // к удобному размеру, лишнее уходит в прокрутку.
  const bestiaryCards = BESTIARY_ENTRIES.map((entry, index) => {
    const column = index % 5;
    const row = Math.floor(index / 5);
    const card = scene.add.container(280 + column * 180, 198 + row * 100);
    const cardPanel = createPanel(scene, -85, 0, 170, 92, 0x4b5d77, { alpha: 0.95 });
    const artHolder = scene.add.container(0, 28);

    const isBoss = entry.kind === 'boss';
    const radius = isBoss
      ? BOSS_CONFIG[entry.key as BossTypeKey].radius
      : GAME_CONFIG.ENEMIES[entry.key as EnemyTypeKey].radius;
    const visual = isBoss
      ? createBossVisual(
          scene,
          entry.key as BossTypeKey,
          BOSS_CONFIG[entry.key as BossTypeKey],
          0,
          0
        )
      : createEnemyVisual(
          scene,
          entry.key as EnemyTypeKey,
          GAME_CONFIG.ENEMIES[entry.key as EnemyTypeKey],
          0,
          0
        );
    visual.container.setScale(Math.min(1.5, 24 / radius));
    freezeVisual(visual.container);
    // Полоски здоровья живут отдельно от контейнера и в книге не нужны.
    visual.hpBar?.destroy();
    visual.hpBarBack?.destroy();
    artHolder.add(visual.container);

    const name = scene.add.text(0, 62, entry.name, {
      fontFamily: UI_FONT.body,
      fontSize: '9px',
      fontStyle: 'bold',
      color: '#7c8ba1',
      letterSpacing: 0.3,
    }).setOrigin(0.5);
    const role = scene.add.text(0, 75, entry.role, {
      fontFamily: UI_FONT.body,
      fontSize: '7px',
      color: '#64748b',
    }).setOrigin(0.5);
    const count = scene.add.text(78, 6, '', {
      fontFamily: UI_FONT.mono,
      fontSize: '9px',
      fontStyle: 'bold',
      color: '#f0c674',
    }).setOrigin(1, 0);

    card.add([cardPanel, artHolder, name, role, count]);
    bestiaryContent.add(card);
    return { entry, card, cardPanel, artHolder, name, role, count };
  });

  const refreshBestiary = (): void => {
    const profile = controller.getProfile();
    const discovered = countDiscovered(profile.bestiary);
    bestiaryHeader.setText(`ОТКРЫТО ${discovered} / ${BESTIARY_ENTRIES.length}`);

    for (const card of bestiaryCards) {
      const kills = profile.bestiary[card.entry.key] ?? 0;
      const seen = kills > 0;
      card.artHolder.setAlpha(seen ? 1 : 0.14);
      card.name.setText(seen ? card.entry.name : '???');
      card.name.setColor(seen ? '#e8eef7' : '#64748b');
      card.role.setText(seen ? card.entry.role : 'НЕ ВСТРЕЧЕН');
      card.role.setColor(seen ? '#7c8ba1' : '#475569');
      card.count.setText(seen ? `×${kills}` : '');
      card.cardPanel.setAlpha(seen ? 1 : 0.7);
    }
  };

  // ---------------------------------------------------------------- МАСТЕРСТВО
  const masteryContent = scene.add.container(0, 0);
  const masteryHeader = scene.add.text(
    206,
    182,
    'ГЛУБИНА ЛОКАЦИИ ОТКРЫВАЕТ ЕЁ ПЕРКИ',
    {
      fontFamily: UI_FONT.body,
      fontSize: '10px',
      fontStyle: 'bold',
      color: '#f0c674',
      letterSpacing: 1,
    }
  );

  // Десять локаций одной колонкой. Карточка шире, три строки ступеней
  // читаются спокойно; десять строк уходят в прокрутку.
  const MASTERY_CARD_WIDTH = 900;
  const MASTERY_CARD_HEIGHT = 84;
  const masteryRows = LEVELS.map((level, index) => {
    const card = scene.add.container(640, 198 + index * 90);
    const cardPanel = createPanel(
      scene,
      0,
      0,
      MASTERY_CARD_WIDTH,
      MASTERY_CARD_HEIGHT,
      0x4b5d77,
      { alpha: 0.95 }
    );
    const name = scene.add.text(
      -MASTERY_CARD_WIDTH / 2 + 14,
      7,
      `ЛОКАЦИЯ ${LEVEL_ROMAN[index] ?? index + 1} · ${level.name.toUpperCase()}`,
      {
        fontFamily: UI_FONT.display,
        fontSize: '13px',
        fontStyle: 'bold',
        color: '#f0c674',
        letterSpacing: 1,
      }
    );
    const wins = scene.add.text(MASTERY_CARD_WIDTH / 2 - 14, 9, '', {
      fontFamily: UI_FONT.mono,
      fontSize: '9px',
      fontStyle: 'bold',
      color: '#c3cedd',
    }).setOrigin(1, 0);

    // Панель кладём первой, иначе она закроет строки ступеней.
    card.add([cardPanel, name, wins]);

    const steps = MASTERY_STEPS.map((step, stepIndex) => {
      const y = 28 + stepIndex * 18;
      const bg = scene.add
        .rectangle(-MASTERY_CARD_WIDTH / 2 + 8, y - 2, MASTERY_CARD_WIDTH - 16, 17, 0x0f1626, 0.92)
        .setOrigin(0, 0)
        .setStrokeStyle(1, UI_COLORS.panelLine, 0.6);
      const stepTitle = scene.add.text(-MASTERY_CARD_WIDTH / 2 + 14, y, step.title, {
        fontFamily: UI_FONT.body,
        fontSize: '8px',
        fontStyle: 'bold',
        color: '#7c8ba1',
        letterSpacing: 1,
      });
      const effect = scene.add.text(-MASTERY_CARD_WIDTH / 2 + 150, y, step.effect, {
        fontFamily: UI_FONT.body,
        fontSize: '7px',
        color: '#64748b',
      });
      const progress = scene.add.text(MASTERY_CARD_WIDTH / 2 - 14, y, '', {
        fontFamily: UI_FONT.mono,
        fontSize: '8px',
        fontStyle: 'bold',
        color: '#64748b',
      }).setOrigin(1, 0);

      card.add([bg, stepTitle, effect, progress]);
      return { step, bg, stepTitle, effect, progress };
    });

    masteryContent.add(card);
    return { level, card, name, wins, steps };
  });

  const refreshMastery = (): void => {
    const profile = controller.getProfile();
    masteryRows.forEach((row, index) => {
      const depth = profile.maxDepth[index] ?? 0;
      const mastery = getMastery(depth);
      row.wins.setText(`ГЛУБИНА ${depth} / ${MAX_DEPTH} · СТУПЕНЬ ${mastery.tier}/3`);
      row.wins.setColor(mastery.tier > 0 ? '#f0c674' : '#7c8ba1');

      for (const step of row.steps) {
        const done = depth >= step.step.threshold;
        step.stepTitle.setColor(done ? '#f0c674' : '#7c8ba1');
        step.effect.setColor(done ? '#c3cedd' : '#64748b');
        step.bg.setFillStyle(done ? 0x1a2438 : 0x0f1626, done ? 0.95 : 0.92);
        step.bg.setStrokeStyle(1, done ? UI_COLORS.brass : UI_COLORS.panelLine, done ? 0.9 : 0.6);
        step.progress.setText(
          done ? 'ОТКРЫТО' : `${Math.min(depth, step.step.threshold)} / ${step.step.threshold}`
        );
        step.progress.setColor(done ? '#f0c674' : '#64748b');
      }
    });
  };

  // -------------------------------------------------------------------- ОБЛИК
  const lookContent = scene.add.container(0, 0);
  const previewPanel = createPanel(scene, 210, 198, 360, 390, UI_COLORS.brass, { glow: true });
  const previewTitle = scene.add.text(390, 218, 'ПРЕДПРОСМОТР', {
    fontFamily: UI_FONT.body,
    fontSize: '9px',
    fontStyle: 'bold',
    color: '#7c8ba1',
    letterSpacing: 2,
  }).setOrigin(0.5);

  const previewHolder = scene.add.container(390, 382);
  const previewVisual = createPlayer(scene, 0, 0, getPalette(controller.getProfile().appearance), {
    animate: false,
  });
  previewVisual.shadow.destroy();
  previewVisual.container.setScale(3.2).setRotation(-0.08);
  previewHolder.add(previewVisual.container);

  const previewName = scene.add.text(390, 520, '', {
    fontFamily: UI_FONT.display,
    fontSize: '18px',
    fontStyle: 'bold',
    color: '#f0c674',
    letterSpacing: 2,
  }).setOrigin(0.5);
  const previewHint = scene.add.text(390, 546, '', {
    fontFamily: UI_FONT.body,
    fontSize: '9px',
    color: '#7c8ba1',
  }).setOrigin(0.5);

  const paletteCards = PALETTES.map((palette, index) => {
    const column = index % 2;
    const row = Math.floor(index / 2);
    const card = scene.add.container(705 + column * 242, 198 + row * 112);
    const cardPanel = createPanel(scene, -115, 0, 230, 104, 0x4b5d77, { alpha: 0.95 });
    const hit = scene.add
      .rectangle(0, 52, 222, 96, 0x000000, 0)
      .setInteractive({ useHandCursor: true });
    const name = scene.add.text(-100, 12, palette.name, {
      fontFamily: UI_FONT.display,
      fontSize: '13px',
      fontStyle: 'bold',
      color: '#c3cedd',
      letterSpacing: 1,
    });
    const swatches = [palette.cloak, palette.armor, palette.metal, palette.glow].map(
      (color, swatchIndex) =>
        scene.add
          .circle(-88 + swatchIndex * 26, 44, 9, color)
          .setStrokeStyle(1.5, 0x0f172a)
    );
    const requirement = scene.add.text(-100, 64, '', {
      fontFamily: UI_FONT.body,
      fontSize: '9px',
      fontStyle: 'bold',
      color: '#64748b',
    });
    const state = scene.add.text(100, 12, '', {
      fontFamily: UI_FONT.body,
      fontSize: '9px',
      fontStyle: 'bold',
      color: '#f0c674',
    }).setOrigin(1, 0);

    hit.on('pointerdown', () => {
      const profile = controller.getProfile();
      if (!isPaletteUnlocked(palette, countUnlocked(profile))) return;
      controller.selectAppearance(palette.id);
      refreshLook();
    });

    card.add([cardPanel, hit, name, ...swatches, requirement, state]);
    lookContent.add(card);
    return { palette, card, cardPanel, hit, name, requirement, state };
  });

  // Скрытые вкладки не должны перехватывать клики: Phaser проверяет
  // видимость только у самого объекта, а не у родительского контейнера.
  const setPaletteInputEnabled = (enabled: boolean): void => {
    for (const card of paletteCards) {
      if (enabled) card.hit.setInteractive({ useHandCursor: true });
      else card.hit.disableInteractive();
    }
  };

  const refreshLook = (): void => {
    const profile = controller.getProfile();
    const count = countUnlocked(profile);
    const selected = getPalette(profile.appearance);
    applyPlayerPalette(previewVisual, selected);
    previewName.setText(selected.name);

    const next = getNextPalette(count);
    previewHint.setText(
      next
        ? `ОТКРЫТО ${count} ДОСТИЖЕНИЙ · ДО «${next.palette.name}»: ${next.remaining}`
        : `ОТКРЫТО ${count} ДОСТИЖЕНИЙ · ВСЕ ОБЛИКИ`
    );

    for (const card of paletteCards) {
      const unlocked = isPaletteUnlocked(card.palette, count);
      const isSelected = card.palette.id === profile.appearance;
      card.card.setAlpha(unlocked ? 1 : 0.5);
      card.name.setColor(isSelected ? '#f0c674' : unlocked ? '#e8eef7' : '#7c8ba1');
      card.state.setText(isSelected ? '●' : '');
      if (unlocked) {
        card.requirement.setText(isSelected ? 'ВЫБРАН' : 'ОТКРЫТ');
        card.requirement.setColor(isSelected ? '#f0c674' : '#94a3b8');
      } else {
        card.requirement.setText(`${card.palette.threshold} ДОСТИЖЕНИЙ`);
        card.requirement.setColor('#64748b');
      }
    }
  };

  // ------------------------------------------------------------ ПЕРЕКЛЮЧЕНИЕ
  const contentByTab: Record<BookTab, Phaser.GameObjects.Container> = {
    ACHIEVEMENTS: achievementsContent,
    BESTIARY: bestiaryContent,
    MASTERY: masteryContent,
    LOOK: lookContent,
  };

  // Высота содержимого каждой вкладки: низ последнего ряда минус верх окна.
  const contentBottom = (rows: number, step: number, cardHeight: number): number =>
    198 + (rows - 1) * step + cardHeight;
  const contentHeights: Record<BookTab, number> = {
    ACHIEVEMENTS: contentBottom(Math.ceil(ACHIEVEMENTS.length / 3), 78, 72) - BOOK_VIEW.y,
    BESTIARY: contentBottom(Math.ceil(BESTIARY_ENTRIES.length / 5), 100, 92) - BOOK_VIEW.y,
    MASTERY: contentBottom(LEVELS.length, 90, 84) - BOOK_VIEW.y,
    LOOK:
      Math.max(contentBottom(Math.ceil(PALETTES.length / 2), 112, 104), 588) - BOOK_VIEW.y,
  };

  let currentTab: BookTab = 'ACHIEVEMENTS';
  let scrollY = 0;
  let dragging = false;
  let dragLastY = 0;

  const maxScroll = (tab: BookTab): number =>
    Math.max(0, contentHeights[tab] - BOOK_VIEW.height);

  const updateScrollbar = (): void => {
    const max = maxScroll(currentTab);
    const scrollable = max > 0;
    scrollTrack.setVisible(scrollable);
    scrollThumb.setVisible(scrollable);
    if (!scrollable) return;

    const height = contentHeights[currentTab];
    const thumbHeight = Math.max(28, (BOOK_VIEW.height * BOOK_VIEW.height) / height);
    const travel = BOOK_VIEW.height - thumbHeight;
    const thumbY = BOOK_VIEW.y + (scrollY / max) * travel;
    scrollThumb.setDisplaySize(6, thumbHeight).setPosition(1106, thumbY);
  };

  const applyScroll = (): void => {
    updateScrollbar();

    // «ОБЛИК» показываем напрямую: его карточки должны ловить клики.
    if (currentTab === 'LOOK') {
      viewTexture.setVisible(false);
      return;
    }

    viewTexture.setVisible(true);
    viewTexture.clear();
    // Смещаем содержимое в координаты окна: RenderTexture не даст
    // карточкам вылезти за пределы области книги.
    viewTexture.draw(contentByTab[currentTab], -BOOK_VIEW.x, -BOOK_VIEW.y - scrollY);
    viewTexture.render();
  };

  const scrollBy = (delta: number): void => {
    const max = maxScroll(currentTab);
    if (max <= 0) return;
    scrollY = Phaser.Math.Clamp(scrollY + delta, 0, max);
    applyScroll();
  };

  // Невидимая зона перетаскивания под карточками: колесо и палец листают
  // содержимое, а карточки облика остаются кликабельными поверх неё.
  const dragCatcher = scene.add
    .rectangle(
      BOOK_VIEW.x + BOOK_VIEW.width / 2,
      BOOK_VIEW.y + BOOK_VIEW.height / 2,
      BOOK_VIEW.width,
      BOOK_VIEW.height,
      0x000000,
      0
    )
    .setInteractive();
  dragCatcher.on('pointerdown', (pointer: Phaser.Input.Pointer) => {
    dragging = true;
    dragLastY = pointer.worldY;
  });

  const setScrollInputEnabled = (enabled: boolean): void => {
    if (enabled) dragCatcher.setInteractive();
    else dragCatcher.disableInteractive();
  };

  const isInsideBookView = (x: number, y: number): boolean =>
    x >= BOOK_VIEW.x &&
    x <= BOOK_VIEW.x + BOOK_VIEW.width &&
    y >= BOOK_VIEW.y &&
    y <= BOOK_VIEW.y + BOOK_VIEW.height;

  const onWheel = (
    pointer: Phaser.Input.Pointer,
    _objects: Phaser.GameObjects.GameObject[],
    _deltaX: number,
    deltaY: number
  ): void => {
    if (!modal.visible || !isInsideBookView(pointer.worldX, pointer.worldY)) return;
    scrollBy(deltaY * 0.6);
  };

  const onPointerMove = (pointer: Phaser.Input.Pointer): void => {
    if (!dragging) return;
    if (!pointer.isDown) {
      dragging = false;
      return;
    }
    scrollBy(dragLastY - pointer.worldY);
    dragLastY = pointer.worldY;
  };

  const onPointerUp = (): void => {
    dragging = false;
  };

  scene.input.on('wheel', onWheel);
  scene.input.on('pointermove', onPointerMove);
  scene.input.on('pointerup', onPointerUp);
  screen.once('destroy', () => {
    scene.input.off('wheel', onWheel);
    scene.input.off('pointermove', onPointerMove);
    scene.input.off('pointerup', onPointerUp);
  });

  function setTab(tab: BookTab): void {
    currentTab = tab;
    scrollY = 0;
    for (const button of tabButtons) {
      const active = button.id === tab;
      button.bg.setFillStyle(active ? UI_COLORS.ember : 0x0f1626, active ? 0.96 : 0.92);
      button.bg.setStrokeStyle(
        2,
        active ? UI_COLORS.emberBright : UI_COLORS.brass,
        active ? 1 : 0.8
      );
      button.text.setColor(active ? '#1a1205' : '#f0c674');
    }
    for (const [id, content] of Object.entries(contentByTab) as [
      BookTab,
      Phaser.GameObjects.Container,
    ][]) {
      content.setVisible(id === tab);
    }
    for (const [id, layer] of Object.entries(headerLayers) as [
      BookTab,
      Phaser.GameObjects.Container,
    ][]) {
      layer.setVisible(id === tab);
    }

    // «ОБЛИК» рисуется напрямую поверх книги, остальные вкладки — в RenderTexture.
    if (tab === 'LOOK') {
      modal.addAt(lookContent, modal.getIndex(dragCatcher) + 1);
    } else {
      viewport.add(lookContent);
    }

    // Скрытые карточки обликов не должны ловить клики за пределами книги.
    setPaletteInputEnabled(tab === 'LOOK');
    applyScroll();
  }

  headerLayers.ACHIEVEMENTS.add([achievementsHeader, achievementsHint]);
  headerLayers.BESTIARY.add([bestiaryHeader, bestiaryHint]);
  headerLayers.MASTERY.add(masteryHeader);
  lookContent.add([previewPanel, previewTitle, previewHolder, previewName, previewHint]);

  // Карточки активной вкладки лежат в скрытом контейнере и попадают
  // на экран только через RenderTexture.
  viewport.add([achievementsContent, bestiaryContent, masteryContent, lookContent]);

  // До первого открытия книга скрыта, но её карточки обликов интерактивны.
  // Сразу выбираем вкладку, чтобы они не перехватывали клики по лагерю.
  setTab('ACHIEVEMENTS');
  setScrollInputEnabled(false);

  // Кнопка закрытия переехала в шапку: нижний ряд карточек достижений
  // занимает всю ширину книги и раньше упирался в неё.
  const closeButton = createButton(scene, 1032, 96, 150, 34, 'ЗАКРЫТЬ', {
    variant: 'secondary',
    onClick: () => close(),
    fontSize: 11,
  });

  modal.add([
    panel,
    title,
    subtitle,
    divider,
    ...tabButtons.map((button) => button.container),
    ...Object.values(headerLayers),
    dragCatcher,
    viewTexture,
    viewport,
    scrollTrack,
    scrollThumb,
    closeButton.container,
  ]);
  screen.add(modal);

  addBackdropClose(
    backdrop,
    { left: 160, top: 48, right: 1120, bottom: 672 },
    () => close()
  );
  registerModal(modal, () => close());

  const open = (): void => {
    refreshAchievements();
    refreshBestiary();
    refreshMastery();
    refreshLook();
    setTab('ACHIEVEMENTS');
    setScrollInputEnabled(true);
    // Книга создаётся раньше кнопок лагеря: поднимаем её поверх всей сцены.
    screen.bringToTop(modal);
    modal.setVisible(true);
    modal.setAlpha(0);
    scene.tweens.add({
      targets: modal,
      alpha: 1,
      duration: 220,
      ease: 'Quad.easeOut',
    });
  };

  function close(): void {
    // Карточки обликов и зона прокрутки лежат глубже контейнера книги
    // и остаются интерактивными, даже когда книга скрыта.
    setPaletteInputEnabled(false);
    setScrollInputEnabled(false);
    scene.tweens.add({
      targets: modal,
      alpha: 0,
      duration: 140,
      onComplete: () => modal.setVisible(false),
    });
  }

  return { open };
}

// ============================================================================
// ХАБ / СТАРТОВЫЙ ЭКРАН
// ============================================================================

/** Слоганы под лором: сменяются, пока игрок стоит в лагере. */
const START_SLOGANS = [
  'Тьма не спешит. Спешит пламя.',
  'Каждый спуск оставляет имя — или пепел.',
  'Факел гаснет быстрее, чем храбрость.',
  'Внизу нет героев. Только те, кто ещё идёт.',
  'Свет — не спасение. Свет — отсрочка.',
  'Крипта помнит всех. Некоторые имена ещё горят.',
];

export function drawStartScreen(
  scene: Phaser.Scene,
  overlay: Phaser.GameObjects.Container,
  profileController: ProfileController,
  onStart: () => void,
  settingsController: SettingsController,
  levelSelect: LevelSelectState,
  classSelect: ClassSelectState
): void {
  const width = WORLD_WIDTH;
  const height = WORLD_HEIGHT;
  const screen = scene.add.container(0, 0);
  overlay.add(screen);

  drawHubBackground(scene, screen, width, height);

  // ------------------------------------------------------------ ЛОГОТИП
  const emblemGlow = scene.add.circle(100, 96, 46, UI_COLORS.ember, 0.14);
  const emblem = createIcon(scene, 100, 96, 'torch', 62, UI_COLORS.emberBright);

  const subtitle = scene.add.text(150, 56, 'ХРОНИКИ ПОДЗЕМЕЛЬЯ', {
    fontFamily: UI_FONT.body,
    fontSize: '11px',
    fontStyle: 'bold',
    color: '#a8844c',
    letterSpacing: 4,
  });

  const titleLine1 = scene.add.text(148, 74, 'ПОСЛЕДНИЙ ФАКЕЛ', {
    fontFamily: UI_FONT.display,
    fontSize: '32px',
    fontStyle: 'bold',
    color: '#f4ecd8',
  });

  const titleLine2 = scene.add.text(148, 110, 'КРИПТЫ', {
    fontFamily: UI_FONT.display,
    fontSize: '32px',
    fontStyle: 'bold',
    color: '#f4ecd8',
  });

  const logoDivider = createDivider(scene, 300, 154, 320, UI_COLORS.brass);

  const lore = scene.add.text(
    70,
    184,
    'Крипта не хоронит мёртвых — она их запоминает.\n' +
      'Спуститесь в темноту, отнимите у неё Эхо павших\n' +
      'и вернитесь, пока факел ещё горит.',
    {
      fontFamily: UI_FONT.body,
      fontSize: '14px',
      color: '#c3cedd',
      lineSpacing: 7,
      wordWrap: { width: 460 },
    }
  );

  // Слоган меняется сам, пока игрок выбирает, куда идти.
  let sloganIndex = 0;
  const sloganText = scene.add.text(70, 266, `— ${START_SLOGANS[0]}`, {
    fontFamily: UI_FONT.body,
    fontSize: '13px',
    fontStyle: 'italic',
    color: '#8fa3ba',
    lineSpacing: 4,
    wordWrap: { width: 460 },
  });

  const sloganTimer = scene.time.addEvent({
    delay: 7000,
    loop: true,
    callback: () => {
      if (!sloganText.active) return;
      scene.tweens.add({
        targets: sloganText,
        alpha: 0,
        duration: 340,
        ease: 'Quad.easeIn',
        onComplete: () => {
          // Экран мог уйти, пока твин доходил: текст уже уничтожен.
          if (!sloganText.active) return;
          sloganIndex = (sloganIndex + 1) % START_SLOGANS.length;
          sloganText.setText(`— ${START_SLOGANS[sloganIndex]}`);
          scene.tweens.add({
            targets: sloganText,
            alpha: 1,
            duration: 420,
            ease: 'Quad.easeOut',
          });
        },
      });
    },
  });
  screen.once('destroy', () => sloganTimer.remove());

  // ------------------------------------------------------- КЛАСС СТРАЖА
  // Три карточки под слоганом. Класс фиксируется при спуске, поэтому
  // выбор живёт только в этой сессии и не пишется в профиль.
  const classLabel = scene.add.text(70, 302, 'КЛАСС СТРАЖА', {
    fontFamily: UI_FONT.body,
    fontSize: '10px',
    fontStyle: 'bold',
    color: '#a8844c',
    letterSpacing: 3,
  });

  let selectedClass = classSelect.selected;

  interface ClassCardParts {
    key: GuardClassKey;
    bg: Phaser.GameObjects.Rectangle;
    border: Phaser.GameObjects.Rectangle;
    glow: Phaser.GameObjects.Arc;
    icon: Phaser.GameObjects.Container;
    name: Phaser.GameObjects.Text;
    tagline: Phaser.GameObjects.Text;
  }

  const classCards: ClassCardParts[] = GUARD_CLASS_ORDER.map((key, i) => {
    const config = GUARD_CLASSES[key];
    const x = 70 + i * 140;
    const y = 320;
    const width = 128;
    const height = 88;

    const glow = scene.add.circle(x + width / 2, y + height / 2, 60, config.accent, 0.05);
    const bg = scene.add
      .rectangle(x, y, width, height, 0x0f1626, 0.98)
      .setOrigin(0, 0);
    const border = scene.add
      .rectangle(x, y, width, height)
      .setOrigin(0, 0)
      .setStrokeStyle(1.5, config.accent, 0.28);
    const icon = createIcon(scene, x + width / 2, y + 27, config.icon, 22, config.accent);
    const name = scene.add.text(x + width / 2, y + 52, config.name, {
      fontFamily: UI_FONT.body,
      fontSize: '11px',
      fontStyle: 'bold',
      color: '#8fa3ba',
      letterSpacing: 1,
    }).setOrigin(0.5);
    const tagline = scene.add.text(x + width / 2, y + 68, config.tagline, {
      fontFamily: UI_FONT.body,
      fontSize: '7px',
      fontStyle: 'bold',
      color: '#64748b',
      align: 'center',
      wordWrap: { width: width - 12 },
      lineSpacing: 1,
    }).setOrigin(0.5, 0);

    const hit = scene.add
      .rectangle(x, y, width, height, 0x000000, 0)
      .setOrigin(0, 0)
      .setInteractive({ useHandCursor: true });
    hit.on('pointerup', () => {
      if (selectedClass === key) return;
      selectedClass = key;
      classSelect.onChange(key);
      refreshClasses();
    });
    hit.on('pointerover', () => {
      if (selectedClass !== key) border.setStrokeStyle(1.5, config.accent, 0.6);
    });
    hit.on('pointerout', () => {
      if (selectedClass !== key) border.setStrokeStyle(1.5, config.accent, 0.28);
    });

    screen.add([glow, bg, border, icon, name, tagline, hit]);
    return { key, bg, border, glow, icon, name, tagline };
  });

  function refreshClasses(): void {
    for (const card of classCards) {
      const config = GUARD_CLASSES[card.key];
      const active = card.key === selectedClass;
      card.bg.setFillStyle(active ? 0x1b2436 : 0x0f1626, 0.98);
      card.border.setStrokeStyle(
        active ? 2.5 : 1.5,
        config.accent,
        active ? 0.95 : 0.28
      );
      card.glow.setAlpha(active ? 0.16 : 0.05);
      card.icon.setAlpha(active ? 1 : 0.6);
      card.name.setColor(active ? '#f4ecd8' : '#8fa3ba');
      card.tagline.setColor(active ? '#c3cedd' : '#64748b');
    }
  }
  refreshClasses();

  // ------------------------------------------------------- ГЛУБИНА СПУСКА
  // Лестница 0–MAX_DEPTH под карточками класса: стрелки листают только
  // открытые ступени выбранной локации.
  let selectedLevel = Phaser.Math.Clamp(levelSelect.index, 0, Math.max(0, levelSelect.levels.length - 1));

  const depthLabel = scene.add.text(70, 430, 'ГЛУБИНА СПУСКА', {
    fontFamily: UI_FONT.body,
    fontSize: '10px',
    fontStyle: 'bold',
    color: '#a8844c',
    letterSpacing: 3,
  });

  let selectedDepth = Phaser.Math.Clamp(
    levelSelect.depth,
    0,
    levelSelect.maxDepths[levelSelect.index] ?? 0
  );

  const depthStrip = scene.add.container(274, 468);
  const depthStripBg = scene.add
    .rectangle(0, 0, 408, 48, 0x0f1626, 0.96)
    .setStrokeStyle(2, UI_COLORS.brass, 0.95);
  const depthStripHighlight = scene.add.rectangle(0, -21, 400, 2, 0xffffff, 0.08);
  const depthTitle = scene.add.text(0, -11, '', {
    fontFamily: UI_FONT.body,
    fontSize: '11px',
    fontStyle: 'bold',
    color: '#f0c674',
    letterSpacing: 1,
  }).setOrigin(0.5);
  const depthDetail = scene.add.text(0, 9, '', {
    fontFamily: UI_FONT.mono,
    fontSize: '8px',
    fontStyle: 'bold',
    color: '#94a3b8',
  }).setOrigin(0.5);

  function renderDepth(): void {
    const max = levelSelect.maxDepths[selectedLevel] ?? 0;
    selectedDepth = Phaser.Math.Clamp(selectedDepth, 0, max);
    const effects = getDepthEffects(selectedDepth);
    if (selectedDepth === 0) {
      depthTitle.setText('ГЛУБИНА 0 · ОБЫЧНЫЙ СПУСК');
      depthDetail.setText(
        max > 0
          ? `ОТКРЫТО ДО ГЛУБИНЫ ${max} · НАГРАДА ×1.00`
          : 'СЛЕДУЮЩАЯ ГЛУБИНА ОТКРОЕТСЯ ПОБЕДОЙ'
      );
    } else {
      depthTitle.setText(`ГЛУБИНА ${selectedDepth} / ${MAX_DEPTH}`);
      const hp = Math.round((effects.hpMultiplier - 1) * 100);
      const speed = Math.round((effects.enemySpeedMultiplier - 1) * 100);
      const heal = effects.healBetweenWaves ? '' : ' · БЕЗ ЛЕЧЕНИЯ';
      depthDetail.setText(
        `ТЕНИ +${hp}% HP · +${speed}% СКОРОСТИ · ЭХО ×${effects.rewardMultiplier.toFixed(2)}${heal}`
      );
    }
    depthDetail.setColor(selectedDepth > 0 ? '#7dd3fc' : '#94a3b8');
    const hasChoice = max > 0;
    depthPrev.container.setAlpha(hasChoice ? 1 : 0.25);
    depthNext.container.setAlpha(hasChoice ? 1 : 0.25);
  }

  function cycleDepth(direction: number): void {
    const max = levelSelect.maxDepths[selectedLevel] ?? 0;
    if (max <= 0) return;
    selectedDepth = (selectedDepth + direction + max + 1) % (max + 1);
    levelSelect.onDepthChange(selectedDepth);
    renderDepth();
  }

  const depthPrev = createLevelArrow(scene, -1, () => cycleDepth(-1), 180);
  const depthNext = createLevelArrow(scene, 1, () => cycleDepth(1), 180);
  depthStrip.add([
    depthStripBg,
    depthStripHighlight,
    depthTitle,
    depthDetail,
    depthPrev.container,
    depthNext.container,
  ]);
  renderDepth();

  // ------------------------------------------------------- КНОПКИ СПРАВА
  const menuX = 1000;
  const menuTitle = scene.add.text(menuX, 152, 'ЛАГЕРЬ СТРАЖА', {
    fontFamily: UI_FONT.body,
    fontSize: '11px',
    fontStyle: 'bold',
    color: '#a8844c',
    letterSpacing: 4,
  }).setOrigin(0.5);

  const startButton = createButton(scene, menuX, 240, 320, 64, 'СПУСТИТЬСЯ', {
    variant: 'primary',
    accent: UI_COLORS.ember,
    accentHex: '#fff7ed',
    onClick: onStart,
    fontSize: 17,
  });

  // Локация: сегментная полоска во всю ширину колонки. Стрелки — сегменты
  // по краям, между ними подпись выбранной локации.
  const levelStrip = scene.add.container(menuX, 180);
  const levelStripBg = scene.add
    .rectangle(0, 0, 320, 30, 0x0f1626, 0.96)
    .setStrokeStyle(2, UI_COLORS.brass, 0.95);
  const levelStripHighlight = scene.add.rectangle(0, -13, 314, 2, 0xffffff, 0.08);
  const levelStripSideLeft = scene.add.rectangle(-120, 0, 1, 22, UI_COLORS.brass, 0.35);
  const levelStripSideRight = scene.add.rectangle(120, 0, 1, 22, UI_COLORS.brass, 0.35);

  const levelLabel = scene.add.text(0, 0, '', {
    fontFamily: UI_FONT.body,
    fontSize: '10px',
    fontStyle: 'bold',
    color: '#f0c674',
    letterSpacing: 1,
  }).setOrigin(0.5);

  const renderLevel = (): void => {
    const unlocked = selectedLevel < levelSelect.unlocked;
    const roman = LEVEL_ROMAN[selectedLevel] ?? `${selectedLevel + 1}`;
    const name = levelSelect.levels[selectedLevel] ?? '';
    levelLabel.setText(
      unlocked ? `ЛОКАЦИЯ ${roman} · ${name.toUpperCase()}` : `ЛОКАЦИЯ ${roman} · ЗАКРЫТО`
    );
    levelLabel.setColor(unlocked ? '#f0c674' : '#64748b');
    startButton.container.setAlpha(unlocked ? 1 : 0.45);
  };

  const cycleLevel = (direction: number): void => {
    const count = Math.max(1, levelSelect.levels.length);
    selectedLevel = (selectedLevel + direction + count) % count;
    levelSelect.onChange(selectedLevel);
    const maxDepth = levelSelect.maxDepths[selectedLevel] ?? 0;
    if (selectedDepth > maxDepth) {
      selectedDepth = maxDepth;
      levelSelect.onDepthChange(selectedDepth);
    }
    renderLevel();
    renderDepth();
    refreshStats();
  };

  const levelPrev = createLevelArrow(scene, -1, () => cycleLevel(-1));
  const levelNext = createLevelArrow(scene, 1, () => cycleLevel(1));

  // Ховер по стрелкам подсвечивает всю полоску, как у обычных кнопок.
  for (const arrow of [levelPrev, levelNext]) {
    arrow.hit.on('pointerover', () => levelStripBg.setFillStyle(0x16203a, 0.98));
    arrow.hit.on('pointerout', () => levelStripBg.setFillStyle(0x0f1626, 0.96));
  }

  levelStrip.add([
    levelStripBg,
    levelStripHighlight,
    levelStripSideLeft,
    levelStripSideRight,
    levelLabel,
    levelPrev.container,
    levelNext.container,
  ]);

  renderLevel();

  const upgradesButton = createButton(scene, menuX, 311, 320, 50, 'УЛУЧШЕНИЯ', {
    variant: 'secondary',
    onClick: () => upgradesModal.open(),
    fontSize: 14,
  });

  const settingsButton = createButton(scene, menuX, 374, 320, 50, 'НАСТРОЙКИ', {
    variant: 'ghost',
    accent: UI_COLORS.brass,
    accentHex: '#f0c674',
    onClick: () => settingsModal.open(),
    fontSize: 13,
  });

  const book = createGuardBookModal(scene, screen, profileController);

  const helpButton = createButton(scene, menuX - 110, 437, 100, 50, 'ПАМЯТКА', {
    variant: 'ghost',
    accent: UI_COLORS.brass,
    accentHex: '#f0c674',
    onClick: () => help.open(),
    fontSize: 10,
  });

  const bookButton = createButton(scene, menuX, 437, 100, 50, 'КНИГА', {
    variant: 'ghost',
    accent: UI_COLORS.brass,
    accentHex: '#f0c674',
    onClick: () => book.open(),
    fontSize: 10,
  });

  const trialsButton = createButton(scene, menuX + 110, 437, 100, 50, 'ИСПЫТАНИЯ', {
    variant: 'ghost',
    accent: UI_COLORS.brass,
    accentHex: '#f0c674',
    onClick: () => trials.open(),
    fontSize: 9,
  });

  /** Кнопка показывает, сколько испытаний включено прямо сейчас. */
  const refreshTrialsButton = (): void => {
    const count = profileController.getProfile().activeTrials.length;
    trialsButton.label.setText(count > 0 ? `ИСПЫТАНИЯ · ${count}` : 'ИСПЫТАНИЯ');
    trialsButton.label.setColor(count > 0 ? '#7dd3fc' : '#f0c674');
  };

  // --------------------------------------------------------- СПУСК ДНЯ
  // Компактная карточка над колонкой меню: три строки текста и чип-кнопка,
  // чтобы не закрывать логотип, центральную арку и сидящего стража.
  const dailyProfile = profileController.getProfile();
  const dailyKey = getDailyKey();
  const dailyRun = getDailyRun(dailyKey, dailyProfile.unlockedLevels);
  const dailyUsed = dailyProfile.daily.key === dailyKey && dailyProfile.daily.used;
  const dailyRoman = LEVEL_ROMAN[dailyRun.levelIndex] ?? `${dailyRun.levelIndex + 1}`;
  const dailyLevelName = LEVELS[dailyRun.levelIndex]?.name ?? '';
  const dailyTrialNames = dailyRun.trials.map((key) => TRIALS[key].name).join(' · ');

  const dailyPanel = createPanel(scene, 840, 40, 320, 96, UI_COLORS.mana, {
    alpha: 0.96,
  });

  const dailyHeader = scene.add.text(856, 58, `СПУСК ДНЯ · ${formatDailyKey(dailyKey)}`, {
    fontFamily: UI_FONT.body,
    fontSize: '9px',
    fontStyle: 'bold',
    color: '#7dd3fc',
    letterSpacing: 1,
  }).setOrigin(0, 0.5);

  const dailyReward = scene.add.text(1144, 58, `ЭХО ×${DAILY_ECHO_BONUS.toFixed(1)}`, {
    fontFamily: UI_FONT.mono,
    fontSize: '10px',
    fontStyle: 'bold',
    color: '#7dd3fc',
  }).setOrigin(1, 0.5);

  const dailyLocation = scene.add.text(
    856,
    74,
    `ЛОКАЦИЯ ${dailyRoman} · ${dailyLevelName.toUpperCase()}`,
    {
      fontFamily: UI_FONT.body,
      fontSize: '9px',
      fontStyle: 'bold',
      color: '#f0c674',
      letterSpacing: 0.5,
    }
  ).setOrigin(0, 0.5);

  // Испытаний всегда два, поэтому строка умещается без переноса.
  const dailyTrials = scene.add.text(856, 90, `ИСПЫТАНИЯ · ${dailyTrialNames}`, {
    fontFamily: UI_FONT.body,
    fontSize: '7px',
    color: '#c3cedd',
    letterSpacing: 0.3,
  }).setOrigin(0, 0.5);

  const dailyStatus = scene.add.text(
    856,
    110,
    dailyUsed
      ? dailyProfile.daily.bestRank
        ? `ЛУЧШИЙ РЕЗУЛЬТАТ ${dailyProfile.daily.bestRank} · ${formatNumber(dailyProfile.daily.bestScore)}`
        : 'ПОПЫТКА ИСПОЛЬЗОВАНА'
      : 'ОДНА ПОПЫТКА В ДЕНЬ',
    {
      fontFamily: UI_FONT.body,
      fontSize: '7px',
      fontStyle: 'bold',
      color: dailyUsed ? '#8b9bb0' : '#7dd3fc',
      letterSpacing: 0.3,
    }
  ).setOrigin(0, 0.5);

  const dailyButton = createButton(scene, 1096, 110, 96, 20, dailyUsed ? 'ЗАВТРА' : 'НАЧАТЬ', {
    variant: dailyUsed ? 'ghost' : 'primary',
    accent: UI_COLORS.mana,
    accentHex: '#e0f2fe',
    onClick: () => profileController.startDaily(),
    fontSize: 8,
  });
  if (dailyUsed) {
    dailyButton.background.disableInteractive();
    dailyButton.container.setAlpha(0.45);
  }

  // ------------------------------------------------ ХРОНИКА В ПРАВОЙ КОЛОНКЕ
  // Сверху Эхо, отдельный блок ранга, построчные рекорды и полоса мастерства.
  const statsPanel = createPanel(scene, 840, 492, 320, 200, UI_COLORS.brass, {
    alpha: 0.96,
  });

  const statsHeader = scene.add.text(856, 506, 'ХРОНИКА · ЛОКАЦИЯ I', {
    fontFamily: UI_FONT.body,
    fontSize: '9px',
    fontStyle: 'bold',
    color: '#7c8ba1',
    letterSpacing: 1.5,
  }).setOrigin(0, 0.5);

  const echoIcon = createIcon(scene, 1090, 506, 'crystal', 12, UI_COLORS.mana);
  const echoValue = scene.add.text(1144, 506, '0', {
    fontFamily: UI_FONT.mono,
    fontSize: '12px',
    fontStyle: 'bold',
    color: '#f0c674',
  }).setOrigin(1, 0.5);

  const statsDividerTop = createDivider(scene, 1000, 518, 288, UI_COLORS.brass);

  const rankMedallion = createMedallion(scene, 872, 546, 16, UI_COLORS.brass);
  const rankLetter = scene.add.text(894, 546, '—', {
    fontFamily: UI_FONT.display,
    fontSize: '32px',
    fontStyle: 'bold',
    color: '#64748b',
  }).setOrigin(0, 0.5);
  const rankCaption = scene.add.text(856, 524, 'ЛУЧШИЙ РАНГ', {
    fontFamily: UI_FONT.body,
    fontSize: '8px',
    fontStyle: 'bold',
    color: '#7c8ba1',
    letterSpacing: 1.5,
  }).setOrigin(0, 0.5);
  const rankTitle = scene.add.text(894, 546, 'ПОКА НЕТ', {
    fontFamily: UI_FONT.body,
    fontSize: '9px',
    fontStyle: 'bold',
    color: '#64748b',
    letterSpacing: 1,
  }).setOrigin(0, 0.5);

  const statsDividerRank = createDivider(scene, 1000, 570, 288, UI_COLORS.brass);

  const statDefs = [
    { caption: 'ЛУЧШИЙ СЧЁТ', y: 584 },
    { caption: 'ЛУЧШЕЕ ВРЕМЯ', y: 602 },
    { caption: 'СПУСКИ', y: 620 },
    { caption: 'ПОБЕДЫ', y: 638 },
  ] as const;

  const statRows = statDefs.map(({ caption, y }) => {
    const label = scene.add.text(856, y, caption, {
      fontFamily: UI_FONT.body,
      fontSize: '9px',
      fontStyle: 'bold',
      color: '#7c8ba1',
      letterSpacing: 1.5,
    }).setOrigin(0, 0.5);
    const value = scene.add.text(1144, y, '—', {
      fontFamily: UI_FONT.mono,
      fontSize: '12px',
      fontStyle: 'bold',
      color: '#e8eef7',
    }).setOrigin(1, 0.5);
    return { label, value };
  });

  const statsDividerBottom = createDivider(scene, 1000, 648, 288, UI_COLORS.brass);

  const masteryLabel = scene.add.text(856, 660, 'МАСТЕРСТВО', {
    fontFamily: UI_FONT.body,
    fontSize: '9px',
    fontStyle: 'bold',
    color: '#7c8ba1',
    letterSpacing: 1.5,
  }).setOrigin(0, 0.5);

  const masteryDiamonds = MASTERY_STEPS.map((_, index) =>
    scene.add.rectangle(1010 + index * 16, 660, 7, 7, UI_COLORS.panelLine, 0.6).setAngle(45)
  );

  const masteryValue = scene.add.text(1144, 660, '0/3', {
    fontFamily: UI_FONT.mono,
    fontSize: '11px',
    fontStyle: 'bold',
    color: '#f0c674',
  }).setOrigin(1, 0.5);

  const masteryHint = scene.add.text(856, 676, '', {
    fontFamily: UI_FONT.body,
    fontSize: '9px',
    color: '#7c8ba1',
  }).setOrigin(0, 0.5);

  const refreshStats = (): void => {
    const profile = profileController.getProfile();
    const levelStats = profile.levelStats[selectedLevel] ?? profile.levelStats[0];
    const roman = LEVEL_ROMAN[selectedLevel] ?? `${selectedLevel + 1}`;
    const mastery = getMastery(profile.maxDepth[selectedLevel] ?? 0);

    statsHeader.setText(`ХРОНИКА · ЛОКАЦИЯ ${roman}`);
    echoValue.setText(formatNumber(profile.echo));

    // Рекорд выбранной локации: цвет и кегль зависят от длины ранга.
    const style = levelStats.bestRank ? RANK_STYLES[levelStats.bestRank] : null;
    const rankText = levelStats.bestRank ?? '—';
    rankLetter.setText(rankText);
    rankLetter.setFontSize(rankFontSize(rankText, 32, 3));
    rankLetter.setColor(style?.hex ?? '#64748b');
    rankTitle.setText(levelStats.bestRank ? RANK_TITLES[levelStats.bestRank] : 'ПОКА НЕТ');
    rankTitle.setColor(style?.hex ?? '#64748b');
    // Название стоит справа от буквы: ширина ранга разная, поэтому позиция
    // пересчитывается после смены текста и кегля.
    rankTitle.setPosition(rankLetter.x + rankLetter.width + 10, rankLetter.y);

    statRows[0].value.setText(formatNumber(levelStats.bestScore));
    statRows[1].value.setText(formatRunTime(levelStats.bestTime));
    statRows[2].value.setText(`${levelStats.runs}`);
    statRows[3].value.setText(`${levelStats.victories}`);

    masteryDiamonds.forEach((diamond, index) => {
      const filled = index < mastery.tier;
      diamond.setFillStyle(
        filled ? UI_COLORS.brassBright : UI_COLORS.panelLine,
        filled ? 1 : 0.6
      );
    });
    masteryValue.setText(`${mastery.tier}/${MASTERY_STEPS.length}`);
    if (mastery.depthToNext === null) {
      masteryHint.setText('ВСЕ СТУПЕНИ ОТКРЫТЫ');
    } else {
      const nextStep =
        MASTERY_STEPS[Math.min(mastery.tier, MASTERY_STEPS.length - 1)];
      masteryHint.setText(`«${nextStep.title}» · ещё ${mastery.depthToNext} ур. глубины`);
    }
  };
  refreshStats();

  screen.add([
    emblemGlow,
    emblem,
    subtitle,
    titleLine1,
    titleLine2,
    logoDivider,
    lore,
    sloganText,
    classLabel,
    depthLabel,
    depthStrip,
    menuTitle,
    levelStrip,
    startButton.container,
    upgradesButton.container,
    settingsButton.container,
    helpButton.container,
    bookButton.container,
    trialsButton.container,
    dailyPanel,
    dailyHeader,
    dailyReward,
    dailyLocation,
    dailyTrials,
    dailyStatus,
    dailyButton.container,
    statsPanel,
    statsHeader,
    echoIcon,
    echoValue,
    statsDividerTop,
    rankMedallion,
    rankLetter,
    rankCaption,
    rankTitle,
    statsDividerRank,
    ...statRows.flatMap((row) => [row.label, row.value]),
    statsDividerBottom,
    masteryLabel,
    ...masteryDiamonds,
    masteryValue,
    masteryHint,
  ]);

  // Версия в левом нижнем углу: одна строка, не мешает композиции.
  const versionText = scene.add.text(24, height - 22, `v${__APP_VERSION__}`, {
    fontFamily: UI_FONT.mono,
    fontSize: '10px',
    color: '#4b5a70',
    letterSpacing: 1,
  }).setOrigin(0, 1);
  screen.add(versionText);

  const help = createHelpModal(scene, screen);
  const settingsModal = createSettingsModal(scene, screen, settingsController);
  const upgradesModal = createUpgradesModal(scene, screen, profileController, refreshStats);
  const trials = createTrialsModal(scene, screen, profileController, refreshTrialsButton);
  refreshTrialsButton();

  scene.tweens.add({
    targets: emblemGlow,
    scale: 1.3,
    alpha: 0.05,
    duration: 1700,
    yoyo: true,
    repeat: -1,
    ease: 'Sine.easeInOut',
  });

  const baseScale = emblem.scale;
  scene.tweens.add({
    targets: emblem,
    scale: baseScale * 1.08,
    duration: 750,
    yoyo: true,
    repeat: -1,
    ease: 'Sine.easeInOut',
  });
}

// ============================================================================
// ПЕРЕХОД МЕЖДУ ЛОКАЦИЯМИ
// ============================================================================

/** Graphics в Phaser 4 принимает точки только как полноценные Vector2. */
const point = (x: number, y: number): Phaser.Math.Vector2 =>
  new Phaser.Math.Vector2(x, y);

/**
 * Короткий спуск перед началом забега: полноэкранная шахта, деревянная рама,
 * блок с канатом, рыцарь с факелом и табличка с названием локации.
 * `onCovered` вызывается, пока экран ещё полностью закрыт: под ним можно
 * собрать карту. `onDone` — после того, как оверлей погас.
 */
export function playLocationTransition(
  scene: Phaser.Scene,
  overlay: Phaser.GameObjects.Container,
  levelIndex: number,
  onDone: () => void,
  onCovered?: () => void
): void {
  const width = WORLD_WIDTH;
  const height = WORLD_HEIGHT;
  const reduced =
    typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const duration = reduced ? 380 : 1650;

  const root = scene.add.container(0, 0);
  overlay.add(root);

  // Чёрная подложка на случай любой щели при масштабировании.
  const black = scene.add
    .rectangle(0, 0, width, height, 0x05070c, 1)
    .setOrigin(0, 0);
  root.add(black);

  // ------------------------------------------------------------ КАМЕННАЯ ШАХТА
  // Кладка идёт от края до края: пустых полос сверху и по бокам нет.
  const stone = scene.add.graphics();
  stone.fillStyle(0x05070c, 1);
  stone.fillRect(0, 0, width, height);

  const brickHeight = 44;
  const brickWidth = 112;
  for (let row = 0; row * brickHeight < height; row++) {
    const y = row * brickHeight;
    const offset = row % 2 === 0 ? 0 : brickWidth / 2;
    const shade = row % 3 === 0 ? 0x0a101a : row % 3 === 1 ? 0x0b1220 : 0x090e17;

    for (let x = -brickWidth; x < width + brickWidth; x += brickWidth) {
      const bx = x + offset;
      stone.fillStyle(shade, 1);
      stone.fillRect(bx + 2, y + 2, brickWidth - 4, brickHeight - 4);
      stone.lineStyle(1, 0x1a2434, 0.55);
      stone.strokeRect(bx + 2, y + 2, brickWidth - 4, brickHeight - 4);
    }
  }

  // Центральный колодец темнее, с направляющими и лестницей на задней стенке.
  const shaftLeft = width * 0.28;
  const shaftRight = width * 0.72;
  stone.fillStyle(0x03060b, 0.55);
  stone.fillRect(shaftLeft, 0, shaftRight - shaftLeft, height);
  stone.lineStyle(2, 0x1e293b, 0.8);
  stone.lineBetween(shaftLeft, 0, shaftLeft, height);
  stone.lineBetween(shaftRight, 0, shaftRight, height);

  const ladderLeft = width / 2 - 70;
  const ladderRight = width / 2 + 70;
  stone.lineStyle(2, 0x16202f, 0.9);
  stone.lineBetween(ladderLeft, 0, ladderLeft, height);
  stone.lineBetween(ladderRight, 0, ladderRight, height);
  for (let y = 60; y < height; y += 72) {
    stone.lineBetween(ladderLeft, y, ladderRight, y);
  }
  root.add(stone);

  // ------------------------------------------------------------ ДЕРЕВЯННАЯ РАМА
  const frame = scene.add.graphics();
  frame.fillStyle(0x2a1b10, 1);
  frame.fillRect(0, 8, width, 32);
  frame.fillStyle(0x1b120a, 1);
  frame.fillRect(0, 34, width, 8);
  frame.lineStyle(1, 0x3f2a16, 0.7);
  for (let x = 20; x < width; x += 46) {
    frame.lineBetween(x, 12, x + 18, 30);
  }

  // Боковые стойки.
  frame.fillStyle(0x24180f, 1);
  frame.fillRect(shaftLeft - 12, 0, 24, height);
  frame.fillRect(shaftRight - 12, 0, 24, height);
  frame.lineStyle(1, 0x3f2a16, 0.6);
  for (let y = 60; y < height; y += 54) {
    frame.lineBetween(shaftLeft - 10, y, shaftLeft + 10, y + 14);
    frame.lineBetween(shaftRight - 10, y, shaftRight + 10, y + 14);
  }

  // Поперечины и болты.
  for (const y of [height * 0.36, height * 0.68]) {
    frame.fillStyle(0x2a1b10, 1);
    frame.fillRect(shaftLeft, y, shaftRight - shaftLeft, 14);
    frame.fillStyle(0x64748b, 0.8);
    for (let x = shaftLeft + 24; x < shaftRight; x += 64) {
      frame.fillCircle(x, y + 7, 2);
    }
  }
  frame.fillStyle(0x64748b, 0.85);
  for (let x = 26; x < width; x += 82) {
    frame.fillCircle(x, 24, 2.5);
  }
  root.add(frame);
  root.add(createVignette(scene, width, height, 0x000000, 0.55));

  // ------------------------------------------------------------ БЛОК И КАНАТ
  const pulleyY = 52;
  const pulley = scene.add.graphics();
  pulley.fillStyle(0x1b2536, 1);
  pulley.fillRect(width / 2 - 30, 30, 60, 10);
  pulley.fillCircle(width / 2, pulleyY, 18);
  pulley.lineStyle(3, 0x475569, 1);
  pulley.strokeCircle(width / 2, pulleyY, 18);
  pulley.lineStyle(2, 0x94a3b8, 0.8);
  pulley.strokeCircle(width / 2, pulleyY, 8);
  for (let i = 0; i < 4; i++) {
    const angle = Math.PI / 4 + (Math.PI / 2) * i;
    pulley.lineBetween(
      width / 2 + Math.cos(angle) * 8,
      pulleyY + Math.sin(angle) * 8,
      width / 2 + Math.cos(angle) * 17,
      pulleyY + Math.sin(angle) * 17
    );
  }
  root.add(pulley);

  // Канат живёт отдельно от рыцаря и каждый кадр идёт от блока к руке.
  // Поэтому при спуске сверху не появляется разрыв.
  const rope = scene.add.graphics();
  root.add(rope);

  // ------------------------------------------------------------ РЫЦАРЬ
  const climber = scene.add.container(width / 2, 150).setScale(1.3);
  const glowKey = ensureGlowTexture(scene);
  const torchGlow = scene.add
    .image(18, -20, glowKey)
    .setDisplaySize(180, 180)
    .setTint(0xf59e0b)
    .setAlpha(0.24)
    .setBlendMode(Phaser.BlendModes.ADD);

  const body = scene.add.graphics();

  // Плащ.
  body.fillStyle(0x2a0d0d, 1);
  body.fillPoints(
    [
      point(10, -24),
      point(24, -6),
      point(20, 22),
      point(2, 26),
      point(-10, 8),
      point(-6, -18),
    ],
    true
  );
  body.lineStyle(1, 0x4c1a1a, 0.8);
  body.lineBetween(12, -14, 14, 18);
  body.lineBetween(18, -2, 18, 18);

  // Торс и кольчуга.
  body.fillStyle(0x111827, 1);
  body.fillEllipse(0, -8, 26, 36);
  body.fillStyle(0x334155, 0.45);
  for (let i = 0; i < 8; i++) {
    body.fillCircle(-8 + (i % 3) * 7, -16 + Math.floor(i / 3) * 8, 1.2);
  }

  // Наплечник.
  body.fillStyle(0x1e293b, 1);
  body.fillEllipse(-10, -20, 20, 12);
  body.lineStyle(1, 0x475569, 0.8);
  body.strokeEllipse(-10, -20, 20, 12);

  // Шлем, забрало и плюмаж.
  body.fillStyle(0x111827, 1);
  body.fillCircle(0, -32, 10);
  body.lineStyle(2, 0x475569, 0.9);
  body.strokeCircle(0, -32, 10);
  body.fillStyle(0x334155, 1);
  body.fillRect(-2, -40, 4, 14);
  body.fillStyle(0xfbbf24, 0.9);
  body.fillRect(2, -35, 4, 2);
  body.fillStyle(0x7f1d1d, 1);
  body.fillPoints(
    [point(-2, -42), point(6, -50), point(10, -42), point(2, -38)],
    true
  );
  body.fillStyle(0xb91c1c, 0.8);
  body.fillPoints([point(0, -43), point(6, -47), point(6, -42)], true);

  // Руки: одна держится за канат, вторая держит факел.
  body.lineStyle(4, 0x1e293b, 1);
  body.lineBetween(-8, -18, -2, -44);
  body.lineBetween(8, -16, 16, -22);
  body.fillStyle(0x475569, 1);
  body.fillCircle(-2, -46, 3);
  body.fillCircle(16, -22, 3);

  // Пояс и ножны.
  body.fillStyle(0x3f2a16, 1);
  body.fillRect(-12, -2, 24, 5);
  body.fillStyle(0xf0c674, 0.9);
  body.fillRect(-3, -3, 6, 7);

  // Ноги и сапоги.
  body.fillStyle(0x0f172a, 1);
  body.fillRoundedRect(-9, 12, 8, 20, 3);
  body.fillRoundedRect(2, 12, 8, 20, 3);
  body.fillStyle(0x1e293b, 1);
  body.fillEllipse(-5, 32, 12, 6);
  body.fillEllipse(6, 32, 12, 6);

  // Щит за спиной.
  const shield = [
    point(-18, -16),
    point(-8, -22),
    point(-4, 4),
    point(-14, 16),
    point(-24, 4),
  ];
  body.fillStyle(0x1e293b, 1);
  body.fillPoints(shield, true);
  body.lineStyle(2, 0x64748b, 0.9);
  body.strokePoints(shield, true);
  body.fillStyle(0xf0c674, 0.8);
  body.fillPoints(
    [point(-14, -6), point(-10, 0), point(-14, 6), point(-18, 0)],
    true
  );

  // Факел.
  body.fillStyle(0x6b4423, 1);
  body.fillRect(14, -24, 4, 18);
  body.fillStyle(0xf97316, 0.9);
  body.fillEllipse(16, -30, 14, 22);
  body.fillStyle(0xfbbf24, 1);
  body.fillEllipse(16, -29, 9, 16);
  body.fillStyle(0xfef3c7, 1);
  body.fillEllipse(16, -27, 4, 9);

  // Угольки от факела.
  const embers: Phaser.GameObjects.Arc[] = [];
  for (let i = 0; i < 5; i++) {
    const ember = scene.add.circle(
      16,
      -34,
      Phaser.Math.FloatBetween(1, 2),
      0xfbbf24,
      0.8
    );
    embers.push(ember);
    scene.tweens.add({
      targets: ember,
      x: 16 + Phaser.Math.Between(-18, 18),
      y: -34 - Phaser.Math.Between(30, 70),
      alpha: 0,
      duration: Phaser.Math.Between(900, 1600),
      delay: Phaser.Math.Between(0, 900),
      repeat: -1,
      onRepeat: () => {
        ember.setPosition(16, -34);
        ember.setAlpha(0.8);
      },
    });
  }

  climber.add([torchGlow, body, ...embers]);
  climber.setAlpha(0);
  root.add(climber);

  const updateRope = (): void => {
    const handY = climber.y - 46 * climber.scaleY;
    rope.clear();
    rope.lineStyle(2.5, 0x8a6a3b, 0.95);
    rope.lineBetween(width / 2, pulleyY + 16, climber.x, handY);
    rope.lineStyle(1, 0xd6b483, 0.35);
    rope.lineBetween(width / 2, pulleyY + 16, climber.x, handY);
  };
  scene.events.on('update', updateRope);
  updateRope();

  // ------------------------------------------------------------ ТАБЛИЧКА
  const roman = LEVEL_ROMAN[levelIndex] ?? `${levelIndex + 1}`;
  const levelName = LEVELS[levelIndex]?.name ?? '';

  const plaque = scene.add.container(width / 2, height - 84);
  const plaquePanel = createPanel(scene, -250, -52, 500, 104, UI_COLORS.brass, {
    alpha: 0.97,
    glow: true,
  });
  const plaqueCaption = scene.add
    .text(0, -34, 'СПУСК', {
      fontFamily: UI_FONT.body,
      fontSize: '10px',
      fontStyle: 'bold',
      color: '#a8844c',
      letterSpacing: 6,
    })
    .setOrigin(0.5);
  const plaqueLocation = scene.add
    .text(0, -12, `ЛОКАЦИЯ ${roman}`, {
      fontFamily: UI_FONT.body,
      fontSize: '10px',
      fontStyle: 'bold',
      color: '#f0c674',
      letterSpacing: 2,
    })
    .setOrigin(0.5);
  const plaqueDivider = createDivider(scene, 0, -22, 220, UI_COLORS.brass);
  const plaqueName = scene.add
    .text(0, 16, levelName.toUpperCase(), {
      fontFamily: UI_FONT.display,
      fontSize: '26px',
      fontStyle: 'bold',
      color: '#f4ecd8',
    })
    .setOrigin(0.5);

  plaque.add([plaquePanel, plaqueCaption, plaqueLocation, plaqueDivider, plaqueName]);
  plaque.setAlpha(0);
  root.add(plaque);

  const cleanup = (): void => {
    scene.events.off('update', updateRope);
    scene.tweens.killTweensOf([climber, plaque, torchGlow, ...embers]);
  };
  root.once('destroy', cleanup);

  let finished = false;
  const finish = (): void => {
    if (finished) return;
    finished = true;
    cleanup();
    // Карта собирается, пока переход ещё непрозрачен.
    onCovered?.();
    scene.tweens.add({
      targets: root,
      alpha: 0,
      duration: reduced ? 120 : 320,
      ease: 'Quad.easeOut',
      onComplete: () => {
        root.destroy();
        onDone();
      },
    });
  };

  // Клик в любом месте пропускает спуск.
  black.setInteractive({ useHandCursor: true });
  black.on('pointerup', finish);

  // Появление рыцаря и таблички.
  scene.tweens.add({
    targets: climber,
    alpha: 1,
    duration: reduced ? 100 : 320,
    delay: 80,
    ease: 'Quad.easeOut',
  });
  scene.tweens.add({
    targets: plaque,
    alpha: 1,
    y: height - 96,
    duration: reduced ? 160 : 480,
    delay: reduced ? 60 : duration * 0.25,
    ease: 'Quad.easeOut',
  });
  scene.tweens.add({
    targets: torchGlow,
    alpha: 0.18,
    duration: 900,
    yoyo: true,
    repeat: -1,
    ease: 'Sine.easeInOut',
  });
  scene.tweens.add({
    targets: climber,
    angle: { from: -2.5, to: 2.5 },
    duration: 1500,
    yoyo: true,
    repeat: -1,
    ease: 'Sine.easeInOut',
  });

  // Спуск. Канат тянется за рукой, поэтому верхний край всегда закрыт.
  scene.tweens.add({
    targets: climber,
    y: height * 0.58,
    duration,
    ease: 'Sine.easeInOut',
    onComplete: finish,
  });
}

// ============================================================================
// ЭКРАНЫ ИТОГОВ
// ============================================================================

interface ResultScreenOptions {
  badge: string;
  title: string;
  accent: number;
  accentHex: string;
  primaryLabel: string;
  primaryTextColor: string;
  onRetry: () => void;
  onBackToMenu: () => void;
}

function createRankBlock(
  scene: Phaser.Scene,
  rank: RankResult,
  y: number
): Phaser.GameObjects.Container {
  const group = scene.add.container(0, y);
  const style = RANK_STYLES[rank.letter];

  const rays = scene.add.graphics();
  rays.lineStyle(2, style.accent, 0.22);
  for (let i = 0; i < 12; i++) {
    const angle = (Math.PI * 2 * i) / 12;
    rays.lineBetween(
      Math.cos(angle) * 72,
      Math.sin(angle) * 72,
      Math.cos(angle) * 96,
      Math.sin(angle) * 96
    );
  }
  group.add(rays);

  const medallion = createMedallion(scene, 0, 0, 62, style.accent);
  group.add(medallion);

  const letter = scene.add.text(0, 2, rank.letter, {
    fontFamily: UI_FONT.display,
    fontSize: `${rankFontSize(rank.letter, 56, 8)}px`,
    fontStyle: 'bold',
    color: style.hex,
  }).setOrigin(0.5);
  group.add(letter);

  group.setAlpha(0);
  group.setScale(1.5);
  scene.tweens.add({
    targets: group,
    alpha: 1,
    scale: 1,
    delay: 140,
    duration: 320,
    ease: 'Back.easeOut',
  });

  return group;
}

function drawResultScreen(
  scene: Phaser.Scene,
  overlay: Phaser.GameObjects.Container,
  stats: GameOverStats,
  options: ResultScreenOptions
): void {
  const screen = createScreenBase(scene, overlay, options.accent);
  const card = scene.add.container(WORLD_WIDTH / 2, WORLD_HEIGHT / 2);

  const panel = createPanel(scene, -420, -325, 840, 650, options.accent, { glow: true });
  card.add(panel);

  const badge = scene.add.text(0, -270, options.badge, {
    fontFamily: UI_FONT.body,
    fontSize: '11px',
    fontStyle: 'bold',
    color: options.accentHex,
    letterSpacing: 5,
  }).setOrigin(0.5);

  const title = scene.add.text(0, -232, options.title, {
    fontFamily: UI_FONT.display,
    fontSize: '40px',
    fontStyle: 'bold',
    color: options.accentHex,
  }).setOrigin(0.5);

  const divider = createDivider(scene, 0, -190, 440, options.accent);

  const rank = calculateRank(stats);
  const rankStyle = RANK_STYLES[rank.letter];
  const rankBlock = createRankBlock(scene, rank, -116);

  const rankTitle = scene.add.text(0, -36, rank.title, {
    fontFamily: UI_FONT.body,
    fontSize: '12px',
    fontStyle: 'bold',
    color: rankStyle.hex,
    letterSpacing: 3,
  }).setOrigin(0.5);

  const statCells: [string, string][] = [
    ['ОЧКИ', `${stats.score}`],
    ['УБИТО', `${stats.killsCount}`],
    ['ВРЕМЯ', `${stats.survivalTime.toFixed(1)} сек`],
    ['ТОЧНОСТЬ', `${stats.accuracy}%`],
    ['ВОЛНА', `${stats.wave} / ${stats.wavesTotal}`],
    ['ЭТАЖ', formatFloor(stats.floor)],
  ];

  statCells.forEach(([label, value], index) => {
    const column = index % 2;
    const row = Math.floor(index / 2);
    const x = column === 0 ? -190 : 190;
    const y = 10 + row * 48;

    const cell = scene.add.container(x, y);
    const labelText = scene.add.text(0, -12, label, {
      fontFamily: UI_FONT.body,
      fontSize: '10px',
      fontStyle: 'bold',
      color: '#7c8ba1',
      letterSpacing: 2,
    }).setOrigin(0.5);

    const valueText = scene.add.text(0, 10, value, {
      fontFamily: UI_FONT.display,
      fontSize: '20px',
      fontStyle: 'bold',
      color: '#e8eef7',
    }).setOrigin(0.5);

    cell.add([labelText, valueText]);
    cell.setAlpha(0);
    cell.setY(y + 10);

    scene.tweens.add({
      targets: cell,
      alpha: 1,
      y,
      delay: 200 + index * 45,
      duration: 220,
      ease: 'Cubic.easeOut',
    });

    card.add(cell);
  });

  const footnote = scene.add.text(
    0,
    140,
    stats.newlyUnlockedLevel !== null
      ? `Собрано эфира: ${stats.manaCollected} · Боссов повержено: ${stats.bossesKilled} · Открыта локация ${
          LEVEL_ROMAN[stats.newlyUnlockedLevel - 1] ?? stats.newlyUnlockedLevel
        }`
      : `Собрано эфира: ${stats.manaCollected} · Боссов повержено: ${stats.bossesKilled}`,
    {
      fontFamily: UI_FONT.body,
      fontSize: '11px',
      color: stats.newlyUnlockedLevel !== null ? '#f0c674' : '#8b9bb0',
      letterSpacing: 1,
    }
  ).setOrigin(0.5);

  const echoPrefix = stats.daily ? 'СПУСК ДНЯ · ' : '';
  const depthPrefix = stats.depth > 0 ? `ГЛУБИНА ${stats.depth} · ` : '';
  const echoText = scene.add.text(
    0,
    162,
    stats.echoMultiplier > 1
      ? `${echoPrefix}${depthPrefix}+${stats.echoGained} ЭХА · ×${stats.echoMultiplier.toFixed(2)} · ВСЕГО ${stats.echoTotal}`
      : `${echoPrefix}${depthPrefix}+${stats.echoGained} ЭХА · ВСЕГО ${stats.echoTotal}`,
    {
      fontFamily: UI_FONT.body,
      fontSize: '13px',
      fontStyle: 'bold',
      color: '#f0c674',
      letterSpacing: 2,
    }
  ).setOrigin(0.5);

  // Победа подсказывает следующий ранг; смерть показывает только множитель.
  const nextRank =
    stats.victory && stats.trialsCount < VICTORY_RANKS.length - 1
      ? VICTORY_RANKS[stats.trialsCount + 1] ?? null
      : null;
  const trialLine = stats.victory
    ? nextRank !== null
      ? stats.trialsCount > 0
        ? `ИСПЫТАНИЯ ×${stats.trialMultiplier.toFixed(2)} · ДО ${nextRank}: +1 ИСПЫТАНИЕ`
        : `ДО ${nextRank}: +1 ИСПЫТАНИЕ`
      : `ИСПЫТАНИЯ ×${stats.trialMultiplier.toFixed(2)} · МАКСИМАЛЬНЫЙ РАНГ`
    : `ИСПЫТАНИЯ ×${stats.trialMultiplier.toFixed(2)}`;
  const showTrialLine = stats.victory || stats.trialMultiplier > 1;

  const trialText = scene.add.text(0, 184, trialLine, {
    fontFamily: UI_FONT.body,
    fontSize: '12px',
    fontStyle: 'bold',
    color: '#7dd3fc',
    letterSpacing: 2,
  }).setOrigin(0.5).setVisible(showTrialLine);

  // Новые достижения показываются одной строкой и слегка раздвигают кнопки.
  const newAchievements = stats.newAchievements
    .map((id) => getAchievement(id)?.name ?? id)
    .filter((name) => name.length > 0);
  const achievementLine =
    newAchievements.length === 1
      ? `НОВОЕ ДОСТИЖЕНИЕ · ${newAchievements[0]}`
      : `НОВЫХ ДОСТИЖЕНИЙ: ${newAchievements.length}`;
  const achievementText = scene.add.text(0, 198, achievementLine, {
    fontFamily: UI_FONT.body,
    fontSize: '10px',
    fontStyle: 'bold',
    color: '#f0c674',
    letterSpacing: 1,
  }).setOrigin(0.5).setVisible(newAchievements.length > 0);

  const primaryY = newAchievements.length > 0 ? 236 : 226;
  const secondaryY = newAchievements.length > 0 ? 298 : 288;

  // В «Спуске дня» второй попытки нет: единственная кнопка ведёт в лагерь,
  // а на месте второй строки остаётся напоминание о завтрашнем сбросе.
  const daily = stats.daily;
  const primaryLabel = daily ? 'В ЛАГЕРЬ' : options.primaryLabel;
  const primaryAction = daily ? options.onBackToMenu : options.onRetry;

  const primaryButton = createButton(scene, 0, primaryY, 340, 58, primaryLabel, {
    variant: 'primary',
    accent: options.accent,
    accentHex: options.primaryTextColor,
    onClick: primaryAction,
    fontSize: 17,
  });

  const dailyNote = scene.add.text(
    0,
    secondaryY,
    'ПОПЫТКА НА СЕГОДНЯ ИСПОЛЬЗОВАНА · ЖДИТЕ ЗАВТРА',
    {
      fontFamily: UI_FONT.body,
      fontSize: '10px',
      fontStyle: 'bold',
      color: '#7dd3fc',
      letterSpacing: 1,
    }
  ).setOrigin(0.5).setVisible(daily);

  const secondaryButton = createButton(scene, 0, secondaryY, 300, 46, 'В ЛАГЕРЬ', {
    variant: 'secondary',
    onClick: options.onBackToMenu,
    fontSize: 14,
  });
  secondaryButton.container.setVisible(!daily);

  card.add([
    badge,
    title,
    divider,
    rankBlock,
    rankTitle,
    footnote,
    echoText,
    trialText,
    achievementText,
    primaryButton.container,
    dailyNote,
    secondaryButton.container,
  ]);
  screen.add(card);

  animateCardIn(scene, card);
}

export function drawGameOverScreen(
  scene: Phaser.Scene,
  overlay: Phaser.GameObjects.Container,
  stats: GameOverStats,
  onRetry: () => void,
  onBackToMenu: () => void
): void {
  drawResultScreen(scene, overlay, stats, {
    badge: 'ИТОГИ ВЫЛАЗКИ',
    title: 'ФАКЕЛ ПОГАС',
    accent: 0xef4444,
    accentHex: '#f87171',
    primaryLabel: 'ЕЩЁ РАЗ',
    primaryTextColor: '#fff5f5',
    onRetry,
    onBackToMenu,
  });
}

export function drawVictoryScreen(
  scene: Phaser.Scene,
  overlay: Phaser.GameObjects.Container,
  stats: GameOverStats,
  onRetry: () => void,
  onBackToMenu: () => void
): void {
  const rank = calculateRank(stats);
  const style = RANK_STYLES[rank.letter];

  drawResultScreen(scene, overlay, stats, {
    badge: 'ПОБЕДА',
    title: 'КРИПТА ОЧИЩЕНА',
    accent: style.accent,
    accentHex: style.hex,
    primaryLabel: stats.newlyUnlockedLevel !== null ? 'ПРОДОЛЖИТЬ' : 'ЕЩЁ РАЗ',
    primaryTextColor: '#1a1205',
    onRetry,
    onBackToMenu,
  });
}

// ============================================================================
// ПАУЗА
// ============================================================================

export function drawPauseScreen(
  scene: Phaser.Scene,
  overlay: Phaser.GameObjects.Container,
  stats: GameOverStats,
  onResume: () => void,
  onRestart: () => void,
  onBackToMenu: () => void,
  settingsController: SettingsController,
  /** В «Спуске дня» рестарт запрещён: попытка уже потрачена. */
  allowRestart = true
): void {
  const screen = createScreenBase(scene, overlay, UI_COLORS.ember);
  const card = scene.add.container(WORLD_WIDTH / 2, WORLD_HEIGHT / 2);

  const panel = createPanel(scene, -360, -270, 720, 540, UI_COLORS.brass, { glow: true });
  card.add(panel);

  const badge = scene.add.text(0, -230, 'ИГРА ОСТАНОВЛЕНА', {
    fontFamily: UI_FONT.body,
    fontSize: '11px',
    fontStyle: 'bold',
    color: '#a8844c',
    letterSpacing: 5,
  }).setOrigin(0.5);

  const title = scene.add.text(0, -192, 'ПАУЗА', {
    fontFamily: UI_FONT.display,
    fontSize: '42px',
    fontStyle: 'bold',
    color: '#f4ecd8',
  }).setOrigin(0.5);

  const divider = createDivider(scene, 0, -148, 380, UI_COLORS.brass);

  const pauseStats: [string, string][] = [
    ['ВОЛНА', `${stats.wave} / ${stats.wavesTotal}`],
    ['ОЧКИ', `${stats.score}`],
    ['ЭТАЖ', formatFloor(stats.floor)],
    ['УБИТО', `${stats.killsCount}`],
    ['ВРЕМЯ', `${stats.survivalTime.toFixed(1)} сек`],
    ['ЗДОРОВЬЕ', `${stats.hp} / ${stats.maxHp}`],
  ];

  pauseStats.forEach(([label, value], index) => {
    const column = index % 3;
    const row = Math.floor(index / 3);
    const x = -220 + column * 220;
    const y = -88 + row * 82;

    const cell = scene.add.container(x, y);
    const labelText = scene.add.text(0, -13, label, {
      fontFamily: UI_FONT.body,
      fontSize: '10px',
      fontStyle: 'bold',
      color: '#7c8ba1',
      letterSpacing: 2,
    }).setOrigin(0.5);
    const valueText = scene.add.text(0, 11, value, {
      fontFamily: UI_FONT.display,
      fontSize: '22px',
      fontStyle: 'bold',
      color: '#e8eef7',
    }).setOrigin(0.5);

    cell.add([labelText, valueText]);
    card.add(cell);
  });

  const hint = scene.add.text(
    0,
    64,
    isTouchUi() ? 'Кнопка «Продолжить» вернёт в бой' : 'ESC — продолжить игру',
    {
      fontFamily: UI_FONT.body,
      fontSize: '12px',
      color: '#94a3b8',
    }
  ).setOrigin(0.5);

  const resumeButton = createButton(scene, 0, allowRestart ? 126 : 150, 340, 56, 'ПРОДОЛЖИТЬ', {
    variant: 'primary',
    accent: UI_COLORS.ember,
    onClick: onResume,
    fontSize: 16,
  });

  // Без рестарта нижний ряд поднимается, чтобы в карточке не осталось дыры.
  const bottomRowY = allowRestart ? 246 : 214;

  const settingsButton = createButton(scene, -100, bottomRowY, 190, 40, 'НАСТРОЙКИ', {
    variant: 'ghost',
    accent: UI_COLORS.brass,
    accentHex: '#f0c674',
    onClick: () => settingsModal.open(),
    fontSize: 12,
  });

  const menuButton = createButton(scene, 100, bottomRowY, 190, 40, 'В ЛАГЕРЬ', {
    variant: 'ghost',
    accent: UI_COLORS.brass,
    accentHex: '#f0c674',
    onClick: onBackToMenu,
    fontSize: 12,
  });

  card.add([badge, title, divider, hint, resumeButton.container]);
  if (allowRestart) {
    const restartButton = createButton(scene, 0, 190, 340, 48, 'НАЧАТЬ ЗАНОВО', {
      variant: 'secondary',
      onClick: onRestart,
      fontSize: 14,
    });
    card.add(restartButton.container);
  }
  card.add([settingsButton.container, menuButton.container]);
  screen.add(card);

  const settingsModal = createSettingsModal(scene, screen, settingsController);

  animateCardIn(scene, card);
}

// ============================================================================
// ДАРЫ ЭТАЖА
// ============================================================================

const BOON_ICONS: Record<BoonKey, IconKind> = {
  RAPID_FIRE: 'bolt',
  VITALITY: 'banner',
  LIGHT_STEP: 'move',
  CLEAR_SIGHT: 'torch',
  QUIET_FLAME: 'flame',
  WIDE_GATHER: 'crystal',
  DOUBLE_SHOT: 'aim',
  PIERCE: 'star',
  HOT_SHOT: 'flame',
  SECOND_WIND: 'clock',
  CRYPT_HEART: 'banner',
  LAST_SPARK: 'skull',
  ETERNAL_TORCH: 'torch',
};

/** Цвет рамки, подпись и свечение карточки зависят от редкости дара. */
const BOON_RARITY_STYLES: Record<
  BoonRarity,
  { label: string; accent: number; hex: string; glow: boolean }
> = {
  COMMON: { label: 'ОБЫЧНЫЙ', accent: UI_COLORS.brass, hex: '#f0c674', glow: false },
  RARE: { label: 'РЕДКИЙ', accent: UI_COLORS.mana, hex: '#7dd3fc', glow: false },
  LEGENDARY: { label: 'ЛЕГЕНДАРНЫЙ', accent: UI_COLORS.ember, hex: '#fb923c', glow: true },
};

/** Модалка выбора дара после этажа. Игра стоит, пока игрок не выберет. */
export function showBoonChoice(
  scene: Phaser.Scene,
  overlay: Phaser.GameObjects.Container,
  choices: BoonDefinition[],
  onPick: (key: BoonKey) => void
): void {
  const width = WORLD_WIDTH;
  const height = WORLD_HEIGHT;

  const backdrop = scene.add
    .rectangle(width / 2, height / 2, width, height, UI_COLORS.void, 0.78)
    .setInteractive();
  backdrop.setAlpha(0);
  overlay.add(backdrop);

  const panel = createPanel(scene, 120, 86, 1040, 548, UI_COLORS.ember, { glow: true });
  panel.setAlpha(0);
  overlay.add(panel);

  const title = scene.add.text(640, 132, 'ДАРЫ ЭТАЖА', {
    fontFamily: UI_FONT.display,
    fontSize: '34px',
    fontStyle: 'bold',
    color: '#f4ecd8',
    letterSpacing: 2,
  }).setOrigin(0.5);

  const subtitle = scene.add.text(640, 170, 'Выберите один дар — он продержится до конца спуска', {
    fontFamily: UI_FONT.body,
    fontSize: '12px',
    color: '#a9b7c9',
  }).setOrigin(0.5);

  const divider = createDivider(scene, 640, 196, 520, UI_COLORS.ember);
  const note = scene.add.text(640, 600, 'Дар действует только в этом спуске', {
    fontFamily: UI_FONT.body,
    fontSize: '11px',
    color: '#7c8ba1',
  }).setOrigin(0.5);

  const header = [title, subtitle, divider, note];
  header.forEach((item) => item.setAlpha(0));
  overlay.add(header);

  // Подложка и заголовок проявляются раньше карточек.
  scene.tweens.add({ targets: backdrop, alpha: 1, duration: 260, ease: 'Quad.easeOut' });
  scene.tweens.add({
    targets: panel,
    alpha: 1,
    delay: 50,
    duration: 300,
    ease: 'Quad.easeOut',
  });
  scene.tweens.add({
    targets: header,
    alpha: 1,
    delay: 120,
    duration: 300,
    ease: 'Quad.easeOut',
  });

  const cardWidth = 290;
  const gap = 30;
  const totalWidth = choices.length * cardWidth + (choices.length - 1) * gap;
  const startX = 640 - totalWidth / 2;

  choices.forEach((choice, index) => {
    const x = startX + index * (cardWidth + gap);
    const y = 228;
    const style = BOON_RARITY_STYLES[choice.rarity];

    const cardContainer = scene.add.container(x, y);
    overlay.add(cardContainer);

    const card = createPanel(scene, 0, 0, cardWidth, 300, style.accent, {
      glow: style.glow,
    });
    const rarity = scene.add.text(cardWidth / 2, 18, style.label, {
      fontFamily: UI_FONT.body,
      fontSize: '8px',
      fontStyle: 'bold',
      color: style.hex,
      letterSpacing: 1.5,
    }).setOrigin(0.5);

    const icon = createIcon(
      scene,
      cardWidth / 2,
      46,
      BOON_ICONS[choice.key],
      28,
      style.accent
    );
    const name = scene.add.text(cardWidth / 2, 78, choice.name, {
      fontFamily: UI_FONT.display,
      fontSize: '15px',
      fontStyle: 'bold',
      color: choice.rarity === 'LEGENDARY' ? '#fde68a' : '#f0c674',
      align: 'center',
      wordWrap: { width: cardWidth - 36 },
    }).setOrigin(0.5, 0);

    const cardDivider = createDivider(scene, cardWidth / 2, 112, cardWidth - 60, style.accent);

    const description = scene.add.text(22, 130, choice.description, {
      fontFamily: UI_FONT.body,
      fontSize: '12px',
      color: '#c3cedd',
      lineSpacing: 4,
      wordWrap: { width: cardWidth - 44 },
    });

    const effect = scene.add.text(22, 206, choice.effect, {
      fontFamily: UI_FONT.body,
      fontSize: '12px',
      fontStyle: 'bold',
      color: style.hex,
      wordWrap: { width: cardWidth - 44 },
    });

    const pickButton = createButton(scene, cardWidth / 2, 266, cardWidth - 70, 40, 'ВЗЯТЬ', {
      variant: 'primary',
      accent: UI_COLORS.ember,
      accentHex: '#1a1205',
      onClick: () => onPick(choice.key),
      fontSize: 13,
    });

    cardContainer.add([
      card,
      rarity,
      icon,
      name,
      cardDivider,
      description,
      effect,
      pickButton.container,
    ]);

    // Карточки выезжают снизу по очереди — окно «раскрывается».
    cardContainer.setAlpha(0);
    cardContainer.y = y + 22;
    scene.tweens.add({
      targets: cardContainer,
      y,
      alpha: 1,
      delay: 160 + index * 70,
      duration: 320,
      ease: 'Cubic.easeOut',
    });
  });
}
