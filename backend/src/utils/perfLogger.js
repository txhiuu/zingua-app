import { randomUUID } from "node:crypto";

export function createPerfTracker(scope, requestId = randomUUID().slice(0, 8)) {
  const startedAt = performance.now();

  function elapsedMs(from = startedAt) {
    return Math.round(performance.now() - from);
  }

  function mark(stage, extra = "") {
    const suffix = extra ? ` | ${extra}` : "";
    process.stdout.write(`[WP4][${scope}][${requestId}] ${stage} (${elapsedMs()}ms)${suffix}\n`);
  }

  function step(stage, stepStartedAt, extra = "") {
    const dur = elapsedMs(stepStartedAt);
    const suffix = extra ? ` | ${extra}` : "";
    process.stdout.write(`[WP4][${scope}][${requestId}] ${stage}: ${dur}ms${suffix}\n`);
    return dur;
  }

  return {
    requestId,
    startedAt,
    now: () => performance.now(),
    elapsedMs,
    mark,
    step,
  };
}

export function formatOllamaTiming(body) {
  if (!body || typeof body !== "object") return "";
  const toMs = (ns) => (typeof ns === "number" ? Math.round(ns / 1e6) : null);
  const parts = [];
  const loadMs = toMs(body.load_duration);
  const promptMs = toMs(body.prompt_eval_duration);
  const evalMs = toMs(body.eval_duration);
  const totalMs = toMs(body.total_duration);
  if (loadMs !== null) parts.push(`load=${loadMs}ms`);
  if (typeof body.prompt_eval_count === "number") {
    parts.push(`promptTokens=${body.prompt_eval_count}`);
  }
  if (promptMs !== null) parts.push(`promptEval=${promptMs}ms`);
  if (typeof body.eval_count === "number") {
    parts.push(`evalTokens=${body.eval_count}`);
  }
  if (evalMs !== null) parts.push(`eval=${evalMs}ms`);
  if (totalMs !== null) parts.push(`ollamaTotal=${totalMs}ms`);
  return parts.join(" ");
}
