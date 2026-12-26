// Shapes shared between server loaders and components (type-only, safe on the client).

export type Axis = 'seen' | 'notes' | 'study';
export type ProgressState = 'not_started' | 'in_progress' | 'done';
export type SemesterPhase = 'upcoming' | 'courses' | 'pre_blocus' | 'break' | 'exams' | 'finished';
export type PlanStatus = 'empty' | 'done' | 'past' | 'exam_today' | 'ahead' | 'on_track' | 'behind' | 'watch' | 'measuring' | 'no_pace' | 'undated';
export type PaceTrend = 'up' | 'stable' | 'down';

/** Counts are chapters; `percent` follows their weight (pages × effort). */
export type AxisProgress = { done: number; inProgress: number; total: number; doneWeight: number; totalWeight: number; percent: number | null };
export type Progress = Record<Axis, AxisProgress>;

export type Semester = {
	id: string;
	name: string;
	academicYear: string | null;
	startDate: string;
	preBlocusStartDate: string | null;
	preBlocusEndDate: string | null;
	breakDate: string;
	examStartDate: string;
	endDate: string;
	isArchived: boolean;
};

export type CoursePlan = {
	examDate: string;
	examDateIsEstimated: boolean;
	daysLeft: number;
	total: number;
	studied: number;
	remaining: number;
	remainingWeight: number;
	planIncomplete: boolean;
	revisionDays: number;
	studyDeadline: string;
	revisionTime: boolean;
	percentPerDay: number | null;
	chaptersPerDay: number | null;
	recentlyStudied: number;
	projectedFinish: string | null;
	marginDays: number | null;
	status: PlanStatus;
	notesBacklog: number;
	studyBacklog: number;
};

/** Pace over the whole semester, in weight per working day (see domain/study-plan.ts). */
export type StudyPace = { perDay: number | null; days: number; trend: PaceTrend | null; neededPerDay: number };

export type CourseSummary = {
	id: string;
	name: string;
	universityCode: string | null;
	description: string | null;
	credits: number | null;
	examDate: string | null;
	examTime: string | null;
	expectedChapterCount: number | null;
	examGrade: number | null;
	chapterCount: number;
	progress: Progress;
	plan: CoursePlan;
};

export type Chapter = {
	id: string;
	title: string;
	description: string | null;
	position: number;
	/** Null when unknown: the weight is then estimated. */
	pages: number | null;
	effort: number;
	seenStatus: ProgressState;
	seenStartedOn: string | null;
	seenCompletedOn: string | null;
	notesStatus: ProgressState;
	notesStartedOn: string | null;
	notesCompletedOn: string | null;
	studyStatus: ProgressState;
	studyStartedOn: string | null;
	studyCompletedOn: string | null;
};

/** Texts written by the local model (see services/insights.ts). */
export type SessionInsight = { title: string; body: string; /** Course id → short line. */ exams: Record<string, string> };
/** aside: an optional light remark from the model, shown under the analysis. */
export type CourseInsight = { summary: string; nextStep: string; aside?: string };
export type DayTask = {
	kind: 'study' | 'notes' | 'revise';
	courseId: string;
	courseName: string;
	chapterId: string | null;
	label: string;
	detail: string | null;
	reason: string;
	/** Null when it cannot be checked off (revision). */
	done: boolean | null;
};
export type DayPlan = { tasks: DayTask[]; byModel: boolean };
/** Null: no text to show. Pending: the page has to ask for it; the key changes with the facts. */
export type Insight<T> = { state: 'ready'; value: T } | { state: 'pending'; key: string } | null;
