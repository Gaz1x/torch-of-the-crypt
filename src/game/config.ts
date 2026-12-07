import Phaser from 'phaser';
import { GAME_CONFIG } from './core/gameConfig';
import { GameScene } from './GameScene';

export function createGame(parent: string): Phaser.Game {
  const config: Phaser.Types.Core.GameConfig = {
    type: Phaser.AUTO,
    parent,
    // Холст крупнее логического поля: камера сцены увеличивается на тот же
    // множитель, поэтому интерфейс остаётся в координатах 1280×720, а картинка
    // рисуется с повышенной детализацией.
    width: Math.round(GAME_CONFIG.WORLD.WIDTH * GAME_CONFIG.RENDER.SCALE),
    height: Math.round(GAME_CONFIG.WORLD.HEIGHT * GAME_CONFIG.RENDER.SCALE),
    backgroundColor: '#0f172a',
    input: {
      activePointers: 3,
    },
    scene: [GameScene],
    scale: {
      mode: Phaser.Scale.FIT,
      autoCenter: Phaser.Scale.CENTER_BOTH,
      resizeInterval: 100,
    },
  };

  return new Phaser.Game(config);
}
