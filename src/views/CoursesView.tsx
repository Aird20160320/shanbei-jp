import { useState } from 'react';
import { LessonPlayer } from '../components/LessonPlayer';
import { syllabusUrl } from '../data/courses/minna';
import type { Lesson } from '../data/courses/types';
import { currentCourse, extensions, jlptOf, jlptSpan, lessonNumber, lessonsOf, nextLesson, steps, textbook, type Course } from '../lib/course';
import { useStore } from '../store';
import { useUi } from '../ui';
import './courses.css';

function Landscape() {
  return (
    <svg className="course-landscape" viewBox="0 0 360 112" aria-hidden="true">
      <circle cx="260" cy="48" r="31" fill="#ffba86" />
      <path fill="#87bfb0" d="M0 95 90 69 132 49 167 19 191 19 235 56 315 90 360 88V112H0Z" />
      <path fill="#f4fffa" d="m132 49 35-30h24l44 37-36-14 3 11-20-14-13 9-6-7-26 12 8-9Z" />
      <path fill="#428e7e" d="m0 72 43-12 59 24 40-8 56 17 97-32 35 5 30-18v64H0Z" />
      <path fill="#1f6458" d="M0 77q83 5 145 25 89-26 120-13l95-20v43H0Z" />
      <path fill="#124b43" d="m0 84 100 14 109 7 85-7 66-14v28H0Z" />
    </svg>
  );
}

export function CoursesView() {
  const { state: { course: progress }, dispatch } = useStore();
  const { view, go } = useUi();
  const [selected, setSelected] = useState<Course>();
  const course = selected ?? currentCourse(progress, textbook);
  const isTextbook = textbook.includes(course);
  const series = isTextbook ? textbook : extensions;
  const total = series.flatMap(lessonsOf);
  const lessons = lessonsOf(course);
  const active = lessons.find((lesson) => lesson.id === progress.lastId);
  const next = nextLesson(lessons, progress);
  const done = (lesson: Lesson) => progress.completedSteps[lesson.id] === steps.length;

  function open(lesson: Lesson) {
    setSelected(series.find((item) => lessonsOf(item).includes(lesson)));
    dispatch({ type: 'course-step', lessonId: lesson.id, count: 0 });
    go('lesson');
  }

  if (view === 'lesson' && active) {
    const following = isTextbook ? nextLesson(total, progress) : next;
    return (
      <LessonPlayer
        key={active.id}
        lesson={active}
        level={course.level}
        initialStep={done(active) ? 0 : progress.completedSteps[active.id]}
        next={following === active ? undefined : following}
        onOpen={open}
        onExit={() => go('courses')}
      />
    );
  }

  return (
    <div className="course-page">
      <header className="course-title">
        <h1>{isTextbook ? '大家的日语' : '拓展练习'}</h1>
        <span>已完成 {total.filter(done).length} / {total.length} 课</span>
      </header>
      <div className="course-series">
        <div role="group" aria-label="课程体系">
          <button type="button" aria-pressed={isTextbook} onClick={() => setSelected(currentCourse(progress, textbook))}>
            大家的日语 · 第2版
          </button>
          <button type="button" aria-pressed={!isTextbook} onClick={() => setSelected(currentCourse(progress, extensions))}>
            拓展练习
          </button>
        </div>
        {isTextbook && (
          <select
            aria-label="按教材课号跳转"
            value=""
            onChange={(event) => {
              const target = total.find(({ id }) => id === event.target.value);
              if (target) open(target);
            }}
          >
            <option value="" disabled>跳到指定课</option>
            {textbook.map((book) => (
              <optgroup key={book.level} label={book.level}>
                {lessonsOf(book).map((lesson) => (
                  <option value={lesson.id} key={lesson.id}>第 {lessonNumber(lesson)} 课 · {jlptOf(lesson)} · {lesson.title}</option>
                ))}
              </optgroup>
            ))}
          </select>
        )}
      </div>
      <div className={`course-levels${isTextbook ? ' volumes' : ''}`} role="group" aria-label="选择课程级别">
        {series.map((item) => {
          const list = lessonsOf(item);
          const count = list.filter(done).length;
          return (
            <button key={item.level} type="button" aria-pressed={course === item} onClick={() => setSelected(item)}>
              <strong>{item.level}</strong> {item.name} · {jlptSpan(list)}
              <small>{count} / {list.length}</small>
              <span className="mini-track"><span style={{ width: `${100 * count / list.length}%` }} /></span>
            </button>
          );
        })}
      </div>

      <div className="course-layout">
        <aside className="course-aside">
          <section className="course-summary">
            <Landscape />
            <div>
              <h2>{course.level} · {course.name} · {jlptSpan(lessons)}</h2>
              <p>{course.goal}</p>
              {next ? (
                <>
                  <strong>第 {lessonNumber(next)} 课 · {next.title}</strong>
                  <button className="primary" type="button" onClick={() => open(next)}>
                    {progress.completedSteps[next.id] !== undefined ? '继续学习' : '开始本课'}
                    <span aria-hidden="true"> →</span>
                  </button>
                </>
              ) : (
                <strong>{course.level} 已完成，选一课再练习吧。</strong>
              )}
            </div>
          </section>
          {isTextbook && (
            <details className="course-sources">
              <summary>教材与选词说明</summary>
              <p>课号和语法参考《大家的日语》初级第 2 版的
                <a href={syllabusUrl} target="_blank" rel="noreferrer">出版社大纲</a>。
                每课精选 6 个词，参考
                <a href="https://tanosuke.com/minnanonihongo-verb-list" target="_blank" rel="noreferrer">分课动词表</a>和
                <a href="https://okjlpt.com/en/textbooks/minna2" target="_blank" rel="noreferrer">词汇索引</a>。
                对话、中文讲解和练习为原创，适合配合教材使用。课旁的 N5–N2 按该课语法对应能力考级别。
              </p>
            </details>
          )}
        </aside>
        <div className="course-path">
          {course.units.map((unit, index) => (
            <section className="panel" key={unit.title}>
              <header>
                <span className="eyebrow">{isTextbook
                  ? `第 ${lessonNumber(unit.lessons[0])}–${lessonNumber(unit.lessons[unit.lessons.length - 1])} 课`
                  : `单元 ${index + 1}`} · {jlptSpan(unit.lessons)}</span>
                <h2>{unit.title}</h2>
                <small>{unit.lessons.filter(done).length} / {unit.lessons.length}</small>
              </header>
              {unit.lessons.map((lesson) => {
                const count = progress.completedSteps[lesson.id];
                return (
                  <button
                    key={lesson.id}
                    type="button"
                    className="course-row"
                    aria-current={next === lesson ? 'step' : undefined}
                    onClick={() => open(lesson)}
                  >
                    <span className={`course-number${done(lesson) ? ' complete' : ''}`} aria-hidden="true">
                      {done(lesson) && !isTextbook ? '✓' : lesson.id.slice(-2)}
                    </span>
                    <span>
                      <span className="sr">第 {lessonNumber(lesson)} 课</span>
                      <strong>{lesson.title}</strong>
                      <small>{lesson.goal}</small>
                      {isTextbook && <small className="course-pattern">{lesson.pattern}</small>}
                    </span>
                    <span className="pill">{jlptOf(lesson)}</span>
                    {done(lesson) ? <span className="pill ok">已完成</span> :
                      count !== undefined ? <span className="pill">{count}/{steps.length} 步</span> : null}
                    <span className="chevron" aria-hidden="true">›</span>
                  </button>
                );
              })}
            </section>
          ))}
        </div>
      </div>
    </div>
  );
}
