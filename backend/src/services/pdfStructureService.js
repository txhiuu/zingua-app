import { getDocument } from "pdfjs-dist/legacy/build/pdf.mjs";
import { ocrPdfPage } from "./ocrService.js";

export async function openPdf(buffer) {
  return getDocument({
    data: new Uint8Array(buffer),
    useSystemFonts: true,
    isEvalSupported: false,
  }).promise;
}

function splitOcrTextIntoParagraphBlocks(ocrText, pageNumber) {
  const paragraphs = String(ocrText || "")
    .split(/\n{2,}/)
    .map((p) => p.trim())
    .filter(Boolean);

  return paragraphs.map((para, idx) => {
    const isShortSingleLine = !para.includes("\n") && para.length <= 90;
    const looksLikeHeading =
      idx === 0 && isShortSingleLine && !/[.!?;:,]$/.test(para);
    return {
      type: looksLikeHeading ? "heading" : "paragraph",
      ...(looksLikeHeading ? { headingLevel: 2 } : {}),
      page: pageNumber,
      originalText: para,
      fromOcr: true,
    };
  });
}

/**
 * Smart PDF Extractor V2:
 * - Extracts text layer directly when present (0ms rasterization overhead)
 * - Selectively runs rasterization + pooled Tesseract OCR ONLY on pages without text layer
 * - Classifies document as pdf_text | pdf_scanned | pdf_mixed
 * - Preserves page numbers and reading order
 */
export async function extractPdfStructure(buffer, { perf, onProgress } = {}) {
  const pdf = await openPdf(buffer);
  const blocks = [];
  const warnings = [];
  let textPageCount = 0;
  let ocrPageCount = 0;
  let blankPageCount = 0;

  try {
    const pageCount = pdf.numPages;

    for (let pageNumber = 1; pageNumber <= pageCount; pageNumber++) {
      const page = await pdf.getPage(pageNumber);
      const { items } = await page.getTextContent();
      const lines = [];
      let current;

      for (const item of items) {
        if (typeof item.str !== "string") continue;
        const size =
          Math.hypot(item.transform[2], item.transform[3]) || item.height || 12;
        const x = item.transform[4],
          y = item.transform[5];
        if (
          current &&
          (Math.abs(current.y - y) > size * 0.35 || x < current.x - size)
        )
          current = null;
        if (!current && item.str.trim()) {
          current = { text: "", x, y, end: x, size };
          lines.push(current);
        }
        if (current) {
          if (
            current.text &&
            x - current.end > size * 0.2 &&
            !/\s$/.test(current.text) &&
            !/^\s/.test(item.str)
          )
            current.text += " ";
          current.text += item.str;
          current.end = x + item.width;
          current.size = Math.max(current.size, size);
        }
        if (item.hasEOL) current = null;
      }

      const nonempty = lines.filter((line) => line.text.trim());

      if (nonempty.length > 0) {
        textPageCount += 1;
        const sizes = new Map();
        for (const line of nonempty) {
          const key = Math.round(line.size);
          sizes.set(key, (sizes.get(key) || 0) + line.text.length);
        }
        const bodySize = [...sizes].sort((a, b) => b[1] - a[1])[0][0];
        let paragraph = null,
          previous = null;
        for (const line of nonempty) {
          const heading = line.size >= bodySize * 1.2 && line.text.length < 200;
          const separate =
            heading ||
            !previous ||
            previous.heading ||
            Math.abs(previous.y - line.y) >
              Math.max(previous.size, line.size) * 1.7;
          if (separate || !paragraph) {
            paragraph = {
              type: heading ? "heading" : "paragraph",
              ...(heading
                ? { headingLevel: line.size >= bodySize * 1.6 ? 1 : 2 }
                : {}),
              page: pageNumber,
              originalText: line.text.trim(),
            };
            blocks.push(paragraph);
          } else paragraph.originalText += "\n" + line.text.trim();
          previous = { ...line, heading };
        }
        continue;
      }

      // Page lacks a selectable text layer -> run selective page OCR
      onProgress?.({
        stage: "ocr",
        page: pageNumber,
        totalPages: pageCount,
        message: `Đang nhận diện OCR trang ${pageNumber}/${pageCount}...`,
      });

      const ocrResult = await ocrPdfPage(page, pageNumber, perf);
      if (ocrResult.valid && ocrResult.text) {
        ocrPageCount += 1;
        const ocrBlocks = splitOcrTextIntoParagraphBlocks(ocrResult.text, pageNumber);
        blocks.push(...ocrBlocks);
      } else {
        blankPageCount += 1;
        if (pageCount > 1) {
          warnings.push(
            `Trang ${pageNumber} không có văn bản đọc được (trang trắng hoặc ảnh không có chữ) nên được bỏ qua.`,
          );
        }
      }
    }

    if (blocks.length === 0) {
      throw new Error(
        "Trang 1 không có văn bản đọc được. Cần OCR (hoặc loại bỏ trang trắng) trước khi dịch.",
      );
    }

    const docType =
      ocrPageCount === 0
        ? "pdf_text"
        : textPageCount === 0
          ? "pdf_scanned"
          : "pdf_mixed";

    if (ocrPageCount > 0) {
      warnings.push(
        docType === "pdf_scanned"
          ? `Tài liệu PDF scan đã được nhận diện tự động bằng OCR trên ${ocrPageCount}/${pageCount} trang.`
          : `Tài liệu PDF hỗn hợp: trích xuất trực tiếp ${textPageCount} trang có text layer và nhận diện OCR chọn lọc ${ocrPageCount} trang ảnh.`,
      );
    }

    warnings.push(
      "PDF giữ đoạn, xuống dòng và tiêu đề nhận diện theo cỡ chữ. Bảng, nhiều cột, ảnh và font gốc chưa được phục dựng chính xác.",
    );

    return {
      blocks,
      warnings,
      meta: {
        docType,
        pageCount,
        textPageCount,
        ocrPageCount,
        blankPageCount,
      },
    };
  } finally {
    await pdf.destroy();
  }
}
