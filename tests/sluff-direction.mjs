import assert from 'node:assert/strict';
import { createState, step } from '../src/physics.js';
import { height } from '../src/terrain.js';

// Opposing or crossing packets. A spray-side hint would fail here.
function wave(s, direction, speed = 0) {
  const x = s.x + direction * .8, d = s.d - 4;
  return { x, d, y: height(x, d), vx: direction * speed, vd: 9, vy: -5,
    mass: 2, age: 1, radius: .86, _g: {}, _sample: 0 };
}

for (const side of [-1, 1]) {
  const s = createState(126, 248);
  const tick = (...snow) => {
    s.sluff = snow;
    step(s, { brake: 1 });
    assert.ok([-1, 0, 1].includes(s.sluffCut));
  };
  for (let i = 0; i < 18; i++) tick(wave(s, side), wave(s, -side));
  assert.ok(s.sluffDanger > .47);
  assert.equal(s.sluffCut, 0, 'No preference when the snow is evenly split');
  for (let i = 0; i < 12; i++) tick(wave(s, side, -5));
  assert.equal(s.sluffCut, side, 'Avoid the path of a crossing packet');
  for (let i = 0; i < 4; i++) tick(wave(s, side, 2));
  assert.equal(s.sluffCut, side, 'A brief change of bias must not reverse the cue');
  for (let i = 0; i < 30; i++) tick(wave(s, side, 2));
  assert.equal(s.sluffCut, -side, 'Adapt to a sustained shift in the flow');
  tick();
  assert.equal(s.sluffCut, 0);
}

// Brake after a short left or right edge set, release at the chosen
// reaction delay and hold a turn for 780 ms. Only ordinary rider inputs
// generate snow or alter course in these trials.
const patches = [
  [126, 248], [190, 859], [-7, 660], [103, 87], [-24, 248], [-192, 879],
  [4, 712], [116, 756], [-218, 786], [40, 90], [136, 834], [-208, 479]
];

function stop([x, d], board, side, delay, choice) {
  const s = createState(x, d, 20, 0, board);
  let turn = Infinity, cue = 0;
  while (!s.crashed && s.t < Math.min(5, turn + 2)) {
    const steer = s.t < .065 ? side : s.t >= turn && s.t < turn + .78 ? cue * choice : 0;
    step(s, { steer, brake: +(s.t >= .065 && s.t < turn) });
    if (s.sluffDanger > .47 && !cue) {
      cue = s.sluffCut;
      turn = s.t + delay;
    }
    if (s.events.some(e => e.type === 'sluff')) return 1;
  }
  assert.equal(cue, side, 'An edge set should deposit loose snow on the opposite side');
  return 0;
}

for (const board of [false, true]) for (const side of [-1, 1]) {
  for (const delay of [.15, .24, .36]) {
    const hits = choice => patches.reduce((n, p) => n + stop(p, board, side, delay, choice), 0);
    assert.ok(hits(1) < hits(-1), 'Following the warning must reduce sluff contacts');
  }
}
