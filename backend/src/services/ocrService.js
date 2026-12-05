import { createRequire } from "node:module";
import { OPS } from "pdfjs-dist/legacy/build/pdf.mjs";
import { createWorker } from "tesseract.js";
import { TESSDATA_DIR } from "../config/paths.js";
import { createBoundedCache, sha256Key } from "../utils/memoryCache.js";
import { createPerfTracker } from "../utils/perfLogger.js";

const require = createRequire(import.meta.url);
const { createCanvas, ImageData, loadImage } = require("@napi-rs/canvas");

const OCR_CACHE_VERSION = "v2";
const ocrResultCache = createBoundedCache({
  maxEntries: 40,
  ttlMs: 10 * 60_000,
});

const TALL_HEIGHT_THRESHOLD = 2600;
const TALL_ASPECT_THRESHOLD = 2.4;
const MAX_WIDTH_THRESHOLD = 2400;
const TARGET_MAX_WIDTH = 1800;
const DEFAULT_BAND_HEIGHT = 1850;
const BAND_OVERLAP_PX = 130;
const MAX_BANDS = 6;

let sharedWorkerPromise = null;
let ocrQueueTail = Promise.resolve();

async function getSharedOcrWorker() {
  if (!sharedWorkerPromise) {
    sharedWorkerPromise = createWorker(["vie", "eng"], undefined, {
      langPath: TESSDATA_DIR,
      cachePath: TESSDATA_DIR,
      gzip: false,
    }).catch((err) => {
      sharedWorkerPromise = null;
      throw err;
    });
  }
  return sharedWorkerPromise;
}

async function resetSharedOcrWorker() {
  const existing = sharedWorkerPromise;
  sharedWorkerPromise = null;
  if (existing) {
    try {
      const worker = await existing;
      await worker.terminate();
    } catch {
      // Ignore cleanup error
    }
  }
}

export function runSerializedOcr(imageBuffer, perf, tag = "OCR") {
  const task = ocrQueueTail.then(async () => {
    const workerStart = perf ? perf.now() : 0;
    const hadWarmWorker = sharedWorkerPromise !== null;
    const worker = await getSharedOcrWorker();
    const workerInitMs = perf ? perf.elapsedMs(workerStart) : 0;
    perf?.mark(
      `${tag} worker ready`,
      `pooled=${hadWarmWorker} initMs=${workerInitMs}`,
    );

    const recognizeStart = perf ? perf.now() : 0;
    try {
      const ret = await worker.recognize(imageBuffer);
      perf?.step(
        `${tag} recognize completed`,
        recognizeStart,
        `workerInitMs=${workerInitMs} confidence=${ret?.data?.confidence ?? "n/a"}`,
      );
      return ret;
    } catch (err) {
      await resetSharedOcrWorker();
      throw err;
    }
  });

  ocrQueueTail = task.catch(() => {});
  return task;
}

export function normalizeOcrRawText(rawText) {
  return String(rawText || "")
    .trim()
    .replace(/^©\s*/gm, "• ")
    .replace(/\n©\s*/g, "\n• ")
    .replace(/^[o•]\s*/gm, "• ")
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

export function normalizeAndValidateOcrText(rawText, confidence) {
  const cleaned = normalizeOcrRawText(rawText);

  if (!cleaned) {
    return { valid: false, reason: "empty", text: "" };
  }

  const lettersCount = (cleaned.match(/\p{L}/gu) || []).length;
  const alnumCount = (cleaned.match(/[\p{L}\p{N}]/gu) || []).length;

  if (alnumCount === 0) {
    return { valid: false, reason: "symbols_only", text: "" };
  }

  if (typeof confidence === "number" && confidence < 58 && lettersCount < 10) {
    return { valid: false, reason: "low_confidence_noise", text: "" };
  }

  return { valid: true, reason: "ok", text: cleaned };
}

function canonicalLineKey(line) {
  return String(line || "")
    .normalize("NFC")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();
}

function areOverlapLinesDuplicate(lineA, lineB) {
  const keyA = canonicalLineKey(lineA);
  const keyB = canonicalLineKey(lineB);
  if (!keyA || !keyB) return false;
  if (keyA === keyB) return true;

  const shorter = keyA.length <= keyB.length ? keyA : keyB;
  const longer = keyA.length <= keyB.length ? keyB : keyA;

  // Clipped line at horizontal band cut vs complete line in adjacent overlap band
  if (shorter.length >= 10 && longer.includes(shorter)) {
    return true;
  }

  const wordsA = keyA.split(" ").filter(Boolean);
  const wordsB = keyB.split(" ").filter(Boolean);
  if (wordsA.length >= 4 && wordsB.length >= 4) {
    const setB = new Set(wordsB);
    let common = 0;
    for (const w of wordsA) {
      if (setB.has(w)) common += 1;
    }
    const minLen = Math.min(wordsA.length, wordsB.length);
    if (common / minLen >= 0.85) return true;
  }

  return false;
}

/**
 * Merges OCR text from vertically overlapping image bands in reading order,
 * removing duplicated lines in the overlap strip and keeping the fuller unclipped line.
 */
export function mergeOverlappingBandTexts(bandTexts) {
  const mergedLines = [];

  for (const rawBand of bandTexts) {
    const cleaned = normalizeOcrRawText(rawBand);
    if (!cleaned) continue;

    const incomingLines = cleaned.split("\n");
    if (mergedLines.length === 0) {
      mergedLines.push(...incomingLines);
      continue;
    }

    // Find non-empty tail indices of mergedLines (up to 4 lines) and head indices of incomingLines (up to 4 lines)
    const tailNonEmpty = [];
    for (let i = mergedLines.length - 1; i >= 0 && tailNonEmpty.length < 4; i -= 1) {
      if (mergedLines[i].trim()) tailNonEmpty.unshift(i);
    }

    const headNonEmpty = [];
    for (let i = 0; i < incomingLines.length && headNonEmpty.length < 4; i += 1) {
      if (incomingLines[i].trim()) headNonEmpty.push(i);
    }

    let skipIncomingUntil = -1;

    // Check multi-line block overlap first (e.g. 2 or 3 lines repeated across overlap strip)
    for (let k = Math.min(tailNonEmpty.length, headNonEmpty.length); k >= 1; k -= 1) {
      let allMatch = true;
      for (let j = 0; j < k; j += 1) {
        const tailIdx = tailNonEmpty[tailNonEmpty.length - k + j];
        const headIdx = headNonEmpty[j];
        if (!areOverlapLinesDuplicate(mergedLines[tailIdx], incomingLines[headIdx])) {
          allMatch = false;
          break;
        }
      }
      if (allMatch) {
        for (let j = 0; j < k; j += 1) {
          const tailIdx = tailNonEmpty[tailNonEmpty.length - k + j];
          const headIdx = headNonEmpty[j];
          // Prefer whichever copy captured more characters (avoids clipped edge lines)
          if (incomingLines[headIdx].trim().length > mergedLines[tailIdx].trim().length) {
            mergedLines[tailIdx] = incomingLines[headIdx];
          }
        }
        skipIncomingUntil = headNonEmpty[k - 1];
        break;
      }
    }

    const remaining = incomingLines.slice(skipIncomingUntil + 1);
    while (remaining.length > 0 && !remaining[0].trim() && mergedLines.at(-1)?.trim() === "") {
      remaining.shift();
    }
    mergedLines.push(...remaining);
  }

  return normalizeOcrRawText(mergedLines.join("\n"));
}

export function computeVerticalBands(width, height) {
  const scale = width > TARGET_MAX_WIDTH ? TARGET_MAX_WIDTH / width : 1;
  const scaledWidth = Math.max(1, Math.round(width * scale));
  const scaledHeight = Math.max(1, Math.round(height * scale));

  const needsTiling =
    scaledHeight > TALL_HEIGHT_THRESHOLD || scaledHeight / scaledWidth > TALL_ASPECT_THRESHOLD;

  if (!needsTiling) {
    return {
      scaledWidth,
      scaledHeight,
      needsResizeOnly: scale < 1,
      bands: [{ top: 0, height: scaledHeight }],
    };
  }

  const effectiveStride = Math.max(
    DEFAULT_BAND_HEIGHT - BAND_OVERLAP_PX,
    Math.ceil((scaledHeight - BAND_OVERLAP_PX) / MAX_BANDS),
  );
  const bandHeight = effectiveStride + BAND_OVERLAP_PX;

  const bands = [];
  let top = 0;
  while (top < scaledHeight) {
    const h = Math.min(bandHeight, scaledHeight - top);
    bands.push({ top, height: h });
    if (top + h >= scaledHeight) break;
    top += effectiveStride;
  }

  return {
    scaledWidth,
    scaledHeight,
    needsResizeOnly: false,
    bands,
  };
}

/**
 * Smart Image OCR V2:
 * - Bounded SHA-256 memory cache
 * - Direct fast path for standard images
 * - Vertical overlapping band tiling for tall screenshots/documents
 */
export async function recognizeImageSmart(
  imageBuffer,
  { perf: callerPerf, useCache = true } = {},
) {
  const perf = callerPerf || createPerfTracker("IMAGE");
  const cacheKey = useCache ? sha256Key(OCR_CACHE_VERSION, "vie+eng", imageBuffer) : null;

  if (cacheKey) {
    const cached = ocrResultCache.get(cacheKey);
    if (cached) {
      perf.mark("OCR cache hit", `chars=${cached.text.length} bands=${cached.bandCount}`);
      return { ...cached, cacheHit: true };
    }
  }

  const inspectStart = perf.now();
  let decodedImg = null;
  try {
    decodedImg = await loadImage(imageBuffer);
  } catch {
    decodedImg = null;
  }

  if (!decodedImg || (decodedImg.height <= TALL_HEIGHT_THRESHOLD && decodedImg.height / Math.max(1, decodedImg.width) <= TALL_ASPECT_THRESHOLD && decodedImg.width <= MAX_WIDTH_THRESHOLD)) {
    if (decodedImg) {
      perf.step(
        "Image inspected (single-pass)",
        inspectStart,
        `w=${decodedImg.width} h=${decodedImg.height}`,
      );
    }
    const ret = await runSerializedOcr(imageBuffer, perf, "OCR");
    const confidence =
      typeof ret?.data?.confidence === "number" ? ret.data.confidence : null;
    const normalized = normalizeAndValidateOcrText(ret?.data?.text, confidence);
    const outcome = {
      ...normalized,
      confidence,
      width: decodedImg?.width ?? null,
      height: decodedImg?.height ?? null,
      bandCount: 1,
      cacheHit: false,
    };
    if (cacheKey) ocrResultCache.set(cacheKey, outcome);
    return outcome;
  }

  const plan = computeVerticalBands(decodedImg.width, decodedImg.height);
  perf.step(
    "Image inspected (tiled/resized)",
    inspectStart,
    `orig=${decodedImg.width}x${decodedImg.height} scaled=${plan.scaledWidth}x${plan.scaledHeight} bands=${plan.bands.length}`,
  );

  // Render scaled full canvas once in native Skia, then slice bands cleanly
  const prepStart = perf.now();
  const fullCanvas = createCanvas(plan.scaledWidth, plan.scaledHeight);
  const fullCtx = fullCanvas.getContext("2d");
  fullCtx.fillStyle = "#ffffff";
  fullCtx.fillRect(0, 0, plan.scaledWidth, plan.scaledHeight);
  fullCtx.drawImage(decodedImg, 0, 0, plan.scaledWidth, plan.scaledHeight);

  if (plan.bands.length === 1) {
    const resizedPng = fullCanvas.toBuffer("image/png");
    perf.step("Image resize completed", prepStart, `pngBytes=${resizedPng.length}`);
    const ret = await runSerializedOcr(resizedPng, perf, "OCR");
    const confidence =
      typeof ret?.data?.confidence === "number" ? ret.data.confidence : null;
    const normalized = normalizeAndValidateOcrText(ret?.data?.text, confidence);
    const outcome = {
      ...normalized,
      confidence,
      width: decodedImg.width,
      height: decodedImg.height,
      bandCount: 1,
      cacheHit: false,
    };
    if (cacheKey) ocrResultCache.set(cacheKey, outcome);
    return outcome;
  }

  const bandPngs = plan.bands.map((band) => {
    const bandCanvas = createCanvas(plan.scaledWidth, band.height);
    const bCtx = bandCanvas.getContext("2d");
    bCtx.drawImage(
      fullCanvas,
      0,
      band.top,
      plan.scaledWidth,
      band.height,
      0,
      0,
      plan.scaledWidth,
      band.height,
    );
    return bandCanvas.toBuffer("image/png");
  });
  perf.step(
    "Tall image bands prepared",
    prepStart,
    `bands=${bandPngs.length} overlapPx=${BAND_OVERLAP_PX}`,
  );

  const bandTexts = [];
  let weightedConfSum = 0;
  let weightedLenSum = 0;

  for (let i = 0; i < bandPngs.length; i += 1) {
    const ret = await runSerializedOcr(
      bandPngs[i],
      perf,
      `OCR band ${i + 1}/${bandPngs.length}`,
    );
    const text = String(ret?.data?.text || "");
    const conf = typeof ret?.data?.confidence === "number" ? ret.data.confidence : null;
    if (text.trim()) {
      bandTexts.push(text);
      if (conf !== null) {
        const weight = Math.max(1, text.trim().length);
        weightedConfSum += conf * weight;
        weightedLenSum += weight;
      }
    }
  }

  const mergedRaw = mergeOverlappingBandTexts(bandTexts);
  const avgConfidence =
    weightedLenSum > 0 ? Math.round(weightedConfSum / weightedLenSum) : 0;
  const normalized = normalizeAndValidateOcrText(mergedRaw, avgConfidence);

  const outcome = {
    ...normalized,
    confidence: avgConfidence,
    width: decodedImg.width,
    height: decodedImg.height,
    bandCount: bandPngs.length,
    cacheHit: false,
  };
  if (cacheKey) ocrResultCache.set(cacheKey, outcome);
  return outcome;
}

function pdfImageObjectToRgba(imgObj) {
  const { width, height, kind, data } = imgObj || {};
  if (!width || !height || !data) return null;

  const pixelCount = width * height;
  const rgba = new Uint8ClampedArray(pixelCount * 4);

  if (kind === 3 && data.length >= pixelCount * 4) {
    // RGBA_32BPP
    rgba.set(data.subarray(0, pixelCount * 4));
    return { width, height, rgba };
  }

  if (kind === 2 && data.length >= pixelCount * 3) {
    // RGB_24BPP -> RGBA_32BPP
    let src = 0;
    let dst = 0;
    for (let i = 0; i < pixelCount; i += 1) {
      rgba[dst] = data[src];
      rgba[dst + 1] = data[src + 1];
      rgba[dst + 2] = data[src + 2];
      rgba[dst + 3] = 255;
      src += 3;
      dst += 4;
    }
    return { width, height, rgba };
  }

  if (kind === 1) {
    // GRAYSCALE_1BPP -> RGBA_32BPP
    const rowBytes = Math.ceil(width / 8);
    let dst = 0;
    for (let y = 0; y < height; y += 1) {
      const rowOffset = y * rowBytes;
      for (let x = 0; x < width; x += 1) {
        const byte = data[rowOffset + (x >> 3)] ?? 0;
        const bit = (byte >> (7 - (x & 7))) & 1;
        const val = bit ? 255 : 0;
        rgba[dst] = val;
        rgba[dst + 1] = val;
        rgba[dst + 2] = val;
        rgba[dst + 3] = 255;
        dst += 4;
      }
    }
    return { width, height, rgba };
  }

  return null;
}

/**
 * Extracts embedded scanned image XObjects safely (handling RGB_24BPP, 1BPP, RGBA_32BPP
 * without triggering @napi-rs/canvas Skia crashes) or renders vector-only pages,
 * then runs pooled Tesseract OCR. Used selectively ONLY on PDF pages lacking a text layer.
 */
export async function ocrPdfPage(page, pageNumber, perf) {
  const renderStart = perf ? perf.now() : 0;
  const opList = await page.getOperatorList();
  const extractedPngBuffers = [];

  for (let i = 0; i < opList.fnArray.length; i += 1) {
    const fn = opList.fnArray[i];
    if (fn === OPS.paintImageXObject) {
      const imgName = opList.argsArray[i]?.[0];
      if (!imgName) continue;
      const imgObj = await new Promise((resolve) => {
        if (page.objs.has(imgName)) {
          resolve(page.objs.get(imgName));
        } else if (page.commonObjs.has(imgName)) {
          resolve(page.commonObjs.get(imgName));
        } else {
          page.objs.get(imgName, resolve);
        }
      });
      const converted = pdfImageObjectToRgba(imgObj);
      if (converted && converted.width >= 40 && converted.height >= 24) {
        const canvas = createCanvas(converted.width, converted.height);
        const ctx = canvas.getContext("2d");
        const imgData = new ImageData(
          converted.rgba,
          converted.width,
          converted.height,
        );
        ctx.putImageData(imgData, 0, 0);
        extractedPngBuffers.push(canvas.toBuffer("image/png"));
      }
    } else if (fn === OPS.paintInlineImageXObject) {
      const inlineObj = opList.argsArray[i]?.[0];
      const converted = pdfImageObjectToRgba(inlineObj);
      if (converted && converted.width >= 40 && converted.height >= 24) {
        const canvas = createCanvas(converted.width, converted.height);
        const ctx = canvas.getContext("2d");
        const imgData = new ImageData(
          converted.rgba,
          converted.width,
          converted.height,
        );
        ctx.putImageData(imgData, 0, 0);
        extractedPngBuffers.push(canvas.toBuffer("image/png"));
      }
    }
  }

  if (extractedPngBuffers.length > 0) {
    perf?.step(
      `PDF page ${pageNumber} image XObjects extracted`,
      renderStart,
      `images=${extractedPngBuffers.length}`,
    );
    const texts = [];
    let confSum = 0;
    let confCount = 0;

    for (let idx = 0; idx < extractedPngBuffers.length; idx += 1) {
      const res = await recognizeImageSmart(extractedPngBuffers[idx], {
        perf,
        useCache: true,
      });
      if (res.valid && res.text) {
        texts.push(res.text);
        if (typeof res.confidence === "number") {
          confSum += res.confidence;
          confCount += 1;
        }
      }
    }

    const joined = texts.join("\n\n").trim();
    const avgConf = confCount > 0 ? Math.round(confSum / confCount) : null;
    return normalizeAndValidateOcrText(joined, avgConf);
  }

  // Blank page fast-path (no text layer, no embedded images, minimal vector ops)
  if (opList.fnArray.length < 12) {
    perf?.step(`PDF page ${pageNumber} blank fast-skip`, renderStart, `ops=${opList.fnArray.length}`);
    return { valid: false, reason: "empty", text: "" };
  }

  // Vector-outlined text fallback (safe because zero RGB_24BPP XObjects are present)
  const baseViewport = page.getViewport({ scale: 1 });
  const targetScale = Math.min(2.0, Math.max(1.5, 1450 / Math.max(1, baseViewport.width)));
  const viewport = page.getViewport({ scale: targetScale });
  const canvas = createCanvas(Math.ceil(viewport.width), Math.ceil(viewport.height));
  const canvasContext = canvas.getContext("2d");
  canvasContext.fillStyle = "#ffffff";
  canvasContext.fillRect(0, 0, canvas.width, canvas.height);

  await page.render({ canvasContext, viewport }).promise;
  const pngBuffer = canvas.toBuffer("image/png");
  perf?.step(
    `PDF page ${pageNumber} vector rasterized`,
    renderStart,
    `dim=${canvas.width}x${canvas.height} pngBytes=${pngBuffer.length}`,
  );

  const ret = await runSerializedOcr(pngBuffer, perf, `PDF page ${pageNumber} OCR`);
  const confidence =
    typeof ret?.data?.confidence === "number" ? ret.data.confidence : null;
  return normalizeAndValidateOcrText(ret?.data?.text, confidence);
}
