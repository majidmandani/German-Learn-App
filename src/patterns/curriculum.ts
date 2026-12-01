/**
 * Sentence-pattern curriculum: categories, CEFR defaults and the mapping to
 * the licensed source's own section headings.
 *
 * The source (Wikivoyage) does not publish CEFR levels, so each category
 * carries a **curriculum default** level that is stored with
 * `level_source = 'curriculum_default'` — never presented as a claim from the
 * source. Categories whose source sections do not exist are still created so
 * the curriculum is complete; they simply hold no patterns yet.
 */

export interface PatternCategoryDef {
  slug: string;
  name: string;
  description: string;
  /** Curriculum default CEFR level for this category (null = not assigned). */
  defaultCefr: "A1" | "A2" | "B1" | "B2" | "C1" | "C2" | null;
  /** Section headings in the source article that feed this category. */
  sourceSections: string[];
}

export const PATTERN_CATEGORIES: PatternCategoryDef[] = [
  {
    slug: "introductions",
    name: "Introductions and personal information",
    description: "Saying who you are, where you are from and how to address people.",
    // The source has no dedicated "introductions" section; phrases are routed
    // there from "Basics" by the keyword rule in src/patterns/import.ts.
    defaultCefr: "A1",
    sourceSections: [],
  },
  {
    slug: "greetings",
    name: "Greetings and everyday conversations",
    description: "Opening, closing and carrying a short exchange politely.",
    defaultCefr: "A1",
    sourceSections: ["Basics"],
  },
  {
    slug: "food-drinks",
    name: "Ordering food and drinks",
    description: "In a restaurant, café or bar: ordering, asking, paying for food.",
    defaultCefr: "A1",
    sourceSections: ["Eating", "Bars"],
  },
  {
    slug: "directions",
    name: "Asking for and giving directions",
    description: "Finding places and understanding how to get there.",
    defaultCefr: "A1",
    sourceSections: ["Directions"],
  },
  {
    slug: "shopping-prices",
    name: "Shopping, prices, and payments",
    description: "Buying, asking about prices, paying and handling money.",
    defaultCefr: "A2",
    sourceSections: ["Shopping", "Money"],
  },
  {
    slug: "opinions",
    name: "Expressing opinions",
    description: "Stating and justifying a personal view.",
    defaultCefr: "A2",
    sourceSections: [],
  },
  {
    slug: "agree-disagree",
    name: "Agreeing and disagreeing",
    description: "Agreeing, partially agreeing and refusing politely.",
    defaultCefr: "A2",
    sourceSections: [],
  },
  {
    slug: "requests-suggestions",
    name: "Making requests and suggestions",
    description: "Asking for something and proposing an action.",
    defaultCefr: "A1",
    sourceSections: ["Problems"],
  },
  {
    slug: "preferences-comparisons",
    name: "Expressing preferences and comparisons",
    description: "Saying what you prefer and comparing two things.",
    defaultCefr: "A2",
    sourceSections: [],
  },
  {
    slug: "reasons-consequences",
    name: "Explaining reasons and consequences",
    description: "Giving a cause and stating what follows from it.",
    defaultCefr: "B1",
    sourceSections: [],
  },
  {
    slug: "past-experiences",
    name: "Talking about past experiences",
    description: "Narrating something that already happened.",
    defaultCefr: "A2",
    sourceSections: [],
  },
  {
    slug: "plans-future",
    name: "Discussing plans and the future",
    description: "Saying what you intend to do next.",
    defaultCefr: "A2",
    sourceSections: [],
  },
  {
    slug: "appointments",
    name: "Appointments and scheduling",
    description: "Arranging, confirming and moving a time.",
    defaultCefr: "A2",
    sourceSections: ["Time", "Clock time", "Days", "Months"],
  },
  {
    slug: "work-education",
    name: "Work and education",
    description: "Studying, working and describing your role.",
    defaultCefr: "A2",
    sourceSections: [],
  },
  {
    slug: "emails",
    name: "Formal and informal emails",
    description: "Opening and closing written messages appropriately.",
    defaultCefr: "B1",
    sourceSections: [],
  },
  {
    slug: "job-interviews",
    name: "Job interviews",
    description: "Introducing strengths and asking about a role.",
    defaultCefr: "B1",
    sourceSections: [],
  },
  {
    slug: "workplace",
    name: "Workplace communication",
    description: "Colleagues, tasks and everyday office exchange.",
    defaultCefr: "B1",
    sourceSections: [],
  },
  {
    slug: "telephone",
    name: "Telephone conversations",
    description: "Answering, identifying yourself and taking a message.",
    defaultCefr: "A2",
    sourceSections: [],
  },
  {
    slug: "small-talk",
    name: "Small talk and social situations",
    description: "Casual exchanges with neighbours, hosts and strangers.",
    defaultCefr: "A2",
    sourceSections: ["Lodging"],
  },
  {
    slug: "problems-emergencies",
    name: "Problems and emergencies",
    description: "Getting help, seeing a doctor and dealing with authority.",
    defaultCefr: "A2",
    sourceSections: ["At the doctor", "Authority", "Problems"],
  },
  {
    slug: "transport",
    name: "Transport and travel",
    description: "Tickets, stations and getting around.",
    defaultCefr: "A1",
    sourceSections: ["Bus and Train", "Transportation", "Driving"],
  },
  {
    slug: "lodging",
    name: "Lodging",
    description: "Arriving, asking for a room and staying somewhere.",
    defaultCefr: "A2",
    sourceSections: ["Lodging"],
  },
  {
    slug: "numbers-time",
    name: "Numbers, time and dates",
    description: "Counting, telling the time and naming dates.",
    defaultCefr: "A1",
    sourceSections: ["Numbers", "Ordinal Numbers", "Time", "Duration", "Time and date format", "Colors"],
  },
];

export const CEFR_LEVELS = ["A1", "A2", "B1", "B2", "C1", "C2"] as const;
