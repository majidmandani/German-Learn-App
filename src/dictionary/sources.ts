/**
 * Licensed dictionary sources.
 *
 * Every row imported into `dictionary_entries` points at one of these records
 * through `source_id`, so attribution and licence travel with the data.
 * Licences below were read from the source's own pages at download time
 * (see docs/foundation/09-dictionary-sources.md).
 */

export interface DictionarySource {
  id: string;
  name: string;
  edition?: string;
  /** Extract/dump date, so an import is reproducible. */
  version?: string;
  license: string;
  licenseUrl: string;
  attribution: string;
  url: string;
}

/**
 * German Wiktionary, machine-readable extraction by kaikki.org (wiktextract).
 * Licence stated by kaikki.org: "made available under the same licenses as
 * Wiktionary — both CC-BY-SA and GFDL".
 */
export const KAIKKI_DE: DictionarySource = {
  id: "wiktionary-de-kaikki",
  name: "Wiktionary (German edition)",
  edition: "de.wiktionary.org",
  version: "kaikki extract 2026-10-29 (dewiktionary dump 2026-10-01)",
  license: "CC BY-SA 4.0 and GNU FDL",
  licenseUrl: "https://creativecommons.org/licenses/by-sa/4.0/",
  attribution:
    "Dictionary data extracted from German Wiktionary by kaikki.org " +
    "(wiktextract, Tatu Ylonen), licensed under CC BY-SA 4.0 and the GNU FDL.",
  url: "https://kaikki.org/dictionary/German/",
};

export const SOURCES: Record<string, DictionarySource> = {
  [KAIKKI_DE.id]: KAIKKI_DE,
};
