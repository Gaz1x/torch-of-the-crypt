import Phaser from 'phaser';

// ============================================================================
// ОБЩИЕ ПРИМИТИВЫ АРТА
// Рыцарь, враги и боссы рисуются в локальных осях контейнера: +X — вперёд,
// ±Y — стороны. Детали брони, ткани и металла собираются из этих функций,
// чтобы все модели выглядели «из одного материала».
// ============================================================================

/** Общий тёмный контур: держит силуэт на светлом фоне. */
export const OUTLINE = 0x0b0f17;

/** Плоский список чисел [x1, y1, x2, y2, ...] → точки Phaser. */
export function toPoints(coords: number[]): Phaser.Math.Vector2[] {
  const result: Phaser.Math.Vector2[] = [];
  for (let i = 0; i < coords.length; i += 2) {
    result.push(new Phaser.Math.Vector2(coords[i], coords[i + 1]));
  }
  return result;
}

/** Зеркалит многоугольник по оси X: для парных рогов, плеч и клинков. */
export function mirrorCoords(coords: number[]): number[] {
  const result: number[] = [];
  for (let i = 0; i < coords.length; i += 2) {
    result.push(coords[i], -coords[i + 1]);
  }
  return result;
}

/** Рисует замкнутый многоугольник в локальных координатах фигуры. */
export function fillPolygon(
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
export function shade(color: number, amount: number): number {
  const c = Phaser.Display.Color.IntegerToColor(color);
  return Phaser.Display.Color.GetColor(
    Phaser.Math.Clamp(c.red + amount, 0, 255),
    Phaser.Math.Clamp(c.green + amount, 0, 255),
    Phaser.Math.Clamp(c.blue + amount, 0, 255)
  );
}

/** Уменьшает многоугольник к центру: внутренняя грань для фаски. */
export function shrinkPoints(points: Phaser.Math.Vector2[], factor: number): Phaser.Math.Vector2[] {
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
export function plate(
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
export function rivet(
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

/**
 * Мягкий блик внутри силуэта: кладётся сразу за телом, чтобы детали читались
 * на объёме, а не на плоской заливке. Работает и для круга, и для полигона.
 */
export function addVolume(
  container: Phaser.GameObjects.Container,
  bodyShape: Phaser.GameObjects.Shape,
  color: number,
  alpha = 0.32
): void {
  const index = container.list.indexOf(bodyShape);
  if (index < 0) return;

  const width = bodyShape.width;
  const height = bodyShape.height;
  const highlight = container.scene.add.circle(
    -width * 0.14,
    -height * 0.16,
    Math.min(width, height) * 0.26,
    color,
    alpha
  );
  container.addAt(highlight, index + 1);
}

/** Тонкий шов, складка или царапина. */
export function seam(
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
