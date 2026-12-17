// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { afterEach, expect, it, vi } from "vitest";
import App from "./App";

afterEach(() => {
	cleanup();
	vi.unstubAllGlobals();
});

it("collects final feedback before showing the answer review", async () => {
	class ResizeObserverMock {
		observe() {}
		disconnect() {}
		unobserve() {}
	}
	vi.stubGlobal("ResizeObserver", ResizeObserverMock);
	vi.stubGlobal("matchMedia", () => ({ matches: false }));

	const user = userEvent.setup();
	render(
		<MemoryRouter>
			<App />
		</MemoryRouter>,
	);

	await user.type(screen.getByLabelText("Email address"), "student@test.dev");
	await user.type(screen.getByLabelText("Password"), "peertrack123");
	await user.click(screen.getByRole("button", { name: "Sign in" }));
	await user.click(screen.getByRole("button", { name: /Alex Santos/ }));

	for (let question = 0; question < 30; question += 1) {
		fireEvent.change(screen.getByRole("slider"), {
			target: { value: "5" },
		});
		await user.click(
			screen.getByRole("button", {
				name: question % 10 === 9 ? "Save and continue" : "Next",
			}),
		);
	}

	expect(
		screen.getByRole("heading", {
			name: "What else would you like to share about this teammate?",
		}),
	).toBeInTheDocument();

	await user.click(screen.getByRole("button", { name: "Save and continue" }));
	expect(screen.getByRole("alert")).toHaveTextContent(
		"A short explanation is required because the average rating is below 7.5.",
	);

	await user.type(
		screen.getByLabelText("Final feedback (required)"),
		"Alex contributed consistently.",
	);
	await user.click(screen.getByRole("button", { name: "Save and continue" }));

	expect(screen.getByText("Overall average")).toBeInTheDocument();
	expect(
		screen.getByText("Alex contributed consistently."),
	).toBeInTheDocument();
});
