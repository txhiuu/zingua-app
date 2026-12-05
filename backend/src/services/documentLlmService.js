import { createBoundedCache, sha256Key } from "../utils/memoryCache.js";
import { createPerfTracker, formatOllamaTiming } from "../utils/perfLogger.js";
import {
  LANGUAGE_NAMES,
  buildTranslateGemmaPrompt,
  detectSourceLanguageSmart,
  fastDetectLanguage,
} from "./llmService.js";

// Legacy constants kept for V1 createDocumentChunks unit test compatibility
const CHUNK_MAX_BLOCKS = 18;
const CHUNK_MAX_CHARS = 2200;
const SINGLE_SHOT_MAX_BLOCKS = 20;
const SINGLE_SHOT_MAX_CHARS = 2600;

// V2 Adaptive Document Translation limits
const MAX_DOCUMENT_CHARACTERS = 150_000;
const MAX_DOCUMENT_BLOCKS = 1_500;
const MAX_SUBUNIT_CHARS = 1_350;
const FIRST_CHUNK_TARGET_TOKENS = 145;
const FIRST_CHUNK_MAX_ITEMS = 5;
const NEXT_CHUNK_TARGET_TOKENS = 360;
const NEXT_CHUNK_MAX_ITEMS = 16;
const BOUNDED_CONCURRENCY = 2;
const PER_CHUNK_TIMEOUT_MS = 120_000;
const DOC_CACHE_VERSION = "v2";

const segmentTranslationCache = createBoundedCache({
  maxEntries: 400,
  ttlMs: 15 * 60_000,
});

const LANGUAGES = {
  vi: {
    name: "Vietnamese",
    instruction:
      "Use natural Vietnamese with full diacritics. Translate English prose into Vietnamese.",
  },
  en: {
    name: "English",
    instruction: "Use natural, grammatically correct English.",
  },
  ja: {
    name: "Japanese",
    instruction:
      "Use natural Japanese written in kanji and kana, not romanized Japanese.",
  },
  ko: {
    name: "Korean",
    instruction: "Use natural Korean written in Hangul, not romanized Korean.",
  },
  zh: {
    name: "Simplified Chinese",
    instruction: "Use natural Simplified Chinese characters, not pinyin.",
  },
  fr: {
    name: "French",
    instruction:
      "Use natural French, including correct accents and French grammar.",
  },
  de: {
    name: "German",
    instruction:
      "Use natural German, correct noun capitalization and German grammar.",
  },
  es: {
    name: "Spanish",
    instruction: "Use natural Spanish with correct accents and punctuation.",
  },
};

function failure(message, status = 502) {
  const error = new Error(message);
  error.status = status;
  return error;
}

/**
 * Script-aware token estimator (~tokens for Gemma/Qwen BPE tokenizers).
 */
export function estimateTokenCount(text) {
  if (!text) return 0;
  let cjk = 0;
  let nonAscii = 0;
  let ascii = 0;
  for (let i = 0; i < text.length; i += 1) {
    const code = text.charCodeAt(i);
    if (
      (code >= 0x3040 && code <= 0x30ff) ||
      (code >= 0xac00 && code <= 0xd7af) ||
      (code >= 0x4e00 && code <= 0x9fff)
    ) {
      cjk += 1;
    } else if (code > 0x7f) {
      nonAscii += 1;
    } else {
      ascii += 1;
    }
  }
  return Math.max(1, Math.ceil(cjk * 0.92 + nonAscii * 0.35 + ascii * 0.26));
}

/**
 * Splits an oversized paragraph along sentence boundaries so no single segment overflows context,
 * while preserving exact reassembly order back into the parent paragraph block.
 */
export function splitOversizedParagraph(text, maxChars = MAX_SUBUNIT_CHARS) {
  if (typeof text !== "string" || text.length <= maxChars) {
    return [{ text, separatorAfter: "" }];
  }

  const parts = text.split(/((?<=[.!?。！？;；])\s+|\n+)/u);
  if (parts.length <= 1) {
    return [{ text, separatorAfter: "" }];
  }

  const subUnits = [];
  let cur = "";
  let curSep = "";

  for (let i = 0; i < parts.length; i += 2) {
    const seg = parts[i] ?? "";
    const sep = parts[i + 1] ?? "";
    if (!seg && !sep) continue;

    if (cur && cur.length + curSep.length + seg.length > maxChars) {
      subUnits.push({ text: cur, separatorAfter: curSep });
      cur = seg;
      curSep = sep;
    } else {
      cur = cur ? `${cur}${curSep}${seg}` : seg;
      curSep = sep;
    }
  }

  if (cur) {
    subUnits.push({ text: cur, separatorAfter: curSep });
  }

  return subUnits.length > 0 ? subUnits : [{ text, separatorAfter: "" }];
}

/**
 * Preserved V1 chunking signature for backward compatibility with existing unit tests.
 */
export function createDocumentChunks(blocks) {
  const totalChars = blocks.reduce((sum, b) => sum + b.originalText.length, 0);
  if (blocks.length <= SINGLE_SHOT_MAX_BLOCKS && totalChars <= SINGLE_SHOT_MAX_CHARS) {
    return [blocks.map((block, index) => ({ block, originalIndex: index }))];
  }

  const chunks = [];
  let current = [];
  let currentChars = 0;

  for (let index = 0; index < blocks.length; index += 1) {
    const block = blocks[index];
    const len = block.originalText.length;

    if (
      current.length > 0 &&
      (current.length >= CHUNK_MAX_BLOCKS || currentChars + len > CHUNK_MAX_CHARS)
    ) {
      chunks.push(current);
      current = [];
      currentChars = 0;
    }

    current.push({ block, originalIndex: index });
    currentChars += len;
  }

  if (current.length > 0) {
    chunks.push(current);
  }

  return chunks;
}

/**
 * Smart Adaptive Chunking V2:
 * - Token-aware + Page-boundary-aware
 * - Fast-Start Chunk 0 (~145 tokens) when document spans multiple chunks -> early Time-to-First-Result
 * - Throughput Chunks 1..N (~360 tokens, up to 16 short blocks) -> minimizes prompt overhead on sparse pages
 */
export function createAdaptiveTranslationChunks(
  uniqueItems,
  { fastFirstChunk = true } = {},
) {
  if (uniqueItems.length === 0) return [];

  const totalTokens = uniqueItems.reduce(
    (sum, item) => sum + item.estimatedTokens + 6,
    0,
  );

  // Small document fits comfortably in a single fast request (including sparse multi-page slides <= 225 tokens)
  if (totalTokens <= 225 && uniqueItems.length <= 24) {
    return [uniqueItems];
  }

  const chunks = [];
  let current = [];
  let currentTokens = 0;

  for (let i = 0; i < uniqueItems.length; i += 1) {
    const item = uniqueItems[i];
    const itemCost = item.estimatedTokens + 6;
    const isFirstChunk = fastFirstChunk && chunks.length === 0;
    const targetTokens = isFirstChunk
      ? FIRST_CHUNK_TARGET_TOKENS
      : NEXT_CHUNK_TARGET_TOKENS;
    const maxItems = isFirstChunk ? FIRST_CHUNK_MAX_ITEMS : NEXT_CHUNK_MAX_ITEMS;

    const prevPage = current.at(-1)?.firstPage ?? null;
    const crossesPage =
      prevPage !== null &&
      item.firstPage !== null &&
      item.firstPage !== prevPage;

    const shouldCloseChunk =
      current.length > 0 &&
      (current.length >= maxItems ||
        currentTokens + itemCost > targetTokens ||
        (crossesPage && currentTokens >= targetTokens * 0.72));

    if (shouldCloseChunk) {
      chunks.push(current);
      current = [];
      currentTokens = 0;
    }

    current.push(item);
    currentTokens += itemCost;
  }

  if (current.length > 0) {
    chunks.push(current);
  }

  return chunks;
}

function selectAdaptiveNumCtx(chunkTokens, targetLanguage) {
  const expansion = ["vi", "fr", "de", "es"].includes(targetLanguage) ? 1.45 : 1.25;
  const needed = Math.ceil(chunkTokens * (1 + expansion)) + 260;
  if (needed <= 3600) return 4096;
  if (needed <= 7600) return 8192;
  return 16384;
}

function selectAdaptiveNumPredict(chunkTokens, targetLanguage) {
  const expansion = ["vi", "fr", "de", "es"].includes(targetLanguage) ? 1.65 : 1.4;
  return Math.min(4096, Math.max(256, Math.ceil(chunkTokens * expansion) + 192));
}

function parseTaggedSegments(rawContent, expectedCount) {
  const cleaned = String(rawContent || "")
    .trim()
    .replace(/^```(?:text)?\s*/i, "")
    .replace(/\s*```$/, "");

  const map = new Map();
  const regex = /\[\[#(\d+)\]\]\s*([\s\S]*?)(?=(?:\n*\[\[#\d+\]\])|$)/g;
  let match;
  while ((match = regex.exec(cleaned)) !== null) {
    const idx = Number(match[1]);
    const val = match[2].trim();
    if (Number.isInteger(idx) && val) {
      map.set(idx, val);
    }
  }

  if (map.size !== expectedCount) {
    return null;
  }

  const ordered = [];
  for (let i = 0; i < expectedCount; i += 1) {
    const v = map.get(i);
    if (!v) return null;
    ordered.push(v);
  }
  return ordered;
}

async function callOllamaTranslateGemma({
  baseURL,
  model,
  items,
  sourceLanguage,
  targetLanguage,
  signal,
  chunkLabel,
  perf,
}) {
  const chunkTokens = items.reduce((sum, x) => sum + x.estimatedTokens + 6, 0);
  const numCtx = selectAdaptiveNumCtx(chunkTokens, targetLanguage);
  const numPredict = selectAdaptiveNumPredict(chunkTokens, targetLanguage);

  const isSingle = items.length === 1;
  const payloadText = isSingle
    ? items[0].text
    : items.map((item, idx) => `[[#${idx}]]\n${item.text}`).join("\n\n");

  const markerInstruction = isSingle
    ? ""
    : "Keep every segment marker [[#0]], [[#1]], ... unchanged on its own line in exact order so each segment stays aligned; return only those [[#N]] markers followed by their translations.";

  const prompt = buildTranslateGemmaPrompt(
    payloadText,
    sourceLanguage,
    targetLanguage,
    markerInstruction,
  );

  const ollamaStart = perf.now();
  perf.mark(
    `${chunkLabel} started`,
    `model=${model} items=${items.length} estTokens=${chunkTokens} num_ctx=${numCtx} num_predict=${numPredict}`,
  );

  let response;
  try {
    response = await fetch(`${baseURL}/api/chat`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      signal,
      body: JSON.stringify({
        model,
        stream: false,
        keep_alive: "10m",
        options: {
          temperature: 0,
          num_ctx: numCtx,
          num_predict: numPredict,
        },
        messages: [{ role: "user", content: prompt }],
      }),
    });
  } catch (error) {
    if (signal?.aborted) throw error;
    if (error instanceof TypeError) {
      throw failure(
        "Không kết nối được Ollama. Kiểm tra Ollama và OLLAMA_BASE_URL.",
        503,
      );
    }
    throw error;
  }

  if (!response.ok) {
    throw failure(
      response.status === 404
        ? `Không tìm thấy model "${model}" trong Ollama.`
        : `Ollama trả lỗi HTTP ${response.status}.`,
    );
  }

  const body = await response.json();
  const evalMs = typeof body.eval_duration === "number" ? Math.round(body.eval_duration / 1e6) : 0;
  const promptEvalMs =
    typeof body.prompt_eval_duration === "number"
      ? Math.round(body.prompt_eval_duration / 1e6)
      : 0;
  const loadMs =
    typeof body.load_duration === "number" ? Math.round(body.load_duration / 1e6) : 0;

  perf.step(`${chunkLabel} completed`, ollamaStart, formatOllamaTiming(body));

  if (body.error) {
    throw failure("Ollama báo lỗi khi xử lý tài liệu.");
  }

  const metrics = {
    ollamaCalls: 1,
    loadMs,
    promptTokens: body.prompt_eval_count ?? 0,
    promptEvalMs,
    evalTokens: body.eval_count ?? 0,
    evalMs,
  };

  if (body.done !== true || (body.done_reason && body.done_reason !== "stop")) {
    return { ok: false, reason: "truncated", metrics };
  }

  const content = body.message?.content?.trim();
  if (!content) {
    return { ok: false, reason: "empty", metrics };
  }

  if (isSingle) {
    const cleanedSingle = content.replace(/^\[\[#0\]\]\s*/, "").trim();
    if (!cleanedSingle) return { ok: false, reason: "empty", metrics };
    return { ok: true, translations: [cleanedSingle], metrics };
  }

  const parsed = parseTaggedSegments(content, items.length);
  if (!parsed) {
    return { ok: false, reason: "marker_mismatch", metrics };
  }

  return { ok: true, translations: parsed, metrics };
}

async function fallbackQwenJsonChunk({
  baseURL,
  fallbackModel,
  items,
  sourceLanguage,
  targetLanguage,
  signal,
  chunkLabel,
  perf,
}) {
  const keys = items.map((_, idx) => `p${idx}`);
  const input = Object.fromEntries(items.map((item, idx) => [keys[idx], item.text]));
  const chunkTokens = items.reduce((sum, x) => sum + x.estimatedTokens + 8, 0);
  const numCtx = selectAdaptiveNumCtx(chunkTokens, targetLanguage);
  const numPredict = selectAdaptiveNumPredict(chunkTokens, targetLanguage);
  const target = LANGUAGES[targetLanguage];

  const schema = {
    type: "object",
    properties: {
      translations: {
        type: "object",
        properties: Object.fromEntries(keys.map((k) => [k, { type: "string" }])),
        required: keys,
        additionalProperties: false,
      },
    },
    required: ["translations"],
    additionalProperties: false,
  };

  const sys = [
    `Translate the JSON paragraph map from ${LANGUAGE_NAMES[sourceLanguage]} (${sourceLanguage}) into ${target.name} (${targetLanguage}).`,
    target.instruction,
    `Translate EVERY key (${keys[0]}..${keys[keys.length - 1]}), preserve exact keys, numbers, names, URLs, and newlines; return valid JSON matching {"translations":{"p0":"..."}}.`,
  ].join("\n");

  const start = perf.now();
  const response = await fetch(`${baseURL}/api/chat`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    signal,
    body: JSON.stringify({
      model: fallbackModel,
      stream: false,
      think: false,
      keep_alive: "3m",
      options: { temperature: 0, num_ctx: numCtx, num_predict: numPredict },
      messages: [
        { role: "system", content: sys },
        { role: "user", content: JSON.stringify(input) },
      ],
      format: schema,
    }),
  });

  if (!response.ok) {
    throw failure(`Ollama fallback trả lỗi HTTP ${response.status}.`);
  }

  const body = await response.json();
  perf.step(`${chunkLabel} fallback completed`, start, formatOllamaTiming(body));

  if (body.done !== true || body.done_reason !== "stop") {
    throw failure("Model chưa dịch hoàn chỉnh phân đoạn tài liệu.");
  }

  const parsed = JSON.parse(
    String(body.message?.content || "")
      .trim()
      .replace(/^```(?:json)?\s*/i, "")
      .replace(/\s*```$/, ""),
  );
  const out = keys.map((k) => String(parsed?.translations?.[k] ?? "").trim());
  if (out.some((v) => !v)) {
    throw failure("Model trả thiếu nội dung ở một số đoạn văn.");
  }

  return {
    translations: out,
    metrics: {
      ollamaCalls: 1,
      loadMs: typeof body.load_duration === "number" ? Math.round(body.load_duration / 1e6) : 0,
      promptTokens: body.prompt_eval_count ?? 0,
      promptEvalMs:
        typeof body.prompt_eval_duration === "number"
          ? Math.round(body.prompt_eval_duration / 1e6)
          : 0,
      evalTokens: body.eval_count ?? 0,
      evalMs: typeof body.eval_duration === "number" ? Math.round(body.eval_duration / 1e6) : 0,
    },
  };
}

function mergeMetrics(target, delta) {
  target.ollamaCalls += delta.ollamaCalls || 0;
  target.loadMs += delta.loadMs || 0;
  target.promptTokens += delta.promptTokens || 0;
  target.promptEvalMs += delta.promptEvalMs || 0;
  target.evalTokens += delta.evalTokens || 0;
  target.evalMs += delta.evalMs || 0;
}

async function translateChunkResilient({
  baseURL,
  primaryModel,
  fallbackModel,
  items,
  sourceLanguage,
  targetLanguage,
  makeStepSignal,
  chunkLabel,
  perf,
}) {
  const nonTranslatableMask = items.map((item) => !/\p{L}/u.test(item.text));
  if (nonTranslatableMask.every(Boolean)) {
    return {
      translations: items.map((item) => item.text),
      metrics: {
        ollamaCalls: 0,
        loadMs: 0,
        promptTokens: 0,
        promptEvalMs: 0,
        evalTokens: 0,
        evalMs: 0,
      },
    };
  }

  const aggregateMetrics = {
    ollamaCalls: 0,
    loadMs: 0,
    promptTokens: 0,
    promptEvalMs: 0,
    evalTokens: 0,
    evalMs: 0,
  };

  const attempt = await callOllamaTranslateGemma({
    baseURL,
    model: primaryModel,
    items,
    sourceLanguage,
    targetLanguage,
    signal: makeStepSignal(),
    chunkLabel,
    perf,
  });
  mergeMetrics(aggregateMetrics, attempt.metrics);

  if (attempt.ok) {
    return { translations: attempt.translations, metrics: aggregateMetrics };
  }

  // Self-healing split on marker mismatch or length truncation without loading a second model!
  perf.mark(
    `${chunkLabel} self-healing split`,
    `reason=${attempt.reason} items=${items.length}`,
  );

  if (items.length > 1) {
    const mid = Math.ceil(items.length / 2);
    const left = await translateChunkResilient({
      baseURL,
      primaryModel,
      fallbackModel,
      items: items.slice(0, mid),
      sourceLanguage,
      targetLanguage,
      makeStepSignal,
      chunkLabel: `${chunkLabel}a`,
      perf,
    });
    const right = await translateChunkResilient({
      baseURL,
      primaryModel,
      fallbackModel,
      items: items.slice(mid),
      sourceLanguage,
      targetLanguage,
      makeStepSignal,
      chunkLabel: `${chunkLabel}b`,
      perf,
    });
    mergeMetrics(aggregateMetrics, left.metrics);
    mergeMetrics(aggregateMetrics, right.metrics);
    return {
      translations: [...left.translations, ...right.translations],
      metrics: aggregateMetrics,
    };
  }

  // Single-item last-resort fallback via structured model
  const fb = await fallbackQwenJsonChunk({
    baseURL,
    fallbackModel,
    items,
    sourceLanguage,
    targetLanguage,
    signal: makeStepSignal(),
    chunkLabel,
    perf,
  });
  mergeMetrics(aggregateMetrics, fb.metrics);
  return { translations: fb.translations, metrics: aggregateMetrics };
}

/**
 * Document Translation Engine V2:
 * - Primary dedicated translation model (`translategemma:4b`) + automatic self-healing split/fallback
 * - Sentence-safe oversized paragraph splitting & exact block reassembly
 * - Unique text deduplication across repeated headers/footers/tables + bounded LRU cache
 * - Adaptive Fast-Start Chunk 0 + Throughput Chunks 1..N with Bounded Concurrency = 2
 * - Strict monotonic ordered progressive block & chunk callbacks
 */
export async function translateDocument({
  blocks,
  sourceLanguage = "auto",
  targetLanguage,
  callerSignal,
  perf: callerPerf,
  onMeta,
  onChunkProgress,
  returnWithStats = false,
}) {
  const perf = callerPerf || createPerfTracker("DOC");

  if (!Array.isArray(blocks) || blocks.length === 0) {
    throw failure("Tài liệu không có nội dung để dịch.", 400);
  }

  if (
    !Object.hasOwn(LANGUAGES, targetLanguage ?? "") ||
    (sourceLanguage !== "auto" &&
      !Object.hasOwn(LANGUAGES, sourceLanguage ?? ""))
  ) {
    throw failure("Ngôn ngữ nguồn hoặc đích không hợp lệ.", 400);
  }

  if (
    blocks.some(
      (block) =>
        typeof block?.originalText !== "string" || !block.originalText.trim(),
    )
  ) {
    throw failure("Tài liệu chứa đoạn văn không hợp lệ.", 400);
  }

  const totalCharacters = blocks.reduce(
    (sum, block) => sum + block.originalText.length,
    0,
  );

  if (totalCharacters > MAX_DOCUMENT_CHARACTERS || blocks.length > MAX_DOCUMENT_BLOCKS) {
    throw failure(
      `Tài liệu vượt quá giới hạn xử lý an toàn (${MAX_DOCUMENT_CHARACTERS.toLocaleString("vi-VN")} ký tự / ${MAX_DOCUMENT_BLOCKS} đoạn).`,
      413,
    );
  }

  const baseURL = (
    process.env.OLLAMA_BASE_URL?.trim() || "http://127.0.0.1:11434"
  ).replace(/\/+$/, "");

  const primaryModel =
    process.env.OLLAMA_TRANSLATION_MODEL?.trim() || "translategemma:4b";
  const fallbackModel =
    process.env.OLLAMA_DOCUMENT_MODEL?.trim() ||
    process.env.OLLAMA_DETECTION_MODEL?.trim() ||
    "qwen3:4b";

  const makeStepSignal = () =>
    callerSignal
      ? AbortSignal.any([callerSignal, AbortSignal.timeout(PER_CHUNK_TIMEOUT_MS)])
      : AbortSignal.timeout(PER_CHUNK_TIMEOUT_MS);

  try {
    // 1. Resolve source language once across document sample
    let resolvedSource = sourceLanguage === "auto" ? null : sourceLanguage;
    if (!resolvedSource) {
      const sample = blocks
        .slice(0, 12)
        .map((b) => b.originalText)
        .join("\n");
      const fastDetected = fastDetectLanguage(sample);
      if (fastDetected && fastDetected !== "UNTRANSLATABLE") {
        resolvedSource = fastDetected;
        perf.mark("Fast script language detected for document", `lang=${resolvedSource}`);
      } else {
        resolvedSource = await detectSourceLanguageSmart({
          baseURL,
          model: fallbackModel,
          text: sample,
          signal: makeStepSignal(),
          perf,
        });
      }
    }

    // Short-circuit if source equals target
    if (resolvedSource === targetLanguage) {
      const sameBlocks = blocks.map((b) => ({
        ...b,
        translatedText: b.originalText,
      }));
      const stats = {
        detectedLanguage: resolvedSource,
        model: primaryModel,
        totalBlocks: blocks.length,
        uniqueSegments: 0,
        cachedSegments: 0,
        totalChunks: 1,
        completedChunks: 1,
        failedChunks: 0,
        sourceChars: totalCharacters,
        translatedChars: totalCharacters,
        ollamaCalls: 0,
        promptTokens: 0,
        evalTokens: 0,
        promptEvalMs: 0,
        evalMs: 0,
        loadMs: 0,
        ttfrMs: perf.elapsedMs(),
      };
      onMeta?.({
        totalBlocks: blocks.length,
        uniqueSegments: 0,
        totalChunks: 1,
        detectedLanguage: resolvedSource,
      });
      onChunkProgress?.({
        chunkIndex: 0,
        totalChunks: 1,
        completedChunks: 1,
        completedBlocks: sameBlocks.length,
        totalBlocks: sameBlocks.length,
        blocks: sameBlocks,
        elapsedMs: perf.elapsedMs(),
      });
      return returnWithStats ? { blocks: sameBlocks, stats } : sameBlocks;
    }

    // 2. Expand oversized paragraphs into sentence sub-units & deduplicate identical strings
    const planStart = perf.now();
    const blockSubDescriptors = new Array(blocks.length);
    const uniqueMap = new Map(); // normalizedText -> { key, text, estimatedTokens, firstPage, firstOrder }
    const resolvedTranslations = new Map(); // key -> translatedString
    let totalSubUnits = 0;
    let cachedSegments = 0;

    for (let bIdx = 0; bIdx < blocks.length; bIdx += 1) {
      const block = blocks[bIdx];
      const subParts = splitOversizedParagraph(block.originalText, MAX_SUBUNIT_CHARS);
      const descriptors = [];

      for (const sub of subParts) {
        totalSubUnits += 1;
        const trimmed = sub.text.trim();
        if (!trimmed || !/\p{L}/u.test(trimmed)) {
          descriptors.push({ literal: sub.text, separatorAfter: sub.separatorAfter });
          continue;
        }

        const dedupKey = trimmed.normalize("NFC");
        descriptors.push({ dedupKey, separatorAfter: sub.separatorAfter });

        if (!uniqueMap.has(dedupKey) && !resolvedTranslations.has(dedupKey)) {
          const cacheKey = sha256Key(
            DOC_CACHE_VERSION,
            primaryModel,
            resolvedSource,
            targetLanguage,
            dedupKey,
          );
          const hit = segmentTranslationCache.get(cacheKey);
          if (hit !== undefined) {
            resolvedTranslations.set(dedupKey, hit);
            cachedSegments += 1;
          } else {
            uniqueMap.set(dedupKey, {
              dedupKey,
              cacheKey,
              text: trimmed,
              estimatedTokens: estimateTokenCount(trimmed),
              firstPage: Number.isInteger(block.page) ? block.page : null,
              firstOrder: bIdx,
            });
          }
        }
      }

      blockSubDescriptors[bIdx] = descriptors;
    }

    const pendingUniqueItems = [...uniqueMap.values()];
    const chunks = createAdaptiveTranslationChunks(pendingUniqueItems, {
      fastFirstChunk: true,
    });
    const effectiveTotalChunks = Math.max(1, chunks.length);

    perf.step(
      "Smart chunking+dedup completed",
      planStart,
      `blocks=${blocks.length} subUnits=${totalSubUnits} uniqueToTranslate=${pendingUniqueItems.length} cachedHits=${cachedSegments} chunks=${chunks.length}`,
    );

    onMeta?.({
      totalBlocks: blocks.length,
      uniqueSegments: pendingUniqueItems.length + cachedSegments,
      cachedSegments,
      totalChunks: effectiveTotalChunks,
      detectedLanguage: resolvedSource,
    });

    const translatedBlocks = new Array(blocks.length);
    let emittedBlockCursor = 0;
    let completedChunks = 0;
    let ttfrMs = null;

    const totalMetrics = {
      ollamaCalls: 0,
      loadMs: 0,
      promptTokens: 0,
      promptEvalMs: 0,
      evalTokens: 0,
      evalMs: 0,
    };

    const flushReadyContiguousBlocks = (triggerChunkIndex) => {
      const startCursor = emittedBlockCursor;
      while (emittedBlockCursor < blocks.length) {
        const descList = blockSubDescriptors[emittedBlockCursor];
        const allReady = descList.every(
          (d) => d.literal !== undefined || resolvedTranslations.has(d.dedupKey),
        );
        if (!allReady) break;

        const assembledText = descList
          .map((d) =>
            d.literal !== undefined
              ? `${d.literal}${d.separatorAfter}`
              : `${resolvedTranslations.get(d.dedupKey)}${d.separatorAfter}`,
          )
          .join("")
          .trim();

        translatedBlocks[emittedBlockCursor] = {
          ...blocks[emittedBlockCursor],
          translatedText: assembledText,
        };
        emittedBlockCursor += 1;
      }

      if (emittedBlockCursor > startCursor) {
        const nowElapsed = perf.elapsedMs();
        if (ttfrMs === null) ttfrMs = nowElapsed;
        onChunkProgress?.({
          chunkIndex: triggerChunkIndex,
          totalChunks: effectiveTotalChunks,
          completedChunks: Math.max(1, completedChunks),
          completedBlocks: emittedBlockCursor,
          totalBlocks: blocks.length,
          blocks: translatedBlocks.slice(startCursor, emittedBlockCursor),
          elapsedMs: nowElapsed,
        });
      }
    };

    // Flush immediately if 100% of blocks were satisfied from segment cache!
    if (chunks.length === 0) {
      completedChunks = 1;
      flushReadyContiguousBlocks(0);
    } else {
      // Flush any prefix blocks already in cache before dispatching Ollama
      flushReadyContiguousBlocks(0);

      const concurrency = Math.min(BOUNDED_CONCURRENCY, chunks.length);
      let nextChunkIdx = 0;

      async function chunkWorker(workerIndex) {
        if (workerIndex > 0) {
          // Stagger secondary pipeline worker by 60ms so Chunk 0 always enters Ollama's active slot first
          await new Promise((resolve) => setTimeout(resolve, 60 * workerIndex));
        }
        while (nextChunkIdx < chunks.length) {
          if (callerSignal?.aborted) break;
          const cIdx = nextChunkIdx++;
          const chunkItems = chunks[cIdx];

          const { translations, metrics } = await translateChunkResilient({
            baseURL,
            primaryModel,
            fallbackModel,
            items: chunkItems,
            sourceLanguage: resolvedSource,
            targetLanguage,
            makeStepSignal,
            chunkLabel: `Document Ollama chunk ${cIdx + 1}/${chunks.length}`,
            perf,
          });

          mergeMetrics(totalMetrics, metrics);

          for (let i = 0; i < chunkItems.length; i += 1) {
            const item = chunkItems[i];
            const val = translations[i];
            resolvedTranslations.set(item.dedupKey, val);
            segmentTranslationCache.set(item.cacheKey, val);
          }

          completedChunks += 1;
          flushReadyContiguousBlocks(cIdx);
        }
      }

      await Promise.all(
        Array.from({ length: concurrency }, (_, wIdx) => chunkWorker(wIdx)),
      );
    }

    if (callerSignal?.aborted) {
      throw failure("Đã hủy dịch tài liệu.", 499);
    }

    // Final completeness & ordering verification: never mark partial document as completed
    flushReadyContiguousBlocks(effectiveTotalChunks - 1);
    if (
      emittedBlockCursor !== blocks.length ||
      translatedBlocks.some(
        (b) => !b || typeof b.translatedText !== "string" || !b.translatedText.trim(),
      )
    ) {
      throw failure(
        "Một số phân đoạn tài liệu chưa được dịch đầy đủ. Bản dịch chưa hoàn tất.",
        502,
      );
    }

    const translatedChars = translatedBlocks.reduce(
      (sum, b) => sum + b.translatedText.length,
      0,
    );
    const tokPerSec =
      totalMetrics.evalMs > 0
        ? Number(((totalMetrics.evalTokens * 1000) / totalMetrics.evalMs).toFixed(2))
        : null;

    const stats = {
      detectedLanguage: resolvedSource,
      model: primaryModel,
      totalBlocks: blocks.length,
      uniqueSegments: pendingUniqueItems.length + cachedSegments,
      cachedSegments,
      deduplicatedBlocks: Math.max(
        0,
        totalSubUnits - (pendingUniqueItems.length + cachedSegments),
      ),
      totalChunks: effectiveTotalChunks,
      completedChunks: effectiveTotalChunks,
      failedChunks: 0,
      sourceChars: totalCharacters,
      translatedChars,
      ollamaCalls: totalMetrics.ollamaCalls,
      promptTokens: totalMetrics.promptTokens,
      evalTokens: totalMetrics.evalTokens,
      promptEvalMs: totalMetrics.promptEvalMs,
      evalMs: totalMetrics.evalMs,
      loadMs: totalMetrics.loadMs,
      tokensPerSecond: tokPerSec,
      ttfrMs: ttfrMs ?? perf.elapsedMs(),
    };

    console.log("Dịch tài liệu V2:", {
      model: primaryModel,
      detectedLanguage: resolvedSource,
      targetLanguage,
      chunks: effectiveTotalChunks,
      blocks: blocks.length,
      uniqueTranslated: pendingUniqueItems.length,
      cachedSegments,
      ollamaCalls: totalMetrics.ollamaCalls,
      tokPerSec,
      ttfrMs: stats.ttfrMs,
    });

    return returnWithStats ? { blocks: translatedBlocks, stats } : translatedBlocks;
  } catch (error) {
    if (callerSignal?.aborted) {
      throw failure("Đã hủy dịch tài liệu.", 499);
    }
    if (error.name === "TimeoutError" || error.name === "AbortError") {
      throw failure(
        "Model AI xử lý phân đoạn quá thời gian cho phép. Vui lòng thử lại (các đoạn đã dịch sẽ được giữ trong bộ nhớ đệm).",
        504,
      );
    }
    throw error;
  }
}
