import Phaser from 'phaser';
import {
  DEFAULT_PALETTE,
  type KnightModel,
  type KnightPalette,
} from '../core/cosmetics';

// ============================================================================
// ОТРИСОВКА РЫЦАРЯ
// Локальные оси контейнера: +X — направление взгляда, ±Y — стороны тела.
// Тень вынесена отдельно: она не должна вращаться вместе с фигурой.
//
// Каждый облик собирает собственную фигуру: у него свои плащ, шлем, плечи и
// оружие. Общими остаются только хитбокс, тень и анимация ходьбы.
// ============================================================================

/** Размеры частей тела (в пикселях, относительно центра шлема). */
const BODY_RADIUS = 10;
const ARM_OFFSET_Y = 11; // насколько руки отстоят от центра
const ARM_WIDTH = 9;
const ARM_HEIGHT = 11;

/** Посох в левой руке. */
const STAFF_GEM_X = 22;

/** Факел в правой руке. */
const FLAME_X = 22;
const FLAME_OUTER_RADIUS = 8;
const FLAME_CORE_RADIUS = 4;

/** Общий тёмный контур: держит силуэт на светлом фоне. */
const OUTLINE = 0x0b0f17;

/** Цвета пламени факела: у каждого облика своё пламя. */
const FLAME_STYLES: Record<KnightModel, { outer: number; mid: number; core: number }> = {
  STEWARD: { outer: 0xf97316, mid: 0xfbbf24, core: 0xfef08a },
  ASH: { outer: 0x94a3b8, mid: 0xcbd5e1, core: 0xf8fafc },
  BRASS: { outer: 0xf59e0b, mid: 0xfbbf24, core: 0xfef3c7 },
  FROST: { outer: 0x0ea5e9, mid: 0x7dd3fc, core: 0xe0f2fe },
  CRIMSON: { outer: 0xdc2626, mid: 0xf87171, core: 0xfee2e2 },
  FLAME: { outer: 0xfb923c, mid: 0xfde68a, core: 0xfff7ed },
  CRYSTAL: { outer: 0x38bdf8, mid: 0xa5f3fc, core: 0xffffff },
  SHADE: { outer: 0x8b5cf6, mid: 0xd8b4fe, core: 0xfaf5ff },
};

export interface PlayerVisual {
  container: Phaser.GameObjects.Container;
  /** Внутренняя фигура: её можно качать и наклонять, не трогая позицию. */
  figure: Phaser.GameObjects.Container;
  /** Лежит на сцене отдельно от контейнера и не вращается. */
  shadow: Phaser.GameObjects.Ellipse;
  torchFlameOuter: Phaser.GameObjects.Arc;
  torchFlameCore: Phaser.GameObjects.Arc;
  /** Нужна ли анимация огня: превью в «Книге стража» стоит неподвижно. */
  animate: boolean;
}

/** Всё, что собрал конкретный облик. */
interface ModelBuild {
  objects: Phaser.GameObjects.GameObject[];
  torchFlameOuter: Phaser.GameObjects.Arc;
  torchFlameCore: Phaser.GameObjects.Arc;
  /** Пламя и камень, которые мерцают. */
  flameTargets: Phaser.GameObjects.GameObject[];
  pulseTargets: Phaser.GameObjects.GameObject[];
  /** Мелкие частицы, которые медленно парят вокруг фигуры. */
  floatTargets?: Phaser.GameObjects.GameObject[];
}

interface TorchBuild {
  objects: Phaser.GameObjects.GameObject[];
  outer: Phaser.GameObjects.Arc;
  core: Phaser.GameObjects.Arc;
  targets: Phaser.GameObjects.GameObject[];
}

interface WeaponBuild {
  objects: Phaser.GameObjects.GameObject[];
  targets: Phaser.GameObjects.GameObject[];
}

function toPoints(coords: number[]): Phaser.Math.Vector2[] {
  const result: Phaser.Math.Vector2[] = [];
  for (let i = 0; i < coords.length; i += 2) {
    result.push(new Phaser.Math.Vector2(coords[i], coords[i + 1]));
  }
  return result;
}

/** Рисует замкнутый многоугольник в локальных координатах фигуры. */
function fillPolygon(
  graphics: Phaser.GameObjects.Graphics,
  coords: number[],
  fill: number,
  stroke?: number,
  strokeAlpha = 1
): void {
  const points = toPoints(coords);
  graphics.fillStyle(fill, 1);
  graphics.fillPoints(points, true);
  if (stroke !== undefined) {
    graphics.lineStyle(1, stroke, strokeAlpha);
    graphics.strokePoints(points, true);
  }
}

/** Осветлить (amount > 0) или затемнить (amount < 0) цвет для деталей. */
function shade(color: number, amount: number): number {
  const c = Phaser.Display.Color.IntegerToColor(color);
  return Phaser.Display.Color.GetColor(
    Phaser.Math.Clamp(c.red + amount, 0, 255),
    Phaser.Math.Clamp(c.green + amount, 0, 255),
    Phaser.Math.Clamp(c.blue + amount, 0, 255)
  );
}

/** Уменьшает многоугольник к центру: внутренняя грань для фаски. */
function shrinkPoints(points: Phaser.Math.Vector2[], factor: number): Phaser.Math.Vector2[] {
  let cx = 0;
  let cy = 0;
  for (const point of points) {
    cx += point.x;
    cy += point.y;
  }
  cx /= points.length;
  cy /= points.length;

  return points.map(
    (point) => new Phaser.Math.Vector2(cx + (point.x - cx) * factor, cy + (point.y - cy) * factor)
  );
}

/** Пластина брони: заливка, светлая внутренняя грань и тёмный контур. */
function plate(
  graphics: Phaser.GameObjects.Graphics,
  coords: number[],
  fill: number,
  edge = OUTLINE,
  bevel = 30
): void {
  const points = toPoints(coords);
  graphics.fillStyle(fill, 1);
  graphics.fillPoints(points, true);
  graphics.fillStyle(shade(fill, bevel), 0.3);
  graphics.fillPoints(shrinkPoints(points, 0.64), true);
  graphics.lineStyle(1.1, edge, 0.95);
  graphics.strokePoints(points, true);
}

/** Заклёпка: тёмный ободок и светлая шляпка. */
function rivet(
  graphics: Phaser.GameObjects.Graphics,
  x: number,
  y: number,
  color: number,
  radius = 1.1
): void {
  graphics.fillStyle(shade(color, -60), 0.85);
  graphics.fillCircle(x, y, radius + 0.6);
  graphics.fillStyle(color, 1);
  graphics.fillCircle(x - 0.25, y - 0.25, radius);
}

/** Тонкий шов, складка или царапина. */
function seam(
  graphics: Phaser.GameObjects.Graphics,
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  color: number,
  alpha = 0.45,
  width = 1
): void {
  graphics.lineStyle(width, color, alpha);
  graphics.lineBetween(x1, y1, x2, y2);
}

/** Обычный посох с камнем: стражи, пепел и латунь. */
function makeGemStaff(
  scene: Phaser.Scene,
  palette: KnightPalette,
  y = -ARM_OFFSET_Y
): WeaponBuild {
  const shaft = scene.add.graphics();

  // Древко с продольной светлой гранью и тёмной обводкой.
  shaft.fillStyle(0x1f2937, 1);
  shaft.fillRect(1, y - 2, 18, 4);
  shaft.fillStyle(0x64748b, 1);
  shaft.fillRect(1, y - 2, 18, 1.2);
  shaft.lineStyle(1, OUTLINE, 0.9);
  shaft.strokeRect(1, y - 2, 18, 4);

  // Обмотка рукояти.
  shaft.fillStyle(0x78350f, 1);
  for (let i = 0; i < 5; i += 1) {
    shaft.fillRect(4 + i * 2.2, y - 2.6, 1.1, 5.2);
  }

  // Латунная муфта и лепестки держателя.
  shaft.fillStyle(palette.metal, 1);
  shaft.fillRect(17, y - 3.6, 2, 7.2);
  shaft.fillTriangle(18, y - 2.5, 21, y - 5, 19, y - 0.6);
  shaft.fillTriangle(18, y + 2.5, 21, y + 5, 19, y + 0.6);
  shaft.lineStyle(1, OUTLINE, 0.8);
  shaft.strokeTriangle(18, y - 2.5, 21, y - 5, 19, y - 0.6);
  shaft.strokeTriangle(18, y + 2.5, 21, y + 5, 19, y + 0.6);

  const glow = scene.add
    .circle(STAFF_GEM_X, y, 9, palette.glow, 0.2)
    .setBlendMode(Phaser.BlendModes.ADD);

  const gem = scene.add.graphics().setPosition(STAFF_GEM_X, y);
  fillPolygon(gem, [-4.5, -1.5, -1.5, -5.5, 4.5, -3, 5, 3, 0, 5.5, -4, 3.5], palette.glow, 0xf8fafc, 0.9);
  gem.fillStyle(0xf8fafc, 0.8);
  gem.fillTriangle(-1.5, -5.5, 4.5, -3, -0.5, -0.5);
  gem.fillStyle(shade(palette.glow, -70), 0.55);
  gem.fillTriangle(-4, 3.5, 0, 5.5, -0.5, -0.5);
  gem.lineStyle(1, 0xf8fafc, 0.8);
  gem.lineBetween(-1.5, -5.5, -0.5, -0.5);
  gem.lineBetween(5, 3, -0.5, -0.5);

  const core = scene.add.circle(STAFF_GEM_X, y - 1, 1.6, 0xf8fafc);

  return { objects: [shaft, glow, gem, core], targets: [glow, gem] };
}

/** Факел: древко одно, пламя — своего цвета у каждого облика. */
function makeTorch(scene: Phaser.Scene, style: { outer: number; mid: number; core: number }): TorchBuild {
  const y = ARM_OFFSET_Y;
  const handle = scene.add.graphics();

  // Древко, обмотка и металлический наконечник.
  handle.fillStyle(0x2a1608, 1);
  handle.fillRect(1, y - 2.6, 19, 5.2);
  handle.fillStyle(0x7c2d12, 1);
  handle.fillRect(2, y - 2, 17, 4);
  handle.fillStyle(0x92400e, 1);
  handle.fillRect(2, y - 2, 17, 1.2);
  handle.fillStyle(0xb08a4a, 1);
  for (const bandX of [5, 9, 13]) {
    handle.fillRect(bandX, y - 3, 1.4, 6);
  }
  handle.fillStyle(0x94a3b8, 1);
  handle.fillRect(18, y - 3.2, 3, 6.4);
  handle.lineStyle(1, OUTLINE, 0.85);
  handle.strokeRect(1, y - 2.6, 19, 5.2);
  handle.strokeRect(18, y - 3.2, 3, 6.4);

  const glow = scene.add
    .circle(FLAME_X, y, FLAME_OUTER_RADIUS + 4, style.outer, 0.18)
    .setBlendMode(Phaser.BlendModes.ADD);

  // Языки пламени рисуются вокруг собственного центра, чтобы твин не сдвигал их.
  const tongues = scene.add.graphics().setPosition(FLAME_X, y);
  fillPolygon(
    tongues,
    [-5, -5, -1, -10, 4, -8, 8, -3, 5, 0, 9, 3, 4, 7, 0, 9, -5, 6, -3, 1, -7, -1],
    style.outer,
    style.core,
    0.35
  );
  fillPolygon(tongues, [-2, -4, 1, -7, 4, -3, 5, 1, 3, 4, 0, 6, -3, 3, -2, 0], style.mid, style.core, 0.3);

  const outer = scene.add.circle(FLAME_X, y, FLAME_OUTER_RADIUS, style.outer, 0.4);
  const mid = scene.add.circle(FLAME_X, y, 5.5, style.mid, 0.85);
  const core = scene.add.circle(FLAME_X, y + 0.5, FLAME_CORE_RADIUS - 0.6, style.core, 1);

  return {
    objects: [handle, glow, outer, tongues, mid, core],
    outer,
    core,
    targets: [glow, outer, tongues, mid, core],
  };
}

// ============================================================================
// ВОСЕМЬ МОДЕЛЕЙ
// ============================================================================

/** СТРАЖ: классический рыцарь в длинном плаще с посохом и факелом. */
function buildSteward(scene: Phaser.Scene, palette: KnightPalette): ModelBuild {
  const objects: Phaser.GameObjects.GameObject[] = [];
  const armorEdge = shade(palette.armor, -110);

  // Плащ: три полотнища, подкладка, складки и латунная кромка.
  const cloak = scene.add.graphics();
  fillPolygon(
    cloak,
    [1, -10, -7, -12, -14, -8, -11, -4, -18, 0, -11, 4, -14, 8, -7, 12, 1, 10],
    palette.cloakDark,
    shade(palette.cloakTrim, 18)
  );
  fillPolygon(
    cloak,
    [0, -8, -6, -9, -11, -5, -9, -1, -13, 1, -9, 4, -11, 8, -6, 9, 0, 7],
    palette.cloak,
    palette.cloakTrim
  );
  fillPolygon(cloak, [-10, -3, -15, 0, -10, 3, -9, 1, -9, -1], shade(palette.cloak, -55), palette.cloakTrim, 0.6);
  seam(cloak, -4, -7, -11, -4, palette.cloakTrim, 0.8);
  seam(cloak, -4, 0, -12, 0.5, palette.cloakTrim, 0.8);
  seam(cloak, -4, 7, -11, 4, palette.cloakTrim, 0.8);
  seam(cloak, -7, -3, -13, -1, shade(palette.cloak, 40), 0.45);
  seam(cloak, -7, 3, -13, 1, shade(palette.cloak, 40), 0.45);
  cloak.lineStyle(1, palette.metal, 0.5);
  cloak.strokePoints(toPoints([1, -10, -7, -12, -14, -8, -11, -4, -18, 0, -11, 4, -14, 8, -7, 12, 1, 10]), false);
  objects.push(cloak);

  const leftArm = scene.add
    .ellipse(0, -ARM_OFFSET_Y, ARM_WIDTH, ARM_HEIGHT, palette.armor)
    .setStrokeStyle(1.5, armorEdge);
  const rightArm = scene.add
    .ellipse(0, ARM_OFFSET_Y, ARM_WIDTH, ARM_HEIGHT, palette.armor)
    .setStrokeStyle(1.5, armorEdge);
  objects.push(leftArm, rightArm);

  // Наплечники: две пластины с заклёпками и латунным рантом.
  const shoulders = scene.add.graphics();
  plate(shoulders, [4, -8, 0, -14, -6, -16, -10, -13, -8, -8, -2, -6], palette.metal, OUTLINE);
  plate(shoulders, [2, -9, -2, -13, -7, -13, -8, -10, -4, -8], shade(palette.metal, 38), OUTLINE, 18);
  plate(shoulders, [4, 8, 0, 14, -6, 16, -10, 13, -8, 8, -2, 6], palette.metal, OUTLINE);
  plate(shoulders, [2, 9, -2, 13, -7, 13, -8, 10, -4, 8], shade(palette.metal, 38), OUTLINE, 18);
  rivet(shoulders, -4, -13, 0xf8fafc);
  rivet(shoulders, -7, -10, palette.metal);
  rivet(shoulders, -4, 13, 0xf8fafc);
  rivet(shoulders, -7, 10, palette.metal);
  objects.push(shoulders);

  // Наручи поверх рук.
  const bracers = scene.add.graphics();
  plate(bracers, [3, -6.5, -2, -16, -5, -15, -1, -6], shade(palette.metal, 12), OUTLINE, 18);
  plate(bracers, [3, 6.5, -2, 16, -5, 15, -1, 6], shade(palette.metal, 12), OUTLINE, 18);
  seam(bracers, 1, -13, 1, -9, palette.cloakTrim, 0.7);
  seam(bracers, 1, 13, 1, 9, palette.cloakTrim, 0.7);
  objects.push(bracers);

  const staff = makeGemStaff(scene, palette);
  const torch = makeTorch(scene, FLAME_STYLES.STEWARD);
  objects.push(...staff.objects, ...torch.objects);

  // Шлем: купол, надбровная дуга, гребень и наносник.
  const helmet = scene.add.circle(0, 0, BODY_RADIUS, palette.armor).setStrokeStyle(2, OUTLINE);
  const rim = scene.add.circle(0, 0, BODY_RADIUS).setStrokeStyle(1, palette.metal, 0.6);
  const brow = scene.add.graphics();
  brow.lineStyle(1.5, palette.metal, 0.8);
  brow.beginPath();
  brow.arc(0, 0, 7.4, -2.1, 2.1, false);
  brow.strokePath();
  brow.lineStyle(1, shade(palette.metal, -50), 0.9);
  brow.beginPath();
  brow.arc(0, 0, 8.6, 1.4, 4.9, false);
  brow.strokePath();
  fillPolygon(brow, [-1, -2.2, -8, -3.8, -14, 0, -8, 3.8, -1, 2.2], shade(palette.metal, 24), OUTLINE);
  seam(brow, -3, -1.2, -11, -0.4, 0xf8fafc, 0.45);
  rivet(brow, -6, -3, palette.metal, 1);
  rivet(brow, -6, 3, palette.metal, 1);
  const highlight = scene.add.circle(-4, -3.5, 3.2, 0xffffff, 0.18);
  const visor = scene.add.rectangle(5, 0, 3, 8, 0x0f172a);
  const visorGlow = scene.add.rectangle(6, 0, 1.5, 5, palette.glow);
  const nasal = scene.add.rectangle(7.2, 0, 1.2, 8, palette.metal);
  objects.push(helmet, rim, brow, highlight, visor, visorGlow, nasal);

  return {
    objects,
    torchFlameOuter: torch.outer,
    torchFlameCore: torch.core,
    flameTargets: torch.targets,
    pulseTargets: staff.targets,
  };
}

/** ПЕПЕЛ: странник в рваном плаще, вместо шлема — глубокий капюшон. */
function buildAsh(scene: Phaser.Scene, palette: KnightPalette): ModelBuild {
  const objects: Phaser.GameObjects.GameObject[] = [];
  const clothEdge = shade(palette.cloakDark, -25);

  // Рваный плащ: зубчатый низ, заплаты, стежки и верёвочный пояс.
  const cloak = scene.add.graphics();
  fillPolygon(
    cloak,
    [0, -8, -6, -12, -10, -10, -9, -6, -16, -8, -14, -3, -22, 0, -15, 3, -17, 8, -10, 7, -11, 12, -5, 10, 0, 8],
    palette.cloakDark,
    clothEdge
  );
  fillPolygon(
    cloak,
    [0, -6, -5, -8, -9, -6, -8, -2, -13, 0, -8, 3, -9, 7, -4, 7, 0, 5],
    palette.cloak,
    palette.cloakTrim
  );
  fillPolygon(cloak, [-10, -5, -13, -4, -12, -1, -9, -2], shade(palette.cloak, 32), palette.cloakTrim, 0.8);
  fillPolygon(cloak, [-7, 4, -10, 5, -9, 8, -6, 7], shade(palette.cloakDark, 26), palette.cloakTrim, 0.8);
  seam(cloak, -8, -6, -12, -3, palette.cloakTrim, 0.8);
  seam(cloak, -8, 0, -13, 0, palette.cloakTrim, 0.8);
  seam(cloak, -8, 6, -12, 3, palette.cloakTrim, 0.8);
  seam(cloak, -10, -3, -12, -3.5, 0xcbd5e1, 0.5, 0.8);
  seam(cloak, -10, -3, -11, -1.5, 0xcbd5e1, 0.5, 0.8);
  seam(cloak, -8, 6.5, -10, 7, 0xcbd5e1, 0.45, 0.8);
  cloak.lineStyle(1.4, shade(palette.metal, -35), 0.65);
  cloak.beginPath();
  cloak.arc(-3, 0, 8.5, 1.9, 4.4, false);
  cloak.strokePath();
  seam(cloak, -15, 3, -18, 5, palette.cloakTrim, 0.7);
  seam(cloak, -12, 7.5, -14, 10, palette.cloakTrim, 0.6);
  seam(cloak, -7, 10, -8, 13, palette.cloakTrim, 0.5);
  objects.push(cloak);

  // Руки, обмотанные тканью.
  const leftArm = scene.add
    .ellipse(0, -ARM_OFFSET_Y, 7, 10, shade(palette.cloak, -18))
    .setStrokeStyle(1.5, clothEdge);
  const rightArm = scene.add
    .ellipse(0, ARM_OFFSET_Y, 7, 10, shade(palette.cloak, -18))
    .setStrokeStyle(1.5, clothEdge);
  const wraps = scene.add.graphics();
  for (let i = -1; i <= 1; i += 1) {
    seam(wraps, -3, -ARM_OFFSET_Y + i * 2.4, 3, -ARM_OFFSET_Y + i * 2.4 - 0.8, 0x94a3b8, 0.4);
    seam(wraps, -3, ARM_OFFSET_Y + i * 2.4, 3, ARM_OFFSET_Y + i * 2.4 - 0.8, 0x94a3b8, 0.4);
  }
  // Потёртые наплечники.
  plate(wraps, [3, -8, 0, -13, -5, -14, -7, -10, -4, -7], shade(palette.metal, -30), OUTLINE);
  plate(wraps, [3, 8, 0, 13, -5, 14, -7, 10, -4, 7], shade(palette.metal, -30), OUTLINE);
  rivet(wraps, -3, -11, 0x94a3b8, 0.9);
  rivet(wraps, -3, 11, 0x94a3b8, 0.9);
  objects.push(leftArm, rightArm, wraps);

  // Кривой посох-коряга с подвеской-оберегом и тусклым осколком.
  const staff = scene.add.graphics();
  staff.lineStyle(3.5, 0x3f3f46, 1);
  staff.strokePoints(toPoints([7, -10, 11, -12, 15, -10, 19, -12, 23, -10]), false);
  staff.lineStyle(1.4, 0x78716c, 0.9);
  staff.strokePoints(toPoints([8, -9.4, 11, -11, 15, -9.4, 19, -11, 23, -9.4]), false);
  seam(staff, 13, -11, 14, -15, 0x57534e, 1, 2);
  seam(staff, 17, -11, 18, -14.5, 0x57534e, 1, 1.5);
  staff.lineStyle(1, 0xa8a29e, 0.9);
  staff.strokePoints(toPoints([19, -10, 20, -6, 19, -4]), false);
  staff.fillStyle(0xb08a4a, 1);
  staff.fillCircle(19, -3, 2);
  staff.fillStyle(0xf8fafc, 0.7);
  staff.fillCircle(18.6, -3.4, 0.8);
  const gemGlow = scene.add
    .circle(24, -11, 6.5, palette.glow, 0.2)
    .setBlendMode(Phaser.BlendModes.ADD);
  const gem = scene.add.graphics().setPosition(24, -11);
  fillPolygon(gem, [-2.5, -4, 2.5, -2, 3, 2, 0, 4, -3, 1], shade(palette.glow, -25), 0xe2e8f0, 0.8);
  gem.lineStyle(0.8, 0xf8fafc, 0.7);
  gem.lineBetween(-2.5, -4, 0, 4);
  objects.push(staff, gemGlow, gem);

  const torch = makeTorch(scene, FLAME_STYLES.ASH);
  objects.push(...torch.objects);

  // Капюшон с глубокой тенью и двумя огоньками глаз.
  const body = scene.add.circle(0, 0, 8.5, palette.armor).setStrokeStyle(2, OUTLINE);
  const hood = scene.add.graphics();
  fillPolygon(
    hood,
    [3, -6, -2, -11, -9, -11, -14, -6, -15, 0, -13, 6, -8, 11, -2, 11, 3, 6, 5, 0],
    palette.cloak,
    palette.cloakTrim
  );
  fillPolygon(
    hood,
    [6, -4, 2, -8, -5, -8, -8, -4, -9, 0, -7, 4, -3, 8, 2, 8, 6, 4, 8, 0],
    shade(palette.cloakDark, 10),
    palette.cloakTrim,
    0.9
  );
  hood.lineStyle(1, shade(palette.cloak, 55), 0.55);
  hood.beginPath();
  hood.arc(-1, 0, 10, -1.9, 1.9, false);
  hood.strokePath();
  seam(hood, -5, -7, -9, -3, palette.cloakTrim, 0.8);
  seam(hood, -6, 6, -9, 3, palette.cloakTrim, 0.8);
  const face = scene.add.ellipse(2, 0, 9, 13, 0x0b0f17);
  const eyeGlowLeft = scene.add
    .circle(5, -3, 2.4, palette.glow, 0.35)
    .setBlendMode(Phaser.BlendModes.ADD);
  const eyeGlowRight = scene.add
    .circle(5, 3, 2.4, palette.glow, 0.35)
    .setBlendMode(Phaser.BlendModes.ADD);
  const eyeLeft = scene.add.circle(5, -3, 1.3, palette.glow);
  const eyeRight = scene.add.circle(5, 3, 1.3, palette.glow);
  objects.push(body, hood, face, eyeGlowLeft, eyeGlowRight, eyeLeft, eyeRight);

  // Пепельные хлопья вокруг фигуры.
  const ashLeft = scene.add.circle(-16, -13, 1.4, 0xcbd5e1, 0.55);
  const ashRight = scene.add.circle(-20, 6, 1.1, 0x94a3b8, 0.5);
  const ashBack = scene.add.circle(-13, 15, 1.3, 0xe2e8f0, 0.4);
  objects.push(ashLeft, ashRight, ashBack);

  return {
    objects,
    torchFlameOuter: torch.outer,
    torchFlameCore: torch.core,
    flameTargets: torch.targets,
    pulseTargets: [gemGlow, gem],
    floatTargets: [ashLeft, ashRight, ashBack],
  };
}

/** ЛАТУНЬ: тяжёлый латник с гребнем, широкими плечами и массивным посохом. */
function buildBrass(scene: Phaser.Scene, palette: KnightPalette): ModelBuild {
  const objects: Phaser.GameObjects.GameObject[] = [];
  const armorEdge = 0x1c0a00;

  // Тяжёлый плащ с латунными пластинами на спине.
  const cloak = scene.add.graphics();
  fillPolygon(
    cloak,
    [0, -11, -7, -14, -13, -12, -11, -7, -17, -4, -14, 0, -18, 3, -13, 6, -15, 11, -8, 13, 0, 11],
    palette.cloakDark,
    palette.cloakTrim
  );
  fillPolygon(
    cloak,
    [0, -9, -6, -11, -10, -8, -9, -3, -13, 0, -9, 3, -11, 8, -6, 9, 0, 8],
    palette.cloak,
    palette.cloakTrim
  );
  fillPolygon(cloak, [-1, -6, -7, -8, -9, -4, -5, -1], shade(palette.metal, -25), palette.cloakTrim, 0.9);
  fillPolygon(cloak, [-1, 6, -7, 8, -9, 4, -5, 1], shade(palette.metal, -25), palette.cloakTrim, 0.9);
  seam(cloak, -4, -9, -9, -6, palette.cloakTrim, 0.9);
  seam(cloak, -4, 9, -9, 6, palette.cloakTrim, 0.9);
  seam(cloak, -2, -7, -8, -5, 0xf0c674, 0.5);
  seam(cloak, -2, 7, -8, 5, 0xf0c674, 0.5);
  cloak.lineStyle(1.4, palette.metal, 0.55);
  cloak.strokePoints(toPoints([0, -11, -7, -14, -13, -12, -11, -7, -17, -4, -14, 0, -18, 3, -13, 6, -15, 11, -8, 13, 0, 11]), false);
  objects.push(cloak);

  const leftArm = scene.add
    .ellipse(0, -ARM_OFFSET_Y, 10, 12, palette.armor)
    .setStrokeStyle(1.5, armorEdge);
  const rightArm = scene.add
    .ellipse(0, ARM_OFFSET_Y, 10, 12, palette.armor)
    .setStrokeStyle(1.5, armorEdge);
  objects.push(leftArm, rightArm);

  // Широкие двухслойные наплечники.
  const shoulders = scene.add.graphics();
  plate(shoulders, [5, -8, 1, -15, -7, -18, -12, -14, -10, -8, -3, -5], shade(palette.metal, -20), OUTLINE);
  plate(shoulders, [3, -9, 0, -14, -7, -15, -9, -12, -6, -8], palette.metal, OUTLINE, 24);
  plate(shoulders, [5, 8, 1, 15, -7, 18, -12, 14, -10, 8, -3, 5], shade(palette.metal, -20), OUTLINE);
  plate(shoulders, [3, 9, 0, 14, -7, 15, -9, 12, -6, 8], palette.metal, OUTLINE, 24);
  rivet(shoulders, -4, -14, 0xfff7ed);
  rivet(shoulders, -8, -11, palette.metal);
  rivet(shoulders, -4, 14, 0xfff7ed);
  rivet(shoulders, -8, 11, palette.metal);
  objects.push(shoulders);

  // Массивный посох: толстое древко, обручи и фонарная оправа камня.
  const staff = scene.add.graphics();
  staff.fillStyle(0x292524, 1);
  staff.fillRect(1, -ARM_OFFSET_Y - 2.6, 19, 5.2);
  staff.fillStyle(0x57534e, 1);
  staff.fillRect(1, -ARM_OFFSET_Y - 2.6, 19, 1.5);
  staff.lineStyle(1, OUTLINE, 0.9);
  staff.strokeRect(1, -ARM_OFFSET_Y - 2.6, 19, 5.2);
  staff.fillStyle(palette.metal, 1);
  for (const bandX of [4, 9, 14]) {
    staff.fillRect(bandX, -ARM_OFFSET_Y - 3.6, 2, 7.2);
  }
  staff.fillRect(17, -ARM_OFFSET_Y - 4.2, 2.4, 8.4);
  staff.fillTriangle(19, -ARM_OFFSET_Y - 3, 22.5, -ARM_OFFSET_Y - 8, 21, -ARM_OFFSET_Y - 1);
  staff.fillTriangle(19, -ARM_OFFSET_Y + 3, 22.5, -ARM_OFFSET_Y + 8, 21, -ARM_OFFSET_Y + 1);
  staff.lineStyle(1, OUTLINE, 0.85);
  staff.strokeTriangle(19, -ARM_OFFSET_Y - 3, 22.5, -ARM_OFFSET_Y - 8, 21, -ARM_OFFSET_Y - 1);
  staff.strokeTriangle(19, -ARM_OFFSET_Y + 3, 22.5, -ARM_OFFSET_Y + 8, 21, -ARM_OFFSET_Y + 1);
  const gemGlow = scene.add
    .circle(25, -ARM_OFFSET_Y, 10, palette.glow, 0.22)
    .setBlendMode(Phaser.BlendModes.ADD);
  const gem = scene.add.graphics().setPosition(25, -ARM_OFFSET_Y);
  fillPolygon(gem, [-4.5, -1.5, -1, -6.5, 4.5, -4, 5.5, 2, 1, 6.5, -4, 4], palette.glow, 0xfff7ed, 0.9);
  gem.fillStyle(0xfff7ed, 0.85);
  gem.fillTriangle(-1, -6.5, 4.5, -4, 0, -0.5);
  gem.fillStyle(shade(palette.glow, -60), 0.5);
  gem.fillTriangle(-4, 4, 1, 6.5, 0, -0.5);
  gem.lineStyle(1, 0xfff7ed, 0.8);
  gem.lineBetween(-1, -6.5, 0, -0.5);
  gem.lineBetween(5.5, 2, 0, -0.5);
  const gemCore = scene.add.circle(25, -ARM_OFFSET_Y, 1.8, 0xfff7ed);
  // Цепочка под камнем.
  staff.fillStyle(0x78716c, 1);
  staff.fillCircle(20, -ARM_OFFSET_Y + 7, 1.1);
  staff.fillCircle(19, -ARM_OFFSET_Y + 9, 1);
  staff.fillCircle(17.5, -ARM_OFFSET_Y + 10.5, 0.9);
  objects.push(staff, gemGlow, gem, gemCore);

  const torch = makeTorch(scene, FLAME_STYLES.BRASS);
  objects.push(...torch.objects);

  // Шлем с двойным рантом, надбровной дугой и наносником.
  const helmet = scene.add.circle(0, 0, 11, palette.armor).setStrokeStyle(2, armorEdge);
  const rim = scene.add.circle(0, 0, 11).setStrokeStyle(1.5, palette.metal, 0.75);
  const brow = scene.add.graphics();
  brow.lineStyle(1.6, shade(palette.metal, 25), 0.8);
  brow.beginPath();
  brow.arc(0, 0, 8.2, -2.1, 2.1, false);
  brow.strokePath();
  brow.lineStyle(1, shade(palette.metal, -55), 0.9);
  brow.beginPath();
  brow.arc(0, 0, 9.6, 1.3, 5, false);
  brow.strokePath();
  const highlight = scene.add.circle(-4, -4, 3.2, 0xfff7ed, 0.28);
  const visor = scene.add.rectangle(5.5, 0, 3, 9, armorEdge);
  const visorGlow = scene.add.rectangle(6.5, 0, 1.5, 6, palette.glow);
  const nasal = scene.add.rectangle(7.6, 0, 1.4, 9, shade(palette.metal, 15));
  objects.push(helmet, rim, brow, highlight, visor, visorGlow, nasal);

  // Высокий гребень: два пера над куполом.
  const crest = scene.add.graphics();
  fillPolygon(crest, [-4, -3, -9, -8, -15, -5, -17, 0, -9, 1, -4, 3], shade(palette.metal, 12), OUTLINE);
  fillPolygon(crest, [-1, -8, -7, -14, -11, -21, -4, -19, 1, -9], palette.metal, OUTLINE);
  fillPolygon(crest, [1, -8, -4, -16, -5, -22, 1, -20, 5, -9], shade(palette.metal, 28), OUTLINE);
  seam(crest, -6, -16, -5, -20, 0xfff7ed, 0.55);
  objects.push(crest);

  return {
    objects,
    torchFlameOuter: torch.outer,
    torchFlameCore: torch.core,
    flameTargets: torch.targets,
    pulseTargets: [gemGlow, gem],
  };
}

/** ИНЕЙ: ледяной дух с гранёным телом, шипастым плащом и ледяным копьём. */
function buildFrost(scene: Phaser.Scene, palette: KnightPalette): ModelBuild {
  const objects: Phaser.GameObjects.GameObject[] = [];
  const iceEdge = 0x0a1230;

  // Плащ из ледяных перьев: тёмная основа и светлые грани.
  const cloak = scene.add.graphics();
  fillPolygon(
    cloak,
    [0, -8, -6, -14, -10, -10, -14, -13, -13, -6, -21, -2, -14, 1, -17, 7, -11, 7, -13, 13, -7, 10, -4, 15, 0, 8],
    palette.cloakDark,
    palette.glow,
    0.55
  );
  fillPolygon(
    cloak,
    [0, -6, -5, -10, -8, -7, -11, -3, -9, 0, -11, 5, -6, 9, 0, 6],
    palette.cloak,
    palette.glow,
    0.7
  );
  seam(cloak, -4, -8, -10, -5, 0xe0f2fe, 0.6);
  seam(cloak, -4, 0, -11, 0, 0xe0f2fe, 0.55);
  seam(cloak, -4, 7, -10, 4, 0xe0f2fe, 0.5);
  seam(cloak, -12, -3, -15, -1, palette.glow, 0.8);
  seam(cloak, -10, 7, -12, 10, palette.glow, 0.7);
  seam(cloak, -6, 9, -5, 13, palette.glow, 0.6);
  objects.push(cloak);

  const leftArm = scene.add
    .ellipse(0, -ARM_OFFSET_Y, 8, 10, palette.armor)
    .setStrokeStyle(1.5, iceEdge);
  const rightArm = scene.add
    .ellipse(0, ARM_OFFSET_Y, 8, 10, palette.armor)
    .setStrokeStyle(1.5, iceEdge);
  objects.push(leftArm, rightArm);

  // Плечи — гранёные ледяные шипы.
  const shoulders = scene.add.graphics();
  plate(shoulders, [2, -9, -1, -15, -7, -20, -5, -12, -8, -8], shade(palette.armor, -18), iceEdge);
  plate(shoulders, [3, -8, 0, -17, 6, -11], 0xe0f2fe, iceEdge, 18);
  plate(shoulders, [2, 9, -1, 15, -7, 20, -5, 12, -8, 8], shade(palette.armor, -18), iceEdge);
  plate(shoulders, [3, 8, 0, 17, 6, 11], 0xe0f2fe, iceEdge, 18);
  objects.push(shoulders);

  // Ледяное копьё: длинное древко, обмотка, зубчатый наконечник.
  const spear = scene.add.graphics();
  spear.fillStyle(0x93c5fd, 1);
  spear.fillRect(1, -ARM_OFFSET_Y - 1.6, 23, 3.2);
  spear.fillStyle(0xe0f2fe, 1);
  spear.fillRect(1, -ARM_OFFSET_Y - 1.6, 23, 1);
  spear.lineStyle(1, iceEdge, 0.9);
  spear.strokeRect(1, -ARM_OFFSET_Y - 1.6, 23, 3.2);
  spear.fillStyle(0x1e3a8a, 1);
  for (let i = 0; i < 4; i += 1) {
    spear.fillRect(4 + i * 2.2, -ARM_OFFSET_Y - 2.4, 1.2, 4.8);
  }
  spear.fillStyle(0xbfdbfe, 1);
  spear.fillRect(19, -ARM_OFFSET_Y - 4, 2, 8);
  fillPolygon(
    spear,
    [20, -ARM_OFFSET_Y - 3, 27, -ARM_OFFSET_Y - 4.5, 36, -ARM_OFFSET_Y, 27, -ARM_OFFSET_Y + 4.5, 20, -ARM_OFFSET_Y + 3],
    0xe0f2fe,
    palette.glow
  );
  fillPolygon(
    spear,
    [24, -ARM_OFFSET_Y - 2, 23, -ARM_OFFSET_Y - 8, 28, -ARM_OFFSET_Y - 4],
    0xbfdbfe,
    palette.glow,
    0.8
  );
  fillPolygon(
    spear,
    [24, -ARM_OFFSET_Y + 2, 23, -ARM_OFFSET_Y + 8, 28, -ARM_OFFSET_Y + 4],
    0xbfdbfe,
    palette.glow,
    0.8
  );
  spear.lineStyle(0.8, 0xf0f9ff, 0.9);
  spear.lineBetween(21, -ARM_OFFSET_Y, 35, -ARM_OFFSET_Y);
  const glow = scene.add
    .circle(30, -ARM_OFFSET_Y, 8, palette.glow, 0.22)
    .setBlendMode(Phaser.BlendModes.ADD);
  objects.push(spear, glow);

  const torch = makeTorch(scene, FLAME_STYLES.FROST);
  objects.push(...torch.objects);

  // Ледяная корона: три шипа за куполом.
  const crown = scene.add.graphics();
  plate(crown, [-3, -6, -8, -12, -5, -17, 0, -9], 0xbfdbfe, iceEdge);
  plate(crown, [0, -8, 1, -20, 5, -16, 6, -8], 0xe0f2fe, iceEdge);
  plate(crown, [3, -6, 7, -12, 9, -17, 8, -8, 4, -9], 0xbfdbfe, iceEdge);
  objects.push(crown);

  // Гранёное тело и снежная руна на груди.
  const body = scene.add.graphics();
  plate(body, [9, 0, 5, -8, -4, -10, -9, -4, -9, 4, -4, 10, 5, 8], palette.armor, iceEdge);
  body.lineStyle(1, palette.glow, 0.55);
  body.lineBetween(-4, -10, -1, 0);
  body.lineBetween(-4, 10, -1, 0);
  body.lineBetween(5, -8, -1, 0);
  body.lineBetween(5, 8, -1, 0);
  body.lineStyle(1, 0xf0f9ff, 0.6);
  for (let i = 0; i < 3; i += 1) {
    const angle = (Math.PI / 3) * i;
    body.lineBetween(
      -1 - Math.cos(angle) * 3.6,
      Math.sin(angle) * 3.6,
      -1 + Math.cos(angle) * 3.6,
      -Math.sin(angle) * 3.6
    );
  }
  objects.push(body);

  const visor = scene.add.graphics();
  fillPolygon(visor, [4, -4, 9, 0, 4, 4, 2, 0], palette.glow, 0xf0f9ff, 0.9);
  visor.fillStyle(0xffffff, 0.85);
  visor.fillTriangle(5, -1.5, 8, 0, 5, 1.5);
  objects.push(visor);

  // Парящие осколки вокруг фигуры.
  const shardA = scene.add.graphics().setPosition(-19, -9);
  fillPolygon(shardA, [0, -4, 3, 0, 0, 4, -2, 0], 0xa5f3fc, palette.glow, 0.8);
  const shardB = scene.add.graphics().setPosition(-21, 6);
  fillPolygon(shardB, [0, -3, 2.5, 0, 0, 3, -1.5, 0], 0x7dd3fc, palette.glow, 0.8);
  const shardC = scene.add.graphics().setPosition(-13, 14);
  fillPolygon(shardC, [0, -2.5, 2, 0, 0, 2.5, -1.5, 0], 0xe0f2fe, palette.glow, 0.7);
  objects.push(shardA, shardB, shardC);

  return {
    objects,
    torchFlameOuter: torch.outer,
    torchFlameCore: torch.core,
    flameTargets: torch.targets,
    pulseTargets: [glow],
    floatTargets: [shardA, shardB, shardC],
  };
}

/** БАГРЯНЕЦ: рогатый вождь с шипастым плащом и посохом-черепом. */
function buildCrimson(scene: Phaser.Scene, palette: KnightPalette): ModelBuild {
  const objects: Phaser.GameObjects.GameObject[] = [];
  const bloodEdge = 0x1a0303;

  // Рваный плащ с багровой подкладкой и стежками.
  const cloak = scene.add.graphics();
  fillPolygon(
    cloak,
    [0, -10, -8, -15, -16, -11, -13, -5, -21, 0, -13, 5, -16, 11, -8, 15, 0, 10],
    palette.cloakDark,
    palette.cloakTrim
  );
  fillPolygon(
    cloak,
    [0, -8, -7, -11, -11, -6, -9, 0, -11, 6, -7, 11, 0, 8],
    palette.cloak,
    palette.cloakTrim
  );
  fillPolygon(cloak, [-8, -4, -15, -1, -14, 2, -8, 4, -6, 1, -6, -1], shade(palette.cloak, 45), palette.cloakTrim, 0.8);
  seam(cloak, -4, -8, -11, -4, palette.cloakTrim, 0.9);
  seam(cloak, -4, 0, -13, 0.5, palette.cloakTrim, 0.9);
  seam(cloak, -4, 8, -11, 4, palette.cloakTrim, 0.9);
  seam(cloak, -7, -3, -12, -1, 0xfca5a5, 0.4);
  seam(cloak, -7, 3, -12, 1, 0xfca5a5, 0.4);
  // Прорехи.
  seam(cloak, -11, -8, -14, -9, palette.cloakTrim, 0.8);
  seam(cloak, -12, 9, -15, 11, palette.cloakTrim, 0.7);
  seam(cloak, -7, 12, -8, 15, palette.cloakTrim, 0.6);
  objects.push(cloak);

  const leftArm = scene.add
    .ellipse(0, -ARM_OFFSET_Y, 9, 11, palette.armor)
    .setStrokeStyle(1.5, bloodEdge);
  const rightArm = scene.add
    .ellipse(0, ARM_OFFSET_Y, 9, 11, palette.armor)
    .setStrokeStyle(1.5, bloodEdge);
  objects.push(leftArm, rightArm);

  // Шипастые наплечники с ремнями.
  const shoulders = scene.add.graphics();
  plate(shoulders, [4, -8, 0, -14, -6, -15, -9, -11, -7, -7, -2, -5], shade(palette.armor, -45), OUTLINE);
  fillPolygon(shoulders, [-1, -13, -7, -23, 5, -16], palette.metal, bloodEdge);
  fillPolygon(shoulders, [-1, 13, -7, 23, 5, 16], palette.metal, bloodEdge);
  rivet(shoulders, -4, -11, 0xfee2e2, 1);
  rivet(shoulders, -4, 11, 0xfee2e2, 1);
  objects.push(shoulders);

  // Посох с шипами, черепом и цепью.
  const staff = scene.add.graphics();
  staff.fillStyle(0x27272a, 1);
  staff.fillRect(1, -ARM_OFFSET_Y - 2, 18, 4);
  staff.fillStyle(0x52525b, 1);
  staff.fillRect(1, -ARM_OFFSET_Y - 2, 18, 1.1);
  staff.lineStyle(1, 0x09090b, 0.9);
  staff.strokeRect(1, -ARM_OFFSET_Y - 2, 18, 4);
  fillPolygon(staff, [7, -ARM_OFFSET_Y - 2, 6, -ARM_OFFSET_Y - 7, 10, -ARM_OFFSET_Y - 2], palette.metal, bloodEdge);
  fillPolygon(staff, [12, -ARM_OFFSET_Y - 2, 11, -ARM_OFFSET_Y - 8, 15, -ARM_OFFSET_Y - 2], palette.metal, bloodEdge);
  fillPolygon(staff, [7, -ARM_OFFSET_Y + 2, 6, -ARM_OFFSET_Y + 6, 10, -ARM_OFFSET_Y + 2], palette.metal, bloodEdge);
  staff.fillStyle(0x8b5cf6, 0.9);
  staff.fillCircle(19, -ARM_OFFSET_Y + 7, 1.2);
  staff.fillCircle(20.5, -ARM_OFFSET_Y + 9, 1);
  staff.fillCircle(19.5, -ARM_OFFSET_Y + 11, 0.9);
  const skullGlow = scene.add
    .circle(25, -ARM_OFFSET_Y, 8, palette.glow, 0.2)
    .setBlendMode(Phaser.BlendModes.ADD);
  const skull = scene.add.graphics().setPosition(25, -ARM_OFFSET_Y);
  fillPolygon(skull, [-4, -5, 0, -6.5, 4, -4, 4.5, 1, 2, 5, -2, 5, -4, 1], 0xe7e5e4, 0x57534e);
  fillPolygon(skull, [-2, 4.5, 2, 4.5, 2, 6.5, -2, 6.5], 0xd6d3d1, 0x57534e);
  skull.fillStyle(0x1a0303, 1);
  skull.fillCircle(-1.5, -0.5, 1.5);
  skull.fillCircle(2, -0.5, 1.5);
  skull.fillStyle(palette.glow, 0.85);
  skull.fillCircle(-1.5, -0.5, 0.7);
  skull.fillCircle(2, -0.5, 0.7);
  skull.lineStyle(0.8, 0x57534e, 1);
  skull.lineBetween(-1, 2.4, 1.5, 2.4);
  skull.lineBetween(-1.5, 5.2, 1.5, 5.2);
  objects.push(staff, skullGlow, skull);

  const torch = makeTorch(scene, FLAME_STYLES.CRIMSON);
  objects.push(...torch.objects);

  // Длинные рога рисуются до тела, основания прячутся под шлемом.
  const horns = scene.add.graphics();
  fillPolygon(horns, [-4, -7, -8, -10, -6, -15, 3, -21, 8, -25, 7, -19, 2, -12, 1, -8], palette.metal, bloodEdge);
  fillPolygon(horns, [-4, 7, -8, 10, -6, 15, 3, 21, 8, 25, 7, 19, 2, 12, 1, 8], palette.metal, bloodEdge);
  seam(horns, 2, -13, 6, -21, 0xfee2e2, 0.45);
  seam(horns, 2, 13, 6, 21, 0xfee2e2, 0.45);
  objects.push(horns);

  const body = scene.add.graphics();
  plate(body, [10, 0, 6, -7, -2, -10, -8, -6, -8, 6, -2, 10, 6, 7], palette.armor, bloodEdge);
  body.lineStyle(1.5, palette.metal, 0.7);
  body.lineBetween(-2, -10, -4, 0);
  body.lineBetween(-2, 10, -4, 0);
  body.lineBetween(6, -7, 1, 0);
  body.lineBetween(6, 7, 1, 0);
  // Прорезь забрала.
  fillPolygon(body, [4, -4.5, 9, 0, 4, 4.5, 2, 0], 0x1a0303, 0x450a0a);
  objects.push(body);

  const eyeGlowLeft = scene.add
    .circle(5, -3, 2.6, palette.glow, 0.35)
    .setBlendMode(Phaser.BlendModes.ADD);
  const eyeGlowRight = scene.add
    .circle(5, 3, 2.6, palette.glow, 0.35)
    .setBlendMode(Phaser.BlendModes.ADD);
  const bodyEyeLeft = scene.add.circle(5, -3, 1.4, palette.glow);
  const bodyEyeRight = scene.add.circle(5, 3, 1.4, palette.glow);
  objects.push(eyeGlowLeft, eyeGlowRight, bodyEyeLeft, bodyEyeRight);

  // Тлеющие угольки.
  const emberA = scene.add.circle(-16, -14, 1.4, 0xfca5a5, 0.6);
  const emberB = scene.add.circle(-20, 5, 1.1, 0xef4444, 0.5);
  const emberC = scene.add.circle(-13, 16, 1.2, 0xfee2e2, 0.4);
  objects.push(emberA, emberB, emberC);

  return {
    objects,
    torchFlameOuter: torch.outer,
    torchFlameCore: torch.core,
    flameTargets: torch.targets,
    pulseTargets: [skullGlow, skull],
    floatTargets: [emberA, emberB, emberC],
  };
}

/** ПЛАМЯ: огненный дух, вместо шлема — пламя, в руке — горящая ветвь. */
function buildFlame(scene: Phaser.Scene, palette: KnightPalette): ModelBuild {
  const objects: Phaser.GameObjects.GameObject[] = [];
  const charEdge = 0x431407;

  // Плащ из языков пламени: тёмная основа, светлые прожилки.
  const cloak = scene.add.graphics();
  fillPolygon(
    cloak,
    [0, -9, -6, -13, -11, -8, -16, -14, -14, -4, -22, 0, -14, 4, -16, 14, -10, 8, -6, 13, 0, 9],
    palette.cloakDark,
    palette.cloakTrim
  );
  fillPolygon(
    cloak,
    [0, -7, -5, -10, -8, -6, -11, 0, -8, 6, -5, 10, 0, 7],
    palette.cloak,
    palette.cloakTrim
  );
  cloak.fillStyle(palette.glow, 0.34);
  cloak.fillTriangle(-8, -6, -13, -2, -7, 0);
  cloak.fillTriangle(-8, 6, -13, 2, -7, 0);
  cloak.fillTriangle(-9, -1, -15, 0, -9, 1);
  seam(cloak, -4, -8, -10, -5, 0xfde68a, 0.5);
  seam(cloak, -4, 8, -10, 5, 0xfde68a, 0.45);
  seam(cloak, -8, -2, -14, -1, 0xffedd5, 0.5);
  seam(cloak, -8, 2, -14, 1, 0xffedd5, 0.45);
  objects.push(cloak);

  const leftArm = scene.add
    .ellipse(0, -ARM_OFFSET_Y, 8, 10, palette.armor)
    .setStrokeStyle(1.5, charEdge);
  const rightArm = scene.add
    .ellipse(0, ARM_OFFSET_Y, 8, 10, palette.armor)
    .setStrokeStyle(1.5, charEdge);
  const armCracks = scene.add.graphics();
  seam(armCracks, -3, -ARM_OFFSET_Y - 2, 2, -ARM_OFFSET_Y + 1, 0xffedd5, 0.6, 0.8);
  seam(armCracks, -3, ARM_OFFSET_Y + 2, 2, ARM_OFFSET_Y - 1, 0xffedd5, 0.6, 0.8);
  objects.push(leftArm, rightArm, armCracks);

  // Плечи — языки пламени.
  const wisps = scene.add.graphics();
  fillPolygon(wisps, [3, -8, -2, -13, -7, -18, -3, -9], palette.armor, charEdge);
  fillPolygon(wisps, [2, -9, -2, -16, 3, -12], palette.metal, charEdge, 0.7);
  fillPolygon(wisps, [3, 8, -2, 13, -7, 18, -3, 9], palette.armor, charEdge);
  fillPolygon(wisps, [2, 9, -2, 16, 3, 12], palette.metal, charEdge, 0.7);
  objects.push(wisps);

  // Горящая ветвь вместо посоха: узловатая, с многослойным огнём.
  const branch = scene.add.graphics();
  branch.lineStyle(3.4, 0x7c2d12, 1);
  branch.strokePoints(toPoints([7, -10, 11, -12, 15, -10, 19, -12, 24, -10]), false);
  branch.lineStyle(1.4, 0xf59e0b, 0.8);
  branch.strokePoints(toPoints([8, -9.4, 11, -11, 15, -9.4, 19, -11, 23, -9.4]), false);
  seam(branch, 13, -11, 14, -15, 0x57534e, 1, 2);
  seam(branch, 18, -11, 19, -14, 0x57534e, 1, 1.5);
  fillPolygon(branch, [10, -12, 9, -17, 13, -13], 0xf59e0b, 0x9a3412, 0.8);
  fillPolygon(branch, [20, -12, 19, -18, 23, -13], 0xfbbf24, 0x9a3412, 0.8);
  const tipGlow = scene.add
    .circle(25, -10, 9, 0xffedd5, 0.22)
    .setBlendMode(Phaser.BlendModes.ADD);
  const tipFlame = scene.add.graphics().setPosition(25, -10);
  fillPolygon(
    tipFlame,
    [-4, -5, -1, -9, 3, -7, 6, -3, 4, 0, 6, 4, 3, 7, -1, 5, -4, 1],
    0xf59e0b,
    0x9a3412,
    0.7
  );
  fillPolygon(tipFlame, [-1, -4, 1, -6, 4, -2, 3, 2, 0, 4, -2, 1], 0xfde68a, 0xf59e0b, 0.5);
  const tip = scene.add.circle(25, -9.5, 2.4, 0xfff7ed);
  objects.push(branch, tipGlow, tipFlame, tip);

  const torch = makeTorch(scene, FLAME_STYLES.FLAME);
  objects.push(...torch.objects);

  // Обугленный корпус с раскалёнными трещинами.
  const aura = scene.add
    .circle(0, 0, 14, palette.glow, 0.1)
    .setBlendMode(Phaser.BlendModes.ADD);
  const body = scene.add.circle(0, 0, 9.5, palette.armor).setStrokeStyle(2, charEdge);
  const bodyRim = scene.add.circle(0, 0, 9.5).setStrokeStyle(1, palette.metal, 0.55);
  const cracks = scene.add.graphics();
  body.setPosition(0, 0);
  cracks.lineStyle(1.2, 0xfef08a, 0.9);
  cracks.strokePoints(toPoints([-8, -3, -4, -1, -5, 3, -1, 5]), false);
  cracks.strokePoints(toPoints([-9, 2, -6, 4, -7, 7]), false);
  cracks.lineStyle(1, 0xf97316, 0.8);
  cracks.strokePoints(toPoints([-2, -8, -1, -4, 2, -2]), false);
  const ember = scene.add.circle(0, 0, 4.2, 0xfff7ed, 0.85);
  objects.push(aura, body, bodyRim, cracks, ember);

  // Корона из пяти языков пламени.
  const crown = scene.add.graphics();
  crown.fillStyle(palette.armor, 1);
  crown.fillTriangle(-7, -7, -11, -16, -3, -9);
  crown.fillTriangle(-3, -9, -1, -21, 2, -9);
  crown.fillTriangle(2, -8, 6, -16, 7, -7);
  crown.fillTriangle(-7, 7, -11, 16, -3, 9);
  crown.fillTriangle(-3, 9, -1, 21, 2, 9);
  crown.fillTriangle(2, 8, 6, 16, 7, 7);
  crown.fillStyle(palette.metal, 1);
  crown.fillTriangle(-6, -8, -9, -14, -3, -9);
  crown.fillTriangle(-2, -9, -1, -18, 1, -9);
  crown.fillTriangle(3, -8, 5, -14, 6, -8);
  crown.fillTriangle(-6, 8, -9, 14, -3, 9);
  crown.fillTriangle(-2, 9, -1, 18, 1, 9);
  crown.fillTriangle(3, 8, 5, 14, 6, 8);
  crown.fillStyle(palette.glow, 0.9);
  crown.fillTriangle(-5, -8, -7, -12, -3, -9);
  crown.fillTriangle(-1, -10, -0.5, -15, 1, -10);
  crown.fillTriangle(3.5, -8, 5, -12, 5.5, -8);
  crown.fillTriangle(-5, 8, -7, 12, -3, 9);
  crown.fillTriangle(-1, 10, -0.5, 15, 1, 10);
  crown.fillTriangle(3.5, 8, 5, 12, 5.5, 8);
  objects.push(crown);

  // Глаза.
  const eyeGlowLeft = scene.add
    .circle(5, -3, 2.6, 0xffedd5, 0.4)
    .setBlendMode(Phaser.BlendModes.ADD);
  const eyeGlowRight = scene.add
    .circle(5, 3, 2.6, 0xffedd5, 0.4)
    .setBlendMode(Phaser.BlendModes.ADD);
  const eyeLeft = scene.add.circle(5, -3, 1.4, 0xfff7ed);
  const eyeRight = scene.add.circle(5, 3, 1.4, 0xfff7ed);
  objects.push(eyeGlowLeft, eyeGlowRight, eyeLeft, eyeRight);

  // Парящие искры.
  const sparkA = scene.add.circle(-14, -15, 1.6, 0xffedd5, 0.8);
  const sparkB = scene.add.circle(-19, 7, 1.3, 0xfbbf24, 0.7);
  const sparkC = scene.add.circle(-9, 16, 1.5, 0xfde68a, 0.6);
  objects.push(sparkA, sparkB, sparkC);

  return {
    objects,
    torchFlameOuter: torch.outer,
    torchFlameCore: torch.core,
    flameTargets: torch.targets,
    pulseTargets: [tipGlow, tipFlame, tip, aura],
    floatTargets: [sparkA, sparkB, sparkC],
  };
}

/** КРИСТАЛЛ: гранёная броня и посох из растущих кристаллов. */
function buildCrystal(scene: Phaser.Scene, palette: KnightPalette): ModelBuild {
  const objects: Phaser.GameObjects.GameObject[] = [];
  const crystalEdge = 0x082f49;

  // Плащ из длинных кристаллических перьев.
  const cloak = scene.add.graphics();
  fillPolygon(
    cloak,
    [0, -9, -6, -14, -12, -11, -10, -6, -17, -3, -12, 0, -17, 3, -10, 6, -12, 11, -6, 14, 0, 9],
    palette.cloakDark,
    palette.metal,
    0.5
  );
  fillPolygon(
    cloak,
    [0, -7, -6, -10, -9, -6, -8, 0, -9, 6, -6, 10, 0, 7],
    palette.cloak,
    palette.glow,
    0.6
  );
  fillPolygon(cloak, [-7, -7, -13, -4, -9, -1, -6, -3], shade(palette.cloak, 40), palette.glow, 0.6);
  fillPolygon(cloak, [-7, 7, -13, 4, -9, 1, -6, 3], shade(palette.cloak, 40), palette.glow, 0.6);
  fillPolygon(cloak, [-1, -5, -7, -1, -9, 0, -3, 1], shade(palette.cloak, 20), palette.glow, 0.35);
  seam(cloak, -3, -8, -11, -6, palette.glow, 0.8);
  seam(cloak, -3, 0, -12, 0, palette.glow, 0.7);
  seam(cloak, -3, 8, -11, 6, palette.glow, 0.8);
  seam(cloak, -13, -4, -16, -1, 0xf0f9ff, 0.5);
  seam(cloak, -13, 4, -16, 1, 0xf0f9ff, 0.5);
  objects.push(cloak);

  const leftArm = scene.add
    .ellipse(0, -ARM_OFFSET_Y, 8, 10, palette.armor)
    .setStrokeStyle(1.5, crystalEdge);
  const rightArm = scene.add
    .ellipse(0, ARM_OFFSET_Y, 8, 10, palette.armor)
    .setStrokeStyle(1.5, crystalEdge);
  objects.push(leftArm, rightArm);

  // Плечи — кластеры острых кристаллов.
  const shoulders = scene.add.graphics();
  plate(shoulders, [3, -8, -1, -13, -6, -15, -8, -11, -5, -7], shade(palette.armor, -25), crystalEdge);
  fillPolygon(shoulders, [0, -11, -4, -21, 4, -14], palette.metal, crystalEdge);
  fillPolygon(shoulders, [0, -12, -2, -18, 2, -14], palette.glow, crystalEdge, 0.8);
  fillPolygon(shoulders, [4, -8, 7, -16, 8, -9], 0xe0f2fe, crystalEdge, 0.8);
  plate(shoulders, [3, 8, -1, 13, -6, 15, -8, 11, -5, 7], shade(palette.armor, -25), crystalEdge);
  fillPolygon(shoulders, [0, 11, -4, 21, 4, 14], palette.metal, crystalEdge);
  fillPolygon(shoulders, [0, 12, -2, 18, 2, 14], palette.glow, crystalEdge, 0.8);
  fillPolygon(shoulders, [4, 8, 7, 16, 8, 9], 0xe0f2fe, crystalEdge, 0.8);
  objects.push(shoulders);

  // Кристальный посох: гранёное древко и кластер камней.
  const staff = scene.add.graphics();
  staff.fillStyle(0x0e7490, 1);
  staff.fillRect(1, -ARM_OFFSET_Y - 1.8, 19, 3.6);
  staff.fillStyle(0x7dd3fc, 1);
  staff.fillRect(1, -ARM_OFFSET_Y - 1.8, 19, 1.2);
  staff.lineStyle(1, crystalEdge, 0.9);
  staff.strokeRect(1, -ARM_OFFSET_Y - 1.8, 19, 3.6);
  staff.fillStyle(palette.armor, 1);
  staff.fillRect(17, -ARM_OFFSET_Y - 4, 2.4, 8);
  fillPolygon(staff, [19, -ARM_OFFSET_Y - 2, 21, -ARM_OFFSET_Y - 6, 23, -ARM_OFFSET_Y - 2], 0xe0f2fe, crystalEdge, 0.8);
  fillPolygon(staff, [19, -ARM_OFFSET_Y + 2, 21, -ARM_OFFSET_Y + 6, 23, -ARM_OFFSET_Y + 2], 0xe0f2fe, crystalEdge, 0.8);
  const glow = scene.add
    .circle(27, -ARM_OFFSET_Y, 10, palette.glow, 0.24)
    .setBlendMode(Phaser.BlendModes.ADD);
  const gem = scene.add.graphics().setPosition(27, -ARM_OFFSET_Y);
  fillPolygon(gem, [-5, -1, -1, -10, 5, -3, 6, 3, 1, 10, -4, 5], palette.glow, 0xf0f9ff, 0.9);
  gem.fillStyle(0xf0f9ff, 0.85);
  gem.fillTriangle(-1, -10, 5, -3, 0, 0);
  gem.fillStyle(shade(palette.glow, -80), 0.5);
  gem.fillTriangle(-4, 5, 1, 10, 0, 0);
  gem.lineStyle(0.9, 0xf0f9ff, 0.8);
  gem.lineBetween(-1, -10, 0, 0);
  gem.lineBetween(6, 3, 0, 0);
  gem.lineBetween(1, 10, 0, 0);
  objects.push(staff, glow, gem);

  const torch = makeTorch(scene, FLAME_STYLES.CRYSTAL);
  objects.push(...torch.objects);

  // Гранёный корпус с призматическим камнем на груди.
  const body = scene.add.graphics();
  plate(body, [9, 0, 6, -7, 0, -10, -7, -7, -9, 0, -7, 7, 0, 10, 6, 7], palette.armor, crystalEdge);
  body.fillStyle(shade(palette.armor, -45), 0.35);
  body.fillTriangle(-9, 0, -7, -7, 0, 0);
  body.fillTriangle(-9, 0, -7, 7, 0, 0);
  body.fillStyle(0xf0f9ff, 0.35);
  body.fillTriangle(6, -7, 9, 0, 0, 0);
  body.lineStyle(1, palette.metal, 0.65);
  body.lineBetween(0, -10, 0, 0);
  body.lineBetween(0, 0, 9, 0);
  body.lineBetween(0, 0, -9, 0);
  body.lineBetween(0, 0, 0, 10);
  fillPolygon(body, [-2, -4, 3, 0, -2, 4, -5, 0], palette.glow, 0xf0f9ff, 0.9);
  fillPolygon(body, [-2, -2, 1, 0, -2, 2, -3, 0], 0xffffff, palette.glow, 0.6);
  objects.push(body);

  // Кристаллический гребень за куполом.
  const crest = scene.add.graphics();
  fillPolygon(crest, [-4, -5, -8, -12, -6, -2], 0xe0f2fe, crystalEdge);
  fillPolygon(crest, [-1, -7, 0, -17, 3, -7], palette.glow, crystalEdge);
  fillPolygon(crest, [-4, 5, -8, 12, -6, 2], 0xe0f2fe, crystalEdge);
  fillPolygon(crest, [-1, 7, 0, 17, 3, 7], palette.glow, crystalEdge);
  objects.push(crest);

  const visor = scene.add.graphics();
  fillPolygon(visor, [4, -4, 9, 0, 4, 4, 2, 0], palette.glow, 0xf0f9ff, 0.9);
  visor.fillStyle(0xffffff, 0.9);
  visor.fillTriangle(5, -1.5, 8, 0, 5, 1.5);
  objects.push(visor);

  // Парящие осколки на орбите.
  const orbitA = scene.add.graphics().setPosition(10, -19);
  fillPolygon(orbitA, [0, -4, 3, 0, 0, 4, -2, 0], palette.glow, 0xf0f9ff, 0.7);
  const orbitB = scene.add.graphics().setPosition(34, -13);
  fillPolygon(orbitB, [0, -3, 2.5, 0, 0, 3, -1.5, 0], 0xe0f2fe, palette.glow, 0.7);
  const orbitC = scene.add.graphics().setPosition(-11, 15);
  fillPolygon(orbitC, [0, -2.5, 2, 0, 0, 2.5, -1.5, 0], 0xa5f3fc, 0xf0f9ff, 0.6);
  objects.push(orbitA, orbitB, orbitC);

  return {
    objects,
    torchFlameOuter: torch.outer,
    torchFlameCore: torch.core,
    flameTargets: torch.targets,
    pulseTargets: [glow, gem],
    floatTargets: [orbitA, orbitB, orbitC],
  };
}

/** ТЕНЬ: отражение финального босса — рогатый шлем и тёмное пламя. */
function buildShade(scene: Phaser.Scene, palette: KnightPalette): ModelBuild {
  const objects: Phaser.GameObjects.GameObject[] = [];
  const voidEdge = 0x0a0514;

  // Рваный плащ с фиолетовым свечением по кромке.
  const cloak = scene.add.graphics();
  fillPolygon(
    cloak,
    [0, -10, -7, -15, -15, -12, -12, -6, -22, 0, -12, 6, -15, 12, -7, 15, 0, 10],
    palette.cloakDark,
    palette.metal,
    0.65
  );
  fillPolygon(
    cloak,
    [0, -8, -6, -11, -11, -7, -9, 0, -11, 7, -6, 11, 0, 8],
    palette.cloak,
    palette.cloakTrim
  );
  fillPolygon(cloak, [-8, -4, -14, -2, -12, 1, -8, 2], shade(palette.cloak, 35), palette.metal, 0.5);
  seam(cloak, -4, -8, -11, -5, palette.cloakTrim, 0.9);
  seam(cloak, -4, 0, -13, 0, palette.cloakTrim, 0.9);
  seam(cloak, -4, 8, -11, 5, palette.cloakTrim, 0.9);
  seam(cloak, -8, -3, -13, -1, palette.metal, 0.45);
  seam(cloak, -8, 3, -13, 1, palette.metal, 0.45);
  cloak.lineStyle(1.2, palette.glow, 0.35);
  cloak.strokePoints(toPoints([0, -10, -7, -15, -15, -12, -12, -6, -22, 0, -12, 6, -15, 12, -7, 15, 0, 10]), false);
  // Щупальца тени за плащом.
  cloak.lineStyle(2, 0x6d28d9, 0.45);
  cloak.strokePoints(toPoints([-17, -7, -20, -10, -18, -13, -22, -16]), false);
  cloak.strokePoints(toPoints([-19, 0, -23, -2, -21, -5, -25, -7]), false);
  cloak.strokePoints(toPoints([-17, 7, -20, 10, -18, 13, -21, 17]), false);
  objects.push(cloak);

  const leftArm = scene.add
    .ellipse(0, -ARM_OFFSET_Y, 8, 10, palette.armor)
    .setStrokeStyle(1.5, palette.metal, 0.8);
  const rightArm = scene.add
    .ellipse(0, ARM_OFFSET_Y, 8, 10, palette.armor)
    .setStrokeStyle(1.5, palette.metal, 0.8);
  const cuffs = scene.add.graphics();
  plate(cuffs, [3, -7, -2, -15, -5, -14, -1, -7], 0x1c0f33, voidEdge, 18);
  plate(cuffs, [3, 7, -2, 15, -5, 14, -1, 7], 0x1c0f33, voidEdge, 18);
  seam(cuffs, 0, -13, 0, -9, palette.glow, 0.5);
  seam(cuffs, 0, 13, 0, 9, palette.glow, 0.5);
  objects.push(leftArm, rightArm, cuffs);

  // Рваные наплечники с фиолетовой кромкой.
  const shoulders = scene.add.graphics();
  plate(shoulders, [4, -8, 0, -15, -8, -17, -11, -13, -8, -8, -2, -5], 0x1c0f33, voidEdge);
  fillPolygon(shoulders, [0, -13, -6, -22, 5, -15], palette.metal, voidEdge);
  fillPolygon(shoulders, [1, -13, -3, -19, 3, -15], palette.glow, voidEdge, 0.5);
  plate(shoulders, [4, 8, 0, 15, -8, 17, -11, 13, -8, 8, -2, 5], 0x1c0f33, voidEdge);
  fillPolygon(shoulders, [0, 13, -6, 22, 5, 15], palette.metal, voidEdge);
  fillPolygon(shoulders, [1, 13, -3, 19, 3, 15], palette.glow, voidEdge, 0.5);
  objects.push(shoulders);

  // Посох с когтистой оправой и тёмным пламенем.
  const staff = scene.add.graphics();
  staff.fillStyle(0x18181b, 1);
  staff.fillRect(1, -ARM_OFFSET_Y - 1.8, 18, 3.6);
  staff.fillStyle(0x52525b, 1);
  staff.fillRect(1, -ARM_OFFSET_Y - 1.8, 18, 1.1);
  staff.lineStyle(1, voidEdge, 0.9);
  staff.strokeRect(1, -ARM_OFFSET_Y - 1.8, 18, 3.6);
  staff.fillStyle(palette.metal, 1);
  staff.fillRect(16, -ARM_OFFSET_Y - 4, 2.2, 8);
  fillPolygon(staff, [18, -ARM_OFFSET_Y - 2, 24, -ARM_OFFSET_Y - 8, 27, -ARM_OFFSET_Y - 1], palette.metal, voidEdge);
  fillPolygon(staff, [18, -ARM_OFFSET_Y + 2, 24, -ARM_OFFSET_Y + 8, 27, -ARM_OFFSET_Y + 1], palette.metal, voidEdge);
  const staffGlow = scene.add
    .circle(27, -ARM_OFFSET_Y, 9, palette.glow, 0.22)
    .setBlendMode(Phaser.BlendModes.ADD);
  const staffFlameParts = scene.add.graphics().setPosition(27, -ARM_OFFSET_Y);
  fillPolygon(
    staffFlameParts,
    [-4, -5, -1, -10, 3, -7, 5, -2, 3, 1, 6, 4, 2, 8, -2, 5, -4, 1],
    palette.metal,
    0x4c1d95,
    0.7
  );
  fillPolygon(staffFlameParts, [-1, -4, 1, -7, 3, -3, 2, 1, 0, 4, -2, 1], palette.glow, palette.metal, 0.5);
  const staffFlame = scene.add.circle(27, -ARM_OFFSET_Y, 4.2, palette.glow, 0.85);
  objects.push(staff, staffGlow, staffFlameParts, staffFlame);

  const torch = makeTorch(scene, FLAME_STYLES.SHADE);
  objects.push(...torch.objects);

  // Рогатый шлем с прорезью и фиолетовыми глазами.
  const helmet = scene.add.circle(0, 0, BODY_RADIUS, palette.armor).setStrokeStyle(2, palette.metal);
  const helmetRim = scene.add.circle(0, 0, BODY_RADIUS).setStrokeStyle(1, palette.glow, 0.45);
  const horns = scene.add.graphics();
  fillPolygon(horns, [-2, -8, -7, -12, -4, -16, 2, -19, 8, -23, 6, -17, 2, -12, 2, -8], palette.metal, voidEdge);
  fillPolygon(horns, [-2, 8, -7, 12, -4, 16, 2, 19, 8, 23, 6, 17, 2, 12, 2, 8], palette.metal, voidEdge);
  seam(horns, 0, -13, 5, -20, palette.glow, 0.45);
  seam(horns, 0, 13, 5, 20, palette.glow, 0.45);
  const visor = scene.add.rectangle(5, 0, 3, 8, voidEdge);
  const visorGlow = scene.add.rectangle(6, 0, 1.5, 5, palette.glow);
  const cracks = scene.add.graphics();
  seam(cracks, -7, -4, -3, -1, palette.metal, 0.5, 1);
  seam(cracks, -7, 4, -3, 1, palette.metal, 0.5, 1);
  objects.push(helmet, helmetRim, horns, visor, visorGlow, cracks);

  // Тени, парящие вокруг.
  const wispA = scene.add.circle(-17, -12, 2, 0x8b5cf6, 0.28);
  const wispB = scene.add.circle(-21, 4, 1.6, 0xc4b5fd, 0.22);
  const wispC = scene.add.circle(-12, 17, 1.8, 0x6d28d9, 0.3);
  objects.push(wispA, wispB, wispC);

  return {
    objects,
    torchFlameOuter: torch.outer,
    torchFlameCore: torch.core,
    flameTargets: [...torch.targets, staffFlame],
    pulseTargets: [staffGlow, staffFlameParts],
    floatTargets: [wispA, wispB, wispC],
  };
}

function buildModel(scene: Phaser.Scene, palette: KnightPalette): ModelBuild {
  switch (palette.model) {
    case 'ASH':
      return buildAsh(scene, palette);
    case 'BRASS':
      return buildBrass(scene, palette);
    case 'FROST':
      return buildFrost(scene, palette);
    case 'CRIMSON':
      return buildCrimson(scene, palette);
    case 'FLAME':
      return buildFlame(scene, palette);
    case 'CRYSTAL':
      return buildCrystal(scene, palette);
    case 'SHADE':
      return buildShade(scene, palette);
    default:
      return buildSteward(scene, palette);
  }
}

/** Пламя мерцает, камень/осколок дышит. */
function startModelTweens(scene: Phaser.Scene, built: ModelBuild): void {
  if (built.pulseTargets.length > 0) {
    scene.tweens.add({
      targets: built.pulseTargets,
      scale: 1.18,
      alpha: 0.75,
      duration: 1100,
      yoyo: true,
      repeat: -1,
      ease: 'Sine.easeInOut',
    });
  }

  if (built.flameTargets.length > 0) {
    scene.tweens.add({
      targets: built.flameTargets,
      scale: 1.14,
      alpha: 0.82,
      duration: 520,
      yoyo: true,
      repeat: -1,
      ease: 'Sine.easeInOut',
    });
  }

  if (built.floatTargets && built.floatTargets.length > 0) {
    scene.tweens.add({
      targets: built.floatTargets,
      y: '-=3',
      alpha: 0.55,
      duration: 1500,
      yoyo: true,
      repeat: -1,
      ease: 'Sine.easeInOut',
    });
  }
}

/** Пересобирает фигуру под выбранный облик. */
export function applyPlayerPalette(visual: PlayerVisual, palette: KnightPalette): void {
  const scene = visual.figure.scene;

  scene.tweens.killTweensOf(visual.figure.list);
  visual.figure.removeAll(true);

  const built = buildModel(scene, palette);
  visual.figure.add(built.objects);
  visual.torchFlameOuter = built.torchFlameOuter;
  visual.torchFlameCore = built.torchFlameCore;

  if (visual.animate) {
    startModelTweens(scene, built);
  }
}

export function createPlayer(
  scene: Phaser.Scene,
  x: number,
  y: number,
  palette: KnightPalette = DEFAULT_PALETTE,
  options: { animate?: boolean } = {}
): PlayerVisual {
  const shadow = scene.add.ellipse(x + 2, y + 13, 30, 13, 0x03060b, 0.38).setDepth(11);

  const container = scene.add.container(x, y).setDepth(12);
  // Всё тело живёт во внутреннем контейнере: GameScene его качает при ходьбе.
  const figure = scene.add.container(0, 0);

  const built = buildModel(scene, palette);
  figure.add(built.objects);
  container.add(figure);

  const animate = options.animate !== false;
  if (animate) {
    startModelTweens(scene, built);
  }

  return {
    container,
    figure,
    shadow,
    torchFlameOuter: built.torchFlameOuter,
    torchFlameCore: built.torchFlameCore,
    animate,
  };
}
