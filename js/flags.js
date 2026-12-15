// Flags shown next to player names.

// Players with a custom flag image (file lives next to index.html).
const CUSTOM_FLAGS = {
  matsuba: { file: 'native-american-flag.webp', label: 'Indigenous Peoples of North America' },
  firexy: { file: 'gay-men-flag.webp', label: 'Gay Men Pride' },
  hydra: { file: 'super-straight-flag.png', label: 'Super Straight' },
  draconyx: { file: 'ohio-flag.webp', label: 'Ohio' },
  fusion425: { file: 'humilau-city-flag.png', label: 'Humilau City' },
  mathgenius: { file: 'dashword-flag.jpeg', label: 'Dashword' },
  blaze: { file: 'brat-flag.png', label: 'BRAT' },
  whitechocolate: { file: 'BLM-flag.jpeg', label: 'Black Lives Matter' },
  ghastly: { file: 'sprigatito-flag.jpeg', label: 'Sprigatito' },
  dreamlight: { file: 'mesmalie-flag.jpeg', label: 'Mesmalie' },
  jumanji: { file: 'assumption-flag.jpeg', label: 'Assumption University' },
  rectic: { file: 'emo-pride-flag.png', label: 'Emo Pride' },
  zenmode: { file: 'nazi-flag.webp', label: 'National Socialist German Workers Party' },
  hallow: { file: 'katy-tx-flag.jpeg', label: 'Katy, TX' },
  vertex: { file: 'kentucky-flag.jpeg', label: 'Kentucky' },
  zyphyr: { file: 'brewers-flag.jpeg', label: 'Milwaukee Brewers' },
  nothunter: { file: 'north-carolina-flag.webp', label: 'North Carolina' },
  jamar: { file: 'iowa-flag.webp', label: 'Iowa' }
};

// Everyone else gets a country flag (flag-icons classes). Format: [country code, display name].
const COUNTRY_FLAGS = {
  xeiro: ['il', 'Israel'],
  killer: ['de', 'Germany'],
  proudgiraffe: ['mx', 'Mexico'],
  iconic: ['jm', 'Jamaica'],
  thegoldenbo: ['kp', 'North Korea'],
  altaspooneus: ['mz', 'Mozambique'],
  milkisgood: ['cn', 'China'],
};
const DEFAULT_COUNTRY = ['us', 'United States'];

export function playerFlag(user) {
  const key = String(user || '').trim().toLocaleLowerCase();
  const custom = CUSTOM_FLAGS[key];
  if (custom) {
    return `<img class="player-flag custom-player-flag" src="${custom.file}" alt="${custom.label}" title="${custom.label}">`;
  }
  const [code, name] = COUNTRY_FLAGS[key] || DEFAULT_COUNTRY;
  return `<span class="fi fi-${code} player-flag" role="img" aria-label="${name} flag" title="${name}"></span>`;
}
