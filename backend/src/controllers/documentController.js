import { randomUUID } from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import mongoose from "mongoose";
import { UPLOADS_DIR, resolveStoredUploadPath } from "../config/paths.js";
import TranslationHistory from "../models/TranslationHistory.js";
import { translateDocument } from "../services/documentLlmService.js";
import { extractDocument } from "../services/documentService.js";
import { exportDocxWithOriginalLayout } from "../services/docxLayoutService.js";
import { exportTranslatedPdf } from "../services/pdfExportService.js";
import { createPerfTracker } from "../utils/perfLogger.js";

const supported = new Set(["vi", "en", "ja", "ko", "zh", "fr", "de", "es"]);

function buildDocumentStats(extractedMeta, llmStats, totalMs) {
  return {
    detectedLanguage: llmStats.detectedLanguage,
    docType: extractedMeta?.docType ?? "unknown",
    pageCount: extractedMeta?.pageCount ?? null,
    ocrPageCount: extractedMeta?.ocrPageCount ?? 0,
    totalBlocks: llmStats.totalBlocks,
    uniqueSegments: llmStats.uniqueSegments,
    deduplicatedBlocks: llmStats.deduplicatedBlocks ?? 0,
    cachedSegments: llmStats.cachedSegments ?? 0,
    totalChunks: llmStats.totalChunks,
    completedChunks: llmStats.completedChunks,
    failedChunks: llmStats.failedChunks,
    sourceChars: llmStats.sourceChars,
    translatedChars: llmStats.translatedChars,
    ollamaCalls: llmStats.ollamaCalls,
    promptTokens: llmStats.promptTokens,
    evalTokens: llmStats.evalTokens,
    promptEvalMs: llmStats.promptEvalMs,
    evalMs: llmStats.evalMs,
    loadMs: llmStats.loadMs,
    tokensPerSecond: llmStats.tokensPerSecond ?? null,
    ttfrMs: llmStats.ttfrMs,
    totalMs,
  };
}

export async function createDocumentTranslation(req, res) {
  const perf = req._perf || createPerfTracker("DOC");
  const { sourceLanguage = "auto", targetLanguage = "en" } = req.body || {};
  const valStart = perf.now();

  if (!req.file) {
    perf.step("File validation failed", valStart, "missing=true");
    return res
      .status(400)
      .json({ success: false, message: "Vui lòng chọn file DOCX hoặc PDF." });
  }
  if (
    !supported.has(targetLanguage) ||
    (sourceLanguage !== "auto" && !supported.has(sourceLanguage))
  ) {
    perf.step("Language validation failed", valStart);
    return res
      .status(400)
      .json({ success: false, message: "Ngôn ngữ không hợp lệ." });
  }

  const ext = path.extname(req.file.originalname || "").toLowerCase();
  perf.step(
    "File validation+type completed",
    valStart,
    `type=${ext || "unknown"} sizeBytes=${req.file.size}`,
  );

  const abortController = new AbortController();
  const handleClose = () => {
    if (!res.writableEnded) {
      abortController.abort();
    }
  };
  res.on("close", handleClose);

  try {
    let extracted;
    const parseStart = perf.now();
    perf.mark("Document parsing started", `type=${ext}`);
    try {
      extracted = await extractDocument(req.file, perf);
    } catch (error) {
      perf.step("Document parsing failed", parseStart, `reason=${error.message}`);
      console.error("Đọc tài liệu:", error.message);
      return res.status(422).json({
        success: false,
        message:
          error.message ||
          "Không đọc được tài liệu. File có thể bị hỏng hoặc được bảo vệ bằng mật khẩu.",
      });
    }

    const totalChars = extracted.blocks.reduce(
      (sum, b) => sum + b.originalText.length,
      0,
    );
    perf.step(
      "Document parsing completed",
      parseStart,
      `docType=${extracted.meta?.docType} pages=${extracted.meta?.pageCount ?? "n/a"} blocks=${extracted.blocks.length} totalChars=${totalChars}`,
    );

    let translatedOutcome;
    const transStart = perf.now();
    perf.mark(
      "Translation started",
      `source=${sourceLanguage} target=${targetLanguage}`,
    );
    try {
      translatedOutcome = await translateDocument({
        blocks: extracted.blocks,
        sourceLanguage,
        targetLanguage,
        callerSignal: abortController.signal,
        perf,
        returnWithStats: true,
      });
    } catch (error) {
      if (abortController.signal.aborted) {
        return;
      }
      perf.step(
        "Document translation failed",
        transStart,
        `status=${error.status || 502}`,
      );
      console.error("Dịch tài liệu:", error.message);
      return res.status(error.status || 502).json({
        success: false,
        message: error.message || "Không dịch được tài liệu.",
      });
    }

    const blocks = translatedOutcome.blocks;
    perf.step("Translation completed", transStart, `blocks=${blocks.length}`);

    const asmStart = perf.now();
    const fileName =
      randomUUID() + path.extname(req.file.originalname).toLowerCase();
    const fullPath = path.join(UPLOADS_DIR, fileName);
    const originalText = blocks.map((b) => b.originalText).join("\n\n");
    const translatedText = blocks.map((b) => b.translatedText).join("\n\n");

    try {
      await fs.mkdir(UPLOADS_DIR, { recursive: true });
      await fs.writeFile(fullPath, req.file.buffer);
      const history = await TranslationHistory.create({
        type: "document",
        sourceLanguage,
        targetLanguage,
        originalText,
        translatedText,
        fileName: req.file.originalname,
        filePath: `uploads/${fileName}`,
        documentBlocks: blocks,
      });
      perf.step(
        "Document assembly+DB completed",
        asmStart,
        `translatedChars=${translatedText.length}`,
      );
      const totalMs = perf.elapsedMs();
      perf.mark("Response sent", `status=200 totalDuration=${totalMs}ms`);

      const stats = buildDocumentStats(
        extracted.meta,
        translatedOutcome.stats,
        totalMs,
      );

      return res.json({
        success: true,
        message: "Dịch tài liệu thành công.",
        data: {
          historyId: history._id,
          fileName: req.file.originalname,
          sourceLanguage,
          targetLanguage,
          translatedText,
          blocks,
          warnings: extracted.warnings,
          stats,
        },
      });
    } catch (error) {
      await fs.unlink(fullPath).catch(() => {});
      console.error("Lưu tài liệu:", error.message);
      return res.status(500).json({
        success: false,
        message:
          "Đã dịch nhưng không lưu được lịch sử. Kiểm tra MongoDB và thư mục uploads.",
      });
    }
  } finally {
    res.off("close", handleClose);
  }
}

export async function streamDocumentTranslation(req, res) {
  const perf = req._perf || createPerfTracker("DOC_STREAM");
  const { sourceLanguage = "auto", targetLanguage = "en" } = req.body || {};

  if (!req.file) {
    return res
      .status(400)
      .json({ success: false, message: "Vui lòng chọn file DOCX hoặc PDF." });
  }
  if (
    !supported.has(targetLanguage) ||
    (sourceLanguage !== "auto" && !supported.has(sourceLanguage))
  ) {
    return res
      .status(400)
      .json({ success: false, message: "Ngôn ngữ không hợp lệ." });
  }

  const abortController = new AbortController();
  const handleClose = () => {
    if (!res.writableEnded) {
      abortController.abort();
    }
  };
  res.on("close", handleClose);

  const sendEvent = (payload) => {
    if (!res.destroyed && !res.writableEnded) {
      res.write(`${JSON.stringify({ requestId: perf.requestId, ...payload })}\n`);
      res.flush?.();
    }
  };

  res.setHeader("Content-Type", "application/x-ndjson; charset=utf-8");
  res.setHeader("Cache-Control", "no-cache, no-transform");
  res.setHeader("X-Accel-Buffering", "no");
  res.flushHeaders();

  sendEvent({
    type: "stage",
    stage: "parsing",
    message: "Đang phân tích cấu trúc tài liệu...",
  });

  try {
    let extracted;
    const parseStart = perf.now();
    try {
      extracted = await extractDocument(req.file, perf, {
        onProgress: (prog) => {
          sendEvent({
            type: "stage",
            stage: prog.stage,
            page: prog.page,
            totalPages: prog.totalPages,
            message: prog.message,
          });
        },
      });
    } catch (error) {
      perf.step("Document parsing failed", parseStart, `reason=${error.message}`);
      sendEvent({
        type: "error",
        status: 422,
        message:
          error.message ||
          "Không đọc được tài liệu. File có thể bị hỏng hoặc được bảo vệ bằng mật khẩu.",
      });
      return;
    }

    if (abortController.signal.aborted || res.destroyed) return;

    const totalChars = extracted.blocks.reduce(
      (sum, b) => sum + b.originalText.length,
      0,
    );
    perf.step(
      "Document parsing completed",
      parseStart,
      `docType=${extracted.meta?.docType} pages=${extracted.meta?.pageCount ?? "n/a"} blocks=${extracted.blocks.length} chars=${totalChars}`,
    );

    sendEvent({
      type: "stage",
      stage: "translating",
      message: "Đang chuẩn bị phân đoạn và dịch bằng AI...",
    });

    const translatedOutcome = await translateDocument({
      blocks: extracted.blocks,
      sourceLanguage,
      targetLanguage,
      callerSignal: abortController.signal,
      perf,
      returnWithStats: true,
      onMeta: (meta) => {
        sendEvent({
          type: "meta",
          fileName: req.file.originalname,
          docType: extracted.meta?.docType ?? "unknown",
          pageCount: extracted.meta?.pageCount ?? null,
          ocrPageCount: extracted.meta?.ocrPageCount ?? 0,
          totalBlocks: meta.totalBlocks,
          uniqueSegments: meta.uniqueSegments,
          totalChunks: meta.totalChunks,
          sourceChars: totalChars,
          detectedLanguage: meta.detectedLanguage,
          targetLanguage,
        });
      },
      onChunkProgress: (chunkPayload) => {
        sendEvent({
          type: "chunk",
          ...chunkPayload,
        });
      },
    });

    if (abortController.signal.aborted || res.destroyed) return;

    const blocks = translatedOutcome.blocks;
    const asmStart = perf.now();
    const fileName =
      randomUUID() + path.extname(req.file.originalname).toLowerCase();
    const fullPath = path.join(UPLOADS_DIR, fileName);
    const originalText = blocks.map((b) => b.originalText).join("\n\n");
    const translatedText = blocks.map((b) => b.translatedText).join("\n\n");

    let history;
    try {
      await fs.mkdir(UPLOADS_DIR, { recursive: true });
      await fs.writeFile(fullPath, req.file.buffer);
      history = await TranslationHistory.create({
        type: "document",
        sourceLanguage,
        targetLanguage,
        originalText,
        translatedText,
        fileName: req.file.originalname,
        filePath: `uploads/${fileName}`,
        documentBlocks: blocks,
      });
    } catch (saveErr) {
      await fs.unlink(fullPath).catch(() => {});
      console.error("Lưu tài liệu stream:", saveErr.message);
      sendEvent({
        type: "error",
        status: 500,
        message:
          "Đã dịch nhưng không lưu được lịch sử. Kiểm tra MongoDB và thư mục uploads.",
      });
      return;
    }

    perf.step(
      "Document assembly+DB completed",
      asmStart,
      `translatedChars=${translatedText.length}`,
    );
    const totalMs = perf.elapsedMs();
    const stats = buildDocumentStats(
      extracted.meta,
      translatedOutcome.stats,
      totalMs,
    );
    perf.mark("Stream completed", `totalDuration=${totalMs}ms ttfrMs=${stats.ttfrMs}ms`);

    sendEvent({
      type: "done",
      ttfrMs: stats.ttfrMs,
      totalMs,
      data: {
        historyId: String(history._id),
        fileName: req.file.originalname,
        sourceLanguage,
        targetLanguage,
        translatedText,
        blocks,
        warnings: extracted.warnings,
        stats,
      },
    });
  } catch (error) {
    if (!abortController.signal.aborted && !res.destroyed) {
      sendEvent({
        type: "error",
        status: error.status || 502,
        message: error.message || "Không dịch được tài liệu.",
      });
    }
  } finally {
    res.off("close", handleClose);
    if (!res.destroyed && !res.writableEnded) {
      res.end();
    }
  }
}

export async function downloadDocument(req, res) {
  if (!mongoose.isObjectIdOrHexString(req.params.id)) {
    return res
      .status(400)
      .json({ success: false, message: "ID không hợp lệ." });
  }
  try {
    const doc = await TranslationHistory.findOne({
      _id: req.params.id,
      type: "document",
    });
    if (!doc?.documentBlocks?.length) {
      return res.status(404).json({
        success: false,
        message:
          "Không tìm thấy bản dịch có cấu trúc. Hãy dịch lại tài liệu.",
      });
    }
    const extension = path.extname(doc.fileName || "").toLowerCase();
    if (![".docx", ".pdf"].includes(extension)) {
      return res
        .status(415)
        .json({ success: false, message: "Chỉ hỗ trợ DOCX và PDF." });
    }
    if (!doc.filePath)
      return res
        .status(404)
        .json({ success: false, message: "Không còn đường dẫn file gốc." });
    const originalPath = resolveStoredUploadPath(doc.filePath);
    if (!originalPath)
      return res
        .status(404)
        .json({ success: false, message: "Không còn đường dẫn file gốc." });
    const originalBuffer = await fs.readFile(originalPath);
    const buffer =
      extension === ".docx"
        ? await exportDocxWithOriginalLayout(originalBuffer, doc.documentBlocks)
        : await exportTranslatedPdf(
            doc.documentBlocks,
            originalBuffer,
            doc.targetLanguage,
          );
    const basename = path.basename(
      (doc.fileName || "document").replace(/\\/g, "/"),
    );
    const name =
      basename.slice(0, -extension.length).replace(/[\r\n\x00-\x1f]/g, "") +
      "-translated" +
      extension;
    const encoded = encodeURIComponent(name).replace(
      /['()*]/g,
      (char) => "%" + char.charCodeAt(0).toString(16).toUpperCase(),
    );
    res.setHeader(
      "Content-Type",
      extension === ".pdf"
        ? "application/pdf"
        : "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    );
    res.setHeader(
      "Content-Disposition",
      `attachment; filename="translation${extension}"; filename*=UTF-8''${encoded}`,
    );
    res.setHeader("Cache-Control", "no-store");
    return res.send(buffer);
  } catch (error) {
    if (error.code === "ENOENT")
      return res
        .status(404)
        .json({ success: false, message: "Không còn file gốc trên server." });
    console.error("Xuất tài liệu:", error.message);
    return res.status(error.status || 500).json({
      success: false,
      message: error.status ? error.message : "Không tạo được file tải về.",
    });
  }
}
