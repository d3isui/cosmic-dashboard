'use strict';
// Static v83 game knowledge used by the indexer and the API.

const JOBS = {
  0: 'Beginner', 100: 'Warrior', 110: 'Fighter', 111: 'Crusader', 112: 'Hero', 120: 'Page', 121: 'White Knight', 122: 'Paladin',
  130: 'Spearman', 131: 'Dragon Knight', 132: 'Dark Knight', 200: 'Magician', 210: 'Wizard (F/P)', 211: 'Mage (F/P)', 212: 'Arch Mage (F/P)',
  220: 'Wizard (I/L)', 221: 'Mage (I/L)', 222: 'Arch Mage (I/L)', 230: 'Cleric', 231: 'Priest', 232: 'Bishop', 300: 'Bowman',
  310: 'Hunter', 311: 'Ranger', 312: 'Bowmaster', 320: 'Crossbowman', 321: 'Sniper', 322: 'Marksman', 400: 'Thief', 410: 'Assassin',
  411: 'Hermit', 412: 'Night Lord', 420: 'Bandit', 421: 'Chief Bandit', 422: 'Shadower', 500: 'Pirate', 510: 'Brawler', 511: 'Marauder',
  512: 'Buccaneer', 520: 'Gunslinger', 521: 'Outlaw', 522: 'Corsair', 800: 'Maple Leaf Brigadier', 900: 'GM', 910: 'Super GM',
  1000: 'Noblesse', 1100: 'Dawn Warrior 1', 1110: 'Dawn Warrior 2', 1111: 'Dawn Warrior 3', 1112: 'Dawn Warrior 4',
  1200: 'Blaze Wizard 1', 1210: 'Blaze Wizard 2', 1211: 'Blaze Wizard 3', 1212: 'Blaze Wizard 4', 1300: 'Wind Archer 1',
  1310: 'Wind Archer 2', 1311: 'Wind Archer 3', 1312: 'Wind Archer 4', 1400: 'Night Walker 1', 1410: 'Night Walker 2',
  1411: 'Night Walker 3', 1412: 'Night Walker 4', 1500: 'Thunder Breaker 1', 1510: 'Thunder Breaker 2', 1511: 'Thunder Breaker 3',
  1512: 'Thunder Breaker 4', 2000: 'Legend', 2001: 'Evan (Beginner)', 2100: 'Aran 1', 2110: 'Aran 2', 2111: 'Aran 3', 2112: 'Aran 4',
  2200: 'Evan 1', 2210: 'Evan 2', 2211: 'Evan 3', 2212: 'Evan 4', 2213: 'Evan 5', 2214: 'Evan 6', 2215: 'Evan 7', 2216: 'Evan 8',
  2217: 'Evan 9', 2218: 'Evan 10',
};

const CLASSES = ['Beginner', 'Warrior', 'Magician', 'Bowman', 'Thief', 'Pirate'];

function jobClass(job) {
  if (job === 900 || job === 910) return 'GM';
  if (job === 800) return 'Beginner';
  const d = Math.floor(job / 100) % 10;
  return ['Beginner', 'Warrior', 'Magician', 'Bowman', 'Thief', 'Pirate'][d] ?? 'Beginner';
}

function jobBranch(job) {
  if (job >= 2000 && job < 2100) return 'Legend';
  if (job >= 2100 && job < 2200) return 'Aran';
  if (job >= 2200 && job < 2300) return 'Evan';
  if (job >= 1000 && job < 2000) return 'Cygnus';
  if (job >= 900) return 'GM';
  return 'Explorer';
}

function jobClassFromReq(reqJob) {
  if (reqJob === 0) return [...CLASSES];
  if (reqJob < 0) return ['Beginner'];
  const out = [];
  if (reqJob & 1) out.push('Warrior');
  if (reqJob & 2) out.push('Magician');
  if (reqJob & 4) out.push('Bowman');
  if (reqJob & 8) out.push('Thief');
  if (reqJob & 16) out.push('Pirate');
  return out;
}

const WEAPON_TYPES = {
  130: 'One-Handed Sword', 131: 'One-Handed Axe', 132: 'One-Handed Mace', 133: 'Dagger', 137: 'Wand', 138: 'Staff',
  140: 'Two-Handed Sword', 141: 'Two-Handed Axe', 142: 'Two-Handed Mace', 143: 'Spear', 144: 'Polearm', 145: 'Bow',
  146: 'Crossbow', 147: 'Claw', 148: 'Knuckle', 149: 'Gun', 170: 'Cash Weapon',
};

const CONSUME = {
  200: 'Potion', 201: 'Potion', 202: 'Potion', 203: 'Return Scroll', 204: 'Equip Scroll', 205: 'Cure', 206: 'Arrow',
  207: 'Throwing Star', 210: 'Summoning Sack', 212: 'Pet Food', 221: 'Transformation', 226: 'Pet Food', 227: 'Capture Item',
  228: 'Skill Book', 229: 'Mastery Book', 233: 'Bullet', 238: 'Monster Card', 243: 'Scripted Item', 250: 'Mount Food', 280: 'Skill Book',
};
const ETC = { 400: 'Monster Drop', 401: 'Mineral Ore', 402: 'Jewel Ore', 403: 'Quest Item', 413: 'Stimulator', 425: 'Maker Item', 426: 'Monster Crystal', 431: 'Coin / Ticket' };
const INSTALL = { 301: 'Chair', 399: 'Setup' };
const CASH = {
  501: 'Effect', 503: 'Store Permit', 504: 'Teleport Rock', 505: 'AP/SP Reset', 506: 'Item Tag / Seal', 507: 'Megaphone', 508: 'Kite',
  509: 'Note', 510: 'Jukebox', 512: 'Weather Effect', 513: 'Safety Charm', 514: 'Personal Shop', 515: 'Beauty Coupon', 516: 'Emotion',
  517: 'Pet Name Tag', 518: 'Water of Life', 520: 'Meso Bag', 521: 'EXP Coupon', 522: 'Gachapon Ticket', 523: 'Owl', 524: 'Pet Food',
  530: 'Morph', 536: 'Drop Coupon', 537: 'Chalkboard', 539: 'Avatar Megaphone', 540: 'Name Change', 545: 'Remote Shop', 552: 'Duey',
  557: 'Hammer',
};
const consumeCategory = (p) => CONSUME[p] ?? 'Other Use';
const etcCategory = (p) => ETC[p] ?? 'Other Etc';
const installCategory = (p) => INSTALL[p] ?? 'Setup';
const cashCategory = (p) => CASH[p] ?? 'Other Cash';

const REGIONS = {
  maple: 'Maple Island', victoria: 'Victoria Island', ossyria: 'Ossyria', elin: 'Ellinia Forest', weddingGL: 'Amoria',
  MasteriaGL: 'Masteria', HalloweenGL: 'Halloween', jp: 'Zipangu', etc: 'Misc', event: 'Event', singapore: 'Singapore',
  CN: 'China', TW: 'Taiwan', thai: 'Thailand', GL: 'Global', aran: 'Rien', evan: 'Evan', temple: 'Temple of Time',
};

const ELEMENTS = { F: 'Fire', I: 'Ice', L: 'Lightning', S: 'Poison', H: 'Holy', D: 'Dark', P: 'Physical' };

module.exports = {
  JOBS, CLASSES, jobClass, jobBranch, jobClassFromReq, WEAPON_TYPES, REGIONS, ELEMENTS,
  consumeCategory, etcCategory, installCategory, cashCategory,
};
