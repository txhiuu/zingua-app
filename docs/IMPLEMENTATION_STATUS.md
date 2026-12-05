# Zingua (trước đây: LingoAI) – Implementation Status

**Cập nhật lần cuối:** 2026-12-05  
**Nhánh Git:** `main` (`2727e45 docs: update README.md`)  
**Thương hiệu sản phẩm hiện tại:** **Zingua** *(đã rebrand giao diện Mobile `mobile/` và Website `client/`; giữ nguyên `src/` Backend, `extension/` Chrome Extension, MongoDB database `lingoai`, API contracts và các AsyncStorage keys kỹ thuật)*
**Trạng thái tổng quan:**
- **Phase 1 (Mobile Setup & Backend LAN Smoke Test):** **PASS**
- **Phase 2 (Architecture & Navigation):** **PENDING DEVICE VERIFICATION** *(Code & Automated Checks PASS)*
- **Phase 3 (Design System & Foundation Screens):** **PENDING DEVICE VERIFICATION** *(Code & Automated Checks PASS)*
- **Phase 4 (API Integration & NDJSON Streaming):** **PENDING DEVICE VERIFICATION** *(Code, Unit/Live LAN API & Metro Bundle PASS)*
- **Phase 5 (Text Translation):** **PENDING DEVICE VERIFICATION** *(Code, Live LAN API/MongoDB & Metro Bundle PASS)*
- **Phase 6 (Voice Translation – TTS & Deferred STT):** **PENDING DEVICE VERIFICATION** *(Code, Automated Checks & Metro Bundle PASS; STT Deferred)*
- **Mobile Refinement (Performance, Android TTS & UI/UX):** **PENDING DEVICE VERIFICATION** *(Code, Benchmarks, Unit/Regression Tests & Metro Bundles PASS)*
- **Phase 7 (Image Translation – WP4):** **PENDING DEVICE VERIFICATION** *(Code, Unit Tests, Live OCR/Translate/History API & Metro Bundles PASS)*
- **Phase 8 (Document Translation – WP4):** **PENDING DEVICE VERIFICATION** *(Code, Unit Tests, Live DOCX/PDF Translate & Download API & Metro Bundles PASS)*

---

## Phase 1: Mobile Project Setup & Backend LAN Smoke Test — **PASS**

- Đã xác nhận thực tế trên môi trường thật:
  - Expo SDK `58.1.1`, React Native `0.88.1`, TypeScript `strict: true`, Expo Router.
  - Expo Go Android thật: **PASS** (`GET /api/health` 200 OK + Fast Refresh PASS).
  - Expo Go iPhone 13 thật: **PASS** (`GET /api/health` 200 OK + Fast Refresh PASS).
  - AsyncStorage: **Ready**.
  - Shared Backend + MongoDB Local (`localhost:27017`, database `lingoai`, collection `translationhistories`): **Đã kết nối** (`src/`, `client/`, `extension/` giữ nguyên 100%).
  - Ollama: Chưa cài đặt/chưa sẵn sàng (không ảnh hưởng Phase 1–3; cần cho Phase 5/7/8/9 sau này).

---

## Phase 2 & Phase 3: Architecture, Navigation & Design System — **PENDING DEVICE VERIFICATION**

### 1. Chức năng & Kiến trúc đã hoàn thành
- **Navigation (`mobile/src/app/`):**
  - Root `Stack` (`_layout.tsx`) bọc `SafeAreaProvider`, `QueryClientProvider` (duy nhất 1 `QueryClient` instance), `AppThemeProvider` (System/Light/Dark lưu local qua AsyncStorage) và `ThemeProvider`.
  - Bottom Tab Navigation (`(tabs)/_layout.tsx`) gồm đúng **4 tabs**: `Dịch` (`index`), `Hình ảnh` (`image`), `Tài liệu` (`document`), `Lịch sử` (`history`), với icon platform-aware (`SymbolView` iOS / `MaterialIcons` Android) và nút `Cài đặt` trên header.
  - **3 Modal Routes:** `settings.tsx` (giữ nguyên toàn bộ logic Phase 1 LAN Smoke Test + bộ chọn giao diện), `explanation.tsx` (bố cục placeholder cho Phase 9), `history-detail.tsx` (bố cục placeholder cho Phase 10).
- **Language Constants (`mobile/src/constants/languages.ts`):**
  - Khớp 1:1 với 8 ngôn ngữ trên Website (`vi, en, ja, ko, zh, fr, de, es`) + `auto` chỉ dùng cho nguồn, `MAX_TEXT_LENGTH = 5000`.
- **Design System (`mobile/src/theme/` & `mobile/src/components/ui/`):**
  - Đầy đủ 7 module tokens: `colors.ts` (Light & Dark Mode kế thừa tím thương hiệu `#7053DE`, đảm bảo contrast >= 4.5:1), `spacing.ts`, `typography.ts`, `radius.ts`, `shadows.ts`, `motion.ts`, `theme-context.tsx`, `index.ts`.
  - 5 UI primitives tái sử dụng: `ThemedText`, `Button`, `Card`, `StateView`, `PlatformIcon` (cùng `BrandMark` và `SettingsHeaderButton`).
  - Áp dụng đồng bộ Design System lên 4 màn hình nền tảng (`screens/translate`, `screens/image`, `screens/document`, `screens/history`) và 3 màn hình modal (`screens/settings`, `screens/explanation`, `screens/history-detail`).

### 2. Files tạo mới & chỉnh sửa trong Work Package 2
- **Tạo mới:**
  - `mobile/src/constants/languages.ts`
  - `mobile/src/theme/colors.ts`, `spacing.ts`, `typography.ts`, `radius.ts`, `shadows.ts`, `motion.ts`, `theme-context.tsx`, `index.ts`
  - `mobile/src/components/ui/themed-text.tsx`, `button.tsx`, `card.tsx`, `state-view.tsx`, `platform-icon.tsx`
  - `mobile/src/components/brand-mark.tsx`, `mobile/src/components/settings-header-button.tsx`
  - `mobile/src/screens/translate/index.tsx`, `image/index.tsx`, `document/index.tsx`, `history/index.tsx`, `settings/index.tsx`, `explanation/index.tsx`, `history-detail/index.tsx`
  - `mobile/src/app/(tabs)/_layout.tsx`, `index.tsx`, `image.tsx`, `document.tsx`, `history.tsx`
  - `mobile/src/app/settings.tsx`, `explanation.tsx`, `history-detail.tsx`
- **Chỉnh sửa:**
  - `mobile/src/app/_layout.tsx` (thêm `QueryClientProvider`, `AppThemeProvider`, `ThemeProvider`, Root `Stack` + 3 modal screens)
  - `mobile/package.json`, `mobile/package-lock.json` (thêm dependencies Phase 2 & 3)
  - `docs/IMPLEMENTATION_STATUS.md`
- **Gỡ bỏ route trùng lặp:**
  - Xóa `mobile/src/app/index.tsx` cũ (Smoke Test đã chuyển sang `mobile/src/screens/settings/index.tsx` / `settings.tsx` để `(tabs)/index.tsx` làm route mở đầu mặc định).
- **Hệ thống gốc (`src/`, `client/`, `extension/`, root `.env`, MongoDB schema):** Không thay đổi.

### 3. Dependencies đã thêm trong Work Package 2
- `@tanstack/react-query`: `^5.108.4`
- `expo-network`: `~58.0.6`
- `expo-haptics`: `~58.0.8`
- `@expo/vector-icons`: `^15.0.2`

### 4. Kết quả kiểm tra tự động
- `npx tsc --noEmit` (`mobile/`): **PASS** (`0` lỗi, `strict: true` + `typedRoutes`).
- `npm run lint` (`expo lint` trong `mobile/`): **PASS** (`0` lỗi).
- `npx expo install --check` (`mobile/`): **PASS** (`Dependencies are up to date`).
- `npx @expo/agent-cli status --json`: **PASS** (`sdk: "58.1.1"`, `expoGo.compatible: true`, `usesDevClient: false`, `nativeDirs: { ios: false, android: false }`).
- Metro Bundling (`port 8082`): **PASS** (`Android`: `1432 modules` HTTP `200`; `iOS`: `1255 modules` HTTP `200`).

### 5. Kết quả kiểm thử thiết bị thật (Work Package 2)
- **Android thật (Expo Go SDK 58):** `PENDING DEVICE VERIFICATION`
- **iPhone 13 thật (Expo Go SDK 58):** `PENDING DEVICE VERIFICATION`

### 6. Vấn đề tồn tại / Việc còn thiếu
- Chưa xác nhận trực quan và tương tác thực tế trên **Android thật** và **iPhone 13 thật** cho Bottom Tabs, 3 Modals, chuyển đổi Light/Dark Mode, Dynamic Type, Safe Area và nút `TEST BACKEND CONNECTION` bên trong Settings.
- Chưa triển khai nghiệp vụ API Client & dịch thuật (thuộc Work Package 3: Phase 4, 5, 6); Ollama hiện vẫn chưa cài đặt/chưa chạy trên máy host.


---

## Phase 4, Phase 5 & Phase 6 (Work Package 3): API Integration, Text Translation & TTS — **PENDING DEVICE VERIFICATION**

### 1. Tính năng đã hoàn thành
- **Phase 4 – API Integration & Streaming Verification:**
  - Chuẩn hóa toàn bộ API contracts từ Shared Backend (`src/`) vào `mobile/src/types/api.ts` (Health, Text Translation, OCR, Document, Explanation NDJSON, History + Optimistic Concurrency revision).
  - Xây dựng `mobile/src/utils/url.ts` và `mobile/src/utils/storage.ts` dùng duy nhất `@react-native-async-storage/async-storage` (lưu `API Base URL override`, `sourceLanguage`, `targetLanguage`, `lastHealthCheck`; tái sử dụng theme storage riêng tại `theme-context.tsx`; không chứa secrets). Hỗ trợ fallback về `EXPO_PUBLIC_API_URL` (`http://192.168.16.107:5001`), validate URL, cắt dấu `/` thừa và cảnh báo localhost trên thiết bị thật.
  - Xây dựng `mobile/src/services/api-errors.ts` và `mobile/src/services/api-client.ts` dùng `expo/fetch`, hỗ trợ JSON và `multipart/form-data`, `AbortController`, timeout phù hợp CPU inference (`135s` cho dịch/chat, `260s` cho tài liệu), phân loại `expo-network` (mất mạng vs connection refused vs timeout vs cancelled) và map đủ mã HTTP `400, 409, 413, 415, 422, 429, 500, 502, 503, 504` sang thông báo tiếng Việt an toàn.
  - Tạo đầy đủ service layer: `health-api.ts`, `translation-api.ts`, `ocr-api.ts`, `document-api.ts`, `history-api.ts`, `explanation-api.ts`.
  - Xây dựng `mobile/src/utils/ndjson.ts` (`NdjsonLineParser` dùng `TextDecoder("utf-8")` với `{ stream: true }`, xử lý UTF-8 tiếng Việt cắt ngang chunk, nhiều JSON line trong cùng chunk và dòng cuối khi đóng stream) cùng `streamExplanation` (`expo/fetch` + `ReadableStream` làm chính, `XMLHttpRequest` incremental fallback khi runtime không có `getReader()`, single-flight lock chống `429` và cleanup reader khi hủy).
  - Nâng cấp `Settings` (`mobile/src/screens/settings/`) với `BackendConfigCard` (LAN Smoke Test + sửa/khôi phục Server URL Override) và `StreamingDiagnosticCard` (`TEST NDJSON STREAM` + `Hủy stream` đo TTFT, tổng thời gian, token events, ký tự, transport).
- **Phase 5 – Text Translation:**
  - Hoàn thiện `mobile/src/screens/translate/index.tsx` cùng `mobile/src/components/language-picker-modal.tsx` đồng bộ 8 ngôn ngữ (`vi, en, ja, ko, zh, fr, de, es`) + `auto` cho nguồn, không cho chọn nguồn và đích trùng nhau ở mức ngôn ngữ cụ thể, hoán đổi ngôn ngữ, lưu preference qua AsyncStorage.
  - Khung nhập tối đa `5.000` ký tự, bộ đếm `tabular-nums`, nút xóa, xử lý bàn phím, auto-translate debounce `1.500 ms` và nút `Dịch ngay`. Hủy request cũ bằng `AbortController` + monotonic request ID chống response cũ ghi đè kết quả mới; giữ nguyên văn bản khi lỗi và có nút `Thử lại`.
  - Xử lý trung thực Auto Detection edge case (`sourceLanguage: "auto"` trả về `detectedLanguage === targetLanguage`): giữ nguyên lựa chọn `"auto"` của người dùng, hiển thị cảnh báo không khẳng định sai là đã dịch, và cung cấp nút chuyển nhanh sang chọn ngôn ngữ nguồn thủ công.
  - Sao chép kết quả bằng `expo-clipboard` + haptic feedback; nút `AI giải thích` truyền ngữ cảnh cặp gốc–dịch sang modal `/explanation` (giữ chế độ Phase 9 Placeholder, chưa mở chat).
- **Phase 6 – Voice Translation (TTS & Deferred STT):**
  - Triển khai `mobile/src/hooks/use-text-to-speech.ts` và `mobile/src/components/speech-controls.tsx` dùng `expo-speech` với đủ 8 locale (`vi-VN`, `en-US`, `ja-JP`, `ko-KR`, `zh-CN`, `fr-FR`, `de-DE`, `es-ES`).
  - Hỗ trợ `Nghe bản dịch`, `Dừng`, `Đọc lại`, chống phát chồng giọng (`Speech.stop()` trước lượt mới + guard `maxSpeechInputLength`), kiểm tra `Speech.getAvailableVoicesAsync()` để cảnh báo nhẹ nhàng khi thiếu gói giọng, tự động dừng khi đổi bản dịch/ngôn ngữ, chuyển tab (`useFocusEffect`) hoặc unmount.
  - Giữ **Native STT ở trạng thái Deferred** trong Expo Go (không tạo nút mic giả, thông báo hướng dẫn dùng micro bàn phím).

### 2. Files tạo mới & chỉnh sửa trong Work Package 3
- **Tạo mới:**
  - `mobile/src/types/api.ts`
  - `mobile/src/utils/url.ts`, `mobile/src/utils/ndjson.ts`, `mobile/src/utils/storage.ts`
  - `mobile/src/services/api-errors.ts`, `mobile/src/services/api-client.ts`, `mobile/src/services/health-api.ts`, `mobile/src/services/translation-api.ts`, `mobile/src/services/ocr-api.ts`, `mobile/src/services/document-api.ts`, `mobile/src/services/history-api.ts`, `mobile/src/services/explanation-api.ts`
  - `mobile/src/hooks/use-text-to-speech.ts`
  - `mobile/src/components/language-picker-modal.tsx`, `mobile/src/components/speech-controls.tsx`
  - `mobile/src/screens/settings/backend-config-card.tsx`, `mobile/src/screens/settings/streaming-diagnostic-card.tsx`
- **Chỉnh sửa:**
  - `mobile/src/app/_layout.tsx` (cập nhật fallback route `/(tabs)/index` khớp `typedRoutes`)
  - `mobile/src/screens/settings/index.tsx`
  - `mobile/src/screens/translate/index.tsx`
  - `mobile/src/screens/explanation/index.tsx` (hiển thị ngữ cảnh truyền từ Tab Dịch, giữ UI Phase 9 Placeholder)
  - `mobile/package.json`, `mobile/package-lock.json`
  - `docs/IMPLEMENTATION_STATUS.md`
- **Thành phần gốc (`src/`, `client/`, `extension/`, MongoDB schema, root `.env`):** Không sửa đổi.

### 3. Dependencies đã thêm trong Work Package 3
- `expo-clipboard`: `~58.0.4`
- `expo-speech`: `~58.0.4`

### 4. Kết quả kiểm tra API, Model & Tự động
- **TypeScript & Lint & Expo Check:**
  - `npx tsc --noEmit` (`mobile/`): **PASS** (`0` lỗi).
  - `npx eslint .` / `npm run lint` (`mobile/`): **PASS** (`0` lỗi).
  - `npx expo install --check` (`mobile/`): **PASS** (`Dependencies are up to date`).
  - `npx @expo/agent-cli status --json`: **PASS** (`sdkVersion: "58.1.1"`, `expoGo.compatible: true`, `usesDevClient: false`, `nativeDirs: { ios: false, android: false }`).
- **Metro Bundling (`http://127.0.0.1:8081`):**
  - Android bundle: **PASS** (HTTP `200`, `6,889,048` bytes, `5,492 ms`).
  - iOS bundle: **PASS** (HTTP `200`, `6,083,340` bytes, `2,766 ms`).
- **Unit Test thuần & Live LAN Integration (`http://192.168.16.107:5001`):**
  - Unit tests (`url.ts`, `api-errors.ts` cho 10 mã HTTP + network errors, `NdjsonLineParser` cắt UTF-8 tiếng Việt nhiều byte & dòng cuối EOF): **PASS**.
  - `GET /api/health` qua LAN IP `192.168.16.107:5001`: **PASS** (`200`, `35 ms`).
  - Validation `POST /api/translations` (rỗng & `5001` ký tự): **PASS** (trả `400`, map `BAD_REQUEST`).
  - Dịch `vi -> en` (`translategemma:4b`) qua LAN IP: **PASS** (`200`, `11,386 ms`, `"Hello, I'm testing LingoAI on my phone."`).
  - MongoDB Local (`lingoai.translationhistories`): **PASS** (tăng từ `3` lên `4` document sau lượt dịch `vi -> en`; các lần smoke test trước đó cho `en -> vi` ~`10.1s` và `auto -> vi` ~`13.2s` đã lưu thành công).
  - NDJSON Abort-Lock Release (`POST /api/explanations/chat` dùng `qwen3:4b-instruct`): Abort sau `meta` rồi gọi lại ngay sau `400 ms` trả HTTP **`200`** (không kẹt `429`), TTFT `227 ms` (warm model), tổng `14,509 ms`, `138` token events, `492` ký tự, `done (truncated: false)`.

### 5. Kết quả kiểm thử thiết bị thật (Work Package 3)
- **Android thật (Expo Go SDK 58):** `PENDING DEVICE VERIFICATION` *(Metro Android bundle PASS; cần kiểm thử tương tác trực tiếp trên máy Android: Settings LAN override, NDJSON stream, Tab Dịch 8 ngôn ngữ + debounce + copy, TTS tiếng Việt/Anh/Nhật/Hàn + dừng khi chuyển tab).*
- **iPhone 13 thật (Expo Go SDK 58):** `PENDING DEVICE VERIFICATION` *(Metro iOS bundle PASS; cần kiểm thử tương tác trực tiếp tương tự trên iPhone 13).*

### 6. Vấn đề tồn tại / Lưu ý
- **Thiết bị thật:** Cần người dùng thao tác kiểm thử cuối cùng trên Android thật và iPhone 13 thật trong Expo Go để xác nhận realtime `expo/fetch` streaming, Voice packs TTS và bàn phím trên từng máy.
- **CPU/RAM Ollama (16 GB RAM, `size_vram: 0`):** Khi cả 2–3 model còn nằm trong RAM từng xảy ra `ECONNRESET` ở lượt cold-load đầu tiên; Mobile đã giới hạn single-flight cho Explanation stream và dùng `AbortController` + timeout `135s`.
- **Auto Detection Edge Case:** `qwen3:4b` nhận diện sai câu tiếng Anh có nhắc từ `"Vietnamese"` (`"Good morning, I am practicing Vietnamese today."`) thành `"vi"`; Mobile đã bổ sung cảnh báo và nút chuyển nhanh sang chọn ngôn ngữ nguồn thủ công.
- **Document (`qwen3:4b` / `OLLAMA_DOCUMENT_MODEL`):** Live endpoint `/api/translations/document` chưa kiểm thử trong phạm vi Work Package 3 (thuộc Work Package 4 / Phase 8).


---

## Mobile Refinement: Performance, Android TTS & UI/UX — **PENDING DEVICE VERIFICATION**

### 1. Task A – Phân tích nguyên nhân & Tối ưu tốc độ dịch
- **Nguyên nhân thực tế đo được qua benchmark (`http://192.168.16.100:5001` & `http://127.0.0.1:11434`):**
  - Mạng Wi-Fi LAN (`1,770 ms` warm vs `1,867 ms` localhost warm) và MongoDB save (~10–30 ms) **không** gây chậm.
  - Khi `translategemma:4b` chưa nạp RAM (cold load): `11,024 ms` (`en → vi`). Khi đã nạp (`keep_alive: "5m"`): `en → vi` chỉ còn **`1,770 ms`** (`17` output tokens, `10.18 tok/s` CPU) và `vi → en` là `2,552 ms`.
  - Nguyên nhân lớn gây chậm khi dùng mặc định trước đây là `DEFAULT_SOURCE_LANGUAGE = "auto"`, khiến mỗi lượt dịch phải nạp/chạy thêm `qwen3:4b` (`keep_alive: 0`) trước khi gọi `translategemma:4b` → đẩy độ trễ lên **`13,945 ms`** ngay cả khi `translategemma:4b` đang warm.
  - Ngoài ra phía Mobile cũ chờ debounce `1,500 ms`, chưa có cache bộ nhớ cho cặp giống nhau, và khi bấm `Dịch ngay` lúc request y hệt đang chạy lại hủy request cũ rồi gọi lại từ đầu.
- **Tối ưu đã triển khai trong `mobile/` (giữ nguyên Backend `src/` & `num_ctx: 8192` tránh suy giảm chất lượng / OOM trên máy 16 GB RAM):**
  - Tạo `mobile/src/utils/translation-cache.ts`: LRU cache giới hạn `50` mục, TTL `10` phút theo key `${sourceLanguage}::${targetLanguage}::${text}` (`0 ms` khi lặp lại cùng nội dung/cặp ngôn ngữ) + ghi nhận telemetry thời gian không lưu nội dung bản dịch.
  - Nâng cấp `mobile/src/services/translation-api.ts` (`translateTextWithTiming`) và `mobile/src/constants/languages.ts` (`DEFAULT_TEXT_SOURCE_LANGUAGE = "en"`, `DEFAULT_TEXT_TARGET_LANGUAGE = "vi"` trong `utils/storage.ts`, không làm mất key AsyncStorage cũ).
  - Nâng cấp `mobile/src/screens/translate/index.tsx`: giảm debounce xuống `850 ms`, khử trùng lặp request y hệt đang in-flight (`inFlightKeyRef`), gửi ngay `0 ms` khi bấm `Dịch`, hủy request cũ bằng `AbortController` khi đổi nội dung/ngôn ngữ.

### 2. Task B – Sửa lỗi Android Text-to-Speech (`expo-speech`)
- **Nguyên nhân thực tế tìm thấy trong `mobile/node_modules/expo-speech/android/src/main/java/expo/modules/speech/SpeechModule.kt`:**
  - `SpeechModule.kt:114` gọi `Locale.Builder().setLanguage(it)` vốn chỉ nhận mã ISO-639 không dấu gạch nối (`"vi"`, `"en"`), nên khi nhận `"vi-VN"` / `"en-US"` luôn ném `IllformedLocaleException` và rơi về `Locale.getDefault()`.
  - Hook cũ chưa chọn/truyền `voice.identifier` Android phù hợp từ `getAvailableVoicesAsync()`, bỏ qua kiểm tra khi `voices.length === 0`, đặt lạc quan trạng thái `speaking` trước khi `onStart` chạy, và gọi `Speech.stop()` trước mỗi lượt trên cold init.
- **Giải pháp đã triển khai (`mobile/src/utils/speech-helpers.ts`, `mobile/src/hooks/use-text-to-speech.ts`, `mobile/src/components/speech-controls.tsx`):**
  - Tách riêng độ phân giải Android vs iOS: giữ nguyên `vi-VN` / `en-US` trên iOS; trên Android truyền mã ISO-639 thuần (`"vi"`, `"en"`, `"ja"`, `"ko"`, `"zh"`, `"fr"`, `"de"`, `"es"`) kèm `voice.identifier` ưu tiên local/Enhanced (hỗ trợ cả alias `cmn-*` cho tiếng Trung), fallback 1 lần không cần `voice` nếu `onError` xảy ra trước `onStart`, và set `volume: 1.0`, `rate: 1.0` trên Android.
  - Chuẩn hóa 6 trạng thái (`idle | preparing | speaking | completed | stopped | failed`), chỉ chuyển sang `speaking` khi `onStart` hoặc `isSpeakingAsync()` xác nhận có phát âm, kèm watchdog `3,500 ms` (Android) / `2,500 ms` (iOS) và thông báo ngắn gọn khi thiết bị thiếu dữ liệu giọng đọc.

### 3. Task C – Tinh giản & Thiết kế lại UI/UX Mobile
- Thiết kế lại `mobile/src/screens/translate/index.tsx` theo hướng Modern Minimal (`#7053DE`, Light/Dark/System): gộp thanh ngôn ngữ gọn 1 hàng, bỏ card lồng card và các khối giải thích/placeholder rườm rà, nổi bật nút `Dịch`, toolbar kết quả gọn (`Nghe`/`Dừng`/`Đọc lại`, `Sao chép`, `Giải thích`).
- Tổ chức lại `mobile/src/screens/settings/index.tsx` & `backend-config-card.tsx` thành 4 nhóm (`GIAO DIỆN`, `NGÔN NGỮ`, `KẾT NỐI BACKEND`, `THÔNG TIN ỨNG DỤNG`) với phần `Chẩn đoán kỹ thuật` + `StreamingDiagnosticCard` thu gọn mặc định.
- Đồng bộ tinh giản typography, spacing, header trên `tabs/_layout.tsx`, `image/index.tsx`, `document/index.tsx`, `history/index.tsx`, `history-detail/index.tsx` và `explanation/index.tsx`.

### 4. Kết quả kiểm tra sau tinh chỉnh
- `npx tsc --noEmit` (`mobile/`): **PASS** (`0` lỗi).
- `npx eslint .` & `npm run lint` (`mobile/`): **PASS** (`0` lỗi).
- `npx expo install --check` (`mobile/`): **PASS**.
- Unit Tests (`verify_wp3_modules.mjs`: URL, Error Mapping, NDJSON UTF-8, Android/iOS TTS voice resolution, Translation LRU Cache & Telemetry): **PASS**.
- Metro Bundles (`127.0.0.1:8081`): Android HTTP `200` (`6,888,812` bytes), iOS HTTP `200` (`6,083,588` bytes).
- Regression LAN API (`http://192.168.16.100:5001`): `/api/health` (`200`), `/api/history` (`200`, `26` items), `POST /api/translations` `en → vi` (`200`, `11,371 ms` cold / `0 ms` cache hit), `POST /api/explanations/chat` (`200`, `79` tokens, `done: true`).
- **Lưu ý IP LAN hiện tại:** Wi-Fi IPv4 máy Windows hôm nay là **`192.168.16.100`** (trong khi `mobile/.env` đang để `http://192.168.16.107:5001`); cần cập nhật `mobile/.env` hoặc nhập `http://192.168.16.100:5001` vào `Settings > Kết nối Backend` trước khi kiểm thử trên điện thoại thật.
- **Android thật & iPhone 13 thật (Expo Go):** **PENDING DEVICE VERIFICATION**.


---

## Phase 7 & Phase 8 (Work Package 4): Image Translation & Document Translation — **PENDING DEVICE VERIFICATION**

### 1. Chức năng đã hoàn thành
- **Multipart Upload & Download Engine (`mobile/src/services/api-client.ts`, `ocr-api.ts`, `document-api.ts`, `api-errors.ts`):**
  - Chuyển đường dẫn `FormData` sang React Native `XMLHttpRequest` (`multipartRequestWithMeta`) trong `api-client.ts` vì `expo/fetch` (`convertFormDataAsync`) không hỗ trợ đối tượng file `{ uri, name, type }` của React Native; giữ nguyên `expo/fetch` cho các request JSON và NDJSON stream.
  - Hỗ trợ `onUploadProgress` thật (`loaded`, `total`, `percent`), giữ đúng boundary tự sinh (loại bỏ header `Content-Type` ghi đè thủ công), hủy request bằng `AbortController` (`xhr.abort()`), map HTTP `404` và các lỗi `400, 409, 413, 415, 422, 500, 502, 503, 504` sang thông báo tiếng Việt thân thiện.
  - Bổ sung `downloadTranslatedDocument` + `shareDownloadedDocument` trong `document-api.ts` dùng `File.downloadFileAsync` (`expo-file-system`) lưu tạm vào `Paths.cache` với tên tệp an toàn (`-translated`), kiểm tra tệp tải về khác rỗng và mở native share/save dialog qua `expo-sharing` (mapping rõ lỗi `404`, `409` Track Changes, `500` thiếu Chromium cho PDF).
- **Media Validation & Image Optimization (`mobile/src/utils/media-validation.ts`, `local-file.ts`, `image-prepare.ts`):**
  - Chuẩn hóa kiểm tra ảnh OCR (`JPG`, `PNG`, `WEBP`, giới hạn `5 MB`), tự động nhận diện ảnh cần chuyển đổi (`.heic`/`.heif`/ảnh > `5 MB`) và nén/resize qua `ImageManipulator.manipulate` (`expo-image-manipulator`) sang JPEG tối đa `2200px` (fallback `1600px` nếu vẫn > `5 MB`), đồng thời giữ nguyên ảnh `JPG/PNG/WEBP <= 5 MB` để bảo toàn độ nét cho Tesseract OCR.
  - Kiểm tra nghiêm ngặt tài liệu đầu vào: chỉ cho phép `.pdf` và `.docx` (từ chối `.doc`, `.txt`, tệp 0 byte, sai MIME hoặc vượt `20 MB`), đo dung lượng thật qua `resolveLocalFileSize` (`expo-file-system`).
- **Phase 7 – Image Translation (`mobile/src/screens/image/index.tsx`):**
  - Chụp ảnh bằng Camera (`requestCameraPermissionsAsync` lười khi bấm nút + nút `Mở Cài đặt` nếu bị từ chối vĩnh viễn) và chọn từ Thư viện (`launchImageLibraryAsync`), hỗ trợ khôi phục kết quả Android pending camera result (`getPendingResultAsync`).
  - Hiển thị ảnh xem trước (`expo-image` `contentFit="contain"`), tên file, kích thước ảnh/dung lượng thật, các nút `Đổi ảnh`, `Chụp lại`, `Xóa` và CTA `Nhận diện văn bản` (không tự động upload ngay khi chọn).
  - Quản lý trạng thái rõ ràng (`idle | preparing | uploading (real %) | recognizing | success | failed | cancelled`), xử lý ảnh không có chữ (`"Không tìm thấy văn bản nào trong hình ảnh này."`), cho phép chỉnh sửa văn bản OCR trực tiếp, sao chép, chọn cặp ngôn ngữ bằng `CompactLanguageBar` + `LanguagePickerModal` (không cho `source === target` cụ thể; chọn nguồn thủ công không kích hoạt Qwen3 auto-detect), tự động dịch sang `POST /api/translations`, đọc bản dịch bằng `SpeechControls` (`useTextToSpeech`) và gửi sang `Giải thích AI`.
- **Phase 8 – Document Translation (`mobile/src/screens/document/index.tsx`):**
  - Chọn tài liệu `.pdf`/`.docx` qua `DocumentPicker.getDocumentAsync`, hiển thị card preview định dạng/tên/dung lượng thật, nút `Đổi tệp`/`Xóa` và chọn ngôn ngữ bằng `CompactLanguageBar` + `LanguagePickerModal`.
  - Upload multipart `POST /api/translations/document` với % tiến trình tải lên thật (`xhr.upload.onprogress`), chuyển sang trạng thái chờ AI xử lý (`processing`), nút `Hủy` bằng `AbortController`, timeout `260s`, không fake progress 0–100% và không tự retry khi hết giờ.
  - Hiển thị `translatedText`, cảnh báo cấu trúc `warnings` từ Backend, số đoạn (`blocks.length`), `Sao chép`, `SpeechControls`, `Giải thích AI`, và nút `Tải & chia sẻ file` gọi `GET /api/translations/document/:id/download`.

### 2. Files tạo mới & chỉnh sửa trong Work Package 4
- **Tạo mới:**
  - `mobile/src/utils/media-validation.ts`
  - `mobile/src/utils/local-file.ts`
  - `mobile/src/utils/image-prepare.ts`
  - `mobile/src/hooks/use-language-pair.ts`
  - `mobile/src/components/compact-language-bar.tsx`
- **Chỉnh sửa:**
  - `mobile/package.json`, `mobile/package-lock.json`, `mobile/app.json` (thêm plugin `expo-sharing`)
  - `mobile/src/services/api-client.ts`, `api-errors.ts`, `ocr-api.ts`, `document-api.ts`
  - `mobile/src/screens/image/index.tsx`
  - `mobile/src/screens/document/index.tsx`
  - `docs/IMPLEMENTATION_STATUS.md`
- **Hệ thống gốc (`src/`, `client/`, `extension/`, MongoDB schema, root `.env`):** Không sửa đổi.

### 3. Dependencies đã thêm trong Work Package 4 (SDK 58 compatible)
- `expo-document-picker`: `~58.0.5`
- `expo-file-system`: `~58.0.16`
- `expo-image-manipulator`: `~58.0.16`
- `expo-image-picker`: `~58.0.10`
- `expo-sharing`: `~58.0.24`

### 4. Kết quả kiểm tra thực tế (Live API, Unit Test, Bundler)
- **Kiểm tra tĩnh & cài đặt (`mobile/`):**
  - `npx tsc --noEmit`: **PASS** (`0` lỗi).
  - `npx eslint .` & `npm run lint` (`expo lint`): **PASS** (`0` lỗi).
  - `npx expo install --check`: **PASS** (`Dependencies are up to date`).
  - `npx --yes @expo/agent-cli status --json`: **PASS** (`sdkVersion: "58.1.1"`, `expoGo.compatible: true`, `usesDevClient: false`).
- **Unit Test thuần (`verify_wp3_modules.mjs` + `verify_wp4_modules.mjs`):** **PASS** (toàn bộ rule WP3 + WP4 validation ảnh/DOCX/PDF, giới hạn 5 MB / 20 MB, chặn `.doc`/`.txt`/0 byte/MIME sai, aspect-ratio OCR resize, HTTP `404`).
- **Live Backend & Ollama & MongoDB (`http://192.168.16.100:5001`):**
  - `POST /api/ocr` (PNG có chữ): **PASS** (`200`, nhận diện chữ thật từ `tesseract.js` + `POST /api/translations` `en -> vi` dịch `"Chào bạn,\nChào buổi sáng"`).
  - `POST /api/ocr` (PNG trắng không chữ): **PASS** (`400`, `"Không tìm thấy văn bản nào trong hình ảnh này."`).
  - `POST /api/translations/document` (`.txt` không hợp lệ): **PASS** (bị chặn `400`).
  - `POST /api/translations/document` (PDF không có text / scan-like): **PASS** (`422`, `"Trang 1 không có văn bản đọc được. Cần OCR (hoặc loại bỏ trang trắng) trước khi dịch."`).
  - `POST /api/translations/document` (`.docx` thật): **PASS** (`200`, `historyId`, `2 blocks`) & `GET /api/translations/document/:id/download` trả `200` (`8,693` bytes ZIP/DOCX hợp lệ).
  - `POST /api/translations/document` (`.pdf` có text thật): **PASS** (`200`, `historyId`, `1 block`, `1 warning`) & `GET /api/translations/document/:id/download` trả `200` (`11,389` bytes `%PDF-` hợp lệ qua Puppeteer/Chromium trên Backend).
  - `GET /api/history` & `POST /api/explanations/chat` (NDJSON regression): **PASS** (xác nhận lưu bản ghi `type: "image"` và `type: "document"` trong MongoDB và stream chat `done`).
- **Metro Bundling (`http://127.0.0.1:8081`):** Android HTTP `200` (`6,888,771` bytes), iOS HTTP `200` (`6,083,703` bytes).

### 5. Kết quả kiểm thử thiết bị thật (Work Package 4)
- **Android thật (Expo Go SDK 58):** `PENDING DEVICE VERIFICATION` *(Cần kiểm thử trực tiếp: cấp/từ chối quyền Camera, chụp ảnh + chọn ảnh thư viện + HEIC/ảnh >5 MB, OCR & sửa chữ, SpeechControls TTS, chọn file `.pdf`/`.docx` trong Files app, theo dõi progress upload, tải & chia sẻ file dịch qua Android Share sheet).*
- **iPhone 13 thật (Expo Go SDK 58):** `PENDING DEVICE VERIFICATION` *(Cần kiểm thử trực tiếp tương tự: Camera + Photos HEIC, OCR & sửa chữ, TTS, chọn `.pdf`/`.docx` từ tệp iCloud/Files, Share/Save to Files qua `expo-sharing`).*

### 6. Lưu ý vận hành Backend & Thiết bị thật
- Khi chạy OCR/Document upload lần đầu trên Backend dùng `node --watch` (`npm run dev:server`) từng ghi nhận `ECONNRESET` thoáng qua khi `src/server.js` restart PID ngay lúc `tesseract.js`/uploads khởi tạo; các lượt tiếp theo đều ổn định `200 OK`. Phía Mobile không tự retry ngầm sau timeout/lỗi và cho phép người dùng bấm `Thử lại` an toàn.
- `mobile/.env` hiện vẫn trỏ `http://192.168.16.107:5001`; máy Windows hôm nay đang dùng Wi-Fi IPv4 **`192.168.16.100`**, nên cần nhập `http://192.168.16.100:5001` trong `Cài đặt > Kết nối Backend` (hoặc cập nhật `mobile/.env`) trước khi kiểm thử trên điện thoại thật.


---

## Rebranding: LingoAI → Zingua (Mobile & Website) — **PASS (Automated & Browser Build/DOM Verified; Mobile Device Pending)**

### 1. Phạm vi & Thay đổi đã thực hiện
- **Mobile (`mobile/`):**
  - `mobile/app.json`: đổi `"name": "LingoAI"` → `"name": "Zingua"` (giữ nguyên `"slug": "mobile"`, `"scheme": "mobile"`, `"version": "1.0.0"` và cấu hình Expo SDK `58.1.1`).
  - `mobile/src/app/(tabs)/_layout.tsx`: đổi `headerTitle` tab Dịch thành `"Zingua"`.
  - `mobile/src/components/brand-mark.tsx`: cập nhật `BrandMark` hiển thị đồng nhất `"Zingua"`.
  - `mobile/src/screens/settings/index.tsx`: đổi dòng phiên bản thành `Zingua ${appVersion}`.
  - `mobile/src/screens/image/index.tsx`: đổi chuỗi xin quyền Camera và trạng thái dịch thành `Zingua`.
  - `mobile/src/services/api-client.ts` & `mobile/src/services/health-api.ts`: đổi thông báo lỗi kết nối Backend cho người dùng sang `Zingua`.
- **Website (`client/`):**
  - `client/index.html`: cập nhật `<title>Zingua — Không còn khoảng cách ngôn ngữ</title>`, liên kết `/favicon.svg` và SEO / Open Graph metadata mang thương hiệu `Zingua`.
  - `client/src/App.jsx`: cập nhật brand logo header/sidebar (`aria-label="Zingua — Trang chủ"`, wordmark `Zingua`), `sidebar-caption` (`Zingua · Không gian ngôn ngữ của bạn`) và `workspace-footer` (`Zingua`).
- **Bảo toàn kỹ thuật (Không sửa đổi):**
  - `src/` (Shared Backend), `extension/` (Chrome Extension), MongoDB (`lingoai.translationhistories`), API contracts, `mobile/.env`, root `.env`, `.env.example`, AsyncStorage keys (`lingoai:theme_preference`, `lingoai:api_base_url_override`, `lingoai:translate:source_language`, `lingoai:translate:target_language`, `lingoai:phase1:last_health_check`), màu thương hiệu `#7053DE` / `#6d4aff` và bố cục UI/UX hiện tại.
  - WP4 giữ nguyên trạng thái **`PENDING DEVICE VERIFICATION`** (chưa nghiệm thu); chưa triển khai WP5.

### 2. Kiểm tra & Regression sau Rebranding
- **Mobile (`mobile/`):** `npx tsc --noEmit` (**PASS**), `npx eslint .` (**PASS**), `npx expo install --check` (**PASS**), `npx --yes @expo/agent-cli status --json` (**PASS**, Expo Go compatible `58.1.1`), Metro Android (`200`, `6,888,771` bytes) & iOS (`200`, `6,083,703` bytes), Unit tests WP3 & WP4 (**PASS**).
- **Website (`client/`):** `npm ci --prefix client` (cài đúng lockfile không đổi version), `npm run lint` (**PASS**, `0` lỗi), `npm run build` (**PASS**, `dist/index.html` + CSS + JS `341.56 kB`, `439 ms`), Browser verification (`http://127.0.0.1:5173/`): `document.title = "Zingua — Không còn khoảng cách ngôn ngữ"`, `0` console errors, `0` text branding cũ trong DOM ở các route `/`, `/image`, `/upload-file`, `/history`, responsive mobile `375x812` không tràn ngang, dịch trực tiếp qua `/api/translations` (`Hello` → `Chào`) và tải `/api/history` (`200`).
- **Backend Regression (`http://192.168.16.100:5001`):** `/api/health` (`true`), `/api/history` (`46` mục), `POST /api/translations` (`"Chào mừng bạn đến với Zingua"`).
- **Quét lại `lingo` trong `mobile/` và `client/`:** Chỉ còn `5` key AsyncStorage kỹ thuật (`lingoai:*`) và `1` comment code nội bộ trong `client/src/components/ui/button.jsx`; `0` nội dung hiển thị cho người dùng còn tên `LingoAI`.

---

## WP4 – Phase 7 & Phase 8 Performance Optimization — **PASS (Automated & Benchmarked); Real Devices: `PENDING DEVICE VERIFICATION`**

### 1. Root Cause Analysis (Nguyên nhân gốc đo từ trace & source code)
- **Image Translation chậm sau OCR (~18s–33s+):** `mobile/src/screens/image/index.tsx` mặc định `sourceLanguage="auto"`, khiến mọi request OCR qua `POST /api/translations` trước đây đều gọi thêm 1 lượt `qwen3:4b` `detectLanguage()` với `keep_alive: 0` (`6,651 ms – 10,840 ms` chỉ để nạp + nhận diện ngôn ngữ) trước khi chạy `translategemma:4b` (`num_ctx=8192`). Ngoài ra `ocrController.js` khởi tạo mới Tesseract WASM worker trên mỗi ảnh (`224–297 ms`).
- **Ảnh không có chữ / nền nhiễu vẫn kích hoạt Ollama (tốn ~8.5s–16.7s hoặc stall khi swap RAM):** `ocrController.js` bỏ qua `ret.data.confidence`, khiến ảnh nhiễu không chữ trả về `200 OK` với vài ký tự rác (`4` ký tự, `confidence=35`), làm Mobile tự động đẩy sang `POST /api/translations` (`qwen3:4b` + `translategemma:4b`).
- **Document Translation rất chậm & chiếm RAM lớn trên Windows 16 GB CPU-only:** Khâu parse tài liệu chỉ mất `~14–54 ms` (DOCX/PDF text-layer) hoặc `<402 ms` (từ chối PDF scan), nhưng `documentLlmService.js` trước đây ép cứng `num_ctx: 32768` và `num_predict: 16384` trên `qwen3:4b` — chiếm tới **`7,213 MB` RAM riêng `qwen3:4b`** (**`10,125 MB`** khi tải cùng `translategemma:4b` `2,912 MB`), kèm JSON schema & system prompt dài (`403 promptTokens`, `promptEval=7,752 ms` trên DOCX chỉ 3 đoạn), gửi gộp một payload lớn và ném lỗi raw `"TIMEOUT ERROR!."`.

### 2. Changes Implemented (Thay đổi đã triển khai)
- **Instrumentation chuẩn hóa (`backend/src/utils/perfLogger.js`):** Đo thời gian từng chặng chuẩn `[WP4][IMAGE|TRANSLATE|DOC]` (`Request -> Upload -> Parse/OCR -> Detect -> Ollama [load/promptEval/eval] -> DB/Assembly -> Response`) không log nội dung nhạy cảm.
- **Image & OCR Pipeline (`backend/src/controllers/ocrController.js`, `backend/src/services/llmService.js`):**
  - Tái sử dụng Tesseract WASM worker theo hàng đợi tuần tự (`getSharedOcrWorker` + `runSerializedOcr`), khử chi phí khởi tạo worker lặp lại.
  - Thêm `normalizeAndValidateOcrText(rawText, confidence)`: chặn sớm chuỗi rỗng, chuỗi chỉ có dấu/ký tự đặc biệt (`alnumCount === 0`) và rác nền (`confidence < 45 && lettersCount < 6`) ngay tại `/api/ocr` với HTTP `400` tiếng Việt rõ ràng (không gọi Ollama).
  - Thêm `fastDetectLanguage(text)` (tất định `0 ms` cho `vi`, `ja`, `ko`, `zh`, tiếng Anh ASCII rõ ràng, và `UNTRANSLATABLE` nếu không có chữ cái; fallback an toàn về `qwen3:4b` với `num_ctx=2048`, `keep_alive="2m"`, giới hạn sample `1,200` ký tự cho trường hợp Latinh mơ hồ như `fr`/`de`/`es`).
  - Điều chỉnh `selectNumCtx` (`4096` cho văn bản `<= 2,500` ký tự, `8192` cho văn bản dài hơn) & `selectNumPredict` hợp lý trên `translategemma:4b`.
- **Document Pipeline (`backend/src/services/documentLlmService.js`):**
  - Dùng `fastDetectLanguage` bỏ qua `detectedLanguage` khỏi JSON output schema & prompt khi đã biết ngôn ngữ nguồn.
  - Tinh gọn JSON schema và system prompt (`promptTokens` giảm từ `403` → `173` trên `DOC-01`).
  - Chia chunk tuần tự theo ranh giới đoạn văn (`createDocumentChunks`: single-shot `<= 20` đoạn / `<= 2,600` ký tự; multi-chunk tối đa `18` đoạn / `<= 2,200` ký tự mỗi chunk, bảo toàn 100% thứ tự `blocks`).
  - Đồng bộ `selectDocumentNumCtx` (`4096` cho các đoạn `<= 2,600` ký tự / `<= 20` đoạn, tránh reload KV cache giữa các tài liệu; `8192`/`16384` chỉ khi có đoạn đơn cực lớn), thay `"TIMEOUT ERROR!."` bằng thông báo HTTP `504` tiếng Việt rõ ràng.
- **Mobile WP4 UX & Chặn gọi trùng (`mobile/src/screens/image/index.tsx`, `mobile/src/screens/document/index.tsx`):**
  - Thêm khóa đồng bộ (`inFlightOcrRef`, `inFlightTranslateKeyRef`, `inFlightTranslateRef`) chống bấm đúp; xóa kết quả cũ khi bắt đầu lượt mới; tự hủy request **đang chạy** khi rời tab qua `useFocusEffect` (vẫn giữ nguyên kết quả đã hoàn tất); chặn sớm text OCR không chứa chữ/số ở client và hiển thị nút `Hủy` + trạng thái tiến trình rõ ràng.

### 3. Benchmark Performance (Đo trực tiếp trên phần cứng máy Windows 16 GB RAM CPU-only, khởi đầu `ollama ps: none`)

| Scenario | Metric chính | Baseline (Before) | Optimized (After) | Improvement | Ghi chú đo đạc thực tế |
|---|---|---:|---:|---:|---|
| `IMG-01` ảnh sạch (`71` chars, `auto->vi`) | Tổng E2E (cold model + init) | `24,202 ms` *(warm: `18,012 ms`)* | `11,970 ms` *(warm OCR+AI: `~3,820 ms`)* | **`-50.5%` cold** *(`~-78.8%` warm)* | Bỏ `qwen3` detect (`1 ms`); `translategemma:4b` `num_ctx=4096` (`load=8,105ms`, `eval=2,091ms`). |
| `IMG-05a` ảnh trắng | OCR HTTP `400` | `655 ms` | `18 ms` | **`-97.3%`** | Pooled Tesseract WASM (`workerInitMs=0ms`). |
| `IMG-05b` ảnh nhiễu không chữ | Tổng E2E | `16,691 ms` (`200` + AI) | `191 ms` (`400`, 0 AI) | **`-98.9%`** | Chặn bởi `normalizeAndValidateOcrText` (`confidence=35`), 0 lượt gọi Ollama. |
| `IMG-02` ảnh nhiều dòng (`504` chars) | Tổng E2E (`OCR + AI`) | `32,939 ms` (`2,114 + 30,823`) | `17,835 ms` (`486 + 17,349`) | **`-45.9%`** *(OCR `-77.0%`)* | Pooled OCR + bỏ `qwen3` detect. |
| `DOC-01` DOCX ngắn (`3` đoạn, `210` chars) | Tổng E2E (cold model) | `44,512 ms` | `18,946 ms` | **`-57.4%`** | `promptTokens`: `403 → 173`; `qwen3:4b` `num_ctx`: `32768 → 4096`. |
| `DOC-02` DOCX vừa (`16` đoạn, `2,453` chars) | Tổng E2E | `106,885 ms` | `98,150 ms` | **`-8.2%`** | Không reload model (`load=15ms`), RAM giảm `57.9%`; giới hạn sàn là tốc độ sinh `777` output tokens trên CPU (`eval=87,698ms`). |
| `DOC-03` PDF scan không text-layer | Từ chối `422` | `402 ms` | `103 ms` | **`-74.4%`** | Từ chối ngay ở tầng parser, 0 lượt gọi Ollama. |
| `DOC-04` PDF 2 trang (`5` đoạn, `341` chars) | Tổng E2E | `18,286 ms` | `15,500 ms` | **`-15.2%`** | Dùng chung bucket `num_ctx=4096` (`load=15ms`), không reload KV cache. |
| Peak RAM hai model (`qwen3:4b + translategemma:4b`) | Bộ nhớ `ollama ps` | `10,125 MB` (`7,213 + 2,912`) | `5,793 MB` (`3,039 + 2,754`) | **`-42.8%` (`-4,332 MB`)** | Tránh tràn/swap SSD trên máy 16 GB RAM. |

### 4. Test Results (Tách biệt theo cấp độ kiểm thử)
- **Unit & Static Tests (`PASS`):**
  - Backend JS syntax (`node --check backend/src/**/*.js`): **PASS**.
  - WP3 & WP4 module tests (`verify_wp3_modules.mjs`, `verify_wp4_modules.mjs`): **PASS**.
  - WP4 Optimizer unit tests (`verify_wp4_perf_units.mjs`): **PASS** (`6` ca `normalizeAndValidateOcrText`, `10` ca `fastDetectLanguage`, `4` ca `createDocumentChunks` giữ đúng thứ tự).
  - Mobile (`mobile/`): `npx tsc --noEmit` (**PASS**, `0` lỗi), `npx eslint .` (**PASS**, `0` lỗi), `npx expo install --check` (**PASS**, `Dependencies are up to date`).
  - Website (`web/`): `npm run lint` (**PASS**), `npm run build` (**PASS**, `1.80 s`, bundle JS `341.56 kB`).
  - Extension (`extension/`): `node --check` trên toàn bộ JS (**PASS**).
- **Integration & Regression Tests Live (`PASS` trên `127.0.0.1:5001` + MongoDB + Ollama):**
  - Image extended: `IMG-03` chữ nghiêng (`200`, `12,145 ms`), `IMG-04` ảnh mờ tương phản thấp (`200`, `3,987 ms`), `IMG-06` song ngữ + số (`200`, `2,487 ms`).
  - Document extended: `DOC-05` tiếng Việt có dấu `auto->en` (`200`, `14,584 ms`, giữ nguyên `sourceLanguage: "auto"`), `DOC-06` DOCX rỗng (`422`, `13 ms`), `DOC-07` sai định dạng `.txt` (`400`, `3 ms`), `DOC-08` multi-chunk `26` đoạn (`200`, split `chunks=2` `[18, 8]` đều ở `num_ctx=4096` với `load=16ms`/`11ms`, bảo toàn `blocks.length === 26`, `136,616 ms`) + `GET /api/translations/document/:id/download` (`200`, `8,747` bytes DOCX hợp lệ).
  - WP3 & Web Regression: `POST /api/translations` (`auto->vi`, `200`, `13,011 ms`), `POST /api/explanations/chat` NDJSON stream (`200`, `done: true`, `75` events), `GET /api/history` (`200`, MongoDB nguyên vẹn `text`/`image`/`document`), `web` Vite dev proxy (`http://localhost:5173/api/health` → `200`, `WEB_STATUS=200`).
- **Real Device Verification (`PENDING DEVICE VERIFICATION`):**
  - Android & iPhone (Expo Go SDK `58.1.1`) chưa chạy kiểm thử thao tác chạm trực tiếp trên thiết bị vật lý (chọn ảnh/camera, nhấn đúp nút dịch/OCR, hủy giữa chừng, mở/chia sẻ file kết quả).

### 5. Remaining Issues / Constraints
- **Giới hạn tốc độ CPU token generation:** Do giữ nguyên model local `qwen3:4b` trên CPU không GPU rời, các tài liệu dài sinh ~`750+` tokens vẫn mất ~`85–95s` cho khâu giải mã token tuần tự (đặc biệt khi multi-chunk > `20` đoạn). Không nên hạ timeout xuống thấp hoặc tách song song nhiều luồng Ollama trên CPU 16 GB vì sẽ gây tranh chấp bộ nhớ và làm chậm cả hệ thống.
- **Lưu ý IP LAN cho Mobile:** Kiểm tra lại IP Wi-Fi thực tế trong `mobile/.env` hoặc `Cài đặt > Kết nối Backend` trước khi quét QR Expo Go trên Android/iPhone.

### 6. Acceptance Status
- **WP4 (Phase 7 & Phase 8):** **`PENDING DEVICE VERIFICATION`** (Toàn bộ tối ưu hiệu năng Backend/Mobile và bộ kiểm thử tự động/benchmark trên máy Windows đã đạt chuẩn; chờ nghiệm thu trên Android và iPhone thật trước khi đóng WP4).

---

## WP4 – Performance Upgrade V2: Long Image & Document Translation — **PASS (Automated & Benchmarked); Real Devices: `PENDING DEVICE VERIFICATION`**

### 1. Root Cause Analysis (Vì sao tài liệu dài & ảnh dài vẫn chậm ở V1)
- **Tài liệu dài & PDF ~300 KB (`DOC-L04`, `DOC-L03`, `DOC-L08`):**
  - Đo thực tế chứng minh khâu upload + parse file PDF ~300 KB chỉ tốn **`23 ms`** (`upload=2ms, parse=21ms`) — dung lượng nhị phân ~300 KB hoàn toàn **không** phải nguyên nhân gây chậm.
  - Nguyên nhân thực sự nằm ở 4 điểm nghẽn kiến trúc V1:
    1. **Model & GBNF JSON Schema Overhead:** V1 dùng `qwen3:4b` kèm JSON Schema (`format: outputSchema`) đạt `~7.81 tok/s`, làm biến đổi system prompt theo từng chunk (mất khả năng tái sử dụng KV prefix cache của Ollama, tốn `~3,675–11,155 ms` prefill mỗi chunk) và buộc nạp song song 2 model (`qwen3:4b` `3,039 MB` + `translategemma:4b` `2,754 MB` = `5,793 MB` RAM, phát sinh `7.6–8.6s` cold-swap khi chuyển giữa dịch ảnh/văn bản và dịch tài liệu).
    2. **Monolithic Response (Không trả kết quả từng phần):** Người dùng phải chờ **100% số chunks** hoàn tất mới thấy dòng đầu tiên (`DOC-L04` chờ `193,750 ms` = `3 phút 14 giây`, `IMG-L03` chờ `98,983 ms`).
    3. **Giới hạn cứng & thiếu khử trùng lặp:** V1 chặn cứng `20,000` ký tự / `200` đoạn + timeout tổng `240s`, không khử trùng lặp các dòng header/footer lặp lại qua nhiều trang PDF, và từ chối `422` mọi trang PDF scan hoặc PDF hỗn hợp.
    4. **Ảnh dọc rất dài (`IMG-L03` `1080×4320`):** `mobile/src/utils/image-prepare.ts` trước đây giới hạn `maxHeight: 2200` khiến ảnh tỷ lệ dọc lớn nếu qua bước nén sẽ bị thu ngang quá nhỏ; phía Backend chạy OCR nguyên tấm không cắt dải chồng lấp và dịch nguyên khối một lần duy nhất (`96.0s`).

### 2. Architecture Changes (Thay đổi kiến trúc V2)
- **Smart Document Classification & Selective Page OCR (`pdfStructureService.js`, `ocrService.js`, `documentService.js`):**
  - Phân loại tự động `pdf_text`, `pdf_scanned`, `pdf_mixed`, `docx`.
  - Trích xuất trực tiếp `0 ms` rasterization cho mọi trang có text layer; **chỉ** trích xuất ảnh nhúng `XObject` (`RGB_24BPP` / `GRAYSCALE_1BPP` / `RGBA_32BPP` chuyển an toàn sang `RGBA` qua `@napi-rs/canvas`) hoặc rasterize vector và chạy Tesseract WASM pooled trên đúng những trang thiếu text layer (`~266–392 ms`/trang).
  - Bảo toàn văn bản ô bảng DOCX (`td/th` không bọc `<p>`), giữ nguyên cấu trúc `heading`, `listItem`, `paragraph` và `page` phục vụ xuất `.docx`/`.pdf`.
- **Smart Chunking V2 & Deduplication (`documentLlmService.js`):**
  - Ước lượng token theo hệ chữ (`estimateTokenCount` cho CJK, tiếng Việt có dấu, ASCII), tách câu an toàn cho đoạn văn quá dài (`splitOversizedParagraph`) và ghép trả lại nguyên vẹn đúng `block.order` ban đầu (tương thích 100% với `docxLayoutService.js`).
  - Khử trùng lặp nội dung giống hệt nhau giữa các trang (`uniqueMap` — ví dụ PDF 22 trang giảm từ `110` đoạn xuống `68` đoạn duy nhất, tiết kiệm `42` đoạn header/footer lặp lại).
  - **Adaptive Fast-Start Chunk 0** (`~145` input tokens) để trả kết quả đầu tiên sớm (`TTFR ~10–19s`) + **Throughput Chunks 1..N** (`~360` tokens, tối đa `16` đoạn ngắn) ưu tiên ngắt theo ranh giới trang.
- **Model Selection & Pipelined Concurrency (`documentLlmService.js`, `llmService.js`):**
  - Chuyển model dịch chính của tài liệu sang model dịch chuyên dụng **`translategemma:4b`** với giao thức đánh dấu phân đoạn tất định `[[#0]]..[[#K]]` và prefix tĩnh đồng nhất (giúp Ollama tái sử dụng KV prefix cache, nâng tốc độ giải mã lên **`8.8–10.9 tok/s`**, chất lượng câu tiếng Việt tự nhiên hơn và giữ **chỉ 1 model `2,754 MB` trong RAM**).
  - Cơ chế **Self-Healing Split & Fallback**: nếu phân đoạn bị cắt (`done_reason === "length"`) hoặc lệch marker, tự động chia đôi xử lý lại bằng `translategemma:4b` và có `qwen3:4b` JSON schema làm chốt chặn dự phòng cuối cùng — đảm bảo 0% mất đoạn hoặc lệch thứ tự.
  - **Bounded Concurrency = 2** có độ trễ khởi động lệch pha `60 ms` cho worker phụ (đảm bảo Chunk 0 luôn vào slot xử lý trước, giữ nguyên `TTFR` ngắn nhất trong khi giảm tổng thời gian hoàn thành thêm `14.8%`).
- **Bounded LRU + TTL Caches (`memoryCache.js`):**
  - Bộ nhớ đệm giới hạn dung lượng & TTL ngắn (10–15 phút) theo khóa `SHA-256` đầy đủ (`version + model + sourceLang + targetLang + content`) cho OCR ảnh, cấu trúc tài liệu và từng phân đoạn dịch (`0` lượt gọi Ollama khi dịch lại hoặc tiếp tục sau khi hủy).
- **Progressive NDJSON Streaming & Mobile UX (`documentController.js`, `translationController.js`, `mobile/src/`):**
  - Bổ sung hai endpoint tương thích ngược `POST /api/translations/document/stream` và `POST /api/translations/stream` (`application/x-ndjson`), giữ nguyên 100% hợp đồng JSON của `POST /api/translations/document` và `POST /api/translations` cho Website & Extension.
  - Hỗ trợ hủy thực sự (`res.on("close")` → `AbortController.abort()` ngắt ngay request Ollama đang chạy trên CPU, không lưu bản dịch dở dang vào MongoDB).
  - Cập nhật Mobile `DocumentScreen` và `ImageScreen` hiển thị tiến trình thực theo trang OCR / số đoạn đã hoàn tất và render ngay phần văn bản đã dịch theo đúng thứ tự trong khi các phần sau tiếp tục xử lý; sửa `prepareImageForOcr` giữ chiều ngang sắc nét (`maxWidth: 1650, maxHeight: 7200`) kết hợp cắt dải chồng lấp `130 px` + khử dòng trùng (`mergeOverlappingBandTexts`) cho ảnh dọc dài.

### 3. Files Changed
- **Backend (`backend/`):**
  - Mới: `backend/src/utils/memoryCache.js`, `backend/src/services/ocrService.js` (cùng `backend/src/utils/perfLogger.js` từ vòng V1).
  - Cập nhật: `backend/src/controllers/ocrController.js`, `backend/src/controllers/documentController.js`, `backend/src/controllers/translationController.js`, `backend/src/routes/documentRoutes.js`, `backend/src/routes/translationRoutes.js`, `backend/src/services/pdfStructureService.js`, `backend/src/services/documentService.js`, `backend/src/services/documentLlmService.js`, `backend/src/services/llmService.js` (và instrumentation ở `backend/src/routes/ocrRoutes.js`).
- **Mobile (`mobile/`):**
  - Cập nhật: `mobile/src/types/api.ts`, `mobile/src/utils/image-prepare.ts`, `mobile/src/services/document-api.ts`, `mobile/src/services/translation-api.ts`, `mobile/src/screens/document/index.tsx`, `mobile/src/screens/image/index.tsx`.
- **Documentation (`docs/`):**
  - Cập nhật: `docs/IMPLEMENTATION_STATUS.md`.
- **Không thay đổi:** `web/`, `extension/`, MongoDB schema (`TranslationHistory.js`), `.env`.

### 4. Benchmark Before vs After (Đo trực tiếp trên cùng máy Windows 11 CPU-only, 16 GB RAM)

#### 4.1. Thực nghiệm chọn Model & Concurrency (trên cùng tập 16 đoạn `2,453` ký tự)

| Cấu hình thử nghiệm | Trạng thái | Prefill (`promptEval`) | Decode (`tok/s`) | Time to First Result (`TTFR`) | Total Time | Peak RAM (`ollama ps`) |
|---|---|---:|---:|---:|---:|---:|
| `qwen3:4b` JSON schema (16 đoạn) | Cold | `11,415 ms` | `7.81 tok/s` | `118,248 ms` | `118,248 ms` | `3,039 MB` *(+ `2,754 MB` khi kèm model dịch = `5,793 MB`)* |
| `translategemma:4b` `[[#N]]` (16 đoạn) | Cold | `10,051 ms` | `7.91 tok/s` | `113,894 ms` | `113,894 ms` | **`2,754 MB`** (1 model thống nhất) |
| `translategemma:4b` `4` chunks × `4` đoạn (`concurrency = 1`) | Warm | `302–2,496 ms`/chunk | `8.22–8.60 tok/s` | `23,945 ms` | `98,707 ms` | **`2,754 MB`** |
| `translategemma:4b` `4` chunks × `4` đoạn (`concurrency = 2`) | Warm | **`231–315 ms`/chunk** | **`8.29–10.24 tok/s`** | **`24,016 ms`** | **`84,073 ms` (`-14.8%`)** | **`2,754 MB`** |

#### 4.2. Cold Start Before (V1) vs After (V2)

| Scenario | Size | V1 Before (Cold) | V2 After (Cold) | Cải thiện | Peak RAM V1 → V2 |
|---|---:|---:|---:|---:|---:|
| `DOC-L01` PDF 2 trang (`6` đoạn, `464` chars) | `1,700 B` | `35,213 ms` | **`29,406 ms`** (`load=7,702ms`, `8.91 tok/s`) | **`-16.5%`** | `5,793 MB` → **`2,754 MB` (`-52.5%`)** |
| `IMG-L01` Ảnh ngắn (`71` chars) | `20,935 B` | `11,970 ms` *(V0: `24,202 ms`)* | **`8,698 ms`** (`ocr=451ms`, `trans=8,247ms`) | **`-27.3%`** *(`-64.1%` vs V0)* | `2,754 MB` → **`2,754 MB`** |

#### 4.3. Document Translation Suite (`DOC-L01` .. `DOC-L12` — Warm Start)

| ID | Kịch bản | Size / Trang | Chars (`in → out`) | Chunks / Calls | V1 Before (`TTFR` / `Total`) | V2 After **`TTFR`** | V2 After **`Total`** | Tok/s | Ghi chú cải thiện |
|---|---|---:|---:|---:|---:|---:|---:|---:|---|
| `DOC-L01` | PDF text 2 trang | `1.7 KB` / `2p` | `464 → 526` | `1 / 1` | `18,660 / 18,660 ms` | **`21,953 ms`** | **`21,962 ms`** *(cache repeat: `18 ms`)* | `8.80` | Giữ 1 model duy nhất (`2,754 MB` vs `5,793 MB`). |
| `DOC-L02` | PDF text 7 trang | `7.2 KB` / `7p` | `3,472 → 3,377` | `4 / 4` | `NOT MEASURED` | **`14,918 ms`** | **`120,265 ms`** | `10.87` | Hiển thị trang đầu sau `14.9s` thay vì chờ `2 phút`. |
| `DOC-L03` | PDF text 22 trang (`110` đoạn) | `20.8 KB` / `22p` | `9,939 → 11,526` | `8 / 8` | `NOT MEASURED` *(vượt ngưỡng timeout 240s cũ)* | **`15,781 ms`** | **`304,799 ms`** | `10.73` | Khử `42` đoạn header/footer lặp (`110 → 68` unique); hiển thị phần đầu sau **`15.8s`**, hoàn tất `110/110` đoạn. |
| `DOC-L04` | PDF ~300 KB (`8` trang) | `275.2 KB` / `8p` | `4,184 → 4,460` | `5 / 5` | `193,750 / 193,750 ms` | **`17,690 ms` (`-90.9%`)** | **`150,033 ms` (`-22.6%`)** | `9.67` | Giảm **`43.7s`** tổng thời gian & thấy bản dịch sớm hơn **`2 phút 56 giây`**. |
| `DOC-L05` | PDF scan 2 trang (không text layer) | `108.5 KB` / `2p` | `402 → 450` | `1 / 1` | `FAIL 422` (`0` đoạn) | **`20,072 ms`** | **`20,083 ms`** | `9.94` | Tự động OCR `2/2` trang (`~314–392ms`/trang) + dịch đầy đủ `6` đoạn. |
| `DOC-L06` | PDF hỗn hợp text + scan (`3` trang) | `56.6 KB` / `3p` | `435 → 447` | `1 / 1` | `FAIL 422` (`0` đoạn) | **`19,288 ms`** | **`19,294 ms`** | `10.12` | Chỉ OCR đúng trang `2` (`ocrPages=1`), trích xuất trực tiếp trang `1 & 3`; xuất PDF tải về `22,807 B` (`200`). |
| `DOC-L07` | DOCX `16` đoạn (tương đương `DOC-02`) | `9.8 KB` / `16 blks` | `2,453 → 2,602` | `3 / 3` | `98,150 / 98,150 ms` *(V0: `106,885 ms`)* | **`16,642 ms` (`-83.0%`)** | **`93,099 ms` (`-5.1%`)** | `9.79` | TTFR giảm từ `98.2s` xuống **`16.6s`**; cache hit lần 2 đạt `0` calls. |
| `DOC-L08` | DOCX `26` đoạn (tương đương `DOC-08`) | `8.7 KB` / `26 blks` | `3,007 → 3,097` | `4 / 4` | `136,616 / 136,616 ms` | **`19,272 ms` (`-85.9%`)** | **`123,838 ms` (`-9.4%`)** | `10.29` | Nhanh hơn `12.8s` tổng thể, hiển thị phần đầu sau **`19.3s`**. |
| `DOC-L09` | DOCX có Heading, List, Table | `8.9 KB` / `9 blks` | `276 → 360` | `1 / 1` | `NOT MEASURED` | **`17,575 ms`** | **`17,580 ms`** | `10.17` | Bảo toàn đủ `9` khối + xuất file `.docx` giữ layout `9,035 B` (`200`). |
| `DOC-L10` | DOCX tiếng Việt có dấu (`auto->en`) | `8.8 KB` / `4 blks` | `359 → 400` | `1 / 1` | `NOT MEASURED` *(2 đoạn V1: `14,584 ms`)* | **`14,355 ms`** | **`14,360 ms`** | `10.34` | Nhận diện `vi` `0 ms`, giữ chuẩn nghĩa tiếng Việt có dấu. |
| `DOC-L11` | PDF 12 trang ít chữ (`24` đoạn ngắn) | `4.8 KB` / `12p` | `678 → 779` | `3 / 3` | `51,141 / 51,141 ms` | **`10,298 ms` (`-79.9%`)** | **`48,306 ms` (`-5.5%`)** | `10.93` | Hiển thị ngay từ giây thứ **`10.3`**. |
| `DOC-L12` | File PDF hỏng / DOCX rỗng | `20 B` / `8.5 KB` | `0 → 0` | `0 / 0` | `13 ms` (`422`) | **`N/A`** | **`4 ms` / `12 ms` (`422`)** | `N/A` | Từ chối tức thì, `0` lượt gọi Ollama. |

#### 4.4. Image Translation Suite (`IMG-L01` .. `IMG-L08` — Warm Start)

| ID | Kịch bản | Size / Kích thước | OCR Ms | Chars (`in → out`) | Chunks | V1 Before (`TTFR` / `Total`) | V2 After **`E2E TTFR`** | V2 After **`Total`** | Ghi chú |
|---|---|---:|---:|---:|---:|---:|---:|---:|---|
| `IMG-L01` | Ảnh văn bản ngắn | `20.9 KB` (`900×260`) | `113 ms` | `71 → 80` | `1` | `~3,820 / ~3,820 ms` | **`3,784 ms`** | **`3,784 ms`** | Single-pass OCR + `translategemma:4b`. |
| `IMG-L02` | Ảnh nhiều đoạn | `85.4 KB` (`1000×820`) | `535 ms` | `442 → 441` | `1` | `NOT MEASURED` | **`13,939 ms`** | **`13,939 ms`** | Giữ đúng `4` đoạn văn. |
| `IMG-L03` | Ảnh dọc rất dài (`1:4`) | `466.4 KB` (`1080×4320`) | `2,714 ms` | `2,227 → 2,366` | `4` | `98,983 / 98,983 ms` | **`14,898 ms` (`-84.9%`)** | **`74,758 ms` (`-24.5%`)** | Cắt 3 dải chồng lấp + khử trùng dòng + stream từng phần (nhanh hơn **`24.2s`** tổng và sớm hơn **`84.1s`** cho kết quả đầu). |
| `IMG-L04` | Screenshot bài viết dài | `214.3 KB` (`1080×3200`) | `1,271 ms` | `913 → 926` | `2` | `30,330 / 30,330 ms` | **`12,729 ms` (`-58.0%`)** | **`29,951 ms` (`-1.2%`)** | Cắt dải OCR + trả phần đầu sau `12.7s`. |
| `IMG-L05` | Ảnh chụp trang tài liệu dày chữ | `325.6 KB` (`1400×1980`) | `2,153 ms` | `2,098 → 1,917` | `4` | `NOT MEASURED` | **`10,334 ms`** | **`62,458 ms`** | Progressive stream `4` phân đoạn, thấy phần đầu sau **`10.3s`**. |
| `IMG-L06` | Ảnh nhiều vùng văn bản | `81.9 KB` (`1200×1300`) | `572 ms` | `334 → 397` | `1` | `NOT MEASURED` | **`13,837 ms`** | **`13,837 ms`** | Giữ đúng thứ tự 3 vùng trên → dưới. |
| `IMG-L07` | Ảnh nghiêng & tương phản thấp | `38.2 KB` (`1000×380`) | `185 ms` | `106 → 82` | `1` | `NOT MEASURED` *(tương đương `IMG-04`: `3,987 ms`)* | **`4,111 ms`** | **`4,111 ms`** | `confidence=91`, không cần gọi `qwen3`. |
| `IMG-L08` | Ảnh họa tiết chéo không có chữ | `156.6 KB` (`900×650`) | `94–1,003 ms` | `0 → 0` | `0` | `191 ms` (`400`) | **`N/A`** | **`1,003 ms` (`400`, init worker; `~94 ms` pooled)** | Chặn nhiễu hình học `confidence=46`, `0` lượt gọi Ollama. |

### 5. Quality Validation (Kiểm chứng độ đầy đủ & thứ tự)
- Kiểm tra tự động trên toàn bộ `DOC-L01..L11` xác nhận `streamedBlocks.length === finalBlocks.length`, `block.order` tăng nghiêm ngặt `0..N-1`, không có đoạn rỗng, không lặp câu ở ranh giới dải ảnh chồng lấp (`mergeOverlappingBandTexts`) và không rơi chữ ở các câu tách đoạn dài (`splitOversizedParagraph`).
- Xuất file `.docx` giữ định dạng gốc (`DOC-L09` có Heading + List + Table → `9,035` bytes `200 OK`) và xuất `.pdf` tiếng Việt có dấu từ PDF hỗn hợp text+scan (`DOC-L06` → `22,807` bytes `200 OK`) đều thành công.
- Khi client ngắt kết nối giữa chừng (`STREAM_CANCEL_AFTER_CHUNK1_OK`), kết nối và `AbortSignal` tới Ollama dừng sạch, không ghi bản ghi thiếu vào MongoDB; khi gửi lại tài liệu đã dịch (`DOC-L01_CACHE_HIT_VERIFY`), hệ thống hoàn tất trong **`18 ms`** với `ollamaCalls = 0`.

### 6. Resource Usage (RAM, CPU, Model Loading & Concurrency)
- **RAM Peak của Ollama:** Giảm từ `10,125 MB` (V0) → `5,793 MB` (V1) → **`2,754 MB` (V2)** xuyên suốt toàn bộ tác vụ dịch văn bản, dịch ảnh và dịch tài liệu thông thường nhờ hợp nhất sang `translategemma:4b` (`num_ctx=4096`), để trống hơn `13 GB` RAM cho Windows 11 và các ứng dụng khác.
- **Model Reloads:** `0` lần reload giữa các lượt dịch văn bản / ảnh / tài liệu (`loadMs = 8–16 ms` mỗi chunk).
- **Concurrency:** Cố định `BOUNDED_CONCURRENCY = 2` (1 đang giải mã trên CPU + 1 xếp sẵn trong hàng đợi Ollama để tận dụng KV prefix cache `~230–315 ms` và giữ xung nhịp `9.7–10.9 tok/s` mà không gây tranh chấp băng thông RAM).

### 7. Test Results
- **Unit & Static Checks:** **PASS** (`backend` + `extension` `node --check`, `verify_wp3_modules.mjs`, `verify_wp4_modules.mjs`, `verify_wp4_perf_units.mjs`, `verify_wp4_v2_units.mjs`, `mobile` `npx tsc --noEmit` + `npx eslint .` + `npx expo install --check`, `web` `npm run lint` + `npm run build`).
- **Live Integration, Streaming & WP3/Website Regression:** **PASS** (`DOC-L01..L12`, `IMG-L01..L08`, legacy `POST /api/translations/document`, `.docx`/`.pdf` download, stream abort, `POST /api/explanations/chat` NDJSON `85` events, `GET /api/history` `186` bản ghi).
- **Physical Device Testing (Android & iPhone qua Expo Go):** **`NOT TESTED` / `PENDING DEVICE VERIFICATION`**.

### 8. Remaining Limitations
- **Giới hạn vật lý của CPU-only inference (`~9.7–10.9 tokens/giây`):** Với tài liệu rất dài (ví dụ PDF `22` trang sinh `2,819` tokens tiếng Việt), dù người dùng đã thấy trang đầu chỉ sau **`15.8 giây`**, tổng thời gian để CPU giải mã tuần tự hết toàn bộ tài liệu vẫn cần ~`5 phút` (`304.8s`). Muốn giảm tổng thời gian xuống mức vài giây cho tài liệu chục trang sẽ cần GPU tăng tốc phần cứng.
- **Bố cục PDF phức tạp:** Tương tự phạm vi hiện tại của hệ thống, PDF nhiều cột báo chí phức tạp, công thức toán học hoặc bảng biểu kẻ ô khi xuất lại sang PDF vẫn hiển thị theo luồng đoạn văn từ trên xuống (đã có cảnh báo rõ trong `warnings`).

### 9. Acceptance Status
- **WP4 Status:** **`PENDING DEVICE VERIFICATION`** (Giữ nguyên trạng thái chờ kiểm thử thực tế trên thiết bị Android và iPhone qua Expo Go trước khi nghiệm thu chính thức).


