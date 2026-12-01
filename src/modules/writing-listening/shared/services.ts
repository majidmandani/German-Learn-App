/**
 * Integration points for the two capabilities that are **not implemented yet**:
 * AI writing evaluation and speech recognition.
 *
 * These are contracts only. Nothing here fabricates a score, a correction or a
 * transcript — calling an unavailable capability fails loudly so the UI can
 * say plainly that it is unavailable instead of pretending it works.
 */

export type EvaluationOutcome =
  | "correct"
  | "incorrect"
  | "needs_review"
  | "not_evaluated";

export interface EvaluationRequest {
  section: "story" | "dictation" | "qa";
  cefrLevel: string;
  /** The prompt / question / source sentence the learner responded to. */
  prompt: string;
  /** The learner's own text. */
  submission: string;
}

export interface EvaluationCorrection {
  original: string;
  corrected: string;
  note: string;
}

export interface EvaluationResult {
  evaluation: EvaluationOutcome;
  /** Null when no reliable score can be produced. */
  score: number | null;
  feedback: string;
  corrections: EvaluationCorrection[];
}

export class CapabilityUnavailableError extends Error {
  readonly capability: string;
  constructor(capability: string) {
    super(`${capability} is not implemented yet in this build.`);
    this.name = "CapabilityUnavailableError";
    this.capability = capability;
  }
}

/** Future AI evaluation. Swap in a real implementation when one exists. */
export interface WritingEvaluator {
  readonly isAvailable: boolean;
  readonly name: string;
  evaluate(request: EvaluationRequest): Promise<EvaluationResult>;
}

export const UNAVAILABLE_EVALUATOR: WritingEvaluator = {
  isAvailable: false,
  name: "not-configured",
  evaluate: async () => {
    throw new CapabilityUnavailableError("AI writing evaluation");
  },
};

export interface SpeechRequest {
  cefrLevel: string;
  prompt: string;
}

export interface SpeechResult {
  transcript: string;
  confidence: number | null;
}

/** Future speech-to-text. Nothing pretends to transcribe today. */
export interface SpeechRecognizer {
  readonly isAvailable: boolean;
  readonly name: string;
  transcribe(request: SpeechRequest): Promise<SpeechResult>;
}

export const UNAVAILABLE_SPEECH: SpeechRecognizer = {
  isAvailable: false,
  name: "not-configured",
  transcribe: async () => {
    throw new CapabilityUnavailableError("Speech recognition");
  },
};

/** The evaluator/speech slots the module is wired to today. */
export function getEvaluator(): WritingEvaluator {
  return UNAVAILABLE_EVALUATOR;
}

export function getSpeechRecognizer(): SpeechRecognizer {
  return UNAVAILABLE_SPEECH;
}
