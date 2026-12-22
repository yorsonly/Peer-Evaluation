// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import {
	act,
	cleanup,
	render,
	screen,
	waitFor,
	within,
} from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type {
	CycleResults,
	EvaluationPeriod,
	StudentGroup,
} from "./api/peerTrackApi";

const api = vi.hoisted(() => ({
	createEvaluationPeriod: vi.fn(),
	getCycleResults: vi.fn(),
	getCycleResultsForCycles: vi.fn(),
	listAdminGroups: vi.fn(),
	listEvaluationPeriods: vi.fn(),
	setEvaluationPeriodStatus: vi.fn(),
}));

vi.mock("./api/peerTrackApi", () => ({
	createEvaluationPeriod: api.createEvaluationPeriod,
	getCycleResults: api.getCycleResults,
	getCycleResultsForCycles: api.getCycleResultsForCycles,
	listAdminGroups: api.listAdminGroups,
	listEvaluationPeriods: api.listEvaluationPeriods,
	setEvaluationPeriodStatus: api.setEvaluationPeriodStatus,
}));

import AdminDashboard from "./AdminDashboard";

function deferred<T>() {
	let resolve!: (value: T) => void;
	const promise = new Promise<T>((resolvePromise) => {
		resolve = resolvePromise;
	});
	return { promise, resolve };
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
	api.listEvaluationPeriods.mockResolvedValue([]);
	api.listAdminGroups.mockResolvedValue([]);
	api.getCycleResults.mockResolvedValue({
		cycleId: "cycle-1",
		subject: "Capstone 1",
		period: "Midterms",
		submittedEvaluationCount: 0,
		students: [],
	});
	api.getCycleResultsForCycles.mockResolvedValue([]);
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

it("shows period skeletons during initial loading and period creation", async () => {
	const periodsRequest = deferred<EvaluationPeriod[]>();
	const createRequest = deferred<EvaluationPeriod>();
	api.listEvaluationPeriods.mockReturnValueOnce(periodsRequest.promise);
	api.createEvaluationPeriod.mockReturnValue(createRequest.promise);

	const user = userEvent.setup();
	render(<AdminDashboard />);
	expect(
		await screen.findByRole("status", { name: "Loading administrator data" }),
	).toBeInTheDocument();
	expect(screen.getByRole("table")).toHaveAttribute("aria-busy", "true");

	await act(async () => {
		periodsRequest.resolve([]);
	});
	await screen.findByText("No evaluation periods found.");
	await user.click(
		screen.getByRole("button", { name: "Create Evaluation Period" }),
	);
	await user.type(screen.getByLabelText("Period name"), "Midterms");
	await user.click(screen.getByLabelText("Requirements and Planning"));
	await user.click(screen.getByRole("button", { name: "Create period" }));

	expect(
		await screen.findByRole("button", { name: "Creating…" }),
	).toBeDisabled();
	expect(screen.getByRole("table")).toHaveAttribute("aria-busy", "true");
	await act(async () => {
		createRequest.resolve({
			id: "cycle-1",
			subject: "Capstone 1",
			name: "Midterms",
			categories: ["requirements-and-planning"],
			status: "Closed",
		});
	});
	await screen.findByText("No evaluation periods found.");
});

it("shows skeletons while opening, closing, and archiving periods", async () => {
	const closedPeriod: EvaluationPeriod = {
		id: "cycle-1",
		subject: "Capstone 1",
		name: "Midterms",
		categories: ["requirements-and-planning"],
		status: "Closed",
	};
	const openPeriod = { ...closedPeriod, status: "Open" as const };
	const openingRequest = deferred<void>();
	const closingRequest = deferred<void>();
	const archiveRequest = deferred<void>();
	api.listEvaluationPeriods
		.mockResolvedValueOnce([closedPeriod])
		.mockResolvedValueOnce([openPeriod])
		.mockResolvedValueOnce([closedPeriod])
		.mockResolvedValueOnce([]);
	api.setEvaluationPeriodStatus
		.mockReturnValueOnce(openingRequest.promise)
		.mockReturnValueOnce(closingRequest.promise)
		.mockReturnValueOnce(archiveRequest.promise);

	const user = userEvent.setup();
	render(<AdminDashboard />);
	await screen.findByRole("button", { name: "Open period" });

	await user.click(screen.getByRole("button", { name: "Open period" }));
	let dialog = screen.getByRole("dialog", {
		name: "Open evaluation period?",
	});
	await user.click(within(dialog).getByRole("button", { name: "Open period" }));
	expect(
		await within(dialog).findByRole("button", { name: "Updating…" }),
	).toBeDisabled();
	expect(screen.getByRole("table")).toHaveAttribute("aria-busy", "true");
	await act(async () => {
		openingRequest.resolve();
	});

	await screen.findByRole("button", { name: "Close period" });
	await user.click(screen.getByRole("button", { name: "Close period" }));
	dialog = screen.getByRole("dialog", {
		name: "Close evaluation period?",
	});
	await user.click(
		within(dialog).getByRole("button", { name: "Close period" }),
	);
	expect(
		await within(dialog).findByRole("button", { name: "Updating…" }),
	).toBeDisabled();
	expect(screen.getByRole("table")).toHaveAttribute("aria-busy", "true");
	await act(async () => {
		closingRequest.resolve();
	});

	await screen.findByRole("button", { name: "Archive Midterms" });
	await user.click(screen.getByRole("button", { name: "Archive Midterms" }));
	dialog = screen.getByRole("dialog", {
		name: "Archive evaluation period?",
	});
	await user.click(
		within(dialog).getByRole("button", { name: "Archive period" }),
	);
	expect(
		await within(dialog).findByRole("button", { name: "Archiving…" }),
	).toBeDisabled();
	expect(screen.getByRole("table")).toHaveAttribute("aria-busy", "true");
	await act(async () => {
		archiveRequest.resolve();
	});
	await screen.findByText("No evaluation periods found.");
});

it("shows periods, groups, and ratings as each response arrives", async () => {
	const cycle: EvaluationPeriod = {
		id: "cycle-1",
		subject: "Capstone 1",
		name: "Midterms",
		categories: ["requirements-and-planning"],
		status: "Closed",
	};
	const groupRequest = deferred<StudentGroup[]>();
	const resultsRequest = deferred<CycleResults[]>();
	api.listEvaluationPeriods.mockResolvedValue([cycle]);
	api.listAdminGroups.mockReturnValue(groupRequest.promise);
	api.getCycleResultsForCycles.mockReturnValue(resultsRequest.promise);

	const user = userEvent.setup();
	render(<AdminDashboard />);
	expect(await screen.findByText("Midterms")).toBeInTheDocument();
	expect(api.listAdminGroups).not.toHaveBeenCalled();
	expect(api.getCycleResultsForCycles).not.toHaveBeenCalled();

	await user.click(
		screen.getByRole("button", { name: "Group & student results" }),
	);
	expect(
		await screen.findByRole("status", { name: "Loading student groups" }),
	).toBeInTheDocument();
	const group: StudentGroup = {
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
	};
	await act(async () => {
		groupRequest.resolve([group]);
	});

	await user.click(await screen.findByRole("button", { name: /Team One/ }));
	await user.click(await screen.findByRole("button", { name: /Alex Santos/ }));
	const detail = screen.getByRole("region", {
		name: "Group and student details",
	});
	expect(within(detail).getByRole("table")).toHaveAttribute(
		"aria-busy",
		"true",
	);

	await act(async () => {
		resultsRequest.resolve([
			{
				cycleId: "cycle-1",
				subject: "Capstone 1",
				period: "Midterms",
				submittedEvaluationCount: 1,
				students: [
				{
					studentId: "student-2",
					name: "Alex Santos",
					groupCode: "TEAM-1",
					peerAverage: 7.5,
					selfRating: 7,
					raterCount: 1,
					categories: [
						{
							category: "requirements-and-planning",
							categoryAverage: 8.5,
							selfRating: 7,
							raterCount: 1,
						},
					],
				},
				],
			},
		]);
	});
	expect(await within(detail).findByText("7.00")).toBeInTheDocument();
});
