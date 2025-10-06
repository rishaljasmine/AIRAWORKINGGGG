
import React, { useRef, useEffect, useState } from 'react';

// Minimal ambient typings for Web Speech API to satisfy TS without external types
type WebkitSpeechRecognition = any;
type BrowserSpeechRecognition = any;
type BrowserSpeechRecognitionEvent = any;

interface InputBarProps {
  userInput: string;
  setUserInput: (value: string) => void;
  onSubmit: (query: string) => void;
  isLoading: boolean;
  isFloating: boolean;
  onInterrupt: () => void;
  onOmit: () => void;
}

export const InputBar: React.FC<InputBarProps> = ({
  userInput,
  setUserInput,
  onSubmit,
  isLoading,
  isFloating,
  onInterrupt,
  onOmit,
}) => {
  const inputRef = useRef<HTMLInputElement>(null);
  const [isListening, setIsListening] = useState<boolean>(false);
  const recognitionRef = useRef<BrowserSpeechRecognition | null>(null);
  const voiceFinalRef = useRef<string>("");
  const voiceInterimRef = useRef<string>("");
  const listenTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const listenDeadlineRef = useRef<number>(0);

  useEffect(() => {
    const SpeechRecognitionImpl: WebkitSpeechRecognition | undefined =
      (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;

    if (!SpeechRecognitionImpl) {
      console.warn('[voice] Web Speech API not supported in this browser.');
      return;
    }

    const recog = new (SpeechRecognitionImpl as any)();
    // Keep mic open and stream results; we manage our own 15s window
    recog.continuous = true;
    recog.interimResults = true;
    recog.maxAlternatives = 1;
    recog.lang = navigator.language || 'en-US';

    recog.onstart = () => {
      console.debug('[voice] recognition started');
      voiceFinalRef.current = '';
      voiceInterimRef.current = '';
      setIsListening(true);
    };
    recog.onend = () => {
      console.debug('[voice] recognition ended');
      setIsListening(false);
      const now = Date.now();
      const beforeDeadline = now < listenDeadlineRef.current;
      // If it ended early and we still want to listen, restart until deadline
      if (beforeDeadline && listenDeadlineRef.current > 0) {
        try {
          console.debug('[voice] restarting recognition before deadline');
          (recognitionRef.current as any)?.start();
          setIsListening(true);
          return;
        } catch (e) {
          console.warn('[voice] restart failed', e);
        }
      }
      // Finalize submission if we've stopped listening (timeout or user stop)
      const finalUtterance = voiceFinalRef.current.trim();
      if (finalUtterance.length > 0) {
        console.debug('[voice] submitting final utterance:', finalUtterance);
        onSubmit(finalUtterance);
      } else {
        console.debug('[voice] no final utterance to submit');
      }
    };
    recog.onerror = (e: any) => {
      console.error('[voice] recognition error', e);
      setIsListening(false);
    };
    recog.onresult = (event: BrowserSpeechRecognitionEvent) => {
      let interim = '';
      // Append newly finalized segments to persistent buffer
      for (let i = event.resultIndex; i < event.results.length; i++) {
        const transcript = event.results[i][0].transcript;
        if (event.results[i].isFinal) {
          voiceFinalRef.current = (voiceFinalRef.current + ' ' + transcript).trim();
        } else {
          interim += transcript;
        }
      }
      voiceInterimRef.current = interim.trim();
      const preview = (voiceFinalRef.current + (voiceInterimRef.current ? ' ' + voiceInterimRef.current : '')).trim();
      console.debug('[voice] preview text:', preview);
      setUserInput(preview);
    };

    recognitionRef.current = recog as any;

    return () => {
      try {
        recog.stop();
      } catch {}
      recognitionRef.current = null;
    };
  }, [setUserInput, userInput]);

  const stopListening = () => {
    console.debug('[voice] stop requested');
    if (listenTimeoutRef.current) {
      clearTimeout(listenTimeoutRef.current);
      listenTimeoutRef.current = null;
    }
    listenDeadlineRef.current = 0;
    try { (recognitionRef.current as any)?.stop(); } catch (e) { console.error('[voice] stop error', e); }
  };

  const startListening = () => {
    console.debug('[voice] start requested (15s window)');
    voiceFinalRef.current = '';
    voiceInterimRef.current = '';
    listenDeadlineRef.current = Date.now() + 15000; // 15 seconds
    if (listenTimeoutRef.current) clearTimeout(listenTimeoutRef.current);
    listenTimeoutRef.current = setTimeout(() => {
      console.debug('[voice] 15s window elapsed, stopping');
      stopListening();
    }, 15000);
    try { (recognitionRef.current as any)?.start(); } catch (e) { console.error('[voice] start error', e); }
    if (inputRef.current) inputRef.current.focus();
  };

  const toggleListening = () => {
    const recog = recognitionRef.current as any;
    if (!recog) {
      console.warn('[voice] recognition not initialized');
      return;
    }
    if (isListening) {
      stopListening();
    } else {
      startListening();
    }
  };

  const handleFormSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    onSubmit(userInput);
  };
  
  const handleInterruptClick = () => {
      onInterrupt();
      if(inputRef.current) {
          inputRef.current.focus();
      }
  }

  return (
    <div className="w-full max-w-3xl p-4 z-30">
      <div className="bg-gray-800 border border-gray-700 rounded-lg shadow-xl p-2 flex items-center space-x-2">
        <input
          ref={inputRef}
          type="text"
          value={userInput}
          onChange={(e) => setUserInput(e.target.value)}
          placeholder={isLoading ? "Thinking..." : "Ask about a science topic..."}
          className="flex-grow bg-transparent text-white placeholder-gray-500 focus:outline-none px-3 py-2"
          disabled={isLoading}
          onKeyDown={(e) => e.key === 'Enter' && handleFormSubmit(e)}
        />
        {!isFloating && (
          <button
            onClick={toggleListening}
            className={`px-3 py-2 rounded-md font-semibold transition-colors duration-200 disabled:opacity-50 ${isListening ? 'bg-red-500 text-white hover:bg-red-400' : 'bg-purple-500 text-white hover:bg-purple-400'}`}
            disabled={isLoading}
            aria-label={isListening ? 'Stop voice input' : 'Start voice input'}
          >
            {isListening ? 'Stop' : 'Speak'}
          </button>
        )}
        {isFloating ? (
          <>
            <button
              onClick={handleInterruptClick}
              className="px-4 py-2 bg-yellow-500 text-black font-semibold rounded-md hover:bg-yellow-400 transition-colors duration-200 disabled:opacity-50"
              disabled={isLoading}
              aria-label="Interrupt the teacher and ask a question"
            >
              Interrupt
            </button>
            <button
              onClick={onOmit}
              className="px-4 py-2 bg-blue-500 text-white font-semibold rounded-md hover:bg-blue-400 transition-colors duration-200 disabled:opacity-50"
              disabled={isLoading}
              aria-label="Show the teacher's full response immediately"
            >
              Show All
            </button>
          </>
        ) : (
          <button
            onClick={handleFormSubmit}
            className="px-4 py-2 bg-green-500 text-white font-semibold rounded-md hover:bg-green-400 transition-colors duration-200 disabled:opacity-50 disabled:cursor-not-allowed"
            disabled={isLoading || !userInput.trim()}
            aria-label="Send your message to the teacher"
          >
            {isLoading ? (
              <svg className="animate-spin h-5 w-5 text-white" xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24">
                <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4"></circle>
                <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"></path>
              </svg>
            ) : "Send"}
          </button>
        )}
      </div>
    </div>
  );
};
