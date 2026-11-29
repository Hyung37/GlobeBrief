import { describe, expect, it } from "vitest";
import { Group, LineBasicMaterial, LineSegments, Mesh, MeshBasicMaterial, Scene } from "three";
import { CAP_OFFSET_UNITS, groundPolygons, LINE_DEPTH_BIAS } from "@/components/brief/globeGroundLayer";

// 나라 면·국경선을 땅에 붙여 그리기 (2026-11-30): 지구본 라이브러리가 나라마다 만드는 재질에 깊이 보정을 건다.

/** three-globe가 만드는 나라 객체 모양: Group(__globeObjType="polygon") > [면 Mesh, 선 LineSegments], 자료는 __data.data */
function polygonObj(feature: unknown) {
  const cap = new MeshBasicMaterial();
  const obj = Object.assign(new Group(), { __globeObjType: "polygon", __defaultCapMaterial: cap, __data: { data: feature } });
  obj.add(new Mesh(undefined, [cap]));
  obj.add(new LineSegments(undefined, new LineBasicMaterial()));
  return { obj, cap, line: (obj.children[1] as LineSegments).material as LineBasicMaterial };
}

describe("groundPolygons", () => {
  const tierOf = (f: unknown) => ((f as { tier: "country" | "selected" | "zone" }).tier);

  it("면: 층마다 깊이 보정 (나라 < 고른 나라 < 피해 범위 원 순으로 더 앞)", () => {
    const scene = new Scene();
    const a = polygonObj({ tier: "country" });
    const b = polygonObj({ tier: "selected" });
    const c = polygonObj({ tier: "zone" });
    scene.add(a.obj, b.obj, c.obj);
    groundPolygons(scene, tierOf);
    for (const p of [a, b, c]) expect(p.cap.polygonOffset).toBe(true);
    expect(a.cap.polygonOffsetUnits).toBe(CAP_OFFSET_UNITS.country);
    expect(b.cap.polygonOffsetUnits).toBeLessThan(a.cap.polygonOffsetUnits);
    expect(c.cap.polygonOffsetUnits).toBeLessThan(b.cap.polygonOffsetUnits);
  });

  it("고른 나라가 바뀌면 다시 불러 보정만 바꾼다", () => {
    const scene = new Scene();
    const feature = { tier: "country" as "country" | "selected" };
    const p = polygonObj(feature);
    scene.add(p.obj);
    groundPolygons(scene, tierOf);
    feature.tier = "selected";
    groundPolygons(scene, tierOf);
    expect(p.cap.polygonOffsetUnits).toBe(CAP_OFFSET_UNITS.selected);
  });

  it("선: 꼭짓점 셰이더에서 깊이를 당긴다 (한 번만 고치고, 모든 선이 같은 프로그램을 쓴다)", () => {
    const scene = new Scene();
    const p = polygonObj({ tier: "country" });
    scene.add(p.obj);
    groundPolygons(scene, tierOf);
    const before = p.line.onBeforeCompile;
    groundPolygons(scene, tierOf);
    expect(p.line.onBeforeCompile).toBe(before);
    const shader = { vertexShader: "void main() {\n#include <project_vertex>\n}" } as never as Parameters<LineBasicMaterial["onBeforeCompile"]>[0];
    p.line.onBeforeCompile(shader, undefined as never);
    expect(shader.vertexShader).toContain(`gl_Position.z -= ${LINE_DEPTH_BIAS.toExponential()} * gl_Position.w;`);
    expect(p.line.customProgramCacheKey()).toBe("gb-ground-line");
  });

  it("나라 객체가 아닌 것(비행기·위성 등)은 건드리지 않는다", () => {
    const scene = new Scene();
    const other = new Mesh(undefined, new MeshBasicMaterial());
    scene.add(other);
    groundPolygons(scene, tierOf);
    expect((other.material as MeshBasicMaterial).polygonOffset).toBe(false);
  });
});
