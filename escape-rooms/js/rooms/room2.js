// Room 2. All text, answers, false answers and hints of this room.
// Both scenes use the same layout: the same object sits in the same place on both screens.
// "same: true" marks close-ups that are the same for both players on purpose (puzzle 1).
(function (root) {
  const rooms = root.ESCAPE_ROOMS = root.ESCAPE_ROOMS || {};
  const text = t => ({ type: 'text', text: t });
  const AT = {
    wall: { x: 40, y: 40, w: 330, h: 310 }, clock: { x: 410, y: 40, w: 170, h: 170 }, lamp: { x: 410, y: 225, w: 170, h: 135 },
    painting: { x: 620, y: 40, w: 200, h: 170 }, paper: { x: 620, y: 225, w: 200, h: 135 },
    mirror: { x: 860, y: 40, w: 170, h: 170 }, window: { x: 1070, y: 40, w: 250, h: 310 }, door: { x: 1370, y: 40, w: 190, h: 815 },
    bed: { x: 40, y: 390, w: 330, h: 180 }, sink: { x: 40, y: 585, w: 155, h: 270 }, stove: { x: 215, y: 585, w: 155, h: 270 },
    box: { x: 410, y: 390, w: 190, h: 180 },
  };
  const decor = (id, label) => ({ id, ...AT[id], start: 'on', states: { on: { label } } });
  const same = (id, label, t) => ({ id, ...AT[id], start: 'on', states: { on: { label, same: true, view: text(t) } } });
  const box = () => ({ id: 'box', ...AT.box, start: 'closed', lock: 'box', states: {
    closed: { label: 'Metal box' }, open: { label: 'Metal box (open)', same: true, view: text('The box is open.') } } });
  const door = () => ({ id: 'door', ...AT.door, start: 'closed', lock: 'door', states: {
    closed: { label: 'Door' }, open: { label: 'Door (open)', view: { type: 'ending' } } } });
  const hideable = (id, label, at, after) => ({ id, ...at, start: 'on', lock: 'hide', states: Object.assign({ on: { label } }, after) });
  const intro = 'You are locked in Room 313 of the Hotel Aurora. So is your friend. But you cannot see each other.';

  rooms[2] = {
    id: 2,
    name: 'Room 313',
    level: 'Medium',
    time: '20–30 min',

    hints: {
      1: ['One of you has a list. The other has a question.',
        'Describe all six things in your room.',
        'Three things are different. Put their numbers together.'],
      2: ['Work out the time from the newspaper.',
        'If it only clicks, look carefully at the old clock.',
        'That clock always ran 15 minutes fast. Add them.'],
      3: ['The pictures and the pencil numbers are on the same wall.',
        'Use the row and the position.',
        'The bird is in row 2, position 3. Now do the other three.'],
      4: ['The repair book tells you what was found, and where.',
        'They were found because somebody hid them.',
        'Water runs in the sink. One thing is not in the book, so leave it.'],
      5: ['You each have half of the facts.',
        'Make a table: guest, room, drink.',
        'Dr Moss had milk and Lady Finch had wine. Who is left?'],
      6: ['You each have half of a key.',
        'If it only clicks, think about rust and time. Look at the adverts.',
        'Add one line to each tooth on the old half.'],
    },

    players: {
      A: {
        place: 'Room 313',
        intro,
        ending: 'You walk out at 9:40. Nobody sees you go. You are laughing.',
        partnerMayBeLocked: true,
        objects: [
          { id: 'wallpaper', ...AT.wall, start: 'on', states: { on: { label: 'Wallpaper', view: { type: 'grid',
            caption: 'New green wallpaper with pictures', rows: [
              ['moon', 'leaf', 'star', 'fish'], ['key', 'sun', 'bird', 'crown'], ['cup', 'hand', 'bell', 'tree']] } } } },
          { id: 'clock', ...AT.clock, start: 'ticking', lock: 'clock', states: {
            ticking: { label: 'Clock', noLock: true, view: text('A ticking clock') },
            ready: { label: 'Clock' },
            done: { label: 'Clock', view: { type: 'clock', time: '9:55' } } } },
          same('painting', 'Painting', 'A painting of a ship'),
          same('mirror', 'Mirror', 'A round mirror'),
          { id: 'window', ...AT.window, start: 'on', states: { on: { label: 'Window', view: text('Horses in the street') } } },
          decor('lamp', 'Lamp'),
          { id: 'list', ...AT.paper, start: 'on', states: { on: { label: 'List',
            view: text('1  wallpaper\n2  clock\n3  painting\n4  bed\n5  window\n6  mirror') } } },
          { id: 'advert', x: 860, y: 225, w: 170, h: 135, start: 'on', states: { on: { label: 'Advert',
            view: text('LOCKSMITH\nEach tooth loses only one line in 100 years!') } } },
          same('bed', 'Bed', 'A brass bed'),
          decor('sink', 'Sink'), decor('stove', 'Stove'),
          box(),
          { id: 'calendar', x: 615, y: 390, w: 230, h: 180, start: 'hidden', states: { on: { label: 'Calendar', view: text('3 June 1926') } } },
          hideable('ring', 'Ring', { x: 410, y: 585, w: 225, h: 130 }),
          hideable('coin', 'Coin', { x: 655, y: 585, w: 175, h: 130 }),
          hideable('photograph', 'Photograph', { x: 410, y: 725, w: 225, h: 130 }),
          hideable('glove', 'Glove', { x: 655, y: 725, w: 175, h: 130 }, { left: { label: 'Glove', view: text('A glove') } }),
          { id: 'wardrobe', x: 1070, y: 390, w: 250, h: 180, start: 'closed', states: {
            closed: { label: 'Wardrobe', view: text('The wardrobe is closed.') },
            open: { label: 'Wardrobe (open)', view: text('The wardrobe is open.') } } },
          { id: 'picturecard', x: 865, y: 390, w: 185, h: 180, start: 'hidden', states: { on: { label: 'Picture card',
            view: { type: 'grid', rows: [['bird', 'cup', 'leaf', 'crown']] } } } },
          { id: 'guestlist', x: 865, y: 595, w: 215, h: 260, start: 'hidden', states: { on: { label: 'Guest list',
            view: text('Guests: Miss Vale, Mr Crane, Dr Moss, Lady Finch\nRooms: 311, 312, 314, 315\nDr Moss ordered milk.\nLady Finch never drinks tea or coffee.\nMiss Vale’s room number is higher than Dr Moss’s.') } } },
          { id: 'key', x: 1105, y: 595, w: 215, h: 260, start: 'hidden', states: { on: { label: 'Left half of a key',
            view: { type: 'key', half: 'left', teeth: [4, 1, 3] } } } },
          door(),
        ],
        locks: [
          { id: 'box', puzzle: 1, type: 'digits', length: 3, title: 'Metal box', prompt: 'Three numbers',
            answer: '125', reveal: ['calendar', 'clock'], set: { box: 'open', clock: 'ready' }, message: 'You can set the clock now.' },
          { id: 'clock', puzzle: 2, type: 'clock', title: 'Clock', prompt: 'Move the hands.', button: 'Set', start: '12:00',
            answer: '9:55', falseAnswer: '9:40',
            note: 'The label under the dead clock (Player B) says that it always ran 15 minutes fast.',
            reveal: ['picturecard'], set: { clock: 'done' } },
          { id: 'hide', puzzle: 4, type: 'place', title: 'Ring, coin, photograph, glove', prompt: 'Tap an object, then a place.', button: 'Leave them here',
            items: [{ id: 'ring', label: 'Ring' }, { id: 'coin', label: 'Coin' }, { id: 'photograph', label: 'Photograph' }, { id: 'glove', label: 'Glove' }],
            places: [{ id: 'sink', label: 'Sink' }, { id: 'lamp', label: 'Lamp' }, { id: 'mirror', label: 'Mirror' },
              { id: 'bed', label: 'Bed' }, { id: 'stove', label: 'Stove' }, { id: 'window', label: 'Window' }],
            answer: 'ring:sink,coin:lamp,photograph:mirror',
            reveal: ['guestlist', 'key'], set: { wardrobe: 'open', ring: 'hidden', coin: 'hidden', photograph: 'hidden', glove: 'left' } },
          { id: 'door', puzzle: 6, type: 'digits', length: 6, title: 'Door', prompt: 'Six numbers',
            answer: '413362', falseAnswer: '413251',
            note: 'Player B’s half is 100 years old. The advert (Player A) says that each tooth loses one line in 100 years.',
            set: { door: 'open' }, last: true },
        ],
      },

      B: {
        place: 'Room 313',
        intro,
        ending: '',
        endingNews: { before: 'GUEST VANISHES FROM ROOM 313.', after: 'GUEST WALKS OUT OF ROOM 313 AT 9:40, LAUGHING.' },
        partnerMayBeLocked: true,
        objects: [
          { id: 'wall', ...AT.wall, start: 'on', states: { on: { label: 'Wall', view: { type: 'grid',
            caption: 'Torn grey wallpaper, and pencil numbers on the bare wall', pencil: true, rows: [
              ['7', '2', '9', '4'], ['1', '8', '5', '3'], ['6', '0', '2', '7']] } } } },
          { id: 'clock', ...AT.clock, start: 'on', states: { on: { label: 'Clock',
            view: { type: 'clock', time: '6:10', caption: 'A stopped clock', tag: 'Always ran 15 minutes fast.' } } } },
          same('painting', 'Painting', 'A painting of a ship'),
          same('mirror', 'Mirror', 'A round mirror'),
          { id: 'window', ...AT.window, start: 'on', states: { on: { label: 'Window', view: text('Tall glass buildings') } } },
          decor('lamp', 'Lamp'),
          { id: 'question', ...AT.paper, start: 'on', states: { on: { label: 'Question',
            view: text('Which ones are different?\nSmallest number first.') } } },
          same('bed', 'Bed', 'A brass bed'),
          decor('sink', 'Sink'), decor('stove', 'Stove'),
          box(),
          { id: 'phone', x: 615, y: 390, w: 230, h: 180, start: 'dark', lock: 'phone', states: {
            dark: { label: 'Phone', noLock: true, view: text('The phone is locked. The screen is dark.') },
            date: { label: 'Phone: {date}', noLock: true, view: text('{date}') },
            asking: { label: 'Phone: {date}' },
            done: { label: 'Phone: {date}', view: text('{date}') } } },
          { id: 'newspaper', x: 410, y: 585, w: 225, h: 270, start: 'covered', states: {
            covered: { label: 'Frame under a cloth', view: text('There is a cloth over the frame.') },
            on: { label: 'Newspaper', view: { type: 'news', date: '4 June 1926', headline: 'GUEST VANISHES FROM ROOM 313.',
              text: 'She ordered dinner at eight. An hour and a quarter later, she called the front desk. Twenty-five minutes after that, the room was empty.' } },
            changed: { label: 'Newspaper', view: { type: 'news', date: '4 June 1926', headline: 'GUEST WALKS OUT OF ROOM 313 AT 9:40, LAUGHING.' } } } },
          { id: 'board', x: 655, y: 585, w: 175, h: 270, start: 'closed', lock: 'board', states: {
            closed: { label: 'Loose board' }, open: { label: 'Loose board (open)', view: text('There is an empty space behind the board.') } } },
          { id: 'repairbook', x: 865, y: 390, w: 215, h: 145, start: 'hidden', states: { on: { label: 'Repair book',
            view: text('1974: the plumber found a ring where the water runs.\n1988: the electrician found a coin where the light comes from.\n2003: the cleaner found a photograph behind her own face.') } } },
          { id: 'photo', x: 1105, y: 390, w: 215, h: 145, start: 'hidden', states: { on: { label: 'Police photo',
            view: { type: 'grid', caption: 'Room 313: a coffee cup', rows: [['cup']] } } } },
          { id: 'notes', x: 865, y: 550, w: 215, h: 145, start: 'hidden', states: { on: { label: 'Police notes',
            view: text('Tea went to 311.\nWine went to 315.') } } },
          { id: 'recording', x: 1105, y: 550, w: 215, h: 145, start: 'hidden', states: { on: { label: 'Recording',
            view: text('“Nobody took her. I helped her leave.”\n– M. Vale') } } },
          { id: 'key', x: 865, y: 710, w: 455, h: 145, start: 'hidden', states: { on: { label: 'Right half of a key (rusty)',
            view: { type: 'key', half: 'right', rusty: true, teeth: [2, 5, 1] } } } },
          door(),
        ],
        locks: [
          { id: 'box', puzzle: 1, type: 'digits', length: 3, title: 'Metal box', prompt: 'Three numbers',
            answer: '125', reveal: ['phone', 'newspaper'], set: { box: 'open', phone: 'date', newspaper: 'on' },
            message: 'The phone lights up. The cloth falls off the frame.' },
          { id: 'board', puzzle: 3, type: 'digits', length: 4, title: 'Loose board', prompt: 'Four numbers',
            answer: '5623', reveal: ['repairbook', 'photo', 'notes', 'phone'], set: { board: 'open', phone: 'asking' } },
          { id: 'phone', puzzle: 5, type: 'pick', title: 'Phone: {date}', prompt: 'Who ordered coffee, and in which room?', button: 'Send',
            groups: [{ label: 'Guest', options: ['Miss Vale', 'Mr Crane', 'Dr Moss', 'Lady Finch'] },
              { label: 'Room', options: ['311', '312', '314', '315'] }],
            answer: 'Miss Vale, 314', reveal: ['recording', 'key'], set: { phone: 'done' } },
          { id: 'door', puzzle: 6, type: 'digits', length: 6, title: 'Door', prompt: 'Six numbers',
            answer: '413362', falseAnswer: '413251',
            note: 'Player B’s half is 100 years old. The advert (Player A) says that each tooth loses one line in 100 years.',
            set: { door: 'open', newspaper: 'changed' }, last: true },
        ],
      },
    },
  };
})(typeof window !== 'undefined' ? window : globalThis);
