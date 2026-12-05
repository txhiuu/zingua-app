import fs from "node:fs";
import path from "node:path";
import multer from "multer";
import { v4 as uuidv4 } from "uuid";
import { UPLOADS_DIR } from "../config/paths.js";
import TranslationHistory from "../models/TranslationHistory.js";
import {
  normalizeAndValidateOcrText,
  recognizeImageSmart,
} from "../services/ocrService.js";
import { createPerfTracker } from "../utils/perfLogger.js";

const EMPTY_OCR_MESSAGE =
  "Không tìm thấy văn bản trong ảnh. Vui lòng chọn ảnh khác có chứa nội dung.";

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 5 * 1024 * 1024 },
});

export const uploadImageMiddleware = upload.single("image");
export { normalizeAndValidateOcrText };

export async function handleOCR(req, res, next) {
  const perf = req._perf || createPerfTracker("IMAGE");
  try {
    const valStart = perf.now();
    if (!req.file) {
      perf.step("Image validation failed", valStart, "missing=true");
      return res.status(400).json({
        success: false,
        message: "Vui lòng tải lên một tệp hình ảnh hợp lệ.",
      });
    }
    perf.step("Image validation passed", valStart, `sizeBytes=${req.file.size}`);

    perf.mark("OCR started", "langs=vie+eng");
    const normStart = perf.now();
    const ocrResult = await recognizeImageSmart(req.file.buffer, { perf });

    if (!ocrResult.valid) {
      perf.step(
        "OCR normalization empty",
        normStart,
        `reason=${ocrResult.reason} confidence=${ocrResult.confidence ?? "n/a"}`,
      );
      perf.mark("Response sent", `status=400 totalDuration=${perf.elapsedMs()}ms`);
      return res.status(400).json({
        success: false,
        message: EMPTY_OCR_MESSAGE,
      });
    }

    const cleanedText = ocrResult.text;
    perf.step(
      "OCR normalization completed",
      normStart,
      `textLength=${cleanedText.length} bands=${ocrResult.bandCount} cacheHit=${ocrResult.cacheHit}`,
    );

    const persistStart = perf.now();
    const extension = path.extname(req.file.originalname);
    const fileName = `${uuidv4()}${extension}`;
    const relativeFilePath = `uploads/${fileName}`;
    fs.mkdirSync(UPLOADS_DIR, { recursive: true });
    const fullPath = path.join(UPLOADS_DIR, fileName);
    fs.writeFileSync(fullPath, req.file.buffer);

    await TranslationHistory.create({
      originalText: cleanedText,
      sourceLanguage: "auto",
      type: "image",
      filePath: relativeFilePath,
      fileName: req.file.originalname,
    });
    perf.step("OCR persist+DB completed", persistStart);
    perf.mark("Response sent", `status=200 totalDuration=${perf.elapsedMs()}ms`);

    return res.json({
      success: true,
      message: "Nhận diện văn bản thành công.",
      data: {
        extractedText: cleanedText,
      },
    });
  } catch (error) {
    perf.mark("OCR failed", `message=${error?.message || "unknown"}`);
    console.error("Lỗi tại ocrController:", error);
    next(error);
  }
}
