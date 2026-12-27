export const GREETING_TEXT = "Welcome to Rohit Jangra's portfolio";
export const GREETING_SESSION_KEY = 'rohit_portfolio_welcome_spoken_v1';
export const GREETING_MUTED_KEY = 'rohit_portfolio_welcome_muted_v1';
export const GREETING_RATE = 0.92;
export const GREETING_PITCH = 1.05;
export const GREETING_VOLUME = 0.9;

export interface VoiceLike {
  name: string;
  lang: string;
  default?: boolean;
  localService?: boolean;
}

export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

const PREFERRED_FEMALE_NAMES = [
  'aria',
  'jenny',
  'sonia',
  'libby',
  'michelle',
  'emma',
  'ava',
  'samantha',
  'karen',
  'moira',
  'tessa',
  'serena',
  'allison',
  'susan',
  'victoria',
  'fiona',
  'martha',
  'hazel',
  'zira',
  'neerja',
  'aditi',
  'veena',
  'neha',
  'priya',
  'google uk english female',
  'google us english',
];

const MALE_NAME_HINTS = [
  'male',
  'man',
  'boy',
  'daniel',
  'alex',
  'fred',
  'david',
  'mark',
  'guy',
  'ryan',
  'george',
  'oliver',
  'arthur',
  'thomas',
  'ralph',
  'bruce',
  'junior',
  'albert',
  'aaron',
  'nathan',
  'eric',
  'christopher',
  'steffan',
  'rishi',
  'prabhat',
];

const QUALITY_HINTS = ['natural', 'neural', 'online', 'enhanced', 'premium', 'siri', 'google'];

function scoreVoice(voice: VoiceLike): number {
  const name = voice.name.toLowerCase();
  const lang = voice.lang.toLowerCase();

  let score = 0;

  if (lang.startsWith('en-')) {
    score += 40;
    if (lang === 'en-in' || lang === 'en-gb' || lang === 'en-us') {
      score += 10;
    }
  } else if (lang === 'en') {
    score += 35;
  } else {
    score -= 100;
  }

  const isExplicitFemale = name.includes('female') || name.includes('woman');
  const isExplicitMale =
    /\bmale\b/.test(name) || MALE_NAME_HINTS.some((hint) => new RegExp(`\\b${hint}\\b`).test(name));

  if (isExplicitFemale) {
    score += 65;
  }

  const preferredIndex = PREFERRED_FEMALE_NAMES.findIndex((hint) => name.includes(hint));
  if (preferredIndex !== -1) {
    score += 60 - Math.min(preferredIndex, 25);
  }

  if (isExplicitMale && !isExplicitFemale) {
    score -= 80;
  }

  if (QUALITY_HINTS.some((hint) => name.includes(hint))) {
    score += 18;
  }

  if (voice.localService === false) {
    score += 5;
  }

  return score;
}

/**
 * Selects the best available soft, natural-sounding English female voice
 * from the browser's SpeechSynthesis voice list.
 */
export function selectPreferredFemaleVoice<T extends VoiceLike>(voices: T[]): T | null {
  if (!voices || voices.length === 0) {
    return null;
  }

  let bestVoice = voices[0];
  let bestScore = scoreVoice(bestVoice);

  for (let i = 1; i < voices.length; i += 1) {
    const candidate = voices[i];
    const candidateScore = scoreVoice(candidate);
    if (candidateScore > bestScore) {
      bestVoice = candidate;
      bestScore = candidateScore;
    }
  }

  return bestVoice;
}

function getSafeSessionStorage(storage?: StorageLike | null): StorageLike | null {
  if (storage !== undefined) {
    return storage;
  }
  try {
    if (typeof window !== 'undefined' && window.sessionStorage) {
      return window.sessionStorage;
    }
  } catch {
    return null;
  }
  return null;
}

export function hasPlayedGreetingInSession(storage?: StorageLike | null): boolean {
  const store = getSafeSessionStorage(storage);
  if (!store) return false;
  try {
    return store.getItem(GREETING_SESSION_KEY) === 'true';
  } catch {
    return false;
  }
}

export function markGreetingPlayedInSession(storage?: StorageLike | null): void {
  const store = getSafeSessionStorage(storage);
  if (!store) return;
  try {
    store.setItem(GREETING_SESSION_KEY, 'true');
  } catch {
    // Ignore storage quota/privacy mode errors
  }
}

export function isGreetingMuted(storage?: StorageLike | null): boolean {
  const store = getSafeSessionStorage(storage);
  if (!store) return false;
  try {
    return store.getItem(GREETING_MUTED_KEY) === 'true';
  } catch {
    return false;
  }
}

export function setGreetingMuted(muted: boolean, storage?: StorageLike | null): void {
  const store = getSafeSessionStorage(storage);
  if (!store) return;
  try {
    store.setItem(GREETING_MUTED_KEY, muted ? 'true' : 'false');
  } catch {
    // Ignore storage quota/privacy mode errors
  }
}

export function shouldAutoPlayGreeting(params: {
  supported: boolean;
  muted: boolean;
  alreadyPlayed: boolean;
}): boolean {
  return params.supported && !params.muted && !params.alreadyPlayed;
}
