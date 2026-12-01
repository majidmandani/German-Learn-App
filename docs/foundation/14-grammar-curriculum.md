# 14 — Grammar Curriculum & Content (Task 11)

## 1. Curriculum structure

Defined in `src/grammar/curriculum.ts` — **structure only**; no instructional text is written
there.

| Level | Title | Categories | Topics |
| --- | --- | --- | --- |
| A1 | Beginner | 6 | 21 |
| A2 | Elementary | 4 | 16 |
| B1 | Intermediate | 4 | 14 |
| B2 | Upper Intermediate | 4 | 13 |
| C1 | Advanced | 5 | 12 |
| C2 | Mastery | 3 | 9 |
| **Total** | | **24** | **85** |

- Every topic has a stable `slug`, a neutral scope label, a difficulty (1–5), a CEFR level and a
  category.
- **78 topics declare prerequisites** → **90 prerequisite relations** written (some topics have
  more than one). All resolve; no self-references; validated by tests.
- Overlaps are expressed through prerequisites rather than by claiming exclusive level ownership —
  e.g. `adjective-declension-basic` (A2) → `advanced-adjective-declension` (B1),
  `passive-voice-fundamentals` (B1) → `passive-tenses` (B2) → `advanced-passive-constructions` (C1).
- 85 topics across 6 levels, 24 categories, no duplicate slugs, no broken prerequisites.

## 2. Selected sources and licences

| Source | Licence | Used for | Retrieved |
| --- | --- | --- | --- |
| **English Wikipedia** — selected articles on German grammar, via the public **MediaWiki API** | **CC BY-SA 4.0** | English explanations (introductory section of each article) | 39 titles requested → **38 available**, cached in `data/sources/wikipedia-grammar.json` |
| **German Wiktionary via kaikki.org** (Task 06 dataset) | **CC BY-SA 4.0 + GFDL** | Example sentences (German + English) | read from the local dictionary tables |

Attribution and licence text are stored per source in `grammar_sources` and copied onto every
explanation/example row.

**Candidates evaluated and rejected:**
- **Deutsche Welle / Goethe-Institut** — copyrighted educational material, no redistribution
  permission; not usable for a local dataset.
- **Hammer's German Grammar and similar reference books** — copyrighted, no open licence.
- **Tatoeba** — CC BY 2.0 FR, but the export endpoint was unreachable from this environment
  (HTTP 404) and pairing sentences to grammar topics would require semantic judgement; deferred
  rather than approximated.
- **FreeDict / university OER pages** — no machine-readable, licence-verified download resolved.
- **AI-generated explanations** — prohibited by the task and therefore not used anywhere.

Retrieval uses the sanctioned MediaWiki API (not a scrape of restricted pages), with a
`User-Agent` identifying the importer, and results are cached so the import is reproducible
offline.

## 3. Topics imported per CEFR level

Identical to §1 — **all 85 curriculum topics are imported** as rows in `grammar_topics`
(A1 21 · A2 16 · B1 14 · B2 13 · C1 12 · C2 9), each with its category, level, difficulty and
scope label, plus 90 prerequisite relations.

## 4. Content coverage report (actual imported data)

```
levels                 : 6
categories             : 24
topics                 : 85          {A1:21, A2:16, B1:14, B2:13, C1:12, C2:9}
explanations           : 34
examples               : 12   (across 3 topics)
examples w/o English   : 0
common mistakes        : 0
topic relations        : 90
topics explained       : 34 / 85
topics with examples   : 3 / 85
structure-only topics  : 51
issues                 : 140  (0 error, 140 warning)
```

**Sources actually present in the database**
- English Wikipedia (CC BY-SA 4.0) — 34 explanation rows
- Wiktionary German edition (CC BY-SA 4.0 + GFDL) — 12 example rows

**Content gaps (explicit, not filled):**
- **51 of 85 topics have no explanation.** Reasons: (a) no distinct English Wikipedia article maps
  to the topic, or (b) the article was already assigned to an earlier topic in curriculum order —
  **the same source text is never duplicated across topics** (35 assignments skipped for this
  reason, 6 topics had no article at all).
- **82 of 85 topics have no examples.** The dictionary dataset only carries example sentences for
  lexical entries; grammar-term nouns (*Perfekt*, *Imperativ*, *Präposition*) have none, so only
  topics whose seed is a real word with sentences — `sein-und-haben`, `modal-verbs`,
  `separable-verbs` — received examples.
- **0 common mistakes.** No licensed source of learner-error pairs was available; the table exists
  and stays empty rather than being filled with invented sentences.
- No topic is marked `complete`: `content_status` is `structure_only` or `explained`, derived from
  what was actually written.

## 5. Database changes — migration `7 — grammar_curriculum`

| Table | Purpose |
| --- | --- |
| `grammar_sources` | name, url, licence, licence URL, attribution, retrieved_at |
| `grammar_levels` | A1–C2 (code PK, title, description, sort) |
| `grammar_categories` | level FK, name, description, sort |
| `grammar_topics` | category + level FK, **unique slug**, name, scope, difficulty 1–5, `content_status`, source FK, sort |
| `grammar_explanations` | English explanation, German terminology, when/why, formula, conditions, exceptions, source FK |
| `grammar_examples` | German sentence, English translation, structural explanation, highlight, source FK |
| `grammar_mistakes` | incorrect / correct / explanation / rule reference |
| `grammar_topic_relations` | `prerequisite` / `related` / `overlaps`, unique on (topic, type, target) |
| `grammar_topic_links` | **reserved** for exercises, vocabulary and sentence patterns in later tasks |

Indexes on level+sort, category+sort, topic, examples, mistakes, relations; all child rows cascade
on topic delete. Future exercise/mastery tracking uses the existing
`learning_progress` table with `module = 'grammar'` — no new tracking schema was added.
Existing dictionary, vocabulary, list, flashcard and review data is untouched (tested).

## 6. Import architecture

```
src/grammar/curriculum.ts   A1–C2 taxonomy: levels, categories, topics, prerequisites,
                            source mapping (wikipedia title, example seeds)
src/grammar/sources.ts      licensed source registry + MediaWiki fetch + on-disk cache
src/grammar/import.ts       importCurriculum()      idempotent structure upsert (by slug)
                            importExplanations()    attaches one source article to one topic
                            importExamples()        copies seed examples from the dictionary
                            buildCoverageReport()   reads the DB back and reports facts
scripts/import-grammar.ts   CLI: --refresh (re-fetch), --report (report only)
```

- **Reusable:** `importCurriculum()` re-running adds nothing (verified: `+0/+0/+0/+0`), so future
  curriculum revisions update in place and never delete topics or user progress.
- **Validation before write:** sources are resolved before insert; a topic without an approved
  source simply stays `structure_only`.
- **Duplicate detection:** unique `slug`, unique `(topic, relation, target)`, and a per-run
  "source article already used" guard; explanation/example inserts are guarded by existence checks.
- **Attribution:** written to `grammar_sources` and denormalised onto every content row.
- **Runs out of process** (`npx tsx scripts/import-grammar.ts`), so a large import never blocks
  the UI.
- **No scraping:** only the MediaWiki API and the already-licensed local dictionary dataset.

## 7. Content quality validation

`buildCoverageReport()` reports: topics without explanations · topics without examples ·
examples missing an English translation · rows without source attribution · invalid CEFR levels ·
duplicate topic names inside a category · broken/self-referencing relations · missing
prerequisites · orphan topics · empty explanations or examples. Severity is split into
`error` (structural violations) and `warning` (content gaps).

Current result: **0 errors, 140 warnings** — every warning is a declared content gap. Validation
relies on the licence-verified sources and structural checks, not on AI approval.

## 8. Test results

`npx vitest run` → **9 files, 213 tests, all passing**. New `tests/grammar-content.test.ts`
(**18 tests**): six CEFR levels · every category under its level · every topic has a valid level,
category, difficulty and `structure_only` status · topics-per-level equals the curriculum ·
prerequisite relations all resolve with no self-reference · **idempotent re-import (+0/+0/+0/+0)**
· unique slugs · explanation attached with `CC BY-SA` source attribution and honest
`content_status` · same source article attached only once · re-import duplicates nothing ·
topics without a source stay `structure_only` · example sentences preserve the German text and
English translation with attribution · coverage report has **no error-severity issues** and
`explained + structureOnly = topics` · invalid CEFR level flagged · self-referencing relation
flagged (dangling targets impossible thanks to the FK) · missing prerequisite flagged after a
topic is deleted · **migration safety** (schema version = `migrations.length`, dictionary rows
preserved, all grammar tables/indexes present, future `grammar_topic_links` empty).

## 9. Files

**Created:** `src/grammar/{curriculum,sources,import}.ts`, `scripts/import-grammar.ts`,
`tests/grammar-content.test.ts`, `tests/fixtures/kaikki-grammar-seeds.jsonl`,
`data/sources/wikipedia-grammar.json` (cached source artifact),
`docs/foundation/14-grammar-curriculum.md`.
**Modified:** `src/db/migrations.ts` (7), `src/db/schema.ts` (8 grammar tables).
**Dependencies added:** none (Node's built-in `fetch` performs the API call).

## 10. Remaining content gaps

1. **51/85 topics have no explanation** — no distinct, licence-verified article maps to them.
2. **82/85 topics have no examples** — the dictionary source has sentences only for lexical
   entries, not for grammar-term headwords.
3. **No common mistakes** — no licensed learner-error dataset was available.
4. **No formula/conditions/exceptions/when-why fields populated** — those come from the source
   only where it states them; Wikipedia's introductory sections do not provide structured rules,
   so the columns stay `NULL`.
5. **German terminology column empty** — would need a German-language source with redistribution
   rights.
6. **No exercises, vocabulary links or sentence-pattern links** — tables are prepared
   (`grammar_topic_links`) but intentionally unused until those modules exist.
7. **No mastery/progress tracking for grammar** — uses `learning_progress` when the grammar module
   is built (Task 12+).
8. Wikipedia intros are summaries, not pedagogical lessons; a future pass could enrich topics with
   a properly licensed grammar reference if redistribution permission is obtained.
