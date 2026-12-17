import { type FormEvent, useEffect, useRef, useState } from "react";

type CategoryId = "documentation" | "software" | "research";
type Subject = "Capstone 1" | "Capstone 2" | "Software Engineering";
type PeriodStatus = "Open" | "Closed";

type EvaluationPeriod = {
	id: string;
	subject: Subject;
	name: string;
	categories: CategoryId[];
	status: PeriodStatus;
};

type RatingSummary = {
	period: string;
	subject: Subject;
	category: CategoryId;
	selfAverage: number | null;
	groupmateAverage: number | null;
	groupmateScores: number[];
	raterCount: number;
};

type RatingSelection = {
	rating: RatingSummary;
	groupmateNames: string[];
};

type GroupMember = {
	id: string;
	name: string;
	email: string;
	studentNumber: string;
	ratings: RatingSummary[];
};

type StudentGroup = {
	id: string;
	name: string;
	subject: Subject;
	members: GroupMember[];
};

type SampleScore = {
	category: CategoryId;
	selfAverage: number;
	groupmateAverage: number;
	raterCount: number;
};

const subjects: Subject[] = [
	"Capstone 1",
	"Capstone 2",
	"Software Engineering",
];

const categories: { id: CategoryId; label: string }[] = [
	{ id: "documentation", label: "Documentation" },
	{ id: "software", label: "Software" },
	{ id: "research", label: "Research" },
];

function makeSampleRatings(
	subject: Subject,
	periods: { name: string; scores: SampleScore[] }[],
): RatingSummary[] {
	return periods.flatMap(({ name, scores }) =>
		scores.map((score) => ({
			period: name,
			subject,
			groupmateScores: Array.from({ length: score.raterCount }, (_, index) =>
				Number(
					(
						score.groupmateAverage +
						(index - (score.raterCount - 1) / 2) * 0.2
					).toFixed(1),
				),
			),
			...score,
		})),
	);
}

const previewGroups: StudentGroup[] = [
	{
		id: "team-aurora",
		name: "Team Aurora",
		subject: "Capstone 1",
		members: [
			{
				id: "maya-chen",
				name: "Maya Chen",
				email: "maya.chen@example.test",
				studentNumber: "S2026-0142",
				ratings: makeSampleRatings("Capstone 1", [
					{
						name: "Midterms",
						scores: [
							{
								category: "documentation",
								selfAverage: 8.4,
								groupmateAverage: 8.1,
								raterCount: 2,
							},
							{
								category: "software",
								selfAverage: 8.7,
								groupmateAverage: 8.5,
								raterCount: 2,
							},
						],
					},
					{
						name: "Finals",
						scores: [
							{
								category: "documentation",
								selfAverage: 9.1,
								groupmateAverage: 8.9,
								raterCount: 2,
							},
							{
								category: "software",
								selfAverage: 8.8,
								groupmateAverage: 9.2,
								raterCount: 2,
							},
							{
								category: "research",
								selfAverage: 8.2,
								groupmateAverage: 8.6,
								raterCount: 2,
							},
						],
					},
				]),
			},
			{
				id: "liam-reyes",
				name: "Liam Reyes",
				email: "liam.reyes@example.test",
				studentNumber: "S2026-0158",
				ratings: makeSampleRatings("Capstone 1", [
					{
						name: "Midterms",
						scores: [
							{
								category: "documentation",
								selfAverage: 7.8,
								groupmateAverage: 8.2,
								raterCount: 2,
							},
							{
								category: "software",
								selfAverage: 8.9,
								groupmateAverage: 8.6,
								raterCount: 2,
							},
						],
					},
					{
						name: "Finals",
						scores: [
							{
								category: "documentation",
								selfAverage: 8.3,
								groupmateAverage: 8.5,
								raterCount: 2,
							},
							{
								category: "software",
								selfAverage: 9.2,
								groupmateAverage: 9.0,
								raterCount: 2,
							},
							{
								category: "research",
								selfAverage: 8.1,
								groupmateAverage: 8.4,
								raterCount: 2,
							},
						],
					},
				]),
			},
			{
				id: "noah-lim",
				name: "Noah Lim",
				email: "noah.lim@example.test",
				studentNumber: "S2026-0191",
				ratings: makeSampleRatings("Capstone 1", [
					{
						name: "Midterms",
						scores: [
							{
								category: "documentation",
								selfAverage: 8.6,
								groupmateAverage: 8.8,
								raterCount: 2,
							},
							{
								category: "software",
								selfAverage: 8.1,
								groupmateAverage: 8.4,
								raterCount: 2,
							},
						],
					},
					{
						name: "Finals",
						scores: [
							{
								category: "documentation",
								selfAverage: 8.9,
								groupmateAverage: 9.1,
								raterCount: 2,
							},
							{
								category: "software",
								selfAverage: 8.4,
								groupmateAverage: 8.7,
								raterCount: 2,
							},
							{
								category: "research",
								selfAverage: 9.0,
								groupmateAverage: 8.8,
								raterCount: 2,
							},
						],
					},
				]),
			},
		],
	},
	{
		id: "team-pioneer",
		name: "Team Pioneer",
		subject: "Capstone 2",
		members: [
			{
				id: "ella-santos",
				name: "Ella Santos",
				email: "ella.santos@example.test",
				studentNumber: "S2026-0214",
				ratings: makeSampleRatings("Capstone 2", [
					{
						name: "Project Review",
						scores: [
							{
								category: "documentation",
								selfAverage: 8.5,
								groupmateAverage: 8.7,
								raterCount: 2,
							},
							{
								category: "software",
								selfAverage: 9.0,
								groupmateAverage: 8.8,
								raterCount: 2,
							},
							{
								category: "research",
								selfAverage: 8.6,
								groupmateAverage: 8.9,
								raterCount: 2,
							},
						],
					},
				]),
			},
			{
				id: "kai-mendoza",
				name: "Kai Mendoza",
				email: "kai.mendoza@example.test",
				studentNumber: "S2026-0233",
				ratings: makeSampleRatings("Capstone 2", [
					{
						name: "Project Review",
						scores: [
							{
								category: "documentation",
								selfAverage: 8.0,
								groupmateAverage: 8.3,
								raterCount: 2,
							},
							{
								category: "software",
								selfAverage: 8.7,
								groupmateAverage: 9.1,
								raterCount: 2,
							},
							{
								category: "research",
								selfAverage: 9.2,
								groupmateAverage: 8.9,
								raterCount: 2,
							},
						],
					},
				]),
			},
			{
				id: "zoe-rivera",
				name: "Zoe Rivera",
				email: "zoe.rivera@example.test",
				studentNumber: "S2026-0250",
				ratings: makeSampleRatings("Capstone 2", [
					{
						name: "Project Review",
						scores: [
							{
								category: "documentation",
								selfAverage: 8.8,
								groupmateAverage: 8.5,
								raterCount: 2,
							},
							{
								category: "software",
								selfAverage: 8.3,
								groupmateAverage: 8.6,
								raterCount: 2,
							},
							{
								category: "research",
								selfAverage: 9.1,
								groupmateAverage: 9.0,
								raterCount: 2,
							},
						],
					},
				]),
			},
		],
	},
	{
		id: "team-nova",
		name: "Team Nova",
		subject: "Software Engineering",
		members: [
			{
				id: "isla-torres",
				name: "Isla Torres",
				email: "isla.torres@example.test",
				studentNumber: "S2026-0312",
				ratings: makeSampleRatings("Software Engineering", [
					{
						name: "Sprint Evaluation",
						scores: [
							{
								category: "documentation",
								selfAverage: 8.3,
								groupmateAverage: 8.6,
								raterCount: 1,
							},
							{
								category: "software",
								selfAverage: 9.2,
								groupmateAverage: 8.9,
								raterCount: 1,
							},
							{
								category: "research",
								selfAverage: 8.0,
								groupmateAverage: 8.4,
								raterCount: 1,
							},
						],
					},
				]),
			},
			{
				id: "owen-park",
				name: "Owen Park",
				email: "owen.park@example.test",
				studentNumber: "S2026-0336",
				ratings: makeSampleRatings("Software Engineering", [
					{
						name: "Sprint Evaluation",
						scores: [
							{
								category: "documentation",
								selfAverage: 8.7,
								groupmateAverage: 8.5,
								raterCount: 1,
							},
							{
								category: "software",
								selfAverage: 8.8,
								groupmateAverage: 9.0,
								raterCount: 1,
							},
							{
								category: "research",
								selfAverage: 8.6,
								groupmateAverage: 8.2,
								raterCount: 1,
							},
						],
					},
				]),
			},
		],
	},
];

export default function AdminDashboard() {
	const [view, setView] = useState<"periods" | "results">("periods");
	const [periods, setPeriods] = useState<EvaluationPeriod[]>([]);
	const [createDialogOpen, setCreateDialogOpen] = useState(false);
	const [pendingPeriod, setPendingPeriod] = useState<EvaluationPeriod | null>(
		null,
	);
	const [pendingDeletePeriod, setPendingDeletePeriod] =
		useState<EvaluationPeriod | null>(null);
	const [selectedRating, setSelectedRating] = useState<RatingSelection | null>(
		null,
	);
	const groups = previewGroups;
	const [subject, setSubject] = useState<Subject>(subjects[0]);
	const [periodName, setPeriodName] = useState("");
	const [selectedCategories, setSelectedCategories] = useState<CategoryId[]>(
		[],
	);
	const [formError, setFormError] = useState("");
	const [periodActionError, setPeriodActionError] = useState("");
	const [groupSearch, setGroupSearch] = useState("");
	const [groupSubject, setGroupSubject] = useState<Subject | "All subjects">(
		"All subjects",
	);
	const [selectedGroupId, setSelectedGroupId] = useState<string | null>(null);
	const [selectedMemberId, setSelectedMemberId] = useState<string | null>(null);
	const createDialogRef = useRef<HTMLDialogElement>(null);
	const periodActionDialogRef = useRef<HTMLDialogElement>(null);
	const deleteDialogRef = useRef<HTMLDialogElement>(null);
	const ratingDialogRef = useRef<HTMLDialogElement>(null);

	useEffect(() => {
		const dialog = createDialogRef.current;
		if (!dialog) return;
		if (createDialogOpen && !dialog.open) dialog.showModal();
		if (!createDialogOpen && dialog.open) dialog.close();
	}, [createDialogOpen]);

	useEffect(() => {
		const dialog = periodActionDialogRef.current;
		if (!dialog) return;
		if (pendingPeriod && !dialog.open) dialog.showModal();
		if (!pendingPeriod && dialog.open) dialog.close();
	}, [pendingPeriod]);

	useEffect(() => {
		const dialog = deleteDialogRef.current;
		if (!dialog) return;
		if (pendingDeletePeriod && !dialog.open) dialog.showModal();
		if (!pendingDeletePeriod && dialog.open) dialog.close();
	}, [pendingDeletePeriod]);

	useEffect(() => {
		const dialog = ratingDialogRef.current;
		if (!dialog) return;
		if (selectedRating && !dialog.open) dialog.showModal();
		if (!selectedRating && dialog.open) dialog.close();
	}, [selectedRating]);

	const query = groupSearch.trim().toLowerCase();
	const filteredGroups = groups.filter(
		(group) =>
			(groupSubject === "All subjects" || group.subject === groupSubject) &&
			(!query ||
				group.name.toLowerCase().includes(query) ||
				group.members.some((member) =>
					member.name.toLowerCase().includes(query),
				)),
	);

	const selectedGroup =
		groups.find((group) => group.id === selectedGroupId) ?? null;
	const selectedMember =
		selectedGroup?.members.find((member) => member.id === selectedMemberId) ??
		null;

	function createPeriod(event: FormEvent<HTMLFormElement>) {
		event.preventDefault();
		const normalizedName = periodName.trim();
		if (!normalizedName) {
			setFormError("Enter an evaluation period name.");
			return;
		}
		if (selectedCategories.length === 0) {
			setFormError("Select at least one evaluation category.");
			return;
		}
		if (
			periods.some(
				(period) =>
					period.subject === subject &&
					period.name.toLowerCase() === normalizedName.toLowerCase(),
			)
		) {
			setFormError("A period with this name already exists for the subject.");
			return;
		}

		setPeriods((current) => [
			...current,
			{
				id: crypto.randomUUID(),
				subject,
				name: normalizedName,
				categories: categories
					.filter((category) => selectedCategories.includes(category.id))
					.map((category) => category.id),
				status: "Closed",
			},
		]);
		setPeriodName("");
		setSelectedCategories([]);
		setFormError("");
		setCreateDialogOpen(false);
	}

	function requestPeriodToggle(period: EvaluationPeriod) {
		setPeriodActionError("");
		setPendingPeriod(period);
	}

	function confirmPeriodToggle() {
		if (!pendingPeriod) return;
		const period = pendingPeriod;
		const nextStatus = period.status === "Open" ? "Closed" : "Open";
		if (
			nextStatus === "Open" &&
			periods.some(
				(candidate) =>
					candidate.id !== period.id &&
					candidate.subject === period.subject &&
					candidate.status === "Open",
			)
		) {
			setPeriodActionError(
				`Another ${period.subject} evaluation period is already open. Close it before opening this period.`,
			);
			return;
		}
		setPeriods((current) =>
			current.map((candidate) =>
				candidate.id === period.id
					? { ...candidate, status: nextStatus }
					: candidate,
			),
		);
		setPeriodActionError("");
		setPendingPeriod(null);
	}

	function confirmDeletePeriod() {
		if (!pendingDeletePeriod) return;
		setPeriods((current) =>
			current.filter((period) => period.id !== pendingDeletePeriod.id),
		);
		setPendingDeletePeriod(null);
	}

	return (
		<main className="workspace admin-workspace">
			<section className="admin-content">
				<p className="eyebrow">Administrator</p>
				<h1>Evaluation management</h1>
				<p className="muted admin-intro">
					Manage evaluation windows and review results by group and student.
				</p>

				<div className="admin-preview-notice">
					<strong>Preview only</strong>
					<span>
						Sample groups and ratings are for display only. Period changes are
						temporary; administrator authentication and server storage are not
						connected.
					</span>
				</div>

				<nav className="admin-tabs" aria-label="Admin sections">
					<button
						aria-pressed={view === "periods"}
						className={view === "periods" ? "active" : ""}
						onClick={() => setView("periods")}
						type="button"
					>
						Evaluation periods
					</button>
					<button
						aria-pressed={view === "results"}
						className={view === "results" ? "active" : ""}
						onClick={() => setView("results")}
						type="button"
					>
						Group &amp; student results
					</button>
				</nav>

				{view === "periods" ? (
					<div className="admin-section">
						<div className="admin-section-heading">
							<div>
								<h2>Evaluation periods</h2>
								<p className="muted">
									Closed periods remain listed for historical reference.
								</p>
							</div>
							<button
								aria-label="Create Evaluation Period"
								className="admin-create-trigger"
								onClick={() => {
									setFormError("");
									setCreateDialogOpen(true);
								}}
								type="button"
							>
								<svg
									aria-hidden="true"
									fill="none"
									height="22"
									viewBox="0 0 24 24"
									width="22"
								>
									<path
										d="M12 5v14M5 12h14"
										stroke="currentColor"
										strokeLinecap="round"
										strokeWidth="2"
									/>
								</svg>
								<span aria-hidden="true" className="admin-create-trigger-label">
									Create Evaluation Period
								</span>
							</button>
						</div>
						<div className="admin-table-wrap">
							<table className="admin-table">
								<thead>
									<tr>
										<th scope="col">Subject</th>
										<th scope="col">Period</th>
										<th scope="col">Categories</th>
										<th scope="col">Status</th>
										<th scope="col">Actions</th>
									</tr>
								</thead>
								<tbody>
									{periods.map((period) => (
										<tr key={period.id}>
											<td data-label="Subject">{period.subject}</td>
											<td data-label="Period">{period.name}</td>
											<td data-label="Categories">
												<div className="admin-category-list">
													{period.categories.map((id) => (
														<span key={id}>
															{categories.find((category) => category.id === id)
																?.label ?? id}
														</span>
													))}
												</div>
											</td>
											<td data-label="Status">
												<span
													className={`status-badge ${period.status.toLowerCase()}`}
												>
													{period.status}
												</span>
											</td>
											<td data-label="Actions">
												<div className="admin-row-actions">
													<button
														className="text-button admin-action"
														onClick={() => requestPeriodToggle(period)}
														type="button"
													>
														{period.status === "Open"
															? "Close period"
															: "Open period"}
													</button>
													<button
														aria-label={`Delete ${period.name}`}
														className="admin-delete-button"
														onClick={() => setPendingDeletePeriod(period)}
														type="button"
													>
														<svg
															aria-hidden="true"
															fill="none"
															height="18"
															viewBox="0 0 24 24"
															width="18"
														>
															<path
																d="M4 7h16M10 11v6m4-6v6M5 7l1 14h12l1-14M9 7V4h6v3"
																stroke="currentColor"
																strokeLinecap="round"
																strokeLinejoin="round"
																strokeWidth="1.6"
															/>
														</svg>
													</button>
												</div>
											</td>
										</tr>
									))}
									{periods.length === 0 && (
										<tr>
											<td className="admin-empty-row" colSpan={5}>
												No periods in this preview yet. Create one below to see
												it listed here.
											</td>
										</tr>
									)}
								</tbody>
							</table>
						</div>
					</div>
				) : (
					<div className="admin-section">
						<div className="admin-section-heading">
							<div>
								<h2>Group &amp; student results</h2>
								<p className="muted">
									Select a group, then a student to inspect self and groupmate
									ratings by period, subject, and category.
								</p>
							</div>
						</div>
						<div className="admin-results-toolbar">
							<label className="field-label">
								Search groups or members
								<input
									className="field-control"
									onChange={(event) => setGroupSearch(event.target.value)}
									placeholder="Search by group or student name"
									type="search"
									value={groupSearch}
								/>
							</label>
							<label className="field-label">
								Subject
								<select
									className="field-control admin-select"
									onChange={(event) => {
										const selected = subjects.find(
											(item) => item === event.currentTarget.value,
										);
										setGroupSubject(selected ?? "All subjects");
									}}
									value={groupSubject}
								>
									<option>All subjects</option>
									{subjects.map((item) => (
										<option key={item}>{item}</option>
									))}
								</select>
							</label>
						</div>

						<div className="admin-results-layout">
							<section
								className="admin-group-panel"
								aria-label="Student groups"
							>
								<h3>Groups</h3>
								{filteredGroups.map((group) => (
									<button
										aria-pressed={selectedGroupId === group.id}
										className={`admin-group-row${selectedGroupId === group.id ? " selected" : ""}`}
										key={group.id}
										onClick={() => {
											setSelectedGroupId(group.id);
											setSelectedMemberId(null);
										}}
										type="button"
									>
										<strong>{group.name}</strong>
										<span>
											{group.subject} · {group.members.length} members
										</span>
									</button>
								))}
								{filteredGroups.length === 0 && (
									<p className="admin-empty-state">
										No groups found. Try adjusting your search or subject
										filter.
									</p>
								)}
							</section>

							<section className="admin-result-detail" aria-live="polite">
								{selectedGroup ? (
									<>
										<div className="admin-section-heading">
											<div>
												<button
													className="text-button admin-group-back"
													onClick={() => {
														setSelectedGroupId(null);
														setSelectedMemberId(null);
													}}
													type="button"
												>
													← Back to group
												</button>
											</div>
										</div>
										{selectedMember ? (
											<StudentRatings
												member={selectedMember}
												groupmateNames={selectedGroup.members
													.filter((member) => member.id !== selectedMember.id)
													.map((member) => member.name)}
												onSelectRating={(rating, groupmateNames) =>
													setSelectedRating({
														rating,
														groupmateNames,
													})
												}
											/>
										) : (
											<div>
												<h4>Group members</h4>
												<div className="admin-member-list">
													{selectedGroup.members.map((member) => (
														<button
															className="admin-member-row"
															key={member.id}
															onClick={() => setSelectedMemberId(member.id)}
															type="button"
														>
															<span>
																<strong>{member.name}</strong>
																<small>
																	{member.studentNumber} · {member.email}
																</small>
															</span>
															<span className="row-action">View ratings</span>
														</button>
													))}
												</div>
											</div>
										)}
									</>
								) : (
									<div className="admin-detail-placeholder">
										<h3>Select a group</h3>
										<p className="muted">
											Choose a group to view its members and ratings by
											evaluation period, subject, and category.
										</p>
									</div>
								)}
							</section>
						</div>
					</div>
				)}
			</section>
			<dialog
				aria-labelledby="create-period-title"
				className="admin-create-dialog"
				onCancel={() => setCreateDialogOpen(false)}
				onClose={() => setCreateDialogOpen(false)}
				ref={createDialogRef}
			>
				<div className="admin-create-dialog-card">
					<div className="admin-dialog-heading">
						<div>
							<p className="eyebrow">New setup</p>
							<h2 id="create-period-title">Create evaluation period</h2>
						</div>
						<button
							aria-label="Close dialog"
							className="admin-dialog-close"
							onClick={() => setCreateDialogOpen(false)}
							type="button"
						>
							<span aria-hidden="true">×</span>
						</button>
					</div>
					<form
						aria-labelledby="create-period-title"
						className="admin-period-form"
						onSubmit={createPeriod}
					>
						<div className="admin-form-row">
							<label className="field-label">
								Subject
								<select
									className="field-control admin-select"
									onChange={(event) => {
										const selected = subjects.find(
											(item) => item === event.currentTarget.value,
										);
										if (selected) setSubject(selected);
									}}
									value={subject}
								>
									{subjects.map((item) => (
										<option key={item} value={item}>
											{item}
										</option>
									))}
								</select>
							</label>
							<label className="field-label">
								Period name
								<input
									autoFocus
									className="field-control"
									maxLength={80}
									onChange={(event) => setPeriodName(event.target.value)}
									placeholder="e.g. Midterms or Finals"
									required
									value={periodName}
								/>
							</label>
						</div>
						<fieldset className="admin-category-fieldset">
							<legend>Categories students must complete</legend>
							<div className="admin-checkboxes">
								{categories.map((category) => (
									<label className="admin-checkbox" key={category.id}>
										<input
											checked={selectedCategories.includes(category.id)}
											onChange={(event) => {
												setSelectedCategories((current) =>
													event.target.checked
														? [...current, category.id]
														: current.filter((id) => id !== category.id),
												);
												setFormError("");
											}}
											type="checkbox"
										/>
										<span>{category.label}</span>
									</label>
								))}
							</div>
						</fieldset>
						{formError && (
							<p className="form-error" role="alert">
								{formError}
							</p>
						)}
						<div className="admin-dialog-actions">
							<button
								className="button secondary"
								onClick={() => setCreateDialogOpen(false)}
								type="button"
							>
								Cancel
							</button>
							<button className="button primary" type="submit">
								Create period
							</button>
						</div>
					</form>
				</div>
			</dialog>
			<dialog
				aria-labelledby="period-action-title"
				className="admin-create-dialog admin-period-action-dialog"
				onCancel={() => setPendingPeriod(null)}
				onClose={() => setPendingPeriod(null)}
				ref={periodActionDialogRef}
			>
				<div className="admin-create-dialog-card">
					<div className="admin-dialog-heading">
						<div>
							<p className="eyebrow">{pendingPeriod?.subject}</p>
							<h2 id="period-action-title">
								{pendingPeriod?.status === "Open"
									? "Close evaluation period?"
									: "Open evaluation period?"}
							</h2>
						</div>
						<button
							aria-label="Close dialog"
							className="admin-dialog-close"
							onClick={() => setPendingPeriod(null)}
							type="button"
						>
							<span aria-hidden="true">×</span>
						</button>
					</div>
					<p className="admin-period-confirm-name">{pendingPeriod?.name}</p>
					<p className="muted admin-period-confirm-copy">
						{pendingPeriod?.status === "Open"
							? "Students will no longer be able to submit evaluations for this period. Existing results will remain available."
							: "Students will be able to submit evaluations for this period."}
					</p>
					{periodActionError && (
						<p className="form-error" role="alert">
							{periodActionError}
						</p>
					)}
					<div className="admin-dialog-actions">
						<button
							className="button secondary"
							onClick={() => setPendingPeriod(null)}
							type="button"
						>
							Cancel
						</button>
						<button
							className="button primary"
							onClick={confirmPeriodToggle}
							type="button"
						>
							{pendingPeriod?.status === "Open"
								? "Close period"
								: "Open period"}
						</button>
					</div>
				</div>
			</dialog>
			<dialog
				aria-labelledby="delete-period-title"
				className="admin-create-dialog admin-delete-dialog"
				onCancel={() => setPendingDeletePeriod(null)}
				onClose={() => setPendingDeletePeriod(null)}
				ref={deleteDialogRef}
			>
				<div className="admin-create-dialog-card">
					<div className="admin-dialog-heading">
						<div>
							<p className="eyebrow">{pendingDeletePeriod?.subject}</p>
							<h2 id="delete-period-title">Delete evaluation period?</h2>
						</div>
						<button
							aria-label="Close dialog"
							className="admin-dialog-close"
							onClick={() => setPendingDeletePeriod(null)}
							type="button"
						>
							<span aria-hidden="true">×</span>
						</button>
					</div>
					<p className="admin-period-confirm-name">
						{pendingDeletePeriod?.name}
					</p>
					<p className="muted admin-period-confirm-copy">
						This will remove the period and its category settings from this
						preview.
					</p>
					<div className="admin-dialog-actions">
						<button
							className="button secondary"
							onClick={() => setPendingDeletePeriod(null)}
							type="button"
						>
							Cancel
						</button>
						<button
							className="button danger"
							onClick={confirmDeletePeriod}
							type="button"
						>
							Delete period
						</button>
					</div>
				</div>
			</dialog>
			<dialog
				aria-labelledby="rating-detail-title"
				className="admin-create-dialog admin-rating-dialog"
				onCancel={() => setSelectedRating(null)}
				onClose={() => setSelectedRating(null)}
				ref={ratingDialogRef}
			>
				<div className="admin-create-dialog-card">
					<div className="admin-dialog-heading">
						<div>
							<p className="eyebrow">
								{selectedRating?.rating.subject} ·{" "}
								{selectedRating?.rating.period}
							</p>
							<h2 id="rating-detail-title">Groupmate ratings</h2>
						</div>
						<button
							aria-label="Close dialog"
							className="admin-dialog-close"
							onClick={() => setSelectedRating(null)}
							type="button"
						>
							<span aria-hidden="true">×</span>
						</button>
					</div>
					<p className="admin-rating-context">
						{selectedMember?.name} ·{" "}
						{categories.find(
							(category) => category.id === selectedRating?.rating.category,
						)?.label ?? selectedRating?.rating.category}
					</p>
					<div className="admin-rating-detail-list">
						{selectedRating?.rating.groupmateScores.map((score, index) => (
							<RatingDetailRow
								key={`${selectedRating.rating.period}-${selectedRating.groupmateNames[index] ?? score}`}
								label={
									selectedRating.groupmateNames[index] ??
									`Groupmate ${index + 1}`
								}
								value={score}
							/>
						))}
					</div>
					<div className="admin-dialog-actions">
						<button
							className="button secondary"
							onClick={() => setSelectedRating(null)}
							type="button"
						>
							Close
						</button>
					</div>
				</div>
			</dialog>
		</main>
	);
}

function StudentRatings({
	member,
	groupmateNames,
	onSelectRating,
}: {
	member: GroupMember;
	groupmateNames: string[];
	onSelectRating: (rating: RatingSummary, groupmateNames: string[]) => void;
}) {
	return (
		<div className="admin-student-ratings">
			<div className="admin-student-heading">
				<div>
					<h4>{member.name}</h4>
					<p className="muted">
						{member.studentNumber} · {member.email}
					</p>
				</div>
			</div>
			{member.ratings.length > 0 ? (
				<div className="admin-table-wrap">
					<table className="admin-table ratings-table">
						<thead>
							<tr>
								<th scope="col">Period / subject</th>
								<th scope="col">Category</th>
								<th scope="col">Self</th>
								<th scope="col">Groupmates</th>
								<th scope="col">Raters</th>
							</tr>
						</thead>
						<tbody>
							{member.ratings.map((rating) => {
								const categoryLabel =
									categories.find((item) => item.id === rating.category)
										?.label ?? rating.category;
								return (
									<tr
										key={`${rating.period}-${rating.subject}-${rating.category}`}
									>
										<td data-label="Period / subject">
											<strong>{rating.period}</strong>
											<small>{rating.subject}</small>
										</td>
										<td data-label="Category">{categoryLabel}</td>
										<td data-label="Self">
											{rating.selfAverage?.toFixed(2) ?? "—"}
										</td>
										<td data-label="Groupmates">
											{rating.groupmateAverage !== null &&
											rating.groupmateScores.length > 0 ? (
												<button
													aria-label={`View groupmate ratings for ${categoryLabel} in ${rating.period}`}
													className="admin-rating-trigger"
													onClick={() => onSelectRating(rating, groupmateNames)}
													type="button"
												>
													{rating.groupmateAverage.toFixed(2)}
												</button>
											) : (
												"—"
											)}
										</td>
										<td data-label="Raters">{rating.raterCount}</td>
									</tr>
								);
							})}
						</tbody>
					</table>
				</div>
			) : (
				<p className="admin-empty-state">
					No submitted ratings are available for this student.
				</p>
			)}
		</div>
	);
}

function RatingDetailRow({ label, value }: { label: string; value: number }) {
	return (
		<div className="admin-rating-detail-row">
			<strong>{label}</strong>
			<span>{value.toFixed(2)} / 10</span>
		</div>
	);
}
