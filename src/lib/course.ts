import { a1 } from '../data/courses/a1';
import { a2 } from '../data/courses/a2';
import { b1 } from '../data/courses/b1';
import { b2 } from '../data/courses/b2';
import { minnaUnits } from '../data/courses/minna';
import type { Lesson, Level, Unit } from '../data/courses/types';

export const steps = ['情景对话', '读懂对话', '词句讲解', '词义配对', '换个场景'] as const;

export const jlptLevels = ['N5', 'N4', 'N3', 'N2'] as const;
export type Jlpt = (typeof jlptLevels)[number];

/** 按该课核心句型对应能力考级别，不按教材分册或欧标等级整级套用。 */
const jlptById = new Map<string, Jlpt>();
function mark(prefix: string, from: number, to: number, level: Jlpt) {
  for (let number = from; number <= to; number += 1) {
    jlptById.set(`${prefix}-${String(number).padStart(2, '0')}`, level);
  }
}
mark('m2', 1, 17, 'N5');
mark('m2', 18, 50, 'N4');
jlptById.set('m2-45', 'N3');
mark('a1', 1, 12, 'N5');
mark('a2', 1, 12, 'N4');
for (const id of ['a2-01', 'a2-03', 'a2-04', 'a2-11', 'a2-12']) jlptById.set(id, 'N5');
mark('b1', 1, 12, 'N4');
for (const id of ['b1-03', 'b1-04', 'b1-09', 'b1-12']) jlptById.set(id, 'N3');
mark('b2', 1, 12, 'N2');
for (const id of ['b2-07', 'b2-08', 'b2-12']) jlptById.set(id, 'N3');

export function jlptOf(lesson: Lesson): Jlpt {
  const level = jlptById.get(lesson.id);
  if (!level) throw new Error(`未标记 JLPT：${lesson.id}`);
  return level;
}

export function jlptSpan(lessons: Lesson[]) {
  const present = jlptLevels.filter((level) => lessons.some((lesson) => jlptOf(lesson) === level));
  return present.length === 1 ? present[0] : `${present[0]}–${present[present.length - 1]}`;
}

export type Course = { level: Level; name: string; goal: string; units: Unit[] };
export const textbook: Course[] = [
  { level: '初级Ⅰ', name: '第 1–25 课', goal: '从名词判断句出发，练习动词变形、授受和条件表达。', units: minnaUnits.slice(0, 5) },
  { level: '初级Ⅱ', name: '第 26–50 课', goal: '从说明理由到礼貌交谈，练习可能形、被动形、使役形和敬语。', units: minnaUnits.slice(5) },
];
export const extensions: Course[] = [
  { level: 'A1', name: '入门', goal: '用简单短句介绍自己、购物和描述一天。', units: a1 },
  { level: 'A2', name: '基础', goal: '安排出游、邀请朋友，处理日常小麻烦。', units: a2 },
  { level: 'B1', name: '中级', goal: '讲述经历，在合作中说明理由、提出建议。', units: b1 },
  { level: 'B2', name: '进阶', goal: '辨别论据、委婉交涉，有条理地表达立场。', units: b2 },
];
export const courses = [...textbook, ...extensions];

export type CourseProgress = {
  lastId: string | null;
  /** 每课已完成的步骤数。0 表示已打开，重学时保留最高进度。 */
  completedSteps: Record<string, number>;
};

export function lessonsOf(course: Course) {
  return course.units.flatMap((unit) => unit.lessons);
}

export function lessonNumber(lesson: Lesson) {
  return Number(lesson.id.slice(-2));
}

const lessonIds = new Set(courses.flatMap(lessonsOf).map((lesson) => lesson.id));

function validStep(value: unknown): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value >= 0 && value <= steps.length;
}

/** 去掉开口练习前，做完一课记的是 6。读档时折成现在的完成步数。 */
function storedStep(value: unknown): number | undefined {
  if (value === steps.length + 1) return steps.length;
  return validStep(value) ? value : undefined;
}

export function readCourseProgress(raw?: CourseProgress): CourseProgress {
  const completedSteps: Record<string, number> = {};
  for (const id of lessonIds) {
    const count = storedStep(raw?.completedSteps?.[id]);
    if (count !== undefined) completedSteps[id] = count;
  }
  const lastId = raw?.lastId;
  return { completedSteps, lastId: typeof lastId === 'string' && Object.hasOwn(completedSteps, lastId) ? lastId : null };
}

export function recordStep(progress: CourseProgress, id: string, count: number): CourseProgress {
  if (!lessonIds.has(id) || !validStep(count)) return progress;
  const previous = progress.completedSteps[id] ?? 0;
  if (count > previous + 1 || (progress.lastId === id && count <= previous)) return progress;
  return { lastId: id, completedSteps: { ...progress.completedSteps, [id]: Math.max(count, previous) } };
}

export function currentCourse(progress: CourseProgress, list = courses) {
  const recent = list.find((course) => lessonsOf(course).some((lesson) => lesson.id === progress.lastId));
  if (recent) return recent;
  return list.find((course) => lessonsOf(course).some(({ id }) => inProgress(progress, id))) ?? list[0];
}

function inProgress(progress: CourseProgress, id: string) {
  const count = progress.completedSteps[id];
  return count !== undefined && count < steps.length;
}

/** 优先续学上次打开的课；跳级或跳课时先往后走，最后补齐前面漏掉的课。 */
export function nextLesson(lessons: Lesson[], progress: CourseProgress) {
  const last = lessons.findIndex((lesson) => lesson.id === progress.lastId);
  const unfinished = lessons.findIndex(({ id }) => inProgress(progress, id));
  const start = last >= 0 ? last : Math.max(0, unfinished);
  return [...lessons.slice(start), ...lessons.slice(0, start)]
    .find((lesson) => progress.completedSteps[lesson.id] !== steps.length);
}
