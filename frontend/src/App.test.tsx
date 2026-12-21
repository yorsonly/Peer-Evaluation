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
	getStudentEvaluationDashboard: vi.fn(),
	listCycleQuestions: vi.fn(),
	getEvaluation: vi.fn(),
	saveEvaluationDraft: vi.fn(),
	submitEvaluation: vi.fn(),
}));

vi.mock("./api/peerTrackApi", () => ({
	browserWritesEnabled: () => true,
	clearSession: vi.fn(),
	getCurrentStudent: vi.fn(),
	getEvaluation: api.getEvaluation,
	getStudentEvaluationDashboard: api.getStudentEvaluationDashboard,
	hasAccessToken: () => false,
	listCycleQuestions: api.listCycleQuestions,
	loginStudent: api.loginStudent,
	logoutStudent: vi.fn(),
	registerStudent: vi.fn(),
	saveEvaluationDraft: api.saveEvaluationDraft,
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
});
afterEach(() => {
	cleanup();
	vi.unstubAllGlobals();
	vi.clearAllMocks();
});

it("loads teammate and cycle questions from the API and saves a draft", async () => {
	const user = userEvent.setup();
	render(
		<MemoryRouter>
			<App />
		</MemoryRouter>,
	);

	await user.type(screen.getByLabelText("Email address"), "maya@cit.edu");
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
		screen.getByRole("heading", {
			name: "The teammate contributed to planning.",
		}),
	).toBeInTheDocument();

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

it("refreshes the student dashboard after returning from the admin route", async () => {
	api.getStudentEvaluationDashboard.mockResolvedValueOnce({
		cycle: null,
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

	const user = userEvent.setup();
	render(
		<MemoryRouter initialEntries={["/"]}>
			<TestRouteControls />
			<App />
		</MemoryRouter>,
	);

	await user.type(screen.getByLabelText("Email address"), "maya@cit.edu");
	await user.type(screen.getByLabelText("Password"), "password123");
	await user.click(screen.getByRole("button", { name: "Sign in" }));
	const teammateButton = await screen.findByRole("button", {
		name: /Alex Santos/,
	});
	expect(teammateButton).toBeDisabled();

	await user.click(screen.getByRole("button", { name: "Open admin route" }));
	await user.click(
		screen.getByRole("button", { name: "Return to student route" }),
	);

	await screen.findByText("Midterms · Open");
	expect(api.getStudentEvaluationDashboard).toHaveBeenCalledTimes(2);
	const refreshedTeammateButton = screen.getByRole("button", {
		name: /Alex Santos/,
	});
	await waitFor(() => expect(refreshedTeammateButton).toBeEnabled());
	await user.click(refreshedTeammateButton);

	expect(
		await screen.findByRole("heading", {
			name: "The teammate contributed to planning.",
		}),
	).toBeInTheDocument();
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

	await user.type(screen.getByLabelText("Email address"), "maya@cit.edu");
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
		await screen.findByRole("heading", {
			name: "The teammate contributed to planning.",
		}),
	).toBeInTheDocument();
});

it("shows a submission skeleton until the evaluation request completes", async () => {
	const submissionRequest = deferred<void>();
	api.submitEvaluation.mockReturnValue(submissionRequest.promise);
	const user = userEvent.setup();
	render(
		<MemoryRouter>
			<App />
		</MemoryRouter>,
	);

	await user.type(screen.getByLabelText("Email address"), "maya@cit.edu");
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

	await user.type(screen.getByLabelText("Email address"), "maya@cit.edu");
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
