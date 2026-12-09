import {
  AssessmentCognitiveLevel,
  AssessmentDifficulty,
  AssessmentQuestion,
} from '../types/journal';
import {GRADE_1_ASSESSMENTS} from './assessments/grade1';
import {GRADE_2_ASSESSMENTS} from './assessments/grade2';
import {GRADE_3_ASSESSMENTS} from './assessments/grade3';
import {GRADE_4_ASSESSMENTS} from './assessments/grade4';
import {GRADE_5_ASSESSMENTS} from './assessments/grade5';
import {GRADE_6_ASSESSMENTS} from './assessments/grade6';

export const ASSESSMENT_GRADES = [
  '一年級',
  '二年級',
  '三年級',
  '四年級',
  '五年級',
  '六年級',
] as const;

export const ASSESSMENT_DOMAINS = [
  '數與量',
  '空間與形狀',
  '關係',
  '資料與不確定性',
] as const;

export const ASSESSMENT_COGNITIVE_LEVELS: AssessmentCognitiveLevel[] = [
  '概念理解',
  '程序執行',
  '情境應用',
];

export const ASSESSMENT_DIFFICULTIES: AssessmentDifficulty[] = [
  '基礎',
  '中等',
  '進階',
];

export const SEED_ASSESSMENT_QUESTIONS: AssessmentQuestion[] = [
  ...GRADE_1_ASSESSMENTS,
  ...GRADE_2_ASSESSMENTS,
  ...GRADE_3_ASSESSMENTS,
  ...GRADE_4_ASSESSMENTS,
  ...GRADE_5_ASSESSMENTS,
  ...GRADE_6_ASSESSMENTS,
];
