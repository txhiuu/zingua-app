import { Router } from "express";
import multer from "multer";
import {
  createDocumentTranslation,
  downloadDocument,
  streamDocumentTranslation,
} from "../controllers/documentController.js";
import { createPerfTracker } from "../utils/perfLogger.js";

const router = Router();
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 20 * 1024 * 1024, files: 1, fields: 4 },
  fileFilter: (_req, file, callback) =>
    callback(
      /\.(docx|pdf)$/i.test(file.originalname)
        ? null
        : new Error("Chỉ hỗ trợ DOCX hoặc PDF."),
      /\.(docx|pdf)$/i.test(file.originalname),
    ),
});

function withDocumentUpload(trackerTag) {
  return (req, res, next) => {
    req._perf = createPerfTracker(trackerTag);
    req._perf.mark("Request received");
    upload.single("file")(req, res, (error) => {
      if (error) {
        req._perf.step(
          "Upload rejected",
          req._perf.startedAt,
          `code=${error.code || "INVALID"}`,
        );
        return res.status(error.code === "LIMIT_FILE_SIZE" ? 413 : 400).json({
          success: false,
          message:
            error.code === "LIMIT_FILE_SIZE"
              ? "File vượt quá 20 MB."
              : "Upload không hợp lệ. Chọn một file DOCX/PDF tối đa 20 MB.",
        });
      }
      req._perf.step(
        "Upload completed",
        req._perf.startedAt,
        `sizeBytes=${req.file?.size ?? 0} mime=${req.file?.mimetype ?? "none"}`,
      );
      next();
    });
  };
}

router.post("/", withDocumentUpload("DOC"), createDocumentTranslation);
router.post("/stream", withDocumentUpload("DOC_STREAM"), streamDocumentTranslation);
router.get("/:id/download", downloadDocument);

export default router;
