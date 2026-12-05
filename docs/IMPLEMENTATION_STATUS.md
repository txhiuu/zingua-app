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
