export interface HighlightPart {
  text: string;
  match: boolean;
}

export function tokenizeQuery(query: string): string[] {
  return [
    ...new Set(
      query
        .toLowerCase()
        .split(/\s+/)
        .map((t) => t.trim())
        .filter((t) => t.length > 0),
    ),
  ];
}

function buildTrigrams(str: string): Set<string> {
  const padded = `  ${str.toLowerCase()} `;
  const set = new Set<string>();
  for (let i = 0; i <= padded.length - 3; i++) {
    set.add(padded.slice(i, i + 3));
  }
  return set;
}

/**
 * Deterministic trigram similarity in [0, 1] for typo-tolerant prefix/fuzzy matching without DB extension drift.
 */
export function trigramSimilarity(a: string, b: string): number {
  if (!a || !b) return 0;
  const setA = buildTrigrams(a);
  const setB = buildTrigrams(b);
  let intersect = 0;
  for (const gram of setA) {
    if (setB.has(gram)) intersect++;
  }
  const union = setA.size + setB.size - intersect;
  return union === 0 ? 0 : intersect / union;
}

/**
 * Computes relevance score for exact, prefix, multi-token, and fuzzy matches.
 * Returns 0 if the candidate does not meaningfully match the query.
 */
export function scoreSearchMatch(query: string, title: string, body: string = ""): number {
  const q = query.trim().toLowerCase();
  if (!q) return 0;
  const t = title.toLowerCase();
  const b = body.toLowerCase();
  const tokens = tokenizeQuery(q);

  let score = 0;

  if (t === q) score += 120;
  else if (t.startsWith(q)) score += 75;
  else if (t.includes(q)) score += 50;

  if (b.includes(q)) score += 25;

  let matchedTokens = 0;
  for (const tok of tokens) {
    if (t.includes(tok)) {
      score += t.split(/\s+/).some((w) => w.startsWith(tok)) ? 22 : 14;
      matchedTokens++;
    } else if (b.includes(tok)) {
      score += 8;
      matchedTokens++;
    }
  }

  // Fuzzy fallback on title words when exact substring misses slight typos (e.g. "grocries" -> "Groceries")
  if (score === 0 && q.length >= 4) {
    const words = `${t} ${b.slice(0, 160)}`.split(/[^a-z0-9]+/i).filter((w) => w.length >= 3);
    let bestSim = 0;
    for (const tok of tokens) {
      for (const word of words) {
        const sim = trigramSimilarity(tok, word);
        if (sim > bestSim) bestSim = sim;
      }
    }
    if (bestSim >= 0.34) {
      score += Math.round(bestSim * 40);
    }
  } else if (tokens.length > 1 && matchedTokens === tokens.length) {
    score += 20;
  }

  return score;
}

/**
 * Extracts a concise plain-text snippet centered around the first matching token.
 */
export function buildSearchSnippet(
  text: string | null | undefined,
  query: string,
  maxLength: number = 170,
): string {
  const clean = (text ?? "").replace(/\s+/g, " ").trim();
  if (!clean) return "";
  if (clean.length <= maxLength) return clean;

  const lower = clean.toLowerCase();
  const tokens = tokenizeQuery(query);
  let hitIndex = lower.indexOf(query.trim().toLowerCase());
  if (hitIndex === -1) {
    for (const tok of tokens) {
      const idx = lower.indexOf(tok);
      if (idx !== -1) {
        hitIndex = idx;
        break;
      }
    }
  }

  if (hitIndex === -1) {
    return `${clean.slice(0, maxLength - 1).trimEnd()}…`;
  }

  const start = Math.max(0, hitIndex - Math.floor(maxLength / 3));
  const end = Math.min(clean.length, start + maxLength);
  const prefix = start > 0 ? "…" : "";
  const suffix = end < clean.length ? "…" : "";
  return `${prefix}${clean.slice(start, end).trim()}${suffix}`;
}

function escapeRegExp(literal: string): string {
  return literal.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/**
 * Splits plain text into safe highlight segments for pure-React rendering (<mark>), zero HTML injection.
 */
export function splitHighlightParts(text: string, query: string): HighlightPart[] {
  if (!text) return [];
  const tokens = tokenizeQuery(query)
    .filter((t) => t.length >= 2)
    .sort((a, b) => b.length - a.length);
  if (tokens.length === 0) {
    return [{ text, match: false }];
  }

  const pattern = new RegExp(`(${tokens.map(escapeRegExp).join("|")})`, "gi");
  const parts: HighlightPart[] = [];
  let lastIndex = 0;
  let match: RegExpExecArray | null;

  while ((match = pattern.exec(text)) !== null) {
    if (match.index > lastIndex) {
      parts.push({ text: text.slice(lastIndex, match.index), match: false });
    }
    parts.push({ text: match[0], match: true });
    lastIndex = match.index + match[0].length;
    if (match[0].length === 0) break;
  }

  if (lastIndex < text.length) {
    parts.push({ text: text.slice(lastIndex), match: false });
  }
  return parts;
}
