import Phaser from 'phaser';
import { GAME_CONFIG } from '../core/gameConfig';
import { MAX_CLASS_HP_BONUS } from '../core/guardClasses';
import type { PhaseKey } from '../core/phases';
import { BOON_EFFECTS } from '../core/boons';
import { MASTERY_VALUES } from '../core/mastery';
import {
  createButton,
  createIcon,
  createMedallion,
  createPanel,
  setTextIfChanged,
  UI_COLORS,
  UI_DEPTH,
  UI_FONT,
} from './uiKit';

// ============================================================================
// HUD
// Три зоны в верхней полосе:
//  - «Страж»: уровень, здоровье, мана, опыт;
//  - «Факел»: текущая фаза и прогресс до следующей;
//  - «Хроника»: волна, остаток врагов, очки, время и убийства.
// Полоса босса живёт под индикатором фазы.
// ============================================================================

export interface BossHudStats {
  name: string;
  hpRatio: number;
  enraged: boolean;
}

/** Данные, которые HUD показывает каждый кадр. */
export interface HudStats {
  hp: number;
  /** Текущий максимум здоровья с учётом улучшений. */
  maxHp: number;
  mana: number;
  score: number;
  killsCount: number;
  survivalTime: number;
  slowedEnemies: number;
  wave: number;
  wavesTotal: number;
  /** Римский номер этажа: I, II или III. */
  floor: string;
  waveName: string;
  enemiesLeft: number;
  /** Для боссовой волны — число живых мобов свиты (без самого босса). */
  addsLeft: number | null;
  phase: PhaseKey;
  phaseProgress: number;
  phasePointsToNext: number;
  phaseNext: PhaseKey;
  /** Заряд «Вспышки факела»: 0..MAX_CHARGE. */
  flashCharge: number;
  /** Остаток перезарядки рывка в секундах: 0 — рывок готов. */
  dashCooldown: number;
  /** Полная перезарядка рывка с учётом улучшений: для кольца готовности. */
  dashCooldownMax: number;
  /** Цель ритуала последней волны этажа: null — обычная волна. */
  ritual: { name: string; progress: string; ratio: number | null } | null;
  boss: BossHudStats | null;
  /** Время кадра в секундах — для плавного «призрачного» урона босса. */
  dt: number;
}

/** Настройки HUD, которые зависят от устройства. */
export interface HudOptions {
  /** На телефоне ключевые подписи и цифры крупнее. */
  touch?: boolean;
  /** Кнопка паузы нужна там, где нет клавиши ESC. */
  onPause?: () => void;
  /** Тап по кольцу вспышки — то же, что Q на клавиатуре. */
  onFlash?: () => void;
  /** Тап по кольцу рывка — то же, что Shift на клавиатуре. */
  onDash?: () => void;
}

/** Круглая кнопка HUD: координаты и радиусы нажатия. */
export interface HudButton {
  x: number;
  y: number;
  radius: number;
  hitRadius: number;
}

// На компьютере обе кнопки стоят рядом под левой панелью, на телефоне —
// по краям под HUD: рывок слева, вспышка справа.
const FLASH_BUTTON_DESKTOP: HudButton = { x: 70, y: 196, radius: 40, hitRadius: 48 };
// На телефоне способности опущены к большим пальцам: до верхней полосы HUD
// приходилось тянуться во время боя.
const FLASH_BUTTON_TOUCH: HudButton = { x: 1210, y: 470, radius: 44, hitRadius: 56 };
const DASH_BUTTON_DESKTOP: HudButton = { x: 176, y: 196, radius: 34, hitRadius: 42 };
const DASH_BUTTON_TOUCH: HudButton = { x: 70, y: 470, radius: 44, hitRadius: 56 };

export function getFlashButton(touch: boolean): HudButton {
  return touch ? FLASH_BUTTON_TOUCH : FLASH_BUTTON_DESKTOP;
}

export function getDashButton(touch: boolean): HudButton {
  return touch ? DASH_BUTTON_TOUCH : DASH_BUTTON_DESKTOP;
}

export interface HudParts {
  container: Phaser.GameObjects.Container;
  /** Координаты кнопок: по ним же проверяются касания в GameScene. */
  flashButton: HudButton;
  dashButton: HudButton;
  /** Номер этажа в медальоне слева. */
  floorText: Phaser.GameObjects.Text;
  hpSegments: Phaser.GameObjects.Rectangle[];
  hpFlash: Phaser.GameObjects.Rectangle;
  manaBarFill: Phaser.GameObjects.Rectangle;
  manaValueText: Phaser.GameObjects.Text;
  scoreValueText: Phaser.GameObjects.Text;
  timeValueText: Phaser.GameObjects.Text;
  killsValueText: Phaser.GameObjects.Text;
  waveText: Phaser.GameObjects.Text;
  waveNameText: Phaser.GameObjects.Text;
  enemiesLeftText: Phaser.GameObjects.Text;
  slowedText: Phaser.GameObjects.Text;
  waveMedallionText: Phaser.GameObjects.Text;
  phaseTitleText: Phaser.GameObjects.Text;
  phaseProgressText: Phaser.GameObjects.Text;
  phaseBarFill: Phaser.GameObjects.Rectangle;
  phaseRing: Phaser.GameObjects.Arc;
  phaseGlow: Phaser.GameObjects.Arc;
  phaseIcon: Phaser.GameObjects.Container;
  flashArc: Phaser.GameObjects.Graphics;
  flashGlow: Phaser.GameObjects.Arc;
  flashIcon: Phaser.GameObjects.Container;
  dashArc: Phaser.GameObjects.Graphics;
  dashGlow: Phaser.GameObjects.Arc;
  dashIcon: Phaser.GameObjects.Container;
  /** Строка цели ритуала под центральной панелью. */
  ritualContainer: Phaser.GameObjects.Container;
  ritualNameText: Phaser.GameObjects.Text;
  ritualProgressText: Phaser.GameObjects.Text;
  ritualBarBg: Phaser.GameObjects.Rectangle;
  ritualBarFill: Phaser.GameObjects.Rectangle;
  bossBarContainer: Phaser.GameObjects.Container;
  bossBarFill: Phaser.GameObjects.Rectangle;
  bossBarGhost: Phaser.GameObjects.Rectangle;
  bossNameText: Phaser.GameObjects.Text;
  bossEnragedText: Phaser.GameObjects.Text;
  /** Предыдущее HP — чтобы ловить момент потери здоровья. */
  prevHp: number;
  /** Плавно догоняющая полоса урона босса. */
  bossGhostRatio: number;
}

const LEFT_PANEL = { x: 16, y: 14, width: 372, height: 132 };
const RIGHT_PANEL = { x: 892, y: 14, width: 372, height: 132 };
const PHASE_PANEL = { x: 520, y: 14, width: 240, height: 84 };

const HP_BAR = {
  x: 96,
  y: 34,
  width: 260,
  height: 24,
  gap: 4,
  /** Запасной максимум: база, мастерство, класс и дары, которые поднимают HP. */
  count:
    GAME_CONFIG.PLAYER.MAX_HP +
    MASTERY_VALUES.HP_BONUS +
    MAX_CLASS_HP_BONUS +
    BOON_EFFECTS.VITALITY_HP +
    BOON_EFFECTS.CRYPT_HEART_HP,
};

const MANA_BAR = {
  x: 96,
  y: 86,
  width: 260,
  innerWidth: 256,
  height: 18,
};

const BOSS_BAR = {
  width: 480,
  innerWidth: 476,
  innerHeight: 12,
};

function formatTime(seconds: number): string {
  if (seconds < 60) return `${seconds.toFixed(1)}с`;
  const whole = Math.floor(seconds);
  const minutes = Math.floor(whole / 60);
  const rest = whole % 60;
  return `${minutes}:${rest.toString().padStart(2, '0')}`;
}

function createStatLabel(
  scene: Phaser.Scene,
  x: number,
  y: number,
  text: string
): Phaser.GameObjects.Text {
  return scene.add.text(x, y, text, {
    fontFamily: UI_FONT.body,
    fontSize: '10px',
    fontStyle: 'bold',
    color: '#7c8ba1',
    letterSpacing: 2,
  });
}

export function createHud(scene: Phaser.Scene, options: HudOptions = {}): HudParts {
  const container = scene.add.container(0, 0).setDepth(UI_DEPTH.hud);
  // На телефоне увеличиваем только ключевые надписи, чтобы не ломать
  // плотную сетку панелей.
  const fontBoost = options.touch ? 1.2 : 1;
  const font = (size: number): string => `${Math.round(size * fontBoost)}px`;

  // ---------------------------------------------------------------- СТРАЖ
  const leftPanel = createPanel(
    scene,
    LEFT_PANEL.x,
    LEFT_PANEL.y,
    LEFT_PANEL.width,
    LEFT_PANEL.height,
    UI_COLORS.brass
  );
  container.add(leftPanel);

  const levelMedallion = createMedallion(scene, 48, 66, 30, UI_COLORS.brassBright);
  leftPanel.add(levelMedallion);

  const floorCaptionText = scene.add.text(48, 52, 'ЭТАЖ', {
    fontFamily: UI_FONT.body,
    fontSize: '8px',
    fontStyle: 'bold',
    color: '#8a6a3b',
    letterSpacing: 1,
  }).setOrigin(0.5);

  const floorText = scene.add.text(48, 70, 'I', {
    fontFamily: UI_FONT.display,
    fontSize: '24px',
    fontStyle: 'bold',
    color: '#f0c674',
  }).setOrigin(0.5);

  leftPanel.add([floorCaptionText, floorText]);

  const hpLabel = createStatLabel(scene, HP_BAR.x, 18, 'ЖИЗНЬ');
  leftPanel.add(hpLabel);

  const hpSlots: Phaser.GameObjects.Rectangle[] = [];
  const slotWidth =
    (HP_BAR.width - HP_BAR.gap * (HP_BAR.count - 1)) / HP_BAR.count;

  for (let i = 0; i < HP_BAR.count; i++) {
    const slot = scene.add
      .rectangle(
        HP_BAR.x + i * (slotWidth + HP_BAR.gap),
        HP_BAR.y,
        slotWidth,
        HP_BAR.height,
        UI_COLORS.blood
      )
      .setOrigin(0, 0)
      .setStrokeStyle(1, 0xfca5a5, 0.75);
    hpSlots.push(slot);
    leftPanel.add(slot);
  }

  const hpFlash = scene.add
    .rectangle(
      HP_BAR.x + HP_BAR.width / 2,
      HP_BAR.y + HP_BAR.height / 2,
      HP_BAR.width,
      HP_BAR.height,
      0xffffff,
      0
    )
    .setOrigin(0.5);
  leftPanel.add(hpFlash);

  const manaLabel = createStatLabel(scene, MANA_BAR.x, 70, 'МАНА');
  const manaValueText = scene.add.text(MANA_BAR.x + MANA_BAR.width, 70, '', {
    fontFamily: UI_FONT.body,
    fontSize: font(9),
    fontStyle: 'bold',
    color: '#7dd3fc',
  }).setOrigin(1, 0);

  const manaBarBg = scene.add
    .rectangle(MANA_BAR.x, MANA_BAR.y, MANA_BAR.width, MANA_BAR.height, 0x0c1422, 1)
    .setOrigin(0, 0)
    .setStrokeStyle(1, 0x334155, 0.9);

  const manaBarFill = scene.add
    .rectangle(
      MANA_BAR.x + 2,
      MANA_BAR.y + 2,
      MANA_BAR.innerWidth,
      MANA_BAR.height - 4,
      UI_COLORS.manaDeep
    )
    .setOrigin(0, 0);

  // Насечки стоимости выстрела: 15, 30, 45 ... единиц маны.
  const manaTicks = scene.add.graphics();
  manaTicks.lineStyle(1, 0x0b1220, 0.7);
  for (
    let value = GAME_CONFIG.COMBAT.SHOT_MANA_COST;
    value < GAME_CONFIG.COMBAT.MAX_MANA;
    value += GAME_CONFIG.COMBAT.SHOT_MANA_COST
  ) {
    const tickX = MANA_BAR.x + 2 + (MANA_BAR.innerWidth * value) / GAME_CONFIG.COMBAT.MAX_MANA;
    manaTicks.lineBetween(tickX, MANA_BAR.y + 2, tickX, MANA_BAR.y + MANA_BAR.height - 2);
  }

  leftPanel.add([
    manaLabel,
    manaValueText,
    manaBarBg,
    manaBarFill,
    manaTicks,
  ]);

  // --------------------------------------------------------------- ХРОНИКА
  const rightPanel = createPanel(
    scene,
    RIGHT_PANEL.x,
    RIGHT_PANEL.y,
    RIGHT_PANEL.width,
    RIGHT_PANEL.height,
    UI_COLORS.brass
  );
  container.add(rightPanel);

  const waveMedallion = createMedallion(scene, 48, 66, 30, 0x8fb8d8);
  rightPanel.add(waveMedallion);

  const waveMedallionText = scene.add.text(48, 66, '1', {
    fontFamily: UI_FONT.display,
    fontSize: '26px',
    fontStyle: 'bold',
    color: '#c7e4f7',
  }).setOrigin(0.5);
  rightPanel.add(waveMedallionText);

  const waveText = scene.add.text(96, 14, '', {
    fontFamily: UI_FONT.body,
    fontSize: font(10),
    fontStyle: 'bold',
    color: '#8fb8d8',
    letterSpacing: 1.5,
  });

  const waveNameText = scene.add.text(96, 31, '', {
    fontFamily: UI_FONT.display,
    fontSize: font(19),
    fontStyle: 'bold',
    color: '#e8eef7',
  });

  const enemiesLeftText = scene.add.text(96, 60, '', {
    fontFamily: UI_FONT.body,
    fontSize: font(11),
    color: '#a9b7c9',
  });

  const slowedText = scene.add.text(96, 76, '', {
    fontFamily: UI_FONT.body,
    fontSize: font(10),
    color: '#7dd3fc',
  });

  const statsDivider = scene.add.graphics();
  statsDivider.lineStyle(1, UI_COLORS.panelLine, 0.55);
  statsDivider.lineBetween(96, 92, 356, 92);

  const scoreLabel = createStatLabel(scene, 96, 97, 'ОЧКИ');
  const timeLabel = createStatLabel(scene, 190, 97, 'ВРЕМЯ');
  const killsLabel = createStatLabel(scene, 284, 97, 'УБИТО');

  const scoreValueText = scene.add.text(96, 108, '', {
    fontFamily: UI_FONT.body,
    fontSize: font(15),
    fontStyle: 'bold',
    color: '#f0c674',
  });

  const timeValueText = scene.add.text(190, 108, '', {
    fontFamily: UI_FONT.body,
    fontSize: font(14),
    fontStyle: 'bold',
    color: '#e2e8f0',
  });

  const killsValueText = scene.add.text(284, 108, '', {
    fontFamily: UI_FONT.body,
    fontSize: font(14),
    fontStyle: 'bold',
    color: '#e2e8f0',
  });

  rightPanel.add([
    waveText,
    waveNameText,
    enemiesLeftText,
    slowedText,
    statsDivider,
    scoreLabel,
    timeLabel,
    killsLabel,
    scoreValueText,
    timeValueText,
    killsValueText,
  ]);

  // ------------------------------------------------------------------ ФАКЕЛ
  const phasePanel = createPanel(
    scene,
    PHASE_PANEL.x,
    PHASE_PANEL.y,
    PHASE_PANEL.width,
    PHASE_PANEL.height,
    UI_COLORS.brass
  );
  container.add(phasePanel);

  const phaseGlow = scene.add.circle(36, 42, 26, UI_COLORS.emberBright, 0.1);
  const phaseMedallion = createMedallion(scene, 36, 42, 22, UI_COLORS.emberBright);
  const phaseRing = scene.add.circle(36, 42, 22).setStrokeStyle(2, UI_COLORS.emberBright, 0.9);
  const phaseIcon = createIcon(scene, 36, 42, 'torch', 28, UI_COLORS.emberBright);

  const phaseTitleText = scene.add.text(66, 12, '', {
    fontFamily: UI_FONT.display,
    fontSize: font(15),
    fontStyle: 'bold',
    color: '#f0c674',
    letterSpacing: 2,
  });

  const phaseProgressText = scene.add.text(66, 34, '', {
    fontFamily: UI_FONT.body,
    fontSize: font(10),
    color: '#a9b7c9',
  });

  const phaseBarBg = scene.add
    .rectangle(66, 58, 158, 7, 0x0c1422, 1)
    .setOrigin(0, 0.5)
    .setStrokeStyle(1, 0x334155, 0.8);

  const phaseBarFill = scene.add
    .rectangle(67, 58, 156, 3, UI_COLORS.emberBright)
    .setOrigin(0, 0.5);

  phasePanel.add([
    phaseGlow,
    phaseMedallion,
    phaseRing,
    phaseIcon,
    phaseTitleText,
    phaseProgressText,
    phaseBarBg,
    phaseBarFill,
  ]);

  // -------------------------------------------------------- ВСПЫШКА ФАКЕЛА
  // Кнопка под HUD: на ПК слева, на телефоне справа. Заполняется убийствами,
  // по готовности загорается; Q или нажатие на иконку активируют её.
  const flashButton = getFlashButton(Boolean(options.touch));
  const dashButton = getDashButton(Boolean(options.touch));

  const flashGlow = scene.add
    .circle(
      flashButton.x,
      flashButton.y,
      flashButton.radius + 6,
      UI_COLORS.brass,
      0.08
    );
  const flashBg = scene.add
    .circle(flashButton.x, flashButton.y, flashButton.radius - 3, 0x0b1220, 1)
    .setStrokeStyle(2.5, UI_COLORS.brass, 1);
  const flashTrack = scene.add
    .circle(flashButton.x, flashButton.y, flashButton.radius - 3)
    .setStrokeStyle(5, 0x1e293b, 0.95);
  const flashArc = scene.add.graphics();
  const flashIcon = createIcon(
    scene,
    flashButton.x,
    flashButton.y - 7,
    'flash',
    38,
    UI_COLORS.emberBright
  );

  // Капсула с клавишей: сразу видно, чем активируется вспышка.
  const flashKeyWidth = options.touch ? 42 : 22;
  const flashKeyBg = scene.add.graphics();
  flashKeyBg.fillStyle(0x05070c, 0.92);
  flashKeyBg.fillRoundedRect(
    flashButton.x - flashKeyWidth / 2,
    flashButton.y + 16,
    flashKeyWidth,
    15,
    4
  );
  flashKeyBg.lineStyle(1, UI_COLORS.brass, 0.75);
  flashKeyBg.strokeRoundedRect(
    flashButton.x - flashKeyWidth / 2,
    flashButton.y + 16,
    flashKeyWidth,
    15,
    4
  );

  const flashKeyText = scene.add.text(
    flashButton.x,
    flashButton.y + 23.5,
    options.touch ? 'ТАП' : 'Q',
    {
      fontFamily: UI_FONT.body,
      fontSize: font(options.touch ? 7 : 9),
      fontStyle: 'bold',
      color: '#fff7ed',
      letterSpacing: 1,
    }
  ).setOrigin(0.5);

  const flashCaption = scene.add.text(
    flashButton.x,
    flashButton.y + 46,
    'ВСПЫШКА',
    {
      fontFamily: UI_FONT.body,
      fontSize: font(7),
      fontStyle: 'bold',
      color: '#a8844c',
      letterSpacing: 1,
    }
  ).setOrigin(0.5);

  const flashHit = scene.add
    .circle(flashButton.x, flashButton.y, flashButton.hitRadius, 0x000000, 0)
    .setInteractive({ useHandCursor: true });
  // На телефоне срабатываем уже при касании: палец успевает сместиться.
  flashHit.on('pointerdown', () => options.onFlash?.());

  container.add([
    flashGlow,
    flashBg,
    flashTrack,
    flashArc,
    flashIcon,
    flashKeyBg,
    flashKeyText,
    flashCaption,
    flashHit,
  ]);

  // ----------------------------------------------------------------- РЫВОК
  // На ПК — компактная иконка рядом со вспышкой с клавишей Shift; на
  // телефоне — крупная кнопка слева. Кольцо показывает перезарядку.
  const dashIconSize = options.touch ? 38 : 30;
  const dashGlow = scene.add
    .circle(dashButton.x, dashButton.y, dashButton.radius + 6, UI_COLORS.mana, 0.08);
  const dashBg = scene.add
    .circle(dashButton.x, dashButton.y, dashButton.radius - 3, 0x0b1220, 1)
    .setStrokeStyle(2.5, UI_COLORS.manaDeep, 1);
  const dashTrack = scene.add
    .circle(dashButton.x, dashButton.y, dashButton.radius - 3)
    .setStrokeStyle(5, 0x1e293b, 0.95);
  const dashArc = scene.add.graphics();
  const dashIcon = createIcon(
    scene,
    dashButton.x,
    dashButton.y - 7,
    'dash',
    dashIconSize,
    UI_COLORS.mana
  );

  const dashKeyWidth = options.touch ? 42 : 44;
  const dashKeyBg = scene.add.graphics();
  dashKeyBg.fillStyle(0x05070c, 0.92);
  dashKeyBg.fillRoundedRect(
    dashButton.x - dashKeyWidth / 2,
    dashButton.y + 16,
    dashKeyWidth,
    15,
    4
  );
  dashKeyBg.lineStyle(1, UI_COLORS.manaDeep, 0.85);
  dashKeyBg.strokeRoundedRect(
    dashButton.x - dashKeyWidth / 2,
    dashButton.y + 16,
    dashKeyWidth,
    15,
    4
  );

  const dashKeyText = scene.add.text(
    dashButton.x,
    dashButton.y + 23.5,
    options.touch ? 'ТАП' : 'SHIFT',
    {
      fontFamily: UI_FONT.body,
      fontSize: font(options.touch ? 7 : 7),
      fontStyle: 'bold',
      color: '#e0f2fe',
      letterSpacing: options.touch ? 1 : 0.5,
    }
  ).setOrigin(0.5);

  const dashCaption = scene.add.text(
    dashButton.x,
    dashButton.y + 46,
    'РЫВОК',
    {
      fontFamily: UI_FONT.body,
      fontSize: font(7),
      fontStyle: 'bold',
      color: '#7dd3fc',
      letterSpacing: 1,
    }
  ).setOrigin(0.5);

  const dashHit = scene.add
    .circle(dashButton.x, dashButton.y, dashButton.hitRadius, 0x000000, 0)
    .setInteractive({ useHandCursor: true });
  dashHit.on('pointerdown', () => options.onDash?.());

  container.add([
    dashGlow,
    dashBg,
    dashTrack,
    dashArc,
    dashIcon,
    dashKeyBg,
    dashKeyText,
    dashCaption,
    dashHit,
  ]);

  // ------------------------------------------------------------ ЦЕЛЬ РИТУАЛА
  // Полоса живёт под центральной панелью, в зазоре между «Стражом» и
  // «Хроникой». На боссовой волне её место занимает полоса босса.
  const ritualContainer = scene.add.container(640, 118).setVisible(false);
  const ritualBg = scene.add
    .rectangle(0, 0, 360, 36, 0x05070c, 0.84)
    .setStrokeStyle(1.5, UI_COLORS.emberBright, 0.7);
  const ritualNameText = scene.add.text(-164, -11, '', {
    fontFamily: UI_FONT.body,
    fontSize: font(10),
    fontStyle: 'bold',
    color: '#fbbf24',
    letterSpacing: 1.5,
  });
  const ritualProgressText = scene.add.text(164, -11, '', {
    fontFamily: UI_FONT.mono,
    fontSize: font(10),
    fontStyle: 'bold',
    color: '#e8eef7',
  }).setOrigin(1, 0);
  const ritualBarBg = scene.add
    .rectangle(-160, 9, 320, 6, 0x1e293b, 0.95)
    .setOrigin(0, 0.5);
  const ritualBarFill = scene.add
    .rectangle(-160, 9, 320, 4, UI_COLORS.emberBright)
    .setOrigin(0, 0.5);

  ritualContainer.add([
    ritualBg,
    ritualNameText,
    ritualProgressText,
    ritualBarBg,
    ritualBarFill,
  ]);
  container.add(ritualContainer);

  // ------------------------------------------------------------ ПОЛОСА БОССА
  const bossBarContainer = scene.add.container(640, 106).setVisible(false);

  const bossNameText = scene.add.text(0, -2, '', {
    fontFamily: UI_FONT.display,
    fontSize: font(13),
    fontStyle: 'bold',
    color: '#f0c674',
    stroke: '#05070c',
    strokeThickness: 3,
  }).setOrigin(0.5, 0);

  const bossBarBg = scene.add
    .rectangle(0, 18, BOSS_BAR.width, 16, 0x1e293b)
    .setOrigin(0.5, 0)
    .setStrokeStyle(1.5, UI_COLORS.blood, 0.9);

  const bossBarGhost = scene.add
    .rectangle(-BOSS_BAR.innerWidth / 2, 20, BOSS_BAR.innerWidth, BOSS_BAR.innerHeight, 0xfef3c7, 0.3)
    .setOrigin(0, 0);

  const bossBarFill = scene.add
    .rectangle(-BOSS_BAR.innerWidth / 2, 20, BOSS_BAR.innerWidth, BOSS_BAR.innerHeight, UI_COLORS.blood)
    .setOrigin(0, 0);

  const bossEnrageMark = scene.add
    .rectangle(0, 18, 2, 16, UI_COLORS.brassBright, 0.85)
    .setOrigin(0.5, 0);

  const bossEnragedText = scene.add.text(238, -2, 'ЯРОСТЬ', {
    fontFamily: UI_FONT.body,
    fontSize: font(9),
    fontStyle: 'bold',
    color: '#fca5a5',
    letterSpacing: 1,
  }).setOrigin(1, 0).setVisible(false);

  bossBarContainer.add([
    bossNameText,
    bossBarBg,
    bossBarGhost,
    bossBarFill,
    bossEnrageMark,
    bossEnragedText,
  ]);
  container.add(bossBarContainer);

  // ---------------------------------------------------------- КНОПКА ПАУЗЫ
  // На телефоне нет ESC, поэтому пауза доступна отдельной кнопкой в зазоре
  // между «Факелом» и «Хроникой».
  if (options.touch && options.onPause) {
    const pauseButton = createButton(scene, 826, 58, 84, 84, 'II', {
      variant: 'ghost',
      accent: UI_COLORS.brass,
      accentHex: '#f0c674',
      onClick: options.onPause,
      fontSize: 22,
    });
    container.add(pauseButton.container);
  }

  return {
    container,
    flashButton,
    dashButton,
    floorText,
    hpSegments: hpSlots,
    hpFlash,
    manaBarFill,
    manaValueText,
    scoreValueText,
    timeValueText,
    killsValueText,
    waveText,
    waveNameText,
    enemiesLeftText,
    slowedText,
    waveMedallionText,
    phaseTitleText,
    phaseProgressText,
    phaseBarFill,
    phaseRing,
    phaseGlow,
    phaseIcon,
    flashArc,
    flashGlow,
    flashIcon,
    dashArc,
    dashGlow,
    dashIcon,
    ritualContainer,
    ritualNameText,
    ritualProgressText,
    ritualBarBg,
    ritualBarFill,
    bossBarContainer,
    bossBarFill,
    bossBarGhost,
    bossNameText,
    bossEnragedText,
    prevHp: GAME_CONFIG.PLAYER.MAX_HP,
    bossGhostRatio: 1,
  };
}

export function updateHud(parts: HudParts, stats: HudStats): void {
  // --- Здоровье ---
  const hpChanged = stats.hp !== parts.prevHp;
  if (hpChanged && stats.hp < parts.prevHp) {
    parts.hpFlash.setAlpha(0.35);
  }
  parts.hpFlash.setAlpha(Math.max(0, parts.hpFlash.alpha - stats.dt * 2.4));

  const maxHp = Math.max(1, stats.maxHp);
  const slotWidth = (HP_BAR.width - HP_BAR.gap * (maxHp - 1)) / maxHp;

  for (let i = 0; i < parts.hpSegments.length; i++) {
    const segment = parts.hpSegments[i];

    // Сегментов в HUD с запасом: лишние скрываются, а ширина оставшихся
    // пересчитывается под текущий максимум здоровья.
    if (i >= maxHp) {
      segment.setVisible(false);
      continue;
    }

    segment.setVisible(true);
    segment.setSize(slotWidth, HP_BAR.height);
    segment.setPosition(HP_BAR.x + i * (slotWidth + HP_BAR.gap), HP_BAR.y);

    const filled = i < stats.hp;
    segment.setFillStyle(filled ? UI_COLORS.blood : 0x1e293b, filled ? 1 : 0.85);
    segment.setStrokeStyle(1, filled ? 0xfca5a5 : 0x475569, filled ? 0.75 : 0.5);
  }
  parts.prevHp = stats.hp;

  // --- Мана ---
  const manaRatio = Phaser.Math.Clamp(stats.mana / GAME_CONFIG.COMBAT.MAX_MANA, 0, 1);
  parts.manaBarFill.scaleX = manaRatio;
  const canShoot = stats.mana >= GAME_CONFIG.COMBAT.SHOT_MANA_COST;
  parts.manaBarFill.setFillStyle(canShoot ? UI_COLORS.manaDeep : 0x475569);
  setTextIfChanged(
    parts.manaValueText,
    `${Math.floor(stats.mana)} / ${GAME_CONFIG.COMBAT.MAX_MANA}`
  );

  // --- Этаж ---
  setTextIfChanged(parts.floorText, stats.floor);

  // --- Волна ---
  setTextIfChanged(
    parts.waveText,
    `ЭТАЖ ${stats.floor} · ВОЛНА ${stats.wave} / ${stats.wavesTotal}`
  );
  setTextIfChanged(parts.waveNameText, stats.waveName);
  setTextIfChanged(parts.waveMedallionText, `${stats.wave}`);
  setTextIfChanged(
    parts.enemiesLeftText,
    stats.addsLeft === null ? `Осталось: ${stats.enemiesLeft}` : `Свита: ${stats.addsLeft}`
  );
  setTextIfChanged(parts.slowedText, `В свете: ${stats.slowedEnemies}`);
  parts.slowedText.setColor(stats.slowedEnemies > 0 ? '#7dd3fc' : '#64748b');

  // --- Счёт, время, убийства ---
  setTextIfChanged(parts.scoreValueText, `${stats.score}`);
  parts.timeValueText.setText(formatTime(stats.survivalTime));
  setTextIfChanged(parts.killsValueText, `${stats.killsCount}`);

  // --- Фаза ---
  const isLight = stats.phase === 'LIGHT';
  const phaseColor = isLight ? UI_COLORS.emberBright : UI_COLORS.bloodBright;
  const phaseColorHex = isLight ? '#f0c674' : '#fca5a5';

  setTextIfChanged(parts.phaseTitleText, isLight ? 'СВЕТ' : 'ТЬМА');
  parts.phaseTitleText.setColor(phaseColorHex);
  setTextIfChanged(
    parts.phaseProgressText,
    `до ${stats.phaseNext === 'DARK' ? 'тьмы' : 'света'}: ${stats.phasePointsToNext}`
  );
  parts.phaseBarFill.scaleX = Phaser.Math.Clamp(stats.phaseProgress, 0, 1);
  parts.phaseBarFill.setFillStyle(phaseColor);
  parts.phaseRing.setStrokeStyle(2, phaseColor, 0.9);
  parts.phaseGlow.setFillStyle(phaseColor, isLight ? 0.12 : 0.16);
  parts.phaseIcon.setAlpha(isLight ? 1 : 0.55);

  // --- Вспышка факела ---
  const flashRatio = Phaser.Math.Clamp(
    stats.flashCharge / GAME_CONFIG.TORCH_FLASH.MAX_CHARGE,
    0,
    1
  );
  const flashReady = flashRatio >= 1;
  const flashColor = flashReady ? UI_COLORS.emberBright : UI_COLORS.manaDeep;

  parts.flashArc.clear();
  if (flashRatio > 0) {
    parts.flashArc.lineStyle(5, flashColor, 0.98);
    parts.flashArc.beginPath();
    parts.flashArc.arc(
      parts.flashButton.x,
      parts.flashButton.y,
      parts.flashButton.radius - 6,
      Phaser.Math.DegToRad(-90),
      Phaser.Math.DegToRad(-90) + Math.PI * 2 * flashRatio,
      false
    );
    parts.flashArc.strokePath();
  }

  parts.flashGlow.setFillStyle(
    flashReady ? UI_COLORS.emberBright : UI_COLORS.brass,
    flashReady ? 0.28 : 0.08
  );
  parts.flashIcon.setAlpha(flashReady ? 1 : 0.8);

  // --- Рывок ---
  const dashReady = stats.dashCooldown <= 0;
  const dashRatio = dashReady
    ? 1
    : Phaser.Math.Clamp(
        1 - stats.dashCooldown / Math.max(0.01, stats.dashCooldownMax),
        0,
        1
      );
  const dashColor = dashReady ? UI_COLORS.mana : UI_COLORS.manaDeep;

  parts.dashArc.clear();
  if (dashRatio > 0) {
    parts.dashArc.lineStyle(5, dashColor, dashReady ? 0.98 : 0.75);
    parts.dashArc.beginPath();
    parts.dashArc.arc(
      parts.dashButton.x,
      parts.dashButton.y,
      parts.dashButton.radius - 6,
      Phaser.Math.DegToRad(-90),
      Phaser.Math.DegToRad(-90) + Math.PI * 2 * dashRatio,
      false
    );
    parts.dashArc.strokePath();
  }

  parts.dashGlow.setFillStyle(dashColor, dashReady ? 0.26 : 0.08);
  parts.dashIcon.setAlpha(dashReady ? 1 : 0.55);

  // --- Цель ритуала ---
  if (stats.ritual) {
    parts.ritualContainer.setVisible(true);
    setTextIfChanged(parts.ritualNameText, `РИТУАЛ · ${stats.ritual.name}`);
    setTextIfChanged(parts.ritualProgressText, stats.ritual.progress);
    const hasRatio = stats.ritual.ratio !== null;
    parts.ritualBarBg.setVisible(hasRatio);
    parts.ritualBarFill.setVisible(hasRatio);
    if (stats.ritual.ratio !== null) {
      parts.ritualBarFill.scaleX = Phaser.Math.Clamp(stats.ritual.ratio, 0, 1);
    }
  } else {
    parts.ritualContainer.setVisible(false);
  }

  // --- Босс ---
  if (stats.boss) {
    parts.bossBarContainer.setVisible(true);
    setTextIfChanged(parts.bossNameText, stats.boss.name);

    const ratio = Phaser.Math.Clamp(stats.boss.hpRatio, 0, 1);
    if (ratio > parts.bossGhostRatio) {
      parts.bossGhostRatio = ratio;
    }

    parts.bossBarFill.scaleX = ratio;
    parts.bossBarGhost.scaleX = parts.bossGhostRatio;
    parts.bossGhostRatio = Math.max(ratio, parts.bossGhostRatio - stats.dt * 0.6);

    parts.bossBarFill.setFillStyle(stats.boss.enraged ? UI_COLORS.ember : UI_COLORS.blood);
    parts.bossEnragedText.setVisible(stats.boss.enraged);
  } else {
    parts.bossBarContainer.setVisible(false);
    parts.bossGhostRatio = 1;
  }
}

/** Показать полосу босса вручную (например, сразу при появлении). */
export function showBossBar(parts: HudParts): void {
  parts.bossBarContainer.setVisible(true);
}

export function hideBossBar(parts: HudParts): void {
  parts.bossBarContainer.setVisible(false);
  parts.bossGhostRatio = 1;
}
