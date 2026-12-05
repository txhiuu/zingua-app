import express from "express";
import {
  uploadImageMiddleware,
  handleOCR,
} from "../controllers/ocrController.js";
import { createPerfTracker } from "../utils/perfLogger.js";

const router = express.Router();

// Xử lý POST request gửi tới /api/ocr
router.post(
  "/",
  (req, res, next) => {
    req._perf = createPerfTracker("IMAGE");
    req._perf.mark("Request received");
    uploadImageMiddleware(req, res, (err) => {
      if (err) {
        req._perf.step("Upload rejected", req._perf.startedAt, `code=${err.code || err.message}`);
        return next(err);
      }
      req._perf.step(
        "Upload completed",
        req._perf.startedAt,
        `sizeBytes=${req.file?.size ?? 0} mime=${req.file?.mimetype ?? "none"}`,
      );
      next();
    });
  },
  handleOCR,
);

export default router;
