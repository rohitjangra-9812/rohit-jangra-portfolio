import { useCallback, useEffect, useRef, useState } from 'react';
import {
  GREETING_PITCH,
  GREETING_RATE,
  GREETING_TEXT,
  GREETING_VOLUME,
  hasPlayedGreetingInSession,
  isGreetingMuted,
  markGreetingPlayedInSession,
  selectPreferredFemaleVoice,
  setGreetingMuted,
  shouldAutoPlayGreeting,
} from './voiceGreeting';

export interface VoiceGreetingState {
  supported: boolean;
  isSpeaking: boolean;
  isMuted: boolean;
  hasPlayed: boolean;
  replay: () => void;
  toggleMute: () => void;
}

const INTERACTION_EVENTS: Array<keyof WindowEventMap> = [
  'click',
  'touchend',
  'keydown',
];

function isSpeechSupported(): boolean {
  return (
    typeof window !== 'undefined' &&
    'speechSynthesis' in window &&
    typeof window.SpeechSynthesisUtterance !== 'undefined'
  );
}

export function useVoiceGreeting(): VoiceGreetingState {
  const [supported] = useState<boolean>(() => isSpeechSupported());
  const [isSpeaking, setIsSpeaking] = useState(false);
  const [isMuted, setIsMutedState] = useState<boolean>(() => isGreetingMuted());
  const [hasPlayed, setHasPlayed] = useState<boolean>(() => hasPlayedGreetingInSession());

  const mutedRef = useRef(isMuted);
  const playedRef = useRef(hasPlayed);
  const fallbackArmedRef = useRef(false);
  const startWatchdogRef = useRef<number | null>(null);
  const voicesTimerRef = useRef<number | null>(null);
  const activeUtteranceRef = useRef<SpeechSynthesisUtterance | null>(null);

  const clearTimers = useCallback(() => {
    if (startWatchdogRef.current !== null) {
      window.clearTimeout(startWatchdogRef.current);
      startWatchdogRef.current = null;
    }
    if (voicesTimerRef.current !== null) {
      window.clearTimeout(voicesTimerRef.current);
      voicesTimerRef.current = null;
    }
  }, []);

  const speakGreeting = useCallback(
    (options: { manual?: boolean; onBlocked?: () => void } = {}) => {
      if (!supported) return;
      if (!options.manual && (mutedRef.current || playedRef.current)) return;

      const synth = window.speechSynthesis;
      try {
        synth.cancel();
      } catch {
        // Ignore cancel errors in restricted environments
      }

      clearTimers();

      const utterance = new SpeechSynthesisUtterance(GREETING_TEXT);
      utterance.lang = 'en-US';
      utterance.rate = GREETING_RATE;
      utterance.pitch = GREETING_PITCH;
      utterance.volume = GREETING_VOLUME;

      const voices = synth.getVoices();
      const preferredVoice = selectPreferredFemaleVoice(voices);
      if (preferredVoice) {
        utterance.voice = preferredVoice;
        utterance.lang = preferredVoice.lang;
      }

      let started = false;
      activeUtteranceRef.current = utterance;

      utterance.onstart = () => {
        if (activeUtteranceRef.current !== utterance) return;
        started = true;
        fallbackArmedRef.current = false;
        if (startWatchdogRef.current !== null) {
          window.clearTimeout(startWatchdogRef.current);
          startWatchdogRef.current = null;
        }
        playedRef.current = true;
        setHasPlayed(true);
        setIsSpeaking(true);
        markGreetingPlayedInSession();
      };

      utterance.onend = () => {
        if (activeUtteranceRef.current !== utterance) return;
        activeUtteranceRef.current = null;
        setIsSpeaking(false);
      };

      utterance.onerror = () => {
        if (activeUtteranceRef.current !== utterance) return;
        activeUtteranceRef.current = null;
        setIsSpeaking(false);
        if (startWatchdogRef.current !== null) {
          window.clearTimeout(startWatchdogRef.current);
          startWatchdogRef.current = null;
        }
        if (!started && !options.manual && !playedRef.current && !mutedRef.current) {
          options.onBlocked?.();
        }
      };

      try {
        synth.speak(utterance);
      } catch {
        if (!options.manual && !playedRef.current && !mutedRef.current) {
          options.onBlocked?.();
        }
        return;
      }

      if (!options.manual) {
        // Some browsers silently swallow blocked speechSynthesis.speak() without firing onerror.
        startWatchdogRef.current = window.setTimeout(() => {
          startWatchdogRef.current = null;
          if (!started && !playedRef.current && !mutedRef.current && activeUtteranceRef.current === utterance) {
            activeUtteranceRef.current = null;
            try {
              synth.cancel();
            } catch {
              // Ignore
            }
            options.onBlocked?.();
          }
        }, 650);
      } else {
        // Explicit user click guarantees playback permission intent; record session flag immediately.
        playedRef.current = true;
        setHasPlayed(true);
        markGreetingPlayedInSession();
      }
    },
    [supported, clearTimers]
  );

  useEffect(() => {
    if (
      !shouldAutoPlayGreeting({
        supported,
        muted: mutedRef.current,
        alreadyPlayed: playedRef.current,
      })
    ) {
      return;
    }

    const synth = window.speechSynthesis;
    let disposed = false;

    const removeInteractionListeners = () => {
      for (const eventName of INTERACTION_EVENTS) {
        window.removeEventListener(eventName, handleFirstInteraction, true);
      }
    };

    const handleFirstInteraction = (event: Event) => {
      const target = event.target as HTMLElement | null;
      if (target?.closest?.('[data-voice-control="true"]')) {
        return;
      }
      if (disposed || !fallbackArmedRef.current) return;
      if (mutedRef.current || playedRef.current) {
        fallbackArmedRef.current = false;
        removeInteractionListeners();
        return;
      }

      fallbackArmedRef.current = false;
      removeInteractionListeners();
      speakGreeting({ manual: true });
    };

    const armFirstInteractionFallback = () => {
      if (disposed || fallbackArmedRef.current || playedRef.current || mutedRef.current) {
        return;
      }
      fallbackArmedRef.current = true;
      for (const eventName of INTERACTION_EVENTS) {
        window.addEventListener(eventName, handleFirstInteraction, {
          capture: true,
          passive: true,
        });
      }
    };

    let autoAttempted = false;
    const attemptAutoPlay = () => {
      if (disposed || autoAttempted || playedRef.current || mutedRef.current) {
        return;
      }
      autoAttempted = true;
      speakGreeting({
        manual: false,
        onBlocked: armFirstInteractionFallback,
      });
    };

    const handleVoicesChanged = () => {
      if (voicesTimerRef.current !== null) {
        window.clearTimeout(voicesTimerRef.current);
        voicesTimerRef.current = null;
      }
      attemptAutoPlay();
    };

    const availableVoices = synth.getVoices();
    if (availableVoices.length > 0) {
      attemptAutoPlay();
    } else {
      synth.addEventListener?.('voiceschanged', handleVoicesChanged);
      voicesTimerRef.current = window.setTimeout(() => {
        voicesTimerRef.current = null;
        attemptAutoPlay();
      }, 300);
    }

    return () => {
      disposed = true;
      fallbackArmedRef.current = false;
      synth.removeEventListener?.('voiceschanged', handleVoicesChanged);
      removeInteractionListeners();
      clearTimers();
    };
  }, [supported, speakGreeting, clearTimers]);

  const toggleMute = useCallback(() => {
    const nextMuted = !mutedRef.current;
    mutedRef.current = nextMuted;
    setIsMutedState(nextMuted);
    setGreetingMuted(nextMuted);

    if (nextMuted && supported) {
      fallbackArmedRef.current = false;
      clearTimers();
      activeUtteranceRef.current = null;
      setIsSpeaking(false);
      try {
        window.speechSynthesis.cancel();
      } catch {
        // Ignore
      }
    }
  }, [supported, clearTimers]);

  const replay = useCallback(() => {
    if (!supported) return;
    if (mutedRef.current) {
      mutedRef.current = false;
      setIsMutedState(false);
      setGreetingMuted(false);
    }
    fallbackArmedRef.current = false;
    speakGreeting({ manual: true });
  }, [supported, speakGreeting]);

  return {
    supported,
    isSpeaking,
    isMuted,
    hasPlayed,
    replay,
    toggleMute,
  };
}
