// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

const api = vi.hoisted(() => ({
	createEvaluationPeriod: vi.fn(),
	getCycleResults: vi.fn(),
	listAdminGroups: vi.fn(),
	listEvaluationPeriods: vi.fn(),
	setEvaluationPeriodStatus: vi.fn(),
}));

vi.mock("./api/peerTrackApi", () => ({
	browserWritesEnabled: () => true,
	createEvaluationPeriod: api.createEvaluationPeriod,
	getCycleResults: api.getCycleResults,
	listAdminGroups: api.listAdminGroups,
	listEvaluationPeriods: api.listEvaluationPeriods,
	setEvaluationPeriodStatus: api.setEvaluationPeriodStatus,
}));

import AdminDashboard from "./AdminDashboard";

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
	api.listEvaluationPeriods.mockResolvedValue([]);
	api.listAdminGroups.mockResolvedValue([]);
	api.getCycleResults.mockResolvedValue({
		cycleId: "cycle-1",
		subject: "Capstone 1",
		period: "Midterms",
		submittedEvaluationCount: 0,
		students: [],
	});
	api.createEvaluationPeriod.mockResolvedValue({
		id: "cycle-1",
		subject: "Capstone 1",
		name: "Midterms",
		categories: ["requirements-and-planning"],
		status: "Closed",
	});
});

afterEach(() => {
	cleanup();
	vi.clearAllMocks();
});

it("loads live admin data and sends cycle creation to Apps Script", async () => {
	const user = userEvent.setup();
	render(<AdminDashboard />);
	expect(
		await screen.findByText("No evaluation periods found."),
	).toBeInTheDocument();

	await user.click(
		screen.getByRole("button", { name: "Create Evaluation Period" }),
	);
	await user.type(screen.getByLabelText("Period name"), "Midterms");
	await user.click(screen.getByLabelText("Requirements and Planning"));
	await user.click(screen.getByRole("button", { name: "Create period" }));

	await waitFor(() => {
		expect(api.createEvaluationPeriod).toHaveBeenCalledWith({
			subject: "Capstone 1",
			name: "Midterms",
			categories: ["requirements-and-planning"],
		});
	});
});

it("shows backend errors instead of presenting empty data as success", async () => {
	api.listEvaluationPeriods.mockRejectedValue(new Error("Session expired."));
	render(<AdminDashboard />);

	expect(await screen.findByRole("alert")).toHaveTextContent(
		"Session expired.",
	);
});
