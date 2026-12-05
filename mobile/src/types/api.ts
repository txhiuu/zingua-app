import type {
  SourceLanguageCode,
  TargetLanguageCode,
} from "@/constants/languages";

export type ApiErrorCode =
  | "BAD_REQUEST"
  | "CONFLICT"
  | "PAYLOAD_TOO_LARGE"
  | "UNSUPPORTED_MEDIA_TYPE"
  | "UNPROCESSABLE_ENTITY"
  | "TOO_MANY_REQUESTS"
  | "INTERNAL_SERVER_ERROR"
  | "BAD_GATEWAY"
  | "SERVICE_UNAVAILABLE"
  | "GATEWAY_TIMEOUT"
  | "HTTP_ERROR"
  | "NETWORK_UNAVAILABLE"
  | "CONNECTION_REFUSED"
  | "INVALID_URL"
  | "TIMEOUT"
  | "CANCELLED"
  | "INVALID_JSON"
  | "UNEXPECTED_RESPONSE";

export interface ApiSuccessEnvelope<T> {
  success: true;
  message?: string;
  data: T;
}

export interface ApiErrorBody {
  success?: false;
  message?: string;
}

export interface HealthResponse {
  success: boolean;
  message: string;
}

export interface TranslateTextRequest {
  text: string;
  sourceLanguage: SourceLanguageCode;
  targetLanguage: TargetLanguageCode;
}

export interface TranslateTextData {
  originalText: string;
  sourceLanguage: SourceLanguageCode;
  targetLanguage: TargetLanguageCode;
  translatedText: string;
  detectedLanguage: TargetLanguageCode;
}

export type TranslateTextResponse = ApiSuccessEnvelope<TranslateTextData>;

export interface UploadFileDescriptor {
  uri: string;
  name: string;
  type: string;
}

export interface OcrData {
  extractedText: string;
}

export type OcrResponse = ApiSuccessEnvelope<OcrData>;

export type DocumentBlockType = "heading" | "paragraph" | "listItem";

export interface DocumentBlock {
  id?: string;
  order?: number;
  type?: DocumentBlockType;
  headingLevel?: number;
  listLevel?: number;
  listLabel?: string;
  page?: number;
  originalText?: string;
  translatedText?: string;
  editedText?: string | null;
}

export interface TranslateDocumentRequest {
  file: UploadFileDescriptor;
  sourceLanguage?: SourceLanguageCode;
  targetLanguage: TargetLanguageCode;
}

export interface TranslateDocumentData {
  historyId: string;
  fileName: string;
  sourceLanguage: SourceLanguageCode;
  targetLanguage: TargetLanguageCode;
  translatedText: string;
  blocks: DocumentBlock[];
  warnings?: string[];
}

export type TranslateDocumentResponse = ApiSuccessEnvelope<TranslateDocumentData>;

export type ExplanationMode = "pair" | "excerpt";

export interface ExplanationContext {
  mode: ExplanationMode;
  originalText: string;
  translatedText: string;
  sourceLanguage: TargetLanguageCode | SourceLanguageCode;
  targetLanguage: TargetLanguageCode;
}

export interface ExplanationChatMessage {
  role: "user" | "assistant";
  content: string;
}

export interface ExplanationChatRequest {
  context: ExplanationContext;
  question: string;
  history?: ExplanationChatMessage[];
}

export type ExplanationStreamEvent =
  | { type: "meta"; dropped: number }
  | { type: "token"; text: string }
  | {
      type: "done";
      truncated: boolean;
      firstTokenMs: number | null;
      totalMs: number;
    }
  | { type: "error"; message: string };

export type ExplanationStreamPhase =
  | "idle"
  | "connecting"
  | "waiting_first_token"
  | "streaming"
  | "completed"
  | "failed"
  | "cancelled";

export interface ExplanationStreamMetrics {
  ttftMs: number | null;
  serverFirstTokenMs: number | null;
  totalMs: number;
  serverTotalMs: number | null;
  chunkCount: number;
  tokenEvents: number;
  charCount: number;
  droppedHistory: number;
  truncated: boolean;
  transport: "expo-fetch" | "xhr";
}

export type TranslationHistoryType = "text" | "document" | "image";

export interface TranslationHistoryItem {
  _id: string;
  __v?: number;
  originalText?: string;
  translatedText?: string;
  editedText?: string | null;
  editedAt?: string | null;
  sourceLanguage: string;
  targetLanguage?: string;
  type: TranslationHistoryType;
  filePath?: string;
  fileName?: string;
  documentBlocks?: DocumentBlock[];
  createdAt: string;
}

export interface GetHistoryResponse {
  success: true;
  data: TranslationHistoryItem[];
}

export interface DeleteHistoryResponse {
  success: true;
  message: string;
}

export interface SaveHistoryEditRequest {
  revision: number;
  editedText?: string;
  blocks?: { id: string; editedText: string }[];
}

export interface RestoreHistoryRequest {
  revision: number;
}

export interface HistoryMutationResponse {
  success: true;
  data: TranslationHistoryItem;
}

export interface HealthCheckResult {
  data: HealthResponse;
  httpStatus: number;
  elapsedMs: number;
  checkedAt: string;
  baseUrl: string;
}
