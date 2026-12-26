import {
  useEffect,
  useRef,
  useState,
} from "react";

import {
  Mic,
  MicOff,
  Volume2,
  VolumeX,
} from "lucide-react";

import "../../styles/voice.css";

// Browser speech recognition interfaces.

interface RecognitionAlternative {
  transcript: string;
  confidence: number;
}

interface RecognitionResult {
  readonly isFinal: boolean;
  readonly length: number;
  readonly [index: number]: RecognitionAlternative;
}

interface RecognitionEvent {
  readonly resultIndex: number;

  readonly results: {
    readonly length: number;
    readonly [index: number]: RecognitionResult;
  };
}

interface RecognitionError {
  error: string;
}

interface BrowserRecognition {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  maxAlternatives: number;

  onstart: (() => void) | null;

  onresult:
    | ((event: RecognitionEvent) => void)
    | null;

  onerror:
    | ((event: RecognitionError) => void)
    | null;

  onend: (() => void) | null;

  start(): void;
  stop(): void;
  abort(): void;
}

type RecognitionConstructor =
  new () => BrowserRecognition;

type SpeechWindow = Window & {
  SpeechRecognition?: RecognitionConstructor;
  webkitSpeechRecognition?: RecognitionConstructor;
};

interface VoiceControlsProps {
  busy: boolean;
  latestReply: string;
  onTranscript: (text: string) => void;
}

function getRecognitionConstructor():
  RecognitionConstructor | undefined {
  if (typeof window === "undefined") {
    return undefined;
  }

  const browser = window as SpeechWindow;

  return (
    browser.SpeechRecognition ??
    browser.webkitSpeechRecognition
  );
}

function prepareSpokenText(text: string): string {
  return text
    .replace(/```[\s\S]*?```/g, " ")
    .replace(/\[([^\]]+)\]\([^)]+\)/g, "$1")
    .replace(/https?:\/\/\S+/g, " ")
    .replace(
      /\b[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\b/gi,
      " "
    )
    .replace(/₹\s*([\d,]+)/g, "$1 rupees")
    .replace(/×/g, " times ")
    .replace(/[*_#`|]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function recognitionErrorMessage(
  error: string
): string {
  switch (error) {
    case "not-allowed":
    case "service-not-allowed":
      return "Allow microphone access in your browser settings.";

    case "audio-capture":
      return "No microphone was detected.";

    case "no-speech":
      return "I could not hear you. Please try again.";

    case "network":
      return "Speech recognition is unavailable. Check your connection.";

    case "language-not-supported":
      return "This speech recognition language is unavailable.";

    case "aborted":
      return "";

    default:
      return "Voice input failed. Please try again or type your message.";
  }
}

export default function VoiceControls({
  busy,
  latestReply,
  onTranscript,
}: VoiceControlsProps) {
  const [listening, setListening] =
    useState(false);

  const [speaking, setSpeaking] =
    useState(false);

  const [interim, setInterim] =
    useState("");

  const [notice, setNotice] =
    useState("");

  const [error, setError] =
    useState("");

  const recognitionRef =
    useRef<BrowserRecognition | null>(null);

  const utteranceRef =
    useRef<SpeechSynthesisUtterance | null>(null);

  const recognitionAvailable =
    Boolean(getRecognitionConstructor());

  const speechAvailable =
    typeof window !== "undefined" &&
    "speechSynthesis" in window &&
    "SpeechSynthesisUtterance" in window;

  useEffect(() => {
    return () => {
      const recognition =
        recognitionRef.current;

      recognitionRef.current = null;

      if (recognition) {
        recognition.onstart = null;
        recognition.onresult = null;
        recognition.onerror = null;
        recognition.onend = null;

        recognition.abort();
      }

      const utterance =
        utteranceRef.current;

      utteranceRef.current = null;

      if (utterance) {
        utterance.onend = null;
        utterance.onerror = null;

        window.speechSynthesis.cancel();
      }
    };
  }, []);

  function stopSpeaking(): void {
    const utterance =
      utteranceRef.current;

    utteranceRef.current = null;

    if (utterance) {
      utterance.onend = null;
      utterance.onerror = null;
    }

    if (speechAvailable) {
      window.speechSynthesis.cancel();
    }

    setSpeaking(false);
    setNotice("");
  }

  function toggleSpeech(): void {
    if (speaking) {
      stopSpeaking();
      return;
    }

    if (
      busy ||
      listening ||
      !latestReply.trim()
    ) {
      return;
    }

    setError("");
    setNotice("");

    if (!speechAvailable) {
      setError(
        "Spoken replies are unavailable in this browser."
      );

      return;
    }

    const spokenText =
      prepareSpokenText(latestReply);

    if (!spokenText) {
      setError(
        "There is no readable reply yet."
      );

      return;
    }

    try {
      window.speechSynthesis.cancel();

      const utterance =
        new SpeechSynthesisUtterance(spokenText);

      utterance.lang = "en-IN";
      utterance.rate = 0.95;
      utterance.pitch = 1;
      utterance.volume = 1;

      utteranceRef.current = utterance;

      utterance.onend = () => {
        if (utteranceRef.current !== utterance) {
          return;
        }

        utteranceRef.current = null;

        setSpeaking(false);
        setNotice("");
      };

      utterance.onerror = () => {
        if (utteranceRef.current !== utterance) {
          return;
        }

        utteranceRef.current = null;

        setSpeaking(false);
        setNotice("");

        setError(
          "Unable to play this reply."
        );
      };

      setSpeaking(true);
      setNotice("Genie is speaking…");

      window.speechSynthesis.speak(
        utterance
      );
    } catch {
      utteranceRef.current = null;

      setSpeaking(false);

      setError(
        "Spoken replies are unavailable."
      );
    }
  }

  function toggleListening(): void {
    if (recognitionRef.current) {
      try {
        recognitionRef.current.stop();
      } catch {
        recognitionRef.current = null;
        setListening(false);
      }

      return;
    }

    if (busy) {
      return;
    }

    setError("");
    setNotice("");
    setInterim("");

    const Recognition =
      getRecognitionConstructor();

    if (!Recognition) {
      setError(
        "Voice input is unavailable in this browser."
      );

      return;
    }

    if (!window.isSecureContext) {
      setError(
        "Voice input requires HTTPS or localhost."
      );

      return;
    }

    stopSpeaking();

    try {
      const recognition =
        new Recognition();

      recognition.lang = "en-IN";

      recognition.continuous = false;

      recognition.interimResults = true;

      recognition.maxAlternatives = 1;

      recognitionRef.current =
        recognition;

      let completed = false;

      recognition.onstart = () => {
        if (
          recognitionRef.current !==
          recognition
        ) {
          return;
        }

        setListening(true);

        setNotice(
          "Listening… Tell Genie what you want."
        );
      };

      recognition.onresult = (event) => {
        if (
          recognitionRef.current !==
            recognition ||
          completed
        ) {
          return;
        }

        let finalText = "";
        let temporaryText = "";

        for (
          let index = 0;
          index < event.results.length;
          index++
        ) {
          const result =
            event.results[index];

          if (!result || !result[0]) {
            continue;
          }

          const transcript =
            result[0].transcript;

          if (result.isFinal) {
            finalText += `${transcript} `;
          } else {
            temporaryText += `${transcript} `;
          }
        }

        setInterim(
          temporaryText.trim()
        );

        const message =
          finalText.trim();

        if (!message) {
          return;
        }

        completed = true;

        setInterim("");

        if (message.length > 2000) {
          setError(
            "Voice message exceeds 2,000 characters."
          );

          setNotice("");

          return;
        }

        // Populate the editable draft only.
        // Never send an order or approval automatically.

        onTranscript(message);

        setNotice(
          "Voice captured. Review your message and press Send."
        );
      };

      recognition.onerror = (event) => {
        if (
          recognitionRef.current !==
          recognition
        ) {
          return;
        }

        setListening(false);
        setInterim("");
        setNotice("");

        setError(
          recognitionErrorMessage(
            event.error
          )
        );
      };

      recognition.onend = () => {
        if (
          recognitionRef.current !==
          recognition
        ) {
          return;
        }

        recognitionRef.current = null;

        setListening(false);
        setInterim("");

        if (!completed) {
          setNotice("");
        }
      };

      setListening(true);

      recognition.start();
    } catch {
      recognitionRef.current = null;

      setListening(false);
      setInterim("");
      setNotice("");

      setError(
        "Unable to start voice recognition."
      );
    }
  }

  return (
    <section
      className="voice-controls"
      aria-label="Voice ordering controls"
    >
      <div className="voice-actions">
        <button
          type="button"
          className={
            listening
              ? "voice-button voice-button-active"
              : "voice-button"
          }
          onClick={toggleListening}
          disabled={
            !recognitionAvailable ||
            (busy && !listening)
          }
          aria-pressed={listening}
          aria-label={
            listening
              ? "Stop listening"
              : "Start voice input"
          }
          title={
            recognitionAvailable
              ? "Speak your food order"
              : "Voice input unavailable"
          }
        >
          {listening ? (
            <MicOff size={17} />
          ) : (
            <Mic size={17} />
          )}

          <span>
            {listening
              ? "Stop listening"
              : "Speak"}
          </span>
        </button>

        <button
          type="button"
          className={
            speaking
              ? "voice-button voice-speaking"
              : "voice-button"
          }
          onClick={toggleSpeech}
          disabled={
            !speechAvailable ||
            (!speaking &&
              (
                busy ||
                listening ||
                !latestReply.trim()
              ))
          }
          aria-pressed={speaking}
          aria-label={
            speaking
              ? "Stop spoken reply"
              : "Read latest Genie reply"
          }
        >
          {speaking ? (
            <VolumeX size={17} />
          ) : (
            <Volume2 size={17} />
          )}

          <span>
            {speaking
              ? "Stop audio"
              : "Read aloud"}
          </span>
        </button>

        {listening && (
          <div
            className="voice-wave"
            aria-hidden="true"
          >
            <span />
            <span />
            <span />
            <span />
            <span />
          </div>
        )}
      </div>

      {interim && (
        <p className="voice-transcript">
          {interim}
        </p>
      )}

      {notice && (
        <p
          className="voice-notice"
          role="status"
        >
          {notice}
        </p>
      )}

      {error && (
        <p
          className="voice-error"
          role="alert"
        >
          {error}
        </p>
      )}

      {!recognitionAvailable && (
        <p className="voice-notice">
          Voice input is unavailable in this
          browser. You can continue typing.
        </p>
      )}
    </section>
  );
}