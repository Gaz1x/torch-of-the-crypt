import './style.css';
import { createGame } from './game/config';

const game = createGame('game');
// Временный отладочный доступ, удалить после проверки.
(window as unknown as { __game: typeof game }).__game = game;
