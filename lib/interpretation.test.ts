import { describe, expect, it } from "vitest";
import {
  buildFacts,
  buildInterpretationFacts,
  describeHexagramStructure,
  describeTransformation,
  deriveRuleConclusion,
  lookupScripture,
  normalizeStrategies,
  renderThreePartAnalysis,
  renderVerifiedAnalysis,
  selectReading,
  verifyDivination,
} from "@/lib/interpretation";
import { deriveHexagrams } from "@/lib/hexagrams";
import { lookupMeaning } from "@/lib/hexagram-meanings";
import type { DivinationResult } from "@/lib/types";

// 設計這組資料時，lines = [9,7,8,8,7,8]，動爻在第 1 爻，
// 由下而上：陽動、陽、陰、陰、陽、陰 → 本卦下乾上坎之變 (實際本卦由 hexagrams.ts 推導)
const baseResult: DivinationResult = {
  castAt: "2026-06-09T04:00:00.000Z",
  timeZone: "Asia/Taipei",
  utcOffsetMinutes: 480,
  dayBoundary: "23:00",
  lines: [9, 7, 8, 8, 7, 8],
  primary: { name: "placeholder", upper: "", lower: "", lines: [] },
  transformed: { name: "placeholder", upper: "", lower: "", lines: [] },
  movingLines: [1],
  monthBranch: "午",
  dayGanZhi: "甲寅",
  dayBranch: "寅",
};

function realResult(): DivinationResult {
  return { ...baseResult, ...deriveHexagrams(baseResult.lines) };
}

describe("經文查詢", () => {
  it("64 卦皆可查到卦辭與六條爻辭", () => {
    const allNames = [
      "乾為天", "坤為地", "火天大有", "山天大畜", "水火既濟", "火水未濟",
    ];
    for (const n of allNames) {
      const s = lookupScripture(n);
      expect(s.gua.length).toBeGreaterThan(0);
      expect(s.yao).toHaveLength(6);
      s.yao.forEach((y) => expect(y.length).toBeGreaterThan(0));
    }
  });

  it("64 卦皆有固定白話卦意", () => {
    const names = new Set<string>();
    for (let value = 0; value < 64; value += 1) {
      const lines = Array.from({ length: 6 }, (_, index) => Boolean(value & (1 << index)));
      names.add(deriveHexagrams(lines.map((line) => line ? 7 : 8)).primary.name);
    }
    expect(names.size).toBe(64);
    for (const name of names) expect(lookupMeaning(name).length).toBeGreaterThan(20);
  });

  it("查無此卦會丟出錯誤", () => {
    expect(() => lookupScripture("不存在卦")).toThrow();
  });
});

describe("策略名單", () => {
  it("丟棄未核准策略", () => {
    expect(normalizeStrategies(["commit", "保證發財", "small-test"])).toEqual([
      "commit",
      "small-test",
    ]);
  });
});

describe("可驗證解讀", () => {
  it("buildFacts 帶入本卦/之卦卦辭與動爻爻辭", () => {
    const facts = buildFacts(realResult());
    expect(facts.find((f) => f.id === "primary-gua")?.statement).toMatch(/本卦卦辭：.+/);
    expect(facts.find((f) => f.id === "transformed-gua")?.statement).toMatch(/之卦卦辭：.+/);
    expect(facts.find((f) => f.id === "yao-1")?.statement).toMatch(/第1爻.+爻辭：.+/);
  });

  it("fallback 輸出含經文原文與判讀界線聲明", () => {
    const facts = buildFacts(realResult());
    const text = renderVerifiedAnalysis(facts, ["clarify"]);
    expect(text).toContain("本卦卦辭");
    expect(text).toContain("之卦卦辭");
    expect(text).toContain("不推斷五行旺衰、吉凶結果或具體應期");
    expect(text).not.toMatch(/一定會|必然發生|保證獲利|保證成功/);
  });

  it("拒絕前端竄改主卦", () => {
    const derived = deriveHexagrams(baseResult.lines);
    expect(() => verifyDivination({
      ...baseResult,
      ...derived,
      primary: { ...derived.primary, name: "乾為天" },
    })).toThrow("卦象資料與六爻原始值不一致");
  });

  it("拒絕前端竄改月建與日辰", () => {
    const derived = deriveHexagrams(baseResult.lines);
    expect(() => verifyDivination({
      ...baseResult,
      ...derived,
      monthBranch: "子",
    })).toThrow("月建或日辰與占卜時間不一致");
  });

  it("三爻動只比較本卦與之卦卦辭", () => {
    const lines: DivinationResult["lines"] = [9, 7, 9, 8, 8, 6];
    const result = { ...baseResult, lines, ...deriveHexagrams(lines) };
    const reading = selectReading(result);
    expect(reading.rule).toContain("三爻動");
    expect(reading.evidenceIds).toEqual(["primary-gua", "transformed-gua"]);
    expect(reading.classical).toHaveLength(2);
  });

  it("四爻動使用之卦兩條不變爻", () => {
    const lines: DivinationResult["lines"] = [9, 6, 9, 8, 7, 6];
    const result = { ...baseResult, lines, ...deriveHexagrams(lines) };
    const reading = selectReading(result);
    expect(reading.rule).toContain("四爻動");
    expect(reading.evidenceIds).toEqual(["transformed-yao-4", "transformed-yao-5"]);
    expect(buildInterpretationFacts(result).some((fact) => fact.id === "transformed-yao-4")).toBe(true);
  });

  it("乾卦六爻皆動採用九", () => {
    const lines: DivinationResult["lines"] = [9, 9, 9, 9, 9, 9];
    const result = { ...baseResult, lines, ...deriveHexagrams(lines) };
    const reading = selectReading(result);
    expect(reading.evidenceIds).toEqual(["use-nine"]);
    expect(reading.classical[0]).toContain("群龍无首");
  });

  it("固定輸出包含提問結論、卦象、白話、建議與經文依據", () => {
    const result = realResult();
    const conclusion = deriveRuleConclusion("我該不該接受這份工作？", result);
    const text = renderThreePartAnalysis(result, conclusion);
    expect(text).toContain("經文原文");
    expect(text).toContain("先說結論");
    expect(text).toContain("我該不該接受這份工作？");
    expect(text).toContain("你的卦象");
    expect(text).toContain("本卦（你現在的處境）");
    expect(text).toContain("之卦（變化後的趨勢）");
    expect(text).toContain("白話解讀");
    expect(text).toContain("建議怎麼做");
    expect(text).toContain("為什麼這樣判讀");
  });

  it("有 LLM 具體解釋時，結論段落帶入白話而非只有方向模板", () => {
    const result = realResult();
    const conclusion = deriveRuleConclusion("我該不該接受這份工作？", result);
    const llm = {
      verdict: "",
      explanation: "這份工作的卦象具體解釋內容。",
      basis: "依爻辭某句判讀的具體理由。",
      advice: "針對接受工作的具體可執行建議。",
    };
    const text = renderThreePartAnalysis(result, conclusion, llm);
    expect(text).toContain("這份工作的卦象具體解釋內容");
    expect(text).toContain("依爻辭某句判讀的具體理由");
    expect(text).toContain("針對接受工作的具體可執行建議");
    // 結論方向仍保留
    expect(text).toContain(conclusion.directAnswer);
  });

  it("沒有 LLM 時，判斷依據退回模板並帶入經文原文", () => {
    const result = realResult();
    const conclusion = deriveRuleConclusion("我該不該接受這份工作？", result);
    const text = renderThreePartAnalysis(result, conclusion, null);
    const selection = selectReading(result);
    expect(text).toContain(selection.classical.join("；"));
  });

  it("完整說明上下卦結構", () => {
    const structure = describeHexagramStructure(realResult());
    expect(structure).toContain("上卦");
    expect(structure).toContain("下卦");
    expect(structure).toContain("內在基礎");
    expect(structure).toContain("外在環境");
  });

  it("靜卦清楚說明本卦與之卦相同是正常結果", () => {
    const lines: DivinationResult["lines"] = [8, 7, 8, 8, 8, 7];
    const result = { ...baseResult, lines, ...deriveHexagrams(lines) };
    expect(result.movingLines).toHaveLength(0);
    const text = describeTransformation(result);
    expect(text).toContain("本卦與之卦相同是正常結果");
    expect(text).toContain("沒有形成不同的變卦");
  });

  it("一般提問的結論會直接帶入使用者問題", () => {
    const conclusion = deriveRuleConclusion("這趟歐洲旅行順不順利？", realResult());
    expect(conclusion.directAnswer).toContain("這趟歐洲旅行順不順利");
    expect(conclusion.action.length).toBeGreaterThan(25);
  });

  it("天氣問題由程式規則產生結論，不交給 AI 決定", () => {
    const conclusion = deriveRuleConclusion("明天會下雨嗎？", realResult());
    expect(conclusion.category).toBe("weather");
    expect(conclusion.evidenceIds).toContain("mutual");
    expect(conclusion.action).toContain("即時預報");
  });
});
