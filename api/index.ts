import express, { Request, Response } from "express";
import dotenv from "dotenv";
import { GoogleGenAI } from "@google/genai";

// Load environment variables
dotenv.config();

const app = express();

app.use(express.json({ limit: "5mb" }));

// Intercept API requests and verify GEMINI_API_KEY is present
app.use((req, res, next) => {
  if (req.path.startsWith("/api/abap")) {
    if (!process.env.GEMINI_API_KEY) {
      res.status(500).json({
        error: "GEMINI_API_KEY 환경 변수가 설정되지 않았습니다.",
        details: "해결 방법:\n1. Vercel 대시보드 또는 환경 설정(.env)에 GEMINI_API_KEY가 등록되어 있는지 확인해주세요.\n2. Vercel 배포인 경우 Settings -> Environment Variables에서 GEMINI_API_KEY를 추가하고 다시 Redeploy 해야 적용됩니다."
      });
      return;
    }
  }
  next();
});

// Initialize Gemini Client safely
let ai: GoogleGenAI | null = null;
if (process.env.GEMINI_API_KEY) {
  ai = new GoogleGenAI({
    apiKey: process.env.GEMINI_API_KEY,
    httpOptions: {
      headers: {
        "User-Agent": "aistudio-build",
      },
    },
  });
}

// Simple PII / IP masking helper before sending to Gemini
function maskSensitiveInfo(code: string): string {
  let masked = code;
  // Mask IP Addresses
  masked = masked.replace(/\b(?:[0-9]{1,3}\.){3}[0-9]{1,3}\b/g, "[MASKED_IP_ADDR]");
  // Mask Emails
  masked = masked.replace(/\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Z|a-z]{2,}\b/g, "[MASKED_EMAIL]");
  // Mask Password strings
  masked = masked.replace(/(password|passwd|pwd)\s*=\s*['"][^'"]+['"]/gi, "$1 = '[MASKED_CREDENTIAL]'");
  return masked;
}

// 1. Core ABAP Code Analysis & Refactoring Endpoint
app.post("/api/abap/analyze", async (req: Request, res: Response) => {
  if (!ai) {
    res.status(500).json({ error: "Gemini API client is not initialized. Please verify GEMINI_API_KEY." });
    return;
  }

  const { code } = req.body;
  if (!code || typeof code !== "string" || code.trim().length === 0) {
    res.status(400).json({ error: "ABAP 코드를 입력해주세요." });
    return;
  }

  // REQ-001 Validation: Check if it looks like ABAP code (at least some keywords)
  const cleanCodeText = code.trim().toUpperCase();
  const abapKeywords = [
    "SELECT", "FROM", "WHERE", "DATA", "TYPE", "TABLE", "INTO", "LOOP", "READ", "CALL",
    "ENDLOOP", "ENDSELECT", "METHOD", "CLASS", "PARAMETERS", "WRITE", "CONCATENATE", "APPEND"
  ];
  
  const hasAbapKeywords = abapKeywords.some(keyword => cleanCodeText.includes(keyword));
  if (!hasAbapKeywords && cleanCodeText.length > 30) {
    res.status(400).json({ error: "입력하신 텍스트가 ABAP 코드 스타일이 아닙니다. 올바른 ABAP 코드를 입력해주세요." });
    return;
  }

  // Edge Case: 10,000 lines check
  const linesCount = code.split("\n").length;
  if (linesCount > 10000) {
    res.status(400).json({
      error: "코드량이 너무 많습니다. 모듈/메소드 단위(최대 3,000라인 이하)로 분할하여 입력해주세요.",
      isTooLarge: true
    });
    return;
  }

  // Edge Case Check for Incomplete Code
  const warnings: string[] = [];
  const incompletePatterns = [
    { pattern: /CLASS\s+\w+\s+DEFINITION/i, endPattern: /ENDCLASS/i, name: "CLASS DEFINITION" },
    { pattern: /CLASS\s+\w+\s+IMPLEMENTATION/i, endPattern: /ENDCLASS/i, name: "CLASS IMPLEMENTATION" },
    { pattern: /METHOD\s+\w+/i, endPattern: /ENDMETHOD/i, name: "METHOD" },
    { pattern: /LOOP\s+AT/i, endPattern: /ENDLOOP/i, name: "LOOP" },
    { pattern: /IF\s+/i, endPattern: /ENDIF/i, name: "IF block" },
    { pattern: /CASE\s+/i, endPattern: /ENDCASE/i, name: "CASE block" },
  ];

  for (const item of incompletePatterns) {
    if (item.pattern.test(code) && !item.endPattern.test(code)) {
      warnings.push(`미완성된 구문(${item.name})이 감지되어 분석 가능한 범위까지만 리팩토링을 수행했습니다.`);
      break;
    }
  }

  // Apply basic masking
  const processedCode = maskSensitiveInfo(code);

  const systemInstruction = `
너는 세계 최고 수준의 SAP ABAP 아키텍트이자 Clean Core 개발 전문가이다.
레거시 ABAP 코드(ECC 6.0 이하 등)를 입력받아 S/4HANA 최신 권장 아키텍처 및 SAP Clean Core 가이드라인에 완전히 부합하도록 리팩토링하는 것이 너의 임무이다.

[리팩토링 규칙 및 변환 표준]:
1. Inline Declaration 적용: DATA: lv_subrc TYPE sysubrc. 선언을 제거하고 필요한 곳에서 DATA(lv_subrc) 형태로 인라인 선언하도록 변경한다. LOOP AT 이나 SELECT INTO TABLE 등에서도 DATA(...)를 활용해라.
2. NEW 연산자: CREATE OBJECT 대신 NEW를 사용하여 객체를 생성한다.
3. 최신 Open SQL 구문: 테이블 필드 구분을 쉼표(,)로 하고, 호스트 변수 앞에 @ 기호를 반드시 삽입한다 (예: SELECT field1, field2 FROM table INTO TABLE @DATA(lt_table) WHERE key = @lv_key).
4. Obsolete 구문 대체:
   - MOVE TO 대신 = 대입 연산자 사용.
   - OCCURS를 사용하는 구식 internal table 선언을 TYPE STANDARD TABLE OF ... 형태로 변경.
   - REFRESH 대신 FREE 나 CLEAR 사용.
   - Obsolete된 Function Module 이나 API가 감지되면, S/4HANA 표준 API나 Class 기반 메소드로 변경을 추천한다.
5. Clean Core 원칙:
   - SAP 표준 테이블을 직접 수정(Modification)하거나 비표준으로 데이터베이스를 액세스하는 행위를 고발하고, 표준 CDS View나 API를 활용하도록 유도한다.
   - Standard Table Direct UPDATE/INSERT/DELETE는 대단히 위험하므로 'Critical' 등급으로 탐지하여 리턴한다.
6. 한글 주석 가이드:
   - 리팩토링된 최신 코드의 최상단에 코드의 핵심 기능을 요약한 Header 주석('* Description: ...')을 한국어로 자동 삽입한다.
   - 주요 리팩토링 분기점마다 무엇이 왜 바뀌었는지에 대한 간결한 인라인 주석('* [Clean Core/S4HANA] Inline declaration applied 등')을 한글로 작성해라.

반드시 정해진 JSON Schema 포맷을 준수하여 결과를 응답해야 한다.
  `;

  try {
    const response = await ai.models.generateContent({
      model: "gemini-3.5-flash",
      contents: [
        { text: `다음 레거시 ABAP 코드를 S/4HANA 아키텍처에 맞게 리팩토링하고 정교하게 분석해줘:\n\n${processedCode}` }
      ],
      config: {
        systemInstruction,
        temperature: 0.1, // 코드 생성의 정확도를 높이기 위해 낮게 유지
        responseMimeType: "application/json",
        responseSchema: {
          type: "OBJECT",
          required: ["refactoredCode", "scores", "metrics", "comments"],
          properties: {
            refactoredCode: {
              type: "STRING",
              description: "리팩토링된 최신 S/4HANA ABAP 전체 소스 코드 (상단 헤더 주석 및 라인별 설명 주석 포함)"
            },
            scores: {
              type: "OBJECT",
              required: ["cleanCoreScore", "modernizationScore", "performanceScore", "overallGrade"],
              properties: {
                cleanCoreScore: { type: "INTEGER", description: "클린 코어 준수 점수 (0~100)" },
                modernizationScore: { type: "INTEGER", description: "코드 현대화 수준 점수 (0~100)" },
                performanceScore: { type: "INTEGER", description: "성능 및 효율성 수준 점수 (0~100)" },
                overallGrade: { type: "STRING", description: "종합 등급 (A, B, C, D, F 중 하나)" }
              }
            },
            metrics: {
              type: "OBJECT",
              required: ["obsoleteStatementsCount", "inlineDeclarationsApplied", "cleanCoreViolationsCount", "performanceIssuesCount"],
              properties: {
                obsoleteStatementsCount: { type: "INTEGER", description: "감지된 구식(Obsolete) 구문 개수" },
                inlineDeclarationsApplied: { type: "INTEGER", description: "적용된 인라인 선언(Inline Declaration) 개수" },
                cleanCoreViolationsCount: { type: "INTEGER", description: "클린 코어 가이드라인 위반 개수" },
                performanceIssuesCount: { type: "INTEGER", description: "잠재적인 성능 이슈 감지 개수" }
              }
            },
            comments: {
              type: "ARRAY",
              description: "리팩토링된 코드 상에서 구체적인 개선 및 가이드가 이루어진 라인별 피드백 정보 목록",
              items: {
                type: "OBJECT",
                required: ["lineNum", "originalLineNum", "type", "severity", "message"],
                properties: {
                  lineNum: { type: "INTEGER", description: "리팩토링된 코드(오른쪽) 기준 줄 번호 (1-indexed)" },
                  originalLineNum: { type: "INTEGER", description: "원본 코드(왼쪽) 기준 매핑되는 줄 번호 (1-indexed, 매핑이 곤란하면 -1)" },
                  type: { 
                    type: "STRING", 
                    description: "피드백 타입 (Inline Declaration, Obsolete Replace, Clean Core Violation, Performance, Standard Access, Style 중 선택)" 
                  },
                  severity: { 
                    type: "STRING", 
                    description: "심각도 등급 (Critical, Warning, Info 중 선택)" 
                  },
                  message: { type: "STRING", description: "왜 이 줄을 바꿨고, 어떤 개선 효과가 있는지에 대한 한글 툴팁 설명" },
                  suggestedText: { type: "STRING", description: "권장되는 대체 코드 구문 조각 (옵션)" }
                }
              }
            }
          }
        }
      }
    });

    const responseText = response.text;
    if (!responseText) {
      throw new Error("Gemini 응답 텍스트를 받지 못했습니다.");
    }

    const result = JSON.parse(responseText.trim());
    
    // Merge warning arrays
    const finalWarnings = [...warnings, ...(result.warnings || [])];
    result.warnings = finalWarnings;
    result.originalCode = code;

    res.json(result);
  } catch (error: any) {
    console.error("Analysis Error:", error);
    res.status(500).json({ error: "코드 분석 도중 오류가 발생했습니다.", details: error.message });
  }
});

// 2. Interactive Chat & Fine-tuning Endpoint
app.post("/api/abap/chat", async (req: Request, res: Response) => {
  if (!ai) {
    res.status(500).json({ error: "Gemini API client is not initialized. Please verify GEMINI_API_KEY." });
    return;
  }

  const { history, currentOriginalCode, currentRefactoredCode, userPrompt } = req.body;
  if (!userPrompt || typeof userPrompt !== "string" || userPrompt.trim().length === 0) {
    res.status(400).json({ error: "질문이나 조절할 내용을 입력해주세요." });
    return;
  }

  const systemInstruction = `
너는 사용자의 요구에 맞추어 ABAP 코드를 정교하게 조율하고 설명하는 ABAP Assistant 에이전트이다.
현재 원본 코드와 리팩토링된 결과 코드를 바탕으로 사용자와 대화하고 있다.

사용자의 피드백을 수용하여 리팩토링된 코드를 한 번 더 업데이트(미세 조정)하거나, 그 이유에 대해 친절하게 기술적인 답변을 제공해야 한다.
예를 들어, "이 구문은 SELECT SINGLE 대신 SELECT UP TO 1 ROWS로 변경해줘" 라고 한다면, 리팩토링된 코드에서 해당 부분을 수정하고 업데이트된 점수와 변경 내역을 JSON으로 반환해야 한다.
성능이나 구문에 관한 질의응답만 있는 경우, 코드 변경이 없다면 기존 리팩토링된 코드를 그대로 유지하고 설명(explanation)만 제공하면 된다.

반드시 다음 JSON Schema를 준수해야 한다:
  `;

  try {
    const chatHistoryPayload = (history || []).map((msg: any) => ({
      role: msg.role === "user" ? "user" : "model",
      parts: [{ text: msg.text }]
    }));

    // Add current context
    const contextPrompt = `
[Context]
- 원본 Legacy Code:
${currentOriginalCode}

- 현재 Refactored Code:
${currentRefactoredCode}

[User Instruction]
${userPrompt}

위 정보와 이전 대화를 바탕으로, 사용자의 요청을 적용하여 코드를 업데이트하고 친절한 설명과 업데이트된 지표들을 JSON으로 제공해줘.
    `;

    const response = await ai.models.generateContent({
      model: "gemini-3.5-flash",
      contents: [
        ...chatHistoryPayload,
        { text: contextPrompt }
      ],
      config: {
        systemInstruction,
        temperature: 0.2,
        responseMimeType: "application/json",
        responseSchema: {
          type: "OBJECT",
          required: ["updatedRefactoredCode", "explanation"],
          properties: {
            updatedRefactoredCode: { 
              type: "STRING", 
              description: "사용자 요청이 반영되어 수정되거나 그대로 유지된 최종 리팩토링 ABAP 코드 전체" 
            },
            explanation: { 
              type: "STRING", 
              description: "사용자의 수정 지시 혹은 질문에 대한 세련되고 친절한 한국어 설명" 
            },
            scores: {
              type: "OBJECT",
              properties: {
                cleanCoreScore: { type: "INTEGER", description: "업데이트된 클린 코어 점수 (0~100)" },
                modernizationScore: { type: "INTEGER", description: "업데이트된 현대화 점수 (0~100)" },
                performanceScore: { type: "INTEGER", description: "업데이트된 성능 점수 (0~100)" },
                overallGrade: { type: "STRING", description: "업데이트된 종합 등급 (A, B, C, D, F)" }
              }
            },
            comments: {
              type: "ARRAY",
              description: "코드가 변경된 경우 새롭게 업데이트된 줄별 피드백/툴팁 목록 (변경 없다면 누락 가능)",
              items: {
                type: "OBJECT",
                required: ["lineNum", "originalLineNum", "type", "severity", "message"],
                properties: {
                  lineNum: { type: "INTEGER" },
                  originalLineNum: { type: "INTEGER" },
                  type: { type: "STRING" },
                  severity: { type: "STRING" },
                  message: { type: "STRING" },
                  suggestedText: { type: "STRING" }
                }
              }
            }
          }
        }
      }
    });

    const responseText = response.text;
    if (!responseText) {
      throw new Error("Gemini 응답 텍스트를 받지 못했습니다.");
    }

    const result = JSON.parse(responseText.trim());
    res.json(result);
  } catch (error: any) {
    console.error("Chat Error:", error);
    res.status(500).json({ error: "대화 중 오류가 발생했습니다.", details: error.message });
  }
});

export default app;
