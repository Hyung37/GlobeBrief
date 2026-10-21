/** Binary relevance metrics for the A/B/C comparison (PRD §11). "Positive" = direct or indirect. */
export interface Counts {
  tp: number;
  fp: number;
  fn: number;
  tn: number;
}

export function score(pairs: { gold: boolean; pred: boolean }[]) {
  const c: Counts = { tp: 0, fp: 0, fn: 0, tn: 0 };
  for (const { gold, pred } of pairs) {
    if (gold && pred) c.tp++;
    else if (!gold && pred) c.fp++;
    else if (gold && !pred) c.fn++;
    else c.tn++;
  }
  const precision = c.tp + c.fp ? c.tp / (c.tp + c.fp) : null;
  const recall = c.tp + c.fn ? c.tp / (c.tp + c.fn) : null;
  const f1 = precision != null && recall != null && precision + recall ? (2 * precision * recall) / (precision + recall) : null;
  const predicted = c.tp + c.fp;
  return { ...c, n: pairs.length, precision, recall, f1, irrelevant_alert_rate: predicted ? c.fp / predicted : null };
}
