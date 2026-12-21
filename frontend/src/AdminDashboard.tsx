import { type FormEvent, useEffect, useRef, useState } from "react";
import {
	browserWritesEnabled,
	type CategoryId,
	type CycleResults,
	createEvaluationPeriod,
	type EvaluationPeriod,
	getCycleResults,
	listAdminGroups,
	listEvaluationPeriods,
	type Subject,
	setEvaluationPeriodStatus,
} from "./api/peerTrackApi";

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

type AdminDashboardProps = {
	onEvaluationDataChanged?: () => void;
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
	subject: string;
	members: GroupMember[];
};

const subjects: Subject[] = [
	"Capstone 1",
	"Capstone 2",
	"Software Engineering 1",
	"Software Engineering 2",
];

const categories: { id: CategoryId; label: string }[] = [
	{ id: "requirements-and-planning", label: "Requirements and Planning" },
	{ id: "design-and-development", label: "Design and Development" },
	{
		id: "final-software-project-completion",
		label: "Final Software Project Completion",
	},
	{ id: "research", label: "Research" },
];

export default function AdminDashboard({
	onEvaluationDataChanged,
}: AdminDashboardProps = {}) {
	const [view, setView] = useState<"periods" | "results">("periods");
	const [periods, setPeriods] = useState<EvaluationPeriod[]>([]);
	const [groups, setGroups] = useState<StudentGroup[]>([]);
	const [periodsLoading, setPeriodsLoading] = useState(true);
	const [groupsLoading, setGroupsLoading] = useState(true);
	const [resultsLoading, setResultsLoading] = useState(true);
	const [periodMutation, setPeriodMutation] = useState<
		"create" | "status" | "archive" | null
	>(null);
	const [loadError, setLoadError] = useState("");
	const [refreshKey, setRefreshKey] = useState(0);
	const [createDialogOpen, setCreateDialogOpen] = useState(false);
	const [pendingPeriod, setPendingPeriod] = useState<EvaluationPeriod | null>(
		null,
	);
	const [pendingDeletePeriod, setPendingDeletePeriod] =
		useState<EvaluationPeriod | null>(null);
	const [selectedRating, setSelectedRating] = useState<RatingSelection | null>(
		null,
	);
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

	// The key intentionally re-runs this loader after mutations.
	// biome-ignore lint/correctness/useExhaustiveDependencies: refreshKey is a reload trigger.
	useEffect(() => {
		let cancelled = false;
		setPeriodsLoading(true);
		setGroupsLoading(true);
		setResultsLoading(true);
		setLoadError("");
		let groupsAreReady = false;
		const bufferedResults: {
			cycle: EvaluationPeriod;
			results: CycleResults;
		}[] = [];

		const applyCycleResults = (
			cycle: EvaluationPeriod,
			results: CycleResults,
		) => {
			if (cancelled) return;
			setGroups((currentGroups) =>
				currentGroups.map((group) => ({
					...group,
					members: group.members.map((member) => {
						const result = results.students.find(
							(student) =>
								student.groupCode === group.id &&
								student.studentId === member.id,
						);
						if (!result) return member;
						return {
							...member,
							ratings: [
								...member.ratings,
								...result.categories.map((rating) => ({
									period: cycle.name,
									subject: cycle.subject,
									category: rating.category,
									selfAverage: rating.selfRating,
									groupmateAverage: rating.categoryAverage,
									groupmateScores: [],
									raterCount: rating.raterCount,
								})),
							],
						};
					}),
				})),
			);
		};

		const periodsRequest = listEvaluationPeriods()
			.then((cycleRows) => {
				if (!cancelled) {
					setPeriods(cycleRows);
					setPeriodsLoading(false);
				}
				void Promise.all(
					cycleRows.map(async (cycle) => {
						try {
							const results = await getCycleResults(cycle.id);
							if (cancelled) return;
							if (!groupsAreReady) {
								bufferedResults.push({ cycle, results });
								return;
							}
							applyCycleResults(cycle, results);
						} catch (error) {
							if (cancelled) return;
							setLoadError(
								error instanceof Error
									? error.message
									: `Could not load results for ${cycle.name}.`,
							);
						}
					}),
				).finally(() => {
					if (!cancelled) setResultsLoading(false);
				});
				return cycleRows;
			})
			.catch((error: unknown) => {
				if (!cancelled) {
					setLoadError(
						error instanceof Error
							? error.message
							: "Could not load evaluation periods.",
					);
					setPeriods([]);
					setPeriodsLoading(false);
					setResultsLoading(false);
				}
				return null;
			});
		const groupsRequest = listAdminGroups()
			.then((groupRows) => {
				const groupsWithoutResults = groupRows.map((group) => ({
					id: group.id,
					name: group.name,
					subject: group.subject,
					members: group.members.map((member) => ({
						id: member.studentId,
						name: member.name,
						email: member.email,
						studentNumber: member.studentId,
						ratings: [] as RatingSummary[],
					})),
				}));
				if (!cancelled) {
					setGroups(groupsWithoutResults);
					groupsAreReady = true;
					setGroupsLoading(false);
					setSelectedGroupId((current) =>
						current &&
						groupsWithoutResults.some((group) => group.id === current)
							? current
							: null,
					);
					bufferedResults.forEach(({ cycle, results }) => {
						applyCycleResults(cycle, results);
					});
					bufferedResults.length = 0;
				}
				return groupsWithoutResults;
			})
			.catch((error: unknown) => {
				if (!cancelled) {
					setLoadError(
						error instanceof Error
							? error.message
							: "Could not load student groups.",
					);
					setGroups([]);
					groupsAreReady = true;
					setGroupsLoading(false);
					bufferedResults.length = 0;
				}
				return null;
			});

		void Promise.all([periodsRequest, groupsRequest]);
		return () => {
			cancelled = true;
		};
	}, [refreshKey]);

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
	const periodsBusy = periodsLoading || periodMutation !== null;
	const creatingPeriod = periodMutation === "create";
	const changingPeriodStatus = periodMutation === "status";
	const archivingPeriod = periodMutation === "archive";

	async function createPeriod(event: FormEvent<HTMLFormElement>) {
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

		setPeriodMutation("create");
		setPeriodsLoading(true);
		try {
			await createEvaluationPeriod({
				subject,
				name: normalizedName,
				categories: selectedCategories,
			});
			onEvaluationDataChanged?.();
			setPeriodName("");
			setSelectedCategories([]);
			setFormError("");
			setCreateDialogOpen(false);
			setRefreshKey((key) => key + 1);
		} catch (error) {
			setFormError(
				error instanceof Error ? error.message : "Could not create the period.",
			);
			setPeriodsLoading(false);
		} finally {
			setPeriodMutation(null);
		}
	}

	function requestPeriodToggle(period: EvaluationPeriod) {
		setPeriodActionError("");
		setPendingPeriod(period);
	}

	async function confirmPeriodToggle() {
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
		setPeriodMutation("status");
		setPeriodsLoading(true);
		try {
			await setEvaluationPeriodStatus(period.id, nextStatus);
			onEvaluationDataChanged?.();
			setPeriodActionError("");
			setPendingPeriod(null);
			setRefreshKey((key) => key + 1);
		} catch (error) {
			setPeriodActionError(
				error instanceof Error ? error.message : "Could not update the period.",
			);
			setPeriodsLoading(false);
		} finally {
			setPeriodMutation(null);
		}
	}

	async function confirmArchivePeriod() {
		if (!pendingDeletePeriod) return;
		setPeriodMutation("archive");
		setPeriodsLoading(true);
		try {
			await setEvaluationPeriodStatus(pendingDeletePeriod.id, "Archived");
			onEvaluationDataChanged?.();
			setPendingDeletePeriod(null);
			setRefreshKey((key) => key + 1);
		} catch (error) {
			setLoadError(
				error instanceof Error
					? error.message
					: "Could not archive the period.",
			);
			setPeriodsLoading(false);
		} finally {
			setPeriodMutation(null);
		}
	}

	const browserWritesAreEnabled = browserWritesEnabled();
	const categoriesForSubject =
		subject === "Capstone 1" || subject === "Software Engineering 1"
			? categories.slice(0, 2)
			: categories.slice(2);

	return (
		<main className="workspace admin-workspace">
			<section className="admin-content">
				<p className="eyebrow">Administrator</p>
				<h1>Evaluation management</h1>
				<p className="muted admin-intro">
					Manage evaluation windows and review results by group and student.
				</p>

				<div className="admin-preview-notice">
					<strong>
						{browserWritesAreEnabled ? "Live data mode" : "Read-only mode"}
					</strong>
					<span>
						{browserWritesAreEnabled
							? "Data is loaded from Apps Script. Changes require an authenticated administrator."
							: "Data is requested from Apps Script. Browser writes remain disabled until deployment, authentication, CORS, and unauthorized-access checks are complete."}
					</span>
				</div>
				{(periodsLoading || groupsLoading || resultsLoading) && (
					<span
						aria-label="Loading administrator data"
						className="visually-hidden"
						role="status"
					>
						Loading administrator data
					</span>
				)}
				{loadError && (
					<p className="form-error" role="alert">
						{loadError}
					</p>
				)}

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
								disabled={!browserWritesAreEnabled || periodsBusy}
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
							<table aria-busy={periodsBusy} className="admin-table">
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
									{periodsBusy
										? ["period-one", "period-two", "period-three"].map(
												(rowKey) => (
													<tr key={rowKey}>
														<td>
															<span
																aria-hidden="true"
																className="skeleton admin-skeleton-line admin-skeleton-subject"
															/>
														</td>
														<td>
															<span
																aria-hidden="true"
																className="skeleton admin-skeleton-line admin-skeleton-period"
															/>
														</td>
														<td>
															<div className="admin-skeleton-categories">
																<span
																	aria-hidden="true"
																	className="skeleton admin-skeleton-pill"
																/>
																<span
																	aria-hidden="true"
																	className="skeleton admin-skeleton-pill admin-skeleton-pill-short"
																/>
															</div>
														</td>
														<td>
															<span
																aria-hidden="true"
																className="skeleton admin-skeleton-status"
															/>
														</td>
														<td>
															<div className="admin-skeleton-actions">
																<span
																	aria-hidden="true"
																	className="skeleton admin-skeleton-action"
																/>
																<span
																	aria-hidden="true"
																	className="skeleton admin-skeleton-delete"
																/>
															</div>
														</td>
													</tr>
												),
											)
										: periods.map((period) => (
												<tr key={period.id}>
													<td data-label="Subject">{period.subject}</td>
													<td data-label="Period">{period.name}</td>
													<td data-label="Categories">
														<div className="admin-category-list">
															{period.categories.map((id) => (
																<span key={id}>
																	{categories.find(
																		(category) => category.id === id,
																	)?.label ?? id}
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
															{period.status !== "Archived" && (
																<button
																	className="text-button admin-action"
																	onClick={() => requestPeriodToggle(period)}
																	disabled={!browserWritesAreEnabled}
																	type="button"
																>
																	{period.status === "Open"
																		? "Close period"
																		: "Open period"}
																</button>
															)}
															{period.status === "Closed" && (
																<button
																	aria-label={`Archive ${period.name}`}
																	className="admin-delete-button"
																	disabled={!browserWritesAreEnabled}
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
															)}
														</div>
													</td>
												</tr>
											))}
									{!periodsBusy && periods.length === 0 && (
										<tr>
											<td className="admin-empty-row" colSpan={5}>
												No evaluation periods found.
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
								{groupsLoading ? (
									<div
										aria-label="Loading student groups"
										className="admin-group-list-skeleton"
										role="status"
									>
										{[
											"group-one",
											"group-two",
											"group-three",
											"group-four",
										].map((groupKey) => (
											<span
												aria-hidden="true"
												className="skeleton admin-results-skeleton-member"
												key={groupKey}
											/>
										))}
									</div>
								) : (
									filteredGroups.map((group) => (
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
									))
								)}
								{!groupsLoading && filteredGroups.length === 0 && (
									<p className="admin-empty-state">
										No groups found. Try adjusting your search or subject
										filter.
									</p>
								)}
							</section>

							<section
								aria-label="Group and student details"
								aria-live="polite"
								className="admin-result-detail"
							>
								{groupsLoading ? (
									<div
										aria-label="Loading group details"
										className="admin-result-detail-skeleton"
										role="status"
									>
										<span className="skeleton admin-results-skeleton-heading" />
										<span className="skeleton admin-results-skeleton-line" />
									</div>
								) : selectedGroup ? (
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
												loadingResults={resultsLoading}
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
				aria-busy={creatingPeriod}
				className="admin-create-dialog"
				onCancel={(event) => {
					if (creatingPeriod) event.preventDefault();
					else setCreateDialogOpen(false);
				}}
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
							disabled={creatingPeriod}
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
									disabled={creatingPeriod}
									onChange={(event) => {
										const selected = subjects.find(
											(item) => item === event.currentTarget.value,
										);
										if (selected) {
											setSubject(selected);
											setSelectedCategories([]);
										}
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
									disabled={creatingPeriod}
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
								{categoriesForSubject.map((category) => (
									<label className="admin-checkbox" key={category.id}>
										<input
											checked={selectedCategories.includes(category.id)}
											disabled={creatingPeriod}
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
								disabled={creatingPeriod}
								onClick={() => setCreateDialogOpen(false)}
								type="button"
							>
								Cancel
							</button>
							<button
								className="button primary"
								disabled={!browserWritesAreEnabled || creatingPeriod}
								type="submit"
							>
								{creatingPeriod ? "Creating…" : "Create period"}
							</button>
						</div>
					</form>
				</div>
			</dialog>
			<dialog
				aria-labelledby="period-action-title"
				aria-busy={changingPeriodStatus}
				className="admin-create-dialog admin-period-action-dialog"
				onCancel={(event) => {
					if (changingPeriodStatus) event.preventDefault();
					else setPendingPeriod(null);
				}}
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
							disabled={changingPeriodStatus}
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
							disabled={changingPeriodStatus}
							onClick={() => setPendingPeriod(null)}
							type="button"
						>
							Cancel
						</button>
						<button
							className="button primary"
							disabled={!browserWritesAreEnabled || changingPeriodStatus}
							onClick={confirmPeriodToggle}
							type="button"
						>
							{changingPeriodStatus
								? "Updating…"
								: pendingPeriod?.status === "Open"
									? "Close period"
									: "Open period"}
						</button>
					</div>
				</div>
			</dialog>
			<dialog
				aria-labelledby="delete-period-title"
				aria-busy={archivingPeriod}
				className="admin-create-dialog admin-delete-dialog"
				onCancel={(event) => {
					if (archivingPeriod) event.preventDefault();
					else setPendingDeletePeriod(null);
				}}
				onClose={() => setPendingDeletePeriod(null)}
				ref={deleteDialogRef}
			>
				<div className="admin-create-dialog-card">
					<div className="admin-dialog-heading">
						<div>
							<p className="eyebrow">{pendingDeletePeriod?.subject}</p>
							<h2 id="delete-period-title">Archive evaluation period?</h2>
						</div>
						<button
							aria-label="Close dialog"
							className="admin-dialog-close"
							disabled={archivingPeriod}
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
						The closed period will remain in the canonical sheet and results
						will be preserved.
					</p>
					<div className="admin-dialog-actions">
						<button
							className="button secondary"
							disabled={archivingPeriod}
							onClick={() => setPendingDeletePeriod(null)}
							type="button"
						>
							Cancel
						</button>
						<button
							className="button primary"
							disabled={!browserWritesAreEnabled || archivingPeriod}
							onClick={confirmArchivePeriod}
							type="button"
						>
							{archivingPeriod ? "Archiving…" : "Archive period"}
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
	loadingResults,
	onSelectRating,
}: {
	member: GroupMember;
	groupmateNames: string[];
	loadingResults: boolean;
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
			{member.ratings.length > 0 || loadingResults ? (
				<div className="admin-table-wrap">
					<table
						aria-busy={loadingResults}
						className="admin-table ratings-table"
					>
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
							{loadingResults &&
								["rating-one", "rating-two"].map((rowKey) => (
									<tr key={rowKey}>
										<td>
											<span
												aria-hidden="true"
												className="skeleton admin-rating-skeleton-line"
											/>
										</td>
										<td>
											<span
												aria-hidden="true"
												className="skeleton admin-rating-skeleton-line admin-rating-skeleton-line-short"
											/>
										</td>
										<td>
											<span
												aria-hidden="true"
												className="skeleton admin-rating-skeleton-value"
											/>
										</td>
										<td>
											<span
												aria-hidden="true"
												className="skeleton admin-rating-skeleton-value"
											/>
										</td>
										<td>
											<span
												aria-hidden="true"
												className="skeleton admin-rating-skeleton-value"
											/>
										</td>
									</tr>
								))}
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
