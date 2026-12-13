// Lifetime-session milestones, shared by the server (records when a public count crosses one) and the web app.
export const MILESTONES = [10, 25, 50, 100, 250, 500, 750, 1000, 1500, 2000, 2500, 3000, 4000, 5000, 7500, 10000];

export function crossed(from: number, to: number): number[] {
  return MILESTONES.filter((m) => from < m && to >= m);
}
