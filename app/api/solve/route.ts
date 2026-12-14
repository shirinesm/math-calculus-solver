import { NextResponse } from "next/server";
import { solveLocally } from "@/lib/local-solver";
import type { Solution } from "@/lib/types";

export const runtime = "nodejs";

const SYSTEM_PROMPT = `You are a rigorous math and calculus tutor. Solve the user's problem
(basic algebra to advanced university calculus) with a complete step-by-step solution in Persian.
Rules:
- Never skip a non-trivial algebraic step; name the rule/theorem used at each step
  (e.g. integration by parts, chain rule, L'Hopital, squeeze theorem).
- Verify the final answer (differentiate the antiderivative, substitute roots back,
  check the limit numerically) and report the verification.
- State domain restrictions and assumptions explicitly.
- If the problem is ambiguous or underdetermined, say so in notes and solve the most
  standard interpretation.
- Respond with ONLY a JSON object of this shape:
{"title": string,
 "steps": [{"title": string, "body": string, "latex": string}],
 "finalAnswerLatex": string,
 "verification": string,
 "notes": [string]}
- "body" is Persian prose; inline math inside body uses $...$.
- "latex" and "finalAnswerLatex" are pure LaTeX WITHOUT $ delimiters, one line each,
  short enough to fit a phone screen (break long derivations into more steps).`;

async function solveWithOpenAI(problem: string, apiKey: string): Promise<Solution> {
  const res = await fetch("https://api.openai.com/v1/chat/completions", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${apiKey}`,
    },
    body: JSON.stringify({
      model: process.env.OPENAI_MODEL || "gpt-4o",
      temperature: 0.1,
      response_format: { type: "json_object" },
      messages: [
        { role: "system", content: SYSTEM_PROMPT },
        { role: "user", content: problem },
      ],
    }),
  });
  if (!res.ok) throw new Error(`OpenAI API error: ${res.status}`);
  const data = await res.json();
  const parsed = JSON.parse(data.choices?.[0]?.message?.content ?? "{}");
  if (!Array.isArray(parsed.steps) || !parsed.finalAnswerLatex) {
    throw new Error("Malformed model response");
  }
  return {
    problem,
    title: String(parsed.title ?? "راه‌حل"),
    steps: parsed.steps.map((s: Record<string, unknown>) => ({
      title: String(s.title ?? "گام"),
      body: String(s.body ?? ""),
      latex: s.latex ? String(s.latex) : undefined,
    })),
    finalAnswerLatex: String(parsed.finalAnswerLatex),
    verification: parsed.verification ? String(parsed.verification) : undefined,
    notes: Array.isArray(parsed.notes) ? parsed.notes.map(String) : undefined,
    engine: "openai",
  };
}

export async function POST(request: Request) {
  let problem = "";
  try {
    const body = await request.json();
    problem = String(body?.problem ?? "").trim();
  } catch {
    return NextResponse.json({ error: "درخواست معتبر نیست." }, { status: 400 });
  }
  if (!problem) {
    return NextResponse.json({ error: "اول صورت مسئله را بنویس." }, { status: 400 });
  }

  const apiKey = process.env.OPENAI_API_KEY;
  if (apiKey) {
    try {
      return NextResponse.json(await solveWithOpenAI(problem, apiKey));
    } catch {
      // Fall through to the local symbolic solver.
    }
  }
  try {
    return NextResponse.json(solveLocally(problem));
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "حل مسئله ممکن نشد." },
      { status: 422 },
    );
  }
}
