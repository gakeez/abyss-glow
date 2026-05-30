import { GoogleGenAI } from "@google/genai";
import { normalizeFinalTranscriptText } from "./transcript-assembly";

export type TranscriptCleanupSourceRow = {
  id: string;
  clientMessageId: string;
  sequence: number;
  speaker: "user" | "agent";
  text: string;
};

export type ParsedTranscriptCleanupRow = {
  sequence: number;
  speaker: "user" | "agent";
  cleanedText: string;
};

export type ValidatedTranscriptCleanupRow = {
  sourceTranscriptChunkId: string;
  sequence: number;
  speaker: "user" | "agent";
  rawText: string;
  cleanedText: string;
  changed: boolean;
};

export type TranscriptCleanupResult = {
  rows: ValidatedTranscriptCleanupRow[];
  warnings: string[];
};

const TRANSCRIPT_CLEANUP_MAX_INPUT_CHARS = 24000;
const TRANSCRIPT_CLEANUP_MAX_OUTPUT_TOKENS = 5000;
const MAX_CLEANED_TEXT_EXTRA_CHARS = 120;
const MAX_CLEANED_TEXT_MULTIPLIER = 2;
const COMMON_SENTENCE_STARTERS = new Set([
  "A",
  "Ah",
  "Also",
  "And",
  "But",
  "Do",
  "Does",
  "Did",
  "How",
  "I",
  "If",
  "It",
  "Maybe",
  "My",
  "No",
  "Oh",
  "Okay",
  "So",
  "That",
  "The",
  "Then",
  "This",
  "Wait",
  "We",
  "Well",
  "What",
  "When",
  "Where",
  "Why",
  "Yeah",
  "Yes",
  "You",
  "Your",
]);

export async function cleanupTranscriptRows(
  transcriptRows: TranscriptCleanupSourceRow[],
  model: string,
): Promise<TranscriptCleanupResult> {
  const apiKey = process.env.GEMINI_API_KEY;

  if (!apiKey) {
    throw new Error("GEMINI_API_KEY is not configured.");
  }

  const ai = new GoogleGenAI({ apiKey });
  const response = await ai.models.generateContent({
    model,
    contents: buildTranscriptCleanupPrompt(transcriptRows),
    config: {
      maxOutputTokens: TRANSCRIPT_CLEANUP_MAX_OUTPUT_TOKENS,
      temperature: 0,
    },
  });

  const parsedRows = parseTranscriptCleanupResponse(response.text);
  return validateCleanedTranscript(transcriptRows, parsedRows);
}

export function parseTranscriptCleanupResponse(
  value: string | undefined,
): ParsedTranscriptCleanupRow[] {
  if (!value?.trim()) {
    return [];
  }

  try {
    const parsed = JSON.parse(stripJsonCodeFence(value)) as unknown;
    const rawRows = getRawCleanupRows(parsed);

    return rawRows
      .map(parseCleanupRow)
      .filter((row): row is ParsedTranscriptCleanupRow => Boolean(row));
  } catch {
    return [];
  }
}

export function validateCleanedTranscript(
  sourceRows: TranscriptCleanupSourceRow[],
  cleanedRows: ParsedTranscriptCleanupRow[],
): TranscriptCleanupResult {
  if (sourceRows.length !== cleanedRows.length) {
    throw new Error("Transcript cleanup chunk count mismatch.");
  }

  const warnings: string[] = [];
  const rows = sourceRows.map((sourceRow, index) => {
    const cleanedRow = cleanedRows[index];

    if (
      sourceRow.sequence !== cleanedRow.sequence ||
      sourceRow.speaker !== cleanedRow.speaker
    ) {
      throw new Error("Transcript cleanup sequence or speaker mismatch.");
    }

    const rawText = sourceRow.text.trim();
    const normalizedRawText = normalizeFinalTranscriptText(sourceRow.text);
    let cleanedText = normalizeFinalTranscriptText(cleanedRow.cleanedText);
    const fallbackReason = getRowFallbackReason(
      sourceRow,
      normalizedRawText,
      cleanedText,
    );

    if (fallbackReason) {
      warnings.push(`sequence ${sourceRow.sequence}: ${fallbackReason}`);
      cleanedText = rawText;
    }

    return {
      sourceTranscriptChunkId: sourceRow.id,
      sequence: sourceRow.sequence,
      speaker: sourceRow.speaker,
      rawText: sourceRow.text,
      cleanedText,
      changed: cleanedText !== rawText,
    };
  });

  return { rows, warnings };
}

function buildTranscriptCleanupPrompt(rows: TranscriptCleanupSourceRow[]) {
  const transcript = clipFromEnd(
    rows
      .map(
        (row) =>
          JSON.stringify({
            sequence: row.sequence,
            speaker: row.speaker,
            text: row.text,
          }),
      )
      .join("\n"),
    TRANSCRIPT_CLEANUP_MAX_INPUT_CHARS,
  );

  return `
You clean transcript chunks from a real-time voice conversation.

Return JSON only:
{
  "chunks": [
    {
      "sequence": 0,
      "speaker": "user|agent",
      "cleaned_text": "cleaned text"
    }
  ]
}

Rules:
- Keep the exact number of chunks, sequence values, and speakers.
- Only fix obvious ASR split words, punctuation spacing, repeated fragments, and contractions.
- Do not use Alex/agent turns to rewrite user turns.
- Do not guess proper nouns, names, places, show titles, or favorites.
- Never change "several" or similar ASR output into "Severance".
- If uncertain, keep the original text.

Transcript chunks:
${transcript}
`.trim();
}

function getRowFallbackReason(
  sourceRow: TranscriptCleanupSourceRow,
  rawText: string,
  cleanedText: string,
) {
  if (!cleanedText) {
    return "empty cleaned text";
  }

  if (
    cleanedText.length >
    Math.max(
      rawText.length * MAX_CLEANED_TEXT_MULTIPLIER,
      rawText.length + MAX_CLEANED_TEXT_EXTRA_CHARS,
    )
  ) {
    return "cleaned text expanded too much";
  }

  if (sourceRow.speaker === "user") {
    const addedProperNouns = getAddedProperNouns(rawText, cleanedText);

    if (addedProperNouns.length > 0) {
      return `added proper nouns: ${addedProperNouns.join(", ")}`;
    }
  }

  return null;
}

function getAddedProperNouns(sourceText: string, cleanedText: string) {
  const sourceTerms = new Set(
    extractObviousProperNouns(sourceText).map((term) => term.toLowerCase()),
  );

  return extractObviousProperNouns(cleanedText).filter(
    (term) => !sourceTerms.has(term.toLowerCase()),
  );
}

function extractObviousProperNouns(text: string) {
  const terms: string[] = [];
  const matches = text.matchAll(/\b[A-Z][A-Za-z0-9'’-]{2,}\b/g);

  for (const match of matches) {
    const term = match[0];
    const before = text.slice(0, match.index).trimEnd();
    const isSentenceStart = !before || /[.!?]\s*$/.test(before);

    if (isSentenceStart && COMMON_SENTENCE_STARTERS.has(term)) {
      continue;
    }

    terms.push(term);
  }

  return Array.from(new Set(terms));
}

function stripJsonCodeFence(value: string) {
  const trimmed = value.trim();
  const fenced = trimmed.match(/^```(?:json)?\s*([\s\S]*?)\s*```$/i);
  return fenced ? fenced[1].trim() : trimmed;
}

function getRawCleanupRows(parsed: unknown): unknown[] {
  if (Array.isArray(parsed)) {
    return parsed;
  }

  if (!parsed || typeof parsed !== "object") {
    return [];
  }

  const record = parsed as Record<string, unknown>;
  return Array.isArray(record.chunks) ? record.chunks : [];
}

function parseCleanupRow(raw: unknown): ParsedTranscriptCleanupRow | null {
  if (!raw || typeof raw !== "object") {
    return null;
  }

  const record = raw as Record<string, unknown>;
  const sequence = Number(record.sequence);
  const speaker = record.speaker;
  const cleanedText = readString(record.cleaned_text ?? record.cleanedText);

  if (!Number.isInteger(sequence) || sequence < 0) {
    return null;
  }

  if (speaker !== "user" && speaker !== "agent") {
    return null;
  }

  if (!cleanedText) {
    return null;
  }

  return {
    sequence,
    speaker,
    cleanedText,
  };
}

function readString(value: unknown) {
  return typeof value === "string" ? value.trim() : "";
}

function clipFromEnd(value: string, maxLength: number) {
  if (value.length <= maxLength) {
    return value;
  }

  return value.slice(value.length - maxLength);
}
