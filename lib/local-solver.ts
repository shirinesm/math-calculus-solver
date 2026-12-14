import nerdamer from "nerdamer";
import type { Solution, SolutionStep } from "./types";

/**
 * Local symbolic solver (Nerdamer) used when no OPENAI_API_KEY is configured,
 * and as a fallback if the model call fails. It computes exact symbolic
 * results for common algebra/calculus forms and explains the method.
 */

type Kind =
  | "integral"
  | "definite-integral"
  | "derivative"
  | "limit"
  | "equation"
  | "factor"
  | "expand"
  | "simplify";

const FA_DIGITS = "۰۱۲۳۴۵۶۷۸۹";
const SUPERSCRIPTS: Record<string, string> = {
  "²": "^2", "³": "^3", "⁴": "^4", "⁵": "^5", "⁶": "^6",
  "⁷": "^7", "⁸": "^8", "⁹": "^9", "⁻¹": "^-1",
};

function normalize(raw: string): string {
  let s = raw.trim().replace(/\$/g, "");
  s = s.replace(/[۰-۹]/g, (d) => String(FA_DIGITS.indexOf(d)));
  for (const [k, v] of Object.entries(SUPERSCRIPTS)) s = s.split(k).join(v);
  return s
    .replace(/[−–—]/g, "-")
    .replace(/×/g, "*")
    .replace(/÷/g, "/")
    .replace(/π/g, "pi")
    .replace(/∞/g, "Infinity")
    .replace(/\\infty/g, "Infinity")
    .replace(/\\to/g, "->")
    .replace(/→/g, "->")
    .replace(/\s+/g, " ");
}

function cleanExpression(expr: string): string {
  let s = expr.trim().replace(/[.؟?]$/, "");
  // LaTeX commands -> plain functions
  s = s
    .replace(/\\left|\\right/g, "")
    .replace(/\\cdot/g, "*")
    .replace(/\\(sin|cos|tan|ln|log|exp|arctan|arcsin|arccos|sinh|cosh|tanh)/g, "$1")
    .replace(/\\pi/g, "pi");
  if (s.includes("\\")) {
    // \frac, \sqrt etc. are handled by Nerdamer's LaTeX converter.
    try {
      s = nerdamer.convertFromLaTeX(s).toString();
    } catch {
      s = s.replace(/\\/g, "");
    }
  }
  s = s.replace(/\^\{([^{}]+)\}/g, "^($1)").replace(/[{}]/g, "");
  // Implicit multiplication: 2x, 3(x+1), x sin(x), )( 
  s = s
    .replace(/(\d)\s*([a-zA-Z(])/g, "$1*$2")
    .replace(/([a-zA-Z])\s+(sin|cos|tan|ln|log|exp|sqrt)\b/g, "$1*$2")
    .replace(/\)\s*\(/g, ")*(")
    .replace(/\)\s*([a-zA-Z])/g, ")*$1");
  return s.trim();
}

function tex(expr: string): string {
  try {
    return nerdamer(expr).toTeX();
  } catch {
    return expr;
  }
}

function compute(expr: string): string {
  const out = nerdamer(expr).toString();
  if (!out || /undefined|NaN/i.test(out)) throw new Error("no-result");
  return out;
}

function numericValue(expr: string): number | null {
  try {
    const v = Number(nerdamer(expr).evaluate().toDecimal());
    return Number.isFinite(v) ? v : null;
  } catch {
    return null;
  }
}

function valueAt(expr: string, x: number): number | null {
  return numericValue(expr.replace(/\bx\b/g, `(${x})`));
}

function integralMethod(expr: string): string {
  if (/x(\^\d+)?\s*\*\s*(sin|cos|exp)/.test(expr) || /(sin|cos|exp)\(x\)\s*\*\s*x/.test(expr))
    return "حاصل‌ضرب چندجمله‌ای در تابع مثلثاتی/نمایی است؛ روش مناسب «جزءبه‌جزء» است: هر بار توان چندجمله‌ای را یک درجه کم می‌کنیم تا به انتگرال پایه برسیم.";
  if (/1\/\(1\+x\^2\)/.test(expr.replace(/\s/g, "")))
    return "این فرم استاندارد مشتق آرک‌تانژانت است.";
  if (/sqrt\(/.test(expr))
    return "با جانشینی مناسب (جایگزینی عبارت زیر رادیکال یا جانشینی مثلثاتی) انتگرال به فرم پایه تبدیل می‌شود.";
  if (/\//.test(expr))
    return "عبارت کسری است؛ با ساده‌سازی، تقسیم چندجمله‌ای یا تجزیه به کسرهای جزئی به فرم‌های پایه می‌رسیم.";
  if (/(sin|cos|tan|ln|log|exp)\(/.test(expr))
    return "با جانشینی u برابر عبارت داخل تابع، انتگرال به فرم پایه تبدیل می‌شود (قاعده زنجیره‌ای وارونه).";
  return "از قواعد پایه انتگرال‌گیری (توان، خطی بودن و فرم‌های استاندارد) استفاده می‌کنیم.";
}

function derivativeMethod(expr: string): string {
  if (/\//.test(expr)) return "عبارت کسری است؛ قاعده خارج‌قسمت را به کار می‌بریم و صورت را ساده می‌کنیم.";
  if (/(sin|cos|tan|ln|log|exp|sqrt)\([^)]*[+\-*/^][^)]*\)/.test(expr))
    return "تابع مرکب است؛ قاعده زنجیره‌ای را به کار می‌بریم: مشتق تابع بیرونی ضربدر مشتق عبارت داخلی.";
  if (/\*/.test(expr)) return "حاصل‌ضرب دو تابع است؛ قاعده ضرب را به کار می‌بریم.";
  return "از قواعد پایه مشتق‌گیری (توان، خطی بودن و مشتق توابع استاندارد) استفاده می‌کنیم.";
}

export function solveLocally(rawProblem: string): Solution {
  const problem = rawProblem.trim();
  if (!problem || problem.length > 500 || /[;`]/.test(problem)) {
    throw new Error("صورت مسئله معتبر نیست.");
  }
  const s = normalize(problem);
  const lower = s.toLowerCase();

  let kind: Kind = "simplify";
  let expr = s;
  let limitPoint = "";
  let bounds: [string, string] | null = null;

  const definite =
    s.match(/(?:integrate|integral|انتگرال)\s+(.+?)\s+from\s+(\S+)\s+to\s+(\S+)/i) ||
    s.match(/(?:\\int|∫)_?\{?([^{}^\s]+)\}?\^\{?([^{}^\s]+)\}?\s*(.+)/);
  const limitMatch =
    s.match(/(?:lim|limit|حد)\s*_?\{?\s*x\s*->\s*([^\s}]+)\}?\s*(?:of\s+)?(.+)/i) ||
    s.match(/(.+?)\s+as\s+x\s*->\s*(\S+)/i);

  if (definite) {
    kind = "definite-integral";
    if (/from/i.test(definite[0])) {
      expr = definite[1]; bounds = [definite[2], definite[3]];
    } else {
      bounds = [definite[1], definite[2]]; expr = definite[3];
    }
  } else if (limitMatch && /(lim|limit|حد|->)/i.test(s)) {
    kind = "limit";
    if (/^(lim|limit|حد)/i.test(s.trim())) {
      limitPoint = limitMatch[1]; expr = limitMatch[2];
    } else {
      expr = limitMatch[1]; limitPoint = limitMatch[2];
    }
  } else if (/integrate|integral|انتگرال|\\int|∫/i.test(s)) {
    kind = "integral";
    expr = s.replace(/.*?(?:integrate|integral|انتگرال(?:\s+از)?|\\int|∫)\s*/i, "");
  } else if (/derivative|differentiate|مشتق|d\/dx/i.test(s)) {
    kind = "derivative";
    expr = s.replace(/.*?(?:derivative\s+of|differentiate|مشتق(?:\s+از)?|d\/dx)\s*/i, "");
  } else if (/factor|تجزیه/i.test(s)) {
    kind = "factor";
    expr = s.replace(/.*?(?:factor|تجزیه(?:\s+کن)?)\s*/i, "");
  } else if (/expand|بسط/i.test(s)) {
    kind = "expand";
    expr = s.replace(/.*?(?:expand|بسط(?:\s+بده)?)\s*/i, "");
  } else if (/solve|حل\s*کن|معادله/i.test(s) || (s.includes("=") && /x/.test(s))) {
    kind = "equation";
    expr = s.replace(/.*?(?:solve|حل\s*کن|معادله)\s*/i, "");
  } else if (/simplify|ساده/i.test(s)) {
    kind = "simplify";
    expr = s.replace(/.*?(?:simplify|ساده(?:\s+کن)?)\s*/i, "");
  }

  expr = expr.replace(/\s*d\s*x\s*$/i, "").replace(/^of\s+/i, "").trim();
  const clean = cleanExpression(expr);
  if (!clean) throw new Error("عبارت ریاضی در صورت مسئله پیدا نشد.");

  const steps: SolutionStep[] = [];
  let title = "";
  let finalAnswerLatex = "";
  let verification: string | undefined;
  const notes: string[] = [];

  try {
    if (kind === "integral" || kind === "definite-integral") {
      const antiderivative = compute(`integrate(${clean},x)`);
      title = kind === "integral" ? "انتگرال نامعین" : "انتگرال معین";
      steps.push(
        { title: "شناسایی مسئله", body: "باید پادمشتق عبارت زیر را پیدا کنیم:", latex: `\\int ${tex(clean)}\\,dx` },
        { title: "انتخاب روش", body: integralMethod(clean) },
        { title: "محاسبه پادمشتق", body: "با اعمال روش بالا و ساده‌سازی جبری:", latex: `\\int ${tex(clean)}\\,dx = ${tex(antiderivative)} + C` },
      );
      if (kind === "definite-integral" && bounds) {
        const [a, b] = bounds.map(cleanExpression);
        // F(b) - F(a) symbolically keeps exact fractions (defint is numeric).
        let value: string;
        try {
          const fb = nerdamer(antiderivative).subst("x", `(${b})`).toString();
          const fa = nerdamer(antiderivative).subst("x", `(${a})`).toString();
          value = compute(`simplify((${fb})-(${fa}))`);
        } catch {
          value = compute(`defint(${clean},x,${a},${b})`);
        }
        steps.push({
          title: "قضیه اساسی حسابان",
          body: "مقدار پادمشتق را در کران بالا منهای کران پایین قرار می‌دهیم:",
          latex: `\\int_{${tex(a)}}^{${tex(b)}} ${tex(clean)}\\,dx = ${tex(value)}`,
        });
        finalAnswerLatex = tex(value);
      } else {
        finalAnswerLatex = `${tex(antiderivative)} + C`;
        notes.push("C ثابت انتگرال‌گیری است.");
      }
      const d = compute(`diff(${antiderivative},x)`);
      const checks = [0.7, 1.3].map((p) => {
        const lhs = valueAt(d, p); const rhs = valueAt(clean, p);
        return lhs !== null && rhs !== null && Math.abs(lhs - rhs) < 1e-6;
      });
      if (checks.every(Boolean)) {
        verification = "از پاسخ مشتق گرفتیم و به عبارت اولیه برگشتیم؛ پس پادمشتق درست است.";
      }
    } else if (kind === "derivative") {
      const result = compute(`diff(${clean},x)`);
      title = "مشتق";
      steps.push(
        { title: "شناسایی مسئله", body: "مشتق عبارت زیر نسبت به x خواسته شده است:", latex: `\\frac{d}{dx}\\left(${tex(clean)}\\right)` },
        { title: "انتخاب روش", body: derivativeMethod(clean) },
        { title: "محاسبه و ساده‌سازی", body: "با اعمال قاعده و ساده‌سازی:", latex: `\\frac{d}{dx}\\left(${tex(clean)}\\right) = ${tex(result)}` },
      );
      finalAnswerLatex = tex(result);
      const p = 1.3; const h = 1e-5;
      const slope = valueAt(result, p);
      const f1 = valueAt(clean, p + h); const f0 = valueAt(clean, p - h);
      if (slope !== null && f1 !== null && f0 !== null &&
          Math.abs(slope - (f1 - f0) / (2 * h)) < 1e-3) {
        verification = "شیب عددی تابع در یک نقطه نمونه با مقدار مشتق به‌دست‌آمده برابر شد.";
      }
    } else if (kind === "limit") {
      const point = cleanExpression(limitPoint.replace(/infinity/i, "Infinity"));
      const result = compute(`limit(${clean},x,${point})`);
      title = "حد";
      const method = /sin\(x\)\/x/.test(clean.replace(/\s/g, ""))
        ? "این حد معروف سینوس است و با قضیه فشردگی (ساندویچ) ثابت می‌شود."
        : point === "Infinity"
          ? "در بی‌نهایت رفتار جمله غالب (بیشترین درجه) تعیین‌کننده است؛ صورت و مخرج را بر جمله غالب تقسیم می‌کنیم."
          : "ابتدا جایگذاری مستقیم را امتحان می‌کنیم؛ اگر فرم مبهم (مثل 0/0) شد، با تجزیه/ساده‌سازی یا قاعده هوپیتال ابهام را رفع می‌کنیم.";
      steps.push(
        { title: "شناسایی مسئله", body: "حد عبارت زیر خواسته شده است:", latex: `\\lim_{x \\to ${tex(point)}} ${tex(clean)}` },
        { title: "انتخاب روش", body: method },
        { title: "محاسبه حد", body: "پس از رفع ابهام و ساده‌سازی:", latex: `\\lim_{x \\to ${tex(point)}} ${tex(clean)} = ${tex(result)}` },
      );
      finalAnswerLatex = tex(result);
      const numericPoint = Number(point);
      const numericResult = numericValue(result);
      if (Number.isFinite(numericPoint) && numericResult !== null) {
        const near = valueAt(clean, numericPoint + 1e-4);
        if (near !== null && Math.abs(near - numericResult) < 1e-2) {
          verification = "مقدار تابع در نقطه‌ای بسیار نزدیک به نقطه حد، به همین پاسخ نزدیک شد.";
        }
      }
    } else if (kind === "equation") {
      const equation = clean.includes("=") ? clean : `${clean}=0`;
      const rootsRaw = nerdamer.solve(equation, "x").toString();
      const roots = rootsRaw.replace(/[{}]/g, "").split(",").map((r) => r.trim()).filter(Boolean);
      if (!roots.length) throw new Error("no-roots");
      title = "حل معادله";
      const [lhs, rhs] = equation.split("=");
      steps.push(
        { title: "شناسایی مسئله", body: "همه مقادیر x که معادله زیر را برقرار می‌کنند می‌خواهیم:", latex: `${tex(lhs)} = ${tex(rhs ?? "0")}` },
        {
          title: "روش حل",
          body: /x\^2/.test(equation)
            ? "معادله درجه دوم است؛ با تجزیه یا فرمول کلی درجه دوم (دلتا) ریشه‌ها را پیدا می‌کنیم و هر دو جواب را نگه می‌داریم."
            : "با انتقال جمله‌ها و ساده‌سازی، x را جدا می‌کنیم؛ در هر گام دو طرف معادله را یکسان تغییر می‌دهیم تا مجموعه جواب عوض نشود.",
        },
        { title: "ریشه‌ها", body: "پس از حل و ساده‌سازی:", latex: roots.map((r) => `x = ${tex(r)}`).join(" \\quad\\text{یا}\\quad ") },
      );
      finalAnswerLatex = roots.map((r) => `x = ${tex(r)}`).join(",\\ ");
      const ok = roots.every((r) => {
        const rv = numericValue(r);
        if (rv === null) return false;
        const l = valueAt(lhs, rv); const rr = valueAt(rhs ?? "0", rv);
        return l !== null && rr !== null && Math.abs(l - rr) < 1e-6;
      });
      if (ok) verification = "هر ریشه را در معادله اولیه جایگذاری کردیم و دو طرف برابر شدند.";
    } else {
      const command = kind === "factor" ? "factor" : kind === "expand" ? "expand" : "simplify";
      const result = compute(`${command}(${clean})`);
      title = kind === "factor" ? "تجزیه" : kind === "expand" ? "بسط" : "ساده‌سازی";
      steps.push(
        { title: "عبارت اولیه", body: "از عبارت زیر شروع می‌کنیم:", latex: tex(clean) },
        {
          title: "روش",
          body: kind === "factor"
            ? "عامل مشترک و اتحادها را پیدا می‌کنیم تا عبارت به حاصل‌ضرب عامل‌های ساده‌تر تبدیل شود."
            : kind === "expand"
              ? "با توزیع ضرب روی جمع و اتحادها، پرانتزها را باز می‌کنیم و جمله‌های هم‌نوع را جمع می‌زنیم."
              : "جمله‌های هم‌نوع را ترکیب و عامل‌های مشترک صورت و مخرج را ساده می‌کنیم (با توجه به دامنه تعریف).",
        },
        { title: "نتیجه", body: "پس از ساده‌سازی:", latex: `${tex(clean)} = ${tex(result)}` },
      );
      finalAnswerLatex = tex(result);
      const p = 1.7;
      const a = valueAt(clean, p); const b = valueAt(result, p);
      if (a !== null && b !== null && Math.abs(a - b) < 1e-6) {
        verification = "مقدار عددی عبارت اولیه و نتیجه در یک نقطه نمونه برابر شد.";
      }
      if (/\//.test(clean)) notes.push("در ساده‌سازی کسری، نقاطی که مخرج اولیه را صفر می‌کنند از دامنه حذف‌اند.");
    }
  } catch {
    throw new Error(
      "این مسئله با حل‌کننده نمادین محلی حل نشد. آن را به فرم استاندارد بنویس (مثل integrate x^2*sin(x) dx یا solve 2x^2-5x+3=0) یا برای مسئله‌های تشریحی و سخت‌تر، OPENAI_API_KEY را تنظیم کن.",
    );
  }

  return { problem, title, steps, finalAnswerLatex, verification, notes, engine: "symbolic" };
}
