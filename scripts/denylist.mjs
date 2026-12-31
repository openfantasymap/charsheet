// Words the kits, docs and strings must never contain (franchise and product names), kept as salted
// SHA-256 prefixes so the list itself names nothing. A text is split into lowercase letter runs; each
// word, and each pair of neighbouring words, is hashed and looked up. To add a word, hash
// "starships-deny:<word>" (lowercase; a pair as "<word> <word>"), keep the first 16 hex digits.
import { createHash } from 'node:crypto';

const LISTS = {
  "ship3d": [
    "103045d46938deea",
    "2398921a42cca235",
    "26896ba491041fcb",
    "2c38b12045368ca5",
    "38028cde8aadedba",
    "426693628acc37a5",
    "436d7a904b74a0a6",
    "555916f42a72c8b6",
    "589296b7296d0ebf",
    "661602d840966d5c",
    "6a865deca41eecfc",
    "76c5678d92604bfa",
    "8869a2b7036970a3",
    "88af3d2710e3645c",
    "895ec36b32f27b7e",
    "8bc6a4b098dfe71f",
    "94afbb48886aef1e",
    "9d31213d0183f6a3",
    "9dd25c72ffdabce3",
    "a0819727883e1c6c",
    "a3b25cbdba15ef98",
    "a8dc101b470d5b36",
    "a9aab50443da0706",
    "b4beeaa52a512f62",
    "b770dc1ccaac1b6e",
    "bebf6dad9df03f33",
    "c548c482d56f9d97",
    "ce5a60c47b514dc6",
    "d6a626547509130f",
    "daa03d6e02743b10",
    "efb5a3092edf3815",
    "f09b10b627576acf",
    "f8a99356b2db7108",
    "fd6850f4efd1b8bd"
  ],
  "kits2": [
    "181e321db847f575",
    "2398921a42cca235",
    "26896ba491041fcb",
    "2737c74daddb291d",
    "2c38b12045368ca5",
    "3abeba94d97d40e0",
    "589296b7296d0ebf",
    "661602d840966d5c",
    "69c3517ca8325d38",
    "716199d665fa6f25",
    "76c5678d92604bfa",
    "84961be502aeaca4",
    "85346799007ff86e",
    "8869a2b7036970a3",
    "88af3d2710e3645c",
    "895ec36b32f27b7e",
    "8bc6a4b098dfe71f",
    "8bf78184a76ec1ac",
    "94afbb48886aef1e",
    "9dd25c72ffdabce3",
    "a0819727883e1c6c",
    "a3b25cbdba15ef98",
    "a8dc101b470d5b36",
    "b770dc1ccaac1b6e",
    "bebf6dad9df03f33",
    "c548c482d56f9d97",
    "ce5a60c47b514dc6",
    "d6a626547509130f",
    "ee38e71638cbb3c2",
    "f09b10b627576acf",
    "f7201e1f022f462a",
    "f8a99356b2db7108",
    "fcba910045d31624"
  ],
  "shipyard": [
    "2398921a42cca235",
    "26896ba491041fcb",
    "2c38b12045368ca5",
    "38028cde8aadedba",
    "426693628acc37a5",
    "555916f42a72c8b6",
    "661602d840966d5c",
    "8869a2b7036970a3",
    "895ec36b32f27b7e",
    "9dd25c72ffdabce3",
    "a0819727883e1c6c",
    "a3b25cbdba15ef98",
    "bebf6dad9df03f33",
    "c548c482d56f9d97",
    "ce5a60c47b514dc6"
  ],
  "code": [
    "2c38b12045368ca5",
    "426693628acc37a5",
    "76c5678d92604bfa",
    "9dd25c72ffdabce3",
    "efb5a3092edf3815"
  ]
};

const h = (w) => createHash('sha256').update('starships-deny:' + w).digest('hex').slice(0, 16);

/** The denied words found in `text` (as hashes, so a failure still names nothing): [] when clean. */
export function denied(text, list = 'ship3d') {
  const set = new Set(LISTS[list]);
  const words = String(text).toLowerCase().split(/[^a-z]+/).filter(Boolean);
  const hits = new Set();
  for (let i = 0; i < words.length; i++) {
    const one = h(words[i]);
    if (set.has(one)) hits.add(one);
    if (i + 1 < words.length) { const two = h(words[i] + ' ' + words[i + 1]); if (set.has(two)) hits.add(two); }
  }
  return [...hits];
}
