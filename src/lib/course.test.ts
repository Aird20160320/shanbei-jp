import { describe, expect, it } from 'vitest';
import { courses, currentCourse, extensions, jlptLevels, jlptOf, jlptSpan, lessonsOf, nextLesson, steps, textbook } from './course';
import { freshState, reducer } from './reducer';
import { sanitize } from './storage';

describe('日语课程内容', () => {
  it('大家的日语按第2版课号分成初级Ⅰ和初级Ⅱ', () => {
    expect(textbook.map((course) => course.level)).toEqual(['初级Ⅰ', '初级Ⅱ']);
    const lessons = textbook.flatMap(lessonsOf);
    expect(lessons).toHaveLength(50);
    lessons.forEach((lesson, index) => {
      expect(lesson.id).toBe(`m2-${String(index + 1).padStart(2, '0')}`);
      expect(lesson.words).toHaveLength(6);
    });
    for (const course of textbook) {
      expect(course.units).toHaveLength(5);
      for (const unit of course.units) expect(unit.lessons).toHaveLength(5);
    }
  });

  it('拓展练习保持四级，每级三个单元、每单元四课', () => {
    expect(extensions.map((course) => course.level)).toEqual(['A1', 'A2', 'B1', 'B2']);
    for (const course of extensions) {
      expect(course.units).toHaveLength(3);
      for (const unit of course.units) expect(unit.lessons).toHaveLength(4);
      lessonsOf(course).forEach((lesson, index) => {
        expect(lesson.id).toBe(`${course.level.toLowerCase()}-${String(index + 1).padStart(2, '0')}`);
        expect(lesson.words).toHaveLength(3);
      });
    }
  });

  it('按每课语法标记 N5 到 N2', () => {
    const all = courses.flatMap(lessonsOf);
    expect(new Set(all.map(jlptOf))).toEqual(new Set(jlptLevels));
    expect(all.every((lesson) => jlptLevels.includes(jlptOf(lesson)))).toBe(true);
    expect(jlptOf(all.find((lesson) => lesson.id === 'm2-01')!)).toBe('N5');
    expect(jlptOf(all.find((lesson) => lesson.id === 'm2-17')!)).toBe('N5');
    expect(jlptOf(all.find((lesson) => lesson.id === 'm2-18')!)).toBe('N4');
    expect(jlptOf(all.find((lesson) => lesson.id === 'm2-45')!)).toBe('N3');
    expect(jlptOf(all.find((lesson) => lesson.id === 'm2-50')!)).toBe('N4');
    expect(jlptOf(all.find((lesson) => lesson.id === 'a2-01')!)).toBe('N5');
    expect(jlptOf(all.find((lesson) => lesson.id === 'a2-05')!)).toBe('N4');
    expect(jlptOf(all.find((lesson) => lesson.id === 'b1-04')!)).toBe('N3');
    expect(jlptOf(all.find((lesson) => lesson.id === 'b1-06')!)).toBe('N4');
    expect(jlptOf(all.find((lesson) => lesson.id === 'b2-05')!)).toBe('N2');
    expect(jlptOf(all.find((lesson) => lesson.id === 'b2-07')!)).toBe('N3');
    expect(jlptSpan(lessonsOf(textbook[0]))).toBe('N5–N4');
    expect(jlptSpan(lessonsOf(textbook[1]))).toBe('N4–N3');
    expect(jlptSpan(lessonsOf(extensions[0]))).toBe('N5');
    expect(jlptSpan(lessonsOf(extensions[1]))).toBe('N5–N4');
    expect(jlptSpan(lessonsOf(extensions[2]))).toBe('N4–N3');
    expect(jlptSpan(lessonsOf(extensions[3]))).toBe('N3–N2');
  });

  it.each(courses.flatMap(lessonsOf))('$id 有完整对话、唯一的配对及选项、假名和参考表达', (lesson) => {
    expect(lesson.dialogue).toHaveLength(4);
    expect(lesson.words.length).toBeGreaterThanOrEqual(3);
    expect(new Set(lesson.words.map(([jp]) => jp)).size).toBe(lesson.words.length);
    expect(new Set(lesson.words.map(([, , zh]) => zh)).size).toBe(lesson.words.length);
    for (const phrase of [...lesson.dialogue, ...lesson.words, lesson.example, lesson.model]) {
      expect(phrase.every((text) => text.trim().length > 0)).toBe(true);
      expect(phrase[1]).not.toMatch(/\p{Script=Han}/u);
    }
    expect(lesson.questions).toHaveLength(2);
    for (const question of lesson.questions) {
      expect(new Set(question.options.map((text) => text.trim())).size).toBe(3);
      expect(question.why.trim()).not.toBe('');
      // 选项会随机排序，解析不能依赖原始顺序。
      expect(question.why).not.toMatch(/第[一二三123][项句]|末项/);
    }
    expect(lesson.model[0]).not.toBe(lesson.example[0]);
  });
});

describe('课程进度', () => {
  const advance = (lessonId: string, count: number) => ({ type: 'course-step' as const, lessonId, count });
  const firstBook = lessonsOf(textbook[0]);

  it('旧存档默认从初级Ⅰ开始，损坏的记录不能跳过课程', () => {
    const clean = sanitize({ cards: {} }).course;
    expect(currentCourse(clean).level).toBe('初级Ⅰ');
    expect(nextLesson(firstBook, clean)).toBe(firstBook[0]);
    const completedSteps = { unknown: 3, 'a1-01': -1, 'a1-02': 1.1, 'b1-03': steps.length + 2, 'b2-12': '4' };
    expect(sanitize({ course: { lastId: 'b2-12', completedSteps } }).course).toEqual(clean);
    const migrated = sanitize({ course: { lastId: 'a1-01', completedSteps: { 'a1-01': steps.length + 1 } } }).course;
    expect(migrated.completedSteps['a1-01']).toBe(steps.length);
    expect(migrated.lastId).toBe('a1-01');
    expect(nextLesson(lessonsOf(extensions[0]).slice(0, 1), migrated)).toBeUndefined();
    const state = freshState();
    expect(reducer(state, advance('unknown', 0))).toBe(state);
    expect(reducer(state, advance('a1-01', steps.length))).toBe(state);
  });

  it('选级后按步骤续学，重学不降低进度，不改变背词记录', () => {
    const base = freshState();
    let state = reducer(base, advance('b1-05', 0));
    state = reducer(state, advance('b1-05', 1));
    state = sanitize(JSON.parse(JSON.stringify(state)));
    expect(currentCourse(state.course).level).toBe('B1');
    expect(nextLesson(lessonsOf(extensions[2]), state.course)?.id).toBe('b1-05');
    expect(state.course.completedSteps['b1-05']).toBe(1);
    for (let i = 2; i <= steps.length; i++) state = reducer(state, advance('b1-05', i));
    state = reducer(state, advance('b1-06', 0));
    state = reducer(state, advance('b1-05', 0));
    expect(state.course.completedSteps['b1-05']).toBe(steps.length);
    expect(nextLesson(lessonsOf(extensions[2]), state.course)?.id).toBe('b1-06');
    expect({ ...state, course: base.course }).toEqual(base);
    expect(reducer(state, { type: 'reset', now: Date.now() }).course).toEqual(base.course);
  });

  it('最后一课完成后补齐漏课，全部完成后不重复推荐', () => {
    const completedSteps: Record<string, number> = Object.fromEntries(firstBook.map(({ id }) => [id, steps.length]));
    const progress = { completedSteps, lastId: 'm2-25' };
    expect(nextLesson(firstBook, progress)).toBeUndefined();
    completedSteps['m2-03'] = 2;
    expect(nextLesson(firstBook, progress)).toBe(firstBook[2]);
  });
});
