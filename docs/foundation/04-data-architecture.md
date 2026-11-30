# 04 — Data Architecture (proposal only)

**No tables are created in this task.** `src/db/schema.ts` stays `export {}`. This document fixes
the entity names, fields and relationships so that five modules can be built without the schema
being re-cut three times.

## Strategy

- **One Drizzle schema file per bounded context**, re-exported from `src/db/schema.ts`
  (`src/db/schema/dictionary.ts`, `progress.ts`, …). Keeps merge conflicts between modules rare.
- **Content vs. learner state are different tables.** Dictionary entries, grammar topics and
  textbook sections are *content* (imported, read-mostly, versioned). Vocabulary, attempts,
  progress and SRS state are *learner data* (written constantly). Never mix them in one row.
- **Polymorphic references only where genuinely polymorphic** (`subject_type` + `subject_id` for
  notes/bookmarks/progress), so adding a 6th note target does not add a 6th table.
- **All timestamps `timestamptz`, all ids `text` (uuid/ksuid) generated app-side**, so rows created
  offline can be merged/synced later without id collisions.
- **JSON columns only for opaque payloads** (AI feedback, import manifests, phoneme scores).
  Anything queried or joined stays a real column.

## Entities

### Shared / platform
| Entity | Purpose | Key fields |
| --- | --- | --- |
| `profiles` | single local learner record (no auth in v1) | `id`, `display_name`, `native_language`, `created_at` |
| `settings` | key/value user settings, typed via zod | `profile_id`, `key`, `value_json` |
| `activity_log` | append-only event stream (drives statistics) | `profile_id`, `occurred_at`, `kind`, `subject_type`, `subject_id`, `payload_json` |
| `daily_stats` | materialised rollup of `activity_log` | `profile_id`, `date`, `metric`, `value` |

### Dictionary & vocabulary (Module 1)
| Entity | Purpose | Key fields |
| --- | --- | --- |
| `dictionary_entries` | headword record from imported dictionary data | `id`, `source_lang`, `target_lang`, `headword`, `headword_norm`, `phonetic`, `source_id` |
| `dictionary_senses` | one meaning under a headword | `entry_id`, `pos`, `definition`, `domain`, `rank` |
| `dictionary_examples` | example sentence for a sense | `sense_id`, `source_text`, `target_text` |
| `vocabulary` | *the learner's* word (a chosen subset of entries) | `id`, `profile_id`, `entry_id?`, `lemma`, `source_lang`, `target_lang`, `status`, `added_at` |
| `vocabulary_glosses` | learner's own translations/notes on a word | `vocabulary_id`, `text`, `is_primary` |
| `srs_cards` | spaced-repetition state, 1:1 with `vocabulary` | `vocabulary_id`, `ease`, `interval_days`, `repetitions`, `due_at`, `last_reviewed_at`, `state` |

Relationships: `entries 1—N senses 1—N examples`; `entries 1—N vocabulary 1—1 srs_cards`;
`vocabulary 1—N vocabulary_glosses`.

### Grammar (Module 5)
| Entity | Purpose |
| --- | --- |
| `grammar_topics` | `id`, `level` (A1–C1), `title`, `summary`, `order_index` |
| `grammar_rules` | `topic_id`, `statement`, `explanation`, `order_index` |
| `sentence_patterns` | `topic_id`, `pattern` (with slots), `translation`, `register`, `difficulty` |
| `pattern_variants` | `pattern_id`, `text`, `translation` — generated/conjugated surface forms |

Relationships: `topics 1—N rules`, `topics 1—N patterns 1—N variants`.
`grammar_topics` is content (versioned, importable) and is *not* the same thing as lesson progress.

### Exercises, pronunciation, writing, listening (Modules 2 & 3)
| Entity | Purpose |
| --- | --- |
| `exercises` | one exercise item: `kind` enum (`listening` \| `writing` \| `pronunciation` \| `mcq` \| `fill`), `prompt_json`, `answer_key_json`, `source_type` (`textbook` \| `generated` \| `manual`), `source_id` |
| `exercise_attempts` | attempt history: `exercise_id`, `profile_id`, `attempted_at`, `user_answer`, `is_correct`, `score`, `feedback_json`, `duration_ms` |
| `pronunciation_attempts` | specialised attempt: `exercise_id?`, `target_text`, `audio_asset_id`, `overall_score`, `phoneme_scores_json`, `wpm`, `model_version` |
| `writing_submissions` | specialised attempt: `prompt`, `text`, `feedback_json`, `scores_json` (`grammar`/`vocabulary`/`coherence`), `revision_of_id?` (self-FK for drafts) |

Relationships: `exercises 1—N exercise_attempts`; `pronunciation_attempts` and `writing_submissions`
are 1:1/1:N extensions of an attempt (they carry fields `exercise_attempts` should not).
`writing_submissions.revision_of_id` → `writing_submissions` (revision chain).

### Textbook library (Module 4)
| Entity | Purpose |
| --- | --- |
| `textbooks` | `id`, `title`, `author`, `language`, `source_type` (`pdf`\|`epub`\|`html`), `file_path`, `checksum`, `imported_at`, `import_status` |
| `textbook_sections` | tree: `textbook_id`, `parent_id?`, `title`, `order_index`, `page_start?`, `page_end?` |
| `content_blocks` | `section_id`, `kind` (`paragraph`\|`heading`\|`image`\|`audio`), `text?`, `asset_id?`, `order_index` |
| `assets` | binary sidecars (audio recordings, images): `kind`, `path`, `mime`, `duration_ms?`, `checksum` |
| `import_jobs` | background-task record: `textbook_id?`, `status`, `stage`, `progress`, `error?`, `started_at`, `finished_at` |

Relationships: `textbooks 1—N sections` (self-referencing tree) `1—N content_blocks`;
`textbooks 1—N import_jobs`; `assets 1—N content_blocks`.

### Progress, notes, statistics (shared)
| Entity | Purpose |
| --- | --- |
| `entity_progress` | generic learner progress: `profile_id`, `subject_type` (`section`\|`topic`\|`exercise_set`), `subject_id`, `status` (`not_started`\|`in_progress`\|`done`), `percent`, `completed_at?`, `updated_at` — unique on `(profile_id, subject_type, subject_id)` |
| `notes` | `profile_id`, `subject_type`, `subject_id`, `body`, `created_at`, `updated_at` |
| `bookmarks` | `profile_id`, `subject_type`, `subject_id`, `label`, `created_at` |
| `study_sessions` | one sitting: `started_at`, `ended_at`, `module`, `summary_json` — the source of "minutes studied" |
| `ai_conversations` / `ai_messages` | AI assistant history (Module 6 cross-cutting): `conversation_id`, `role`, `content`, `token_usage`, `created_at` |

## Relationship overview

```
profiles ─┬─ settings
          ├─ vocabulary ──1─1── srs_cards ──N─1── dictionary_entries ─1─N senses ─1─N examples
          ├─ activity_log ──▶ daily_stats
          ├─ entity_progress ──▶ (sections | topics | exercise_sets)
          ├─ notes / bookmarks ──▶ any subject
          ├─ study_sessions
          └─ exercise_attempts ─N─1─ exercises ─N─1─ (textbook_sections | grammar_topics)
                 ├─ pronunciation_attempts (→ assets)
                 └─ writing_submissions (→ self revision)

textbooks ─1─N textbook_sections ─1─N content_blocks ─N─1 assets
          ─1─N import_jobs
```

## Deferred on purpose
No users/auth table, no cloud sync tables, no full-text search index (SQLite FTS5 added when the
dictionary actually ships), no partitioning of `activity_log` (roll up to `daily_stats` first).
