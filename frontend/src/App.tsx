import {
	type AnimationEvent,
	type FormEvent,
	type PointerEvent,
	useCallback,
	useEffect,
	useLayoutEffect,
	useRef,
	useState,
} from "react";
import { useLocation, useNavigate } from "react-router-dom";
import AdminDashboard from "./AdminDashboard";
import {
	type CategoryId,
	type CycleQuestion,
	changeStudentPassword,
	clearSession,
	type EvaluationAnswer,
	type EvaluationDraft,
	getCurrentStudent,
	getEvaluation,
	getStudentEvaluationDashboard,
	hasAccessToken,
	listCycleQuestions,
	loginFaculty,
	loginStudent,
	logoutStudent,
	registerStudent,
	type StudentEvaluationDashboard,
	type StudentProfile,
	saveEvaluationDraft,
	submitEvaluation as submitEvaluationApi,
} from "./api/peerTrackApi";
import PeerTrackLogo from "./assets/PeerTrackLogo.png";

type Page = "dashboard" | "evaluation" | "profile";
type AuthMode = "login" | "register";
type EvaluationView = "questions" | "feedback" | "review" | "submitted";
type Profile = StudentProfile;
type Ratings = Record<
	string,
	Partial<Record<CategoryId, Record<number, number>>>
>;
type TextByTeammate = Record<string, string>;
type BackgroundDot = { id: string; x: number; y: number };
type DotOffset = { x: number; y: number };
type BackgroundSize = { width: number; height: number };
type CategoryView = {
	id: CategoryId;
	name: string;
	questions: CycleQuestion[];
};

const identicalRatingsMessage =
	"Please distribute your ratings within each evaluation category. You cannot assign the exact same rating to all group members.";

function ratingTenths(value: number) {
	// Ratings use 0.1 steps, so integer tenths compare averages without rounding them.
	return Math.round(value * 10);
}

const categoryLabels: Record<CategoryId, string> = {
	"requirements-and-planning": "Requirements and Planning",
	"design-and-development": "Design and Development",
	"final-software-project-completion": "Final Software Project Completion",
	research: "Research",
};

function findIdenticalCompletedCategories(
	targetIds: string[],
	categories: CategoryView[],
	ratings: Ratings,
) {
	if (targetIds.length < 2) return [];

	const identicalCategories: CategoryId[] = [];
	for (const category of categories) {
		const categoryTotals = targetIds.map((targetId) => {
			const answers = category.questions.map(
				(_, index) => ratings[targetId]?.[category.id]?.[index],
			);
			if (
				!answers.every(
					(answer): answer is number =>
						typeof answer === "number" && Number.isFinite(answer),
				)
			) {
				return null;
			}
			return answers.reduce((total, answer) => total + ratingTenths(answer), 0);
		});
		if (categoryTotals.some((total) => total === null)) continue;
		if (categoryTotals.every((total) => total === categoryTotals[0])) {
			identicalCategories.push(category.id);
		}
	}
	return identicalCategories;
}

function createBackgroundGrid(width: number, height: number): BackgroundDot[] {
	const spacing = Math.max(44, Math.min(56, width / 24));
	const columns = Math.max(1, Math.floor(width / spacing));
	const rows = Math.max(1, Math.floor(height / spacing));
	const startX = (width - (columns - 1) * spacing) / 2;
	const startY = (height - (rows - 1) * spacing) / 2;

	return Array.from({ length: columns * rows }, (_, index) => {
		const column = index % columns;
		const row = Math.floor(index / columns);
		return {
			id: `${column}-${row}`,
			x: startX + column * spacing,
			y: startY + row * spacing,
		};
	});
}

function getRatingsForTeammate(
	ratings: Ratings,
	teammateId: string,
	categories: { id: CategoryId }[],
) {
	return categories.flatMap((category) =>
		Object.values(ratings[teammateId]?.[category.id] ?? {}),
	);
}

function getInitials(name: string) {
	return name
		.split(/\s+/)
		.filter(Boolean)
		.slice(0, 2)
		.map((part) => part[0]?.toUpperCase())
		.join("");
}

function StudentDashboardSkeleton() {
	return (
		<div
			aria-label="Loading your group and evaluations"
			className="student-dashboard-skeleton"
			role="status"
		>
			<div className="dashboard-skeleton-summary">
				<div>
					<span className="skeleton dashboard-skeleton-label" />
					<span className="skeleton dashboard-skeleton-cycle" />
				</div>
				<span className="skeleton dashboard-skeleton-count" />
			</div>
			<div className="list-heading">
				<h2>Project teammates</h2>
				<span className="skeleton dashboard-skeleton-people" />
			</div>
			<div aria-hidden="true" className="dashboard-list">
				{["teammate-one", "teammate-two", "teammate-three"].map((rowKey) => (
					<div className="dashboard-skeleton-row" key={rowKey}>
						<div className="dashboard-skeleton-person">
							<span className="skeleton dashboard-skeleton-name" />
							<span className="skeleton dashboard-skeleton-meta" />
						</div>
						<span className="skeleton dashboard-skeleton-progress" />
						<span className="skeleton dashboard-skeleton-action" />
					</div>
				))}
			</div>
		</div>
	);
}

function EvaluationLoadingSkeleton({ submitting }: { submitting: boolean }) {
	return (
		<div
			aria-label={
				submitting ? "Submitting evaluation" : "Loading saved evaluation"
			}
			className="evaluation-loading-skeleton"
			role="status"
		>
			{submitting ? (
				<div aria-hidden="true" className="evaluation-submission-skeleton">
					<span className="skeleton submission-skeleton-eyebrow" />
					<span className="skeleton submission-skeleton-heading" />
					<span className="skeleton submission-skeleton-description" />
					<span className="skeleton submission-skeleton-button" />
				</div>
			) : (
				<>
					<div aria-hidden="true" className="evaluation-skeleton-tabs">
						<span className="skeleton evaluation-skeleton-tab" />
						<span className="skeleton evaluation-skeleton-tab" />
						<span className="skeleton evaluation-skeleton-tab evaluation-skeleton-tab-short" />
					</div>
					<div aria-hidden="true" className="evaluation-skeleton-progress">
						<span className="skeleton evaluation-skeleton-progress-label" />
						<span className="skeleton evaluation-skeleton-progress-label evaluation-skeleton-progress-label-short" />
						<span className="skeleton evaluation-skeleton-progress-track" />
					</div>
					<div aria-hidden="true" className="evaluation-skeleton-question">
						<span className="skeleton evaluation-skeleton-question-count" />
						<span className="skeleton evaluation-skeleton-question-line" />
						<span className="skeleton evaluation-skeleton-question-line evaluation-skeleton-question-line-short" />
						<span className="skeleton evaluation-skeleton-description" />
						<span className="skeleton evaluation-skeleton-control" />
					</div>
					<div aria-hidden="true" className="evaluation-skeleton-actions">
						<span className="skeleton evaluation-skeleton-button" />
						<span className="skeleton evaluation-skeleton-button evaluation-skeleton-button-primary" />
					</div>
				</>
			)}
		</div>
	);
}

function PasswordVisibilityIcon({ visible }: { visible: boolean }) {
	return (
		<svg
			aria-hidden="true"
			fill="none"
			focusable="false"
			height="18"
			stroke="currentColor"
			strokeLinecap="round"
			strokeLinejoin="round"
			strokeWidth="1.8"
			viewBox="0 0 24 24"
			width="18"
		>
			{visible ? (
				<>
					<path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12Z" />
					<circle cx="12" cy="12" r="3" />
				</>
			) : (
				<>
					<path d="M3 10c2.2 2.2 5.2 3.3 9 3.3s6.8-1.1 9-3.3" />
					<path d="M7 13l-1.2 1.8M12 13v3M17 13l1.2 1.8" />
				</>
			)}
		</svg>
	);
}

export default function App() {
	const location = useLocation();
	const navigate = useNavigate();
	const [profile, setProfile] = useState<Profile | null>(null);
	const [page, setPage] = useState<Page>("dashboard");
	const [hasVisitedAdminRoute, setHasVisitedAdminRoute] = useState(
		location.pathname === "/admin",
	);
	const [studentDataRevision, setStudentDataRevision] = useState(0);
	const [authMode, setAuthMode] = useState<AuthMode>("login");
	const [authTransition, setAuthTransition] = useState<
		"idle" | "exit" | "enter"
	>("idle");
	const [loginEmail, setLoginEmail] = useState("");
	const [loginAudience, setLoginAudience] = useState<"student" | "faculty">(
		"student",
	);
	const [loginPassword, setLoginPassword] = useState("");
	const [loginError, setLoginError] = useState("");
	const [loginSubmitting, setLoginSubmitting] = useState(false);
	const [passwordShake, setPasswordShake] = useState(false);
	const [showPassword, setShowPassword] = useState(false);
	const [mustChangePassword, setMustChangePassword] = useState(false);
	const [newPassword, setNewPassword] = useState("");
	const [confirmNewPassword, setConfirmNewPassword] = useState("");
	const [showNewPassword, setShowNewPassword] = useState(false);
	const [showConfirmNewPassword, setShowConfirmNewPassword] = useState(false);
	const [passwordChangeError, setPasswordChangeError] = useState("");
	const [passwordChangeSubmitting, setPasswordChangeSubmitting] =
		useState(false);
	const [changePasswordOpen, setChangePasswordOpen] = useState(false);
	const [passwordChangeSuccessOpen, setPasswordChangeSuccessOpen] =
		useState(false);
	const [currentPassword, setCurrentPassword] = useState("");
	const [profileNewPassword, setProfileNewPassword] = useState("");
	const [profileConfirmPassword, setProfileConfirmPassword] = useState("");
	const [showCurrentPassword, setShowCurrentPassword] = useState(false);
	const [profilePasswordError, setProfilePasswordError] = useState("");
	const [profilePasswordSubmitting, setProfilePasswordSubmitting] =
		useState(false);
	const [registerEmail, setRegisterEmail] = useState("");
	const [registerStudentId, setRegisterStudentId] = useState("");
	const [registerError, setRegisterError] = useState("");
	const [registerSubmitting, setRegisterSubmitting] = useState(false);
	const [selectedId, setSelectedId] = useState("");
	const [teammates, setTeammates] = useState<{ id: string; name: string }[]>(
		[],
	);
	const [cycleQuestions, setCycleQuestions] = useState<CycleQuestion[]>([]);
	const [cycleDashboard, setCycleDashboard] =
		useState<StudentEvaluationDashboard | null>(null);
	const [evaluationStatuses, setEvaluationStatuses] = useState<
		Record<string, "NOT_STARTED" | "DRAFT" | "SUBMITTED">
	>({});
	const [dashboardLoading, setDashboardLoading] = useState(true);
	const [evaluationLoading, setEvaluationLoading] = useState(false);
	const [questionsLoading, setQuestionsLoading] = useState(false);
	const [teammateEvaluationLoading, setTeammateEvaluationLoading] = useState<
		Record<string, boolean>
	>({});
	const [hasDashboardSnapshot, setHasDashboardSnapshot] = useState(false);
	const [isSubmitting, setIsSubmitting] = useState(false);
	const [authLoading, setAuthLoading] = useState(hasAccessToken());
	const [apiError, setApiError] = useState("");
	const [activeCategory, setActiveCategory] = useState<CategoryId>(
		"requirements-and-planning",
	);
	const [questionIndex, setQuestionIndex] = useState(0);
	const [evaluationView, setEvaluationView] =
		useState<EvaluationView>("questions");
	const [evaluationGuidelinesOpen, setEvaluationGuidelinesOpen] =
		useState(false);
	const evaluationGuidelinesAcknowledgedRef = useRef(false);
	const [ratings, setRatings] = useState<Ratings>({});
	const [justifications, setJustifications] = useState<TextByTeammate>({});
	const [formError, setFormError] = useState("");
	const [notice, setNotice] = useState("");
	const [backgroundDots, setBackgroundDots] = useState<BackgroundDot[]>([]);
	const authPanelRef = useRef<HTMLElement | null>(null);
	const backgroundFieldRef = useRef<HTMLDivElement | null>(null);
	const evaluationGuidelinesDialogRef = useRef<HTMLDialogElement>(null);
	const changePasswordDialogRef = useRef<HTMLDialogElement>(null);
	const passwordChangeSuccessDialogRef = useRef<HTMLDialogElement>(null);
	const passwordChangeSuccessTimerRef = useRef<number | null>(null);
	const loadedStudentDataKeyRef = useRef<string | null>(null);
	const loadedEvaluationIdsRef = useRef(new Set<string>());
	const backgroundSizeRef = useRef<BackgroundSize | null>(null);
	const backgroundDotRefs = useRef<Array<HTMLSpanElement | null>>([]);
	const backgroundPointerRef = useRef<DotOffset | null>(null);
	const backgroundOffsetsRef = useRef<DotOffset[]>([]);
	const backgroundFrameRef = useRef<number | null>(null);
	const isAuthPage = profile === null;
	const applySavedEvaluation = useCallback(
		(evaluation: EvaluationDraft, questions: CycleQuestion[]) => {
			const targetId = evaluation.targetId;
			const targetRatings: Ratings = {};
			let feedback = "";
			evaluation.answers.forEach((answer) => {
				const question = questions.find(
					(item) => item.id === answer.cycleQuestionId,
				);
				if (!question) return;
				if (question.type === "TEXT") {
					feedback = String(answer.answer ?? "");
					return;
				}
				if (
					question.category === "overall-feedback" ||
					typeof answer.answer !== "number"
				)
					return;
				const categoryId = question.category;
				const categoryQuestions = questions.filter(
					(item) => item.type === "RATING" && item.category === categoryId,
				);
				const index = categoryQuestions.findIndex(
					(item) => item.id === question.id,
				);
				let ratingsForTarget = targetRatings[targetId];
				if (!ratingsForTarget) {
					ratingsForTarget = {};
					targetRatings[targetId] = ratingsForTarget;
				}
				let ratingsForCategory = ratingsForTarget[categoryId];
				if (!ratingsForCategory) {
					ratingsForCategory = {};
					ratingsForTarget[categoryId] = ratingsForCategory;
				}
				ratingsForCategory[index] = answer.answer;
			});
			setRatings((current) => ({
				...current,
				[targetId]: targetRatings[targetId] ?? {},
			}));
			setJustifications((current) => ({ ...current, [targetId]: feedback }));
			setEvaluationStatuses((current) => ({
				...current,
				[targetId]: evaluation.status,
			}));
		},
		[],
	);

	// Auth restoration is session-scoped; route changes do not require a second
	// auth.me request.
	// biome-ignore lint/correctness/useExhaustiveDependencies: The session is restored once.
	useEffect(() => {
		if (!hasAccessToken()) {
			setAuthLoading(false);
			return;
		}
		let cancelled = false;
		getCurrentStudent()
			.then((student) => {
				if (!cancelled) {
					setProfile(student);
					if (student.role === "ADMIN") {
						navigate("/admin", { replace: true });
					} else if (location.pathname === "/admin") {
						navigate("/", { replace: true });
					}
				}
			})
			.catch(() => {
				clearSession();
				setLoginError("Your session expired. Please sign in again.");
			})
			.finally(() => {
				if (!cancelled) setAuthLoading(false);
			});
		return () => {
			cancelled = true;
		};
	}, []);

	useEffect(() => {
		if (location.pathname === "/admin") {
			setHasVisitedAdminRoute(true);
		}
	}, [location.pathname]);

	useEffect(() => {
		if (!profile || location.pathname === "/admin") return;
		const studentDataKey = `${profile.studentId}:${studentDataRevision}`;
		if (loadedStudentDataKeyRef.current === studentDataKey) return;
		let cancelled = false;
		let loadSucceeded = true;
		loadedEvaluationIdsRef.current = new Set();
		setDashboardLoading(true);
		setQuestionsLoading(false);
		setTeammateEvaluationLoading({});
		setApiError("");
		(async () => {
			try {
				const dashboard = await getStudentEvaluationDashboard();
				if (cancelled) return;
				const cycle = dashboard.cycle;
				const eligibleMembers =
					dashboard.group?.members.filter(
						(member) => member.studentId !== profile.studentId,
					) ?? [];

				setCycleDashboard(dashboard);
				setCycleQuestions([]);
				setTeammates(
					eligibleMembers.map((member) => ({
						id: member.studentId,
						name: member.name,
					})),
				);
				setEvaluationStatuses(
					Object.fromEntries(
						dashboard.evaluations.map((evaluation) => [
							evaluation.targetId,
							evaluation.status,
						]),
					),
				);
				setTeammateEvaluationLoading(
					Object.fromEntries(
						eligibleMembers.map((member) => [member.studentId, true]),
					),
				);
				setRatings({});
				setJustifications({});
				setSelectedId((current) =>
					eligibleMembers.some((member) => member.studentId === current)
						? current
						: (eligibleMembers[0]?.studentId ?? ""),
				);
				setHasDashboardSnapshot(true);
				setDashboardLoading(false);

				if (!cycle) {
					setQuestionsLoading(false);
					setTeammateEvaluationLoading({});
					loadedStudentDataKeyRef.current = studentDataKey;
					return;
				}

				const combinedQuestions = dashboard.questions;
				const combinedDrafts = dashboard.drafts;
				const hasCombinedData =
					Array.isArray(combinedQuestions) &&
					Array.isArray(combinedDrafts);
				setQuestionsLoading(!hasCombinedData);
				const questions = hasCombinedData
					? combinedQuestions
					: await listCycleQuestions(cycle.id);
				if (cancelled) return;
				setCycleQuestions(questions);
				setQuestionsLoading(false);
				const fallbackDrafts = hasCombinedData
					? []
					: await Promise.all(
							eligibleMembers.map(async (member) => {
								try {
									return await getEvaluation(cycle.id, member.studentId);
								} catch (error) {
									if (!cancelled) {
										loadSucceeded = false;
										setApiError(
											error instanceof Error
												? error.message
												: `Could not load ${member.name}'s saved evaluation.`,
										);
									}
									return null;
								} finally {
									if (!cancelled) {
										setTeammateEvaluationLoading((current) => ({
											...current,
											[member.studentId]: false,
										}));
									}
								}
							}),
						);
				const drafts = hasCombinedData
					? combinedDrafts
					: fallbackDrafts.filter(
							(draft): draft is EvaluationDraft => draft !== null,
						);
				if (cancelled) return;
				if (hasCombinedData) setTeammateEvaluationLoading({});
				drafts.forEach((evaluation) => {
					loadedEvaluationIdsRef.current.add(evaluation.targetId);
					applySavedEvaluation(evaluation, questions);
				});
				if (!cancelled && loadSucceeded) {
					loadedStudentDataKeyRef.current = studentDataKey;
				}
			} catch (error) {
				loadSucceeded = false;
				if (!cancelled) {
					setTeammateEvaluationLoading({});
					setApiError(
						error instanceof Error
							? error.message
							: "Could not load PeerTrack data.",
					);
				}
			} finally {
				if (!cancelled) {
					setDashboardLoading(false);
					setQuestionsLoading(false);
				}
			}
		})().catch((error: unknown) => {
			if (!cancelled) {
				setApiError(
					error instanceof Error
						? error.message
						: "Could not load PeerTrack data.",
				);
			}
		});
		return () => {
			cancelled = true;
		};
	}, [profile, location.pathname, applySavedEvaluation, studentDataRevision]);

	useEffect(() => {
		const dialog = evaluationGuidelinesDialogRef.current;
		if (!dialog) return;
		if (evaluationGuidelinesOpen && !dialog.open) dialog.showModal();
		if (!evaluationGuidelinesOpen && dialog.open) dialog.close();
	}, [evaluationGuidelinesOpen]);

	useEffect(() => {
		const dialog = changePasswordDialogRef.current;
		if (!dialog) return;
		if (changePasswordOpen && !dialog.open) dialog.showModal();
		if (!changePasswordOpen && dialog.open) dialog.close();
	}, [changePasswordOpen]);

	useEffect(() => {
		const dialog = passwordChangeSuccessDialogRef.current;
		if (!dialog) return;
		if (passwordChangeSuccessOpen && !dialog.open) dialog.showModal();
		if (!passwordChangeSuccessOpen && dialog.open) dialog.close();
	}, [passwordChangeSuccessOpen]);

	useEffect(
		() => () => {
			if (passwordChangeSuccessTimerRef.current !== null) {
				window.clearTimeout(passwordChangeSuccessTimerRef.current);
			}
		},
		[],
	);

	// Route changes replace the background field element referenced below.
	// biome-ignore lint/correctness/useExhaustiveDependencies: Route changes require observing the new background field node.
	useEffect(() => {
		if (authLoading) return;
		const field = backgroundFieldRef.current;
		if (!field) return;

		const updateGrid = () => {
			const bounds = field.getBoundingClientRect();
			if (bounds.width <= 0 || bounds.height <= 0) return;
			const previousSize = backgroundSizeRef.current;
			if (
				previousSize?.width === bounds.width &&
				previousSize.height === bounds.height
			) {
				return;
			}

			backgroundSizeRef.current = {
				width: bounds.width,
				height: bounds.height,
			};
			backgroundPointerRef.current = null;
			backgroundOffsetsRef.current = [];
			backgroundDotRefs.current.forEach((dot) => {
				if (dot) dot.style.transform = "translate3d(-50%, -50%, 0)";
			});
			if (backgroundFrameRef.current !== null) {
				window.cancelAnimationFrame(backgroundFrameRef.current);
				backgroundFrameRef.current = null;
			}
			setBackgroundDots(createBackgroundGrid(bounds.width, bounds.height));
		};

		const observer = new ResizeObserver(updateGrid);
		observer.observe(field);
		updateGrid();

		return () => {
			observer.disconnect();
			if (backgroundFrameRef.current !== null) {
				window.cancelAnimationFrame(backgroundFrameRef.current);
				backgroundFrameRef.current = null;
			}
		};
	}, [authLoading, location.pathname]);

	useLayoutEffect(() => {
		if (!isAuthPage) return;
		const panel = authPanelRef.current;
		if (!panel) return;
		panel.dataset.authMode = authMode;

		const updateAccentHeight = () => {
			panel.style.setProperty(
				"--auth-accent-height",
				`${panel.offsetHeight}px`,
			);
		};

		updateAccentHeight();
		const observer = new ResizeObserver(updateAccentHeight);
		observer.observe(panel);
		return () => observer.disconnect();
	}, [authMode, isAuthPage]);

	const categories: CategoryView[] = Array.from(
		new Set(
			cycleQuestions
				.filter(
					(question) =>
						question.type === "RATING" &&
						question.category !== "overall-feedback",
				)
				.map((question) => question.category as CategoryId),
		),
	).map((id) => ({
		id,
		name: categoryLabels[id],
		questions: cycleQuestions.filter(
			(question) => question.type === "RATING" && question.category === id,
		),
	}));
	const identicalCategories = Object.values(teammateEvaluationLoading).some(
		Boolean,
	)
		? []
		: findIdenticalCompletedCategories(
				teammates.map((teammate) => teammate.id),
				categories,
				ratings,
			);
	const totalQuestions = categories.reduce(
		(total, category) => total + category.questions.length,
		0,
	);
	const selectedTeammate = teammates.find(
		(teammate) => teammate.id === selectedId,
	) ?? { id: "", name: "Select a teammate" };
	const currentCategory =
		categories.find((category) => category.id === activeCategory) ??
		categories[0];
	const currentQuestion = currentCategory?.questions[questionIndex];
	const currentQuestionText = currentQuestion?.text ?? "";
	const questionColonIndex = currentQuestionText.indexOf(":");
	const questionTitlePrefix =
		questionColonIndex < 0
			? ""
			: currentQuestionText.slice(0, questionColonIndex).trim();
	const questionTitle = questionTitlePrefix ? `${questionTitlePrefix}:` : "";
	const questionDescription =
		questionColonIndex < 0
			? currentQuestionText.trim()
			: currentQuestionText.slice(questionColonIndex + 1).trim();
	const feedbackQuestion = cycleQuestions.find(
		(question) => question.type === "TEXT",
	);
	const currentRating =
		ratings[selectedId]?.[activeCategory]?.[questionIndex] ?? null;
	const teammateRatings = getRatingsForTeammate(
		ratings,
		selectedId,
		categories,
	);
	const progressCount = teammateRatings.length;
	const averageRating =
		progressCount > 0
			? teammateRatings.reduce((sum, rating) => sum + rating, 0) / progressCount
			: 0;
	const needsJustification = averageRating < 7.5;
	const activeCategoryIndex = categories.findIndex(
		(category) => category.id === activeCategory,
	);
	const questionNumber =
		categories
			.slice(0, Math.max(0, activeCategoryIndex))
			.reduce((total, category) => total + category.questions.length, 0) +
		questionIndex +
		1;
	const isSubmitted = evaluationStatuses[selectedId] === "SUBMITTED";

	function moveBackgroundDots(event: PointerEvent<HTMLDivElement>) {
		if (
			event.pointerType === "touch" ||
			window.matchMedia("(prefers-reduced-motion: reduce)").matches
		) {
			resetBackgroundDots();
			return;
		}

		const field = backgroundFieldRef.current;
		if (!field) return;
		const bounds = field.getBoundingClientRect();
		if (
			event.clientX < bounds.left ||
			event.clientX > bounds.right ||
			event.clientY < bounds.top ||
			event.clientY > bounds.bottom
		) {
			backgroundPointerRef.current = null;
		} else {
			backgroundPointerRef.current = { x: event.clientX, y: event.clientY };
		}

		if (backgroundOffsetsRef.current.length !== backgroundDots.length) {
			backgroundOffsetsRef.current = backgroundDots.map(() => ({ x: 0, y: 0 }));
		}
		if (backgroundFrameRef.current === null) {
			backgroundFrameRef.current = window.requestAnimationFrame(
				animateBackgroundDots,
			);
		}
	}

	function animateBackgroundDots() {
		const field = backgroundFieldRef.current;
		const offsets = backgroundOffsetsRef.current;
		if (!field || offsets.length === 0) {
			backgroundFrameRef.current = null;
			return;
		}

		const bounds = field.getBoundingClientRect();
		const pointer = backgroundPointerRef.current;
		let moving = false;
		backgroundDots.forEach((dot, index) => {
			const element = backgroundDotRefs.current[index];
			const offset = offsets[index];
			if (!element || !offset) return;

			const homeX = bounds.left + dot.x;
			const homeY = bounds.top + dot.y;
			const deltaX = homeX - (pointer?.x ?? homeX);
			const deltaY = homeY - (pointer?.y ?? homeY);
			const distance = Math.hypot(deltaX, deltaY);
			let targetX = 0;
			let targetY = 0;
			const repelRadius = 116;
			if (pointer && distance < repelRadius) {
				const angle =
					distance === 0 ? (index / backgroundDots.length) * Math.PI * 2 : 0;
				const directionX = distance === 0 ? Math.cos(angle) : deltaX / distance;
				const directionY = distance === 0 ? Math.sin(angle) : deltaY / distance;
				const strength = (1 - distance / repelRadius) * 32;
				targetX = directionX * strength;
				targetY = directionY * strength;
			}

			offset.x += (targetX - offset.x) * 0.2;
			offset.y += (targetY - offset.y) * 0.2;
			if (Math.abs(offset.x - targetX) < 0.15) offset.x = targetX;
			if (Math.abs(offset.y - targetY) < 0.15) offset.y = targetY;
			if (
				Math.abs(offset.x - targetX) >= 0.15 ||
				Math.abs(offset.y - targetY) >= 0.15
			) {
				moving = true;
			}
			element.style.transform = `translate3d(calc(-50% + ${offset.x}px), calc(-50% + ${offset.y}px), 0)`;
		});

		if (!moving) {
			backgroundFrameRef.current = null;
			return;
		}
		backgroundFrameRef.current = window.requestAnimationFrame(
			animateBackgroundDots,
		);
	}

	function resetBackgroundDots() {
		backgroundPointerRef.current = null;
		if (
			backgroundFrameRef.current === null &&
			backgroundOffsetsRef.current.some(({ x, y }) => x !== 0 || y !== 0)
		) {
			backgroundFrameRef.current = window.requestAnimationFrame(
				animateBackgroundDots,
			);
		}
	}

	async function handleLogin(event: FormEvent<HTMLFormElement>) {
		event.preventDefault();
		setLoginSubmitting(true);
		try {
			const result =
				loginAudience === "faculty"
					? await loginFaculty({
							facultyId: loginEmail,
							password: loginPassword,
						})
					: await loginStudent({
							email: loginEmail,
							password: loginPassword,
						});
			setLoginError("");
			setPasswordShake(false);
			setLoginPassword("");
			if (result.mustChangePassword) {
				setMustChangePassword(true);
				setPasswordChangeError("");
				return;
			}
			setDashboardLoading(true);
			setProfile(result.student);
			setPage("dashboard");
			navigate(result.student.role === "ADMIN" ? "/admin" : "/", {
				replace: true,
			});
			setFormError("");
			setNotice("");
			setMustChangePassword(false);
		} catch (error) {
			setLoginError(
				error instanceof Error ? error.message : "Could not sign in.",
			);
			setPasswordShake(true);
		} finally {
			setLoginSubmitting(false);
		}
	}

	async function handleRegister(event: FormEvent<HTMLFormElement>) {
		event.preventDefault();
		setRegisterSubmitting(true);
		try {
			const result = await registerStudent({
				email: registerEmail,
				studentId: registerStudentId,
			});
			setRegisterError("");
			setFormError("");
			setNotice(result.message);
		} catch (error) {
			setRegisterError(
				error instanceof Error ? error.message : "Could not register.",
			);
		} finally {
			setRegisterSubmitting(false);
		}
	}

	async function handlePasswordChange(event: FormEvent<HTMLFormElement>) {
		event.preventDefault();
		if (newPassword !== confirmNewPassword) {
			setPasswordChangeError("Passwords do not match.");
			return;
		}

		setPasswordChangeSubmitting(true);
		try {
			const student = await changeStudentPassword({ newPassword });
			setProfile(student);
			setMustChangePassword(false);
			setPasswordChangeError("");
			setNewPassword("");
			setConfirmNewPassword("");
			setDashboardLoading(true);
			setPage("dashboard");
		} catch (error) {
			setPasswordChangeError(
				error instanceof Error
					? error.message
					: "Could not update your password.",
			);
		} finally {
			setPasswordChangeSubmitting(false);
		}
	}

	async function handleProfilePasswordChange(
		event: FormEvent<HTMLFormElement>,
	) {
		event.preventDefault();
		if (profileNewPassword !== profileConfirmPassword) {
			setProfilePasswordError("Passwords do not match.");
			return;
		}
		setProfilePasswordSubmitting(true);
		try {
			const student = await changeStudentPassword({
				currentPassword,
				newPassword: profileNewPassword,
			});
			setProfile(student);
			setProfilePasswordError("");
			setChangePasswordOpen(false);
			setCurrentPassword("");
			setProfileNewPassword("");
			setProfileConfirmPassword("");
			setPasswordChangeSuccessOpen(true);
			passwordChangeSuccessTimerRef.current = window.setTimeout(() => {
				passwordChangeSuccessTimerRef.current = null;
				signOut();
			}, 2500);
		} catch (error) {
			setProfilePasswordError(
				error instanceof Error
					? error.message
					: "Could not update your password.",
			);
		} finally {
			setProfilePasswordSubmitting(false);
		}
	}

	function closeChangePasswordDialog() {
		if (profilePasswordSubmitting) return;
		setChangePasswordOpen(false);
		setProfilePasswordError("");
		setCurrentPassword("");
		setProfileNewPassword("");
		setProfileConfirmPassword("");
	}

	function signOut() {
		if (passwordChangeSuccessTimerRef.current !== null) {
			window.clearTimeout(passwordChangeSuccessTimerRef.current);
			passwordChangeSuccessTimerRef.current = null;
		}
		void logoutStudent().catch(() => clearSession());
		loadedStudentDataKeyRef.current = null;
		loadedEvaluationIdsRef.current = new Set();
		evaluationGuidelinesAcknowledgedRef.current = false;
		setProfile(null);
		setHasDashboardSnapshot(false);
		setDashboardLoading(false);
		setTeammates([]);
		setCycleDashboard(null);
		setCycleQuestions([]);
		setRatings({});
		setJustifications({});
		setPage("dashboard");
		setAuthMode("login");
		setMustChangePassword(false);
		setNewPassword("");
		setConfirmNewPassword("");
		setPasswordChangeError("");
		setNotice("");
		setPasswordChangeSuccessOpen(false);
		navigate("/", { replace: true });
	}

	function openProfile() {
		if (!profile) return;
		setFormError("");
		setNotice("");
		setPage("profile");
	}

	async function startEvaluation(teammateId: string) {
		if (!cycleDashboard?.cycle) return;
		setSelectedId(teammateId);
		setEvaluationGuidelinesOpen(
			evaluationStatuses[teammateId] !== "SUBMITTED" &&
				!evaluationGuidelinesAcknowledgedRef.current,
		);
		setQuestionIndex(0);
		setFormError("");
		setNotice("");
		setPage("evaluation");
		if (loadedEvaluationIdsRef.current.has(teammateId)) {
			setEvaluationView(
				evaluationStatuses[teammateId] === "SUBMITTED"
					? "submitted"
					: "questions",
			);
			const firstCategory = categories.find((category) =>
				category.questions.some(
					(_, index) =>
						ratings[teammateId]?.[category.id]?.[index] === undefined,
				),
			);
			setActiveCategory(
				firstCategory?.id ?? categories[0]?.id ?? activeCategory,
			);
			return;
		}

		setEvaluationLoading(true);
		try {
			const evaluation = await getEvaluation(
				cycleDashboard.cycle.id,
				teammateId,
			);
			loadedEvaluationIdsRef.current.add(teammateId);
			setEvaluationStatuses((current) => ({
				...current,
				[teammateId]: evaluation.status,
			}));
			applySavedEvaluation(evaluation, cycleQuestions);
			setEvaluationView(
				evaluation.status === "SUBMITTED" ? "submitted" : "questions",
			);
			const answersByQuestion = new Map(
				evaluation.answers.map((answer) => [
					answer.cycleQuestionId,
					answer.answer,
				]),
			);
			const firstCategory = categories.find((category) =>
				category.questions.some(
					(question) => typeof answersByQuestion.get(question.id) !== "number",
				),
			);
			setActiveCategory(
				firstCategory?.id ?? categories[0]?.id ?? activeCategory,
			);
		} catch (error) {
			setFormError(
				error instanceof Error
					? error.message
					: "Could not load this evaluation.",
			);
		} finally {
			setEvaluationLoading(false);
		}
	}

	function buildSelectedAnswers(): EvaluationAnswer[] {
		return cycleQuestions.map((question) => {
			if (question.type === "TEXT") {
				return {
					cycleQuestionId: question.id,
					answer: justifications[selectedId] ?? "",
				};
			}
			const categoryQuestions = cycleQuestions.filter(
				(item) => item.type === "RATING" && item.category === question.category,
			);
			const index = categoryQuestions.findIndex(
				(item) => item.id === question.id,
			);
			return {
				cycleQuestionId: question.id,
				answer:
					question.category === "overall-feedback"
						? null
						: (ratings[selectedId]?.[question.category]?.[index] ?? null),
			};
		});
	}

	async function saveSelectedDraft() {
		if (!cycleDashboard?.cycle || !selectedId) return;
		try {
			await saveEvaluationDraft({
				cycleId: cycleDashboard.cycle.id,
				targetId: selectedId,
				answers: buildSelectedAnswers(),
			});
			setEvaluationStatuses((current) => ({
				...current,
				[selectedId]: "DRAFT",
			}));
			setApiError("");
			setFormError("");
			try {
				const refreshed = await getEvaluation(
					cycleDashboard.cycle.id,
					selectedId,
				);
				applySavedEvaluation(refreshed, cycleQuestions);
				setNotice("Draft saved to PeerTrack.");
			} catch (error) {
				setNotice("Draft saved, but refreshing it from the server failed.");
				setApiError(
					error instanceof Error
						? error.message
						: "Could not reload the saved draft.",
				);
			}
		} catch (error) {
			setFormError(
				error instanceof Error ? error.message : "Could not save this draft.",
			);
		}
	}

	function selectCategory(categoryId: CategoryId) {
		setActiveCategory(categoryId);
		const category = categories.find((item) => item.id === categoryId);
		const categoryRatings = ratings[selectedId]?.[categoryId] ?? {};
		const firstUnanswered =
			category?.questions.findIndex(
				(_, index) => categoryRatings[index] === undefined,
			) ?? -1;
		setQuestionIndex(
			categoryId === activeCategory
				? questionIndex
				: firstUnanswered === -1
					? 0
					: firstUnanswered,
		);
		setFormError("");
	}

	function setCurrentRating(rating: number) {
		const normalizedRating = Math.round(rating * 10) / 10;
		setRatings((previous) => ({
			...previous,
			[selectedId]: {
				...previous[selectedId],
				[activeCategory]: {
					...previous[selectedId]?.[activeCategory],
					[questionIndex]: normalizedRating,
				},
			},
		}));
		setFormError("");
		setNotice("");
	}

	function goToPreviousQuestion() {
		if (questionIndex > 0) {
			setQuestionIndex(questionIndex - 1);
		} else if (activeCategoryIndex > 0) {
			const previousCategory = categories[activeCategoryIndex - 1];
			setActiveCategory(previousCategory.id);
			setQuestionIndex(previousCategory.questions.length - 1);
		}
		setFormError("");
	}

	function goToNextQuestion() {
		if (currentRating === null) {
			setFormError("Select a rating before continuing.");
			return;
		}
		setFormError("");
		setNotice("");

		if (questionIndex < (currentCategory?.questions.length ?? 0) - 1) {
			setQuestionIndex(questionIndex + 1);
		} else if (activeCategoryIndex < categories.length - 1) {
			setActiveCategory(categories[activeCategoryIndex + 1].id);
			setQuestionIndex(0);
		} else {
			if (progressCount < totalQuestions) {
				setFormError(
					`Answer all ${totalQuestions} rating questions before continuing.`,
				);
				return;
			}
			setEvaluationView("feedback");
		}
	}

	function continueToReview() {
		if (needsJustification && !justifications[selectedId]?.trim()) {
			setFormError(
				"A short explanation is required because the average rating is below 7.5.",
			);
			return;
		}
		setFormError("");
		setEvaluationView("review");
	}

	function editCategory(categoryId: CategoryId) {
		const category = categories.find((item) => item.id === categoryId);
		const categoryRatings = ratings[selectedId]?.[categoryId] ?? {};
		const firstUnanswered =
			category?.questions.findIndex(
				(_, index) => categoryRatings[index] === undefined,
			) ?? -1;
		setActiveCategory(categoryId);
		setQuestionIndex(firstUnanswered === -1 ? 0 : firstUnanswered);
		setEvaluationView("questions");
		setFormError("");
	}

	async function submitEvaluation() {
		if (progressCount < totalQuestions) {
			setFormError(
				`Complete all ${totalQuestions} rating questions before submitting.`,
			);
			return;
		}
		if (Object.values(teammateEvaluationLoading).some(Boolean)) {
			setFormError(
				"Wait for saved group evaluations to finish loading before submitting.",
			);
			return;
		}
		if (identicalCategories.length) {
			const categoryName =
				categories.find((category) => category.id === identicalCategories[0])
					?.name ?? identicalCategories[0];
			setFormError(`${categoryName}: ${identicalRatingsMessage}`);
			return;
		}
		if (needsJustification && !justifications[selectedId]?.trim()) {
			setFormError(
				"A short explanation is required because the average rating is below 7.5.",
			);
			return;
		}
		if (!cycleDashboard?.cycle) return;
		setIsSubmitting(true);
		try {
			await submitEvaluationApi({
				cycleId: cycleDashboard.cycle.id,
				targetId: selectedId,
				answers: buildSelectedAnswers(),
			});
			setEvaluationStatuses((current) => ({
				...current,
				[selectedId]: "SUBMITTED",
			}));
			setEvaluationView("submitted");
			setFormError("");
			setNotice("");
			try {
				const refreshed = await getEvaluation(
					cycleDashboard.cycle.id,
					selectedId,
				);
				applySavedEvaluation(refreshed, cycleQuestions);
			} catch (error) {
				setApiError(
					error instanceof Error
						? `Submitted, but refreshing the saved evaluation failed: ${error.message}`
						: "Submitted, but refreshing the saved evaluation failed.",
				);
			}
		} catch (error) {
			setFormError(
				error instanceof Error ? error.message : "Could not submit evaluation.",
			);
		} finally {
			setIsSubmitting(false);
		}
	}

	const backgroundDotField = (
		<div
			className="background-dots"
			ref={backgroundFieldRef}
			aria-hidden="true"
		>
			{backgroundDots.map((dot, index) => (
				<span
					className="background-dot"
					key={dot.id}
					ref={(element) => {
						backgroundDotRefs.current[index] = element;
					}}
					style={{ left: `${dot.x}px`, top: `${dot.y}px` }}
				/>
			))}
		</div>
	);

	if (authLoading) {
		return (
			<main className="workspace">
				<p role="status">Restoring your Peer Evaluation session…</p>
			</main>
		);
	}

	if (!profile) {
		return (
			<div
				className="app-shell"
				onPointerLeave={resetBackgroundDots}
				onPointerMove={moveBackgroundDots}
			>
				{backgroundDotField}
				<header className="topbar">
					<div className="brand">
						<img
							className="brand-logo"
							src={PeerTrackLogo}
							alt=""
							aria-hidden="true"
						/>
						<span>Peer Evaluation</span>
					</div>
				</header>
				<main className="auth-layout">
					<section className="auth-intro">
						<p className="eyebrow">2026 - 2027</p>
						<h1>Peer Evaluation</h1>
						<p className="muted">
							Sign in to review your teammates’ contributions for your
							evaluation cycle.
						</p>
					</section>

					<section className="auth-panel" ref={authPanelRef}>
						<div
							aria-hidden={authTransition === "exit"}
							className={`auth-mode-content${authTransition === "idle" ? "" : ` auth-mode-content--${authTransition}`}`}
							onAnimationEnd={(event: AnimationEvent<HTMLDivElement>) => {
								if (event.target !== event.currentTarget) return;
								if (authTransition === "exit") {
									setAuthMode((mode) =>
										mode === "login" ? "register" : "login",
									);
									setAuthTransition("enter");
								} else if (authTransition === "enter") {
									setAuthTransition("idle");
								}
							}}
						>
							<p className="eyebrow">
								{mustChangePassword
									? "One more step"
									: authMode === "login"
										? "Welcome back"
										: "New student"}
							</p>
							<h2>
								{mustChangePassword
									? "Set a new password"
									: authMode === "login"
										? "Sign in"
										: "Create account"}
							</h2>
							{mustChangePassword ? (
								<form className="form-stack" onSubmit={handlePasswordChange}>
									<p className="field-help">
										Your temporary password is for first access only. Choose a new
										password of at least 8 characters to continue.
									</p>
									<label className="field-label">
										New password
										<div className="password-field">
											<input
												autoComplete="new-password"
												className="field-control"
												minLength={8}
												onChange={(event) => {
													setNewPassword(event.target.value);
													setPasswordChangeError("");
												}}
												required
												type={showNewPassword ? "text" : "password"}
												value={newPassword}
											/>
											<button
												aria-label={
													showNewPassword
														? "Hide new password"
														: "Show new password"
												}
												aria-pressed={showNewPassword}
												className="password-toggle"
												onClick={() =>
													setShowNewPassword((visible) => !visible)
												}
												type="button"
											>
												<PasswordVisibilityIcon visible={showNewPassword} />
											</button>
										</div>
									</label>
									<label className="field-label">
										Confirm new password
										<div className="password-field">
											<input
												autoComplete="new-password"
												className="field-control"
												onChange={(event) => {
													setConfirmNewPassword(event.target.value);
													setPasswordChangeError("");
												}}
												required
												type={showConfirmNewPassword ? "text" : "password"}
												value={confirmNewPassword}
											/>
											<button
												aria-label={
													showConfirmNewPassword
														? "Hide confirm password"
														: "Show confirm password"
												}
												aria-pressed={showConfirmNewPassword}
												className="password-toggle"
												onClick={() =>
													setShowConfirmNewPassword((visible) => !visible)
												}
												type="button"
											>
												<PasswordVisibilityIcon
													visible={showConfirmNewPassword}
												/>
											</button>
										</div>
									</label>
									{passwordChangeError && (
										<p className="form-error" role="alert">
											{passwordChangeError}
										</p>
									)}
									<button
										className="button primary full-width"
										disabled={passwordChangeSubmitting}
										type="submit"
									>
										{passwordChangeSubmitting
											? "Updating password…"
											: "Save new password"}
									</button>
									<button
										className="button secondary full-width"
										onClick={signOut}
										type="button"
									>
										Sign out
									</button>
								</form>
							) : authMode === "login" ? (
								<form className="form-stack" onSubmit={handleLogin}>
									<label className="field-label">
										Account type
										<select
											className="field-control"
											onChange={(event) => {
												setLoginAudience(
													event.target.value === "faculty"
														? "faculty"
														: "student",
												);
												setLoginEmail("");
												setLoginError("");
											}}
											value={loginAudience}
										>
											<option value="student">Student</option>
											<option value="faculty">Faculty / administrator</option>
										</select>
									</label>
									<label className="field-label">
										{loginAudience === "faculty"
											? "Faculty ID"
											: "Institutional email"}
										<input
											autoComplete={
												loginAudience === "faculty" ? "off" : "email"
											}
											className="field-control"
											onChange={(event) => {
												setLoginEmail(event.target.value);
												setLoginError("");
												setPasswordShake(false);
											}}
											required
											type={loginAudience === "faculty" ? "text" : "email"}
											value={loginEmail}
										/>
									</label>
									<label className="field-label">
										Password
										<div className="password-field">
											<input
												aria-describedby={
													loginError ? "login-password-error" : undefined
												}
												aria-invalid={Boolean(loginError)}
												autoComplete="current-password"
												className={`field-control${passwordShake ? " password-invalid" : ""}`}
												onAnimationEnd={() => setPasswordShake(false)}
												onChange={(event) => {
													setLoginPassword(event.target.value);
													setLoginError("");
													setPasswordShake(false);
												}}
												required
												type={showPassword ? "text" : "password"}
												value={loginPassword}
											/>
											<button
												aria-label={
													showPassword ? "Hide password" : "Show password"
												}
												aria-pressed={showPassword}
												className="password-toggle"
												onClick={() => setShowPassword((visible) => !visible)}
												type="button"
											>
												<PasswordVisibilityIcon visible={showPassword} />
											</button>
										</div>
									</label>
									{loginAudience === "student" && (
										<p className="field-help">
											New accounts can sign in with the temporary PIN sent to
											their email.
										</p>
									)}
									{loginError && (
										<p
											className="form-error"
											id="login-password-error"
											role="alert"
										>
											{loginError}
										</p>
									)}
									<button
										aria-busy={loginSubmitting}
										aria-live="polite"
										className="button primary full-width"
										disabled={loginSubmitting}
										type="submit"
									>
										{loginSubmitting ? "Signing you in…" : "Sign in"}
									</button>
								</form>
							) : (
								<form className="form-stack" onSubmit={handleRegister}>
									<label className="field-label">
										Student ID
										<input
											autoComplete="off"
											className="field-control"
											onChange={(event) => {
												setRegisterStudentId(event.target.value);
												setRegisterError("");
												setNotice("");
											}}
											required
											type="text"
											value={registerStudentId}
										/>
									</label>
									<label className="field-label">
										Institutional email
										<input
											autoComplete="email"
											className="field-control"
											onChange={(event) => {
												setRegisterEmail(event.target.value);
												setRegisterError("");
												setNotice("");
											}}
											required
											type="email"
											value={registerEmail}
										/>
									</label>
									{registerError && (
										<p className="form-error" role="alert">
											{registerError}
										</p>
									)}
									{formError && <p className="form-error">{formError}</p>}
									{notice && (
										<p className="success-message" role="status">
											{notice}
										</p>
									)}
									<button
										aria-busy={registerSubmitting}
										aria-live="polite"
										className="button primary full-width"
										disabled={registerSubmitting}
										type="submit"
									>
										{registerSubmitting
											? "Creating account…"
											: "Create account"}
									</button>
								</form>
							)}
							{!mustChangePassword && (
								<p className="auth-switch">
									{authMode === "login"
										? "New to Peer Evaluation?"
										: "Already have an account?"}{" "}
									<button
										className="text-button"
										disabled={authTransition !== "idle"}
										onClick={() => {
											setLoginError("");
											setPasswordShake(false);
											setRegisterError("");
											setFormError("");
											setNotice("");
											setAuthTransition("exit");
										}}
										type="button"
									>
										{authMode === "login" ? "Register" : "Sign in"}
									</button>
								</p>
							)}
						</div>
					</section>
				</main>
			</div>
		);
	}

	const isAdminRoute = location.pathname === "/admin";
	if (isAdminRoute && profile.role !== "ADMIN") {
		return (
			<main className="workspace">
				<p className="form-error" role="alert">
					Administrator access is required to view this page.
				</p>
				<button className="button secondary" onClick={signOut} type="button">
					Sign out
				</button>
			</main>
		);
	}

	const studentPage = (
		<div
			className="app-shell"
			onPointerLeave={resetBackgroundDots}
			onPointerMove={moveBackgroundDots}
		>
			{!isAdminRoute && backgroundDotField}
			<header className="topbar">
				<div className="brand">
					<img
						className="brand-logo"
						src={PeerTrackLogo}
						alt=""
						aria-hidden="true"
					/>
					<span>Peer Evaluation</span>
				</div>
				<nav className="header-actions" aria-label="Account navigation">
					<button
						className="header-link"
						onClick={() => {
							setPage("dashboard");
							setNotice("");
						}}
						type="button"
					>
						My evaluations
					</button>
					<button
						className="profile-button"
						onClick={openProfile}
						type="button"
						aria-label={`Open profile for ${profile.name}`}
						title="Profile"
					>
						{getInitials(profile.name)}
					</button>
					<button className="header-link" onClick={signOut} type="button">
						Sign out
					</button>
				</nav>
			</header>

			<dialog
				aria-labelledby="evaluation-guidelines-title evaluation-guidelines-heading"
				className="admin-create-dialog evaluation-guidelines-dialog"
				onCancel={(event) => event.preventDefault()}
				onClose={() => setEvaluationGuidelinesOpen(false)}
				ref={evaluationGuidelinesDialogRef}
			>
				<div className="admin-create-dialog-card">
					<div className="admin-dialog-heading">
						<div>
							<p className="eyebrow" id="evaluation-guidelines-title">
								Before You Begin
							</p>
							<h2 id="evaluation-guidelines-heading">
								Don't Give Everyone the Same Rating
							</h2>
						</div>
					</div>
					<p className="muted admin-period-confirm-copy">
						You can give members similar or repeated ratings, but at least one
						member must have a different average rating in each category.
					</p>
					<p className="muted admin-period-confirm-copy">
						Please rate each member fairly based on their contributions.
					</p>
					<div className="admin-dialog-actions">
						<button
							className="button primary"
							onClick={() => {
								evaluationGuidelinesAcknowledgedRef.current = true;
								setEvaluationGuidelinesOpen(false);
							}}
							type="button"
						>
							Got it, Start Evaluation
						</button>
					</div>
				</div>
			</dialog>

			{page === "dashboard" && (
				<main className="workspace dashboard-workspace">
					<section className="dashboard-content">
						<p className="eyebrow">{profile.subject || "Student"}</p>
						<h1>My evaluations</h1>
						<p className="muted">
							Complete one review for each eligible teammate in your group.
						</p>

						{apiError && (
							<p className="form-error" role="alert">
								{apiError}
							</p>
						)}
						{dashboardLoading && !hasDashboardSnapshot ? (
							<StudentDashboardSkeleton />
						) : (
							<>
								<div className="cycle-summary">
									<div>
										<p className="eyebrow">Evaluation window</p>
										<strong>
											{cycleDashboard?.cycle
												? `${cycleDashboard.cycle.name} · ${cycleDashboard.cycle.status}`
												: "No active evaluation cycle"}
										</strong>
									</div>
									<span>
										{
											Object.values(evaluationStatuses).filter(
												(status) => status === "SUBMITTED",
											).length
										}{" "}
										of {teammates.length} submitted
									</span>
								</div>
								<div className="list-heading">
									<h2>Project teammates</h2>
									<span>{teammates.length} people</span>
								</div>
								<div className="dashboard-list">
									{teammates.length === 0 && (
										<p className="muted">
											{cycleDashboard?.cycle
												? "No eligible teammates are assigned to your group."
												: "There is no open evaluation cycle for your subject."}
										</p>
									)}
									{teammates.map((teammate) => {
										const count = getRatingsForTeammate(
											ratings,
											teammate.id,
											categories,
										).length;
										const teammateDataLoading =
											questionsLoading ||
											teammateEvaluationLoading[teammate.id] === true;
										const submitted =
											evaluationStatuses[teammate.id] === "SUBMITTED";
										const status =
											evaluationStatuses[teammate.id] === "DRAFT"
												? "Draft"
												: submitted
													? "Submitted"
													: count > 0
														? "In progress"
														: "Not started";
										return (
											<button
												className="dashboard-person"
												disabled={
													!cycleDashboard?.cycle ||
													dashboardLoading ||
													questionsLoading ||
													categories.length === 0
												}
												key={teammate.id}
												onClick={() => startEvaluation(teammate.id)}
												type="button"
											>
												<span className="person-info">
													<strong>{teammate.name}</strong>
													<small>
														{status} ·{" "}
														{teammateDataLoading ? (
															<span
																aria-label={`Loading ${teammate.name}'s saved answers`}
																className="skeleton dashboard-skeleton-answer-count"
																role="status"
															/>
														) : (
															`${count} of ${totalQuestions} answers`
														)}
													</small>
												</span>
												{teammateDataLoading ? (
													<span
														aria-hidden="true"
														className="skeleton dashboard-person-progress-skeleton"
													/>
												) : (
													<span
														className="progress-track"
														role="progressbar"
														aria-label={`${teammate.name} evaluation progress`}
														aria-valuemin={0}
														aria-valuemax={totalQuestions}
														aria-valuenow={count}
													>
														<span
															aria-hidden="true"
															style={{
																width: totalQuestions
																	? `${(count / totalQuestions) * 100}%`
																	: "0%",
															}}
														/>
													</span>
												)}
												<span className="row-action">
													{questionsLoading ? (
														<span
															aria-hidden="true"
															className="skeleton dashboard-skeleton-action"
														/>
													) : categories.length === 0 ? (
														"Unavailable"
													) : submitted ? (
														"View status"
													) : count > 0 ? (
														"Continue"
													) : (
														"Start"
													)}
												</span>
											</button>
										);
									})}
								</div>
							</>
						)}
						{notice && <p className="success-message">{notice}</p>}
					</section>
				</main>
			)}

			{page === "profile" && (
				<main className="workspace profile-workspace">
					<section className="profile-content">
						<button
							className="text-button back-link"
							onClick={() => {
								setPage("dashboard");
								setFormError("");
							}}
							type="button"
						>
							← Back to evaluations
						</button>
						<p className="eyebrow">Account</p>
						<h1>Your profile</h1>
						<p className="muted">
							Student and group records are managed from the approved roster.
						</p>
						<div className="profile-form">
							<label className="field-label">
								Full name
								<input
									className="field-control"
									readOnly
									value={profile.name}
								/>
							</label>
							<label className="field-label">
								Email address
								<input
									className="field-control"
									readOnly
									value={profile.email}
								/>
							</label>
							<div className="profile-meta">
								<span>Role</span>
								<strong>{profile.role}</strong>
								<span>Class</span>
								<strong>{profile.subject || "Not assigned"}</strong>
								<span>Section</span>
								<strong>{profile.section || "Not assigned"}</strong>
								<span>Team</span>
								<strong>{profile.teamCode || "Not assigned"}</strong>
							</div>
							<button
								className="button primary"
								onClick={() => {
									setProfilePasswordError("");
									setChangePasswordOpen(true);
								}}
								type="button"
							>
								Change password
							</button>
						</div>
					</section>
				</main>
			)}

			<dialog
				aria-labelledby="change-password-heading"
				className="admin-create-dialog password-change-dialog"
				onCancel={(event) => {
					event.preventDefault();
					closeChangePasswordDialog();
				}}
				onClose={() => setChangePasswordOpen(false)}
				ref={changePasswordDialogRef}
			>
				<form
					className="admin-create-dialog-card form-stack"
					onSubmit={handleProfilePasswordChange}
				>
					<div className="admin-dialog-heading">
						<div>
							<p className="eyebrow">Account security</p>
							<h2 id="change-password-heading">Change password</h2>
						</div>
						<button
							aria-label="Close change password dialog"
							className="admin-dialog-close"
							disabled={profilePasswordSubmitting}
							onClick={closeChangePasswordDialog}
							type="button"
						>
							×
						</button>
					</div>
					<label className="field-label">
						Current password
						<div className="password-field">
							<input
								autoComplete="current-password"
								className="field-control"
								onChange={(event) => {
									setCurrentPassword(event.target.value);
									setProfilePasswordError("");
								}}
								required
								type={showCurrentPassword ? "text" : "password"}
								value={currentPassword}
							/>
							<button
								aria-label={
									showCurrentPassword
										? "Hide current password"
										: "Show current password"
								}
								className="password-toggle"
								onClick={() =>
									setShowCurrentPassword((visible) => !visible)
								}
								type="button"
							>
								<PasswordVisibilityIcon visible={showCurrentPassword} />
							</button>
						</div>
					</label>
					<label className="field-label">
						New password
						<div className="password-field">
							<input
								autoComplete="new-password"
								className="field-control"
								minLength={8}
								onChange={(event) => {
									setProfileNewPassword(event.target.value);
									setProfilePasswordError("");
								}}
								required
								type={showNewPassword ? "text" : "password"}
								value={profileNewPassword}
							/>
							<button
								aria-label={
									showNewPassword ? "Hide new password" : "Show new password"
								}
								className="password-toggle"
								onClick={() => setShowNewPassword((visible) => !visible)}
								type="button"
							>
								<PasswordVisibilityIcon visible={showNewPassword} />
							</button>
						</div>
					</label>
					<label className="field-label">
						Confirm new password
						<div className="password-field">
							<input
								autoComplete="new-password"
								className="field-control"
								minLength={8}
								onChange={(event) => {
									setProfileConfirmPassword(event.target.value);
									setProfilePasswordError("");
								}}
								required
								type={showConfirmNewPassword ? "text" : "password"}
								value={profileConfirmPassword}
							/>
							<button
								aria-label={
									showConfirmNewPassword
										? "Hide confirm password"
										: "Show confirm password"
								}
								className="password-toggle"
								onClick={() =>
									setShowConfirmNewPassword((visible) => !visible)
								}
								type="button"
							>
								<PasswordVisibilityIcon visible={showConfirmNewPassword} />
							</button>
						</div>
					</label>
					{profilePasswordError && (
						<p className="form-error" role="alert">
							{profilePasswordError}
						</p>
					)}
					<div className="admin-dialog-actions">
						<button
							className="button secondary"
							disabled={profilePasswordSubmitting}
							onClick={closeChangePasswordDialog}
							type="button"
						>
							Cancel
						</button>
						<button
							aria-busy={profilePasswordSubmitting}
							className="button primary"
							disabled={profilePasswordSubmitting}
							type="submit"
						>
							{profilePasswordSubmitting
								? "Updating password…"
								: "Update password"}
						</button>
					</div>
				</form>
			</dialog>

			<dialog
				aria-labelledby="password-change-success-heading"
				className="admin-create-dialog password-change-success-dialog"
				onCancel={(event) => event.preventDefault()}
				ref={passwordChangeSuccessDialogRef}
			>
				<div className="admin-create-dialog-card">
					<div className="admin-dialog-heading">
						<div>
							<p className="eyebrow">Password updated</p>
							<h2 id="password-change-success-heading">
								Your password has been changed successfully
							</h2>
						</div>
					</div>
					<p className="muted">
						For security, you’ll be signed out and asked to sign in again.
					</p>
				</div>
			</dialog>

			{page === "evaluation" && (
				<main className="workspace">
					<aside className="sidebar" aria-label="Evaluation teammates">
						<button
							className="text-button back-link sidebar-back"
							onClick={() => setPage("dashboard")}
							type="button"
						>
							← All Evaluations
						</button>
						<p className="eyebrow">{profile.subject || "Student"}</p>
						<h1>Team evaluation</h1>
						<div className="cycle-status">
							{cycleDashboard?.cycle
								? `${cycleDashboard.cycle.name} · ${cycleDashboard.cycle.status}`
								: "No active cycle"}
						</div>
						<nav className="teammate-list" aria-label="Choose a teammate">
							{teammates.map((teammate) => {
								const count = getRatingsForTeammate(
									ratings,
									teammate.id,
									categories,
								).length;
								const submitted =
									evaluationStatuses[teammate.id] === "SUBMITTED";
								const status = submitted
									? "Submitted"
									: count > 0
										? `${count} of ${totalQuestions} answered`
										: "Not started";
								return (
									<button
										className={
											selectedId === teammate.id
												? "teammate active"
												: "teammate"
										}
										key={teammate.id}
										onClick={() => startEvaluation(teammate.id)}
										disabled={
											evaluationLoading ||
											teammateEvaluationLoading[teammate.id] === true ||
											!cycleDashboard?.cycle
										}
										type="button"
									>
										<span>{teammate.name}</span>
										<small>{status}</small>
									</button>
								);
							})}
						</nav>
					</aside>

					<section className="evaluation-panel" aria-live="polite">
						<div className="panel-heading">
							<div>
								<p className="eyebrow">
									{evaluationView === "submitted"
										? "Evaluation complete"
										: evaluationView === "review"
											? "Final review"
											: evaluationView === "feedback"
												? "Final feedback"
												: "Evaluating teammate"}
								</p>
								<h2>{selectedTeammate.name}</h2>
							</div>
							<span className="saved-state">
								{isSubmitting
									? "Submitting"
									: isSubmitted
										? "Submitted"
										: progressCount > 0
											? "In progress"
											: "Not started"}
							</span>
						</div>
						{apiError && (
							<p className="form-error" role="alert">
								{apiError}
							</p>
						)}

						{evaluationLoading || isSubmitting ? (
							<EvaluationLoadingSkeleton submitting={isSubmitting} />
						) : !cycleDashboard?.cycle || categories.length === 0 ? (
							<div className="completion-panel">
								<p className="muted">
									No open evaluation with assigned rating questions is
									available.
								</p>
								<button
									className="button secondary"
									onClick={() => setPage("dashboard")}
									type="button"
								>
									Back to evaluations
								</button>
							</div>
						) : evaluationView === "submitted" ? (
							<div className="completion-panel">
								<p className="eyebrow">Thank you</p>
								<h3>Your evaluation has been submitted.</h3>
								<p className="muted">
									Thank you for taking the time to share your feedback.
								</p>
								<button
									className="button primary"
									onClick={() => setPage("dashboard")}
									type="button"
								>
									Back to evaluations
								</button>
							</div>
						) : (
							<>
								{evaluationView !== "feedback" && (
									<div
										className="category-tabs"
										role="tablist"
										aria-label="Evaluation categories"
									>
										{categories.map((category) => {
											const answered = category.questions.filter(
												(_, index) =>
													ratings[selectedId]?.[category.id]?.[index] !==
													undefined,
											).length;
											return (
												<button
													aria-selected={activeCategory === category.id}
													className={
														activeCategory === category.id ? "active" : ""
													}
													key={category.id}
													onClick={() =>
														evaluationView === "review"
															? editCategory(category.id)
															: selectCategory(category.id)
													}
													role="tab"
													type="button"
												>
													{category.name}
													<span className="tab-count">
														{answered}/{category.questions.length}
													</span>
													{identicalCategories.includes(category.id) && (
														<span className="category-warning-indicator">
															Needs adjustment
														</span>
													)}
												</button>
											);
										})}
									</div>
								)}

								{evaluationView === "questions" ? (
									<>
										<div className="overall-progress">
											<span>
												Question {questionNumber} of {totalQuestions}
											</span>
											<span>{progressCount} answered</span>
											<div className="progress-track">
												<span
													style={{
														width: `${(progressCount / totalQuestions) * 100}%`,
													}}
												/>
											</div>
										</div>
										<div className="question-card">
											{questionTitle && (
												<h3 className="question-title">{questionTitle}</h3>
											)}
											<p className="question-description">
												{questionDescription}
											</p>
											<fieldset>
												<legend>Rating · 1 is lowest, 10 is highest</legend>
												<div className="rating-control">
													<div className="rating-slider-header">
														<span>Current rating</span>
														<output
															className="rating-value"
															htmlFor={`rating-${selectedId}-${activeCategory}-${questionIndex}`}
														>
															{currentRating === null
																? "Not selected"
																: currentRating.toFixed(1)}
														</output>
													</div>
													<input
														aria-label="Rating"
														aria-valuetext={
															currentRating === null
																? "Not selected"
																: currentRating.toFixed(1)
														}
														className="rating-slider"
														disabled={isSubmitted}
														id={`rating-${selectedId}-${activeCategory}-${questionIndex}`}
														max="10"
														min="1"
														onChange={(event) =>
															setCurrentRating(
																event.currentTarget.valueAsNumber,
															)
														}
														onKeyUp={(event) => {
															if (
																event.key.startsWith("Arrow") ||
																["Home", "End", "PageUp", "PageDown"].includes(
																	event.key,
																)
															) {
																setCurrentRating(
																	event.currentTarget.valueAsNumber,
																);
															}
														}}
														onPointerUp={(event) =>
															setCurrentRating(
																event.currentTarget.valueAsNumber,
															)
														}
														step="0.1"
														type="range"
														value={currentRating ?? 5.5}
													/>
													<div className="rating-scale" aria-hidden="true">
														<span>1</span>
														<span>10</span>
													</div>
												</div>
											</fieldset>
										</div>
										{identicalCategories.includes(activeCategory) && (
											<p
												className="form-error category-rating-warning"
												role="alert"
											>
												{currentCategory.name}: {identicalRatingsMessage}
											</p>
										)}
										{formError && <p className="form-error">{formError}</p>}
										{notice && <p className="success-message">{notice}</p>}
										<div className="panel-actions evaluation-actions">
											<button
												className="button secondary"
												disabled={questionNumber === 1}
												onClick={goToPreviousQuestion}
												type="button"
											>
												Previous
											</button>
											<div className="action-group">
												<button
													className="button secondary"
													disabled={isSubmitted}
													onClick={saveSelectedDraft}
													type="button"
												>
													Save draft
												</button>
												<button
													className="button primary"
													disabled={isSubmitted}
													onClick={goToNextQuestion}
													type="button"
												>
													{questionIndex ===
													(currentCategory?.questions.length ?? 0) - 1
														? "Save and continue"
														: "Next"}
												</button>
											</div>
										</div>
									</>
								) : evaluationView === "feedback" ? (
									<div className="feedback-step">
										<div className="question-card feedback-card">
											<p className="question-count">Final question</p>
											<h3>
												{feedbackQuestion?.text ??
													"What else would you like to share about this teammate?"}
											</h3>
											<p className="muted">
												Add any final comments about their contribution or your
												experience working together.
											</p>
											<label className="field-label justification-field">
												{needsJustification
													? "Final feedback (required)"
													: "Final feedback (optional)"}
												<textarea
													aria-invalid={
														Boolean(formError) &&
														needsJustification &&
														!justifications[selectedId]?.trim()
													}
													aria-describedby={
														formError ? "evaluation-feedback-error" : undefined
													}
													aria-required={needsJustification}
													className="field-control"
													disabled={isSubmitted}
													onChange={(event) => {
														setJustifications((previous) => ({
															...previous,
															[selectedId]: event.target.value,
														}));
														setFormError("");
													}}
													placeholder="Write your final feedback here."
													rows={6}
													value={justifications[selectedId] ?? ""}
												/>
											</label>
										</div>
										{identicalCategories.map((categoryId) => (
											<p
												className="form-error category-rating-warning"
												key={categoryId}
												role="alert"
											>
												{categoryLabels[categoryId]}: {identicalRatingsMessage}
											</p>
										))}
										{formError && (
											<p
												className="form-error"
												id="evaluation-feedback-error"
												role="alert"
											>
												{formError}
											</p>
										)}
										<div className="panel-actions">
											<button
												className="button secondary"
												onClick={() => {
													setEvaluationView("questions");
													const lastCategory =
														categories[categories.length - 1];
													setActiveCategory(lastCategory.id);
													setQuestionIndex(lastCategory.questions.length - 1);
													setFormError("");
												}}
												type="button"
											>
												Back to questions
											</button>
											<button
												className="button primary"
												onClick={continueToReview}
												type="button"
											>
												Save and continue
											</button>
										</div>
									</div>
								) : (
									<div className="review-content">
										<p className="muted">
											Check your answers before submitting. You can return to
											any category to make changes.
										</p>
										{categories.map((category) => (
											<section className="review-category" key={category.id}>
												<div className="review-category-heading">
													<div>
														<p className="eyebrow">{category.name}</p>
														<strong>
															{(
																category.questions
																	.map(
																		(_, index) =>
																			ratings[selectedId]?.[category.id]?.[
																				index
																			] ?? 0,
																	)
																	.reduce((sum, rating) => sum + rating, 0) /
																category.questions.length
															).toFixed(2)}{" "}
															average
														</strong>
													</div>
													<button
														className="text-button"
														onClick={() => editCategory(category.id)}
														type="button"
													>
														Edit answers
													</button>
												</div>
												{identicalCategories.includes(category.id) && (
													<p
														className="form-error category-rating-warning"
														role="alert"
													>
														{category.name}: {identicalRatingsMessage}
													</p>
												)}
												<ol className="review-ratings">
													{category.questions.map((question, index) => (
														<li key={question.id}>
															{ratings[selectedId]?.[category.id]?.[index] ??
																"—"}
														</li>
													))}
												</ol>
											</section>
										))}

										<div className="review-summary">
											<span>Overall average</span>
											<strong>{averageRating.toFixed(2)} / 10</strong>
										</div>
										<section className="review-feedback">
											<div className="review-feedback-heading">
												<p className="eyebrow">Final feedback</p>
												<button
													className="text-button"
													onClick={() => {
														setEvaluationView("feedback");
														setFormError("");
													}}
													type="button"
												>
													Edit feedback
												</button>
											</div>
											<p>
												{justifications[selectedId]?.trim() ||
													"No additional feedback provided."}
											</p>
										</section>
										{formError && <p className="form-error">{formError}</p>}
										<div className="panel-actions">
											<button
												className="button secondary"
												onClick={() => {
													setEvaluationView("questions");
													const lastCategory =
														categories[categories.length - 1];
													setActiveCategory(lastCategory.id);
													setQuestionIndex(lastCategory.questions.length - 1);
													setFormError("");
												}}
												type="button"
											>
												Back to questions
											</button>
											<button
												className="button primary"
												disabled={isSubmitted}
												onClick={submitEvaluation}
												type="button"
											>
												Submit evaluation
											</button>
										</div>
									</div>
								)}
							</>
						)}
					</section>
				</main>
			)}
		</div>
	);

	if (profile.role !== "ADMIN") return studentPage;

	return (
		<>
			{(hasVisitedAdminRoute || isAdminRoute) && (
				<div hidden={!isAdminRoute}>
					<div
						className="app-shell"
						onPointerLeave={resetBackgroundDots}
						onPointerMove={moveBackgroundDots}
					>
						{isAdminRoute && backgroundDotField}
						<header className="topbar">
							<div className="brand">
								<img
									className="brand-logo"
									src={PeerTrackLogo}
									alt=""
									aria-hidden="true"
								/>
								<span>Peer Evaluation</span>
							</div>
							<nav className="header-actions" aria-label="Account navigation">
								<button className="header-link" onClick={signOut} type="button">
									Sign out
								</button>
							</nav>
						</header>
						<AdminDashboard
							onEvaluationDataChanged={() =>
								setStudentDataRevision((revision) => revision + 1)
							}
						/>
					</div>
				</div>
			)}
			{!isAdminRoute && studentPage}
		</>
	);
}
