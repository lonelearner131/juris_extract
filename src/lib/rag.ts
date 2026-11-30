import type { ExtractedPage } from "./pdf-processor";

export interface PageChunk {
  text: string;
  pageNumber: number;
  chunkIndex: number;
}

const TARGETED_LEGAL_QUERIES = [
  "Directives, orders, respondent shall, compliance, hereby directed",
  "Timeline, within days, limitation period, appeal, deadline",
  "Nodal officer, responsible department, authority, committee",
];

function tokenize(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, " ")
    .split(/\s+/)
    .filter((t) => t.length > 1);
}

export function chunkPages(
  pages: ExtractedPage[],
  chunkSizeWords = 200,
  overlapWords = 30,
): PageChunk[] {
  const chunks: PageChunk[] = [];
  const step = Math.max(1, chunkSizeWords - overlapWords);
  let chunkIndex = 0;

  for (const page of pages) {
    const words = page.text.split(/\s+/).filter(Boolean);
    if (words.length === 0) continue;

    for (let i = 0; i < words.length; i += step) {
      const slice = words.slice(i, i + chunkSizeWords);
      if (slice.length === 0) continue;
      chunks.push({
        text: slice.join(" "),
        pageNumber: page.pageNumber,
        chunkIndex,
      });
      chunkIndex += 1;
      if (i + chunkSizeWords >= words.length) break;
    }
  }

  return chunks;
}

export function multiQueryRagSearch(
  chunks: PageChunk[],
  topK = 3,
): { context: string; chunksRetrieved: number } {
  if (chunks.length === 0) {
    return { context: "", chunksRetrieved: 0 };
  }

  const docTokens = chunks.map((c) => tokenize(c.text));
  const docFreq = new Map<string, number>();

  for (const tokens of docTokens) {
    const unique = new Set(tokens);
    for (const tok of unique) {
      docFreq.set(tok, (docFreq.get(tok) || 0) + 1);
    }
  }

  const numDocs = chunks.length;
  const idf = (term: string) =>
    Math.log((numDocs + 1) / ((docFreq.get(term) || 0) + 1)) + 1;

  const docVectors = docTokens.map((tokens) => {
    const tf = new Map<string, number>();
    for (const tok of tokens) tf.set(tok, (tf.get(tok) || 0) + 1);
    const vec = new Map<string, number>();
    let normSq = 0;
    for (const [term, count] of tf.entries()) {
      const weight = (count / Math.max(1, tokens.length)) * idf(term);
      vec.set(term, weight);
      normSq += weight * weight;
    }
    return { vec, norm: Math.sqrt(normSq) || 1 };
  });

  const selected = new Map<number, PageChunk>();
  // Always keep first header chunk so case title/date/parties are captured
  selected.set(chunks[0].chunkIndex, chunks[0]);

  for (const query of TARGETED_LEGAL_QUERIES) {
    const qTokens = tokenize(query);
    const qTf = new Map<string, number>();
    for (const tok of qTokens) qTf.set(tok, (qTf.get(tok) || 0) + 1);

    const qVec = new Map<string, number>();
    let qNormSq = 0;
    for (const [term, count] of qTf.entries()) {
      const weight = (count / Math.max(1, qTokens.length)) * idf(term);
      qVec.set(term, weight);
      qNormSq += weight * weight;
    }
    const qNorm = Math.sqrt(qNormSq) || 1;

    const scored = chunks.map((chunk, idx) => {
      const { vec, norm } = docVectors[idx];
      let dot = 0;
      for (const [term, qWeight] of qVec.entries()) {
        const dWeight = vec.get(term);
        if (dWeight) dot += qWeight * dWeight;
      }
      return { chunk, score: dot / (qNorm * norm) };
    });

    scored.sort((a, b) => b.score - a.score);
    for (const entry of scored.slice(0, Math.min(topK, scored.length))) {
      selected.set(entry.chunk.chunkIndex, entry.chunk);
    }
  }

  const ordered = Array.from(selected.values()).sort(
    (a, b) => a.pageNumber - b.pageNumber || a.chunkIndex - b.chunkIndex,
  );

  const context = ordered
    .map((c) => `[Page ${c.pageNumber}]\n${c.text}`)
    .join("\n\n...[CONTINUED]...\n\n");

  return { context, chunksRetrieved: ordered.length };
}
