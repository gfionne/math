import grade1Cover from '../assets/images/grade1_math_cover_1796816306494.jpg';
import grade2Cover from '../assets/images/grade2_math_cover_1796816306608.jpg';
import grade3Cover from '../assets/images/grade3_math_cover_1796816308625.jpg';
import grade4Cover from '../assets/images/grade4_math_cover_1796816308836.jpg';
import grade5Cover from '../assets/images/grade5_math_cover_1796816307393.jpg';
import grade6Cover from '../assets/images/grade6_math_cover_1796816308421.jpg';
import literacyCover from '../assets/images/assessment_literacy_cover_1796825544255.jpg';

export const ASSESSMENT_LITERACY_COVER = literacyCover;

export const ASSESSMENT_GRADE_COVERS: Record<string, string> = {
  一年級: grade1Cover,
  二年級: grade2Cover,
  三年級: grade3Cover,
  四年級: grade4Cover,
  五年級: grade5Cover,
  六年級: grade6Cover,
  素養題: literacyCover,
};

export function getAssessmentGradeCover(grade?: string): string | undefined {
  if (!grade) return undefined;
  const g = grade.trim();
  if (ASSESSMENT_GRADE_COVERS[g]) {
    return ASSESSMENT_GRADE_COVERS[g];
  }
  if (g.includes('素養')) return literacyCover;
  if (g.includes('一') || g.includes('1')) return grade1Cover;
  if (g.includes('二') || g.includes('2')) return grade2Cover;
  if (g.includes('三') || g.includes('3')) return grade3Cover;
  if (g.includes('四') || g.includes('4')) return grade4Cover;
  if (g.includes('五') || g.includes('5')) return grade5Cover;
  if (g.includes('六') || g.includes('6')) return grade6Cover;
  return undefined;
}
