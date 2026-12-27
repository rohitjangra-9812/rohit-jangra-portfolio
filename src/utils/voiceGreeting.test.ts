import assert from 'node:assert/strict';
import test from 'node:test';
import {
  GREETING_MUTED_KEY,
  GREETING_SESSION_KEY,
  GREETING_TEXT,
  hasPlayedGreetingInSession,
  isGreetingMuted,
  markGreetingPlayedInSession,
  selectPreferredFemaleVoice,
  setGreetingMuted,
  shouldAutoPlayGreeting,
  type StorageLike,
  type VoiceLike,
} from './voiceGreeting.ts';

function createMemoryStorage(): StorageLike {
  const map = new Map<string, string>();
  return {
    getItem(key) {
      return map.has(key) ? (map.get(key) as string) : null;
    },
    setItem(key, value) {
      map.set(key, value);
    },
  };
}

test('selectPreferredFemaleVoice prefers natural English female voices over male voices', () => {
  const voices: VoiceLike[] = [
    { name: 'Google UK English Male', lang: 'en-GB' },
    { name: 'Microsoft David - English (United States)', lang: 'en-US' },
    { name: 'Microsoft Aria Online (Natural) - English (United States)', lang: 'en-US' },
    { name: 'Google Deutsch', lang: 'de-DE' },
  ];

  const selected = selectPreferredFemaleVoice(voices);
  assert.equal(selected?.name, 'Microsoft Aria Online (Natural) - English (United States)');
});

test('selectPreferredFemaleVoice prefers macOS Samantha when neural voices are absent', () => {
  const voices: VoiceLike[] = [
    { name: 'Daniel', lang: 'en-GB' },
    { name: 'Alex', lang: 'en-US' },
    { name: 'Samantha', lang: 'en-US' },
  ];

  const selected = selectPreferredFemaleVoice(voices);
  assert.equal(selected?.name, 'Samantha');
});

test('selectPreferredFemaleVoice returns null on empty list and keeps greeting copy exact', () => {
  assert.equal(selectPreferredFemaleVoice([]), null);
  assert.equal(GREETING_TEXT, "Welcome to Rohit Jangra's portfolio");
});

test('session storage helpers persist once-per-session flag and mute state cleanly', () => {
  const storage = createMemoryStorage();

  assert.equal(hasPlayedGreetingInSession(storage), false);
  assert.equal(isGreetingMuted(storage), false);

  markGreetingPlayedInSession(storage);
  assert.equal(hasPlayedGreetingInSession(storage), true);
  assert.equal(storage.getItem(GREETING_SESSION_KEY), 'true');

  setGreetingMuted(true, storage);
  assert.equal(isGreetingMuted(storage), true);
  assert.equal(storage.getItem(GREETING_MUTED_KEY), 'true');

  setGreetingMuted(false, storage);
  assert.equal(isGreetingMuted(storage), false);
});

test('shouldAutoPlayGreeting only returns true when supported, unmuted, and not yet played', () => {
  assert.equal(shouldAutoPlayGreeting({ supported: true, muted: false, alreadyPlayed: false }), true);
  assert.equal(shouldAutoPlayGreeting({ supported: false, muted: false, alreadyPlayed: false }), false);
  assert.equal(shouldAutoPlayGreeting({ supported: true, muted: true, alreadyPlayed: false }), false);
  assert.equal(shouldAutoPlayGreeting({ supported: true, muted: false, alreadyPlayed: true }), false);
});
