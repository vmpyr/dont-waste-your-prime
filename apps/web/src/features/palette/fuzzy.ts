// Lightweight fuzzy scorer for the command palette: subsequence match with
// a consecutive-run bonus; 0 = no match, higher = better.

export function fuzzyScore(query: string, text: string): number {
  const q = query.toLowerCase().trim();
  const s = text.toLowerCase();
  if (q === '') return 1;
  if (s.includes(q)) return 100 - s.indexOf(q);

  let qi = 0;
  let prev = -1;
  let score = 0;
  for (let i = 0; i < s.length && qi < q.length; i++) {
    if (s[i] === q[qi]) {
      if (prev !== -1 && i === prev + 1) {
        score += 5; // consecutive bonus
      } else {
        score += 1;
      }
      prev = i;
      qi++;
    }
  }
  return qi === q.length ? score: 0;
}
