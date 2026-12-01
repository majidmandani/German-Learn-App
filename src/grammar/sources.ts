import fs from "node:fs";
import path from "node:path";

/**
 * Approved content sources for the grammar knowledge base.
 *
 * Nothing here is generated: explanations come from an open reference work
 * fetched through its public API, and example sentences come from the German
 * Wiktionary dataset already imported in Task 06 (same licence).
 */

export interface ContentSource {
  id: string;
  name: string;
  url: string;
  license: string;
  licenseUrl: string;
  attribution: string;
}

export const WIKIPEDIA_SOURCE: ContentSource = {
  id: "wikipedia-en-german-grammar",
  name: "English Wikipedia (selected articles on German grammar)",
  url: "https://en.wikipedia.org/",
  license: "CC BY-SA 4.0",
  licenseUrl: "https://creativecommons.org/licenses/by-sa/4.0/",
  attribution:
    "Explanation text extracted from English Wikipedia articles, © Wikipedia " +
    "contributors, licensed under CC BY-SA 4.0. Retrieved through the MediaWiki API.",
};

/** The Task 06 dictionary source, reused for example sentences. */
export const WIKTIONARY_SOURCE: ContentSource = {
  id: "wiktionary-de-kaikki",
  name: "Wiktionary (German edition)",
  url: "https://kaikki.org/dictionary/German/",
  license: "CC BY-SA 4.0 and GFDL",
  licenseUrl: "https://creativecommons.org/licenses/by-sa/4.0/",
  attribution:
    "Example sentences extracted from German Wiktionary by kaikki.org " +
    "(wiktextract, Tatu Ylonen), licensed under CC BY-SA 4.0 and the GNU FDL.",
};

export const ALL_SOURCES = [WIKIPEDIA_SOURCE, WIKTIONARY_SOURCE];

export const CEFR_LEVELS = ["A1", "A2", "B1", "B2", "C1", "C2"] as const;

const CACHE_PATH = path.join(process.cwd(), "data", "sources", "wikipedia-grammar.json");

export interface FetchedExplanation {
  title: string;
  /** Null when Wikipedia has no such article. */
  text: string | null;
}

interface CacheFile {
  fetchedAt: string;
  license: string;
  articles: Record<string, string>;
}

/**
 * Fetches the introductory section of each English Wikipedia article through
 * the public MediaWiki API (the sanctioned interface — not a scrape).
 * Results are cached on disk so the import is reproducible without network.
 */
export async function loadExplanations(
  titles: string[],
  options: { refresh?: boolean } = {},
): Promise<Map<string, string>> {
  const unique = Array.from(new Set(titles.filter(Boolean)));

  const cached = readCache();
  if (cached && !options.refresh) {
    const missing = unique.filter((title) => !(title in cached.articles));
    if (missing.length === 0) {
      return new Map(
        unique.map((title) => [title, cached.articles[title]] as const).filter(([, v]) => !!v),
      );
    }
  }

  const articles: Record<string, string> = cached && !options.refresh ? { ...cached.articles } : {};
  const pending = unique.filter((title) => !(title in articles));

  for (let index = 0; index < pending.length; index += 15) {
    const batch = pending.slice(index, index + 15);
    const params = new URLSearchParams({
      action: "query",
      prop: "extracts",
      explaintext: "1",
      exintro: "1",
      exlimit: "max",
      format: "json",
      formatversion: "2",
      redirects: "1",
      titles: batch.join("|"),
    });

    try {
      const response = await fetch(`https://en.wikipedia.org/w/api.php?${params.toString()}`, {
        headers: { "User-Agent": "Deutschwerk-grammar-import/1.0 (offline language app)" },
      });
      if (!response.ok) throw new Error(`Wikipedia responded ${response.status}`);
      const payload = (await response.json()) as {
        query?: {
          pages?: Array<{ title: string; extract?: string; missing?: boolean }>;
          normalized?: Array<{ from: string; to: string }>;
        };
      };

      const normalizedFrom = new Map(
        (payload.query?.normalized ?? []).map((row) => [row.to, row.from]),
      );

      for (const page of payload.query?.pages ?? []) {
        const requested =
          normalizedFrom.get(page.title) ??
          (batch.find(
            (title) => title.toLowerCase() === page.title.toLowerCase(),
          ) as string | undefined);
        const key = requested ?? page.title;
        if (!page.missing && page.extract) articles[key] = page.extract.trim();
        else articles[key] = "";
      }
    } catch (error) {
      console.warn(
        `[grammar] could not fetch ${batch.length} article(s): ${
          error instanceof Error ? error.message : error
        }`,
      );
    }
  }

  writeCache(articles);
  return new Map(
    Object.entries(articles)
      .filter(([, text]) => text.length > 0)
      .map(([title, text]) => [title, text] as const),
  );
}

function readCache(): CacheFile | null {
  try {
    if (!fs.existsSync(CACHE_PATH)) return null;
    return JSON.parse(fs.readFileSync(CACHE_PATH, "utf8")) as CacheFile;
  } catch {
    return null;
  }
}

function writeCache(articles: Record<string, string>): void {
  try {
    fs.mkdirSync(path.dirname(CACHE_PATH), { recursive: true });
    const payload: CacheFile = {
      fetchedAt: new Date().toISOString(),
      license: WIKIPEDIA_SOURCE.license,
      articles,
    };
    fs.writeFileSync(CACHE_PATH, JSON.stringify(payload, null, 2), "utf8");
  } catch (error) {
    console.warn(
      `[grammar] could not write the source cache: ${
        error instanceof Error ? error.message : error
      }`,
    );
  }
}
