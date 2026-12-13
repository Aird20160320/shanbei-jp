import { minna01 } from './minna01';
import { minna11 } from './minna11';
import { minna21 } from './minna21';
import { minna31 } from './minna31';
import { minna41 } from './minna41';
import type { Unit } from './types';

// 课次参考三 A 出版社初级第 2 版大纲。五课一组和组名是本应用的导航，不是教材单元。
export const syllabusUrl = 'https://www.3anet.co.jp/np/resrcs/230000/';
const lessons = [...minna01, ...minna11, ...minna21, ...minna31, ...minna41];

const topics = [
  '人物、物品与出行',
  '日常活动与身边环境',
  '数量、比较与请求',
  '动作衔接与动词变形',
  '表达看法与条件',
  '说明情况和事前准备',
  '计划、建议与指示',
  '变化、原因与确认',
  '人际往来与场景应对',
  '判断、使役与敬语',
];

export const minnaUnits: Unit[] = topics.map((title, index) => ({
  title,
  lessons: lessons.slice(index * 5, index * 5 + 5),
}));
