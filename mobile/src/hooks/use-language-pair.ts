import * as Haptics from "expo-haptics";
import { useState } from "react";

import {
  DEFAULT_SOURCE_LANGUAGE,
  DEFAULT_TEXT_TARGET_LANGUAGE,
  type SourceLanguageCode,
  type TargetLanguageCode,
} from "@/constants/languages";

export interface UseLanguagePairOptions {
  initialSource?: SourceLanguageCode;
  initialTarget?: TargetLanguageCode;
  onChangePair?: (
    nextSource: SourceLanguageCode,
    nextTarget: TargetLanguageCode,
  ) => void;
}

export function useLanguagePair({
  initialSource = DEFAULT_SOURCE_LANGUAGE,
  initialTarget = DEFAULT_TEXT_TARGET_LANGUAGE,
  onChangePair,
}: UseLanguagePairOptions = {}) {
  const [sourceLanguage, setSourceLanguage] =
    useState<SourceLanguageCode>(initialSource);
  const [targetLanguage, setTargetLanguage] =
    useState<TargetLanguageCode>(initialTarget);
  const [pickerMode, setPickerMode] = useState<"source" | "target" | null>(null);

  function commitPair(
    nextSource: SourceLanguageCode,
    nextTarget: TargetLanguageCode,
  ) {
    setSourceLanguage(nextSource);
    setTargetLanguage(nextTarget);
    onChangePair?.(nextSource, nextTarget);
  }

  function selectSource(nextSource: SourceLanguageCode): {
    sourceLanguage: SourceLanguageCode;
    targetLanguage: TargetLanguageCode;
  } {
    let nextTarget = targetLanguage;
    if (nextSource !== "auto" && nextSource === targetLanguage) {
      nextTarget =
        sourceLanguage !== "auto"
          ? sourceLanguage
          : nextSource === "vi"
            ? "en"
            : "vi";
    }
    commitPair(nextSource, nextTarget);
    return { sourceLanguage: nextSource, targetLanguage: nextTarget };
  }

  function selectTarget(nextTarget: TargetLanguageCode): {
    sourceLanguage: SourceLanguageCode;
    targetLanguage: TargetLanguageCode;
  } {
    let nextSource = sourceLanguage;
    if (sourceLanguage !== "auto" && nextTarget === sourceLanguage) {
      nextSource = targetLanguage;
    }
    commitPair(nextSource, nextTarget);
    return { sourceLanguage: nextSource, targetLanguage: nextTarget };
  }

  function swapLanguages(): {
    sourceLanguage: SourceLanguageCode;
    targetLanguage: TargetLanguageCode;
  } | null {
    if (sourceLanguage === "auto") return null;
    Haptics.selectionAsync().catch(() => {});
    const nextSource = targetLanguage;
    const nextTarget = sourceLanguage;
    commitPair(nextSource, nextTarget);
    return { sourceLanguage: nextSource, targetLanguage: nextTarget };
  }

  return {
    sourceLanguage,
    targetLanguage,
    pickerMode,
    setPickerMode,
    selectSource,
    selectTarget,
    swapLanguages,
  };
}
