/** Divide `base` pelos percentuais (pontos-base) sem perder centavo (maiores restos), como o servidor. */
export function splitShares(base: number, shares: number[]): number[] {
  const total = shares.reduce((s, x) => s + x, 0);
  if (total <= 0) return shares.map(() => 0);
  const goal = Math.floor((base * total) / 10_000);
  const parts = shares.map((s) => Math.floor((base * s) / 10_000));
  const order = shares
    .map((s, i) => [(base * s) % 10_000, i] as const)
    .sort((a, b) => b[0] - a[0] || a[1] - b[1]);
  let rest = goal - parts.reduce((s, x) => s + x, 0);
  for (const [, i] of order) {
    if (rest <= 0) break;
    parts[i] = parts[i]! + 1;
    rest -= 1;
  }
  return parts;
}
