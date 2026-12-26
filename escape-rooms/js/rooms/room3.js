// Room 3. All text, answers, false answers and hints of this room.
// Rings: a ring of light with a small gap means that the message is false. Nothing says so before puzzle 3.
(function (root) {
  const rooms = root.ESCAPE_ROOMS = root.ESCAPE_ROOMS || {};
  const text = t => ({ type: 'text', text: t });
  // The scene is a table of 6 columns and 4 rows; an object can be wider than one column
  const at = (col, row, cols = 1) => ({ x: 40 + (col - 1) * 260, y: 40 + (row - 1) * 210, w: 230 + (cols - 1) * 260, h: 190 });
  const decor = (id, label, place) => ({ id, ...place, start: 'on', states: { on: { label } } });
  const later = (id, label, place, view) => ({ id, ...place, start: 'hidden', states: { on: { label, view } } });
  const ring = (t, gap) => ({ text: t, gap }); // gap: where the gap is, in degrees; none = complete ring
  const rings = (...items) => ({ type: 'rings', items });

  const MAZE = {
    cols: 5, rows: 5, start: 'A5', goal: 'E1',
    // Open connections; everything else is a wall
    open: ['B1-C1', 'C1-D1', 'D1-E1', 'A2-B2', 'C2-D2', 'D2-E2', 'D3-E3', 'B4-C4', 'C4-D4', 'A5-B5', 'B5-C5', 'C5-D5', 'D5-E5',
      'A1-A2', 'C1-C2', 'B2-B3', 'C2-C3', 'E2-E3', 'A3-A4', 'B3-B4', 'D3-D4', 'E3-E4', 'A4-A5', 'E4-E5'],
  };

  // Things that work in the same way on both screens
  const powerBox = () => ({ id: 'power', ...at(1, 2), start: 'off', lock: 'power', states: {
    off: { label: 'Power box' }, on: { label: 'Power box (on)', same: true, view: text('The power is on.') } } });
  const route = place => ({ id: 'route', ...place, start: 'hidden', lock: 'route', states: {
    on: { label: 'Route keypad' }, done: { label: 'Route keypad (done)', same: true, view: text('The way to the pods is open.') } } });
  const podLock = place => ({ id: 'podlock', ...place, start: 'hidden', lock: 'podlock', states: {
    on: { label: 'Pod lock' }, open: { label: 'Pod (open)', view: { type: 'ending' } } } });
  const podButtons = (place, code) => ({ id: 'podbuttons', ...place, start: 'hidden', states: { on: { label: 'Pod buttons', view: {
    type: 'release', restSeconds: 30, code,
    mine: 'Release my pod', friend: 'Release my friend’s pod',
    alarm: 'ALARM! The buttons are resting', read: 'Read this code to your friend:' } } } });
  const routeLock = () => ({ id: 'route', puzzle: 7, type: 'letters', length: 4, title: 'Route keypad', prompt: 'First letter of each room after the Lab.',
    answer: 'KSTP', note: 'Kitchen, Store, Tunnel, Pods: 12 minutes.', reveal: ['lastmessage', 'podbuttons', 'podlock'], set: { route: 'done' } });
  const podCode = (answer, own) => ({ id: 'podlock', puzzle: 8, type: 'digits', length: 4, title: 'Pod lock', prompt: 'Four numbers',
    answer, notices: { [own]: 'This code is for your friend.' },
    note: 'The code is on the partner’s screen, after “Release my friend’s pod”.', set: { podlock: 'open' }, last: true });
  const ending = 'The pod rises. Through the glass you can see another light, rising beside you.';

  rooms[3] = {
    id: 3,
    name: 'Station Kappa',
    level: 'Hard',
    time: '45–60 min',

    hints: {
      1: ['You are looking at the same boxes.', 'Where is each camera?',
        'One camera is behind the boxes, so left and right change.'],
      2: ['One of you can see the walls. The other can move.', 'Do not trust every piece of advice.',
        'Start with right, four times. Then go up.'],
      3: ['Read the manual page again.', 'Look at the ring around every message.',
        'A gap means the message is false. Turn it into the opposite.'],
      4: ['Describe each sound: up or down?', 'Find the animals. Then use the depths.',
        'Start with the deepest animal and use the first letters.'],
      5: ['You need the letter wheel and the time.', 'If it does not work, is the clock right? Look for a notice.',
        'The real time was 03:00. Go back three letters.'],
      6: ['You both have rules for the chips.', 'Start with Shell, in socket 2 or 4.', 'Shell is in 2 and Anchor is in 4.'],
      7: ['One of you has the plan. The other knows which doors work.', 'You must visit the Store first.',
        'Do not use the Pump Room. After the Store, take the Tunnel.'],
      8: ['Read your messages to each other.', 'Look at the ring.', 'Help your friend first, and read the code aloud.'],
    },

    players: {
      A: {
        place: 'Control room',
        intro: 'Station Kappa, 300 metres under the sea. Water is coming in. You are in the control room. The power is off.',
        ending,
        partnerMayBeLocked: true,
        objects: [
          { id: 'camera', ...at(1, 1), start: 'on', states: { on: { label: 'Cargo camera', view: { type: 'stacks', caption: 'FROM ABOVE',
            symbols: ['triangle', 'circle', 'square', 'star'] } } } },
          { id: 'map', ...at(2, 1, 2), start: 'dark', states: {
            dark: { label: 'Map screen (dark)', view: text('The screen is dark.') },
            on: { label: 'Map screen: sea floor', view: { type: 'maze', maze: MAZE } } } },
          { id: 'mara', ...at(4, 1), start: 'dark', states: {
            dark: { label: 'MARA', same: true, view: { type: 'rings', dark: true, items: [ring('')] } },
            on: { label: 'MARA: 3 messages', view: rings(ring('Valve 1 is safe.', 60), ring('Exactly three valves are safe.'), ring('Valves 2 and 3 are both safe.', 215)) } } },
          later('lastmessage', 'MARA: last message', at(5, 1), rings(ring('Only one pod works. Do not tell your friend.', 130))),
          decor('window', 'Window', at(6, 1)),
          powerBox(),
          { id: 'valves', ...at(2, 2, 2), start: 'covered', lock: 'valves', states: {
            covered: { label: 'Five valves (covered)', noLock: true, view: text('There is a metal cover over the valves.') },
            on: { label: 'Five valves' },
            done: { label: 'Five valves (done)', view: text('Valves 3, 4 and 5 are open.') } } },
          later('radio', 'Radio log', at(4, 2), { type: 'radio', playLabel: 'Play', shapeLabel: 'Show the shape', message: 'Received 05:00. UHSDLU PH.',
            calls: [{ depth: '900 m', shape: 'UDD' }, { depth: '200 m', shape: 'DDU' }, { depth: '550 m', shape: 'UDU' }, { depth: '1,300 m', shape: 'DUU' }] }),
          { id: 'panel', ...at(5, 2), start: 'dark', lock: 'panel', states: {
            dark: { label: 'Wall panel (dark)', noLock: true, view: text('The panel is dark.') },
            on: { label: 'Wall panel' },
            open: { label: 'Wall panel (open)', view: text('REPAIR ME') } } },
          later('repairnotes', 'Repair notes', at(1, 3), text('Pearl is somewhere to the right of Anchor.\nExactly one socket is between Anchor and Shell.\nPearl is not next to Shell.')),
          later('plan', 'Station plan', at(2, 3, 2), { type: 'plan', caption: 'Walking minutes',
            rooms: { Lab: [75, 240], Kitchen: [240, 50], Store: [330, 225], 'Pump Room': [240, 410], Tunnel: [650, 410], Control: [810, 50], Pods: [560, 190] },
            ways: [['Lab', 'Kitchen', 2], ['Lab', 'Pump Room', 3], ['Kitchen', 'Control', 2], ['Kitchen', 'Store', 4], ['Pump Room', 'Store', 2],
              ['Pump Room', 'Tunnel', 2], ['Control', 'Tunnel', 3], ['Control', 'Pods', 4], ['Store', 'Tunnel', 3], ['Store', 'Pods', 6], ['Tunnel', 'Pods', 3]] }),
          route(at(4, 3)), podButtons(at(5, 3), '2806'), podLock(at(6, 3)),
          decor('desk', 'Desk', at(1, 4, 3)), decor('chair', 'Chair', at(4, 4)),
        ],
        locks: [
          { id: 'power', puzzle: 1, type: 'digits', length: 4, title: 'Power box', prompt: 'How many boxes?',
            symbols: ['circle', 'star', 'triangle', 'square'], answer: '7532', falseAnswer: '2357',
            note: 'Player B’s camera is marked REAR: it is behind the boxes, so left and right change.',
            reveal: ['map', 'valves', 'mara'], set: { power: 'on', map: 'on', valves: 'on', mara: 'on' }, message: 'The power is on.' },
          { id: 'valves', puzzle: 3, type: 'toggle', title: 'Five valves', prompt: 'Open only the safe ones.', button: 'Confirm',
            items: ['1', '2', '3', '4', '5'], itemLabel: 'Valve', on: 'Open', off: 'Closed', answer: '3,4,5',
            note: 'Messages in a ring with a gap are false (the manual page is on Player B’s screen).',
            reveal: ['radio', 'panel'], set: { valves: 'done', panel: 'on' } },
          { id: 'panel', puzzle: 5, type: 'letters', length: 8, spaceAfter: 6, title: 'Wall panel', prompt: 'What does the message say?',
            answer: 'REPAIR ME', falseAnswer: 'PCNYGP KC',
            note: 'The safety notice (Player B) says that the Control Room clock is two hours fast: go back 3 letters, not 5.',
            reveal: ['repairnotes', 'plan', 'route'], set: { panel: 'open' } },
          routeLock(), podCode('9153', '2806'),
        ],
      },

      B: {
        place: 'Laboratory',
        intro: 'Station Kappa, 300 metres under the sea. Water is coming in. You are in the laboratory. The power is off.',
        ending,
        partnerMayBeLocked: true,
        objects: [
          { id: 'camera', ...at(1, 1), start: 'on', states: { on: { label: 'Cargo camera', view: { type: 'stacks', caption: 'REAR', heights: [5, 2, 7, 3] } } } },
          { id: 'animals', ...at(2, 1), start: 'on', states: { on: { label: 'Animal chart', view: { type: 'shapes', items: {
            Humpback: 'DUU', Anglerfish: 'UDD', Narwhal: 'UDU', Dolphin: 'DDU', Orca: 'UUD', Seal: 'DUD' } } } } },
          { id: 'mara', ...at(3, 1), start: 'dark', states: {
            dark: { label: 'MARA', same: true, view: { type: 'rings', dark: true, items: [ring('')] } },
            on: { label: 'MARA: 3 messages', view: rings(ring('Send the drone up first.', 300), ring('If valve 1 is dangerous, valve 3 is safe.'), ring('Valve 4 is dangerous.', 160)) },
            fixed: { label: 'MARA', view: rings(ring('Thank you. I can see again.')) } } },
          later('oldmessages', 'MARA: old messages', at(4, 1), rings(ring('Send the drone up first.', 300), ring('If valve 1 is dangerous, valve 3 is safe.'), ring('Valve 4 is dangerous.', 160))),
          later('lastmessage', 'MARA: last message', at(5, 1), rings(ring('Your friend has already left without you.', 40))),
          decor('window', 'Window', at(6, 1)),
          powerBox(),
          { id: 'drone', ...at(2, 2), start: 'hidden', lock: 'drone', states: {
            on: { label: 'Drone controls' }, done: { label: 'Drone (back)', view: text('The drone has the box.') } } },
          later('manual', 'Manual page', at(3, 2), text('Fault 12. If the ring of light has a gap, the message is false.')),
          { id: 'freezer', ...at(4, 2), start: 'closed', lock: 'freezer', states: {
            closed: { label: 'Freezer' }, open: { label: 'Freezer (open)', view: text('The freezer is open.') } } },
          later('wheel', 'Letter wheel', at(5, 2), { type: 'wheel', note: 'Turn back by the hour.', help: 'Read from the outer wheel to the inner wheel.', back: 'Turn back', forward: 'Turn forward' }),
          { id: 'notice', ...at(6, 2), start: 'on', states: { on: { label: 'Safety notice', view: text('Control Room clock is two hours fast.') } } },
          { id: 'rack', ...at(1, 3, 2), start: 'fixed', lock: 'rack', states: {
            fixed: { label: 'Chip rack', noLock: true, view: text('Shell goes in an even socket.\nCoral is never at an end.\n(The chips do not move.)') },
            on: { label: 'Chip rack' },
            done: { label: 'Chip rack (repaired)', view: text('1  Wave\n2  Shell\n3  Coral\n4  Anchor\n5  Pearl') } } },
          { id: 'board', ...at(3, 3, 2), start: 'dark', states: {
            dark: { label: 'Door board (dark)', view: text('The door board is dark.') },
            on: { label: 'Door board', view: text('You are in the Lab.\nPump Room flooded.\nDoor between Store and Pods jammed.\nThe pod key is in the Store.\nAir for 13 minutes.') } } },
          route(at(5, 3)),
          decor('desk', 'Desk', at(1, 4, 2)), decor('microscope', 'Microscope', at(3, 4)),
          podButtons(at(5, 4), '9153'), podLock(at(6, 4)),
        ],
        locks: [
          { id: 'power', puzzle: 1, type: 'digits', length: 4, title: 'Power box', prompt: 'Four numbers', answer: '7532', falseAnswer: '2357',
            note: 'Player B’s camera is marked REAR: it is behind the boxes, so left and right change.',
            reveal: ['mara', 'drone'], set: { power: 'on', mara: 'on' }, message: 'The power is on.' },
          { id: 'drone', puzzle: 2, type: 'maze', title: 'Drone controls', prompt: 'Bring the drone to the box.', maze: MAZE,
            bump: 'Bump! The drone is back at the start.', answer: 'RRRRUUULLURR', answerText: 'Right ×4, up ×3, left ×2, up, right ×2',
            note: 'MARA’s advice (“up first”) is false.', reveal: ['manual'], set: { drone: 'done' } },
          { id: 'freezer', puzzle: 4, type: 'letters', length: 4, title: 'Freezer', prompt: 'First letters, deepest first.',
            answer: 'HAND', note: 'Humpback, Anglerfish, Narwhal, Dolphin.', reveal: ['wheel', 'rack'], set: { freezer: 'open', rack: 'on' } },
          { id: 'rack', puzzle: 6, type: 'place', single: true, title: 'Chip rack', button: 'Check',
            prompt: 'Shell goes in an even socket. Coral is never at an end.', empty: 'Not in a socket',
            items: ['Coral', 'Shell', 'Pearl', 'Anchor', 'Wave'].map(n => ({ id: n.toLowerCase(), label: n })),
            places: ['1', '2', '3', '4', '5'].map(n => ({ id: n, label: 'Socket ' + n })),
            answer: 'wave:1,shell:2,coral:3,anchor:4,pearl:5',
            reveal: ['board', 'route', 'oldmessages', 'mara'], set: { rack: 'done', board: 'on', mara: 'fixed' } },
          routeLock(), podCode('2806', '9153'),
        ],
      },
    },
  };
})(typeof window !== 'undefined' ? window : globalThis);
