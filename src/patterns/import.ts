import fs from "node:fs";
import path from "node:path";
import { eq, sql } from "drizzle-orm";
import { getDb, withTransaction } from "@/db";
import {
  grammarTopics,
  patternCategories,
  patternExamples,
  patternGrammarLinks,
  patternRelations,
  patternSources,
  sentencePatterns,
} from "@/db/schema";
import { PATTERN_CATEGORIES, type PatternCategoryDef } from "./curriculum";
import { WIKIVOYAGE_PHRASEBOOK } from "./sources";

/**
 * Sentence-pattern import pipeline.
 *
 *   fetchPhrasebook()   MediaWiki API → on-disk cache (reproducible, offline)
 *   parsePhrasebook()   wiki definition-lists → structured phrases
 *   importPatterns()    idempotent upsert into the local database
 *   buildPatternReport() reads the rows back and reports what is actually there
 *
 * Every imported pattern is `source_verified` and carries its source id and
 * the source line reference. Nothing is generated.
 */

const CACHE_PATH = path.join(
  process.cwd(),
  "data",
  "sources",
  "wikivoyage-german-phrasebook.wiki",
);

const API =
  "https://en.wikivoyage.org/w/api.php?action=parse&page=German%20phrasebook" +
  "&prop=wikitext&format=json&formatversion=2";

/** Downloads (or re-reads) the source article and caches it on disk. */
export async function loadPhrasebook(options: { refresh?: boolean } = {}): Promise<string> {
  if (!options.refresh && fs.existsSync(CACHE_PATH)) {
    return fs.readFileSync(CACHE_PATH, "utf8");
  }

  const response = await fetch(API, {
    headers: { "User-Agent": "Deutschwerk-pattern-import/1.0 (offline language app)" },
  });
  if (!response.ok) throw new Error(`Wikivoyage responded ${response.status}`);
  const payload = (await response.json()) as { parse?: { wikitext?: string } };
  const wikitext = payload.parse?.wikitext;
  if (!wikitext) throw new Error("no wikitext in the response");

  fs.mkdirSync(path.dirname(CACHE_PATH), { recursive: true });
  fs.writeFileSync(CACHE_PATH, wikitext, "utf8");
  return wikitext;
}

export interface RawPhrase {
  section: string;
  purpose: string;
  german: string;
  register: "formal" | "informal" | null;
}

/** Strips wiki markup and the source's respelling pronunciation glosses. */
function cleanWiki(raw: string): string {
  return raw
    .replace(/<ref[^>]*>[\s\S]*?<\/ref>/g, " ")
    .replace(/<ref[^>]*\/>/g, " ")
    .replace(/\[\[(?:File|Image|Category):[^\]]*\]\]/g, " ")
    .replace(/\[\[([^\]|]+)\|([^\]]+)\]\]/g, "$2")
    .replace(/\[\[([^\]]+)\]\]/g, "$1")
    .replace(/\{\{[^}]*\}\}/g, " ")
    .replace(/'''?/g, "")
    .replace(/<[^>]+>/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/** Routes a phrase to a category when the generic section match is ambiguous. */
const SECTION_OVERRIDES: Array<{ test: RegExp; category: string }> = [
  {
    test: /what is your name|my name|i am from|where are you from|how old are you|nice to meet|introduce/i,
    category: "introductions",
  },
];

function categoryForSection(section: string, purpose: string): PatternCategoryDef | null {
  for (const override of SECTION_OVERRIDES) {
    if (override.test.test(purpose)) {
      const match = PATTERN_CATEGORIES.find((item) => item.slug === override.category);
      if (match) return match;
    }
  }
  return (
    PATTERN_CATEGORIES.find((item) => item.sourceSections.includes(section)) ?? null
  );
}

/**
 * Extracts `; English purpose : German sentence` definition-list lines from
 * the cached article, keeping only genuine multi-word German sentences.
 */
export function parsePhrasebook(wikitext: string): Array<RawPhrase & { category: string }> {
  const out: Array<RawPhrase & { category: string }> = [];
  let section = "";
  const seen = new Set<string>();

  for (const line of wikitext.split(/\r?\n/)) {
    const heading = line.match(/^(=+)\s*(.+?)\s*\1$/);
    if (heading) {
      section = heading[2].trim();
      continue;
    }
    if (!line.startsWith(";")) continue;

    const body = line.slice(1);
    const separator = body.indexOf(" : ");
    if (separator < 0) continue;

    const purpose = cleanWiki(body.slice(0, separator));
    // Drop the respelling gloss (''…'') — it is neither IPA nor audio.
    const german = cleanWiki(body.slice(separator + 3).replace(/\s*\(''[\s\S]*?''\)/g, " "));

    if (purpose.length < 3 || german.length < 3) continue;
    if (!german.includes(" ")) continue; // single words are vocabulary, not patterns

    const category = categoryForSection(section, purpose);
    if (!category) continue;

    const key = `${category.slug}::${german.toLocaleLowerCase("de")}`;
    if (seen.has(key)) continue; // no duplicate patterns with different wording
    seen.add(key);

    const register = /\(formal\)/i.test(purpose)
      ? "formal"
      : /\(informal\)/i.test(purpose)
        ? "informal"
        : null;

    out.push({ section, purpose, german, register, category: category.slug });
  }
  return out;
}

/** Variable slots are the `_____` placeholders the source itself writes. */
function slotsOf(german: string): Array<{ name: string; description: string; optional: boolean }> {
  const matches = german.match(/_{3,}/g) ?? [];
  return matches.map((_, index) => ({
    name: `slot${index + 1}`,
    description: "Free placeholder written in the source template",
    optional: false,
  }));
}

export interface ImportResult {
  categories: number;
  patterns: number;
  skipped: number;
  examples: number;
  grammarLinks: number;
  perLevel: Record<string, number>;
  perCategory: Record<string, number>;
}

export function importPatternCurriculum(): number {
  let created = 0;
  withTransaction((tx) => {
    PATTERN_CATEGORIES.forEach((category, index) => {
      const existing = tx
        .select({ id: patternCategories.id })
        .from(patternCategories)
        .where(eq(patternCategories.slug, category.slug))
        .limit(1)
        .all();
      if (existing.length > 0) return;

      tx.insert(patternCategories)
        .values({
          id: category.slug,
          slug: category.slug,
          name: category.name,
          description: category.description,
          sortOrder: index,
          defaultCefr: category.defaultCefr,
        })
        .run();
      created += 1;
    });
  });
  return created;
}

function ensureSource(): void {
  const db = getDb();
  const existing = db
    .select({ id: patternSources.id })
    .from(patternSources)
    .where(eq(patternSources.id, WIKIVOYAGE_PHRASEBOOK.id))
    .limit(1)
    .all();
  if (existing.length > 0) return;

  db.insert(patternSources)
    .values({
      id: WIKIVOYAGE_PHRASEBOOK.id,
      name: WIKIVOYAGE_PHRASEBOOK.name,
      url: WIKIVOYAGE_PHRASEBOOK.url,
      license: WIKIVOYAGE_PHRASEBOOK.license,
      licenseUrl: WIKIVOYAGE_PHRASEBOOK.licenseUrl,
      attribution: WIKIVOYAGE_PHRASEBOOK.attribution,
      retrievedAt: new Date(),
    })
    .run();
}

/** Grammar topics a pattern category is related to (curriculum mapping). */
const CATEGORY_GRAMMAR_LINKS: Record<string, string[]> = {
  directions: ["basic-prepositions", "dative-case-basic"],
  "food-drinks": ["modal-verbs", "imperative"],
  greetings: ["basic-questions"],
  introductions: ["personal-pronouns", "sein-und-haben"],
  "shopping-prices": ["genitive-case"],
  "requests-suggestions": ["imperative"],
  "past-experiences": ["perfekt"],
  "plans-future": ["future-tense-basics"],
  transport: ["two-way-prepositions"],
  "numbers-time": ["present-tense"],
};

export function importPatterns(phrases: Array<RawPhrase & { category: string }>): ImportResult {
  importPatternCurriculum();
  ensureSource();

  const db = getDb();
  const knownTopics = new Set(
    db.select({ slug: grammarTopics.slug }).from(grammarTopics).all().map((row) => row.slug),
  );

  const result: ImportResult = {
    categories: PATTERN_CATEGORIES.length,
    patterns: 0,
    skipped: 0,
    examples: 0,
    grammarLinks: 0,
    perLevel: {},
    perCategory: {},
  };

  const byCategory = new Map<string, Array<RawPhrase & { category: string }>>();
  for (const phrase of phrases) {
    const list = byCategory.get(phrase.category) ?? [];
    list.push(phrase);
    byCategory.set(phrase.category, list);
  }

  withTransaction((tx) => {
    for (const [categorySlug, items] of byCategory) {
      const category = PATTERN_CATEGORIES.find((item) => item.slug === categorySlug);
      if (!category) continue;

      items.forEach((phrase, index) => {
        const id = `pat-${categorySlug}-${index}`;
        const existing = tx
          .select({ id: sentencePatterns.id })
          .from(sentencePatterns)
          .where(eq(sentencePatterns.id, id))
          .limit(1)
          .all();
        if (existing.length > 0) {
          result.skipped += 1;
          return;
        }

        tx.insert(sentencePatterns)
          .values({
            id,
            categoryId: categorySlug,
            cefrLevel: category.defaultCefr,
            levelSource: "curriculum_default",
            title: phrase.purpose,
            purpose: phrase.purpose,
            contextOfUse: phrase.section,
            germanTemplate: phrase.german,
            englishExplanation: phrase.purpose,
            register: phrase.register,
            slotsJson: JSON.stringify(slotsOf(phrase.german)),
            variantsJson: null,
            mistakesJson: null,
            audioJson: null, // no native audio exists in the source — never faked
            sourceId: WIKIVOYAGE_PHRASEBOOK.id,
            sourceRef: `${phrase.section}: ${phrase.purpose}`,
            verification: "source_verified",
            sortOrder: index,
            createdAt: new Date(),
            updatedAt: new Date(),
          })
          .run();

        tx.insert(patternExamples)
          .values({
            id: `ex-${id}`,
            patternId: id,
            german: phrase.german,
            english: phrase.purpose,
            position: 0,
            sourceId: WIKIVOYAGE_PHRASEBOOK.id,
          })
          .run();

        result.patterns += 1;
        result.examples += 1;
        result.perLevel[category.defaultCefr ?? "unassigned"] =
          (result.perLevel[category.defaultCefr ?? "unassigned"] ?? 0) + 1;
        result.perCategory[categorySlug] = (result.perCategory[categorySlug] ?? 0) + 1;
      });

      // Curriculum-defined links from this category to existing grammar topics.
      const topics = CATEGORY_GRAMMAR_LINKS[categorySlug] ?? [];
      for (const topicSlug of topics) {
        if (!knownTopics.has(topicSlug)) continue;
        const items = tx
          .select({ id: sentencePatterns.id })
          .from(sentencePatterns)
          .where(eq(sentencePatterns.categoryId, categorySlug))
          .all();
        for (const item of items) {
          const linkId = `lnk-${item.id}-${topicSlug}`;
          const inserted = tx
            .insert(patternGrammarLinks)
            .values({ id: linkId, patternId: item.id, topicSlug, note: null })
            .onConflictDoNothing()
            .run();
          if (Number(inserted.changes ?? 0) > 0) result.grammarLinks += 1;
        }
      }
    }
  });

  return result;
}

export interface PatternQuery {
  /** Free-text keyword matched against title, purpose and German template. */
  keyword?: string;
  category?: string;
  cefr?: string;
  limit?: number;
}

export interface PatternSummary {
  id: string;
  title: string;
  germanTemplate: string;
  englishExplanation: string | null;
  cefrLevel: string | null;
  categorySlug: string;
  categoryName: string;
  register: string | null;
  verification: string;
  exampleCount: number;
}

/** Keyword / category / CEFR / purpose search over the pattern database. */
export function searchPatterns(query: PatternQuery = {}): PatternSummary[] {
  const db = getDb();
  const limit = Math.min(Math.max(1, query.limit ?? 100), 500);
  const keyword = (query.keyword ?? "").trim().toLocaleLowerCase("de");

  const conditions: Array<ReturnType<typeof sql>> = [];
  if (query.category) conditions.push(sql`p.category_id = ${query.category}`);
  if (query.cefr) conditions.push(sql`p.cefr_level = ${query.cefr}`);
  if (keyword) {
    const contains = `%${keyword}%`;
    conditions.push(sql`(
      lower(p.title) LIKE ${contains}
      OR lower(p.purpose) LIKE ${contains}
      OR lower(p.german_template) LIKE ${contains}
      OR lower(coalesce(p.context_of_use, '')) LIKE ${contains}
      OR lower(coalesce(p.register, '')) LIKE ${contains}
    )`);
  }

  let where = sql``;
  if (conditions.length > 0) {
    where = sql`WHERE ${conditions[0]}`;
    for (let index = 1; index < conditions.length; index += 1) {
      where = sql`${where} AND ${conditions[index]}`;
    }
  }

  const order = keyword
    ? sql`ORDER BY
        CASE WHEN lower(p.title) = ${keyword} THEN 0
             WHEN lower(p.title) LIKE ${`${keyword}%`} THEN 1
             ELSE 2 END,
        c.sort_order, p.sort_order`
    : sql`ORDER BY c.sort_order, p.sort_order`;

  return db.all(sql`
    SELECT p.id, p.title, p.german_template AS germanTemplate,
           p.english_explanation AS englishExplanation,
           p.cefr_level AS cefrLevel, p.register, p.verification,
           c.slug AS categorySlug, c.name AS categoryName,
           (SELECT count(*) FROM pattern_examples e WHERE e.pattern_id = p.id) AS exampleCount
    FROM sentence_patterns p
    JOIN pattern_categories c ON c.id = p.category_id
    ${where}
    ${order}
    LIMIT ${limit}
  `) as PatternSummary[];
}

export interface PatternReport {
  patterns: number;
  categories: number;
  categoriesWithPatterns: number;
  perLevel: Record<string, number>;
  perCategory: Array<{ slug: string; name: string; patterns: number; defaultCefr: string | null }>;
  missingTranslations: number;
  missingExamples: number;
  invalidCefr: number;
  duplicatePatterns: number;
  unverified: number;
  audioReferences: number;
  grammarLinks: number;
  patternRelations: number;
  sources: Array<{ name: string; license: string; patterns: number }>;
}

export function buildPatternReport(): PatternReport {
  const db = getDb();
  const scalar = (query: ReturnType<typeof sql>): number => {
    const rows = db.all(query) as Array<{ value: number | string }>;
    return Number(rows[0]?.value ?? 0);
  };

  const patterns = scalar(sql`SELECT count(*) AS value FROM sentence_patterns`);
  const categories = scalar(sql`SELECT count(*) AS value FROM pattern_categories`);
  const categoriesWithPatterns = scalar(
    sql`SELECT count(DISTINCT category_id) AS value FROM sentence_patterns`,
  );
  const missingTranslations = scalar(
    sql`SELECT count(*) AS value FROM sentence_patterns
        WHERE english_explanation IS NULL OR trim(english_explanation) = ''`,
  );
  const missingExamples = scalar(sql`
    SELECT count(*) AS value FROM sentence_patterns p
    WHERE NOT EXISTS (SELECT 1 FROM pattern_examples e WHERE e.pattern_id = p.id)
  `);
  const invalidCefr = scalar(sql`
    SELECT count(*) AS value FROM sentence_patterns
    WHERE cefr_level IS NOT NULL AND cefr_level NOT IN ('A1','A2','B1','B2','C1','C2')
  `);
  const duplicatePatterns = scalar(sql`
    SELECT coalesce(sum(n - 1), 0) AS value FROM (
      SELECT count(*) AS n FROM sentence_patterns
      GROUP BY category_id, lower(german_template) HAVING count(*) > 1
    )
  `);
  const unverified = scalar(
    sql`SELECT count(*) AS value FROM sentence_patterns WHERE verification <> 'source_verified'`,
  );
  const audioReferences = scalar(
    sql`SELECT count(*) AS value FROM sentence_patterns WHERE audio_json IS NOT NULL AND audio_json <> 'null'`,
  );
  const grammarLinks = scalar(sql`SELECT count(*) AS value FROM pattern_grammar_links`);
  const patternRelations = scalar(sql`SELECT count(*) AS value FROM pattern_relations`);

  const levelRows = db.all(sql`
    SELECT coalesce(cefr_level, 'unassigned') AS level, count(*) AS n
    FROM sentence_patterns GROUP BY coalesce(cefr_level, 'unassigned')
  `) as Array<{ level: string; n: number | string }>;
  const perLevel: Record<string, number> = {};
  for (const row of levelRows) perLevel[row.level] = Number(row.n);

  const categoryRows = db.all(sql`
    SELECT c.slug AS slug, c.name AS name, c.default_cefr AS defaultCefr,
           (SELECT count(*) FROM sentence_patterns p WHERE p.category_id = c.id) AS patterns
    FROM pattern_categories c ORDER BY c.sort_order
  `) as Array<{ slug: string; name: string; defaultCefr: string | null; patterns: number | string }>;

  const sourceRows = db.all(sql`
    SELECT s.name AS name, s.license AS license,
           (SELECT count(*) FROM sentence_patterns p WHERE p.source_id = s.id) AS patterns
    FROM pattern_sources s
  `) as Array<{ name: string; license: string; patterns: number | string }>;

  return {
    patterns,
    categories,
    categoriesWithPatterns,
    perLevel,
    perCategory: categoryRows.map((row) => ({
      slug: row.slug,
      name: row.name,
      defaultCefr: row.defaultCefr,
      patterns: Number(row.patterns),
    })),
    missingTranslations,
    missingExamples,
    invalidCefr,
    duplicatePatterns,
    unverified,
    audioReferences,
    grammarLinks,
    patternRelations,
    sources: sourceRows.map((row) => ({
      name: row.name,
      license: row.license,
      patterns: Number(row.patterns),
    })),
  };
}
