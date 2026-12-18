import assert from 'node:assert/strict';
import { STEP } from '../src/physics.js';
import { createField, replay, replayStep, result } from '../src/competition.js';
import { lines } from '../src/course.js';

// A film requested while the field is only partially simulated must not
// advance it or share controls with the rider still out on the face.
for (const board of [false, true]) {
  const field = createField(0, board);
  const first = field.riders[0].number;
  assert.equal(field.simulate(217), false);
  assert.equal(field.watch(17, 0), null);
  assert.equal(field.watch(first, -1), null);
  assert.equal(field.watch(first, 2), null);
  const preview = field.watch(first, 0);
  assert.ok(field.riders.every(r => r.runs.length === 0));
  assert.equal(field.simulate(Infinity), true);
  const group=field.standings([{dnf:true},{dnf:true}]);
  assert.ok(field.standings([{dnf:true}]).every(r=>r.cards.length===1));

  const numbers = new Set(), times = new Set();
  let clean = 0, falls = 0, tricks = 0, straight = 0;
  for (const rider of field.riders) {
    const { number, name, kit } = rider;
    assert.ok(name && !numbers.has(number) && number !== 17);
    numbers.add(number);
    assert.ok(Number.isInteger(kit) && kit >= 0 && kit < 4);
    assert.equal(rider.runs.length, 2);
    for (let attempt = 0; attempt < 2; attempt++) {
      const line = rider.lines[attempt];
      assert.ok(lines[line]);
      const run = field.watch(number, attempt), r = result(run);
      assert.deepEqual(run.rider, { number, name, kit, line, attempt });
      assert.equal(run.s.board, board);
      assert.equal(r.score.total, rider.runs[attempt]);
      assert.deepEqual(group.find(r=>r.number===number).cards[attempt],r.score);
      if (number === first && attempt === 0) {
        assert.notEqual(preview.tape, run.tape);
        assert.notEqual(preview.s, run.s);
        assert.deepEqual(preview, run);
      }
      assert.equal(run.tape.length - Math.round(r.time / STEP),
        Math.round((r.dnf ? 1.75 : 1.45) / STEP));

      // Feed the recorded controls to a fresh rider. The same physical
      // fall must explain any zero score, with the same final position.
      const film = replay(run);
      while (replayStep(film)) {}
      assert.deepEqual(film.playback.s, run.s);
      assert.deepEqual(film.playback.judge, run.judge);
      if (r.dnf) {
        assert.ok(run.s.crashed && run.s.crashStart && r.reason);
        assert.ok(run.s.crashTime >= 1.74 && r.score.total === 0);
        falls++;
      } else {
        assert.ok(run.judge.finished && r.score.total > 0);
        times.add(Math.round(r.time));
        if (run.judge.tricks) tricks++;
        if (r.airs > run.judge.tricks) straight++;
        clean++;
      }
    }
  }
  assert.ok(clean > falls && falls > 0 && times.size >= 4 && tricks > 0 && straight > 0);
  console.log((board ? 'Board' : 'Ski') + ' rival replays matched. ' + clean + ' finished and ' + falls + ' crashed.');
}
