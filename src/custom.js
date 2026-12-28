// What the garage sells, and how it changes the auto.
export const SLOGANS = ['भोपाल की शान', 'माँ का आशीर्वाद', 'हॉर्न ओके प्लीज़', 'जलो मत, बराबरी करो', 'झीलों का राजा'];

export const CATALOG = [
  { group: 'Paint', slot: 'paint', items: [
    { id: 'green', name: 'Bhopal green', price: 0, body: 0x166534, canopy: 0xfacc15 },
    { id: 'black', name: 'Classic black-yellow', price: 300, body: 0x17171a, canopy: 0xfacc15 },
    { id: 'lake', name: 'Talaab blue', price: 300, body: 0x1d4ed8, canopy: 0xe2e8f0 },
    { id: 'rani', name: 'Rani pink', price: 400, body: 0xbe185d, canopy: 0xfde68a },
    { id: 'nawab', name: 'Nawabi maroon', price: 500, body: 0x6b1024, canopy: 0xd4a017 },
  ] },
  { group: 'Horn', slot: 'horn', items: [
    { id: 'classic', name: 'Company horn', price: 0 },
    { id: 'peepaa', name: 'Pee-paa', price: 150 },
    { id: 'bhonpu', name: 'Bulb bhonpu', price: 200 },
    { id: 'baraat', name: 'Baraat tune', price: 400 },
  ] },
  { group: 'Extras', slot: null, items: [
    { id: 'radio', name: 'Music system (B changes station)', price: 500 },
    { id: 'lights', name: 'Jhalar fairy lights', price: 250 },
    { id: 'seats', name: 'Gaddedar seats: riders mind jolts less', price: 600 },
    { id: 'shocks', name: 'New shock absorbers: less bump damage', price: 700 },
    { id: 'tune', name: 'Engine tuning: higher top speed', price: 800 },
  ] },
];

export const freshGarage = () => ({ owned: [], paint: 'green', horn: 'classic', slogan: 0 });

export const findItem = (id) => CATALOG.flatMap((g) => g.items.map((i) => ({ ...i, slot: g.slot }))).find((i) => i.id === id);
export const owns = (garage, id) => findItem(id)?.price === 0 || garage.owned.includes(id);
