import { Router } from "express";
import {
  createTranslation,
  streamTranslation,
} from "../controllers/translationController.js";

const router = Router();

router.post("/", createTranslation);
router.post("/stream", streamTranslation);

export default router;
