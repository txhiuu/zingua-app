import { randomUUID } from "node:crypto";
import { load } from "cheerio";
import { Document, HeadingLevel, Packer, Paragraph, TextRun } from "docx";
import mammoth from "mammoth";
import { createBoundedCache, sha256Key } from "../utils/memoryCache.js";
import { extractPdfStructure } from "./pdfStructureService.js";

const DOC_EXTRACT_CACHE_VERSION = "v2";
const documentExtractionCache = createBoundedCache({
  maxEntries: 20,
  ttlMs: 10 * 60_000,
});

function cloneExtractedBlocks(cached) {
  return {
    warnings: [...cached.warnings],
    meta: { ...cached.meta },
    blocks: cached.blocks.map((block, order) => ({
      ...block,
      id: randomUUID(),
      order,
    })),
  };
}

export async function extractDocument(file, perf, options = {}) {
  const isDocx = file.originalname.toLowerCase().endsWith(".docx");
  const extKey = isDocx ? ".docx" : ".pdf";
  const cacheKey =
    options.useCache !== false && Buffer.isBuffer(file.buffer)
      ? sha256Key(DOC_EXTRACT_CACHE_VERSION, extKey, file.buffer)
      : null;

  if (cacheKey) {
    const cached = documentExtractionCache.get(cacheKey);
    if (cached) {
      perf?.mark(
        "Document extraction cache hit",
        `docType=${cached.meta.docType} blocks=${cached.blocks.length}`,
      );
      return cloneExtractedBlocks(cached);
    }
  }

  const raw = [];
  const warnings = [];
  const add = (text, metadata = {}) => {
    text = text
      .replace(/\u00a0/g, " ")
      .replace(/\r\n/g, "\n")
      .trim();
    if (text) raw.push({ type: "paragraph", ...metadata, originalText: text });
  };

  let meta = {
    docType: isDocx ? "docx" : "pdf_text",
    pageCount: null,
    textPageCount: 0,
    ocrPageCount: 0,
    blankPageCount: 0,
  };

  const extractStart = perf ? perf.now() : 0;
  if (isDocx) {
    const result = await mammoth.convertToHtml(
      { buffer: file.buffer },
      {
        convertImage: mammoth.images.imgElement(async () => ({ src: "" })),
      },
    );
    const $ = load(result.value);
    $("br").replaceWith("\n");
    if ($("table").length)
      warnings.push(
        "Bảng được chuyển thành các đoạn theo thứ tự ô, không giữ lưới bảng.",
      );
    if ($("img").length)
      warnings.push("Ảnh trong tài liệu chưa được đưa vào bản xuất.");
    if (result.messages.length)
      warnings.push("Một số định dạng DOCX có thể không được giữ nguyên.");

    function walk(node) {
      const tag = node.name;
      if (/^h[1-6]$/.test(tag || "")) {
        add($(node).text(), { type: "heading", headingLevel: Number(tag[1]) });
        return;
      }
      if (tag === "li") {
        const clone = $(node).clone();
        clone.find("ul, ol").remove();
        add(clone.text(), {
          type: "listItem",
          listLevel: Math.min($(node).parents("ul, ol").length - 1, 8),
          listLabel:
            node.parent?.name === "ol" ? `${$(node).index() + 1}.` : "•",
        });
        $(node)
          .children("ul, ol")
          .each((_, child) => walk(child));
        return;
      }
      if (tag === "p") {
        add($(node).text());
        return;
      }
      if (tag === "td" || tag === "th") {
        const hasBlockChildren = $(node).find("p, h1, h2, h3, h4, h5, h6, li, table").length > 0;
        if (!hasBlockChildren) {
          add($(node).text());
          return;
        }
      }
      for (const child of node.children || []) walk(child);
    }
    walk($("body")[0]);
    perf?.step("DOCX parser+normalization", extractStart, `blocks=${raw.length}`);
  } else {
    const result = await extractPdfStructure(file.buffer, {
      perf,
      onProgress: options.onProgress,
    });
    for (const block of result.blocks) add(block.originalText, block);
    warnings.push(...result.warnings);
    meta = result.meta || meta;
    perf?.step(
      "PDF parser+normalization",
      extractStart,
      `docType=${meta.docType} pages=${meta.pageCount} ocrPages=${meta.ocrPageCount} blocks=${raw.length}`,
    );
  }

  if (!raw.length)
    throw new Error(
      "Tài liệu không có văn bản đọc được. Nếu là PDF ảnh/scan, cần OCR trước khi dịch.",
    );

  if (cacheKey) {
    documentExtractionCache.set(cacheKey, {
      blocks: raw.map((b) => ({ ...b })),
      warnings: [...warnings],
      meta: { ...meta },
    });
  }

  const blocks = raw.map((block, order) => ({
    ...block,
    id: randomUUID(),
    order,
  }));
  return { blocks, warnings, meta };
}

export async function exportDocument(blocks) {
  const children = blocks.map((block) => {
    const prefix =
      block.type === "listItem" ? `${block.listLabel || "•"} ` : "";
    const lines = (prefix + (block.editedText ?? block.translatedText)).split(
      "\n",
    );
    return new Paragraph({
      children: lines.map(
        (line, i) => new TextRun({ text: line, ...(i ? { break: 1 } : {}) }),
      ),
      ...(block.type === "heading"
        ? { heading: HeadingLevel[`HEADING_${block.headingLevel || 1}`] }
        : {}),
      ...(block.type === "listItem"
        ? { indent: { left: 360 * ((block.listLevel || 0) + 1) } }
        : {}),
      spacing: { after: 160 },
    });
  });
  return Packer.toBuffer(new Document({ sections: [{ children }] }));
}
