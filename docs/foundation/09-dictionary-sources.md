# 09 — Dictionary Data Sources (Task 06)

Licences were read from each source's own pages/files at evaluation time.

## 1. Candidates evaluated

| Source | Fields available | Size | Licence | Verdict |
| --- | --- | --- | --- | --- |
| **German Wiktionary via kaikki.org (wiktextract)** | headword, POS, gender/article, plural, genitive, infinitive, auxiliary, past participle, Präteritum, comparative/superlative, IPA, audio URLs, hyphenation/syllables, glosses, English translations, example sentences with translations, synonyms/antonyms/related/derived/hyponyms | **99,294,210 B** `.jsonl.gz`, **371,793** records | **CC BY-SA 4.0 + GFDL** — kaikki.org: *"made available under the same licenses as Wiktionary — both CC-BY-SA and GFDL"* | **Selected (primary)** |
| English Wiktionary via kaikki.org | same schema, often richer English glosses | 534,186,395 B `.jsonl.gz` | CC BY-SA 4.0 + GFDL | **Selected as future secondary** — not imported this task (size); covers glosses the German edition lacks |
| Tatoeba (de↔en sentence pairs) | parallel example sentences | export endpoint returned **HTTP 404** from this environment | CC BY 2.0 FR | **Evaluated, not imported** — could not verify availability/licence from here; deferred rather than assumed |
| FreeDict `ger-eng` | TEI dictionary, DE↔EN | download index is JavaScript-driven; no machine-readable link resolved | GPL-2.0-or-later (per project) | **Evaluated, not imported** — source not retrievable at checked URL |
| Wiktionary REST/Action API | live per-page wikitext/JSON | ad-hoc | CC BY-SA 4.0 | **Rejected** — API use for bulk import is rate-limited and not a dataset; no stable snapshot |
| GermaNet / Open Multilingual Wordnet | synsets, word relations | — | GermaNet requires an application/registration | **Rejected** — licence not openly downloadable |
| dict.cc, LEO, PONS | excellent DE↔EN coverage | — | proprietary | **Rejected** — commercial datasets, no redistribution rights |
| Automatic/AI-generated word lists | — | — | n/a | **Rejected by policy** — Task 06 forbids generated definitions |

**Selected combination:** German Wiktionary (de.wiktionary) extracted by kaikki.org as the primary
and only imported source for Task 06; English Wiktionary via the same extractor is the designated
second source to fill English-gloss gaps in a later task. The schema is source-agnostic
(`dictionary_sources`), so adding a source is an import, not a migration.

**Why not depend on one source forever:** the German edition has known gaps (CEFR levels, stress,
frequency, learner-oriented corpora, some English glosses). Those columns exist in the schema and
stay `NULL` until a licensed source supplies them — nothing is inferred.

## 2. Selected source

| | |
| --- | --- |
| Name | Wiktionary (German edition) |
| Extract | kaikki.org / wiktextract, extract 2026-10-29, from dewiktionary dump 2026-10-01 |
| File | `data/sources/kaikki-de.jsonl.gz` — 99,294,210 bytes, 371,793 JSONL records |
| Licence | CC BY-SA 4.0 **and** GNU FDL |
| Licence URL | https://creativecommons.org/licenses/by-sa/4.0/ |
| Attribution | *Dictionary data extracted from German Wiktionary by kaikki.org (wiktextract, Tatu Ylonen), licensed under CC BY-SA 4.0 and the GNU FDL.* |
| Stored in | `dictionary_sources` row, referenced by every entry, sense, example and import run |

ShareAlike is satisfied: this schema, the importer and the report are distributed under the
project's own terms and carry the attribution with the data.

## 3. Actual imported counts (representative import)

Source file: 371,793 records. **Representative import = the first 60,000 source records**
(a reproducible, bounded prefix; the order is not alphabetical, so it spans the POS range).

```
npx tsx scripts/import-dictionary.ts --file=data/sources/kaikki-de.jsonl.gz --limit=60000
```

| Metric | Actual count |
| --- | --- |
| Source records read | 60,000 |
| Dictionary entries inserted | **60,000** |
| Duplicate entries detected / skipped | 0 |
| Invalid records | 0 |
| Senses (meanings) | **90,539** |
| English translations | **127,162** (40,689 distinct) |
| Example sentences | **12,752** |
| Word relationships | **175,885** |
| Unique German headwords | 53,983 |
| Unique headwords after ß/umlaut folding | 53,860 |
| Entries with grammatical information | 20,881 |
| Entries with IPA | 23,076 |
| Entries with audio reference | 55,890 |
| Import duration | 75.2 s |
| Database size after import | 135 MB |

Part-of-speech distribution (actual): noun 26,010 · verb 21,478 · adjective 6,990 ·
proper_noun 3,264 · adverb 883 · interjection 215 · prefix 181 · pronoun 156 · suffix 156 ·
preposition 119 · phrase 110 · numeral 91 · conjunction 74 · character 58 · determiner 53 ·
contraction 40 · article 33 · *(no POS)* 30 · symbol 21 · particle 15 · postposition 14 ·
interfix 5 · punctuation 4.

> No figure above is estimated from the file size — every number is a `count(*)` over the
> imported rows (`buildDictionaryReport()`).

`duplicates (lemma+pos): 2849` counts entries that share a lemma and part of speech but are
**distinct source entries** (separate etymologies/sense sets in Wiktionary). They are kept
deliberately; *import* duplicates (same `source_entry_id`) are rejected by the unique index and
were 0.

## 4. Schema changes (migration `2 — dictionary`)

| Table | Purpose |
| --- | --- |
| `dictionary_sources` | name, edition, version, licence, licence URL, attribution, URL |
| `dictionary_entries` | headword + `headword_norm` + `headword_folded`, POS, CEFR, gender/article, plural, genitive, infinitive, auxiliary, past participle, Präteritum, separable, reflexive, comparative, superlative, IPA, syllables, stress, audio URL + attribution |
| `dictionary_senses` | definition, position, source sense id, usage label, full tag list (JSON) |
| `dictionary_translations` | English translation text + normalised form, per sense |
| `dictionary_examples` | German sentence, English translation, reference, per sense, with source attribution |
| `dictionary_relationships` | synonym / antonym / family / hyponym / hypernym / coordinate / meronym / holonym / related, entry- or sense-level, optional resolved `target_entry_id` |
| `dictionary_import_runs` | status, counters, timestamps, error — the resume and audit record |

Indexes: unique `(source_id, source_entry_id)`; `(language, headword_norm)`;
`headword_folded`; `headword`; `part_of_speech`; `(language, text_norm)` on translations;
`(entry_id, position)` on senses; `(entry_id, relation_type)` and `target_word` on relationships;
example indexes on `entry_id` and `german`.

Existing tables were untouched — migration 2 only adds tables, so **no user data was modified**.

## 5. Import pipeline architecture

```
scripts/import-dictionary.ts        CLI: --file --limit --batch --resume --report
        │
        ▼
src/dictionary/importer.ts          streaming reader (fs stream → gunzip → readline)
        │                           · line-by-line, never loads the file into memory
        ▼
src/dictionary/parseKaikki.ts       source record → ParsedEntry (mapping only, no invention)
        │                           · typed DictionaryParseError for invalid/non-German records
        ▼
src/dictionary/normalize.ts         German-aware normalisation (NFC, casefold, ß/umlaut folding)
        │
        ▼
transactional batch (default 200)   duplicate check → entry → senses → translations → examples
        │                           → relationships, all in one withTransaction()
        ▼
dictionary_import_runs              counters + status (completed / cancelled / failed)
```

- **Batch inserts** — one transaction per batch, not per record.
- **Duplicate detection** — indexed lookup on the unique `(source_id, source_entry_id)` pair;
  a second import of the same file inserts 0 and reports N duplicates.
- **Resume** — `records_processed` is written for every run; `--resume` skips that many source
  lines, so an interrupted import continues exactly where it stopped (covered by a test).
- **Cancellation** — `shouldCancel()` is polled between batches; the run is recorded as
  `cancelled` with its counters, and already-parsed batches are flushed.
- **Progress** — `onProgress` every batch; the CLI prints every 5,000 lines.
- **Background execution** — it is a separate `tsx` process, so it can never block the UI.
- **Attribution** — written to `dictionary_sources` and copied onto every example row.

## 6. Search preparation (no search implemented)

- `headword` keeps the exact source spelling (`Straße`, `Häuser`).
- `headword_norm` = NFC + lowercase, umlauts and ß preserved → case-insensitive lookup.
- `headword_folded` = ß→ss, ä→ae, ö→oe, ü→ue → `Straße` and `Strasse` fold to the same value
  (asserted in tests) while both original spellings remain intact.
- `text_norm` on translations gives case-insensitive English lookup.
- Indexes exist on all four lookup columns; inflected forms are **not** stored yet — the source's
  `forms` array supplies plural/genitive/comparative/superlative, and full form indexing is
  deferred to the search task.

## 7. Tests

`npx vitest run` → **4 files, 72 tests, all passing** (temporary databases only).

| Requirement | Test |
| --- | --- |
| Dataset parsing | `kaikki record parsing` — 10 real source records parsed |
| German characters preserved | `Straße` → norm `straße`, fold `strasse`; `Häuser` plural; examples containing ä/ö/ü/ß survive import |
| English translations imported | `house`, `building` present in `dictionary_translations` |
| Multiple meanings preserved | `Haus` ≥ 2 senses with distinct glosses/translations |
| Grammatical mapping | noun gender/article/plural/genitive/IPA; verb auxiliary/participle/Präteritum/infinitive; adjective comparative/superlative |
| Duplicate detection | second import → 0 inserted, 10 duplicates, row count unchanged |
| Invalid records reported | malformed JSON, non-German entry, missing headword → 3 invalid, import continues |
| Resume / recovery | `limit=4` then `--resume` → skips 4 lines, inserts 6, total 10 |
| Cancellation | stops early with `status: "cancelled"` and partial counters |
| Existing data preserved | settings and vocabulary rows untouched by an import |
| Performance | 10-record import under a 5 s budget (full 60k import measured at 75 s) |
| Quality report | report counts equal actual rows; source and POS breakdowns present |
| Normalisation | `Straße`/`Strasse` fold equal, umlauts folded, translations normalised |

## 8. Known coverage gaps

- **CEFR levels** — not present in Wiktionary; `cefr_level` is always `NULL`.
- **Stress** — not stated structurally; `stress` is `NULL` (never inferred from IPA).
- **Syllables** — only 1,2xx entries carry a hyphenation template; most are `NULL`.
- **Conjugation/declension tables** — only the headline forms are mapped (infinitive, auxiliary,
  past participle, Präteritum, plural, genitive, comparative, superlative); full paradigm tables
  are in the source's `forms` array but are not yet modelled as rows.
- **Separable/reflexive** — detected only when the source states it; otherwise `NULL`, not `false`.
- **Compound words** — no explicit compound relation in the source; not synthesized.
- **`target_entry_id`** — resolved only when the target lemma was already imported; otherwise left
  empty rather than guessed.
- **Audio** — URL references only (Wikimedia Commons); files are not downloaded.
- **Second source (en.wiktionary glosses / Tatoeba examples)** — designed for, not yet imported.
- **Full dataset** — 311,793 of 371,793 source records remain unimported; one command imports the
  rest (`--file=...` with no `--limit`).

## 9. Files

**Created:** `src/dictionary/{sources,normalize,parseKaikki,importer,validate}.ts`,
`scripts/import-dictionary.ts`, `tests/dictionary.test.ts`,
`tests/fixtures/{kaikki-sample,kaikki-invalid}.jsonl`, `docs/foundation/09-dictionary-sources.md`,
`data/sources/kaikki-de.jsonl.gz` (downloaded source artifact, not code).
**Modified:** `src/db/migrations.ts` (migration 2), `src/db/schema.ts` (7 dictionary tables).
**Dependencies added:** `tsx` (runs the TypeScript import/report scripts).
