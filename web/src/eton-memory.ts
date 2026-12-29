const key = 'bookish.eton.v1';
const session = 30 * 60_000;
export function blank() {
  return {days:0, bonus:0, day:'', touched:'', read:'', last:0, spoke:false, recent:[] as string[], lastRemark:0,
    books:0, quotes:0, previousBook:'', repeat:false, pinch:false, visited:{} as Record<string,number>, returning:false};
}
export type Memory = ReturnType<typeof blank>;
export function familiarity(m: Memory) {
  const score = m.days + m.bonus;
  return score >= 30 ? 3 : score >= 10 ? 2 : score >= 3 ? 1 : 0;
}
export function visit(m: Memory, now: number, books: number, quotes: number) {
  const d = new Date(now);
  const day = d.toDateString();
  if (now - m.last >= session || now < m.last) {
    m.spoke = false;
    m.returning = !!m.last && now-m.last >= 7*86400000;
  }
  if (now - m.lastRemark >= 3*86400000) m.recent = [];
  const added = books - m.books;
  const hundred = m.books < 100 && books >= 100;
  if (m.days && (added>0 || quotes>m.quotes) && m.read !== day) {
    m.bonus += .5;
    m.read = day;
  }
  if (m.day !== day) m.days++;
  Object.assign(m,{books,quotes,day,last:now});
  const hour = d.getHours();
  if (m.spoke) return;
  if (m.days === 1 && !m.lastRemark && !m.recent.length) return 'hello';
  if (m.returning) return 'back';
  if (hundred) return 'hundred';
  if (added >= 3) return 'haul';
  if (hour<4) return 'late';
  if (hour<8) return 'morning';
  if (hour>=22) return 'night';
}
export function pet(m: Memory) {
  if (m.touched !== m.day) {
    m.touched = m.day;
    m.bonus += .5;
  }
}
export function remember(m: Memory, topic: string) {
  m.recent = [topic,...m.recent.filter(t=>t!==topic)].slice(0,3);
  m.lastRemark = m.last;
  m.spoke = true;
}
let fallback = blank();
export function loadMemory(): Memory {
  try {
    const saved = JSON.parse(localStorage.getItem(key) || 'null');
    if (saved && Array.isArray(saved.recent) && saved.visited) fallback = {...blank(),...saved};
  } catch { /* Private storage may be unavailable. */ }
  return fallback;
}
export function saveMemory(m: Memory) {
  fallback = m;
  try { localStorage.setItem(key,JSON.stringify(m)); } catch { /* Keep this visit in memory. */ }
}
