declare module "nerdamer" {
  interface NerdamerExpression {
    toString(): string;
    toTeX(): string;
    evaluate(): NerdamerExpression;
    toDecimal(): string;
    subst(variable: string, value: string): NerdamerExpression;
  }
  interface Nerdamer {
    (expression: string): NerdamerExpression;
    solve(equation: string, variable: string): NerdamerExpression;
    convertFromLaTeX(latex: string): NerdamerExpression;
  }
  const nerdamer: Nerdamer;
  export default nerdamer;
}
