import TranslationHistory from "../models/TranslationHistory.js";
import {
  translateLongTextProgressive,
  translateWithAI,
} from "../services/llmService.js";
import { createPerfTracker } from "../utils/perfLogger.js";

const supportedLanguages = new Set([
  "vi",
  "en",
  "ja",
  "ko",
  "zh",
  "fr",
  "de",
  "es",
]);

const MAX_TEXT_LENGTH = 5000;

function validateTranslationBody(body) {
  const { text, sourceLanguage = "auto", targetLanguage } = body ?? {};

  if (typeof text !== "string" || !text.trim()) {
    return { ok: false, status: 400, message: "Vui lòng nhập văn bản cần dịch." };
  }

  if (text.length > MAX_TEXT_LENGTH) {
    return {
      ok: false,
      status: 400,
      message: `Văn bản không được vượt quá ${MAX_TEXT_LENGTH} ký tự.`,
    };
  }

  if (sourceLanguage !== "auto" && !supportedLanguages.has(sourceLanguage)) {
    return {
      ok: false,
      status: 400,
      message: "Ngôn ngữ nguồn không được hỗ trợ.",
    };
  }

  if (!supportedLanguages.has(targetLanguage)) {
    return {
      ok: false,
      status: 400,
      message: "Vui lòng chọn ngôn ngữ đích hợp lệ.",
    };
  }

  if (sourceLanguage === targetLanguage) {
    return {
      ok: false,
      status: 400,
      message: "Ngôn ngữ nguồn và ngôn ngữ đích phải khác nhau.",
    };
  }

  return { ok: true, text, sourceLanguage, targetLanguage };
}

function mapTranslationErrorToHttp(error) {
  if (error.code === "INVALID_INPUT") {
    return { status: 400, message: error.message };
  }
  if (error.code === "LANGUAGE_UNDETERMINED") {
    return { status: 422, message: error.message };
  }
  if (
    error.code === "AI_TIMEOUT" ||
    error.name === "APIConnectionTimeoutError" ||
    error.name === "TimeoutError" ||
    error.name === "AbortError"
  ) {
    return { status: 504, message: "AI phản hồi quá lâu. Vui lòng thử lại." };
  }
  if (error.code === "OLLAMA_CONNECTION_ERROR") {
    return {
      status: 503,
      message:
        "Không kết nối được Ollama. Hãy kiểm tra ứng dụng Ollama đang chạy.",
    };
  }
  if (
    error.code === "MISSING_API_KEY" ||
    error.status === 401 ||
    error.status === 403 ||
    error.status === 404
  ) {
    return {
      status: 503,
      message:
        "Dịch vụ AI chưa sẵn sàng. Kiểm tra API key và model ở backend.",
    };
  }
  if (error.status === 429) {
    return {
      status: 503,
      message: "Dịch vụ AI đang bị giới hạn hoặc đã hết hạn mức sử dụng.",
    };
  }
  if (error.code === "UNTRANSLATED_TEXT") {
    return {
      status: 502,
      message:
        "Model trả lại văn bản gốc thay vì bản dịch. Hãy thử câu đầy đủ hơn hoặc model khác.",
    };
  }
  return {
    status: 502,
    message: "Không thể nhận bản dịch từ AI. Vui lòng thử lại.",
  };
}

export async function createTranslation(req, res) {
  const validated = validateTranslationBody(req.body);
  if (!validated.ok) {
    return res.status(validated.status).json({
      success: false,
      message: validated.message,
    });
  }

  const { text, sourceLanguage, targetLanguage } = validated;
  const perf = createPerfTracker("TRANSLATE");
  perf.mark(
    "Request received",
    `textLength=${text.length} source=${sourceLanguage} target=${targetLanguage}`,
  );

  try {
    const result = await translateWithAI({
      text,
      sourceLanguage,
      targetLanguage,
      perf,
    });

    const dbStart = perf.now();
    try {
      await TranslationHistory.create({
        originalText: text,
        translatedText: result.translatedText,
        sourceLanguage,
        targetLanguage,
        type: "text",
      });
      perf.step("DB history save", dbStart);
    } catch (saveError) {
      console.error("Không thể lưu lịch sử dịch văn bản:", {
        name: saveError.name,
        message: saveError.message,
        code: saveError.code,
      });

      return res.status(500).json({
        success: false,
        code: "HISTORY_SAVE_FAILED",
        message: "Đã dịch xong nhưng không thể lưu lịch sử. Vui lòng thử lại.",
      });
    }

    perf.mark("Response sent", `status=200 totalDuration=${perf.elapsedMs()}ms`);

    return res.status(200).json({
      success: true,
      message: "Dịch thành công.",
      data: {
        originalText: text,
        sourceLanguage,
        targetLanguage,
        translatedText: result.translatedText,
        detectedLanguage: result.detectedLanguage,
      },
    });
  } catch (error) {
    console.error("Lỗi dịch văn bản:", {
      name: error.name,
      message: error.message,
      status: error.status,
      code: error.code,
    });

    const mapped = mapTranslationErrorToHttp(error);
    return res.status(mapped.status).json({
      success: false,
      message: mapped.message,
    });
  }
}

export async function streamTranslation(req, res) {
  const validated = validateTranslationBody(req.body);
  if (!validated.ok) {
    return res.status(validated.status).json({
      success: false,
      message: validated.message,
    });
  }

  const { text, sourceLanguage, targetLanguage } = validated;
  const perf = createPerfTracker("TRANSLATE_STREAM");
  perf.mark(
    "Stream request received",
    `textLength=${text.length} source=${sourceLanguage} target=${targetLanguage}`,
  );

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

  let ttfrMs = null;

  try {
    const result = await translateLongTextProgressive({
      text,
      sourceLanguage,
      targetLanguage,
      callerSignal: abortController.signal,
      perf,
      onMeta: (meta) => {
        sendEvent({
          type: "meta",
          totalChunks: meta.totalChunks,
          sourceChars: text.length,
          detectedLanguage: meta.detectedLanguage,
          targetLanguage,
        });
      },
      onChunk: (chunkEvent) => {
        if (ttfrMs === null) ttfrMs = chunkEvent.elapsedMs;
        sendEvent({
          type: "chunk",
          ...chunkEvent,
        });
      },
    });

    if (abortController.signal.aborted || res.destroyed) {
      return;
    }

    const dbStart = perf.now();
    const history = await TranslationHistory.create({
      originalText: text,
      translatedText: result.translatedText,
      sourceLanguage,
      targetLanguage,
      type: "text",
    });
    perf.step("DB history save", dbStart);

    const totalMs = perf.elapsedMs();
    perf.mark("Stream completed", `chunks=${result.totalChunks} totalMs=${totalMs}`);

    sendEvent({
      type: "done",
      ttfrMs: ttfrMs ?? totalMs,
      totalMs,
      data: {
        historyId: String(history._id),
        originalText: text,
        sourceLanguage,
        targetLanguage,
        translatedText: result.translatedText,
        detectedLanguage: result.detectedLanguage,
      },
    });
  } catch (error) {
    if (!abortController.signal.aborted && !res.destroyed) {
      const mapped = mapTranslationErrorToHttp(error);
      sendEvent({
        type: "error",
        status: mapped.status,
        message: mapped.message,
      });
    }
  } finally {
    res.off("close", handleClose);
    if (!res.destroyed && !res.writableEnded) {
      res.end();
    }
  }
}
