/** 以網址 # 片段切換頁面：純靜態部署也能用上一頁／下一頁與直接連結。 */
export const SANDBOX_ID = 'SANDBOX';

const TEACHER_TABS = ['levels', 'roster', 'records', 'device'] as const;
export type TeacherTab = (typeof TEACHER_TABS)[number];

export type Route = { page: 'home' } | { page: 'work'; id: string } | { page: 'teacher'; tab: TeacherTab };

export function parseRoute(hash: string): Route {
  const m = /^#\/x\/([A-Za-z0-9-]{1,24})\/?$/.exec(hash);
  if (m) return { page: 'work', id: m[1].toUpperCase() };
  if (/^#\/sandbox\/?$/i.test(hash)) return { page: 'work', id: SANDBOX_ID };
  const t = /^#\/teacher(?:\/([a-z]+))?\/?$/i.exec(hash);
  if (t) return { page: 'teacher', tab: TEACHER_TABS.find((x) => x === t[1]?.toLowerCase()) ?? 'levels' };
  return { page: 'home' };
}

export function routeHash(route: Route): string {
  if (route.page === 'home') return '#/';
  if (route.page === 'teacher') return route.tab === 'levels' ? '#/teacher' : `#/teacher/${route.tab}`;
  return route.id === SANDBOX_ID ? '#/sandbox' : `#/x/${route.id}`;
}
