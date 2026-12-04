import Phaser from 'phaser';
import { GAME_CONFIG } from '../core/gameConfig';
import { createVignette, spawnEmbers, UI_COLORS } from './uiKit';

// ============================================================================
// ПРОЦЕДУРНАЯ ОТРИСОВКА КРИПТЫ
// У каждой из десяти локаций своя тема: палитра пола и стен, узор плит,
// эмблема в центре, низкий декор у стен, цвет провалов, факелов и тумана.
// Геометрия арены, точки спавна и коллизии у всех локаций общие.
// ============================================================================

/** Точка на карте: трещина-портал или настенный факел. */
export interface WorldCrack {
  x: number;
  y: number;
}

/** Всё, что сцена забирает из фона: точки спавна и источники света. */
export interface WorldLayout {
  cracks: WorldCrack[];
  torches: WorldCrack[];
}

/** Слой фона, который слегка смещается вслед за игроком. */
export interface WorldParallaxLayer {
  container: Phaser.GameObjects.Container;
  /** Смещение в пикселях на каждый пиксель отклонения игрока от центра. */
  factor: number;
}

/** Отрисованный фон локации вместе со способом его убрать. */
export interface WorldEnvironment extends WorldLayout {
  /** Индекс темы: по нему сцена понимает, нужна ли перерисовка. */
  levelIndex: number;
  /** Слои глубины: туман и передняя пыль. */
  parallax: WorldParallaxLayer[];
  destroy: () => void;
}

/** Толщина стен по периметру и размер каменной плиты пола. */
const WALL = 46;
const TILE = 96;

/** Graphics в Phaser 4 принимает точки только как полноценные Vector2. */
const point = (x: number, y: number): Phaser.Math.Vector2 => new Phaser.Math.Vector2(x, y);

type FloorPattern =
  | 'flagstone'
  | 'cobble'
  | 'honeycomb'
  | 'ripple'
  | 'ash'
  | 'facet'
  | 'planks'
  | 'grate'
  | 'frost'
  | 'veins';

type EmblemKind =
  | 'rune'
  | 'skull'
  | 'hex'
  | 'wave'
  | 'ember'
  | 'prism'
  | 'tome'
  | 'anvil'
  | 'snow'
  | 'heart';

type DecorKind =
  | 'rubble'
  | 'bones'
  | 'hive'
  | 'kelp'
  | 'ash'
  | 'shards'
  | 'books'
  | 'forge'
  | 'frost'
  | 'veins';

interface MapTheme {
  /** Четыре оттенка плит: чередуются по шахматному порядку. */
  floor: readonly [number, number, number, number];
  mortar: number;
  bevelLight: number;
  bevelDark: number;
  wall: number;
  wallAlt: number;
  /** Латунь/металл: кольца эмблемы и кромка стен. */
  accent: number;
  emblem: number;
  crackCore: number;
  crackGlow: number;
  torch: { outer: number; mid: number; core: number; glow: number };
  fog: readonly [number, number, number];
  ember: readonly number[];
  pattern: FloorPattern;
  emblemKind: EmblemKind;
  decor: DecorKind;
  decorAccent: number;
}

const MAP_THEMES: readonly MapTheme[] = [
  {
    // I. Сухие галереи — тёплый камень и пыль.
    floor: [0x18212f, 0x1a2333, 0x161e2b, 0x1c2638],
    mortar: 0x080d15,
    bevelLight: 0x2c3a4f,
    bevelDark: 0x05080f,
    wall: 0x121a28,
    wallAlt: 0x0e1520,
    accent: 0xb08a4a,
    emblem: 0xb08a4a,
    crackCore: 0x7c3aed,
    crackGlow: 0x6d28d9,
    torch: { outer: 0xf97316, mid: 0xfbbf24, core: 0xfef08a, glow: 0xf97316 },
    fog: [0x8fa8c8, 0x6b88b0, 0x0ea5e9],
    ember: [0xf97316, 0xfbbf24, 0x9a3412, 0xfdba74],
    pattern: 'flagstone',
    emblemKind: 'rune',
    decor: 'rubble',
    decorAccent: 0x64748b,
  },
  {
    // II. Костяные катакомбы — бледная кость и холодный камень.
    floor: [0x24221e, 0x2a2721, 0x1f1d19, 0x2d2a24],
    mortar: 0x0c0b09,
    bevelLight: 0x4a453a,
    bevelDark: 0x080706,
    wall: 0x1c1a16,
    wallAlt: 0x161410,
    accent: 0xb8a98a,
    emblem: 0xd6cfae,
    crackCore: 0x8b5cf6,
    crackGlow: 0x7c3aed,
    torch: { outer: 0xd6cfae, mid: 0xfef3c7, core: 0xfffbeb, glow: 0xd6cfae },
    fog: [0xbfc7b0, 0x9aa48f, 0x8b5cf6],
    ember: [0xd6cfae, 0xfef3c7, 0x9aa48f],
    pattern: 'cobble',
    emblemKind: 'skull',
    decor: 'bones',
    decorAccent: 0xd6cfae,
  },
  {
    // III. Мёртвый улей — соты, смола и больная зелень.
    floor: [0x1c2418, 0x202a1a, 0x182014, 0x232f1d],
    mortar: 0x0a0f08,
    bevelLight: 0x3f5232,
    bevelDark: 0x060a05,
    wall: 0x161d12,
    wallAlt: 0x11160e,
    accent: 0x6b8f3a,
    emblem: 0x9ccc65,
    crackCore: 0x65a30d,
    crackGlow: 0x4d7c0f,
    torch: { outer: 0x84cc16, mid: 0xd9f99d, core: 0xf7fee7, glow: 0x65a30d },
    fog: [0x6b8f3a, 0x4d7c0f, 0xa3e635],
    ember: [0xa3e635, 0x65a30d, 0x4d7c0f],
    pattern: 'honeycomb',
    emblemKind: 'hex',
    decor: 'hive',
    decorAccent: 0x9ccc65,
  },
  {
    // IV. Затонувшая цитадель — вода, тина и бирюзовый свет.
    floor: [0x142430, 0x172a38, 0x11202b, 0x1a3040],
    mortar: 0x050d13,
    bevelLight: 0x2f5a70,
    bevelDark: 0x03090e,
    wall: 0x0f1c26,
    wallAlt: 0x0b151d,
    accent: 0x0e7490,
    emblem: 0x67e8f9,
    crackCore: 0x0ea5e9,
    crackGlow: 0x0284c7,
    torch: { outer: 0x22d3ee, mid: 0xa5f3fc, core: 0xecfeff, glow: 0x0ea5e9 },
    fog: [0x38bdf8, 0x0ea5e9, 0x2dd4bf],
    ember: [0x67e8f9, 0x22d3ee, 0x0e7490],
    pattern: 'ripple',
    emblemKind: 'wave',
    decor: 'kelp',
    decorAccent: 0x2dd4bf,
  },
  {
    // V. Пепельный престол — уголь, зола и тлеющие искры.
    floor: [0x241d1a, 0x2a211c, 0x1e1815, 0x2f241d],
    mortar: 0x0d0806,
    bevelLight: 0x4a3327,
    bevelDark: 0x080403,
    wall: 0x1c1512,
    wallAlt: 0x16100d,
    accent: 0x9a3412,
    emblem: 0xf97316,
    crackCore: 0xea580c,
    crackGlow: 0xc2410c,
    torch: { outer: 0xfb923c, mid: 0xfde68a, core: 0xfff7ed, glow: 0xf97316 },
    fog: [0xf97316, 0x9a3412, 0x7c2d12],
    ember: [0xf97316, 0xfbbf24, 0x7c2d12, 0xfdba74],
    pattern: 'ash',
    emblemKind: 'ember',
    decor: 'ash',
    decorAccent: 0xfb923c,
  },
  {
    // VI. Стеклянные шахты — грани, осколки и звон.
    floor: [0x1b1f2e, 0x20253a, 0x171b27, 0x242b42],
    mortar: 0x080a12,
    bevelLight: 0x3b4a6b,
    bevelDark: 0x04060b,
    wall: 0x131724,
    wallAlt: 0x0e111b,
    accent: 0x38bdf8,
    emblem: 0xa5f3fc,
    crackCore: 0x38bdf8,
    crackGlow: 0x0ea5e9,
    torch: { outer: 0x38bdf8, mid: 0xa5f3fc, core: 0xf0f9ff, glow: 0x0ea5e9 },
    fog: [0x38bdf8, 0x818cf8, 0xa5f3fc],
    ember: [0xa5f3fc, 0x38bdf8, 0x818cf8],
    pattern: 'facet',
    emblemKind: 'prism',
    decor: 'shards',
    decorAccent: 0xa5f3fc,
  },
  {
    // VII. Забытая библиотека — дерево, пыль и золото переплётов.
    floor: [0x2a231a, 0x30281e, 0x241e16, 0x352c21],
    mortar: 0x0f0b07,
    bevelLight: 0x5a4a32,
    bevelDark: 0x0a0704,
    wall: 0x1f1912,
    wallAlt: 0x18130e,
    accent: 0xb08a4a,
    emblem: 0xd6b45a,
    crackCore: 0x8b5cf6,
    crackGlow: 0x6d28d9,
    torch: { outer: 0xfbbf24, mid: 0xfde68a, core: 0xfffbeb, glow: 0xd6b45a },
    fog: [0xd6b45a, 0x8b7355, 0x6d28d9],
    ember: [0xfbbf24, 0xd6b45a, 0x8b7355],
    pattern: 'planks',
    emblemKind: 'tome',
    decor: 'books',
    decorAccent: 0xd6b45a,
  },
  {
    // VIII. Кузни без огня — железо, ржавчина и остывшие угли.
    floor: [0x1e2024, 0x23262b, 0x191b1f, 0x272a30],
    mortar: 0x090a0c,
    bevelLight: 0x444b55,
    bevelDark: 0x040507,
    wall: 0x17191d,
    wallAlt: 0x111316,
    accent: 0x9a3412,
    emblem: 0xb45309,
    crackCore: 0xea580c,
    crackGlow: 0x9a3412,
    torch: { outer: 0xfb923c, mid: 0xfbbf24, core: 0xfef3c7, glow: 0xea580c },
    fog: [0x9a3412, 0x57534e, 0xfb923c],
    ember: [0xfb923c, 0x9a3412, 0x57534e],
    pattern: 'grate',
    emblemKind: 'anvil',
    decor: 'forge',
    decorAccent: 0xfb923c,
  },
  {
    // IX. Мёрзлые глубины — лёд, иней и бледное сияние.
    floor: [0x1a2733, 0x1e2d3b, 0x16212b, 0x223343],
    mortar: 0x071016,
    bevelLight: 0x4a6f88,
    bevelDark: 0x03080c,
    wall: 0x121d26,
    wallAlt: 0x0e161d,
    accent: 0x7dd3fc,
    emblem: 0xe0f2fe,
    crackCore: 0x38bdf8,
    crackGlow: 0x0284c7,
    torch: { outer: 0x7dd3fc, mid: 0xe0f2fe, core: 0xffffff, glow: 0x38bdf8 },
    fog: [0xbae6fd, 0x38bdf8, 0xe0f2fe],
    ember: [0xe0f2fe, 0x7dd3fc, 0xbae6fd],
    pattern: 'frost',
    emblemKind: 'snow',
    decor: 'frost',
    decorAccent: 0xe0f2fe,
  },
  {
    // X. Сердце крипты — плоть, вены и багровый пульс.
    floor: [0x2a161a, 0x30191e, 0x241216, 0x361c21],
    mortar: 0x100508,
    bevelLight: 0x5c2a32,
    bevelDark: 0x0a0304,
    wall: 0x221116,
    wallAlt: 0x1b0d11,
    accent: 0xbe123c,
    emblem: 0xf43f5e,
    crackCore: 0xf43f5e,
    crackGlow: 0xbe123c,
    torch: { outer: 0xf43f5e, mid: 0xfda4af, core: 0xfff1f2, glow: 0xbe123c },
    fog: [0xf43f5e, 0x9f1239, 0xfb7185],
    ember: [0xf43f5e, 0xfb7185, 0x9f1239],
    pattern: 'veins',
    emblemKind: 'heart',
    decor: 'veins',
    decorAccent: 0xfb7185,
  },
];

/** Индекс темы с защитой от выхода за границы списка. */
function getMapIndex(levelIndex: number): number {
  return Math.min(Math.max(0, Math.floor(levelIndex)), MAP_THEMES.length - 1);
}

export function getMapTheme(levelIndex: number): MapTheme {
  return MAP_THEMES[getMapIndex(levelIndex)];
}

export function drawCryptEnvironment(scene: Phaser.Scene, levelIndex = 0): WorldEnvironment {
  const { WIDTH, HEIGHT } = GAME_CONFIG.WORLD;
  const theme = getMapTheme(levelIndex);
  const roots: Phaser.GameObjects.GameObject[] = [];

  const bg = scene.add.graphics().setDepth(0);
  roots.push(bg);
  bg.fillStyle(UI_COLORS.void, 1);
  bg.fillRect(0, 0, WIDTH, HEIGHT);

  const cracks: WorldCrack[] = [
    { x: 28, y: HEIGHT * 0.17 },
    { x: 28, y: HEIGHT * 0.5 },
    { x: 28, y: HEIGHT * 0.83 },
    { x: WIDTH - 28, y: HEIGHT * 0.17 },
    { x: WIDTH - 28, y: HEIGHT * 0.5 },
    { x: WIDTH - 28, y: HEIGHT * 0.83 },
    { x: WIDTH * 0.29, y: 28 },
    { x: WIDTH * 0.71, y: 28 },
    { x: WIDTH * 0.29, y: HEIGHT - 28 },
    { x: WIDTH * 0.71, y: HEIGHT - 28 },
  ];

  drawFloor(bg, WIDTH, HEIGHT, theme);
  drawFloorWear(bg, WIDTH, HEIGHT, theme);
  drawWalls(bg, WIDTH, HEIGHT, theme);
  drawWallDetails(bg, WIDTH, HEIGHT, theme);
  drawEmblem(bg, WIDTH / 2, HEIGHT / 2, theme);
  drawDecor(bg, WIDTH, HEIGHT, theme);
  drawCrackPits(bg, cracks, theme);

  roots.push(...createCrackGlows(scene, cracks, theme));

  const torches = createWallTorches(scene, WIDTH, HEIGHT, theme, roots);
  roots.push(...createTorchLightPools(scene, torches, theme));
  roots.push(...createSwayingChains(scene, WIDTH, theme));

  const fog = createFog(scene, WIDTH, HEIGHT, theme);
  // Туман разнесён на два слоя: дальний движется еле заметно, ближний —
  // чуть сильнее. Вместе с передней пылью это даёт ощущение глубины.
  const farFog = scene.add.container(0, 0).setDepth(2);
  farFog.add(fog[1]);
  const nearFog = scene.add.container(0, 0).setDepth(2);
  nearFog.add([fog[0], fog[2]]);
  roots.push(farFog, nearFog);

  const foregroundDust = createForegroundDust(
    scene,
    WIDTH,
    HEIGHT,
    theme.ember[0] ?? theme.torch.core
  );
  roots.push(foregroundDust);

  const embers = scene.add.container(0, 0).setDepth(3);
  spawnEmbers(scene, embers, WIDTH, HEIGHT, 26, theme.ember);
  roots.push(embers);

  roots.push(createVignette(scene, WIDTH, HEIGHT, UI_COLORS.void, 0.55).setDepth(19));

  return {
    cracks,
    torches,
    levelIndex: getMapIndex(levelIndex),
    parallax: [
      { container: farFog, factor: 0.02 },
      { container: nearFog, factor: 0.05 },
      // Пыль летит навстречу: знак минус даёт противофазу.
      { container: foregroundDust, factor: -0.035 },
    ],
    destroy: () => {
      for (const root of roots) {
        killTweensDeep(scene, root);
        root.destroy();
      }
    },
  };
}

/** Гасит твины у всего дерева объектов, чтобы не осталось «призраков». */
function killTweensDeep(scene: Phaser.Scene, obj: Phaser.GameObjects.GameObject): void {
  scene.tweens.killTweensOf(obj);
  if (obj instanceof Phaser.GameObjects.Container) {
    for (const child of obj.list) {
      killTweensDeep(scene, child);
    }
  }
}

// ----------------------------------------------------------------------------
// ПОЛ
// ----------------------------------------------------------------------------

function drawFloor(
  g: Phaser.GameObjects.Graphics,
  width: number,
  height: number,
  theme: MapTheme
): void {
  g.fillStyle(theme.mortar, 1);
  g.fillRect(WALL, WALL, width - WALL * 2, height - WALL * 2);

  const cols = Math.ceil((width - WALL * 2) / TILE);
  const rows = Math.ceil((height - WALL * 2) / TILE);
  let index = 0;

  for (let row = 0; row < rows; row++) {
    for (let col = 0; col < cols; col++) {
      const x = WALL + col * TILE;
      const y = WALL + row * TILE;
      const w = Math.min(TILE, width - WALL - x);
      const h = Math.min(TILE, height - WALL - y);
      if (w <= 0 || h <= 0) continue;

      const color = theme.floor[(col * 5 + row * 3) % theme.floor.length];
      g.fillStyle(color, 1);
      g.fillRect(x + 2, y + 2, w - 4, h - 4);

      // Фаска: свет сверху-слева, тень снизу-справа.
      g.lineStyle(1, theme.bevelLight, 0.3);
      g.lineBetween(x + 3, y + 3, x + w - 3, y + 3);
      g.lineBetween(x + 3, y + 3, x + 3, y + h - 3);
      g.lineStyle(1, theme.bevelDark, 0.5);
      g.lineBetween(x + 3, y + h - 3, x + w - 3, y + h - 3);
      g.lineBetween(x + w - 3, y + 3, x + w - 3, y + h - 3);

      drawTileDetail(g, x, y, w, h, index, row, theme);
      index++;
    }
  }

  // Мягкая тень от стен на полу: несколько рамок с убывающей прозрачностью.
  for (let i = 0; i < 5; i++) {
    const inset = WALL + i * 7;
    g.lineStyle(7, 0x000000, 0.16 - i * 0.028);
    g.strokeRect(inset, inset, width - inset * 2, height - inset * 2);
  }
}

/** Потёртости пола: сколы у стен и тематические пятна по краям арены. */
function drawFloorWear(
  g: Phaser.GameObjects.Graphics,
  width: number,
  height: number,
  theme: MapTheme
): void {
  const margin = WALL + 14;

  // Мелкие сколы и выбоины вдоль стен: пол не выглядит «налитым».
  for (let i = 0; i < 26; i++) {
    const side = i % 4;
    const alongX = ((i * 97) % Math.max(1, width - margin * 2)) + margin;
    const alongY = ((i * 97) % Math.max(1, height - margin * 2)) + margin;
    const offset = 5 + ((i * 13) % 13);
    let x = alongX;
    let y = margin + offset;
    let w = 9 + (i % 5) * 3;
    let h = 4;

    if (side === 1) {
      y = height - margin - offset;
    } else if (side === 2) {
      x = margin + offset;
      y = alongY;
      w = 4;
      h = 9 + (i % 4) * 3;
    } else if (side === 3) {
      x = width - margin - offset;
      y = alongY;
      w = 4;
      h = 9 + (i % 4) * 3;
    }

    g.fillStyle(theme.bevelDark, 0.26);
    g.fillEllipse(x, y, w, h);
  }

  // Пятна у краёв: мох, вода, пепел, иней или жилы — по теме локации.
  const spots = [
    { x: 0.1, y: 0.22 },
    { x: 0.9, y: 0.22 },
    { x: 0.1, y: 0.5 },
    { x: 0.9, y: 0.5 },
    { x: 0.1, y: 0.78 },
    { x: 0.9, y: 0.78 },
  ] as const;

  for (const spot of spots) {
    drawFloorStain(g, width * spot.x, height * spot.y, theme);
  }

  // Длинные трещины, уходящие от краёв к центру, но не заходящие в бой.
  for (const [x1, y1, x2, y2] of [
    [0.2, 0.32, 0.31, 0.42],
    [0.8, 0.32, 0.69, 0.42],
    [0.2, 0.68, 0.31, 0.58],
    [0.8, 0.68, 0.69, 0.58],
  ] as const) {
    const ax = width * x1;
    const ay = height * y1;
    const bx = width * x2;
    const by = height * y2;
    const mx = (ax + bx) / 2 + 6;
    const my = (ay + by) / 2 - 5;

    g.lineStyle(1.5, theme.bevelDark, 0.35);
    g.beginPath();
    g.moveTo(ax, ay);
    g.lineTo(mx, my);
    g.lineTo(bx, by);
    g.strokePath();
    g.lineStyle(1, theme.bevelLight, 0.12);
    g.lineBetween(ax, ay, mx, my);
  }

  // Россыпь мелких камней у трещин.
  for (const [fx, fy] of [
    [0.26, 0.34],
    [0.74, 0.66],
  ] as const) {
    const cx = width * fx;
    const cy = height * fy;

    for (let k = 0; k < 4; k++) {
      const dx = (k - 1.5) * 9;
      const dy = (k % 2) * 5 - 2;
      g.fillStyle(theme.bevelLight, 0.16);
      g.fillRect(cx + dx, cy + dy, 7, 5);
      g.lineStyle(1, theme.bevelDark, 0.5);
      g.strokeRect(cx + dx, cy + dy, 7, 5);
    }
  }
}

/** Одно тематическое пятно на полу. Держим низкую альфу, чтобы не мешать бою. */
function drawFloorStain(
  g: Phaser.GameObjects.Graphics,
  x: number,
  y: number,
  theme: MapTheme
): void {
  g.fillStyle(theme.decorAccent, 0.05);
  g.fillEllipse(x, y, 86, 24);

  switch (theme.decor) {
    case 'kelp': {
      g.fillStyle(theme.crackGlow, 0.06);
      g.fillEllipse(x, y, 58, 15);
      g.lineStyle(1, theme.decorAccent, 0.14);
      for (let i = 0; i < 3; i++) {
        const bx = x - 18 + i * 16;
        g.beginPath();
        g.moveTo(bx, y + 6);
        g.lineTo(bx + 5, y);
        g.lineTo(bx + 2, y - 6);
        g.strokePath();
      }
      return;
    }
    case 'frost': {
      g.lineStyle(1, theme.decorAccent, 0.16);
      for (let i = 0; i < 4; i++) {
        const angle = (Math.PI / 4) * i + 0.3;
        g.lineBetween(
          x + Math.cos(angle) * 6,
          y + Math.sin(angle) * 3,
          x + Math.cos(angle) * 26,
          y + Math.sin(angle) * 12
        );
      }
      return;
    }
    case 'veins': {
      g.lineStyle(1.5, theme.decorAccent, 0.14);
      g.beginPath();
      g.moveTo(x - 26, y + 4);
      g.lineTo(x - 8, y);
      g.lineTo(x + 8, y + 5);
      g.lineTo(x + 26, y - 2);
      g.moveTo(x - 8, y);
      g.lineTo(x - 2, y - 8);
      g.strokePath();
      return;
    }
    case 'bones': {
      g.lineStyle(2, theme.decorAccent, 0.18);
      g.lineBetween(x - 20, y + 3, x - 2, y - 2);
      g.lineBetween(x + 4, y + 5, x + 20, y + 1);
      g.fillStyle(theme.decorAccent, 0.18);
      g.fillCircle(x - 22, y + 3, 2.4);
      g.fillCircle(x - 1, y - 2, 2.4);
      return;
    }
    case 'ash': {
      g.fillStyle(0x3f3f46, 0.14);
      g.fillEllipse(x, y + 2, 66, 18);
      g.fillStyle(theme.decorAccent, 0.14);
      for (let i = 0; i < 5; i++) {
        g.fillCircle(x - 24 + i * 12, y + ((i * 7) % 9) - 4, 1.4);
      }
      return;
    }
    default: {
      g.fillStyle(theme.decorAccent, 0.12);
      for (let i = 0; i < 5; i++) {
        g.fillCircle(x - 26 + i * 13, y + ((i * 5) % 11) - 5, 1.6);
      }
    }
  }
}

/** Узор плиты: у каждой локации свой, но всегда приглушённый. */
function drawTileDetail(
  g: Phaser.GameObjects.Graphics,
  x: number,
  y: number,
  w: number,
  h: number,
  index: number,
  row: number,
  theme: MapTheme
): void {
  const seed = index * 31 + row * 17;

  switch (theme.pattern) {
    case 'flagstone': {
      if ((index + row) % 7 !== 0 || w <= 40 || h <= 40) return;
      const sx = x + 16 + ((index * 13) % 40);
      const sy = y + 18 + ((index * 29) % 40);
      g.lineStyle(1, 0x04070d, 0.55);
      g.beginPath();
      g.moveTo(sx, sy);
      g.lineTo(sx + 18, sy + 9);
      g.lineTo(sx + 30, sy + 4);
      g.strokePath();
      return;
    }
    case 'cobble': {
      if (seed % 3 !== 0) return;
      const sx = x + 20 + (seed % 44);
      const sy = y + 24 + ((seed * 3) % 40);
      g.lineStyle(1.5, theme.decorAccent, 0.16);
      g.lineBetween(sx - 10, sy, sx + 10, sy - 4);
      g.fillStyle(theme.decorAccent, 0.14);
      g.fillCircle(sx - 10, sy, 2);
      g.fillCircle(sx + 10, sy - 4, 2);
      return;
    }
    case 'honeycomb': {
      if (seed % 2 !== 0) return;
      const cx = x + w / 2;
      const cy = y + h / 2;
      g.lineStyle(1, theme.bevelLight, 0.16);
      g.strokePoints(polygonPoints(cx, cy, 17, 6, Math.PI / 6), true);
      g.lineStyle(1, theme.decorAccent, 0.08);
      g.strokePoints(polygonPoints(cx, cy, 9, 6, Math.PI / 6), true);
      return;
    }
    case 'ripple': {
      g.lineStyle(1, theme.bevelLight, 0.14);
      for (let line = 0; line < 2; line++) {
        const baseY = y + 28 + line * 36;
        g.beginPath();
        g.moveTo(x + 4, baseY);
        for (let px = 8; px <= w - 8; px += 8) {
          g.lineTo(x + 4 + px, baseY + Math.sin((px + seed) * 0.12) * 3);
        }
        g.strokePath();
      }
      return;
    }
    case 'ash': {
      g.fillStyle(theme.decorAccent, 0.12);
      for (let k = 0; k < 4; k++) {
        const sx = x + 8 + ((seed * 7 + k * 23) % Math.max(1, w - 16));
        const sy = y + 8 + ((seed * 11 + k * 31) % Math.max(1, h - 16));
        g.fillRect(sx, sy, 2, 2);
      }
      return;
    }
    case 'facet': {
      g.lineStyle(1, theme.bevelLight, 0.16);
      g.lineBetween(x + 6, y + h - 6, x + w - 6, y + 6);
      if (seed % 2 === 0) {
        g.fillStyle(theme.bevelLight, 0.04);
        g.fillTriangle(x + 8, y + h - 8, x + w - 8, y + 8, x + w - 8, y + h - 8);
      }
      return;
    }
    case 'planks': {
      g.lineStyle(1, theme.bevelDark, 0.6);
      for (let k = 1; k <= 3; k++) {
        const py = y + (h / 4) * k;
        g.lineBetween(x + 2, py, x + w - 2, py);
      }
      g.lineStyle(1, theme.bevelLight, 0.08);
      const grainX = x + 12 + (seed % Math.max(1, w - 24));
      g.lineBetween(grainX, y + 10, grainX + 14, y + h - 10);
      return;
    }
    case 'grate': {
      g.lineStyle(1, theme.bevelDark, 0.55);
      for (let px = 24; px < w; px += 24) {
        g.lineBetween(x + px, y + 3, x + px, y + h - 3);
      }
      for (let py = 24; py < h; py += 24) {
        g.lineBetween(x + 3, y + py, x + w - 3, y + py);
      }
      return;
    }
    case 'frost': {
      if (seed % 2 !== 0) return;
      const cx = x + w / 2;
      const cy = y + h / 2;
      g.lineStyle(1, theme.decorAccent, 0.14);
      for (let k = 0; k < 3; k++) {
        const angle = (Math.PI / 3) * k + seed * 0.05;
        g.lineBetween(
          cx + Math.cos(angle) * 6,
          cy + Math.sin(angle) * 6,
          cx + Math.cos(angle) * 22,
          cy + Math.sin(angle) * 22
        );
      }
      return;
    }
    case 'veins': {
      if (seed % 2 !== 0) return;
      const sx = x + 14 + (seed % Math.max(1, w - 28));
      const sy = y + 14 + ((seed * 5) % Math.max(1, h - 28));
      g.lineStyle(1.5, theme.decorAccent, 0.12);
      g.beginPath();
      g.moveTo(sx, sy);
      g.lineTo(sx + 12, sy + 8);
      g.lineTo(sx + 8, sy + 20);
      g.moveTo(sx + 12, sy + 8);
      g.lineTo(sx + 24, sy + 12);
      g.strokePath();
      return;
    }
  }
}

// ----------------------------------------------------------------------------
// СТЕНЫ
// ----------------------------------------------------------------------------

function drawWalls(
  g: Phaser.GameObjects.Graphics,
  width: number,
  height: number,
  theme: MapTheme
): void {
  g.fillStyle(theme.wallAlt, 1);
  g.fillRect(0, 0, width, WALL);
  g.fillRect(0, height - WALL, width, WALL);
  g.fillRect(0, WALL, WALL, height - WALL * 2);
  g.fillRect(width - WALL, WALL, WALL, height - WALL * 2);

  // Кладка: ряды камня со сдвигом, как у настоящей стены.
  const blockW = 92;
  const blockH = 22;
  const rows = Math.ceil(WALL / blockH);

  for (let row = 0; row < rows; row++) {
    const by = row * blockH;
    const bh = Math.min(blockH, WALL - by);
    if (bh <= 0) continue;

    const offset = row % 2 === 0 ? 0 : blockW / 2;
    for (let x = -blockW; x < width + blockW; x += blockW) {
      const bx = x + offset;
      const isAlt = (Math.round(bx / blockW) + row) % 2 === 0;
      g.fillStyle(isAlt ? theme.wall : theme.wallAlt, 1);

      g.fillRect(bx + 2, by + 2, blockW - 4, bh - 4);
      g.fillRect(bx + 2, height - WALL + by + 2, blockW - 4, bh - 4);

      g.fillStyle(theme.bevelLight, 0.16);
      g.fillRect(bx + 2, by + 2, blockW - 4, 2);
      g.fillRect(bx + 2, height - WALL + by + 2, blockW - 4, 2);
    }
  }

  // Боковые стены: те же камни, повёрнутые вертикально.
  for (let col = 0; col < rows; col++) {
    const bx = col * blockH;
    const bw = Math.min(blockH, WALL - bx);
    if (bw <= 0) continue;

    const offset = col % 2 === 0 ? 0 : blockW / 2;
    for (let y = -blockW; y < height + blockW; y += blockW) {
      const by = y + offset;
      const isAlt = (Math.round(by / blockW) + col) % 2 === 0;
      g.fillStyle(isAlt ? theme.wall : theme.wallAlt, 1);

      g.fillRect(bx + 2, by + 2, bw - 4, blockW - 4);
      g.fillRect(width - WALL + bx + 2, by + 2, bw - 4, blockW - 4);

      g.fillStyle(theme.bevelLight, 0.14);
      g.fillRect(bx + 2, by + 2, 2, blockW - 4);
      g.fillRect(width - WALL + bx + 2, by + 2, 2, blockW - 4);
    }
  }

  // Внутренняя кромка стены — светлая линия, отделяющая пол.
  g.lineStyle(2, theme.bevelLight, 0.5);
  g.strokeRect(WALL - 1, WALL - 1, width - WALL * 2 + 2, height - WALL * 2 + 2);
  g.lineStyle(1, theme.accent, 0.18);
  g.strokeRect(WALL + 4, WALL + 4, width - WALL * 2 - 8, height - WALL * 2 - 8);
}

/** Архитектурные детали стен: пилястры, ниши, контрфорсы и потёртости. */
function drawWallDetails(
  g: Phaser.GameObjects.Graphics,
  width: number,
  height: number,
  theme: MapTheme
): void {
  // Пилястры по углам: визуальные опоры свода.
  const pilaster = 30;
  const corners = [
    { x: 0, y: 0 },
    { x: width - pilaster, y: 0 },
    { x: 0, y: height - pilaster },
    { x: width - pilaster, y: height - pilaster },
  ];

  for (const corner of corners) {
    g.fillStyle(theme.wall, 1);
    g.fillRect(corner.x, corner.y, pilaster, pilaster);
    g.fillStyle(theme.bevelLight, 0.14);
    g.fillRect(corner.x + 3, corner.y + 3, pilaster - 6, 3);
    g.fillStyle(theme.bevelDark, 0.45);
    g.fillRect(corner.x + pilaster - 4, corner.y + 3, 3, pilaster - 6);
    g.lineStyle(1, theme.accent, 0.18);
    g.strokeRect(corner.x + 2, corner.y + 2, pilaster - 4, pilaster - 4);
  }

  // Ниши в верхней стене: тёмные углубления с аркой и короткой цепью.
  for (const fx of [0.2, 0.5, 0.8]) {
    const cx = width * fx;
    const nw = 58;
    const nh = 30;
    const nx = cx - nw / 2;
    const ny = 8;

    g.fillStyle(0x02040a, 0.9);
    g.fillRect(nx, ny, nw, nh);
    g.lineStyle(1, theme.accent, 0.22);
    g.strokeRect(nx, ny, nw, nh);
    g.beginPath();
    g.arc(cx, ny + 7, nw / 2 - 5, Math.PI, 0, false);
    g.strokePath();

    g.lineStyle(1, theme.bevelLight, 0.18);
    for (let link = 0; link < 3; link++) {
      g.strokeEllipse(cx, ny + 13 + link * 5, 3, 5);
    }
  }

  // Контрфорсы в нижней стене: ритм опор по периметру.
  for (let x = 180; x < width - 120; x += 280) {
    g.fillStyle(theme.wall, 1);
    g.fillRect(x, height - WALL + 6, 44, WALL - 12);
    g.fillStyle(theme.bevelLight, 0.12);
    g.fillRect(x + 3, height - WALL + 8, 38, 3);
    g.lineStyle(1, theme.accent, 0.16);
    g.strokeRect(x + 1, height - WALL + 5, 42, WALL - 10);
  }

  // Трещины на кладке и мох у внутренней кромки.
  for (const [cx, cy, length] of [
    [width * 0.28, 18, 14],
    [width * 0.72, 26, 11],
    [width * 0.46, height - 30, 13],
    [width * 0.62, height - 18, 10],
  ] as const) {
    g.lineStyle(1, theme.bevelDark, 0.55);
    g.beginPath();
    g.moveTo(cx, cy);
    g.lineTo(cx + length * 0.45, cy + length * 0.3);
    g.lineTo(cx + length, cy + length * 0.12);
    g.strokePath();
  }

  g.fillStyle(theme.decorAccent, 0.06);
  for (let x = 70; x < width; x += 150) {
    g.fillEllipse(x, WALL + 2, 42, 6);
    g.fillEllipse(x + 32, height - WALL - 2, 36, 5);
  }
}

// ----------------------------------------------------------------------------
// ЭМБЛЕМА В ЦЕНТРЕ
// ----------------------------------------------------------------------------

function drawEmblem(
  g: Phaser.GameObjects.Graphics,
  cx: number,
  cy: number,
  theme: MapTheme
): void {
  g.fillStyle(0x0a1019, 0.35);
  g.fillCircle(cx, cy, 136);

  g.lineStyle(2, theme.accent, 0.3);
  g.strokeCircle(cx, cy, 124);
  g.lineStyle(1, theme.accent, 0.2);
  g.strokeCircle(cx, cy, 104);
  g.lineStyle(1, theme.accent, 0.12);
  g.strokeCircle(cx, cy, 64);

  // Насечки по внешнему кольцу.
  const ticks = 24;
  for (let i = 0; i < ticks; i++) {
    const angle = (Math.PI * 2 * i) / ticks;
    const long = i % 4 === 0;
    const inner = long ? 104 : 111;
    g.lineStyle(long ? 2 : 1, theme.accent, long ? 0.36 : 0.2);
    g.lineBetween(
      cx + Math.cos(angle) * inner,
      cy + Math.sin(angle) * inner,
      cx + Math.cos(angle) * 119,
      cy + Math.sin(angle) * 119
    );
  }

  drawEmblemGlyph(g, cx, cy, theme);
}

function drawEmblemGlyph(
  g: Phaser.GameObjects.Graphics,
  cx: number,
  cy: number,
  theme: MapTheme
): void {
  const color = theme.emblem;

  switch (theme.emblemKind) {
    case 'rune': {
      for (let i = 0; i < 8; i++) {
        const angle = (Math.PI * 2 * i) / 8 + Math.PI / 8;
        g.lineStyle(1, theme.accent, 0.1);
        g.lineBetween(
          cx + Math.cos(angle) * 70,
          cy + Math.sin(angle) * 70,
          cx + Math.cos(angle) * 98,
          cy + Math.sin(angle) * 98
        );
      }
      const diamond = [
        point(cx, cy - 42),
        point(cx + 42, cy),
        point(cx, cy + 42),
        point(cx - 42, cy),
      ];
      g.lineStyle(1, theme.accent, 0.2);
      g.strokePoints(diamond, true);
      return;
    }
    case 'skull': {
      g.fillStyle(0x05070c, 0.6);
      g.fillCircle(cx, cy - 2, 24);
      g.lineStyle(2, color, 0.24);
      g.strokeCircle(cx, cy - 2, 26);
      g.fillStyle(color, 0.2);
      g.fillCircle(cx - 9, cy - 7, 6);
      g.fillCircle(cx + 9, cy - 7, 6);
      g.fillRect(cx - 11, cy + 14, 22, 7);
      for (let i = 0; i < 4; i++) {
        g.fillRect(cx - 9 + i * 6, cy + 21, 2, 6);
      }
      return;
    }
    case 'hex': {
      for (const radius of [48, 32, 18]) {
        g.lineStyle(1, color, radius === 48 ? 0.24 : 0.16);
        g.strokePoints(polygonPoints(cx, cy, radius, 6, Math.PI / 6), true);
      }
      for (let i = 0; i < 6; i++) {
        const angle = (Math.PI / 3) * i;
        g.lineStyle(1, color, 0.1);
        g.lineBetween(
          cx + Math.cos(angle) * 18,
          cy + Math.sin(angle) * 18,
          cx + Math.cos(angle) * 48,
          cy + Math.sin(angle) * 48
        );
      }
      return;
    }
    case 'wave': {
      for (const radius of [58, 42, 26]) {
        g.lineStyle(1.5, color, 0.2);
        g.beginPath();
        for (let i = 0; i <= 48; i++) {
          const angle = (Math.PI * 2 * i) / 48;
          const r = radius + Math.sin(angle * 6) * 3.5;
          const px = cx + Math.cos(angle) * r;
          const py = cy + Math.sin(angle) * r;
          if (i === 0) g.moveTo(px, py);
          else g.lineTo(px, py);
        }
        g.closePath();
        g.strokePath();
      }
      g.fillStyle(color, 0.14);
      g.fillCircle(cx, cy, 6);
      return;
    }
    case 'ember': {
      g.lineStyle(2, color, 0.22);
      g.strokeCircle(cx, cy, 34);
      for (let i = 0; i < 8; i++) {
        const angle = (Math.PI * 2 * i) / 8 + 0.2;
        g.lineStyle(1.5, color, 0.16);
        g.lineBetween(
          cx + Math.cos(angle) * 34,
          cy + Math.sin(angle) * 34,
          cx + Math.cos(angle) * (46 + (i % 3) * 4),
          cy + Math.sin(angle) * (46 + (i % 3) * 4)
        );
      }
      g.fillStyle(color, 0.2);
      g.fillCircle(cx, cy, 10);
      g.fillCircle(cx - 20, cy + 8, 2.5);
      g.fillCircle(cx + 18, cy - 12, 2);
      return;
    }
    case 'prism': {
      const outer = [
        point(cx, cy - 52),
        point(cx + 40, cy),
        point(cx, cy + 52),
        point(cx - 40, cy),
      ];
      const inner = [
        point(cx, cy - 26),
        point(cx + 20, cy),
        point(cx, cy + 26),
        point(cx - 20, cy),
      ];
      g.lineStyle(1, color, 0.24);
      g.strokePoints(outer, true);
      g.lineStyle(1, color, 0.16);
      g.strokePoints(inner, true);
      g.lineBetween(cx, cy - 52, cx, cy - 26);
      g.lineBetween(cx + 40, cy, cx + 20, cy);
      g.lineBetween(cx, cy + 52, cx, cy + 26);
      g.lineBetween(cx - 40, cy, cx - 20, cy);
      return;
    }
    case 'tome': {
      const left = [
        point(cx - 46, cy - 22),
        point(cx - 6, cy - 14),
        point(cx - 6, cy + 30),
        point(cx - 46, cy + 22),
      ];
      const right = [
        point(cx + 46, cy - 22),
        point(cx + 6, cy - 14),
        point(cx + 6, cy + 30),
        point(cx + 46, cy + 22),
      ];
      g.fillStyle(color, 0.08);
      g.fillPoints(left, true);
      g.fillPoints(right, true);
      g.lineStyle(1, color, 0.26);
      g.strokePoints(left, true);
      g.strokePoints(right, true);
      g.lineBetween(cx, cy - 14, cx, cy + 30);
      for (let i = 0; i < 3; i++) {
        g.lineStyle(1, color, 0.1);
        g.lineBetween(cx - 38, cy - 8 + i * 10, cx - 12, cy - 4 + i * 10);
        g.lineBetween(cx + 12, cy - 4 + i * 10, cx + 38, cy - 8 + i * 10);
      }
      return;
    }
    case 'anvil': {
      const anvil = [
        point(cx - 40, cy - 18),
        point(cx + 22, cy - 18),
        point(cx + 30, cy - 10),
        point(cx + 16, cy + 2),
        point(cx + 10, cy + 2),
        point(cx + 14, cy + 20),
        point(cx - 24, cy + 20),
        point(cx - 20, cy + 2),
        point(cx - 36, cy + 2),
      ];
      g.fillStyle(color, 0.1);
      g.fillPoints(anvil, true);
      g.lineStyle(1.5, color, 0.24);
      g.strokePoints(anvil, true);
      g.lineStyle(1, color, 0.14);
      g.lineBetween(cx - 24, cy + 20, cx + 14, cy + 20);
      return;
    }
    case 'snow': {
      for (let i = 0; i < 6; i++) {
        const angle = (Math.PI / 3) * i;
        g.lineStyle(1.5, color, 0.22);
        g.lineBetween(
          cx + Math.cos(angle) * 8,
          cy + Math.sin(angle) * 8,
          cx + Math.cos(angle) * 50,
          cy + Math.sin(angle) * 50
        );
        for (const branch of [-0.5, 0.5]) {
          const bx = cx + Math.cos(angle) * 34;
          const by = cy + Math.sin(angle) * 34;
          g.lineStyle(1, color, 0.16);
          g.lineBetween(
            bx,
            by,
            bx + Math.cos(angle + branch) * 13,
            by + Math.sin(angle + branch) * 13
          );
        }
      }
      g.fillStyle(color, 0.2);
      g.fillCircle(cx, cy, 5);
      return;
    }
    case 'heart': {
      g.fillStyle(color, 0.1);
      g.fillCircle(cx - 14, cy - 10, 18);
      g.fillCircle(cx + 14, cy - 10, 18);
      g.fillTriangle(cx - 30, cy - 2, cx + 30, cy - 2, cx, cy + 38);
      g.lineStyle(1.5, color, 0.22);
      g.beginPath();
      g.moveTo(cx - 24, cy - 12);
      g.lineTo(cx - 10, cy - 12);
      g.lineTo(cx - 2, cy + 4);
      g.lineTo(cx + 6, cy - 16);
      g.lineTo(cx + 14, cy - 12);
      g.lineTo(cx + 26, cy - 12);
      g.strokePath();
      g.fillStyle(color, 0.16);
      g.fillCircle(cx, cy + 18, 4);
      return;
    }
  }
}

// ----------------------------------------------------------------------------
// НИЗКИЙ ДЕКОР У СТЕН
// Колонны убраны: вместо них у каждой локации свои детали, которые не
// перекрывают центр и не мешают читать бой.
// ----------------------------------------------------------------------------

const DECOR_SPOTS = [
  { x: 0.17, y: 0.2 },
  { x: 0.83, y: 0.2 },
  { x: 0.17, y: 0.8 },
  { x: 0.83, y: 0.8 },
  { x: 0.3, y: 0.13 },
  { x: 0.7, y: 0.13 },
  { x: 0.3, y: 0.87 },
  { x: 0.7, y: 0.87 },
] as const;

function drawDecor(
  g: Phaser.GameObjects.Graphics,
  width: number,
  height: number,
  theme: MapTheme
): void {
  DECOR_SPOTS.forEach((spot, index) => {
    drawDecorPiece(g, width * spot.x, height * spot.y, theme, index);
  });
}

function drawDecorPiece(
  g: Phaser.GameObjects.Graphics,
  x: number,
  y: number,
  theme: MapTheme,
  variant: number
): void {
  // Общая мягкая тень под любой деталью.
  g.fillStyle(0x03060b, 0.38);
  g.fillEllipse(x, y + 9, 64, 20);

  switch (theme.decor) {
    case 'rubble': {
      const stones = [
        { dx: -18, dy: 4, w: 22, h: 12 },
        { dx: 4, dy: -2, w: 26, h: 15 },
        { dx: 18, dy: 8, w: 14, h: 9 },
      ];
      for (const stone of stones) {
        g.fillStyle(theme.bevelLight, 0.28);
        g.fillRect(x + stone.dx - stone.w / 2, y + stone.dy - stone.h / 2, stone.w, stone.h);
        g.fillStyle(theme.bevelLight, 0.42);
        g.fillRect(x + stone.dx - stone.w / 2, y + stone.dy - stone.h / 2, stone.w, 2);
        g.lineStyle(1, theme.bevelDark, 0.6);
        g.strokeRect(x + stone.dx - stone.w / 2, y + stone.dy - stone.h / 2, stone.w, stone.h);
      }
      g.fillStyle(theme.decorAccent, 0.1);
      g.fillEllipse(x, y + 12, 74, 16);
      return;
    }
    case 'bones': {
      g.lineStyle(3, theme.decorAccent, 0.3);
      g.lineBetween(x - 22, y + 2, x + 4, y - 5);
      g.lineBetween(x - 16, y + 12, x + 12, y + 4);
      g.fillStyle(theme.decorAccent, 0.3);
      g.fillCircle(x - 22, y + 2, 3);
      g.fillCircle(x + 4, y - 5, 3);
      g.fillCircle(x - 16, y + 12, 2.6);
      g.fillCircle(x + 12, y + 4, 2.6);
      // Небольшой череп.
      g.fillStyle(theme.decorAccent, 0.28);
      g.fillCircle(x + 24, y - 4, 7);
      g.fillStyle(0x05070c, 0.75);
      g.fillCircle(x + 22, y - 5, 2);
      g.fillCircle(x + 26, y - 5, 2);
      return;
    }
    case 'hive': {
      for (let i = 0; i < 3; i++) {
        const hx = x - 12 + i * 13;
        const hy = y - 2 + (i % 2) * 8;
        g.lineStyle(1, theme.decorAccent, 0.28);
        g.strokePoints(polygonPoints(hx, hy, 10, 6, Math.PI / 6), true);
        g.fillStyle(theme.decorAccent, 0.07);
        g.fillPoints(polygonPoints(hx, hy, 10, 6, Math.PI / 6), true);
      }
      g.fillStyle(theme.crackGlow, 0.14);
      g.fillEllipse(x, y + 12, 56, 16);
      return;
    }
    case 'kelp': {
      g.fillStyle(theme.crackCore, 0.1);
      g.fillEllipse(x, y + 11, 72, 20);
      g.lineStyle(2, theme.decorAccent, 0.24);
      for (let i = 0; i < 3; i++) {
        const baseX = x - 16 + i * 14;
        g.beginPath();
        g.moveTo(baseX, y + 8);
        for (let step = 1; step <= 4; step++) {
          g.lineTo(baseX + Math.sin(step + variant + i) * 6, y + 8 - step * 8);
        }
        g.strokePath();
      }
      return;
    }
    case 'ash': {
      g.fillStyle(0x3f3f46, 0.5);
      g.fillEllipse(x, y + 4, 54, 22);
      g.lineStyle(4, 0x27272a, 0.7);
      g.lineBetween(x - 20, y + 6, x + 12, y - 2);
      g.fillStyle(theme.decorAccent, 0.35);
      g.fillCircle(x - 8, y + 2, 2);
      g.fillCircle(x + 14, y + 7, 1.6);
      g.fillCircle(x + 2, y - 4, 1.4);
      return;
    }
    case 'shards': {
      const shards = [
        { dx: -18, dy: 4, w: 14, h: 22 },
        { dx: 0, dy: -2, w: 18, h: 30 },
        { dx: 18, dy: 6, w: 12, h: 18 },
      ];
      for (const shard of shards) {
        g.fillStyle(theme.decorAccent, 0.12);
        g.fillTriangle(
          x + shard.dx,
          y + shard.dy - shard.h,
          x + shard.dx - shard.w / 2,
          y + shard.dy,
          x + shard.dx + shard.w / 2,
          y + shard.dy
        );
        g.lineStyle(1, theme.decorAccent, 0.26);
        g.strokeTriangle(
          x + shard.dx,
          y + shard.dy - shard.h,
          x + shard.dx - shard.w / 2,
          y + shard.dy,
          x + shard.dx + shard.w / 2,
          y + shard.dy
        );
      }
      return;
    }
    case 'books': {
      g.fillStyle(0x78350f, 1);
      g.fillRect(x - 24, y - 4, 30, 8);
      g.fillStyle(0x92400e, 1);
      g.fillRect(x - 20, y - 12, 26, 8);
      g.fillStyle(theme.decorAccent, 0.35);
      g.fillRect(x - 24, y - 4, 30, 2);
      g.fillRect(x - 20, y - 12, 26, 2);
      // Раскрытая книга.
      g.fillStyle(theme.decorAccent, 0.16);
      g.fillTriangle(x + 8, y - 6, x + 30, y - 10, x + 30, y + 4);
      g.fillTriangle(x + 8, y - 6, x + 8, y + 8, x + 30, y + 4);
      g.lineStyle(1, theme.decorAccent, 0.24);
      g.lineBetween(x + 8, y - 6, x + 8, y + 8);
      return;
    }
    case 'forge': {
      // Наковальня.
      g.fillStyle(0x27272a, 1);
      g.fillRect(x - 20, y - 10, 30, 8);
      g.fillTriangle(x + 10, y - 10, x + 24, y - 7, x + 10, y - 2);
      g.fillRect(x - 10, y - 2, 12, 10);
      g.fillStyle(theme.decorAccent, 0.2);
      g.fillRect(x - 20, y - 10, 30, 2);
      // Остывшие угли.
      g.fillStyle(theme.decorAccent, 0.3);
      g.fillCircle(x + 24, y + 8, 2);
      g.fillCircle(x + 30, y + 4, 1.5);
      return;
    }
    case 'frost': {
      g.fillStyle(0xbfdbfe, 0.08);
      g.fillEllipse(x, y + 9, 70, 18);
      for (let i = 0; i < 3; i++) {
        const sx = x - 16 + i * 15;
        const height = 16 + i * 5;
        g.fillStyle(theme.decorAccent, 0.16);
        g.fillTriangle(sx, y + 6 - height, sx - 7, y + 6, sx + 7, y + 6);
        g.lineStyle(1, theme.decorAccent, 0.24);
        g.strokeTriangle(sx, y + 6 - height, sx - 7, y + 6, sx + 7, y + 6);
      }
      return;
    }
    case 'veins': {
      g.lineStyle(2, theme.decorAccent, 0.2);
      g.beginPath();
      g.moveTo(x - 26, y + 8);
      g.lineTo(x - 10, y + 2);
      g.lineTo(x + 4, y + 8);
      g.lineTo(x + 18, y);
      g.moveTo(x - 10, y + 2);
      g.lineTo(x - 6, y - 10);
      g.moveTo(x + 4, y + 8);
      g.lineTo(x + 10, y + 16);
      g.strokePath();
      g.fillStyle(theme.decorAccent, 0.14);
      g.fillCircle(x - 6, y - 10, 4);
      g.fillCircle(x + 10, y + 16, 3);
      return;
    }
  }
}

// ----------------------------------------------------------------------------
// ПРОВАЛЫ-ПОРТАЛЫ
// ----------------------------------------------------------------------------

function drawCrackPits(
  g: Phaser.GameObjects.Graphics,
  cracks: WorldCrack[],
  theme: MapTheme
): void {
  for (const c of cracks) {
    g.fillStyle(0x02040a, 1);
    g.fillCircle(c.x, c.y, 17);

    g.lineStyle(2, theme.crackCore, 0.5);
    g.strokeCircle(c.x, c.y, 17);

    g.lineStyle(1, theme.crackGlow, 0.4);
    g.strokeCircle(c.x, c.y, 10);

    // Рваные края провала.
    g.lineStyle(3, 0x02040a, 1);
    g.lineBetween(c.x, c.y, c.x + 22, c.y + 15);
    g.lineBetween(c.x, c.y, c.x - 18, c.y - 20);
    g.lineBetween(c.x, c.y, c.x + 14, c.y - 19);
    g.lineBetween(c.x, c.y, c.x - 21, c.y + 12);
  }
}

/** Пульсирующее свечение поверх провалов. */
function createCrackGlows(
  scene: Phaser.Scene,
  cracks: WorldCrack[],
  theme: MapTheme
): Phaser.GameObjects.Arc[] {
  return cracks.map((c, index) => {
    const glow = scene.add.circle(c.x, c.y, 26, theme.crackGlow, 0.2).setDepth(2);
    scene.tweens.add({
      targets: glow,
      scale: 1.3,
      alpha: 0.08,
      duration: 1500 + index * 140,
      yoyo: true,
      repeat: -1,
      ease: 'Sine.easeInOut',
    });
    return glow;
  });
}

// ----------------------------------------------------------------------------
// ФАКЕЛЫ
// ----------------------------------------------------------------------------

function createWallTorches(
  scene: Phaser.Scene,
  width: number,
  height: number,
  theme: MapTheme,
  roots: Phaser.GameObjects.GameObject[]
): WorldCrack[] {
  const positions: WorldCrack[] = [
    { x: width * 0.35, y: WALL },
    { x: width * 0.65, y: WALL },
    { x: width * 0.35, y: height - WALL },
    { x: width * 0.65, y: height - WALL },
  ];

  for (const p of positions) {
    roots.push(createTorch(scene, p.x, p.y, theme));
  }

  // Свет точечных источников чуть выше чаши.
  return positions.map((p) => ({ x: p.x, y: p.y - 10 }));
}

/** Мягкие пятна света на полу под настенными факелами. Только визуал. */
function createTorchLightPools(
  scene: Phaser.Scene,
  torches: WorldCrack[],
  theme: MapTheme
): Phaser.GameObjects.Ellipse[] {
  return torches.map((torch, index) => {
    const pool = scene.add
      .ellipse(torch.x, torch.y + 30, 140, 42, theme.torch.glow, 0.05)
      .setDepth(1)
      .setBlendMode(Phaser.BlendModes.ADD);

    scene.tweens.add({
      targets: pool,
      alpha: 0.09,
      scaleX: 1.12,
      duration: 1700 + index * 120,
      yoyo: true,
      repeat: -1,
      ease: 'Sine.easeInOut',
    });

    return pool;
  });
}

/** Короткие цепи в верхних углах: медленно качаются на крюках. */
function createSwayingChains(
  scene: Phaser.Scene,
  width: number,
  theme: MapTheme
): Phaser.GameObjects.Container[] {
  return [0.12, 0.88].map((fx, index) => {
    const chain = scene.add.container(width * fx, WALL - 2).setDepth(4);
    const links = scene.add.graphics();

    for (let link = 0; link < 5; link++) {
      links.lineStyle(2, theme.bevelLight, 0.35);
      links.strokeEllipse(0, link * 9, 6, 10);
    }

    chain.add(links);
    scene.tweens.add({
      targets: chain,
      rotation: (index === 0 ? 1 : -1) * 0.05,
      duration: 2400 + index * 400,
      yoyo: true,
      repeat: -1,
      ease: 'Sine.easeInOut',
    });

    return chain;
  });
}

function createTorch(
  scene: Phaser.Scene,
  x: number,
  y: number,
  theme: MapTheme
): Phaser.GameObjects.Container {
  const torch = scene.add.container(x, y).setDepth(4);

  const glow = scene.add.circle(0, -8, 52, theme.torch.glow, 0.13);
  const bracket = scene.add.rectangle(0, 8, 7, 18, 0x241a10).setStrokeStyle(1, 0x120b06);
  const bowl = scene.add.ellipse(0, 1, 20, 7, 0x3f2a16).setStrokeStyle(1, 0x1c1008);
  const flameOuter = scene.add.circle(0, -9, 9, theme.torch.outer, 0.85);
  const flameMid = scene.add.circle(0, -13, 5.5, theme.torch.mid, 0.95);
  const flameCore = scene.add.circle(0, -16, 3, theme.torch.core, 1);

  torch.add([glow, bracket, bowl, flameOuter, flameMid, flameCore]);

  scene.tweens.add({
    targets: [flameOuter, flameMid, flameCore],
    scale: 1.2,
    alpha: 0.78,
    duration: 460,
    yoyo: true,
    repeat: -1,
    ease: 'Sine.easeInOut',
  });
  scene.tweens.add({
    targets: glow,
    scale: 1.18,
    alpha: 0.05,
    duration: 1400,
    yoyo: true,
    repeat: -1,
    ease: 'Sine.easeInOut',
  });

  return torch;
}

// ----------------------------------------------------------------------------
// ТУМАН
// ----------------------------------------------------------------------------

function createFog(
  scene: Phaser.Scene,
  width: number,
  height: number,
  theme: MapTheme
): Phaser.GameObjects.Ellipse[] {
  const [warm, mid, cool] = theme.fog;
  const fogA = scene.add.ellipse(width * 0.32, height * 0.62, 720, 190, warm, 0.05).setDepth(2);
  const fogB = scene.add.ellipse(width * 0.7, height * 0.38, 840, 210, mid, 0.04).setDepth(2);
  const fogC = scene.add.ellipse(width * 0.5, height * 0.86, 900, 170, cool, 0.03).setDepth(2);

  scene.tweens.add({
    targets: fogA,
    x: width * 0.4,
    alpha: 0.08,
    duration: 7200,
    yoyo: true,
    repeat: -1,
    ease: 'Sine.easeInOut',
  });
  scene.tweens.add({
    targets: fogB,
    x: width * 0.62,
    alpha: 0.07,
    duration: 8800,
    yoyo: true,
    repeat: -1,
    ease: 'Sine.easeInOut',
  });
  scene.tweens.add({
    targets: fogC,
    alpha: 0.06,
    duration: 5600,
    yoyo: true,
    repeat: -1,
    ease: 'Sine.easeInOut',
  });

  return [fogA, fogB, fogC];
}

/**
 * Передняя пыль: редкие мягкие точки на глубине 21, уже над тьмой.
 * При движении игрока слой смещается в противоположную сторону и даёт
 * ощущение объёма, не ломая игровую плоскость пола.
 */
function createForegroundDust(
  scene: Phaser.Scene,
  width: number,
  height: number,
  color: number
): Phaser.GameObjects.Container {
  const container = scene.add.container(0, 0).setDepth(21);

  for (let i = 0; i < 10; i++) {
    const dust = scene.add.circle(
      Phaser.Math.Between(40, width - 40),
      Phaser.Math.Between(60, height - 40),
      Phaser.Math.FloatBetween(1.5, 3.5),
      color,
      0.16
    );

    scene.tweens.add({
      targets: dust,
      x: dust.x + Phaser.Math.Between(-18, 18),
      y: dust.y - Phaser.Math.Between(20, 46),
      alpha: 0.04,
      duration: Phaser.Math.Between(4200, 8200),
      yoyo: true,
      repeat: -1,
      ease: 'Sine.easeInOut',
    });

    container.add(dust);
  }

  return container;
}

// ----------------------------------------------------------------------------
// ВСПОМОГАТЕЛЬНОЕ
// ----------------------------------------------------------------------------

/** Точки правильного многоугольника: эмблемы, соты, грани. */
function polygonPoints(
  cx: number,
  cy: number,
  radius: number,
  sides: number,
  rotation = 0
): Phaser.Math.Vector2[] {
  const points: Phaser.Math.Vector2[] = [];
  for (let i = 0; i < sides; i++) {
    const angle = rotation + (Math.PI * 2 * i) / sides;
    points.push(point(cx + Math.cos(angle) * radius, cy + Math.sin(angle) * radius));
  }
  return points;
}
