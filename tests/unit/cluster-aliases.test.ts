import { describe, expect, it } from "vitest";
import { assignCluster, eventKey, type ClusterState, type EventSignature } from "@/lib/pipeline/cluster";
import { keywordMatches } from "@/lib/pipeline/aliases";
import type { Entity } from "@/lib/contracts/domain";

const base: EventSignature = {
  type: "export_control",
  actors: ["US"],
  targets: ["KR", "memory"],
  occurred_at: "2026-10-14",
  new_facts: ["Controls cover HBM"],
};

const T = "2026-10-14T00:00:00Z";

describe("assignCluster", () => {
  let n = 0;
  const newId = () => `c${++n}`;

  it("incomplete events are not clustered (notification held)", () => {
    expect(eventKey({ ...base, targets: [] })).toBeNull();
    expect(assignCluster({ ...base, actors: [] }, [], newId, T).assignment).toBeNull();
  });

  it("independent new event → own cluster, base novelty", () => {
    const { assignment, updated } = assignCluster(base, [], newId, T);
    expect(assignment).toMatchObject({ novelty_key: "base", certain: true });
    expect(updated?.event_key).toBe(eventKey(base));
  });

  it("repeat coverage with no new facts reuses the novelty key", () => {
    const first = assignCluster(base, [], newId, T).updated!;
    const repeat = assignCluster({ ...base, actors: ["us"], new_facts: ["controls cover  HBM"] }, [first], newId, T);
    expect(repeat.assignment).toEqual({ cluster_id: first.id, novelty_key: "base", certain: true, novelty_first_seen_at: T });
    expect(repeat.updated).toBeNull();
  });

  it("follow-up with a new fact mints a new novelty key in the same cluster", () => {
    const first = assignCluster(base, [], newId, T).updated!;
    const follow = assignCluster({ ...base, new_facts: ["Controls cover HBM", "Exemption for existing fabs"] }, [first], newId, T);
    expect(follow.assignment?.cluster_id).toBe(first.id);
    expect(follow.assignment?.novelty_key).toMatch(/^n-/);
  });

  it("same signature far apart in time → different cluster", () => {
    const first: ClusterState = assignCluster(base, [], newId, T).updated!;
    const later = assignCluster({ ...base, occurred_at: "2026-12-01" }, [first], newId, T);
    expect(later.assignment?.cluster_id).not.toBe(first.id);
  });
});

describe("keywordMatches (method A baseline, SC-04)", () => {
  const ents: Entity[] = [
    { id: "elec", type: "company", name: { ko: "삼성전자", en: "Samsung Electronics" }, country_code: "KR", aliases: ["Samsung Elec."], followable: true },
    { id: "group", type: "company", name: { ko: "삼성그룹", en: "Samsung Group" }, country_code: "KR", aliases: [], followable: false },
  ];

  it("maps Korean and English names to the same entity", () => {
    expect(keywordMatches("Samsung Electronics shares rose", ents)).toEqual(["elec"]);
    expect(keywordMatches("삼성전자는 발표했다", ents)).toEqual(["elec"]);
  });

  it("bare 'Samsung' does not match either entity", () => {
    expect(keywordMatches("Samsung said on Monday", ents)).toEqual([]);
  });

  it("group mention is not the electronics company", () => {
    expect(keywordMatches("Samsung Group restructures", ents)).toEqual(["group"]);
  });
});
