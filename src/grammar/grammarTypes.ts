/**
 * Grammar interface DTOs.
 *
 * Dependency-free so components can import them without pulling the database
 * driver into the browser bundle (same rule as `searchTypes` / `entryTypes`).
 */

export type GrammarProgressStatus = "not_started" | "in_progress" | "completed";

export interface GrammarLevelView {
  code: string;
  title: string;
  description: string | null;
  topicCount: number;
  completedCount: number;
}

export interface GrammarCategoryView {
  id: string;
  name: string;
  description: string | null;
  levelCode: string;
  topicCount: number;
  completedCount: number;
}

export interface GrammarTopicSummary {
  slug: string;
  name: string;
  germanTerms: string[];
  levelCode: string;
  levelTitle: string;
  categoryId: string;
  categoryName: string;
  shortDescription: string | null;
  difficulty: number;
  contentStatus: string;
  progress: GrammarProgressStatus;
  hasExplanation: boolean;
  hasExamples: boolean;
  hasMistakes: boolean;
  /** Set when the topic was reached through a search, to show why it matched. */
  matchedBy?: "name" | "german" | "description" | "explanation";
}

export interface GrammarExplanationView {
  english: string;
  germanTerminology: string | null;
  whenWhy: string | null;
  formula: string | null;
  conditions: string | null;
  exceptions: string | null;
  source: GrammarSourceRef | null;
}

export interface GrammarSourceRef {
  name: string;
  license: string;
  attribution: string;
  url: string | null;
}

export interface GrammarExampleView {
  german: string;
  english: string | null;
  explanation: string | null;
  highlight: string | null;
  source: GrammarSourceRef | null;
}

export interface GrammarMistakeView {
  incorrect: string;
  correct: string;
  explanation: string;
  ruleText: string | null;
}

export interface GrammarRelationView {
  type: string;
  slug: string;
  name: string;
  levelCode: string;
}

export interface GrammarLesson {
  topic: GrammarTopicSummary;
  explanation: GrammarExplanationView | null;
  examples: GrammarExampleView[];
  mistakes: GrammarMistakeView[];
  prerequisites: GrammarRelationView[];
  related: GrammarRelationView[];
}

export interface GrammarSearchResult extends GrammarTopicSummary {
  matchedBy: "name" | "german" | "description" | "explanation";
}

/** Aggregate exercise/mastery statistics for the module page. */
export interface GrammarStats {
  exercisesCompleted: number;
  /** Overall accuracy across all recorded attempts; null when none exist. */
  accuracy: number | null;
  topicsNotStarted: number;
  topicsInProgress: number;
  topicsMastered: number;
  topicsNeedingReview: number;
  totalTopics: number;
}
