const MAX_LINE_BUFFER_LENGTH = 1_000_000;

/**
 * Stateful incremental NDJSON parser handling split multi-byte UTF-8 chunks,
 * partial JSON lines across network packets, multiple lines per chunk,
 * and final buffer flushing when the stream closes.
 */
export class NdjsonLineParser<TEvent = unknown> {
  private readonly decoder = new TextDecoder("utf-8");
  private buffer = "";

  pushChunk(chunk: Uint8Array): TEvent[] {
    const decoded = this.decoder.decode(chunk, { stream: true });
    return this.appendText(decoded);
  }

  pushText(text: string): TEvent[] {
    return this.appendText(text);
  }

  flush(): TEvent[] {
    const tail = this.decoder.decode();
    const events: TEvent[] = [];
    if (tail) {
      events.push(...this.appendText(tail));
    }

    const remaining = this.buffer.trim();
    this.buffer = "";
    if (remaining) {
      events.push(this.parseLine(remaining));
    }

    return events;
  }

  private appendText(text: string): TEvent[] {
    if (!text) return [];
    this.buffer += text;

    if (this.buffer.length > MAX_LINE_BUFFER_LENGTH) {
      throw new Error("Dữ liệu stream vượt quá giới hạn bộ đệm cho phép.");
    }

    const events: TEvent[] = [];
    let newlineIndex: number;

    while ((newlineIndex = this.buffer.indexOf("\n")) !== -1) {
      const line = this.buffer.slice(0, newlineIndex).trim();
      this.buffer = this.buffer.slice(newlineIndex + 1);
      if (line) {
        events.push(this.parseLine(line));
      }
    }

    return events;
  }

  private parseLine(line: string): TEvent {
    try {
      return JSON.parse(line) as TEvent;
    } catch {
      throw new Error("Nhận được dữ liệu NDJSON không hợp lệ từ máy chủ.");
    }
  }
}
