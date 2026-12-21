// The numbers from the design ("Teams, places and countries" and "The clock").
// No DOM here: the tests import this file in Node.

export const TEAM = {
  1: { places: 3, countries: 3, wrong: 1 },
  2: { places: 4, countries: 3, wrong: 1 },
  3: { places: 3, countries: 4, wrong: 2 },
  4: { places: 4, countries: 4, wrong: 2 },
};

export const COST = { visit: 1, travel: 3, wrongCountry: 6, ask: 3, wrongArrest: 3 };

export const START_HOUR = 9; // Monday 9 AM

export const deadline = size => TEAM[size].countries * (TEAM[size].places + COST.travel) + 6;

const DAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];

// hours since Monday 9 AM → "Tuesday 3 PM"
export function clockText(hours) {
  const t = START_HOUR + hours;
  const day = DAYS[Math.floor(t / 24) % 7];
  const h = ((t % 24) + 24) % 24;
  const h12 = h % 12 === 0 ? 12 : h % 12;
  return `${day} ${h12} ${h < 12 ? 'AM' : 'PM'}`;
}

// Who is in charge of each place: places are shared out in turn (size 2: two places each).
export const ownerOf = (placeIndex, size) => placeIndex % size;
