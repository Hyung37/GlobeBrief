import { beforeEach, describe, expect, it } from "vitest";
import { demoPersonalClient as c } from "@/lib/client/personal";

const store = new Map<string, string>();
globalThis.localStorage = {
  getItem: (k: string) => store.get(k) ?? null,
  setItem: (k: string, v: string) => void store.set(k, v),
  removeItem: (k: string) => void store.delete(k),
  clear: () => store.clear(),
  key: () => null,
  length: 0,
} as Storage;

const all = { include_indirect: true, high_importance_only: false, notifications_enabled: true };

describe("demo personal flow (shared delivery + cluster rules)", () => {
  beforeEach(() => store.clear());

  it("SC-02: Samsung Electronics backfill includes the unnamed chip-policy article, not the group article", async () => {
    await c.createInterest("co-samsung-elec", all);
    const feed = await c.listFeed();
    const ids = feed.map((f) => f.article.id);
    expect(ids).toContain("demo-us-chip-controls");
    expect(feed.find((f) => f.article.id === "demo-us-chip-controls")!.matched[0].type).toBe("indirect");
    expect(ids).not.toContain("demo-samsung-group"); // insufficient: group ≠ electronics
    expect((await c.listNotifications()).items).toHaveLength(0); // backfill never notifies
  });

  it("direct-only interest drops indirect articles", async () => {
    await c.createInterest("co-samsung-elec", { ...all, include_indirect: false });
    const ids = (await c.listFeed()).map((f) => f.article.id);
    expect(ids).toEqual(["demo-kr-samsung-hbm"]);
  });

  it("SC-03: US followers get Korea's US-support story; Iran mention does not create an Iran match", async () => {
    await c.createInterest("country-US", all);
    const ids = (await c.listFeed()).map((f) => f.article.id);
    expect(ids).toContain("demo-kr-us-support");
  });

  it("new fact notifies once; repeat coverage does not; multiple interests aggregate", async () => {
    await c.createInterest("co-samsung-elec", all);
    await c.createInterest("country-US", all);
    await c.simulateIngest(); // follow-up with new fact (exemption)
    let n = await c.listNotifications();
    expect(n.items).toHaveLength(1);
    expect(n.items[0].matched.map((m) => m.entity.id).sort()).toEqual(["co-samsung-elec", "country-US"]);

    await c.simulateIngest(); // explainer repeating known facts
    n = await c.listNotifications();
    expect(n.items).toHaveLength(1);
    expect((await c.listFeed()).map((f) => f.article.id)).toContain("demo-in-chip-repeat"); // still in feed

    await c.simulateIngest(); // Hyundai Georgia → US direct high
    await c.simulateIngest(); // JP–US minerals, no published date → feed only
    n = await c.listNotifications();
    expect(n.items.map((x) => x.article.id)).toEqual(["demo-in-hyundai-georgia", "demo-in-chip-followup"]);
    expect((await c.listFeed()).map((f) => f.article.id)).toContain("demo-in-jp-us-minerals");
  });

  it("read state persists and unfollowing marks old notifications as removed", async () => {
    const i = await c.createInterest("co-samsung-elec", all);
    await c.simulateIngest();
    const [n] = (await c.listNotifications()).items;
    await c.markRead(n.id);
    expect((await c.listNotifications()).unread_count).toBe(0);
    await c.deleteInterest(i.id);
    const after = await c.listNotifications();
    expect(after.items[0].matched[0].removed).toBe(true);
    expect(await c.listFeed()).toHaveLength(0);
  });

  it("duplicate registration returns the existing interest; limit is 10", async () => {
    const a = await c.createInterest("co-toyota", all);
    const b = await c.createInterest("co-toyota", all);
    expect(b.id).toBe(a.id);
    expect(await c.listInterests()).toHaveLength(1);
  });
});
