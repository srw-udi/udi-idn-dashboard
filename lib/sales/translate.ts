// lib/sales/translate.ts — translates a Sales tab name a member typed into the
// other dashboard languages (English, Indonesian, Korean), for an admin to apply.
// Claude API (official SDK), structured output so the reply is always {en, id, ko}.
// Needs ANTHROPIC_API_KEY on the server; without it the button says so.
import Anthropic from "@anthropic-ai/sdk";
import { betaZodOutputFormat } from "@anthropic-ai/sdk/helpers/beta/zod";
import { z } from "zod";
import type { TabLang } from "./tabs";

export const canTranslate = () => !!process.env.ANTHROPIC_API_KEY;

const Names = z.object({ en: z.string(), id: z.string(), ko: z.string() });
const LANG_NAME: Record<TabLang, string> = { en: "English", id: "Indonesian", ko: "Korean" };

/**
 * The tab name in all three languages. `context` is the tab's built-in name in
 * each language, so the translation keeps the dashboard's wording and length.
 */
export async function translateTabName(name: string, from: TabLang, context: Record<TabLang, string>): Promise<Record<TabLang, string>> {
  const client = new Anthropic();
  const response = await client.beta.messages.parse({
    model: "claude-opus-5-5",
    max_tokens: 1024,
    // a declined request is retried on a fallback model chosen by the API
    betas: ["server-side-fallback-2026-07-01"],
    fallbacks: "default",
    output_config: { effort: "low", format: betaZodOutputFormat(Names) },
    system:
      "You translate short navigation tab labels for an internal sales dashboard used by a team in Indonesia and their head office in Korea. " +
      "Keep each label as short as the original (at most 40 characters), in the register a dashboard tab uses. " +
      "Keep product names, codes and abbreviations (such as MQL, SQL, HQ, RFP) as they are. Return the label in English, Indonesian and Korean.",
    messages: [{
      role: "user",
      content:
        `The label was written in ${LANG_NAME[from]}: "${name}".\n` +
        `For reference, the tab's original label in each language is: English "${context.en}", Indonesian "${context.id}", Korean "${context.ko}".\n` +
        `Return the new label in all three languages; keep the ${LANG_NAME[from]} one exactly as written.`,
    }],
  });
  if (response.stop_reason === "refusal" || !response.parsed_output) throw new Error(`translation not returned (${response.stop_reason})`);
  return response.parsed_output;
}
