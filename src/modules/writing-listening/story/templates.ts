/**
 * Predefined writing-exercise templates.
 *
 * These are *task briefs* (what to write about), not educational content or
 * evaluations — they are authored here so the section works without an AI
 * generator. Any field can be edited by the learner before starting.
 */

export interface WritingTemplate {
  key: string;
  label: string;
  taskType: string;
  topic: string;
  grammarFocus: string[];
  targetVocabulary: string[];
  minWords: number;
  maxWords: number;
  instructions: string;
  /** CEFR levels this template is written for. */
  levels: string[];
}

export const TASK_TYPES = [
  "story",
  "description",
  "opinion",
  "personal_experience",
  "formal_email",
  "informal_message",
] as const;

export const TASK_TYPE_LABELS: Record<string, string> = {
  story: "Story",
  description: "Description",
  opinion: "Opinion",
  personal_experience: "Personal experience",
  formal_email: "Formal email",
  informal_message: "Informal message",
};

export const WRITING_TEMPLATES: WritingTemplate[] = [
  {
    key: "a1-day",
    label: "My day",
    taskType: "personal_experience",
    topic: "A day in your life",
    grammarFocus: ["Present tense", "Personal pronouns", "Accusative case"],
    targetVocabulary: ["aufstehen", "arbeiten", "essen", "abends"],
    minWords: 40,
    maxWords: 80,
    instructions:
      "Describe a normal day for you: when you get up, what you do, and how the evening ends.",
    levels: ["A1", "A2"],
  },
  {
    key: "a1-introduce",
    label: "Introduce yourself",
    taskType: "informal_message",
    topic: "Introducing yourself to a new friend",
    grammarFocus: ["Personal pronouns", "Sein and haben", "Basic questions"],
    targetVocabulary: ["heißen", "kommen", "wohnen", "Hobby"],
    minWords: 30,
    maxWords: 60,
    instructions:
      "Write a short message introducing yourself: where you live, what you do and one hobby.",
    levels: ["A1"],
  },
  {
    key: "a2-weekend",
    label: "Last weekend",
    taskType: "personal_experience",
    topic: "What you did at the weekend",
    grammarFocus: ["Perfekt", "Präteritum of common verbs", "Two-way prepositions"],
    targetVocabulary: ["verbringen", "einkaufen", "besuchen", "unterwegs"],
    minWords: 60,
    maxWords: 110,
    instructions:
      "Write about your last weekend in the past tense, including at least two places you went.",
    levels: ["A2", "B1"],
  },
  {
    key: "b1-opinion-city",
    label: "City or countryside?",
    taskType: "opinion",
    topic: "Living in a city versus living in the countryside",
    grammarFocus: ["Subordinate clauses", "Comparative adjectives", "Modal verbs"],
    targetVocabulary: ["bevorzugt", "vergleichlich", "ruhig", "bequem"],
    minWords: 80,
    maxWords: 140,
    instructions:
      "Give your opinion and support it with at least two reasons. Use one subordinate clause per paragraph.",
    levels: ["B1", "B2"],
  },
  {
    key: "b1-formal-email",
    label: "Formal enquiry email",
    taskType: "formal_email",
    topic: "Writing to a company about a course",
    grammarFocus: ["Formal register", "Infinitive constructions with zu", "Passive voice fundamentals"],
    targetVocabulary: ["Anfrage", "Teilnahme", "besichtigen", "Antwort"],
    minWords: 80,
    maxWords: 150,
    instructions:
      "Write a formal email asking about a course: introduce yourself, ask two questions, and close politely.",
    levels: ["B1", "B2"],
  },
  {
    key: "b2-work-story",
    label: "A difficult project",
    taskType: "story",
    topic: "A project at work that went wrong and how it was fixed",
    grammarFocus: ["Passive voice", "Konjunktiv II", "Complex connectors"],
    targetVocabulary: ["Projekt", "Frist", "klären", "ergebnis"],
    minWords: 120,
    maxWords: 200,
    instructions:
      "Narrate the problem, its causes and the solution. Use the past tenses and at least one connector of contrast.",
    levels: ["B2", "C1"],
  },
];

export function templatesForLevel(level: string): WritingTemplate[] {
  const matching = WRITING_TEMPLATES.filter((template) => template.levels.includes(level));
  return matching.length > 0 ? matching : WRITING_TEMPLATES;
}
