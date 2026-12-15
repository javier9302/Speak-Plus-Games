// Drawing code of every mini-game, by id. Add a new one here and in ../../minigames/index.js.
import * as robotRun from './robot-run.js';

const VIEWS = { 'robot-run': robotRun };
export const getView = id => VIEWS[id] || robotRun;
