import { afterEach, expect, it, vi } from "vitest";

afterEach(() => {
	vi.unstubAllEnvs();
	vi.unstubAllGlobals();
	vi.resetModules();
});

it("sends writes to the server proxy without a client-side write flag", async () => {
	const fetchMock = vi.fn().mockResolvedValue(
		new Response(JSON.stringify({ error: "Browser writes are disabled" }), {
			status: 403,
		}),
	);
	vi.stubGlobal("fetch", fetchMock);
	const api = await import("./peerTrackApi");

	await expect(
		api.registerStudent({ email: "student@cit.edu", studentId: "S123456" }),
	).rejects.toThrow("HTTP 403");
	expect(fetchMock).toHaveBeenCalledWith(
		"/api/peertrack",
		expect.objectContaining({
			method: "POST",
			headers: { "Content-Type": "application/json" },
		}),
	);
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

it("deduplicates identical in-flight protected read requests", async () => {
	const storage = new Map([["peertrack.accessToken", "session-token"]]);
	vi.stubGlobal("sessionStorage", {
		getItem: (key: string) => storage.get(key) ?? null,
		setItem: (key: string, value: string) => storage.set(key, value),
		removeItem: (key: string) => storage.delete(key),
	});
	let resolveResponse!: (response: Response) => void;
	const responsePromise = new Promise<Response>((resolve) => {
		resolveResponse = resolve;
	});
	const fetchMock = vi.fn().mockReturnValue(responsePromise);
	vi.stubGlobal("fetch", fetchMock);
	const api = await import("./peerTrackApi");

	const first = api.getCurrentStudent();
	const second = api.getCurrentStudent();
	expect(fetchMock).toHaveBeenCalledTimes(1);

	resolveResponse(
		new Response(
			JSON.stringify({
				success: true,
				data: {
					studentId: "student-1",
					name: "Maya Chen",
					email: "maya@cit.edu",
					subject: "Capstone 1",
					section: "A",
					teamCode: "TEAM-1",
					role: "STUDENT",
				},
			}),
			{ status: 200 },
		),
	);
	await expect(Promise.all([first, second])).resolves.toHaveLength(2);
});

it("requests all cycle results in one combined read", async () => {
	const storage = new Map([["peertrack.accessToken", "session-token"]]);
	vi.stubGlobal("sessionStorage", {
		getItem: (key: string) => storage.get(key) ?? null,
		setItem: (key: string, value: string) => storage.set(key, value),
		removeItem: (key: string) => storage.delete(key),
	});
	const fetchMock = vi.fn().mockResolvedValue(
		new Response(
			JSON.stringify({
				success: true,
				data: [
					{
						cycleId: "cycle-1",
						subject: "Capstone 1",
						period: "Midterms",
						submittedEvaluationCount: 0,
						students: [],
					},
				],
			}),
			{ status: 200 },
		),
	);
	vi.stubGlobal("fetch", fetchMock);
	const api = await import("./peerTrackApi");

	const results = await api.getCycleResultsForCycles(["cycle-1"]);

	expect(results).toHaveLength(1);
	expect(fetchMock).toHaveBeenCalledTimes(1);
	expect(
		JSON.parse(fetchMock.mock.calls[0]?.[1]?.body as string),
	).toMatchObject({
		action: "admin.results.all",
		cycleIds: ["cycle-1"],
		accessToken: "session-token",
	});
});

it("uses the returned session token for protected period requests", async () => {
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

it("authenticates faculty through the Faculty ID endpoint and stores its session token", async () => {
	const storage = new Map<string, string>();
	vi.stubGlobal("sessionStorage", {
		getItem: (key: string) => storage.get(key) ?? null,
		setItem: (key: string, value: string) => storage.set(key, value),
		removeItem: (key: string) => storage.delete(key),
	});
	const fetchMock = vi.fn().mockResolvedValue(
		new Response(
			JSON.stringify({
				success: true,
				data: {
					accessToken: "faculty-session",
					expiresAt: "2030-01-01T00:00:00.000Z",
					student: {
						studentId: "FACULTY:216",
						name: "Ralph Laviste",
						email: "",
						subject: "",
						section: "",
						teamCode: "",
						role: "ADMIN",
					},
				},
			}),
			{ status: 200 },
		),
	);
	vi.stubGlobal("fetch", fetchMock);
	const api = await import("./peerTrackApi");

	await api.loginFaculty({ facultyId: "216", password: "example-pass" });

	expect(JSON.parse(fetchMock.mock.calls[0]?.[1]?.body as string)).toEqual({
		action: "auth.facultyLogin",
		facultyId: "216",
		password: "example-pass",
	});
	expect(storage.get("peertrack.accessToken")).toBe("faculty-session");
});

it("clears the local session before waiting for server-side logout", async () => {
	const storage = new Map<string, string>();
	vi.stubGlobal("sessionStorage", {
		getItem: (key: string) => storage.get(key) ?? null,
		setItem: (key: string, value: string) => storage.set(key, value),
		removeItem: (key: string) => storage.delete(key),
	});
	let finishLogout!: (response: Response) => void;
	const logoutResponse = new Promise<Response>((resolve) => {
		finishLogout = resolve;
	});
	const fetchMock = vi
		.fn()
		.mockResolvedValueOnce(
			new Response(
				JSON.stringify({
					success: true,
					data: {
						accessToken: "faculty-session",
						expiresAt: "2030-01-01T00:00:00.000Z",
						student: {
							studentId: "FACULTY:216",
							name: "Ralph Laviste",
							email: "",
							subject: "",
							section: "",
							teamCode: "",
							role: "ADMIN",
						},
					},
				}),
				{ status: 200 },
			),
		)
		.mockReturnValueOnce(logoutResponse);
	vi.stubGlobal("fetch", fetchMock);
	const api = await import("./peerTrackApi");

	await api.loginFaculty({ facultyId: "216", password: "example-pass" });
	const logout = api.logoutStudent();

	expect(api.hasAccessToken()).toBe(false);
	expect(storage.has("peertrack.accessToken")).toBe(false);

	finishLogout(
		new Response(JSON.stringify({ success: true, data: { message: "Signed out." } }), {
			status: 200,
		}),
	);
	await logout;
});

it("surfaces API validation errors", async () => {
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
