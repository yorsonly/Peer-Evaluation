// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import {
	act,
	cleanup,
	fireEvent,
	render,
	screen,
	waitFor,
} from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, useNavigate } from "react-router-dom";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type {
	EvaluationDraft,
	StudentEvaluationDashboard,
} from "./api/peerTrackApi";

const api = vi.hoisted(() => ({
	loginStudent: vi.fn(),
	loginFaculty: vi.fn(),
	logoutStudent: vi.fn(),
	registerStudent: vi.fn(),
	changeStudentPassword: vi.fn(),
	getStudentEvaluationDashboard: vi.fn(),
	listCycleQuestions: vi.fn(),
	getEvaluation: vi.fn(),
	saveEvaluationDraft: vi.fn(),
	submitEvaluation: vi.fn(),
	listEvaluationPeriods: vi.fn(),
	listAdminGroups: vi.fn(),
	getCycleResults: vi.fn(),
	getCycleResultsForCycles: vi.fn(),
	createEvaluationPeriod: vi.fn(),
	setEvaluationPeriodStatus: vi.fn(),
}));

vi.mock("./api/peerTrackApi", () => ({
	changeStudentPassword: api.changeStudentPassword,
	clearSession: vi.fn(),
	createEvaluationPeriod: api.createEvaluationPeriod,
	getCurrentStudent: vi.fn(),
	getCycleResults: api.getCycleResults,
	getCycleResultsForCycles: api.getCycleResultsForCycles,
	getEvaluation: api.getEvaluation,
	getStudentEvaluationDashboard: api.getStudentEvaluationDashboard,
	hasAccessToken: () => false,
	listAdminGroups: api.listAdminGroups,
	listEvaluationPeriods: api.listEvaluationPeriods,
	listCycleQuestions: api.listCycleQuestions,
	loginFaculty: api.loginFaculty,
	loginStudent: api.loginStudent,
	logoutStudent: api.logoutStudent,
	registerStudent: api.registerStudent,
	saveEvaluationDraft: api.saveEvaluationDraft,
	setEvaluationPeriodStatus: api.setEvaluationPeriodStatus,
	submitEvaluation: api.submitEvaluation,
}));

import App from "./App";

function deferred<T>() {
	let resolve!: (value: T) => void;
	const promise = new Promise<T>((resolvePromise) => {
		resolve = resolvePromise;
	});
	return { promise, resolve };
}

function TestRouteControls() {
	const navigate = useNavigate();
	return (
		<>
			<button onClick={() => navigate("/admin")} type="button">
				Open admin route
			</button>
			<button onClick={() => navigate("/")} type="button">
				Return to student route
			</button>
		</>
	);
}

beforeEach(() => {
	Object.defineProperty(HTMLDialogElement.prototype, "showModal", {
		configurable: true,
		value(this: HTMLDialogElement) {
			this.setAttribute("open", "");
		},
	});
	Object.defineProperty(HTMLDialogElement.prototype, "close", {
		configurable: true,
		value(this: HTMLDialogElement) {
			this.removeAttribute("open");
			this.dispatchEvent(new Event("close"));
		},
	});
	class ResizeObserverMock {
		observe() {}
		disconnect() {}
		unobserve() {}
	}
	vi.stubGlobal("ResizeObserver", ResizeObserverMock);
	vi.stubGlobal("matchMedia", () => ({ matches: false }));
	api.loginStudent.mockResolvedValue({
		accessToken: "token",
		expiresAt: "2030-01-01T00:00:00Z",
		student: {
			studentId: "student-1",
			name: "Maya Chen",
			email: "maya@cit.edu",
			subject: "Capstone 1",
			section: "A",
			teamCode: "TEAM-1",
			role: "STUDENT",
		},
	});
	api.loginFaculty.mockResolvedValue({
		accessToken: "faculty-token",
		expiresAt: "2030-01-01T00:00:00Z",
		student: {
			studentId: "FACULTY:216",
			name: "Ralph Laviste",
			email: "",
			subject: "",
			section: "",
			teamCode: "",
			role: "ADMIN",
		},
	});
	api.logoutStudent.mockResolvedValue(undefined);
	api.registerStudent.mockResolvedValue({
		message: "Check your CIT-U email for your Peer Evaluation PIN.",
	});
	api.changeStudentPassword.mockResolvedValue({
		studentId: "student-1",
		name: "Maya Chen",
		email: "maya@cit.edu",
		subject: "Capstone 1",
		section: "A",
		teamCode: "TEAM-1",
		role: "STUDENT",
	});
	api.getStudentEvaluationDashboard.mockResolvedValue({
		cycle: {
			id: "cycle-1",
			subject: "Capstone 1",
			name: "Midterms",
			categories: ["requirements-and-planning"],
			status: "Open",
		},
		group: {
			id: "TEAM-1",
			code: "TEAM-1",
			name: "Team One",
			description: "",
			subject: "Capstone 1",
			members: [
				{
					studentId: "student-1",
					name: "Maya Chen",
					email: "maya@cit.edu",
					subject: "Capstone 1",
					section: "A",
					teamCode: "TEAM-1",
				},
				{
					studentId: "student-2",
					name: "Alex Santos",
					email: "alex@cit.edu",
					subject: "Capstone 1",
					section: "A",
					teamCode: "TEAM-1",
				},
			],
		},
		evaluations: [],
	});
	api.listCycleQuestions.mockResolvedValue([
		{
			id: "cq-1",
			questionId: "Q001",
			category: "requirements-and-planning",
			position: 1,
			type: "RATING",
			required: true,
			text: "The teammate contributed to planning.",
			subject: "Capstone 1",
		},
		{
			id: "cq-feedback",
			questionId: "Q041",
			category: "overall-feedback",
			position: 41,
			type: "TEXT",
			required: false,
			text: "Overall Feedback",
			subject: "Capstone 1",
		},
	]);
	api.getEvaluation.mockResolvedValue({
		cycleId: "cycle-1",
		targetId: "student-2",
		status: "NOT_STARTED",
		answers: [],
	});
	api.saveEvaluationDraft.mockResolvedValue({
		cycleId: "cycle-1",
		targetId: "student-2",
		status: "DRAFT",
		answers: [],
	});
	api.submitEvaluation.mockResolvedValue(undefined);
	api.listEvaluationPeriods.mockResolvedValue([]);
	api.listAdminGroups.mockResolvedValue([]);
	api.getCycleResults.mockResolvedValue({
		cycleId: "cycle-1",
		cycleName: "Midterms",
		subject: "Capstone 1",
		submittedEvaluationCount: 0,
		students: [],
	});
	api.getCycleResultsForCycles.mockResolvedValue([]);
});
afterEach(() => {
	cleanup();
	vi.unstubAllGlobals();
	vi.clearAllMocks();
});

it("signs in faculty by Faculty ID and routes ADMIN accounts to the admin workspace", async () => {
	const user = userEvent.setup();
	render(
		<MemoryRouter initialEntries={["/"]}>
			<App />
		</MemoryRouter>,
	);

	await user.selectOptions(screen.getByLabelText("Account type"), "faculty");
	await user.type(screen.getByLabelText("Faculty ID"), "216");
	await user.type(screen.getByLabelText("Password"), "216");
	await user.click(screen.getByRole("button", { name: "Sign in" }));

	expect(api.loginFaculty).toHaveBeenCalledWith({
		facultyId: "216",
		password: "216",
	});
	expect(
		await screen.findByRole("heading", { name: "Evaluation management" }),
	).toBeInTheDocument();
	expect(api.loginStudent).not.toHaveBeenCalled();
});

it("shows a disabled signing-in state while student login is pending", async () => {
	const pendingLogin = deferred<Awaited<ReturnType<typeof api.loginStudent>>>();
	api.loginStudent.mockReturnValueOnce(pendingLogin.promise);
	const user = userEvent.setup();
	render(
		<MemoryRouter initialEntries={["/"]}>
			<App />
		</MemoryRouter>,
	);

	await user.type(screen.getByLabelText("Institutional email"), "maya@cit.edu");
	await user.type(screen.getByLabelText("Password"), "12345678");
	await user.click(screen.getByRole("button", { name: "Sign in" }));

	const signingInButton = screen.getByRole("button", {
		name: "Signing you in…",
	});
	expect(signingInButton).toBeDisabled();
	expect(signingInButton).toHaveAttribute("aria-busy", "true");

	await act(async () => {
		pendingLogin.resolve({
			accessToken: "token",
			expiresAt: "2030-01-01T00:00:00Z",
			student: {
				studentId: "student-1",
				name: "Maya Chen",
				email: "maya@cit.edu",
				subject: "Capstone 1",
				section: "A",
				teamCode: "TEAM-1",
				role: "STUDENT",
			},
			mustChangePassword: false,
		});
	});
});

it("uses combined dashboard questions and drafts without extra read requests", async () => {
		api.getStudentEvaluationDashboard.mockResolvedValueOnce({
			cycle: {
				id: "cycle-1",
				subject: "Capstone 1",
				name: "Midterms",
				categories: ["requirements-and-planning"],
				status: "Open",
			},
			group: {
				id: "TEAM-1",
				code: "TEAM-1",
				name: "Team One",
				description: "",
				subject: "Capstone 1",
				members: [
					{
						studentId: "student-1",
						name: "Maya Chen",
						email: "maya@cit.edu",
						subject: "Capstone 1",
						section: "A",
						teamCode: "TEAM-1",
					},
					{
						studentId: "student-2",
						name: "Alex Santos",
						email: "alex@cit.edu",
						subject: "Capstone 1",
						section: "A",
						teamCode: "TEAM-1",
					},
				],
			},
			evaluations: [],
			questions: [
				{
					id: "cq-1",
					questionId: "Q001",
					category: "requirements-and-planning",
					position: 1,
					type: "RATING",
					required: true,
					text: "The teammate contributed to planning.",
					subject: "Capstone 1",
				},
			],
			drafts: [
				{
					cycleId: "cycle-1",
					targetId: "student-2",
					status: "NOT_STARTED",
					answers: [],
				},
			],
		});
		const user = userEvent.setup();
		render(
			<MemoryRouter initialEntries={["/"]}>
				<App />
			</MemoryRouter>,
		);

		await user.type(screen.getByLabelText("Institutional email"), "maya@cit.edu");
		await user.type(screen.getByLabelText("Password"), "old-password");
		await user.click(screen.getByRole("button", { name: "Sign in" }));

		expect(await screen.findByText("Alex Santos")).toBeInTheDocument();
		expect(api.listCycleQuestions).not.toHaveBeenCalled();
		expect(api.getEvaluation).not.toHaveBeenCalled();
	});

it("shows a pending profile password modal and disables update while saving", async () => {
	const pendingChange = deferred<
		Awaited<ReturnType<typeof api.changeStudentPassword>>
	>();
	api.changeStudentPassword.mockReturnValueOnce(pendingChange.promise);
	const user = userEvent.setup();
	render(
		<MemoryRouter initialEntries={["/"]}>
			<App />
		</MemoryRouter>,
	);

	await user.type(screen.getByLabelText("Institutional email"), "maya@cit.edu");
	await user.type(screen.getByLabelText("Password"), "old-password");
	await user.click(screen.getByRole("button", { name: "Sign in" }));
	await user.click(
		await screen.findByRole("button", { name: "Open profile for Maya Chen" }),
	);
	await user.click(
		screen.getByRole("button", { name: "Change password" }),
	);

	await user.type(screen.getByLabelText("Current password"), "old-password");
	await user.type(screen.getByLabelText("New password"), "new-password");
	await user.type(
		screen.getByLabelText("Confirm new password"),
		"new-password",
	);
	await user.click(screen.getByRole("button", { name: "Update password" }));

	const updatingButton = screen.getByRole("button", {
		name: "Updating password…",
	});
	expect(updatingButton).toBeDisabled();
	expect(updatingButton).toHaveAttribute("aria-busy", "true");
	expect(api.changeStudentPassword).toHaveBeenCalledWith({
		currentPassword: "old-password",
		newPassword: "new-password",
	});

	await act(async () => {
		pendingChange.resolve({
			studentId: "student-1",
			name: "Maya Chen",
			email: "maya@cit.edu",
			subject: "Capstone 1",
			section: "A",
			teamCode: "TEAM-1",
			role: "STUDENT",
		});
	});
});

it("shows password update success in a modal and logs out automatically", async () => {
	const user = userEvent.setup();
	render(
		<MemoryRouter initialEntries={["/"]}>
			<App />
		</MemoryRouter>,
	);

	await user.type(screen.getByLabelText("Institutional email"), "maya@cit.edu");
	await user.type(screen.getByLabelText("Password"), "old-password");
	await user.click(screen.getByRole("button", { name: "Sign in" }));
	await user.click(
		await screen.findByRole("button", { name: "Open profile for Maya Chen" }),
	);
	await user.click(
		screen.getByRole("button", { name: "Change password" }),
	);

	await user.type(screen.getByLabelText("Current password"), "old-password");
	await user.type(screen.getByLabelText("New password"), "new-password");
	await user.type(
		screen.getByLabelText("Confirm new password"),
		"new-password",
	);
	await user.click(screen.getByRole("button", { name: "Update password" }));

	expect(
		await screen.findByRole("heading", {
			name: "Your password has been changed successfully",
		}),
	).toBeInTheDocument();
	expect(
		screen.getByText(
			"For security, you’ll be signed out and asked to sign in again.",
		),
	).toBeInTheDocument();
	expect(
		await screen.findByRole(
			"heading",
			{ name: "Sign in" },
			{ timeout: 3500 },
		),
	).toBeInTheDocument();
});

it("requires a new password after the temporary PIN is used", async () => {
	api.loginStudent.mockResolvedValueOnce({
		accessToken: "token",
		expiresAt: "2030-01-01T00:00:00Z",
		student: {
			studentId: "student-1",
			name: "Maya Chen",
			email: "maya@cit.edu",
			subject: "Capstone 1",
			section: "A",
			teamCode: "TEAM-1",
			role: "STUDENT",
		},
		mustChangePassword: true,
	});
	const user = userEvent.setup();
	render(
		<MemoryRouter>
			<App />
		</MemoryRouter>,
	);

	await user.type(screen.getByLabelText("Institutional email"), "maya@cit.edu");
	await user.type(screen.getByLabelText("Password"), "12345678");
	await user.click(screen.getByRole("button", { name: "Sign in" }));
	expect(
		await screen.findByRole("heading", { name: "Set a new password" }),
	).toBeInTheDocument();

	await user.click(screen.getByRole("button", { name: "Show new password" }));
	expect(screen.getByLabelText("New password")).toHaveAttribute("type", "text");
	expect(screen.getByLabelText("Confirm new password")).toHaveAttribute(
		"type",
		"password",
	);
	await user.click(
		screen.getByRole("button", { name: "Show confirm password" }),
	);
	expect(screen.getByLabelText("Confirm new password")).toHaveAttribute(
		"type",
		"text",
	);
	await user.click(screen.getByRole("button", { name: "Hide new password" }));
	expect(screen.getByLabelText("New password")).toHaveAttribute(
		"type",
		"password",
	);
	expect(screen.getByLabelText("Confirm new password")).toHaveAttribute(
		"type",
		"text",
	);
	await user.click(
		screen.getByRole("button", { name: "Hide confirm password" }),
	);

	await user.type(screen.getByLabelText("New password"), "a-better-password");
	await user.type(
		screen.getByLabelText("Confirm new password"),
		"a-better-password",
	);
	await user.click(screen.getByRole("button", { name: "Save new password" }));

	expect(api.changeStudentPassword).toHaveBeenCalledWith({
		newPassword: "a-better-password",
	});
	expect(
		await screen.findByRole("button", { name: /Alex Santos/ }),
	).toBeInTheDocument();
});

it("loads teammate and cycle questions from the API and saves a draft", async () => {
	const user = userEvent.setup();
	render(
		<MemoryRouter>
			<App />
		</MemoryRouter>,
	);

	await user.type(screen.getByLabelText("Institutional email"), "maya@cit.edu");
	await user.type(screen.getByLabelText("Password"), "password123");
	await user.click(screen.getByRole("button", { name: "Sign in" }));
	const teammateButton = await screen.findByRole("button", {
		name: /Alex Santos/,
	});
	await waitFor(() => expect(teammateButton).toBeEnabled());
	await user.click(teammateButton);
	expect(
		screen.getByRole("heading", {
			name: "Don't Give Everyone the Same Rating",
		}),
	).toBeInTheDocument();
	expect(
		screen.getByText(
			"You can give members similar or repeated ratings, but at least one member must have a different average rating in each category.",
		),
	).toBeInTheDocument();
	await user.click(
		screen.getByRole("button", { name: "Got it, Start Evaluation" }),
	);

	expect(
		screen.getByText("The teammate contributed to planning."),
	).toBeInTheDocument();
	expect(
		screen.queryByRole("heading", {
			name: "The teammate contributed to planning.",
		}),
	).not.toBeInTheDocument();

	await user.click(screen.getByRole("button", { name: "Save draft" }));
	expect(api.saveEvaluationDraft).toHaveBeenCalledWith({
		cycleId: "cycle-1",
		targetId: "student-2",
		answers: [
			{ cycleQuestionId: "cq-1", answer: null },
			{ cycleQuestionId: "cq-feedback", answer: "" },
		],
	});
});

it("shows the evaluation guidelines only once when switching teammates", async () => {
	api.getStudentEvaluationDashboard.mockResolvedValueOnce({
		cycle: {
			id: "cycle-1",
			subject: "Capstone 1",
			name: "Midterms",
			categories: ["requirements-and-planning"],
			status: "Open",
		},
		group: {
			id: "TEAM-1",
			code: "TEAM-1",
			name: "Team One",
			description: "",
			subject: "Capstone 1",
			members: [
				{
					studentId: "student-1",
					name: "Maya Chen",
					email: "maya@cit.edu",
					subject: "Capstone 1",
					section: "A",
					teamCode: "TEAM-1",
				},
				{
					studentId: "student-2",
					name: "Alex Santos",
					email: "alex@cit.edu",
					subject: "Capstone 1",
					section: "A",
					teamCode: "TEAM-1",
				},
				{
					studentId: "student-3",
					name: "Jordan Lee",
					email: "jordan@cit.edu",
					subject: "Capstone 1",
					section: "A",
					teamCode: "TEAM-1",
				},
			],
		},
		evaluations: [],
	});
	api.getEvaluation.mockImplementation(
		async (cycleId: string, targetId: string) => ({
			cycleId,
			targetId,
			status: "NOT_STARTED",
			answers: [],
		}),
	);
	const user = userEvent.setup();
	render(
		<MemoryRouter>
			<App />
		</MemoryRouter>,
	);

	await user.type(screen.getByLabelText("Institutional email"), "maya@cit.edu");
	await user.type(screen.getByLabelText("Password"), "password123");
	await user.click(screen.getByRole("button", { name: "Sign in" }));
	const alexButton = await screen.findByRole("button", { name: /Alex Santos/ });
	await waitFor(() => expect(alexButton).toBeEnabled());
	await user.click(alexButton);
	await user.click(
		screen.getByRole("button", { name: "Got it, Start Evaluation" }),
	);
	fireEvent.change(await screen.findByLabelText("Rating"), {
		target: { value: "6.5" },
	});
	expect(screen.getByText("6.5")).toBeInTheDocument();

	const jordanButton = screen.getByRole("button", { name: /Jordan Lee/ });
	await waitFor(() => expect(jordanButton).toBeEnabled());
	await user.click(jordanButton);
	await waitFor(() =>
		expect(screen.getByRole("heading", { name: "Jordan Lee" })).toBeVisible(),
	);
	fireEvent.change(screen.getByLabelText("Rating"), {
		target: { value: "8.5" },
	});
	await user.click(screen.getByRole("button", { name: /Alex Santos/ }));

	expect(screen.getByRole("heading", { name: "Alex Santos" })).toBeVisible();
	expect(screen.getByLabelText("Rating")).toHaveValue("6.5");
	expect(api.getEvaluation).toHaveBeenCalledTimes(2);
	expect(
		screen.queryByRole("heading", {
			name: "Don't Give Everyone the Same Rating",
		}),
	).not.toBeInTheDocument();
});

it("splits colon-delimited questions into a title and description", async () => {
	api.listCycleQuestions.mockResolvedValueOnce([
		{
			id: "cq-1",
			questionId: "Q001",
			category: "requirements-and-planning",
			position: 1,
			type: "RATING",
			required: true,
			text: "MVP Validation Planning: Actively participated in preparing the MVP: validation process.",
			subject: "Capstone 1",
		},
		{
			id: "cq-feedback",
			questionId: "Q041",
			category: "overall-feedback",
			position: 41,
			type: "TEXT",
			required: false,
			text: "Overall Feedback",
			subject: "Capstone 1",
		},
	]);
	const user = userEvent.setup();
	render(
		<MemoryRouter>
			<App />
		</MemoryRouter>,
	);

	await user.type(screen.getByLabelText("Institutional email"), "maya@cit.edu");
	await user.type(screen.getByLabelText("Password"), "password123");
	await user.click(screen.getByRole("button", { name: "Sign in" }));
	const teammateButton = await screen.findByRole("button", {
		name: /Alex Santos/,
	});
	await waitFor(() => expect(teammateButton).toBeEnabled());
	await user.click(teammateButton);
	await user.click(
		screen.getByRole("button", { name: "Got it, Start Evaluation" }),
	);

	expect(
		await screen.findByRole("heading", { name: "MVP Validation Planning:" }),
	).toBeInTheDocument();
	expect(
		screen.getByText(
			"Actively participated in preparing the MVP: validation process.",
		),
	).toBeInTheDocument();
	expect(
		screen.queryByText("Requirements and Planning · Question 1 of 1"),
	).not.toBeInTheDocument();
	expect(
		screen.queryByText("Rate the contribution you observed during the course."),
	).not.toBeInTheDocument();
});

it("preserves student dashboard data when returning from another route", async () => {
	const user = userEvent.setup();
	render(
		<MemoryRouter initialEntries={["/"]}>
			<TestRouteControls />
			<App />
		</MemoryRouter>,
	);

	await user.type(screen.getByLabelText("Institutional email"), "maya@cit.edu");
	await user.type(screen.getByLabelText("Password"), "password123");
	await user.click(screen.getByRole("button", { name: "Sign in" }));
	const teammateButton = await screen.findByRole("button", {
		name: /Alex Santos/,
	});
	await waitFor(() => expect(teammateButton).toBeEnabled());
	await user.click(teammateButton);
	await user.click(
		screen.getByRole("button", { name: "Got it, Start Evaluation" }),
	);
	fireEvent.change(await screen.findByLabelText("Rating"), {
		target: { value: "6.5" },
	});
	expect(screen.getByText("6.5")).toBeInTheDocument();

	await user.click(screen.getByRole("button", { name: "Open admin route" }));
	await user.click(
		screen.getByRole("button", { name: "Return to student route" }),
	);

	expect(await screen.findByLabelText("Rating")).toHaveValue("6.5");
	expect(api.getStudentEvaluationDashboard).toHaveBeenCalledTimes(1);
	expect(api.getEvaluation).toHaveBeenCalledTimes(1);
});

it("preserves the mounted admin dashboard and its filters across navigation", async () => {
	api.loginStudent.mockResolvedValueOnce({
		accessToken: "token",
		expiresAt: "2030-01-01T00:00:00Z",
		student: {
			studentId: "student-1",
			name: "Maya Chen",
			email: "maya@cit.edu",
			subject: "Capstone 1",
			section: "A",
			teamCode: "TEAM-1",
			role: "ADMIN",
		},
	});
	const user = userEvent.setup();
	render(
		<MemoryRouter initialEntries={["/"]}>
			<TestRouteControls />
			<App />
		</MemoryRouter>,
	);

	await user.type(screen.getByLabelText("Institutional email"), "maya@cit.edu");
	await user.type(screen.getByLabelText("Password"), "password123");
	await user.click(screen.getByRole("button", { name: "Sign in" }));
	await user.click(screen.getByRole("button", { name: "Open admin route" }));
	await screen.findByRole("heading", { name: "Evaluation management" });
	await user.click(
		screen.getByRole("button", { name: "Group & student results" }),
	);
	const search = await screen.findByRole("searchbox", {
		name: "Search groups or members",
	});
	await user.type(search, "TEAM-1");

	await user.click(
		screen.getByRole("button", { name: "Return to student route" }),
	);
	await user.click(screen.getByRole("button", { name: "Open admin route" }));

	expect(
		await screen.findByRole("searchbox", {
			name: "Search groups or members",
		}),
	).toHaveValue("TEAM-1");
	expect(api.listEvaluationPeriods).toHaveBeenCalledTimes(1);
	expect(api.listAdminGroups).toHaveBeenCalledTimes(1);
});

it("shows loading skeletons while dashboard and saved evaluation data load", async () => {
	const dashboardRequest = deferred<StudentEvaluationDashboard>();
	const evaluationRequest = deferred<EvaluationDraft>();
	api.getStudentEvaluationDashboard.mockReturnValue(dashboardRequest.promise);
	api.getEvaluation.mockReturnValue(evaluationRequest.promise);

	const user = userEvent.setup();
	render(
		<MemoryRouter>
			<App />
		</MemoryRouter>,
	);

	await user.type(screen.getByLabelText("Institutional email"), "maya@cit.edu");
	await user.type(screen.getByLabelText("Password"), "password123");
	await user.click(screen.getByRole("button", { name: "Sign in" }));

	expect(
		await screen.findByRole("status", {
			name: "Loading your group and evaluations",
		}),
	).toBeInTheDocument();
	await act(async () => {
		dashboardRequest.resolve({
			cycle: {
				id: "cycle-1",
				subject: "Capstone 1",
				name: "Midterms",
				categories: ["requirements-and-planning"],
				status: "Open",
			},
			group: {
				id: "TEAM-1",
				code: "TEAM-1",
				name: "Team One",
				description: "",
				subject: "Capstone 1",
				members: [
					{
						studentId: "student-1",
						name: "Maya Chen",
						email: "maya@cit.edu",
						subject: "Capstone 1",
						section: "A",
						teamCode: "TEAM-1",
					},
					{
						studentId: "student-2",
						name: "Alex Santos",
						email: "alex@cit.edu",
						subject: "Capstone 1",
						section: "A",
						teamCode: "TEAM-1",
					},
				],
			},
			evaluations: [],
		});
	});

	await screen.findByText("Midterms · Open");
	const teammateButton = await screen.findByRole("button", {
		name: /Alex Santos/,
	});
	expect(
		await screen.findByRole("status", {
			name: "Loading Alex Santos's saved answers",
		}),
	).toBeInTheDocument();
	await waitFor(() => expect(teammateButton).toBeEnabled());
	await user.click(teammateButton);
	expect(
		await screen.findByRole("status", { name: "Loading saved evaluation" }),
	).toBeInTheDocument();
	await user.click(
		screen.getByRole("button", { name: "Got it, Start Evaluation" }),
	);
	await act(async () => {
		evaluationRequest.resolve({
			cycleId: "cycle-1",
			targetId: "student-2",
			status: "NOT_STARTED",
			answers: [],
		});
	});
	expect(
		await screen.findByText("The teammate contributed to planning."),
	).toBeInTheDocument();
});

it("shows a submission skeleton until the evaluation request completes", async () => {
	const submissionRequest = deferred<void>();
	api.submitEvaluation.mockReturnValue(submissionRequest.promise);
	const user = userEvent.setup();
	const { container } = render(
		<MemoryRouter>
			<App />
		</MemoryRouter>,
	);

	await user.type(screen.getByLabelText("Institutional email"), "maya@cit.edu");
	await user.type(screen.getByLabelText("Password"), "password123");
	await user.click(screen.getByRole("button", { name: "Sign in" }));
	const teammateButton = await screen.findByRole("button", {
		name: /Alex Santos/,
	});
	await waitFor(() => expect(teammateButton).toBeEnabled());
	await user.click(teammateButton);
	await user.click(
		screen.getByRole("button", { name: "Got it, Start Evaluation" }),
	);
	const rating = await screen.findByRole("slider", { name: "Rating" });
	fireEvent.change(rating, { target: { value: "8" } });
	await user.click(screen.getByRole("button", { name: "Save and continue" }));
	await user.click(screen.getByRole("button", { name: "Save and continue" }));
	await user.click(screen.getByRole("button", { name: "Submit evaluation" }));

	expect(
		await screen.findByRole("status", { name: "Submitting evaluation" }),
	).toBeInTheDocument();
	expect(
		container.querySelector(".evaluation-submission-skeleton"),
	).toBeInTheDocument();
	expect(
		container.querySelector(".evaluation-skeleton-question"),
	).not.toBeInTheDocument();
	expect(
		screen.queryByRole("button", { name: "Submit evaluation" }),
	).not.toBeInTheDocument();
	await act(async () => {
		submissionRequest.resolve();
	});
	expect(
		await screen.findByRole("heading", {
			name: "Your evaluation has been submitted.",
		}),
	).toBeInTheDocument();
});

it("shows and clears category warnings as current ratings change", async () => {
	const user = userEvent.setup();
	api.getStudentEvaluationDashboard.mockResolvedValueOnce({
		cycle: {
			id: "cycle-1",
			subject: "Capstone 1",
			name: "Midterms",
			categories: ["requirements-and-planning"],
			status: "Open",
		},
		group: {
			id: "TEAM-1",
			code: "TEAM-1",
			name: "Team One",
			description: "",
			subject: "Capstone 1",
			members: [
				{
					studentId: "student-1",
					name: "Maya Chen",
					email: "maya@cit.edu",
					subject: "Capstone 1",
					section: "A",
					teamCode: "TEAM-1",
				},
				{
					studentId: "student-2",
					name: "Alex Santos",
					email: "alex@cit.edu",
					subject: "Capstone 1",
					section: "A",
					teamCode: "TEAM-1",
				},
				{
					studentId: "student-3",
					name: "Sam Lee",
					email: "sam@cit.edu",
					subject: "Capstone 1",
					section: "A",
					teamCode: "TEAM-1",
				},
			],
		},
		evaluations: [],
	});
	api.listCycleQuestions.mockResolvedValueOnce([
		{
			id: "cq-1",
			questionId: "Q001",
			category: "requirements-and-planning",
			position: 1,
			type: "RATING",
			required: true,
			text: "The teammate contributed to planning.",
			subject: "Capstone 1",
		},
		{
			id: "cq-feedback",
			questionId: "Q041",
			category: "overall-feedback",
			position: 41,
			type: "TEXT",
			required: false,
			text: "Overall Feedback",
			subject: "Capstone 1",
		},
	]);
	api.getEvaluation.mockImplementation(async (_cycleId, targetId) => ({
		cycleId: "cycle-1",
		targetId,
		status: targetId === "student-2" ? "SUBMITTED" : "NOT_STARTED",
		answers:
			targetId === "student-2" ? [{ cycleQuestionId: "cq-1", answer: 8 }] : [],
	}));

	render(
		<MemoryRouter>
			<App />
		</MemoryRouter>,
	);

	await user.type(screen.getByLabelText("Institutional email"), "maya@cit.edu");
	await user.type(screen.getByLabelText("Password"), "password123");
	await user.click(screen.getByRole("button", { name: "Sign in" }));
	const teammateButton = await screen.findByRole("button", { name: /Sam Lee/ });
	await waitFor(() => expect(teammateButton).toBeEnabled());
	await user.click(teammateButton);
	await user.click(
		screen.getByRole("button", { name: "Got it, Start Evaluation" }),
	);
	const rating = await screen.findByRole("slider", { name: "Rating" });
	fireEvent.change(rating, { target: { value: "8" } });
	const warning =
		/Requirements and Planning\s*:\s*Please distribute your ratings within each evaluation category\. You cannot assign the exact same rating to all group members\./;
	expect(await screen.findByRole("alert")).toHaveTextContent(warning);

	fireEvent.change(rating, { target: { value: "8.1" } });
	expect(screen.queryByRole("alert")).not.toBeInTheDocument();
	fireEvent.change(rating, { target: { value: "8" } });
	expect(await screen.findByRole("alert")).toHaveTextContent(warning);

	await user.click(screen.getByRole("button", { name: "Save and continue" }));
	await user.click(screen.getByRole("button", { name: "Save and continue" }));
	await user.click(screen.getByRole("button", { name: "Submit evaluation" }));

	expect(api.submitEvaluation).not.toHaveBeenCalled();
});
