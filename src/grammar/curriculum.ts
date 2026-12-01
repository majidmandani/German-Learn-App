/**
 * German grammar curriculum, A1–C2.
 *
 * This file defines **structure only** — levels, categories, topics, their
 * prerequisites and which licensed source supplies content for each topic.
 * It deliberately contains no instructional text: explanations, examples and
 * common mistakes are imported from approved sources by the pipeline in
 * `src/grammar/import.ts`.
 *
 * Topics that have no approved source yet are imported as `structure_only`
 * and reported as content gaps rather than filled with generated material.
 */

export type CefrLevel = "A1" | "A2" | "B1" | "B2" | "C1" | "C2";

export interface CurriculumTopic {
  /** Stable identifier used for prerequisites, relations and future links. */
  slug: string;
  /** Topic name shown in the curriculum. */
  name: string;
  /** Neutral scope label — not an explanation. */
  scope: string;
  difficulty: 1 | 2 | 3 | 4 | 5;
  /** Slugs of topics that should be studied first. */
  prerequisites?: string[];
  /**
   * English Wikipedia article title used as the explanation source.
   * Assigned to **at most one topic** so no explanation text is duplicated.
   */
  wikipedia?: string;
  /**
   * German Wiktionary headwords whose example sentences illustrate the topic.
   * Examples are taken from the already-imported dictionary dataset (CC BY-SA).
   */
  seeds?: string[];
}

export interface CurriculumCategory {
  name: string;
  description: string;
  topics: CurriculumTopic[];
}

export interface CurriculumLevel {
  code: CefrLevel;
  title: string;
  description: string;
  categories: CurriculumCategory[];
}

export const CURRICULUM: CurriculumLevel[] = [
  {
    code: "A1",
    title: "Beginner",
    description: "First contact with German: sounds, spelling, core words and simple sentences.",
    categories: [
      {
        name: "Foundations",
        description: "Alphabet, spelling and writing conventions.",
        topics: [
          {
            slug: "german-alphabet-spelling",
            name: "German alphabet and basic spelling",
            scope: "Letters, sounds and capitalisation conventions in written German",
            difficulty: 1,
            wikipedia: "German orthography",
          },
        ],
      },
      {
        name: "Nouns and articles",
        description: "Gender, articles, number and possession.",
        topics: [
          {
            slug: "personal-pronouns",
            name: "Personal pronouns",
            scope: "ich, du, er, sie, es, wir, ihr, sie — nominative forms",
            difficulty: 1,
            wikipedia: "Personal pronoun",
          },
          {
            slug: "definite-indefinite-articles",
            name: "Articles: definite and indefinite",
            scope: "der/die/das and ein/eine with noun phrases",
            difficulty: 1,
            wikipedia: "Definite and indefinite article",
          },
          {
            slug: "noun-gender",
            name: "Noun gender",
            scope: "Masculine, feminine and neuter nouns and how gender is marked",
            difficulty: 1,
            wikipedia: "Grammatical gender",
          },
          {
            slug: "singular-plural-nouns",
            name: "Singular and plural nouns",
            scope: "Regular and irregular German plural formations",
            difficulty: 1,
            wikipedia: "German nouns",
          },
          {
            slug: "possessive-articles",
            name: "Possessive articles",
            scope: "mein, dein, sein, ihr, unser, euer, ihr as determiners",
            difficulty: 1,
            wikipedia: "Possessive pronoun",
          },
        ],
      },
      {
        name: "Verbs",
        description: "Present forms, core verbs and simple commands.",
        topics: [
          {
            slug: "present-tense",
            name: "Present tense",
            scope: "Präsens conjugation of regular and common verbs",
            difficulty: 1,
            prerequisites: ["personal-pronouns"],
            wikipedia: "Present tense",
            seeds: ["Präsens"],
          },
          {
            slug: "regular-irregular-verbs",
            name: "Regular and common irregular verbs",
            scope: "Weak conjugation and the most frequent strong verbs",
            difficulty: 1,
            prerequisites: ["present-tense"],
            wikipedia: "German verbs",
          },
          {
            slug: "sein-und-haben",
            name: "Sein and haben",
            scope: "The two core auxiliary verbs as full verbs",
            difficulty: 1,
            prerequisites: ["present-tense"],
            seeds: ["sein", "haben"],
          },
          {
            slug: "modal-verbs",
            name: "Modal verbs",
            scope: "können, müssen, wollen, dürfen, sollen, mögen",
            difficulty: 2,
            prerequisites: ["present-tense"],
            wikipedia: "Modal verb",
            seeds: ["können", "müssen"],
          },
          {
            slug: "separable-verbs",
            name: "Separable verbs",
            scope: "Prefix separation in main clauses",
            difficulty: 2,
            prerequisites: ["present-tense", "basic-sentence-structure"],
            wikipedia: "Separable verb",
            // Headwords that are themselves separable verbs, so their example
            // sentences genuinely belong to this topic.
            seeds: ["aufstehen", "anfangen", "anrufen", "einkaufen"],
          },
          {
            slug: "imperative",
            name: "Imperative",
            scope: "Commands and requests in the second and third person",
            difficulty: 2,
            prerequisites: ["present-tense"],
            wikipedia: "Imperative mood",
            seeds: ["Imperativ"],
          },
        ],
      },
      {
        name: "Cases",
        description: "The first two cases and when to use them.",
        topics: [
          {
            slug: "nominative-case",
            name: "Nominative case",
            scope: "Subject and predicate nominative",
            difficulty: 1,
            prerequisites: ["definite-indefinite-articles"],
            wikipedia: "Nominative case",
          },
          {
            slug: "accusative-case-basic",
            name: "Basic accusative case",
            scope: "Direct objects and accusative prepositions",
            difficulty: 2,
            prerequisites: ["nominative-case"],
            wikipedia: "Accusative case",
          },
          {
            slug: "dative-case-basic",
            name: "Basic dative case",
            scope: "Indirect objects and the dative verbs of the A1 core",
            difficulty: 2,
            prerequisites: ["nominative-case"],
            wikipedia: "Dative case",
          },
        ],
      },
      {
        name: "Sentence building",
        description: "Clause types, negation, questions and linking.",
        topics: [
          {
            slug: "basic-sentence-structure",
            name: "Basic sentence structure",
            scope: "Verb-second order in German main clauses",
            difficulty: 1,
            wikipedia: "Sentence clause structure",
          },
          {
            slug: "basic-negation",
            name: "Basic negation: nicht and kein",
            scope: "Clausal negation versus noun-phrase negation",
            difficulty: 2,
            prerequisites: ["definite-indefinite-articles"],
            wikipedia: "Negation",
          },
          {
            slug: "basic-questions",
            name: "Basic questions",
            scope: "W-questions and yes/no questions with inversion",
            difficulty: 2,
            prerequisites: ["basic-sentence-structure"],
            wikipedia: "Interrogative",
          },
          {
            slug: "basic-conjunctions",
            name: "Basic conjunctions",
            scope: "und, aber, oder, denn, weil and their effect on word order",
            difficulty: 2,
            prerequisites: ["basic-sentence-structure"],
            wikipedia: "Conjunction (grammar)",
          },
          {
            slug: "time-and-place-expressions",
            name: "Time and place expressions",
            scope: "Temporal and local adverbials and their position",
            difficulty: 2,
            prerequisites: ["basic-sentence-structure"],
          },
          {
            slug: "basic-prepositions",
            name: "Basic prepositions",
            scope: "Accusative and fixed prepositions of the A1 core",
            difficulty: 2,
            prerequisites: ["accusative-case-basic"],
            wikipedia: "Preposition",
            seeds: ["Präposition"],
          },
        ],
      },
    ],
  },
  {
    code: "A2",
    title: "Elementary",
    description: "Past tenses, clauses and the case system used in everyday speech.",
    categories: [
      {
        name: "Cases and prepositions",
        description: "Case government and prepositional phrases.",
        topics: [
          {
            slug: "dative-accusative-distinctions",
            name: "Dative and accusative distinctions",
            scope: "Choosing the case after verbs and prepositions",
            difficulty: 2,
            prerequisites: ["accusative-case-basic", "dative-case-basic"],
            wikipedia: "German declension",
          },
          {
            slug: "two-way-prepositions",
            name: "Two-way prepositions (Wechselpräpositionen)",
            scope: "Accusative for direction, dative for location",
            difficulty: 3,
            prerequisites: ["dative-accusative-distinctions", "basic-prepositions"],
            seeds: ["Wechselpräposition"],
          },
          {
            slug: "personal-pronouns-cases",
            name: "Personal pronouns in different cases",
            scope: "Accusative and dative pronoun forms and placement",
            difficulty: 3,
            prerequisites: ["personal-pronouns", "dative-accusative-distinctions"],
            wikipedia: "Personal pronoun",
          },
          {
            slug: "complex-prepositions",
            name: "More complex prepositions",
            scope: "Multi-word and figurative prepositions",
            difficulty: 3,
            prerequisites: ["basic-prepositions"],
            wikipedia: "Prepositional phrase",
          },
          {
            slug: "verb-preposition-combinations",
            name: "Common verb-preposition combinations",
            scope: "Verbs that govern a fixed preposition and case",
            difficulty: 3,
            prerequisites: ["dative-accusative-distinctions"],
            wikipedia: "Valency (linguistics)",
          },
        ],
      },
      {
        name: "Tenses and verb forms",
        description: "Past reference and future reference.",
        topics: [
          {
            slug: "perfekt",
            name: "Perfekt",
            scope: "haben/sein plus past participle as the spoken past",
            difficulty: 3,
            prerequisites: ["regular-irregular-verbs", "sein-und-haben"],
            seeds: ["Perfekt"],
          },
          {
            slug: "praeteritum-common-verbs",
            name: "Präteritum of common verbs",
            scope: "Simple past forms used in writing and with core verbs",
            difficulty: 3,
            prerequisites: ["perfekt"],
            wikipedia: "Preterite",
          },
          {
            slug: "modal-verbs-past",
            name: "Modal verbs in past contexts",
            scope: "Past and perfect forms of modal verbs",
            difficulty: 3,
            prerequisites: ["modal-verbs", "perfekt"],
            wikipedia: "Modal verb",
          },
          {
            slug: "future-tense-basics",
            name: "Future tense basics",
            scope: "werden plus infinitive",
            difficulty: 2,
            prerequisites: ["perfekt"],
            wikipedia: "Future tense",
          },
          {
            slug: "reflexive-verbs",
            name: "Reflexive verbs",
            scope: "sich constructions and reflexive pronouns",
            difficulty: 3,
            prerequisites: ["personal-pronouns-cases"],
            wikipedia: "Reflexive verb",
          },
        ],
      },
      {
        name: "Adjectives",
        description: "Comparison and attribution.",
        topics: [
          {
            slug: "adjective-comparison",
            name: "Adjective comparison",
            scope: "comparative and superlative formation",
            difficulty: 2,
            prerequisites: ["present-tense"],
            wikipedia: "Comparative",
          },
          {
            slug: "adjective-declension-basic",
            name: "Basic adjective declension",
            scope: "Weak declension after a determiner",
            difficulty: 3,
            prerequisites: ["definite-indefinite-articles", "nominative-case"],
            wikipedia: "German declension",
          },
        ],
      },
      {
        name: "Clauses",
        description: "Subordinate clauses, relatives and infinitives.",
        topics: [
          {
            slug: "relative-pronouns-basic",
            name: "Relative pronouns and basic relative clauses",
            scope: "der/die/das in the relative clause",
            difficulty: 3,
            prerequisites: ["basic-sentence-structure"],
            wikipedia: "Relative clause",
          },
          {
            slug: "subordinate-clauses",
            name: "Subordinate clauses with weil, dass, wenn and obwohl",
            scope: "Clause-final verb position",
            difficulty: 3,
            prerequisites: ["basic-conjunctions"],
            wikipedia: "Sentence clause structure",
          },
          {
            slug: "word-order-subordinate",
            name: "Word order in subordinate clauses",
            scope: "Verb bracket and clause chaining",
            difficulty: 3,
            prerequisites: ["subordinate-clauses"],
            wikipedia: "Word order",
          },
          {
            slug: "infinitive-with-zu",
            name: "Infinitive constructions with zu",
            scope: "zu plus infinitive as a subordinate clause",
            difficulty: 3,
            prerequisites: ["subordinate-clauses"],
            wikipedia: "Infinitive",
          },
        ],
      },
    ],
  },
  {
    code: "B1",
    title: "Intermediate",
    description: "Connected speech: genitive, passive, mood and complex clauses.",
    categories: [
      {
        name: "Cases",
        description: "Genitive and its prepositions.",
        topics: [
          {
            slug: "genitive-case",
            name: "Genitive case",
            scope: "Genitive forms of nouns and articles",
            difficulty: 3,
            prerequisites: ["dative-accusative-distinctions"],
            wikipedia: "Genitive case",
          },
          {
            slug: "genitive-prepositions",
            name: "Genitive prepositions",
            scope: "wegen, trotz, während, statt and similar",
            difficulty: 3,
            prerequisites: ["genitive-case", "basic-prepositions"],
            wikipedia: "Genitive case",
          },
        ],
      },
      {
        name: "Verbs and voice",
        description: "Passive reference and non-finite forms.",
        topics: [
          {
            slug: "passive-voice-fundamentals",
            name: "Passive voice fundamentals",
            scope: "werden plus past participle as process passive",
            difficulty: 3,
            prerequisites: ["perfekt", "regular-irregular-verbs"],
            wikipedia: "Passive voice",
          },
          {
            slug: "plusquamperfekt",
            name: "Plusquamperfekt",
            scope: "Past-in-the-past with hatte/sein plus participle",
            difficulty: 3,
            prerequisites: ["perfekt"],
          },
          {
            slug: "futur-i",
            name: "Futur I",
            scope: "werden plus infinitive for future reference",
            difficulty: 3,
            prerequisites: ["future-tense-basics"],
            wikipedia: "Future tense",
          },
          {
            slug: "participle-constructions",
            name: "Participle constructions",
            scope: "Present and past participle as attributes and adverbials",
            difficulty: 4,
            prerequisites: ["perfekt"],
            wikipedia: "Participle",
          },
        ],
      },
      {
        name: "Mood and clauses",
        description: "Unreal reference and embedded questions.",
        topics: [
          {
            slug: "konjunktiv-ii",
            name: "Konjunktiv II",
            scope: "Hypothetical and polite reference with würde and strong forms",
            difficulty: 4,
            prerequisites: ["perfekt", "modal-verbs"],
            wikipedia: "Subjunctive mood",
          },
          {
            slug: "indirect-questions",
            name: "Indirect questions",
            scope: "Question words plus clause-final verb",
            difficulty: 3,
            prerequisites: ["basic-questions", "subordinate-clauses"],
            wikipedia: "Interrogative",
          },
          {
            slug: "advanced-subordinate-clauses",
            name: "Advanced subordinate clauses",
            scope: "Clause stacking and embedded clauses",
            difficulty: 4,
            prerequisites: ["word-order-subordinate"],
            wikipedia: "Sentence clause structure",
          },
          {
            slug: "infinitive-um-zu",
            name: "Infinitive clauses with um…zu and ohne…zu",
            scope: "Purpose and absence clauses",
            difficulty: 4,
            prerequisites: ["infinitive-with-zu"],
            wikipedia: "Infinitive",
          },
        ],
      },
      {
        name: "Nominal style and word order",
        description: "Condensing clauses and managing long sentences.",
        topics: [
          {
            slug: "advanced-adjective-declension",
            name: "Advanced adjective declension",
            scope: "Strong, weak and mixed declension after determiners",
            difficulty: 4,
            prerequisites: ["adjective-declension-basic"],
            wikipedia: "German declension",
          },
          {
            slug: "nominalization-fundamentals",
            name: "Nominalization fundamentals",
            scope: "Turning verbs and adjectives into noun phrases",
            difficulty: 4,
            prerequisites: ["singular-plural-nouns"],
            wikipedia: "Nominalization",
          },
          {
            slug: "advanced-word-order",
            name: "Word order with multiple sentence elements",
            scope: "Telescoping and the position of the finite verb",
            difficulty: 4,
            prerequisites: ["word-order-subordinate"],
            wikipedia: "Word order",
          },
          {
            slug: "advanced-verb-preposition-combinations",
            name: "Advanced verb-preposition combinations",
            scope: "Extended valency patterns with prepositions",
            difficulty: 4,
            prerequisites: ["verb-preposition-combinations"],
            wikipedia: "Valency (linguistics)",
          },
        ],
      },
    ],
  },
  {
    code: "B2",
    title: "Upper Intermediate",
    description: "Voice alternations, reported speech and dense nominal style.",
    categories: [
      {
        name: "Voice",
        description: "Process and state passive across tenses.",
        topics: [
          {
            slug: "passive-tenses",
            name: "Passive voice in different tenses",
            scope: "Passive reference across present, past and future",
            difficulty: 4,
            prerequisites: ["passive-voice-fundamentals"],
            wikipedia: "Passive voice",
          },
          {
            slug: "vorgangspassiv-zustandspassiv",
            name: "Vorgangspassiv and Zustandspassiv",
            scope: "Process passive versus resultant state with sein",
            difficulty: 4,
            prerequisites: ["passive-voice-fundamentals"],
          },
        ],
      },
      {
        name: "Mood and reported speech",
        description: "Konjunktiv forms used for reporting.",
        topics: [
          {
            slug: "advanced-konjunktiv-ii",
            name: "Advanced Konjunktiv II",
            scope: "Mixed and periphrastic hypothetical forms",
            difficulty: 5,
            prerequisites: ["konjunktiv-ii"],
            wikipedia: "Subjunctive mood",
          },
          {
            slug: "konjunktiv-i-fundamentals",
            name: "Konjunktiv I fundamentals",
            scope: "Reported speech in written and formal German",
            difficulty: 4,
            prerequisites: ["perfekt"],
          },
          {
            slug: "indirect-speech",
            name: "Indirect speech",
            scope: "Reporting clauses and the shift of mood and pronouns",
            difficulty: 5,
            prerequisites: ["konjunktiv-i-fundamentals", "advanced-konjunktiv-ii"],
            wikipedia: "Indirect speech",
          },
        ],
      },
      {
        name: "Nominal style",
        description: "Participles and nouns replacing clauses.",
        topics: [
          {
            slug: "advanced-participial-constructions",
            name: "Advanced participial constructions",
            scope: "Participial attributes and extended modifiers",
            difficulty: 5,
            prerequisites: ["participle-constructions"],
            wikipedia: "Participle",
          },
          {
            slug: "nominalization-verbalization",
            name: "Nominalization and verbalization",
            scope: "Choosing between noun phrases and clauses",
            difficulty: 5,
            prerequisites: ["nominalization-fundamentals"],
            wikipedia: "Nominalization",
          },
          {
            slug: "relative-clauses-with-prepositions",
            name: "Relative clauses with prepositions",
            scope: "Preposition plus relative pronoun constructions",
            difficulty: 5,
            prerequisites: ["relative-pronouns-basic"],
            wikipedia: "Relative clause",
          },
        ],
      },
      {
        name: "Clause architecture and style",
        description: "Connectors, emphasis and particles.",
        topics: [
          {
            slug: "complex-subordinate-clauses",
            name: "Complex subordinate clauses",
            scope: "Multiple embedding and correlative structures",
            difficulty: 5,
            prerequisites: ["advanced-subordinate-clauses"],
            wikipedia: "Sentence clause structure",
          },
          {
            slug: "complex-connectors",
            name: "Complex connectors",
            scope: "Concessive, causal and conditional linkers",
            difficulty: 4,
            prerequisites: ["basic-conjunctions"],
            wikipedia: "Conjunction (grammar)",
          },
          {
            slug: "advanced-word-order-b2",
            name: "Advanced word order",
            scope: "Emphasis, topicalisation and the middle field",
            difficulty: 5,
            prerequisites: ["advanced-word-order"],
            wikipedia: "Word order",
          },
          {
            slug: "advanced-modal-particles",
            name: "Advanced modal particles",
            scope: "ja, doch, mal, schon, eben and their stance effects",
            difficulty: 4,
            prerequisites: ["basic-sentence-structure"],
            wikipedia: "Discourse marker",
          },
          {
            slug: "advanced-adjective-noun-constructions",
            name: "Advanced adjective and noun constructions",
            scope: "Nominalised adjectives and dense attribute chains",
            difficulty: 5,
            prerequisites: ["nominalization-fundamentals"],
            wikipedia: "Nominalization",
          },
        ],
      },
    ],
  },
  {
    code: "C1",
    title: "Advanced",
    description: "Register, emphasis and complex embedding in fluent production.",
    categories: [
      {
        name: "Mood and reporting",
        description: "Fine-grained Konjunktiv and embedded speech.",
        topics: [
          {
            slug: "advanced-konjunktiv",
            name: "Advanced Konjunktiv I and II",
            scope: "Choosing the mood for evidentiality and politeness",
            difficulty: 5,
            prerequisites: ["indirect-speech"],
            wikipedia: "Subjunctive mood",
          },
          {
            slug: "complex-indirect-speech",
            name: "Complex indirect speech",
            scope: "Reported speech inside complex clause chains",
            difficulty: 5,
            prerequisites: ["indirect-speech"],
            wikipedia: "Indirect speech",
          },
        ],
      },
      {
        name: "Voice and non-finite forms",
        description: "Extended passive and participial attributes.",
        topics: [
          {
            slug: "advanced-passive-constructions",
            name: "Advanced passive constructions",
            scope: "Passive with modals, infinitives and stacked agents",
            difficulty: 5,
            prerequisites: ["passive-tenses"],
            wikipedia: "Passive voice",
          },
          {
            slug: "extended-participial-attributes",
            name: "Extended participial attributes",
            scope: "Long pre- and post-nominal participial groups",
            difficulty: 5,
            prerequisites: ["advanced-participial-constructions"],
            wikipedia: "Participle",
          },
        ],
      },
      {
        name: "Syntax and style",
        description: "Nominal style, embedding and emphasis.",
        topics: [
          {
            slug: "nominal-style",
            name: "Nominal style",
            scope: "Replacing clauses with noun phrases in formal writing",
            difficulty: 5,
            prerequisites: ["nominalization-verbalization"],
            wikipedia: "Nominalization",
          },
          {
            slug: "complex-sentence-embedding",
            name: "Complex sentence embedding",
            scope: "Several levels of subordination without losing the thread",
            difficulty: 5,
            prerequisites: ["complex-subordinate-clauses"],
            wikipedia: "Sentence clause structure",
          },
          {
            slug: "advanced-word-order-emphasis",
            name: "Advanced word order and emphasis",
            scope: "Topicalisation, cleft-like structures and the middle field",
            difficulty: 5,
            prerequisites: ["advanced-word-order-b2"],
            wikipedia: "Word order",
          },
          {
            slug: "complex-verb-valency",
            name: "Complex verb valency",
            scope: "Verbs governing several complements at once",
            difficulty: 5,
            prerequisites: ["advanced-verb-preposition-combinations"],
            wikipedia: "Valency (linguistics)",
          },
        ],
      },
      {
        name: "Discourse and register",
        description: "Connectors, particles and stylistic choice.",
        topics: [
          {
            slug: "advanced-connectors-discourse",
            name: "Advanced connectors and discourse structures",
            scope: "Adversative, concessive and causal linkage across sentences",
            difficulty: 5,
            prerequisites: ["complex-connectors"],
            wikipedia: "Discourse marker",
          },
          {
            slug: "advanced-preposition-usage",
            name: "Advanced preposition usage",
            scope: "Figurative, nominal and register-sensitive prepositions",
            difficulty: 5,
            prerequisites: ["genitive-prepositions"],
            wikipedia: "Preposition",
          },
          {
            slug: "nuanced-modal-particles",
            name: "Nuanced modal particles",
            scope: "Particle choices that change certainty, tone and stance",
            difficulty: 5,
            prerequisites: ["advanced-modal-particles"],
            wikipedia: "Discourse marker",
          },
          {
            slug: "stylistic-register-distinctions",
            name: "Stylistic and register distinctions",
            scope: "Formal, neutral and colloquial alternatives",
            difficulty: 5,
            prerequisites: ["complex-subordinate-clauses"],
            wikipedia: "Register (sociolinguistics)",
          },
        ],
      },
    ],
  },
  {
    code: "C2",
    title: "Mastery",
    description: "Variation, ellipsis and fine stylistic control.",
    categories: [
      {
        name: "Syntactic variation",
        description: "Flexible, reduced and literary structures.",
        topics: [
          {
            slug: "advanced-syntactic-variation",
            name: "Advanced syntactic variation",
            scope: "Alternative mappings of the same content",
            difficulty: 5,
            prerequisites: ["complex-sentence-embedding"],
            wikipedia: "Sentence clause structure",
          },
          {
            slug: "complex-ellipsis",
            name: "Complex ellipsis and sentence reduction",
            scope: "Omission of recoverable material across clauses",
            difficulty: 5,
            prerequisites: ["advanced-syntactic-variation"],
            wikipedia: "Ellipsis",
          },
          {
            slug: "advanced-nominal-verbal-constructions",
            name: "Advanced nominal and verbal constructions",
            scope: "Switching between noun phrases and verb phrases at will",
            difficulty: 5,
            prerequisites: ["nominal-style"],
            wikipedia: "Nominalization",
          },
        ],
      },
      {
        name: "Register and style",
        description: "Literary, formal and regional variation.",
        topics: [
          {
            slug: "nuanced-register-stylistic-grammar",
            name: "Nuanced register and stylistic grammar",
            scope: "Grammar choices that signal register",
            difficulty: 5,
            prerequisites: ["stylistic-register-distinctions"],
            wikipedia: "Register (sociolinguistics)",
          },
          {
            slug: "formal-literary-constructions",
            name: "Formal and literary constructions",
            scope: "Inversion, archaic connectives and written-register structures",
            difficulty: 5,
            prerequisites: ["nuanced-register-stylistic-grammar"],
          },
          {
            slug: "regional-stylistic-differences",
            name: "Regional and stylistic differences",
            scope: "Standard German versus regional usage where relevant",
            difficulty: 5,
            prerequisites: ["nuanced-register-stylistic-grammar"],
            wikipedia: "Standard German",
          },
        ],
      },
      {
        name: "Discourse",
        description: "Particles and relations at text level.",
        topics: [
          {
            slug: "subtle-modal-particle-usage",
            name: "Subtle modal particle usage",
            scope: "Fine-grained particle contrasts in speech",
            difficulty: 5,
            prerequisites: ["nuanced-modal-particles"],
            wikipedia: "Discourse marker",
          },
          {
            slug: "complex-discourse-relations",
            name: "Complex discourse relations",
            scope: "Relations between sentences and paragraphs",
            difficulty: 5,
            prerequisites: ["advanced-connectors-discourse"],
          },
          {
            slug: "advanced-grammatical-variation",
            name: "Advanced grammatical variation",
            scope: "Systematic alternatives and their stylistic effects",
            difficulty: 5,
            prerequisites: ["advanced-syntactic-variation"],
          },
        ],
      },
    ],
  },
];

/**
 * German names of the grammar concepts, keyed by topic slug.
 *
 * These are **terminology labels**, not explanations: they exist so a learner
 * can search the German term they know ("Akkusativ", "Wechselpräpositionen",
 * "Konjunktiv II") and reach the English-taught lesson. Nothing here teaches
 * or restates a rule.
 */
export const GERMAN_TERMS: Record<string, string[]> = {
  "german-alphabet-spelling": ["Alphabet", "Rechtschreibung", "Großschreibung"],
  "personal-pronouns": ["Personalpronomen", "Fürwort"],
  "definite-indefinite-articles": ["bestimmter Artikel", "unbestimmter Artikel", "Artikel"],
  "noun-gender": ["Genus", "Nominalgenus", "Genusverteilung"],
  "singular-plural-nouns": ["Plural", "Nomenflexion", "Deklination der Nomen"],
  "possessive-articles": ["Possessivartikel", "Possessivpronomen"],
  "present-tense": ["Präsens", "Gegenwartsform"],
  "regular-irregular-verbs": ["schwache Verben", "starke Verben", "Konjugation"],
  "sein-und-haben": ["sein", "haben", "Hilfsverb"],
  "modal-verbs": ["Modalverben", "Modalverb"],
  "separable-verbs": ["trennbare Verben", "trennbares Verb", "Verbzusatz"],
  imperative: ["Imperativ", "Befehlsform"],
  "nominative-case": ["Nominativ", "Nominativfall"],
  "accusative-case-basic": ["Akkusativ", "Akkusativfall", "4. Fall"],
  "dative-case-basic": ["Dativ", "Dativfall", "3. Fall"],
  "basic-sentence-structure": ["Satzstellung", "Verbzweitstellung", "Hauptsatz"],
  "basic-negation": ["Negation", "nicht", "kein"],
  "basic-questions": ["Fragesatz", "W-Frage", "Entscheidungsfrage"],
  "basic-conjunctions": ["Konjunktionen", "nebensatzlose Konjunktionen"],
  "basic-prepositions": ["Präpositionen", "Wechselpräposition"],
  "dative-accusative-distinctions": ["Dativ oder Akkusativ", "Kasusrektion"],
  "two-way-prepositions": ["Wechselpräpositionen", "Wechselpräposition"],
  "personal-pronouns-cases": ["Personalpronomen", "Objektpronomen"],
  "complex-prepositions": ["Präpositionen", "Mittelbare Präposition"],
  "verb-preposition-combinations": ["Verben mit Präpositionen", "Präpositionalobjekt"],
  perfekt: ["Perfekt", "Partizip II", "Vergangenheit"],
  "praeteritum-common-verbs": ["Präteritum", "Imperfekt"],
  "modal-verbs-past": ["Modalverben", "Perfekt der Modalverben"],
  "future-tense-basics": ["Futur I", "Zukunft"],
  "reflexive-verbs": ["reflexive Verben", "Reflexivpronomen"],
  "adjective-comparison": ["Komparativ", "Superlativ", "Steigerung der Adjektive"],
  "adjective-declension-basic": ["Adjektivdeklination", "Adjektivendung"],
  "relative-pronouns-basic": ["Relativpronomen", "Relativsatz"],
  "subordinate-clauses": ["Nebensatz", "weil", "dass", "wenn"],
  "word-order-subordinate": ["Satzstellung", "Verb am Satzende", "Verbalklammer"],
  "infinitive-with-zu": ["Infinitiv mit zu", "zu-Infinitiv"],
  "genitive-case": ["Genitiv", "Genitivfall", "2. Fall"],
  "genitive-prepositions": ["Genitivpräpositionen"],
  "passive-voice-fundamentals": ["Passiv", "werden-Passiv", "Vorgangspassiv"],
  plusquamperfekt: ["Plusquamperfekt", "Vergangenheit"],
  "futur-i": ["Futur I"],
  "participle-constructions": ["Partizip", "Partizipialattribute"],
  "konjunktiv-ii": ["Konjunktiv II", "würde-Form"],
  "indirect-questions": ["indirekte Fragen", "Fragesatz"],
  "advanced-subordinate-clauses": ["Nebensätze", "Satzverschachtelung"],
  "infinitive-um-zu": ["um … zu", "ohne … zu", "Infinitiv mit zu"],
  "advanced-adjective-declension": ["Adjektivdeklination", "starke Adjektivdeklination"],
  "nominalization-fundamentals": ["Nominalisierung", "Nominalisierung von Verben"],
  "advanced-word-order": ["Satzstellung", "Mittelfeld"],
  "advanced-verb-preposition-combinations": ["Valenz", "Präpositionalobjekt"],
  "passive-tenses": ["Passiv", "Zeilensystem des Passivs"],
  "vorgangspassiv-zustandspassiv": ["Vorgangspassiv", "Zustandspassiv", "sein-Passiv"],
  "advanced-konjunktiv-ii": ["Konjunktiv II"],
  "konjunktiv-i-fundamentals": ["Konjunktiv I"],
  "indirect-speech": ["indirekte Rede", "wörtliche Rede"],
  "advanced-participial-constructions": ["Partizipialattribute"],
  "nominalization-verbalization": ["Nominalisierung", "Verbalisierung"],
  "relative-clauses-with-prepositions": ["Relativsatz mit Präposition"],
  "complex-subordinate-clauses": ["Nebensatzkonstruktionen", "Satzverschachtelung"],
  "complex-connectors": ["Konjunktionen", "Subjunktionen"],
  "advanced-word-order-b2": ["Satzstellung", "Topikalisierung"],
  "advanced-modal-particles": ["Modalpartikel", "Partikel"],
  "advanced-adjective-noun-constructions": ["Nominalisierung", "Adjektivsubstantivierung"],
  "advanced-konjunktiv": ["Konjunktiv I", "Konjunktiv II"],
  "complex-indirect-speech": ["indirekte Rede"],
  "advanced-passive-constructions": ["Passiv", "Infinitivpassiv"],
  "extended-participial-attributes": ["Partizipialattribute"],
  "nominal-style": ["Nominalstil", "nominaler Stil"],
  "complex-sentence-embedding": ["Satzverschachtelung", "verschachtelte Sätze"],
  "advanced-word-order-emphasis": ["Satzstellung", "Hervorhebung"],
  "complex-verb-valency": ["Valenz", "Verbvalenz"],
  "advanced-connectors-discourse": ["Konnektoren", "Diskursmarker"],
  "advanced-preposition-usage": ["Präpositionen"],
  "nuanced-modal-particles": ["Modalpartikel"],
  "stylistic-register-distinctions": ["Register", "Sprachregister"],
  "advanced-syntactic-variation": ["Satzstruktur", "Variation"],
  "complex-ellipsis": ["Ellipsis", "Auslassung"],
  "advanced-nominal-verbal-constructions": ["Nominalisierung", "Verbalkomplex"],
  "nuanced-register-stylistic-grammar": ["Register", "Stil"],
  "formal-literary-constructions": ["Schriftdeutsch", "literarischer Stil"],
  "regional-stylistic-differences": ["Dialekt", "Regionalsprache", "Standardsprache"],
  "subtle-modal-particle-usage": ["Modalpartikel"],
  "complex-discourse-relations": ["Diskurs", "Konnektoren"],
  "advanced-grammatical-variation": ["Satzstruktur", "Variation"],
};

/**
 * Structured sentence diagrams for the word-order topics.
 *
 * Each diagram only restates the rule already recorded as that topic's scope
 * (verb-second, verb-final, separable prefix, time–manner–place), so a
 * diagram can never contradict its lesson. Topics without a diagram simply do
 * not render one.
 */
export interface SentenceDiagramSlot {
  label: string;
  role: "subject" | "finiteVerb" | "object" | "prefix" | "verbStem" | "adverbial" | "other";
}

export interface SentenceDiagram {
  title: string;
  slots: SentenceDiagramSlot[];
}

export const SENTENCE_DIAGRAMS: Record<string, SentenceDiagram> = {
  "basic-sentence-structure": {
    title: "Main clause — finite verb in position 2",
    slots: [
      { label: "Subject", role: "subject" },
      { label: "Finite verb", role: "finiteVerb" },
      { label: "Object / remainder", role: "object" },
    ],
  },
  "subordinate-clauses": {
    title: "Subordinate clause — finite verb at the end",
    slots: [
      { label: "Subject", role: "subject" },
      { label: "Objects / adverbials", role: "object" },
      { label: "Finite verb", role: "finiteVerb" },
    ],
  },
  "word-order-subordinate": {
    title: "Subordinate clause after a conjunction",
    slots: [
      { label: "Conjunction", role: "other" },
      { label: "Subject", role: "subject" },
      { label: "Objects / adverbials", role: "object" },
      { label: "Finite verb", role: "finiteVerb" },
    ],
  },
  "separable-verbs": {
    title: "Separable verb — prefix apart from the stem",
    slots: [
      { label: "Prefix", role: "prefix" },
      { label: "Subject", role: "subject" },
      { label: "Object / adverbials", role: "object" },
      { label: "Verb stem", role: "verbStem" },
    ],
  },
  "time-and-place-expressions": {
    title: "Adverbials — time, manner, place",
    slots: [
      { label: "Subject", role: "subject" },
      { label: "Finite verb", role: "finiteVerb" },
      { label: "Time", role: "adverbial" },
      { label: "Manner", role: "adverbial" },
      { label: "Place", role: "adverbial" },
    ],
  },
};

/** Flat topic list with level/category context, in curriculum order. */
export interface FlatTopic extends CurriculumTopic {
  level: CefrLevel;
  category: string;
  sortOrder: number;
}

export function flattenCurriculum(): FlatTopic[] {
  const result: FlatTopic[] = [];
  for (const level of CURRICULUM) {
    let order = 0;
    for (const category of level.categories) {
      for (const topic of category.topics) {
        result.push({ ...topic, level: level.code, category: category.name, sortOrder: order++ });
      }
    }
  }
  return result;
}
