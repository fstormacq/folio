import { examSession } from '$lib/server/domain/exam-session';
import type { Semester } from '$lib/types';
import { semesterCourses } from './overview';

/** The exam session of a semester, with the overall progress of its courses. */
export function semesterExams(semester: Semester, today: string) {
	const { courses, progress } = semesterCourses(semester, today);
	const session = examSession(courses.map((course) => ({
		id: course.id,
		name: course.name,
		credits: course.credits,
		examDate: course.examDate,
		examTime: course.examTime,
		examGrade: course.examGrade,
		studyPercent: course.plan.total ? (course.plan.studied / course.plan.total) * 100 : null,
		chaptersRemaining: course.plan.remaining,
		planStatus: course.plan.status
	})), today);
	return { session, totals: progress };
}
