"use client";

import { useEffect, useRef, useState } from "react";
import katex from "katex";
import type { Solution } from "@/lib/types";

interface HistoryItem {
  id: string;
  problem: string;
  solution: Solution;
  at: number;
}

const EXAMPLES = [
  "integrate x^2 * sin(x) dx",
  "lim x->0 sin(x)/x",
  "solve 2x^2 - 5x + 3 = 0",
  "derivative of sin(x^2)",
  "انتگرال x^3 + 2x",
  "factor x^2 - 5x + 6",
];

const SYMBOLS = ["∫", "√", "π", "∞", "lim", "sin", "cos", "ln", "^2", "^", "(", ")", "/", "->", "dx"];

function Tex({ latex, display = false }: { latex: string; display?: boolean }) {
  const html = katex.renderToString(latex, { displayMode: display, throwOnError: false });
  return (
    <span
      dir="ltr"
      className={display ? "block text-center" : "inline-block"}
      dangerouslySetInnerHTML={{ __html: html }}
    />
  );
}

/** Renders Persian prose with inline $...$ math. */
function RichText({ text }: { text: string }) {
  const parts = text.split(/(\$[^$]+\$)/g);
  return (
    <>
      {parts.map((part, i) =>
        part.startsWith("$") && part.endsWith("$") ? (
          <Tex key={i} latex={part.slice(1, -1)} />
        ) : (
          <span key={i}>{part}</span>
        ),
      )}
    </>
  );
}

export default function Home() {
  const [problem, setProblem] = useState("");
  const [solution, setSolution] = useState<Solution | null>(null);
  const [history, setHistory] = useState<HistoryItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [dark, setDark] = useState(false);
  const [copied, setCopied] = useState(false);
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    const savedTheme = localStorage.getItem("theme");
    const prefersDark = window.matchMedia("(prefers-color-scheme: dark)").matches;
    const isDark = savedTheme ? savedTheme === "dark" : prefersDark;
    setDark(isDark);
    document.documentElement.classList.toggle("dark", isDark);
    try {
      setHistory(JSON.parse(localStorage.getItem("math-history") ?? "[]"));
    } catch {
      setHistory([]);
    }
  }, []);

  function toggleTheme() {
    const next = !dark;
    setDark(next);
    document.documentElement.classList.toggle("dark", next);
    localStorage.setItem("theme", next ? "dark" : "light");
  }

  function saveHistory(items: HistoryItem[]) {
    setHistory(items);
    localStorage.setItem("math-history", JSON.stringify(items.slice(0, 50)));
  }

  async function solve(text: string) {
    const trimmed = text.trim();
    if (!trimmed || loading) return;
    setLoading(true);
    setError("");
    try {
      const res = await fetch("/api/solve", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ problem: trimmed }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? "حل مسئله ممکن نشد.");
      setSolution(data as Solution);
      saveHistory([
        { id: crypto.randomUUID(), problem: trimmed, solution: data, at: Date.now() },
        ...history.filter((h) => h.problem !== trimmed),
      ]);
    } catch (err) {
      setError(err instanceof Error ? err.message : "خطایی پیش آمد.");
    } finally {
      setLoading(false);
    }
  }

  function insertSymbol(symbol: string) {
    const el = textareaRef.current;
    if (!el) return;
    const { selectionStart, selectionEnd } = el;
    const next = problem.slice(0, selectionStart) + symbol + problem.slice(selectionEnd);
    setProblem(next);
    requestAnimationFrame(() => {
      el.focus();
      el.setSelectionRange(selectionStart + symbol.length, selectionStart + symbol.length);
    });
  }

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 dark:bg-slate-950 dark:text-slate-100">
      <header className="mx-auto flex max-w-6xl items-center justify-between px-4 py-5">
        <div>
          <h1 className="text-2xl font-bold">حل‌کننده ریاضی و حسابان</h1>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
            مسئله را فارسی، انگلیسی یا با LaTeX بنویس؛ راه‌حل کامل گام‌به‌گام را بگیر.
          </p>
        </div>
        <button
          onClick={toggleTheme}
          className="rounded-full border border-slate-300 px-4 py-2 text-sm dark:border-slate-700"
          aria-label="تغییر حالت روشن و تیره"
        >
          {dark ? "☀️ روشن" : "🌙 تیره"}
        </button>
      </header>

      <main className="mx-auto grid max-w-6xl gap-6 px-4 pb-16 lg:grid-cols-[1fr_300px]">
        <section>
          <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm dark:border-slate-800 dark:bg-slate-900">
            <div className="mb-3 flex flex-wrap gap-1.5" dir="ltr">
              {SYMBOLS.map((s) => (
                <button
                  key={s}
                  onClick={() => insertSymbol(s)}
                  className="rounded-md bg-slate-100 px-2.5 py-1 text-sm hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700"
                >
                  {s}
                </button>
              ))}
            </div>
            <textarea
              ref={textareaRef}
              value={problem}
              onChange={(e) => setProblem(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) solve(problem);
              }}
              rows={4}
              dir="auto"
              placeholder={"مثلاً: integrate x^2 * sin(x) dx\nیا: lim x->0 (sin(x)/x)\nیا: مشتق sin(x^2)"}
              className="w-full resize-y rounded-xl border border-slate-200 bg-slate-50 p-4 text-lg outline-none focus:border-indigo-400 dark:border-slate-700 dark:bg-slate-950"
            />
            <div className="mt-3 flex flex-wrap items-center gap-2">
              <button
                onClick={() => solve(problem)}
                disabled={loading || !problem.trim()}
                className="rounded-xl bg-indigo-600 px-6 py-2.5 font-semibold text-white disabled:opacity-50"
              >
                {loading ? "در حال حل…" : "حل کن"}
              </button>
              <span className="text-xs text-slate-400">Ctrl + Enter</span>
            </div>
            <div className="mt-4 flex flex-wrap gap-2">
              {EXAMPLES.map((ex) => (
                <button
                  key={ex}
                  dir="auto"
                  onClick={() => { setProblem(ex); solve(ex); }}
                  className="rounded-full border border-slate-200 px-3 py-1 text-sm text-slate-600 hover:border-indigo-300 dark:border-slate-700 dark:text-slate-300"
                >
                  {ex}
                </button>
              ))}
            </div>
          </div>

          {error && (
            <div className="mt-4 rounded-xl border border-red-200 bg-red-50 p-4 text-red-800 dark:border-red-900 dark:bg-red-950 dark:text-red-200">
              {error}
            </div>
          )}

          {solution && (
            <article className="mt-6 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900">
              <h2 className="text-xl font-bold">{solution.title}</h2>
              <p dir="auto" className="mt-1 text-slate-500 dark:text-slate-400">{solution.problem}</p>

              <ol className="mt-5 space-y-5">
                {solution.steps.map((step, i) => (
                  <li key={i} className="border-r-2 border-indigo-200 pr-4 dark:border-indigo-800">
                    <h3 className="font-semibold">
                      گام {i + 1}: {step.title}
                    </h3>
                    <p className="mt-1 leading-8 text-slate-700 dark:text-slate-300">
                      <RichText text={step.body} />
                    </p>
                    {step.latex && (
                      <div className="mt-2 overflow-x-auto rounded-lg bg-slate-50 px-3 py-2 dark:bg-slate-950">
                        <Tex latex={step.latex} display />
                      </div>
                    )}
                  </li>
                ))}
              </ol>

              <div className="mt-6 rounded-xl bg-indigo-50 p-4 dark:bg-indigo-950">
                <div className="mb-1 flex items-center justify-between">
                  <span className="font-bold text-indigo-900 dark:text-indigo-100">پاسخ نهایی</span>
                  <button
                    onClick={() => {
                      navigator.clipboard.writeText(solution.finalAnswerLatex);
                      setCopied(true);
                      setTimeout(() => setCopied(false), 1500);
                    }}
                    className="text-sm text-indigo-600 dark:text-indigo-300"
                  >
                    {copied ? "کپی شد ✓" : "کپی LaTeX"}
                  </button>
                </div>
                <Tex latex={solution.finalAnswerLatex} display />
              </div>

              {solution.verification && (
                <p className="mt-4 leading-8 text-emerald-700 dark:text-emerald-300">
                  ✓ وارسی: <RichText text={solution.verification} />
                </p>
              )}
              {solution.notes?.map((note, i) => (
                <p key={i} className="mt-2 leading-8 text-slate-500 dark:text-slate-400">
                  نکته: <RichText text={note} />
                </p>
              ))}
            </article>
          )}
        </section>

        <aside className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm dark:border-slate-800 dark:bg-slate-900 lg:sticky lg:top-4 lg:self-start">
          <div className="flex items-center justify-between">
            <h2 className="font-bold">تاریخچه حل‌ها</h2>
            {history.length > 0 && (
              <button onClick={() => saveHistory([])} className="text-sm text-red-500">
                پاک کردن همه
              </button>
            )}
          </div>
          {history.length === 0 ? (
            <p className="mt-3 text-sm text-slate-400">هنوز مسئله‌ای حل نشده است.</p>
          ) : (
            <ul className="mt-3 space-y-2">
              {history.map((item) => (
                <li key={item.id} className="flex items-center gap-2">
                  <button
                    dir="auto"
                    onClick={() => { setProblem(item.problem); setSolution(item.solution); }}
                    className="min-w-0 flex-1 truncate rounded-lg bg-slate-50 px-3 py-2 text-right text-sm hover:bg-slate-100 dark:bg-slate-950 dark:hover:bg-slate-800"
                  >
                    {item.problem}
                  </button>
                  <button
                    aria-label="حذف از تاریخچه"
                    onClick={() => saveHistory(history.filter((h) => h.id !== item.id))}
                    className="text-slate-400 hover:text-red-500"
                  >
                    ✕
                  </button>
                </li>
              ))}
            </ul>
          )}
        </aside>
      </main>
    </div>
  );
}
