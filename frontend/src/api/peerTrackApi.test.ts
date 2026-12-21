import { afterEach, expect, it, vi } from "vitest";

afterEach(() => {
	vi.unstubAllEnvs();
	vi.unstubAllGlobals();
	vi.resetModules();
});

it("keeps browser writes disabled by default", async () => {
	vi.stubEnv("VITE_PEERTRACK_BROWSER_WRITES_ENABLED", "false");
	const fetchMock = vi.fn();
	vi.stubGlobal("fetch", fetchMock);
	const api = await import("./peerTrackApi");

	expect(api.browserWritesEnabled()).toBe(false);
	await expect(
		api.registerStudent({ email: "student@cit.edu", studentId: "S123456" }),
	).rejects.toThrow("Browser database writes are disabled");
	expect(fetchMock).not.toHaveBeenCalled();
});

it("checks backend health through the same API proxy", async () => {
	const fetchMock = vi.fn().mockResolvedValue(
		new Response(
			JSON.stringify({
				success: true,
				message: "PeerTrack API is healthy.",
				database: "Copy of PeerEvaluationDB",
				environment: "test",
			}),
			{ status: 200 },
		),
	);
	vi.stubGlobal("fetch", fetchMock);
	const api = await import("./peerTrackApi");

	await api.checkBackendConnection();

	expect(fetchMock).toHaveBeenCalledWith("/api/peertrack?action=health");
});

it("uses the returned session token for protected period requests", async () => {
	vi.stubEnv("VITE_PEERTRACK_BROWSER_WRITES_ENABLED", "true");
	const fetchMock = vi
		.fn()
		.mockResolvedValueOnce(
			new Response(
				JSON.stringify({
					success: true,
					data: {
						accessToken: "session-token",
						expiresAt: "2026-12-17T12:00:00.000Z",
						student: {
							studentId: "student-1",
							name: "Maya Chen",
							email: "maya@cit.edu",
							subject: "Capstone 1",
							section: "A",
							teamCode: "TEAM-1",
							role: "ADMIN",
						},
					},
				}),
				{ status: 200 },
			),
		)
		.mockResolvedValueOnce(
			new Response(
				JSON.stringify({
					success: true,
					data: [
						{
							id: "cycle-1",
							subject: "Capstone 1",
							name: "Midterms",
							categories: ["documentation"],
							status: "Closed",
						},
					],
				}),
				{ status: 200 },
			),
		);
	vi.stubGlobal("fetch", fetchMock);

	const api = await import("./peerTrackApi");
	await api.loginStudent({ email: "maya@cit.edu", password: "example-pass" });
	const periods = await api.listEvaluationPeriods();

	expect(periods[0]?.name).toBe("Midterms");
	expect(
		JSON.parse(fetchMock.mock.calls[1]?.[1]?.body as string),
	).toMatchObject({
		action: "admin.cycles.list",
		accessToken: "session-token",
	});
	expect(fetchMock.mock.calls[0]?.[0]).toBe("/api/peertrack");
	expect(fetchMock.mock.calls[1]?.[0]).toBe("/api/peertrack");
	expect(fetchMock.mock.calls[0]?.[1]?.headers).toEqual({
		"Content-Type": "application/json",
	});
});

it("surfaces API validation errors", async () => {
	vi.stubEnv("VITE_PEERTRACK_BROWSER_WRITES_ENABLED", "true");
	vi.stubGlobal(
		"fetch",
		vi.fn().mockResolvedValue(
			new Response(
				JSON.stringify({
					success: false,
					error: { code: "VALIDATION", message: "Select a category." },
				}),
				{ status: 200 },
			),
		),
	);

	const api = await import("./peerTrackApi");
	await expect(
		api.registerStudent({ email: "student@cit.edu", studentId: "S123456" }),
	).rejects.toThrow("Select a category.");
});

it("registers with email and Student ID and changes the temporary PIN after login", async () => {
	vi.stubEnv("VITE_PEERTRACK_BROWSER_WRITES_ENABLED", "true");
	const student = {
		studentId: "student-1",
		name: "Maya Chen",
		email: "maya@cit.edu",
		subject: "Capstone 1",
		section: "A",
		teamCode: "TEAM-1",
		role: "STUDENT" as const,
	};
	const fetchMock = vi
		.fn()
		.mockResolvedValueOnce(
			new Response(
				JSON.stringify({
					success: true,
					data: {
						message: "Check your CIT-U email for your Peer Evaluation PIN.",
					},
				}),
				{ status: 200 },
			),
		)
		.mockResolvedValueOnce(
			new Response(
				JSON.stringify({
					success: true,
					data: {
						accessToken: "session-token",
						expiresAt: "2026-12-17T12:00:00.000Z",
						student,
						mustChangePassword: true,
					},
				}),
				{ status: 200 },
			),
		)
		.mockResolvedValueOnce(
			new Response(JSON.stringify({ success: true, data: { student } }), {
				status: 200,
			}),
		);
	vi.stubGlobal("fetch", fetchMock);
	const api = await import("./peerTrackApi");

	await api.registerStudent({ email: "maya@cit.edu", studentId: "S123456" });
	const login = await api.loginStudent({
		email: "maya@cit.edu",
		password: "12345678",
	});
	const updatedStudent = await api.changeStudentPassword({
		newPassword: "a-better-password",
	});

	expect(login.mustChangePassword).toBe(true);
	expect(updatedStudent).toEqual(student);
	expect(
		JSON.parse(fetchMock.mock.calls[0]?.[1]?.body as string),
	).toMatchObject({
		action: "auth.register",
		email: "maya@cit.edu",
		studentId: "S123456",
	});
	expect(
		JSON.parse(fetchMock.mock.calls[2]?.[1]?.body as string),
	).toMatchObject({
		action: "auth.changePassword",
		accessToken: "session-token",
		newPassword: "a-better-password",
	});
});

it("sends saved cycle-question answers with the signed-in session", async () => {
	vi.stubEnv("VITE_PEERTRACK_BROWSER_WRITES_ENABLED", "true");
	const fetchMock = vi
		.fn()
		.mockResolvedValueOnce(
			new Response(
				JSON.stringify({
					success: true,
					data: {
						accessToken: "session-token",
						expiresAt: "2026-12-17T12:00:00.000Z",
						student: {
							studentId: "student-1",
							name: "Maya Chen",
							email: "maya@cit.edu",
							subject: "Capstone 1",
							section: "A",
							teamCode: "TEAM-1",
							role: "STUDENT",
						},
					},
				}),
				{ status: 200 },
			),
		)
		.mockResolvedValueOnce(
			new Response(
				JSON.stringify({
					success: true,
					data: {
						id: "evaluation-1",
						cycleId: "cycle-1",
						targetId: "student-2",
						status: "DRAFT",
						answers: [{ cycleQuestionId: "cq-1", answer: 8.5 }],
					},
				}),
				{ status: 200 },
			),
		);
	vi.stubGlobal("fetch", fetchMock);

	const api = await import("./peerTrackApi");
	await api.loginStudent({ email: "maya@cit.edu", password: "example-pass" });
	await api.saveEvaluationDraft({
		cycleId: "cycle-1",
		targetId: "student-2",
		answers: [{ cycleQuestionId: "cq-1", answer: 8.5 }],
	});

	expect(
		JSON.parse(fetchMock.mock.calls[1]?.[1]?.body as string),
	).toMatchObject({
		action: "evaluations.saveDraft",
		accessToken: "session-token",
		cycleId: "cycle-1",
		targetId: "student-2",
		answers: [{ cycleQuestionId: "cq-1", answer: 8.5 }],
	});
	expect(fetchMock.mock.calls[0]?.[0]).toBe("/api/peertrack");
	expect(fetchMock.mock.calls[1]?.[0]).toBe("/api/peertrack");
});
