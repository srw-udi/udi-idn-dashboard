// lib/sales/translate.ts — translates a tab name (Sales tabs, the tab bar) typed into the
// other dashboard languages (English, Indonesian, Korean), for an admin to apply.
// Uses the dashboard's AI provider (lib/ai/chat.ts: AI_BASE_URL, AI_MODEL,
// AI_API_KEY, optional AI_FALLBACK_MODEL); without it the button says so.
// Server-only: the key never reaches the browser.
import { aiConfig, chatJson } from "@/lib/ai/chat";
import { usageRecorder } from "@/lib/ai/usage-store";
import { readTranslation, type TabLang } from "./tabs";

export const canTranslate = () => aiConfig() !== null;

const LANG_NAME: Record<TabLang, string> = { en: "English", id: "Indonesian", ko: "Korean" };

const SYSTEM =
  "You translate short navigation tab labels for an internal dashboard (sales, programs, projects) used by a team in Indonesia and their head office in Korea. " +
  "Keep each label as short as the original (at most 40 characters), in the register a dashboard tab uses. " +
  "Keep product names, codes and abbreviations (such as MQL, SQL, HQ, RFP) as they are. " +
  'Answer with one JSON object only: {"en": "...", "id": "...", "ko": "..."}.';

/**
 * The tab name in all three languages. `context` is the tab's built-in name in
 * each language, so the translation keeps the dashboard's wording and length.
 * Throws when no provider is set or the reply is unusable.
 */
export async function translateTabName(name: string, from: TabLang, context: Record<TabLang, string>): Promise<Record<TabLang, string>> {
  const cfg = aiConfig();
  if (!cfg) throw new Error("AI provider not configured (AI_BASE_URL, AI_MODEL, AI_API_KEY)");
  const user =
    `The label was written in ${LANG_NAME[from]}: "${name}".\n` +
    `For reference, the tab's original label in each language is: English "${context.en}", Indonesian "${context.id}", Korean "${context.ko}".\n` +
    `Return the new label in all three languages; keep the ${LANG_NAME[from]} one exactly as written.`;
  const usage = usageRecorder("translate");
  const { model, json } = await chatJson(cfg, SYSTEM, user, { maxTokens: 512, timeoutMs: 30_000, onAttempt: usage.onAttempt }).finally(usage.flush);
  const names = readTranslation(json, from, name);
  if (!names) throw new Error(`AI reply had no usable {en, id, ko} (${model})`);
  return names;
}
