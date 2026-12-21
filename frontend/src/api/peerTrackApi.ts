const API_URL = import.meta.env.VITE_PEERTRACK_API_URL;
const SESSION_STORAGE_KEY = "peertrack.accessToken";
const BROWSER_WRITES_ENABLED =
	import.meta.env.VITE_PEERTRACK_BROWSER_WRITES_ENABLED === "true";
let accessToken: string | null =
	typeof sessionStorage === "undefined"
		? null
		: sessionStorage.getItem(SESSION_STORAGE_KEY);

export type CategoryId =
	| "requirements-and-planning"
	| "design-and-development"
	| "final-software-project-completion"
	| "research";
export type QuestionCategoryId = CategoryId | "overall-feedback";
export type Subject =
	| "Capstone 1"
	| "Capstone 2"
	| "Software Engineering 1"
	| "Software Engineering 2";
export type PeriodStatus = "Open" | "Closed" | "Archived";

export interface GroupMember {
	studentId: string;
	name: string;
	email: string;
	subject: string;
	section: string;
	teamCode: string;
}

export interface StudentGroup {
	id: string;
	code: string;
	name: string;
	description: string;
	subject: string;
	members: GroupMember[];
}

export interface CycleQuestion {
	id: string;
	questionId: string;
	category: QuestionCategoryId;
	position: number;
	type: "RATING" | "TEXT";
	required: boolean;
	text: string;
	subject: string;
}

export interface QuestionBankEntry {
	id: string;
	category: QuestionCategoryId;
	text: string;
	type: "RATING" | "TEXT";
	position: number;
}

export interface EvaluationAnswer {
	cycleQuestionId: string;
	answer: number | string | null;
}

export interface StudentEvaluationDashboard {
	cycle: EvaluationPeriod | null;
	group: StudentGroup | null;
	evaluations: { targetId: string; status: EvaluationDraft["status"] }[];
}

export interface EvaluationDraft {
	id?: string;
	cycleId: string;
	targetId: string;
	status: "NOT_STARTED" | "DRAFT" | "SUBMITTED";
	answers: EvaluationAnswer[];
	submittedAt?: string | null;
}

export interface CycleResults {
	cycleId: string;
	subject: string;
	period: string;
	submittedEvaluationCount: number;
	students: {
		studentId: string;
		name: string;
		groupCode: string;
		peerAverage: number | null;
		selfRating: number | null;
		raterCount: number;
		categories: {
			category: CategoryId;
			categoryAverage: number | null;
			selfRating: number | null;
			raterCount: number;
		}[];
	}[];
}

export interface StudentProfile {
	studentId: string;
	name: string;
	email: string;
	subject: string;
	section: string;
	teamCode: string;
	role: "STUDENT" | "ADMIN";
}

export interface EvaluationPeriod {
	id: string;
	subject: Subject;
	name: string;
	categories: CategoryId[];
	status: PeriodStatus;
}

interface ApiSuccess<T> {
	success: true;
	data: T;
}

interface ApiFailure {
	success: false;
	error: { code: string; message: string };
}

type ApiResponse<T> = ApiSuccess<T> | ApiFailure;

interface HealthResponse {
	success: true;
	message: string;
	database: string;
	environment: string;
}

async function post<T>(action: string, values: Record<string, unknown> = {}) {
	if (!API_URL) {
		throw new Error("Apps Script API URL is missing.");
	}

	let response: Response;
	try {
		response = await fetch(API_URL, {
			method: "POST",
			headers: { "Content-Type": "text/plain;charset=utf-8" },
			body: JSON.stringify({ action, ...values }),
		});
	} catch (error) {
		throw new Error(
			"Could not reach the Apps Script API. Check its deployment and browser CORS settings.",
			{ cause: error },
		);
	}

	if (!response.ok) {
		throw new Error(`Apps Script request failed: HTTP ${response.status}.`);
	}
	const result = (await response.json()) as ApiResponse<T>;
	if (!result.success) {
		throw new Error(result.error.message);
	}
	return result.data;
}

export async function checkBackendConnection(): Promise<HealthResponse> {
	if (!API_URL) {
		throw new Error("Apps Script API URL is missing.");
	}
	const url = new URL(API_URL);
	url.searchParams.set("action", "health");

	let response: Response;
	try {
		response = await fetch(url);
	} catch (error) {
		throw new Error(
			"Could not reach the Apps Script API. Check its deployment and browser CORS settings.",
			{ cause: error },
		);
	}
	if (!response.ok) {
		throw new Error(
			`Apps Script health check failed: HTTP ${response.status}.`,
		);
	}
	const result = (await response.json()) as HealthResponse | ApiFailure;
	if (!result.success) {
		throw new Error(result.error.message);
	}
	return result;
}

export async function registerStudent(input: {
	email: string;
	studentId: string;
}): Promise<{ message: string }> {
	requireBrowserWritesEnabled();
	return post("auth.register", input);
}

export async function loginStudent(input: {
	email: string;
	password: string;
}): Promise<{
	accessToken: string;
	expiresAt: string;
	student: StudentProfile;
	mustChangePassword?: boolean;
}> {
	requireBrowserWritesEnabled();
	const result = await post<{
		accessToken: string;
		expiresAt: string;
		student: StudentProfile;
		mustChangePassword?: boolean;
	}>("auth.login", input);
	accessToken = result.accessToken;
	if (typeof sessionStorage !== "undefined") {
		sessionStorage.setItem(SESSION_STORAGE_KEY, accessToken);
	}
	return result;
}

export async function changeStudentPassword(input: {
	newPassword: string;
}): Promise<StudentProfile> {
	requireBrowserWritesEnabled();
	const result = await post<{ student: StudentProfile }>(
		"auth.changePassword",
		{
			...input,
			accessToken: requireAccessToken(),
		},
	);
	return result.student;
}

export async function logoutStudent(): Promise<void> {
	if (!accessToken) return;
	if (!BROWSER_WRITES_ENABLED) {
		clearSession();
		return;
	}
	try {
		await post("auth.logout", { accessToken: requireAccessToken() });
	} finally {
		clearSession();
	}
}

export function hasAccessToken(): boolean {
	return Boolean(accessToken);
}

export function browserWritesEnabled(): boolean {
	return BROWSER_WRITES_ENABLED;
}

export function clearSession(): void {
	accessToken = null;
	if (typeof sessionStorage !== "undefined") {
		sessionStorage.removeItem(SESSION_STORAGE_KEY);
	}
}

export async function getCurrentStudent(): Promise<StudentProfile> {
	return post("auth.me", { accessToken: requireAccessToken() });
}

export async function listEvaluationPeriods(): Promise<EvaluationPeriod[]> {
	return post("admin.cycles.list", { accessToken: requireAccessToken() });
}

export async function createEvaluationPeriod(input: {
	subject: Subject;
	name: string;
	categories: CategoryId[];
}): Promise<EvaluationPeriod> {
	requireBrowserWritesEnabled();
	return post("admin.cycles.create", {
		...input,
		accessToken: requireAccessToken(),
	});
}

export async function setEvaluationPeriodStatus(
	cycleId: string,
	status: PeriodStatus,
): Promise<{ id: string; status: PeriodStatus }> {
	requireBrowserWritesEnabled();
	return post("admin.cycles.setStatus", {
		cycleId,
		status,
		accessToken: requireAccessToken(),
	});
}

export async function listStudentGroups(): Promise<StudentGroup[]> {
	return post("student.groups.list", { accessToken: requireAccessToken() });
}

export async function listCycleQuestions(
	cycleId: string,
): Promise<CycleQuestion[]> {
	return post("questions.forCycle", {
		cycleId,
		accessToken: requireAccessToken(),
	});
}

export async function listQuestionBank(
	category?: QuestionCategoryId,
): Promise<QuestionBankEntry[]> {
	return post("admin.questions.list", {
		category,
		accessToken: requireAccessToken(),
	});
}

export async function getStudentEvaluationDashboard(): Promise<StudentEvaluationDashboard> {
	return post("evaluations.dashboard", { accessToken: requireAccessToken() });
}

export async function getEvaluation(
	cycleId: string,
	targetId: string,
): Promise<EvaluationDraft> {
	return post("evaluations.get", {
		cycleId,
		targetId,
		accessToken: requireAccessToken(),
	});
}

export async function saveEvaluationDraft(input: {
	cycleId: string;
	targetId: string;
	answers: EvaluationAnswer[];
}): Promise<EvaluationDraft> {
	requireBrowserWritesEnabled();
	return post("evaluations.saveDraft", {
		...input,
		accessToken: requireAccessToken(),
	});
}

export async function submitEvaluation(input: {
	cycleId: string;
	targetId: string;
	answers?: EvaluationAnswer[];
}): Promise<EvaluationDraft> {
	requireBrowserWritesEnabled();
	return post("evaluations.submit", {
		...input,
		accessToken: requireAccessToken(),
	});
}

export async function listAdminGroups(): Promise<StudentGroup[]> {
	return post("admin.groups.list", { accessToken: requireAccessToken() });
}

export async function getCycleResults(cycleId: string): Promise<CycleResults> {
	return post("admin.results.cycle", {
		cycleId,
		accessToken: requireAccessToken(),
	});
}

function requireAccessToken() {
	if (!accessToken) {
		throw new Error("Sign in is required to perform this operation.");
	}
	return accessToken;
}

function requireBrowserWritesEnabled() {
	if (!BROWSER_WRITES_ENABLED) {
		throw new Error(
			"Browser database writes are disabled until Apps Script authentication, deployment, CORS, and unauthorized-access checks are verified.",
		);
	}
}
