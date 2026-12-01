/** Licensed source registry for sentence patterns. */

export interface PatternSource {
  id: string;
  name: string;
  url: string;
  license: string;
  licenseUrl: string;
  attribution: string;
}

/**
 * English Wikivoyage's German phrasebook, fetched through the public
 * MediaWiki API (the sanctioned interface — not a scrape) and cached on disk
 * so the import is reproducible offline.
 *
 * Wikivoyage content is licensed under CC BY-SA 4.0 (with GFDL as an
 * alternative), the same terms as its sister projects.
 */
export const WIKIVOYAGE_PHRASEBOOK: PatternSource = {
  id: "wikivoyage-german-phrasebook",
  name: "Wikivoyage — German phrasebook",
  url: "https://en.wikivoyage.org/wiki/German_phrasebook",
  license: "CC BY-SA 4.0",
  licenseUrl: "https://creativecommons.org/licenses/by-sa/4.0/",
  attribution:
    "Phrase content extracted from the English Wikivoyage article “German phrasebook”, " +
    "© Wikivoyage contributors, licensed under CC BY-SA 4.0. Retrieved through the MediaWiki API.",
};

export const PATTERN_SOURCES = [WIKIVOYAGE_PHRASEBOOK];
