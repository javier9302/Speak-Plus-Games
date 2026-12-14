// Animal avatars. Kids who can't type just pick one, and the animal's name is their name.
// Used by the tablets (picker), the screens (arena, lists) and the server (validation).
export const AVATARS = [
  ['dog', '🐶', 'Dog', '#F6C177'], ['cat', '🐱', 'Cat', '#F9D56E'], ['rabbit', '🐰', 'Rabbit', '#F7C6D9'],
  ['fox', '🦊', 'Fox', '#F4A261'], ['bear', '🐻', 'Bear', '#D4A373'], ['panda', '🐼', 'Panda', '#E9EDF2'],
  ['koala', '🐨', 'Koala', '#C9D3DD'], ['tiger', '🐯', 'Tiger', '#FFB347'], ['lion', '🦁', 'Lion', '#F7D488'],
  ['cow', '🐮', 'Cow', '#F1E4D3'], ['pig', '🐷', 'Pig', '#FBC4C4'], ['frog', '🐸', 'Frog', '#A8E6A1'],
  ['monkey', '🐵', 'Monkey', '#DDB892'], ['chicken', '🐔', 'Chicken', '#FFF1B8'], ['penguin', '🐧', 'Penguin', '#B8D8F2'],
  ['chick', '🐤', 'Chick', '#FFE873'], ['owl', '🦉', 'Owl', '#CDB4A0'], ['duck', '🦆', 'Duck', '#B6E3C6'],
  ['horse', '🐴', 'Horse', '#E3C4A8'], ['unicorn', '🦄', 'Unicorn', '#E4C1F9'], ['bee', '🐝', 'Bee', '#FFE066'],
  ['butterfly', '🦋', 'Butterfly', '#A9DEF9'], ['snail', '🐌', 'Snail', '#E8D5B5'], ['ladybug', '🐞', 'Ladybug', '#FFADAD'],
  ['turtle', '🐢', 'Turtle', '#B5E48C'], ['dinosaur', '🦖', 'Dinosaur', '#99D98C'], ['octopus', '🐙', 'Octopus', '#FFB5C2'],
  ['crab', '🦀', 'Crab', '#FF9B85'], ['whale', '🐳', 'Whale', '#9BD0F5'], ['dolphin', '🐬', 'Dolphin', '#8ECAE6'],
  ['fish', '🐟', 'Fish', '#A0C4FF'], ['elephant', '🐘', 'Elephant', '#CAD2C5'], ['giraffe', '🦒', 'Giraffe', '#FDD9A0'],
  ['zebra', '🦓', 'Zebra', '#E5E5E5'], ['hedgehog', '🦔', 'Hedgehog', '#D9C3A5'], ['squirrel', '🐿️', 'Squirrel', '#E6B98A'],
  ['mouse', '🐭', 'Mouse', '#DCDCE6'], ['hamster', '🐹', 'Hamster', '#F5D0A9'], ['sheep', '🐑', 'Sheep', '#F0F0F0'],
  ['shark', '🦈', 'Shark', '#B0C4DE']
].map(([id, emoji, name, color]) => ({ id, emoji, name, color }));

export const avatarById = id => AVATARS.find(a => a.id === id) || null;
