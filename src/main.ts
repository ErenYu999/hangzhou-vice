import './styles.css';
import { HangzhouViceGame } from './Game';

const container = document.getElementById('game-canvas-container');
if (container) {
  new HangzhouViceGame(container);
}
