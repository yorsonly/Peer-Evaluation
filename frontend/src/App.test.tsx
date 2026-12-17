// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

const api = vi.hoisted(() => ({
	loginStudent: vi.fn(),
	getStudentEvaluationDashboard: vi.fn(),
	listCycleQuestions: vi.fn(),
	getEvaluation: vi.fn(),
	saveEvaluationDraft: vi.fn(),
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
	submitEvaluation: vi.fn(),
}));

import App from "./App";

beforeEach(() => {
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
	await user.click(await screen.findByRole("button", { name: /Alex Santos/ }));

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
