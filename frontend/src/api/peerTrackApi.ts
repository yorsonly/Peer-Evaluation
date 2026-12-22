const API_URL = "/api/peertrack";
const SESSION_STORAGE_KEY = "peertrack.accessToken";
const inFlightReadRequests = new Map<string, Promise<unknown>>();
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
	questions?: CycleQuestion[];
	drafts?: EvaluationDraft[];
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
	let response: Response;
	try {
		response = await fetch(API_URL, {
			method: "POST",
			headers: { "Content-Type": "application/json" },
			body: JSON.stringify({ action, ...values }),
		});
	} catch (error) {
		throw new Error(
			"Could not reach the PeerTrack API proxy. Check that /api/peertrack is configured.",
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

async function postRead<T>(
	action: string,
	values: Record<string, unknown> = {},
): Promise<T> {
	const key = `${action}:${JSON.stringify(values)}`;
	const existing = inFlightReadRequests.get(key);
	if (existing) return existing as Promise<T>;
	const request = post<T>(action, values);
	inFlightReadRequests.set(key, request);
	request.then(
		() => inFlightReadRequests.delete(key),
		() => inFlightReadRequests.delete(key),
	);
	return request;
}

export async function checkBackendConnection(): Promise<HealthResponse> {
	let response: Response;
	try {
		response = await fetch(`${API_URL}?action=health`);
	} catch (error) {
		throw new Error(
			"Could not reach the PeerTrack API proxy. Check that /api/peertrack is configured.",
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

export async function loginFaculty(input: {
	facultyId: string;
	password: string;
}): Promise<{
	accessToken: string;
	expiresAt: string;
	student: StudentProfile;
	mustChangePassword?: boolean;
}> {
	const result = await post<{
		accessToken: string;
		expiresAt: string;
		student: StudentProfile;
		mustChangePassword?: boolean;
	}>("auth.facultyLogin", input);
	accessToken = result.accessToken;
	if (typeof sessionStorage !== "undefined") {
		sessionStorage.setItem(SESSION_STORAGE_KEY, accessToken);
	}
	return result;
}

export async function changeStudentPassword(input: {
	newPassword: string;
	currentPassword?: string;
}): Promise<StudentProfile> {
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
	const token = accessToken;
	clearSession();
	if (!token) return;
	await post("auth.logout", { accessToken: token });
}

export function hasAccessToken(): boolean {
	return Boolean(accessToken);
}

export function clearSession(): void {
	accessToken = null;
	if (typeof sessionStorage !== "undefined") {
		sessionStorage.removeItem(SESSION_STORAGE_KEY);
	}
}

export async function getCurrentStudent(): Promise<StudentProfile> {
	return postRead("auth.me", { accessToken: requireAccessToken() });
}

export async function listEvaluationPeriods(): Promise<EvaluationPeriod[]> {
	return postRead("admin.cycles.list", {
		accessToken: requireAccessToken(),
	});
}

export async function createEvaluationPeriod(input: {
	subject: Subject;
	name: string;
	categories: CategoryId[];
}): Promise<EvaluationPeriod> {
	return post("admin.cycles.create", {
		...input,
		accessToken: requireAccessToken(),
	});
}

export async function setEvaluationPeriodStatus(
	cycleId: string,
	status: PeriodStatus,
): Promise<{ id: string; status: PeriodStatus }> {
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
	return postRead("questions.forCycle", {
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
	return postRead("evaluations.dashboard", {
		accessToken: requireAccessToken(),
	});
}

export async function getEvaluation(
	cycleId: string,
	targetId: string,
): Promise<EvaluationDraft> {
	return postRead("evaluations.get", {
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
	return post("evaluations.submit", {
		...input,
		accessToken: requireAccessToken(),
	});
}

export async function listAdminGroups(): Promise<StudentGroup[]> {
	return postRead("admin.groups.list", { accessToken: requireAccessToken() });
}

export async function getCycleResults(cycleId: string): Promise<CycleResults> {
	return postRead("admin.results.cycle", {
		cycleId,
		accessToken: requireAccessToken(),
	});
}

export async function getCycleResultsForCycles(
	cycleIds: string[],
): Promise<CycleResults[]> {
	if (cycleIds.length === 0) return [];
	const values = {
		cycleIds,
		accessToken: requireAccessToken(),
	};
	try {
		return await postRead("admin.results.all", values);
	} catch (error) {
		if (
			error instanceof Error &&
			error.message === "Unknown API action."
		) {
			return Promise.all(cycleIds.map((cycleId) => getCycleResults(cycleId)));
		}
		throw error;
	}
}

function requireAccessToken() {
	if (!accessToken) {
		throw new Error("Sign in is required to perform this operation.");
	}
	return accessToken;
}
