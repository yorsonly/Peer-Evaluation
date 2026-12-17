// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, expect, it } from "vitest";
import AdminDashboard from "./AdminDashboard";

const originalShowModal = Object.getOwnPropertyDescriptor(
	HTMLDialogElement.prototype,
	"showModal",
);
const originalClose = Object.getOwnPropertyDescriptor(
	HTMLDialogElement.prototype,
	"close",
);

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
});

afterEach(() => {
	cleanup();
	if (originalShowModal) {
		Object.defineProperty(
			HTMLDialogElement.prototype,
			"showModal",
			originalShowModal,
		);
	} else {
		Reflect.deleteProperty(HTMLDialogElement.prototype, "showModal");
	}
	if (originalClose) {
		Object.defineProperty(HTMLDialogElement.prototype, "close", originalClose);
	} else {
		Reflect.deleteProperty(HTMLDialogElement.prototype, "close");
	}
});

it("requires a category and adds a period with its selected category", async () => {
	const user = userEvent.setup();
	render(<AdminDashboard />);

	await user.click(
		screen.getByRole("button", { name: "Create Evaluation Period" }),
	);
	await user.type(screen.getByLabelText("Period name"), "Midterms");
	await user.click(screen.getByRole("button", { name: "Create period" }));
	expect(screen.getByRole("alert")).toHaveTextContent(
		"Select at least one evaluation category.",
	);

	await user.click(screen.getByLabelText("Documentation"));
	await user.click(screen.getByRole("button", { name: "Create period" }));

	const periodRow = screen.getByRole("row", {
		name: /Capstone 1 Midterms Documentation Closed Open period/,
	});
	expect(periodRow).toBeInTheDocument();
});

it("prevents two open periods for one subject and keeps the closed period listed", async () => {
	const user = userEvent.setup();
	render(<AdminDashboard />);

	await user.click(
		screen.getByRole("button", { name: "Create Evaluation Period" }),
	);
	await user.type(screen.getByLabelText("Period name"), "Midterms");
	await user.click(screen.getByLabelText("Documentation"));
	await user.click(screen.getByRole("button", { name: "Create period" }));

	let midtermsRow = screen.getByRole("row", {
		name: /Capstone 1 Midterms Documentation Closed Open period/,
	});
	await user.click(
		within(midtermsRow).getByRole("button", { name: "Open period" }),
	);
	let actionDialog = screen.getByRole("dialog");
	expect(actionDialog).toHaveTextContent("Open evaluation period?");
	await user.click(
		within(actionDialog).getByRole("button", { name: "Cancel" }),
	);
	expect(within(midtermsRow).getByText("Closed")).toBeInTheDocument();

	await user.click(
		within(midtermsRow).getByRole("button", { name: "Open period" }),
	);
	actionDialog = screen.getByRole("dialog");
	await user.click(
		within(actionDialog).getByRole("button", { name: "Open period" }),
	);

	await user.click(
		screen.getByRole("button", { name: "Create Evaluation Period" }),
	);
	await user.type(screen.getByLabelText("Period name"), "Finals");
	await user.click(screen.getByLabelText("Software"));
	await user.click(screen.getByRole("button", { name: "Create period" }));

	const finalsRow = screen.getByRole("row", {
		name: /Capstone 1 Finals Software Closed Open period/,
	});
	await user.click(
		within(finalsRow).getByRole("button", { name: "Open period" }),
	);
	actionDialog = screen.getByRole("dialog");
	await user.click(
		within(actionDialog).getByRole("button", { name: "Open period" }),
	);
	expect(within(actionDialog).getByRole("alert")).toHaveTextContent(
		"Another Capstone 1 evaluation period is already open.",
	);
	expect(within(finalsRow).getByText("Closed")).toBeInTheDocument();
	await user.click(
		within(actionDialog).getByRole("button", { name: "Cancel" }),
	);

	midtermsRow = screen.getByRole("row", {
		name: /Capstone 1 Midterms Documentation Open Close period/,
	});
	await user.click(
		within(midtermsRow).getByRole("button", { name: "Close period" }),
	);
	actionDialog = screen.getByRole("dialog");
	await user.click(
		within(actionDialog).getByRole("button", { name: "Close period" }),
	);
	await user.click(
		within(finalsRow).getByRole("button", { name: "Open period" }),
	);
	actionDialog = screen.getByRole("dialog");
	await user.click(
		within(actionDialog).getByRole("button", { name: "Open period" }),
	);

	expect(within(midtermsRow).getByText("Closed")).toBeInTheDocument();
	expect(
		within(
			screen.getByRole("row", {
				name: /Capstone 1 Finals Software Open Close period/,
			}),
		).getByText("Open"),
	).toBeInTheDocument();
});

it("rejects a duplicate period name for the same subject", async () => {
	const user = userEvent.setup();
	render(<AdminDashboard />);

	await user.click(
		screen.getByRole("button", { name: "Create Evaluation Period" }),
	);
	await user.type(screen.getByLabelText("Period name"), "Midterms");
	await user.click(screen.getByLabelText("Documentation"));
	await user.click(screen.getByRole("button", { name: "Create period" }));

	await user.click(
		screen.getByRole("button", { name: "Create Evaluation Period" }),
	);
	await user.type(screen.getByLabelText("Period name"), "midterms");
	await user.click(screen.getByLabelText("Software"));
	await user.click(screen.getByRole("button", { name: "Create period" }));

	expect(screen.getByRole("alert")).toHaveTextContent(
		"A period with this name already exists for the subject.",
	);
	expect(screen.getAllByRole("row")).toHaveLength(2);
});

it("deletes an evaluation period only after confirmation", async () => {
	const user = userEvent.setup();
	render(<AdminDashboard />);

	await user.click(
		screen.getByRole("button", { name: "Create Evaluation Period" }),
	);
	await user.type(screen.getByLabelText("Period name"), "Midterms");
	await user.click(screen.getByLabelText("Documentation"));
	await user.click(screen.getByRole("button", { name: "Create period" }));

	const periodRow = screen.getByRole("row", {
		name: /Capstone 1 Midterms Documentation Closed/,
	});
	await user.click(screen.getByRole("button", { name: "Delete Midterms" }));
	let deleteDialog = screen.getByRole("dialog");
	expect(deleteDialog).toHaveTextContent("Delete evaluation period?");
	await user.click(
		within(deleteDialog).getByRole("button", { name: "Cancel" }),
	);
	expect(periodRow).toBeInTheDocument();

	await user.click(screen.getByRole("button", { name: "Delete Midterms" }));
	deleteDialog = screen.getByRole("dialog");
	await user.click(
		within(deleteDialog).getByRole("button", { name: "Delete period" }),
	);

	expect(periodRow).not.toBeInTheDocument();
	expect(
		screen.getByText(/No periods in this preview yet/),
	).toBeInTheDocument();
});

it("shows sample groups, members, and ratings by period and category", async () => {
	const user = userEvent.setup();
	render(<AdminDashboard />);

	await user.click(
		screen.getByRole("button", { name: "Group & student results" }),
	);
	await user.click(
		screen.getByRole("button", { name: /Team Aurora.*Capstone 1.*3 members/ }),
	);
	expect(screen.getByRole("heading", { name: "Group members" })).toBeVisible();
	expect(
		screen.queryByRole("heading", { name: "Team Aurora" }),
	).not.toBeInTheDocument();
	await user.click(screen.getByRole("button", { name: "← Back to group" }));
	expect(screen.getByRole("heading", { name: "Select a group" })).toBeVisible();

	await user.click(
		screen.getByRole("button", { name: /Team Aurora.*Capstone 1.*3 members/ }),
	);

	await user.click(screen.getByRole("button", { name: /Maya Chen/ }));
	expect(screen.getByRole("heading", { name: "Maya Chen" })).toBeVisible();
	expect(screen.getByRole("columnheader", { name: "Self" })).toBeVisible();
	expect(
		screen.getByRole("columnheader", { name: "Groupmates" }),
	).toBeVisible();
	expect(
		screen.getByRole("row", {
			name: /MidtermsCapstone 1 Documentation 8.40 8.10 2/,
		}),
	).toBeVisible();
	expect(
		screen.getByRole("row", {
			name: /FinalsCapstone 1 Research 8.20 8.60 2/,
		}),
	).toBeVisible();

	expect(screen.getByText("8.40")).toBeVisible();
	expect(
		screen.queryByRole("button", {
			name: "View self rating for Documentation in Midterms",
		}),
	).not.toBeInTheDocument();

	await user.click(
		screen.getByRole("button", {
			name: "View groupmate ratings for Documentation in Midterms",
		}),
	);
	const ratingDialog = screen.getByRole("dialog");
	expect(
		within(ratingDialog).getByRole("heading", { name: "Groupmate ratings" }),
	).toBeVisible();
	expect(within(ratingDialog).getByText("Liam Reyes")).toBeVisible();
	expect(within(ratingDialog).getByText("Noah Lim")).toBeVisible();
	expect(within(ratingDialog).getByText("8.00 / 10")).toBeVisible();
	expect(within(ratingDialog).getByText("8.20 / 10")).toBeVisible();
});
