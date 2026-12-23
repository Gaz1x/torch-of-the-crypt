import './style.css';
import { createGame } from './game/config';
import { initYandexSdk } from './game/core/yandexSdk';

async function boot(): Promise<void> {
  await initYandexSdk();
  createGame('game');
}

void boot();
