/**
 * A/B/C relevance comparison (PRD §11, TRD §15).
 *
 *   npm run evaluate -- --dataset fixtures/evaluation.jsonl
 *
 * A: keyword/alias match.  B: analysis, direct links only.  C: analysis incl. indirect links.
 * Positive = direct|indirect with relevance high|medium. Predictions for B/C currently come from
 * the demo fixture analyses (`--predictions fixture`), so running this on the bundled synthetic
 * dataset only checks that the evaluator works. It is NOT a research result.
 */
import fs from "node:fs";
import { z } from "zod";
import { DEMO_ARTICLE_BY_ID } from "../fixtures/demo/articles";
import { ENTITIES } from "../fixtures/demo/catalog";
import { keywordMatches } from "../lib/pipeline/aliases";
import { score } from "../lib/pipeline/metrics";

const Row = z.object({
  sample_id: z.string(),
  article_id: z.string(),
  target_entity_id: z.string(),
  language: z.enum(["ko", "en"]),
  event_group: z.string(),
  split: z.enum(["dev", "test"]),
  label: z.enum(["direct", "indirect", "none", "insufficient"]),
  evidence_refs: z.array(z.string()),
  is_synthetic: z.boolean(),
});

const arg = (n: string, d?: string) => {
  const i = process.argv.indexOf(n);
  return i >= 0 ? process.argv[i + 1] : d;
};
const datasetPath = arg("--dataset", "fixtures/evaluation.jsonl")!;
const split = arg("--split", "test");
const predictions = arg("--predictions", "fixture");
if (predictions !== "fixture") throw new Error("only --predictions fixture is implemented; DB predictions are a T11 task");

const rows = fs
  .readFileSync(datasetPath, "utf8")
  .split("\n")
  .filter((l) => l.trim())
  .map((l, i) => {
    const r = Row.safeParse(JSON.parse(l));
    if (!r.success) throw new Error(`line ${i + 1}: ${r.error.issues[0].message}`);
    return r.data;
  })
  .filter((r) => r.split === split);

const positive = (t: string) => t === "direct" || t === "indirect";

type Method = "A_keyword" | "B_ai_direct" | "C_ai_direct_indirect";
const preds: Record<Method, { gold: boolean; pred: boolean; row: z.infer<typeof Row> }[]> = { A_keyword: [], B_ai_direct: [], C_ai_direct_indirect: [] };
let missing = 0;

for (const r of rows) {
  const a = DEMO_ARTICLE_BY_ID.get(r.article_id);
  if (!a?.response) {
    missing++;
    continue;
  }
  const gold = positive(r.label);
  const kw = keywordMatches(`${a.title}\n${a.text ?? ""}`, ENTITIES).includes(r.target_entity_id);
  const m = a.response.matches.find((x) => x.target_entity_id === r.target_entity_id);
  const linked = !!m && positive(m.type) && m.relevance !== "low";
  preds.A_keyword.push({ gold, pred: kw, row: r });
  preds.B_ai_direct.push({ gold, pred: linked && m!.type === "direct", row: r });
  preds.C_ai_direct_indirect.push({ gold, pred: linked, row: r });
}

const breakdown = (list: (typeof preds)[Method]) => ({
  overall: score(list),
  by_language: Object.fromEntries(["ko", "en"].map((l) => [l, score(list.filter((x) => x.row.language === l))])),
  by_gold_type: Object.fromEntries(["direct", "indirect"].map((t) => [t, score(list.filter((x) => x.row.label === t))])),
});

const report = {
  run_at: new Date().toISOString(),
  dataset: datasetPath,
  split,
  samples: rows.length,
  synthetic_samples: rows.filter((r) => r.is_synthetic).length,
  real_samples: rows.filter((r) => !r.is_synthetic).length,
  missing_articles: missing,
  predictions_source: "demo fixture analyses (model=demo-fixture, prompt=article-v1)",
  warning: rows.every((r) => r.is_synthetic) ? "All samples are synthetic: this validates the evaluator only, not model quality." : undefined,
  methods: Object.fromEntries(Object.entries(preds).map(([k, v]) => [k, breakdown(v)])),
};
console.log(JSON.stringify(report, null, 2));
