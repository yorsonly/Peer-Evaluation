const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const vm = require("node:vm");

const sourceRoot = __dirname;
const oldCycleQuestionHeaders = [
	"CYCLE ID",
	"QUESTION ID",
	"CATEGORY",
	"POSITION",
	"QUESTION TEXT SNAPSHOT",
];
const ratingHeaders = [
	"RATING ID",
	"CYCLE ID",
	"EVALUATOR ID",
	"TARGET ID",
	"QUESTION ID",
	"ANSWER",
	"EVALUATION ID",
	"CYCLE QUESTION ID",
	"UPDATED AT",
];

function createHarness(initialTabs = {}) {
	let uuid = 0;
	const sheets = new Map();
	const spreadsheet = {
		getName: () => "PeerTrack test workbook",
		getSheetByName(name) {
			return sheets.get(name) ?? null;
		},
		insertSheet(name) {
			if (sheets.has(name)) throw new Error(`Sheet already exists: ${name}`);
			const sheet = new FakeSheet(name);
			sheets.set(name, sheet);
			return sheet;
		},
		getSheets() {
			return [...sheets.values()];
		},
	};
	for (const [name, data] of Object.entries(initialTabs)) {
		const sheet = spreadsheet.insertSheet(name);
		sheet.setData(data);
	}

	const properties = {
		APP_ENV: "test",
		SPREADSHEET_ID: "test-sheet-id",
		TEST_SPREADSHEET_ID: "test-sheet-id",
		PRODUCTION_SPREADSHEET_ID: "production-sheet-id",
		DEV_TEST_CONFIRMATION:
			"I CONFIRM THIS IS A NON-PRODUCTION SPREADSHEET",
	};
	const logs = [];
	const emailCalls = [];
	const mailState = { error: null };
	const context = {
		console,
		Logger: { log: (...values) => logs.push(values.join(" ")) },
		LockService: {
			getScriptLock: () => ({ waitLock() {}, releaseLock() {} }),
		},
		PropertiesService: {
			getScriptProperties: () => ({
				getProperty: (key) => properties[key] ?? null,
				setProperty: (key, value) => {
					properties[key] = value;
				},
				deleteProperty: (key) => {
					delete properties[key];
				},
			}),
		},
		SpreadsheetApp: {
			openById(id) {
				if (id !== properties.SPREADSHEET_ID) {
					throw new Error("Unexpected spreadsheet ID.");
				}
				return spreadsheet;
			},
		},
		Utilities: {
			getUuid: () => `uuid-${++uuid}`,
			base64Decode: (base64) => Buffer.from(base64, "base64"),
			newBlob: (bytes, contentType, name) => ({ bytes, contentType, name }),
		},
		HtmlService: {
			createHtmlOutput(html) {
				return {
					html,
					addMetaTag() {
						return this;
					},
					setTitle(title) {
						this.title = title;
						return this;
					},
				};
			},
		},
		CacheService: {
			getScriptCache: () => ({
				get() {
					return null;
				},
				put() {},
				remove() {},
			}),
		},
		ScriptApp: { getService: () => ({ getUrl: () => "https://example.test/exec" }) },
		MailApp: {
			sendEmail(options) {
				emailCalls.push(options);
				if (mailState.error) throw mailState.error;
			},
		},
	};
	vm.createContext(context);
	for (const filename of ["sheets.gs", "Code.gs", "auth.gs"]) {
		vm.runInContext(
			fs.readFileSync(path.join(sourceRoot, filename), "utf8"),
			context,
			{ filename },
		);
	}
	return { context, spreadsheet, properties, sheets, logs, emailCalls, mailState };
}

class FakeSheet {
	constructor(name) {
		this.name = name;
		this.rows = [];
	}

	setData(rows) {
		this.rows = rows.map((row) => row.slice());
	}

	getName() {
		return this.name;
	}

	getLastColumn() {
		return this.rows[0]?.length ?? 0;
	}

	getLastRow() {
		for (let index = this.rows.length - 1; index >= 0; index -= 1) {
			if (this.rows[index].some((value) => value !== "" && value != null)) {
				return index + 1;
			}
		}
		return 0;
	}

	getRange(row, column, rowCount = 1, columnCount = 1) {
		return new FakeRange(this, row, column, rowCount, columnCount);
	}

	deleteRow(rowNumber) {
		this.rows.splice(rowNumber - 1, 1);
	}
}

class FakeRange {
	constructor(sheet, row, column, rowCount, columnCount) {
		this.sheet = sheet;
		this.row = row;
		this.column = column;
		this.rowCount = rowCount;
		this.columnCount = columnCount;
	}

	getValues() {
		return Array.from({ length: this.rowCount }, (_, rowOffset) =>
			Array.from({ length: this.columnCount }, (_, columnOffset) =>
				this.sheet.rows[this.row - 1 + rowOffset]?.[
					this.column - 1 + columnOffset
				] ?? "",
			),
		);
	}

	setValues(values) {
		values.forEach((valueRow, rowOffset) => {
			const rowIndex = this.row - 1 + rowOffset;
			this.sheet.rows[rowIndex] ??= [];
			valueRow.forEach((value, columnOffset) => {
				this.sheet.rows[rowIndex][this.column - 1 + columnOffset] = value;
			});
		});
	}
}

function createCanonicalSheets(harness) {
	harness.context.setupPeerTrackSheets();
	return harness.spreadsheet;
}

function writeRows(sheet, headers, rows) {
	sheet.setData([headers, ...rows]);
}

function seedQuestionBank(sheet, includePositions = true) {
	const headers = [
		"QUESTION ID",
		"CATEGORY",
		"QUESTION TEXT",
		"TYPE",
		"POSITION",
		"ACTIVE",
	];
	const rows = [];
	const categories = [
		["Requirements and Planning", "Q001"],
		["Design and Development", "Q011"],
		["Final Software Project Completion", "Q021"],
		["Research", "Q031"],
	];
	for (const [category, firstId] of categories) {
		const start = Number(firstId.slice(1));
		for (let index = 0; index < 10; index += 1) {
			rows.push([
				`Q${String(start + index).padStart(3, "0")}`,
				category,
				`${category} question ${index + 1}`,
				"RATING",
				includePositions ? index + 1 : "",
				true,
			]);
		}
	}
	rows.push([
		"Q041",
		"Overall Feedback",
		"Share overall feedback",
		"TEXT",
		includePositions ? 1 : "",
		true,
	]);
	writeRows(sheet, headers, rows);
}

function seedRoster(sheet, groupCode = "TEAM-1") {
	const headers = [
		"NAME",
		"STUDENT ID",
		"COURSE",
		"SECTION",
		"TEAM CODE",
		"EMAIL",
		"PASSWORD HASH",
		"ACCOUNT STATUS",
		"ROLE",
		"EMAIL VERIFIED AT",
		"VERIFY TOKEN HASH",
		"VERIFY EXPIRES AT",
		"VERIFY SENT AT",
		"PASSWORD CHANGE REQUIRED",
		"TEMPORARY PIN EXPIRES AT",
		"CREATED AT",
		"UPDATED AT",
	];
	writeRows(sheet, headers, [
		["Evaluator", "S1", "Capstone 1", "A", groupCode, "s1@cit.edu", "", "ACTIVE", "STUDENT", new Date(), "", "", "", "", "", new Date(), new Date()],
		["Target", "S2", "Capstone 1", "A", groupCode, "s2@cit.edu", "", "ACTIVE", "STUDENT", new Date(), "", "", "", "", "", new Date(), new Date()],
		["Third", "S3", "Capstone 1", "A", "OTHER-TEAM", "s3@cit.edu", "", "ACTIVE", "STUDENT", new Date(), "", "", "", "", "", new Date(), new Date()],
	]);
}

test("registration checks email and Student ID, emails a temporary PIN, and requires a new password", () => {
	const harness = createHarness();
	createCanonicalSheets(harness);
	seedRoster(harness.spreadsheet.getSheetByName("Students"));
	harness.properties.AUTH_ENABLED = "true";
	harness.properties.CITU_EMAIL_DOMAIN = "cit.edu";
	harness.context.digestToken_ = (value) => `digest:${value}`;
	harness.context.hashPassword_ = (value) => `hash:${value}`;
	harness.context.randomPin_ = () => "12345678";
	const seededStudent = harness.context.findRecord_("Students", "STUDENT ID", "S1", true);
	harness.context.updateRecord_("Students", seededStudent._rowNumber, {
		NAME: "Maya Chen",
	});

	assert.throws(
		() =>
			harness.context.registerStudent_({
				email: "s2@cit.edu",
				studentId: "S1",
			}),
		(error) => error.apiCode === "EMAIL_IN_USE",
	);

	const result = harness.context.registerStudent_({
		email: "maya@cit.edu",
		studentId: "S1",
	});

	assert.equal(result.success, true);
	assert.match(result.data.message, /PIN/);
	assert.equal(harness.emailCalls.length, 1);
	assert.equal(harness.emailCalls[0].to, "maya@cit.edu");
	assert.equal(harness.emailCalls[0].subject, "Your Peer Evaluation account PIN");
	assert.match(harness.emailCalls[0].body, /Hello Maya Chen,/);
	assert.match(harness.emailCalls[0].body, /Your PIN: 12345678/);
	assert.match(harness.emailCalls[0].body, /expires in 30 minutes/);
	assert.match(
		harness.emailCalls[0].body,
		/https:\/\/peerevaluation-two\.vercel\.app\//,
	);
	assert.match(harness.emailCalls[0].htmlBody, /Your PIN/);
	assert.match(harness.emailCalls[0].htmlBody, /12345678/);
	assert.match(
		harness.emailCalls[0].htmlBody,
		/href="https:\/\/peerevaluation-two\.vercel\.app\/"/,
	);
	assert.match(harness.emailCalls[0].htmlBody, /Sign in with your PIN/);
	assert.match(harness.emailCalls[0].htmlBody, /src="cid:WILLogo"/);
	assert.equal(harness.emailCalls[0].inlineImages.WILLogo.name, "WILLogo.png");
	assert.match(harness.emailCalls[0].htmlBody, /<td style="width:72px;vertical-align:middle;text-align:right;">/);
	assert.doesNotMatch(harness.emailCalls[0].body, /token=/);

	const student = harness.context.findRecord_("Students", "STUDENT ID", "S1", true);
	assert.equal(student.EMAIL, "maya@cit.edu");
	assert.equal(student["PASSWORD HASH"], "hash:12345678");
	assert.equal(student["PASSWORD CHANGE REQUIRED"], true);
	assert.ok(
		new Date(student["TEMPORARY PIN EXPIRES AT"]).getTime() > Date.now(),
	);
	assert.ok(student["EMAIL VERIFIED AT"]);

	assert.throws(
		() =>
			harness.context.registerStudent_({
				email: "unknown@cit.edu",
				studentId: "UNKNOWN",
			}),
		(error) => error.apiCode === "STUDENT_NOT_FOUND" &&
			/Account doesn't exist\. If eligible, please contact the WIL NAS\./.test(error.message),
	);
	assert.equal(harness.emailCalls.length, 1);
});

test("faculty plaintext passwords are checked server-side and ADMIN sessions stay validated", () => {
	const harness = createHarness({
		Faculty: [
			["FacultyID", "FullName", "Password", "Role"],
			[216, "Ralph Laviste", 216, "ADMIN"],
		],
	});
	createCanonicalSheets(harness);
	harness.context.digestToken_ = (value) => `digest:${value}`;
	harness.context.randomToken_ = () => "a".repeat(64);

	harness.properties.AUTH_ENABLED = "true";
	const login = harness.context.dispatchApi_({
		action: "auth.facultyLogin",
		facultyId: "216",
		password: "216",
	});
	assert.equal(login.data.student.name, "Ralph Laviste");
	assert.equal(login.data.student.role, "ADMIN");
	assert.doesNotMatch(JSON.stringify(login), /Password|hash/);
	assert.equal(
		harness.context.getAllRecords_("Faculty")[0].Password,
		undefined,
	);
	assert.equal(
		harness.context.requireAdmin_(login.data.accessToken).studentId,
		"FACULTY:216",
	);
	assert.throws(
		() => harness.context.dispatchApi_({
			action: "student.profile",
			accessToken: login.data.accessToken,
		}),
		(error) => error.apiCode === "FORBIDDEN",
	);
	assert.throws(
		() => harness.context.loginFaculty_({ facultyId: "216", password: "wrong" }),
		(error) => error.apiCode === "UNAUTHORIZED",
	);
});

test("temporary PIN login expires and restricts the session until a different password is set", () => {
	const harness = createHarness();
	createCanonicalSheets(harness);
	seedRoster(harness.spreadsheet.getSheetByName("Students"));
	harness.properties.AUTH_ENABLED = "true";
	harness.context.digestToken_ = (value) => `digest:${value}`;
	harness.context.hashPassword_ = (value) => `hash:${value}`;
	harness.context.verifyPassword_ = (password, hash) => hash === `hash:${password}`;
	harness.context.randomToken_ = () => "a".repeat(64);

	const student = harness.context.findRecord_("Students", "STUDENT ID", "S1", true);
	harness.context.updateRecord_("Students", student._rowNumber, {
		"PASSWORD HASH": "hash:12345678",
		"PASSWORD CHANGE REQUIRED": true,
		"TEMPORARY PIN EXPIRES AT": new Date(Date.now() - 1000),
	});

	assert.throws(
		() =>
			harness.context.loginStudent_({
				email: "s1@cit.edu",
				password: "12345678",
			}),
		(error) => error.apiCode === "PIN_EXPIRED",
	);

	harness.context.updateRecord_("Students", student._rowNumber, {
		"TEMPORARY PIN EXPIRES AT": new Date(Date.now() + 30 * 60 * 1000),
	});
	const login = harness.context.loginStudent_({
		email: "s1@cit.edu",
		password: "12345678",
	});
	assert.equal(login.data.mustChangePassword, true);
	assert.throws(
		() => harness.context.getSessionStudent_(login.data.accessToken),
		(error) => error.apiCode === "PASSWORD_CHANGE_REQUIRED",
	);
	assert.throws(
		() =>
			harness.context.changeStudentPassword_({
				accessToken: login.data.accessToken,
				newPassword: "12345678",
			}),
		/Choose a password different from your temporary PIN/,
	);

	const changed = harness.context.changeStudentPassword_({
		accessToken: login.data.accessToken,
		newPassword: "a-better-password",
	});
	assert.equal(changed.success, true);
	assert.equal(
		harness.context.findRecord_("Students", "STUDENT ID", "S1", true)[
			"PASSWORD CHANGE REQUIRED"
		],
		false,
	);
	assert.equal(
		harness.context.getSessionStudent_(login.data.accessToken).studentId,
		"S1",
	);

	assert.throws(
		() =>
			harness.context.changeStudentPassword_({
				accessToken: login.data.accessToken,
				currentPassword: "wrong-password",
				newPassword: "another-better-password",
			}),
		/Your current password is incorrect/,
	);

	const profileChanged = harness.context.changeStudentPassword_({
		accessToken: login.data.accessToken,
		currentPassword: "a-better-password",
		newPassword: "another-better-password",
	});
	assert.equal(profileChanged.success, true);
	assert.equal(
		harness.context.findRecord_("Students", "STUDENT ID", "S1", true)[
			"PASSWORD HASH"
		],
		"hash:another-better-password",
	);
});

test("verification links render a branded HTML response instead of raw JSON", () => {
	const harness = createHarness();
	harness.properties.AUTH_ENABLED = "true";
	const output = harness.context.doGet({
		parameter: { action: "auth.verify", token: "" },
	});

	assert.equal(output.title, "Verification link unavailable");
	assert.match(output.html, /Peer Evaluation/);
	assert.match(output.html, /A verification token is required/);
	assert.doesNotMatch(output.html, /"success":false/);
});

test("canonical names are used and compact legacy tabs are reported, never read", () => {
	const harness = createHarness({
		"Question Bank": [["QUESTION ID"]],
		QuestionBank: [["OLD QUESTION ID"]],
		"Evaluation Cycles": [["CYCLE ID"]],
		EvaluationCycles: [["OLD CYCLE ID"]],
		"Results Summary": [["CYCLE ID"]],
		ResultsSummary: [["OLD CYCLE ID"]],
	});
	const report = harness.context.setupPeerTrackSheets();

	assert.equal(harness.context.getSheet_("Question Bank").getName(), "Question Bank");
	assert.throws(
		() => harness.context.getSheet_("QuestionBank"),
		/Non-canonical sheet name/,
	);
	assert.deepEqual(JSON.parse(JSON.stringify(report.preservedLegacySheets)), [
		{ canonical: "Question Bank", legacy: "QuestionBank" },
		{ canonical: "Evaluation Cycles", legacy: "EvaluationCycles" },
		{ canonical: "Results Summary", legacy: "ResultsSummary" },
	]);
	for (const name of ["QuestionBank", "EvaluationCycles", "ResultsSummary"]) {
		assert.ok(harness.spreadsheet.getSheetByName(name));
	}
});

test("setup does not create a canonical tab beside a legacy-only tab", () => {
	const harness = createHarness({ QuestionBank: [["QUESTION ID"]] });
	const report = harness.context.setupPeerTrackSheets();

	assert.equal(harness.spreadsheet.getSheetByName("Question Bank"), null);
	assert.deepEqual(JSON.parse(JSON.stringify(report.blockedSheets)), [
		{
			sheet: "Question Bank",
			reason:
				"A legacy sheet exists; setup will not create a duplicate canonical tab automatically.",
		},
	]);
	assert.throws(
		() => harness.context.getSheet_("Question Bank"),
		/Legacy sheet QuestionBank is preserved but is not used/,
	);
});

test("CycleQuestions migration appends IDs, resolves only unique references, and is idempotent", () => {
	const existingRatingRef = "keep-this-id";
	const harness = createHarness({
		CycleQuestions: [
			oldCycleQuestionHeaders,
			["old-cycle", "Q001", "DOCUMENTATION", 1, "old snapshot"],
			["ambiguous-cycle", "Q777", "SOFTWARE", 1, "old snapshot A"],
			["ambiguous-cycle", "Q777", "SOFTWARE", 2, "old snapshot B"],
			["kept-cycle", "Q005", "DOCUMENTATION", 2, "keep ID", existingRatingRef],
		],
		Ratings: [
			ratingHeaders,
			["R1", "old-cycle", "S1", "S2", "Q001", 8, "", "", ""],
			["R2", "ambiguous-cycle", "S1", "S2", "Q777", 7, "", "", ""],
			["R3", "missing-cycle", "S1", "S2", "Q900", 6, "", "", ""],
			["R4", "kept-cycle", "S1", "S2", "Q005", 9, "", "wrong-existing-id", ""],
		],
		"Question Bank": [["QUESTION ID"]],
		"Evaluation Cycles": [["CYCLE ID"]],
	});
	harness.context.setupPeerTrackSheets();
	const cycleSheet = harness.spreadsheet.getSheetByName("CycleQuestions");
	const originalValues = cycleSheet.getRange(2, 1, 4, 5).getValues();
	assert.deepEqual(originalValues, [
		["old-cycle", "Q001", "DOCUMENTATION", 1, "old snapshot"],
		["ambiguous-cycle", "Q777", "SOFTWARE", 1, "old snapshot A"],
		["ambiguous-cycle", "Q777", "SOFTWARE", 2, "old snapshot B"],
		["kept-cycle", "Q005", "DOCUMENTATION", 2, "keep ID"],
	]);

	const first = harness.context.migrateCycleQuestionIds();
	const migrated = harness.context.getAllRecords_("CycleQuestions");
	const ratingRows = harness.context.getAllRecords_("Ratings");
	assert.equal(first.generatedCycleQuestionIds, 3);
	assert.equal(first.repairedRatingReferences, 1);
	assert.equal(first.unresolvedRatingReferences.length, 2);
	assert.equal(first.inconsistentRatingReferences.length, 1);
	assert.equal(first.readyForNewEvaluations, false);
	assert.equal(first.legacyRowsForReview.length, 4);
	assert.deepEqual(
		cycleSheet.getRange(2, 1, 4, 5).getValues(),
		originalValues,
		"existing row values and row order remain unchanged",
	);
	assert.equal(new Set(migrated.map((row) => row["CYCLE QUESTION ID"])).size, 4);
	assert.equal(migrated[3]["CYCLE QUESTION ID"], existingRatingRef);
	assert.ok(migrated.every((row) => row["MIGRATION STATUS"] === "LEGACY_REVIEW"));
	assert.equal(ratingRows[0]["CYCLE QUESTION ID"], migrated[0]["CYCLE QUESTION ID"]);
	assert.equal(ratingRows[1]["CYCLE QUESTION ID"], "");
	assert.equal(ratingRows[2]["CYCLE QUESTION ID"], "");
	assert.equal(ratingRows[3]["CYCLE QUESTION ID"], "wrong-existing-id");

	const second = harness.context.migrateCycleQuestionIds();
	assert.equal(second.generatedCycleQuestionIds, 0);
	assert.equal(second.repairedRatingReferences, 0);
	assert.deepEqual(
		harness.context.getAllRecords_("CycleQuestions").map((row) => row["CYCLE QUESTION ID"]),
		migrated.map((row) => row["CYCLE QUESTION ID"]),
	);
});

test("migration and setup refuse unsafe script properties", () => {
	const harness = createHarness();
	harness.properties.PRODUCTION_SPREADSHEET_ID = "test-sheet-id";
	assert.throws(() => harness.context.setupPeerTrackSheets(), /dedicated test spreadsheet/);
	harness.properties.PRODUCTION_SPREADSHEET_ID = "production-sheet-id";
	harness.properties.AUTH_ENABLED = "true";
	assert.throws(() => harness.context.migrateCycleQuestionIds(), /AUTH_ENABLED unset/);
});

test("email diagnostic sends once to its configured test inbox without logging secrets", () => {
	const harness = createHarness();
	harness.properties.EMAIL_DIAGNOSTIC_RECIPIENT = "peertrack-test@example.edu";

	const result = harness.context.testPeerTrackEmailService();

	assert.equal(result.success, true);
	assert.equal(result.acceptedByMailApp, true);
	assert.equal(result.deliveryConfirmed, undefined);
	assert.equal(harness.emailCalls.length, 1);
	assert.equal(harness.emailCalls[0].to, "peertrack-test@example.edu");
	assert.equal(harness.emailCalls[0].subject, "[PeerTrack TEST] Email service diagnostic");
	assert.doesNotMatch(harness.emailCalls[0].body, /token=|https?:\/\//);
	assert.match(harness.logs.join("\n"), /acceptedByMailApp/);
	assert.doesNotMatch(harness.logs.join("\n"), /peertrack-test@example\.edu/);
});

test("email diagnostic reports MailApp errors and refuses non-test configuration", () => {
	const harness = createHarness();
	harness.properties.EMAIL_DIAGNOSTIC_RECIPIENT = "peertrack-test@example.edu";
	harness.mailState.error = new Error(
		"Permission denied for owner@example.edu https://example.test/?token=do-not-log",
	);

	const result = harness.context.testPeerTrackEmailService();

	assert.equal(result.success, false);
	assert.equal(result.acceptedByMailApp, false);
	assert.match(result.error, /Permission denied/);
	assert.doesNotMatch(harness.logs.join("\n"), /owner@example\.edu|do-not-log|https:\/\//);
	assert.equal(harness.emailCalls.length, 1);

	harness.properties.SPREADSHEET_ID = "production-sheet-id";
	assert.throws(
		() => harness.context.testPeerTrackEmailService(),
		/restricted to the explicitly confirmed test project/,
	);
	assert.equal(harness.emailCalls.length, 1);
});

test("new cycles snapshot 40 rating questions and optional text feedback with unique IDs", () => {
	const harness = createHarness();
	createCanonicalSheets(harness);
	seedQuestionBank(harness.spreadsheet.getSheetByName("Question Bank"));
	const cycle = harness.context.createCycle_(
		{
			subject: "Capstone 1",
			name: "Cycle one",
			categories: ["requirements-and-planning", "design-and-development"],
		},
		{ studentId: "admin-1" },
	);
	const questions = harness.context
		.getAllRecords_("CycleQuestions")
		.filter((row) => row["CYCLE ID"] === cycle.data.id);
	const numeric = questions.filter((row) => row.TYPE === "RATING");
	const feedback = questions.filter((row) => row.TYPE === "TEXT");

	assert.equal(questions.length, 21);
	assert.equal(numeric.length, 20);
	assert.equal(feedback.length, 1);
	assert.equal(feedback[0]["QUESTION ID"], "Q041");
	assert.equal(feedback[0].REQUIRED, false);
	assert.ok(numeric.every((row) => row.REQUIRED === true));
	assert.equal(new Set(questions.map((row) => row["CYCLE QUESTION ID"])).size, 21);
	assert.equal(
		numeric.some((row) => row["QUESTION ID"] === "Q041"),
		false,
	);
	assert.ok(questions.every((row) => row["MIGRATION STATUS"] === "ACTIVE"));
});

test("blank Question Bank positions are inferred from preserved sheet order", () => {
	const harness = createHarness();
	createCanonicalSheets(harness);
	const questionBank = harness.spreadsheet.getSheetByName("Question Bank");
	seedQuestionBank(questionBank, false);

	const cycle = harness.context.createCycle_(
		{
			subject: "Capstone 1",
			name: "Position fallback",
			categories: ["requirements-and-planning"],
		},
		{ studentId: "admin-1" },
	);
	const snapshots = harness.context
		.getAllRecords_("CycleQuestions")
		.filter((row) => row["CYCLE ID"] === cycle.data.id);
	const ratings = snapshots.filter((row) => row.TYPE === "RATING");
	const feedback = snapshots.find((row) => row.TYPE === "TEXT");

	assert.deepEqual(
		ratings.map((row) => row.POSITION),
		Array.from({ length: 10 }, (_, index) => index + 1),
	);
	assert.equal(feedback.POSITION, 1);
	assert.ok(
		questionBank.rows
			.slice(1)
			.every((row) => row[4] === ""),
		"position fallback must not write back to the Question Bank",
	);
});

test("matches an open cycle to student roster courses with a course-code prefix", () => {
	const harness = createHarness();
	createCanonicalSheets(harness);
	seedQuestionBank(harness.spreadsheet.getSheetByName("Question Bank"));
	seedRoster(harness.spreadsheet.getSheetByName("Students"));
	for (const studentId of ["S1", "S2"]) {
		const student = harness.context.findRecord_(
			"Students",
			"STUDENT ID",
			studentId,
			false,
		);
		harness.context.updateRecord_("Students", student._rowNumber, {
			COURSE: "CS441 | Software Engineering 2",
		});
	}

	const cycle = harness.context.createCycle_(
		{
			subject: "Software Engineering 2",
			name: "Open testing period",
			categories: ["final-software-project-completion", "research"],
		},
		{ studentId: "admin-1" },
	);
	harness.context.setCycleStatus_(
		{ cycleId: cycle.data.id, status: "OPEN" },
		{ studentId: "admin-1" },
	);
	const student = {
		studentId: "S1",
		subject: "CS441 | Software Engineering 2",
	};

	const dashboard = harness.context.getStudentEvaluationDashboard_(student);
	assert.equal(dashboard.cycle.id, cycle.data.id);
	assert.deepEqual(
		dashboard.group.members.map((member) => member.studentId),
		["S1", "S2"],
	);
	const questions = harness.context.listCycleQuestionsForStudent_(
		cycle.data.id,
		student,
	);
	const ratingQuestion = questions.find((question) => question.type === "RATING");
	const evaluation = harness.context.getEvaluationForStudent_(
		cycle.data.id,
		"S2",
		student,
	);
	assert.equal(evaluation.status, "NOT_STARTED");
	harness.context.saveEvaluationDraft_(
		{
			cycleId: cycle.data.id,
			targetId: "S2",
			answers: [{ cycleQuestionId: ratingQuestion.id, answer: 8 }],
		},
		student,
	);
	assert.equal(
		harness.context.getEvaluationForStudent_(cycle.data.id, "S2", student)
			.status,
		"DRAFT",
	);
	const combinedDashboard =
		harness.context.getStudentEvaluationDashboard_(student);
	assert.equal(combinedDashboard.questions.length > 0, true);
	assert.equal(combinedDashboard.drafts.length, 1);
	assert.equal(combinedDashboard.drafts[0].status, "DRAFT");
});

test("drafts update, ratings validate, optional feedback is excluded from averages, and submitted evaluations lock", () => {
	const harness = createHarness();
	createCanonicalSheets(harness);
	seedQuestionBank(harness.spreadsheet.getSheetByName("Question Bank"));
	seedRoster(harness.spreadsheet.getSheetByName("Students"));
	const cycle = harness.context.createCycle_(
		{
			subject: "Capstone 1",
			name: "Cycle two",
			categories: ["requirements-and-planning", "design-and-development"],
		},
		{ studentId: "admin-1" },
	);
	harness.context.setCycleStatus_(
		{ cycleId: cycle.data.id, status: "OPEN" },
		{ studentId: "admin-1" },
	);
	const student = { studentId: "S1", subject: "Capstone 1" };
	const questions = harness.context.validateActiveCycleQuestions_(cycle.data.id);
	const ratings = questions.filter((row) => row.TYPE === "RATING");
	const feedback = questions.find((row) => row.TYPE === "TEXT");

	assert.throws(
		() =>
			harness.context.saveEvaluationDraft_(
				{
					cycleId: cycle.data.id,
					targetId: "S2",
					answers: [{ cycleQuestionId: ratings[0]["CYCLE QUESTION ID"], answer: 8.25 }],
				},
				student,
			),
		/0.1 increments/,
	);
	const partial = [{ cycleQuestionId: ratings[0]["CYCLE QUESTION ID"], answer: 8.5 }];
	harness.context.saveEvaluationDraft_(
		{ cycleId: cycle.data.id, targetId: "S2", answers: partial },
		student,
	);
	harness.context.saveEvaluationDraft_(
		{
			cycleId: cycle.data.id,
			targetId: "S2",
			answers: [{ ...partial[0], answer: 9.0 }],
		},
		student,
	);
	assert.equal(harness.context.getAllRecords_("Ratings").length, 1);
	assert.equal(harness.context.getAllRecords_("Ratings")[0].ANSWER, 9);
	assert.equal(
		harness.context.getEvaluationForStudent_(cycle.data.id, "S2", student).answers[0].answer,
		9,
	);
	assert.throws(
		() => harness.context.submitEvaluation_({ cycleId: cycle.data.id, targetId: "S2" }, student),
		/required rating question/,
	);
	assert.throws(
		() =>
			harness.context.submitEvaluation_(
				{ cycleId: cycle.data.id, targetId: "S1" },
				student,
			),
		/cannot rate themselves/,
	);
	assert.throws(
		() =>
			harness.context.saveEvaluationDraft_(
				{
					cycleId: cycle.data.id,
					targetId: "S3",
					answers: [{ cycleQuestionId: ratings[0]["CYCLE QUESTION ID"], answer: 8 }],
				},
				student,
			),
		/limited to students in the same project group/,
	);
});

test("feedback is optional at a high average and required below 7.5 without entering results", () => {
	const harness = createHarness();
	createCanonicalSheets(harness);
	seedQuestionBank(harness.spreadsheet.getSheetByName("Question Bank"));
	seedRoster(harness.spreadsheet.getSheetByName("Students"));
	const cycle = harness.context.createCycle_(
		{
			subject: "Capstone 1",
			name: "Cycle three",
			categories: ["requirements-and-planning", "design-and-development"],
		},
		{ studentId: "admin-1" },
	);
	harness.context.setCycleStatus_(
		{ cycleId: cycle.data.id, status: "OPEN" },
		{ studentId: "admin-1" },
	);
	const student = { studentId: "S1", subject: "Capstone 1" };
	const questions = harness.context.validateActiveCycleQuestions_(cycle.data.id);
	const answers = (rating, feedback) =>
		questions.map((question) => ({
			cycleQuestionId: question["CYCLE QUESTION ID"],
			answer: question.TYPE === "TEXT" ? feedback : rating,
		}));
	assert.throws(
		() =>
			harness.context.submitEvaluation_(
				{
					cycleId: cycle.data.id,
					targetId: "S2",
					answers: answers(7.4, ""),
				},
				student,
			),
		/Overall feedback is required when the average is below 7.5/,
	);
	const submitted = harness.context.submitEvaluation_(
		{
			cycleId: cycle.data.id,
			targetId: "S2",
			answers: answers(8, ""),
		},
		student,
	);
	assert.equal(submitted.data.status, "SUBMITTED");
	assert.throws(
		() =>
			harness.context.saveEvaluationDraft_(
				{
					cycleId: cycle.data.id,
					targetId: "S2",
					answers: answers(9, "later edit"),
				},
				student,
			),
		/Submitted evaluations cannot be edited/,
	);
	const result = harness.context.calculateCycleResults_(cycle.data.id);
	const combinedResults =
		harness.context.calculateCycleResultsForCycles_([cycle.data.id]);
	assert.equal(combinedResults.length, 1);
	assert.equal(combinedResults[0].submittedEvaluationCount, 1);
	const target = result.students.find((item) => item.studentId === "S2");
	assert.equal(target.peerAverage, 8);
	assert.equal(target.selfRating, null);
	assert.equal(result.submittedEvaluationCount, 1);
	assert.equal(
		harness.context.getAllRecords_("Ratings").some((row) => row["QUESTION ID"] === "Q041"),
		true,
		"feedback row is stored but excluded from numeric result mapping",
	);
});

test("submission rejects identical category averages across completed peer evaluations", () => {
	const harness = createHarness();
	createCanonicalSheets(harness);
	seedQuestionBank(harness.spreadsheet.getSheetByName("Question Bank"));
	seedRoster(harness.spreadsheet.getSheetByName("Students"));
	const thirdStudent = harness.context.findRecord_(
		"Students",
		"STUDENT ID",
		"S3",
		false,
	);
	harness.context.updateRecord_("Students", thirdStudent._rowNumber, {
		"TEAM CODE": "TEAM-1",
	});
	const cycle = harness.context.createCycle_(
		{
			subject: "Capstone 1",
			name: "Rating distribution",
			categories: ["requirements-and-planning", "design-and-development"],
		},
		{ studentId: "admin-1" },
	);
	harness.context.setCycleStatus_(
		{ cycleId: cycle.data.id, status: "OPEN" },
		{ studentId: "admin-1" },
	);
	const student = { studentId: "S1", subject: "Capstone 1" };
	const questions = harness.context.validateActiveCycleQuestions_(cycle.data.id);
	const ratingQuestions = questions.filter((question) => question.TYPE === "RATING");
	const categoryAnswers = (targetRatings) =>
		questions.map((question) => ({
			cycleQuestionId: question["CYCLE QUESTION ID"],
			answer:
				question.TYPE === "TEXT"
					? ""
					: targetRatings[harness.context.normalizeCategory_(question.CATEGORY)],
		}));

	assert.equal(
		harness.context.submitEvaluation_(
			{
				cycleId: cycle.data.id,
				targetId: "S2",
				answers: categoryAnswers({
					REQUIREMENTSANDPLANNING: 8,
					DESIGNANDDEVELOPMENT: 8,
				}),
			},
			student,
		).data.status,
		"SUBMITTED",
		"an incomplete group may submit interim evaluations",
	);

	const sameAverageAnswers = categoryAnswers({
		REQUIREMENTSANDPLANNING: 8,
		DESIGNANDDEVELOPMENT: 9,
	});
	const requirementsQuestions = ratingQuestions.filter(
		(question) =>
			harness.context.normalizeCategory_(question.CATEGORY) ===
			"REQUIREMENTSANDPLANNING",
	);
	sameAverageAnswers.find(
		(answer) =>
			answer.cycleQuestionId === requirementsQuestions[0]["CYCLE QUESTION ID"],
	).answer = 8.1;
	sameAverageAnswers.find(
		(answer) =>
			answer.cycleQuestionId === requirementsQuestions[1]["CYCLE QUESTION ID"],
	).answer = 7.9;
	assert.throws(
		() =>
			harness.context.submitEvaluation_(
				{
					cycleId: cycle.data.id,
					targetId: "S3",
					answers: sameAverageAnswers,
				},
				student,
			),
		/Requirements and Planning: Please distribute your ratings within each evaluation category\. You cannot assign the exact same rating to all group members\./,
		"equal category averages block submission even when individual answers differ",
	);

	const differentRatingAnswers = categoryAnswers({
		REQUIREMENTSANDPLANNING: 8,
		DESIGNANDDEVELOPMENT: 9,
	});
	const changedRating = ratingQuestions.find(
		(question) =>
			harness.context.normalizeCategory_(question.CATEGORY) ===
			"REQUIREMENTSANDPLANNING",
	);
	differentRatingAnswers.find(
		(answer) => answer.cycleQuestionId === changedRating["CYCLE QUESTION ID"],
	).answer = 8.1;
	assert.equal(
		harness.context.submitEvaluation_(
			{
				cycleId: cycle.data.id,
				targetId: "S3",
				answers: differentRatingAnswers,
			},
			student,
		).data.status,
		"SUBMITTED",
		"decimal differences are retained without rounding category averages",
	);
});

test("wrong subject, closed cycle, duplicate evaluations, and submitted edits are rejected", () => {
	const harness = createHarness();
	createCanonicalSheets(harness);
	seedQuestionBank(harness.spreadsheet.getSheetByName("Question Bank"));
	seedRoster(harness.spreadsheet.getSheetByName("Students"));
	const cycle = harness.context.createCycle_(
		{
			subject: "Capstone 1",
			name: "Cycle four",
			categories: ["requirements-and-planning"],
		},
		{ studentId: "admin-1" },
	);
	const student = { studentId: "S1", subject: "Capstone 1" };
	const firstQuestion = harness.context
		.validateActiveCycleQuestions_(cycle.data.id)[0];
	assert.throws(
		() =>
			harness.context.saveEvaluationDraft_(
				{
					cycleId: cycle.data.id,
					targetId: "S2",
					answers: [{ cycleQuestionId: firstQuestion["CYCLE QUESTION ID"], answer: 7 }],
				},
				student,
			),
		/not open/,
	);
	assert.throws(
		() =>
			harness.context.listCycleQuestionsForStudent_(
				cycle.data.id,
				{ studentId: "S1", subject: "Capstone 2" },
			),
		/not for your subject/,
	);
	harness.context.setCycleStatus_(
		{ cycleId: cycle.data.id, status: "OPEN" },
		{ studentId: "admin-1" },
	);
	const answers = harness.context
		.validateActiveCycleQuestions_(cycle.data.id)
		.map((question) => ({
			cycleQuestionId: question["CYCLE QUESTION ID"],
			answer: question.TYPE === "TEXT" ? "" : 8,
		}));
	harness.context.saveEvaluationDraft_(
		{ cycleId: cycle.data.id, targetId: "S2", answers },
		student,
	);
	const duplicate = harness.context.appendRecord_("Evaluations", {
		"EVALUATION ID": "duplicate",
		"CYCLE ID": cycle.data.id,
		"EVALUATOR ID": "S1",
		"TARGET ID": "S2",
		STATUS: "DRAFT",
	});
	assert.ok(duplicate);
	assert.throws(
		() => harness.context.findEvaluationRecord_(cycle.data.id, "S1", "S2"),
		(error) => /Duplicate evaluations exist/.test(error.message),
	);
});

test("administrator APIs enforce admin role and student APIs require a session", () => {
	const harness = createHarness();
	harness.context.getSessionStudent_ = () => ({
		studentId: "S1",
		role: "STUDENT",
	});
	assert.throws(
		() => harness.context.requireAdmin_("token"),
		/Administrator access is required/,
	);
	harness.context.getSessionStudent_ = () => {
		throw harness.context.apiException_("UNAUTHORIZED", "Sign in is required.");
	};
	assert.throws(
		() =>
			harness.context.dispatchApi_({
				action: "student.groups.list",
				accessToken: "invalid-token",
			}),
		/Sign in is required/,
	);
});

test("schema validation fails with the missing canonical tab or required column", () => {
	const harness = createHarness({
		CycleQuestions: [oldCycleQuestionHeaders],
	});
	assert.throws(
		() => harness.context.getRecords_("CycleQuestions", false),
		/missing required columns: CYCLE QUESTION ID/,
	);
	assert.throws(
		() => harness.context.getSheet_("Evaluation Cycles"),
		/Required canonical sheet is missing/,
	);
});
