// Room 1: The Night Train. All text, answers, false answers and hints of this room.
// Object states and lock types are explained in README.md.
(function (root) {
  const rooms = root.ESCAPE_ROOMS = root.ESCAPE_ROOMS || {};
  const suitcase = (sticker, straps, handle, tag) => ({ sticker, straps, handle, tag });

  rooms[1] = {
    id: 1,
    name: 'The Night Train',
    level: 'Easy',
    time: '10–15 min',

    // Number of the puzzle → three hints, explained aloud by the partner.
    hints: {
      1: ['Talk about the suitcases.',
        'Check three things: sticker, straps, handle.',
        'Read the three tags in the order of the ticket.'],
      2: ['Follow the travel card on the map.',
        'Is north really at the top? Look at the posters.',
        'South is at the top, so go down for north and left for east.'],
      3: ['Something outside the window is not decoration.',
        'Each group of three flashes is one number.',
        'Say “long” or “short” for each flash and use the lamp card.'],
      4: ['The notebook has the order. After that, look at the gauge.',
        'Red is last, and black comes before blue.',
        'If the last door only clicks, check the car numbers again.'],
    },

    players: {
      A: {
        place: 'Dining car',
        intro: 'The train has not stopped at the last three stations. You wake up in the dining car. An intercom on the wall is on. Someone is there.',
        ending: 'The door opens. Your friend is standing there, holding a suitcase.',
        partnerMayBeLocked: false, // A's last answer only exists after B's door is open
        objects: [
          { id: 'window', x: 60, y: 60, w: 440, h: 340, start: 'on', states: { on: { label: 'Window', labelAt: 'bottom' } } },
          { id: 'lamp', x: 180, y: 130, w: 200, h: 190, start: 'off', blink: 'LSL SSL LLS SLL',
            states: {
              off: { label: 'Lamp', view: { type: 'blink', caption: 'A lamp outside the window' } },
              on: { label: 'Lamp', lit: true, view: { type: 'blink', caption: 'A lamp outside the window' } },
            } },
          { id: 'poster', x: 550, y: 60, w: 230, h: 340, start: 'on',
            states: { on: { label: 'Railway poster', view: { type: 'text', text: 'On our maps, south is at the top.' } } } },
          { id: 'sign', x: 830, y: 60, w: 240, h: 140, start: 'on',
            states: { on: { label: 'Car 2', big: true, view: { type: 'plate', word: 'Car', digit: '2', screws: 2 } } } },
          { id: 'intercom', x: 830, y: 250, w: 240, h: 150, start: 'on', states: { on: { label: 'Intercom' } } },
          { id: 'panel', x: 1110, y: 60, w: 200, h: 340, start: 'closed', lock: 'panel',
            states: {
              closed: { label: 'Brass panel' },
              open: { label: 'Brass panel (open)', view: { type: 'text', text: 'The panel is open.' } },
            } },
          { id: 'table', x: 60, y: 460, w: 480, h: 390, start: 'on', states: { on: { label: 'Table', labelAt: 'bottom' } } },
          { id: 'ticket', x: 130, y: 510, w: 340, h: 190, start: 'on',
            states: { on: { label: 'Suitcase ticket', view: { type: 'suitcases', numbered: true, items: [
              suitcase('star', 2, 'round'), suitcase('moon', 1, 'flat'), suitcase('star', 1, 'round')] } } } },
          { id: 'drawer', x: 590, y: 460, w: 270, h: 180, start: 'closed', lock: 'drawer',
            states: {
              closed: { label: 'Drawer' },
              open: { label: 'Drawer (open)', view: { type: 'text', text: 'The drawer is open.' } },
            } },
          { id: 'travelcard', x: 590, y: 670, w: 270, h: 180, start: 'hidden',
            states: { on: { label: 'Travel card', view: { type: 'text',
              text: 'Start at Harbour.\nGo three stops north.\nChange trains.\nGo two stops east.\nWhere are you?' } } } },
          { id: 'levers', x: 910, y: 460, w: 400, h: 180, start: 'hidden', lock: 'levers',
            states: {
              on: { label: 'Four brake levers' },
              pulled: { label: 'Brake levers (pulled)', view: { type: 'text', text: 'The brake is on.' } },
            } },
          { id: 'gauge', x: 910, y: 670, w: 400, h: 180, start: 'hidden',
            states: { on: { label: 'Pressure gauge', view: { type: 'gauge', values: [5, 0, 8] } } } },
          { id: 'door', x: 1350, y: 60, w: 200, h: 790, start: 'moving', lock: 'door',
            states: {
              moving: { label: 'Door', noLock: true, view: { type: 'text', text: 'The train is moving. You cannot use the door now.' } },
              ready: { label: 'Door' },
              open: { label: 'Door (open)', view: { type: 'ending' } },
            } },
        ],
        locks: [
          { id: 'drawer', puzzle: 1, type: 'digits', length: 3, title: 'Drawer', prompt: 'Three numbers',
            answer: '469', reveal: ['travelcard'], set: { drawer: 'open' } },
          { id: 'panel', puzzle: 3, type: 'digits', length: 4, title: 'Brass panel', prompt: 'Four numbers',
            answer: '6274', reveal: ['levers'], set: { panel: 'open' } },
          { id: 'levers', puzzle: 4, type: 'order', title: 'Brake levers', prompt: 'Pull all four levers in the right order.',
            items: [
              { id: 'red', label: 'Red', color: '#c62828' }, { id: 'black', label: 'Black', color: '#1b1b1b' },
              { id: 'white', label: 'White', color: '#ffffff' }, { id: 'blue', label: 'Blue', color: '#1d4fb8' }],
            answer: 'black,blue,white,red', reveal: ['gauge'], set: { levers: 'pulled', door: 'ready' },
            effect: 'brake', message: 'The train brakes and stops.' },
          { id: 'door', puzzle: 4, type: 'digits', length: 2, title: 'Door', prompt: 'Your car, then your friend’s car.',
            answer: '26', falseAnswer: '29', falseText: 'Click... but it does not open. Ask your friend to look again.',
            note: 'The number plate in the luggage car was a 9. It falls and becomes a 6 when Player B opens their door.',
            set: { door: 'open' }, last: true },
        ],
      },

      B: {
        place: 'Luggage car',
        intro: 'The train has not stopped at the last three stations. You wake up in the luggage car. An intercom on the wall is on. Someone is there.',
        ending: 'The train is quiet now. The door opens.',
        partnerMayBeLocked: true,
        objects: [
          { id: 'intercom', x: 60, y: 60, w: 200, h: 160, start: 'on', states: { on: { label: 'Intercom' } } },
          { id: 'fan', x: 60, y: 250, w: 200, h: 170, start: 'on', states: { on: { label: 'Fan' } } },
          { id: 'map', x: 310, y: 60, w: 430, h: 360, start: 'on',
            states: { on: { label: 'Rail map', view: { type: 'map',
              main: ['Tower', 'Market', 'Church', 'Harbour', 'Old Bridge', 'Beach', 'Castle', 'Lake'],
              cross: [['Museum', 'Stone', 'Tower', 'Hill', 'School'], ['Garden', 'Mill', 'Castle', 'Park', 'Forest']] } } } },
          { id: 'sign', x: 780, y: 60, w: 150, h: 150, start: 'on', states: { on: { label: 'Car', big: true } } },
          { id: 'plate', x: 938, y: 60, w: 130, h: 150, start: 'fixed',
            states: {
              fixed: { label: '9', big: true, view: { type: 'plate', word: 'Car', digit: '9', screws: 2 } },
              loose: { label: '6', big: true, tilt: 9, enter: 'swing', view: { type: 'plate', word: 'Car', digit: '6', screws: 1 } },
            } },
          { id: 'suitcases', x: 60, y: 470, w: 580, h: 380, start: 'on',
            states: { on: { label: 'Six suitcases', view: { type: 'suitcases', items: [
              suitcase('star', 2, 'round', 4), suitcase('star', 2, 'flat', 7), suitcase('star', 1, 'round', 9),
              suitcase('moon', 1, 'round', 2), suitcase('moon', 1, 'flat', 6), suitcase('moon', 2, 'flat', 3)] } } } },
          { id: 'trunk', x: 690, y: 470, w: 310, h: 210, start: 'closed', lock: 'trunk',
            states: {
              closed: { label: 'Trunk' },
              open: { label: 'Trunk (open)', view: { type: 'text', text: 'The trunk is open.' } },
            } },
          { id: 'boxes', x: 690, y: 710, w: 310, h: 140, start: 'on', states: { on: { label: 'Boxes' } } },
          { id: 'coat', x: 1095, y: 60, w: 225, h: 360, start: 'hidden',
            states: { on: { label: 'Conductor’s coat', view: { type: 'text', text: 'The conductor’s coat.' } } } },
          { id: 'lampcard', x: 1050, y: 470, w: 260, h: 180, start: 'hidden',
            states: { on: { label: 'Lamp card', view: { type: 'bars',
              codes: { SSS: 1, SSL: 2, SLS: 3, SLL: 4, LSS: 5, LSL: 6, LLS: 7, LLL: 8 } } } } },
          { id: 'notebook', x: 1050, y: 670, w: 260, h: 180, start: 'hidden',
            states: { on: { label: 'Notebook', view: { type: 'text',
              text: 'Red is always last.\nBlue is never first.\nWhite comes immediately after blue.\nBlack comes before blue.' } } } },
          { id: 'door', x: 1350, y: 60, w: 200, h: 790, start: 'closed', lock: 'door',
            states: { closed: { label: 'Door' }, open: { label: 'Door (open)', view: { type: 'ending' } } } },
        ],
        locks: [
          { id: 'trunk', puzzle: 2, type: 'letters', length: 6, title: 'Trunk', prompt: 'Six letters',
            answer: 'GARDEN', falseAnswer: 'SCHOOL',
            note: 'The railway poster in the dining car says that south is at the top.',
            reveal: ['coat', 'lampcard', 'notebook'], set: { trunk: 'open' } },
          { id: 'door', puzzle: 4, type: 'digits', length: 3, title: 'Door', prompt: 'Three numbers',
            answer: '508', set: { door: 'open', plate: 'loose' }, effect: 'shake', last: true },
        ],
      },
    },
  };
})(typeof window !== 'undefined' ? window : globalThis);
