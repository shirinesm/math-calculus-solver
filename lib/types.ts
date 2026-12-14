export interface SolutionStep {
  title: string;
  body: string;
  /** LaTeX without surrounding $ delimiters. */
  latex?: string;
}

export interface Solution {
  problem: string;
  title: string;
  steps: SolutionStep[];
  /** LaTeX without surrounding $ delimiters. */
  finalAnswerLatex: string;
  verification?: string;
  notes?: string[];
  engine: "openai" | "symbolic";
}
