import {
	type AnimationEvent,
	type FormEvent,
	type PointerEvent,
	useEffect,
	useLayoutEffect,
	useRef,
	useState,
} from "react";
import { useLocation } from "react-router-dom";
import AdminDashboard from "./AdminDashboard";
import PeerTrackLogo from "./assets/PeerTrackLogo.png";

type CategoryId = "documentation" | "software" | "research";
type Page = "dashboard" | "evaluation" | "profile";
type AuthMode = "login" | "register";
type EvaluationView = "questions" | "feedback" | "review" | "submitted";
type Profile = { name: string; email: string };
type Ratings = Record<
	string,
	Partial<Record<CategoryId, Record<number, number>>>
>;
type TextByTeammate = Record<string, string>;
type BackgroundDot = { id: string; x: number; y: number };
type DotOffset = { x: number; y: number };
type BackgroundSize = { width: number; height: number };

const featuredProfile = {
	name: "Jordan Reyes",
	email: "student@peertrack.test",
};
const demoPassword = "peertrack123";

const teammates = [
	{ id: "1", name: "Alex Santos" },
	{ id: "2", name: "Mika Torres" },
	{ id: "3", name: "Sam Rivera" },
];

const categories: {
	id: CategoryId;
	name: string;
	questions: string[];
}[] = [
	{
		id: "documentation",
		name: "Documentation",
		questions: [
			"How consistently did this teammate document their work?",
			"How clear were their written updates to the team?",
			"How useful were the notes or records they shared?",
			"How carefully did they keep project information organized?",
			"How well did they explain decisions in writing?",
			"How reliably did they update shared project materials?",
			"How easy was it to follow the work they documented?",
			"How complete were the details they recorded?",
			"How promptly did they share relevant written information?",
			"Overall, how would you rate their documentation contribution?",
		],
	},
	{
		id: "software",
		name: "Software",
		questions: [
			"How reliably did this teammate complete their software tasks?",
			"How well did their work meet the team's agreed requirements?",
			"How carefully did they check their work before sharing it?",
			"How effectively did they solve technical problems?",
			"How well did they coordinate software work with teammates?",
			"How consistently did they follow the team's development process?",
			"How maintainable was the work they contributed?",
			"How promptly did they address feedback on their work?",
			"How well did they communicate technical blockers?",
			"Overall, how would you rate their software contribution?",
		],
	},
	{
		id: "research",
		name: "Research",
		questions: [
			"How thoroughly did this teammate investigate the project topic?",
			"How relevant were the sources they brought to the team?",
			"How carefully did they assess the information they found?",
			"How clearly did they summarize research findings?",
			"How well did they connect research to project decisions?",
			"How consistently did they share useful findings with teammates?",
			"How reliably did they complete agreed research tasks?",
			"How well did they identify gaps that needed more investigation?",
			"How carefully did they distinguish evidence from assumptions?",
			"Overall, how would you rate their research contribution?",
		],
	},
];

const questionsPerCategory = 10;
const totalQuestions = categories.length * questionsPerCategory;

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

function getNameFromEmail(email: string) {
	if (email.toLowerCase() === featuredProfile.email)
		return featuredProfile.name;
	const localPart = email.split("@")[0] ?? "Student";
	return localPart
		.split(/[._-]/)
		.filter(Boolean)
		.map((part) => part.charAt(0).toUpperCase() + part.slice(1))
		.join(" ");
}

function getRatingsForTeammate(ratings: Ratings, teammateId: string) {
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
	const [profile, setProfile] = useState<Profile | null>(null);
	const [page, setPage] = useState<Page>("dashboard");
	const [authMode, setAuthMode] = useState<AuthMode>("login");
	const [authTransition, setAuthTransition] = useState<
		"idle" | "exit" | "enter"
	>("idle");
	const [loginEmail, setLoginEmail] = useState("");
	const [loginPassword, setLoginPassword] = useState("");
	const [loginError, setLoginError] = useState("");
	const [passwordShake, setPasswordShake] = useState(false);
	const [showPassword, setShowPassword] = useState(false);
	const [registerName, setRegisterName] = useState("");
	const [registerEmail, setRegisterEmail] = useState("");
	const [registerPassword, setRegisterPassword] = useState("");
	const [registerConfirmPassword, setRegisterConfirmPassword] = useState("");
	const [registerPasswordError, setRegisterPasswordError] = useState("");
	const [profileName, setProfileName] = useState("");
	const [profileEmail, setProfileEmail] = useState("");
	const [selectedId, setSelectedId] = useState(teammates[0].id);
	const [activeCategory, setActiveCategory] =
		useState<CategoryId>("documentation");
	const [questionIndex, setQuestionIndex] = useState(0);
	const [evaluationView, setEvaluationView] =
		useState<EvaluationView>("questions");
	const [ratings, setRatings] = useState<Ratings>({});
	const [justifications, setJustifications] = useState<TextByTeammate>({});
	const [submittedIds, setSubmittedIds] = useState<string[]>([]);
	const [formError, setFormError] = useState("");
	const [notice, setNotice] = useState("");
	const [backgroundDots, setBackgroundDots] = useState<BackgroundDot[]>([]);
	const authPanelRef = useRef<HTMLElement | null>(null);
	const backgroundFieldRef = useRef<HTMLDivElement | null>(null);
	const backgroundSizeRef = useRef<BackgroundSize | null>(null);
	const backgroundDotRefs = useRef<Array<HTMLSpanElement | null>>([]);
	const backgroundPointerRef = useRef<DotOffset | null>(null);
	const backgroundOffsetsRef = useRef<DotOffset[]>([]);
	const backgroundFrameRef = useRef<number | null>(null);
	const isAuthPage = profile === null;

	useEffect(() => {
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
	}, []);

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

	const selectedTeammate =
		teammates.find((teammate) => teammate.id === selectedId) ?? teammates[0];
	const currentCategory =
		categories.find((category) => category.id === activeCategory) ??
		categories[0];
	const currentRating =
		ratings[selectedId]?.[activeCategory]?.[questionIndex] ?? null;
	const teammateRatings = getRatingsForTeammate(ratings, selectedId);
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
		activeCategoryIndex * questionsPerCategory + questionIndex + 1;
	const isSubmitted = submittedIds.includes(selectedId);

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

	function signIn(name: string, email: string) {
		setProfile({ name: name.trim(), email: email.trim() });
		setPage("dashboard");
		setFormError("");
		setNotice("");
	}

	function handleLogin(event: FormEvent<HTMLFormElement>) {
		event.preventDefault();
		if (loginPassword !== demoPassword) {
			setLoginError("Incorrect password. Please try again.");
			setPasswordShake(true);
			return;
		}
		setLoginError("");
		signIn(getNameFromEmail(loginEmail), loginEmail);
		setLoginPassword("");
	}

	function handleRegister(event: FormEvent<HTMLFormElement>) {
		event.preventDefault();
		if (registerPassword !== registerConfirmPassword) {
			setRegisterPasswordError("Passwords do not match.");
			return;
		}
		setRegisterPasswordError("");
		signIn(registerName, registerEmail);
		setRegisterPassword("");
		setRegisterConfirmPassword("");
	}

	function handleProfileSave(event: FormEvent<HTMLFormElement>) {
		event.preventDefault();
		if (!profileName.trim() || !profileEmail.trim()) {
			setFormError("Name and email are required.");
			return;
		}
		setProfile({ name: profileName.trim(), email: profileEmail.trim() });
		setFormError("");
		setNotice("Profile updated.");
		setPage("dashboard");
	}

	function signOut() {
		setProfile(null);
		setPage("dashboard");
		setAuthMode("login");
		setNotice("");
	}

	function openProfile() {
		if (!profile) return;
		setProfileName(profile.name);
		setProfileEmail(profile.email);
		setFormError("");
		setNotice("");
		setPage("profile");
	}

	function startEvaluation(teammateId: string) {
		setSelectedId(teammateId);
		setActiveCategory("documentation");
		setQuestionIndex(0);
		setEvaluationView(
			submittedIds.includes(teammateId) ? "submitted" : "questions",
		);
		setFormError("");
		setNotice("");
		setPage("evaluation");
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
			setQuestionIndex(questionsPerCategory - 1);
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

		if (questionIndex < questionsPerCategory - 1) {
			setQuestionIndex(questionIndex + 1);
		} else if (activeCategoryIndex < categories.length - 1) {
			setActiveCategory(categories[activeCategoryIndex + 1].id);
			setQuestionIndex(0);
		} else {
			if (progressCount < totalQuestions) {
				setFormError(
					"Answer every question in all three categories before continuing.",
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

	function submitEvaluation() {
		if (progressCount < totalQuestions) {
			setFormError("Complete all 30 questions before submitting.");
			return;
		}
		if (needsJustification && !justifications[selectedId]?.trim()) {
			setFormError(
				"A short explanation is required because the average rating is below 7.5.",
			);
			return;
		}
		setSubmittedIds((previous) =>
			previous.includes(selectedId) ? previous : [...previous, selectedId],
		);
		setEvaluationView("submitted");
		setFormError("");
		setNotice("");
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

	if (location.pathname === "/admin") {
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
				<AdminDashboard />
			</div>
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
							Sign in to review your teammates’ contributions across
							documentation, software, and research.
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
								{authMode === "login" ? "Welcome back" : "New student"}
							</p>
							<h2>{authMode === "login" ? "Sign in" : "Create account"}</h2>
							{authMode === "login" ? (
								<form className="form-stack" onSubmit={handleLogin}>
									<label className="field-label">
										Email address
										<input
											autoComplete="email"
											className="field-control"
											onChange={(event) => {
												setLoginEmail(event.target.value);
												setLoginError("");
												setPasswordShake(false);
											}}
											required
											type="email"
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
									{loginError && (
										<p
											className="form-error"
											id="login-password-error"
											role="alert"
										>
											{loginError}
										</p>
									)}
									<button className="button primary full-width" type="submit">
										Sign in
									</button>
								</form>
							) : (
								<form className="form-stack" onSubmit={handleRegister}>
									<label className="field-label">
										Full name
										<input
											autoComplete="name"
											className="field-control"
											onChange={(event) => setRegisterName(event.target.value)}
											required
											type="text"
											value={registerName}
										/>
									</label>
									<label className="field-label">
										Email address
										<input
											autoComplete="email"
											className="field-control"
											onChange={(event) => setRegisterEmail(event.target.value)}
											required
											type="email"
											value={registerEmail}
										/>
									</label>
									<label className="field-label">
										Password
										<div className="password-field">
											<input
												aria-describedby={
													registerPasswordError
														? "register-password-error"
														: undefined
												}
												aria-invalid={Boolean(registerPasswordError)}
												autoComplete="new-password"
												className="field-control"
												minLength={8}
												onChange={(event) => {
													setRegisterPassword(event.target.value);
													setRegisterPasswordError("");
												}}
												required
												type={showPassword ? "text" : "password"}
												value={registerPassword}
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
										<span className="field-help">At least 8 characters.</span>
									</label>
									<label className="field-label">
										Confirm password
										<div className="password-field">
											<input
												aria-describedby={
													registerPasswordError
														? "register-password-error"
														: undefined
												}
												aria-invalid={Boolean(registerPasswordError)}
												autoComplete="new-password"
												className="field-control"
												onChange={(event) => {
													setRegisterConfirmPassword(event.target.value);
													setRegisterPasswordError("");
												}}
												required
												type={showPassword ? "text" : "password"}
												value={registerConfirmPassword}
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
									{registerPasswordError && (
										<p
											className="form-error"
											id="register-password-error"
											role="alert"
										>
											{registerPasswordError}
										</p>
									)}
									{formError && <p className="form-error">{formError}</p>}
									<button className="button primary full-width" type="submit">
										Create account
									</button>
								</form>
							)}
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
										setFormError("");
										setAuthTransition("exit");
									}}
									type="button"
								>
									{authMode === "login" ? "Register" : "Sign in"}
								</button>
							</p>
						</div>
					</section>
				</main>
			</div>
		);
	}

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

			{page === "dashboard" && (
				<main className="workspace dashboard-workspace">
					<section className="dashboard-content">
						<p className="eyebrow">*Your Subject*</p>
						<h1>My evaluations</h1>
						<p className="muted">
							Complete one review for each teammate across documentation,
							software, and research.
						</p>

						<div className="cycle-summary">
							<div>
								<p className="eyebrow">Evaluation window</p>
								<strong>Open until Dec 18</strong>
							</div>
							<span>
								{submittedIds.length} of {teammates.length} submitted
							</span>
						</div>

						<div className="list-heading">
							<h2>Project teammates</h2>
							<span>{teammates.length} people</span>
						</div>
						<div className="dashboard-list">
							{teammates.map((teammate) => {
								const count = getRatingsForTeammate(
									ratings,
									teammate.id,
								).length;
								const submitted = submittedIds.includes(teammate.id);
								const status = submitted
									? "Submitted"
									: count > 0
										? "In progress"
										: "Not started";
								return (
									<button
										className="dashboard-person"
										key={teammate.id}
										onClick={() => startEvaluation(teammate.id)}
										type="button"
									>
										<span className="person-info">
											<strong>{teammate.name}</strong>
											<small>
												{status} · {count} of {totalQuestions} answers
											</small>
										</span>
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
													width: `${(count / totalQuestions) * 100}%`,
												}}
											/>
										</span>
										<span className="row-action">
											{submitted
												? "View status"
												: count > 0
													? "Continue"
													: "Start"}
										</span>
									</button>
								);
							})}
						</div>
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
						<p className="muted">Update your account information.</p>
						<form className="profile-form" onSubmit={handleProfileSave}>
							<label className="field-label">
								Full name
								<input
									autoComplete="name"
									className="field-control"
									onChange={(event) => setProfileName(event.target.value)}
									required
									type="text"
									value={profileName}
								/>
							</label>
							<label className="field-label">
								Email address
								<input
									autoComplete="email"
									className="field-control"
									onChange={(event) => setProfileEmail(event.target.value)}
									required
									type="email"
									value={profileEmail}
								/>
							</label>
							<div className="profile-meta">
								<span>Role</span>
								<strong>Student</strong>
								<span>Class</span>
								<strong>Capstone/Software Engineering/Others</strong>
							</div>
							{formError && <p className="form-error">{formError}</p>}
							<div className="panel-actions">
								<button
									className="button secondary"
									onClick={() => setPage("dashboard")}
									type="button"
								>
									Cancel
								</button>
								<button className="button primary" type="submit">
									Save profile
								</button>
							</div>
						</form>
					</section>
				</main>
			)}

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
						<p className="eyebrow">*Your Subject*</p>
						<h1>Team evaluation</h1>
						<div className="cycle-status">Open until Dec 18</div>
						<nav className="teammate-list" aria-label="Choose a teammate">
							{teammates.map((teammate) => {
								const count = getRatingsForTeammate(
									ratings,
									teammate.id,
								).length;
								const submitted = submittedIds.includes(teammate.id);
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
								{isSubmitted
									? "Submitted"
									: progressCount > 0
										? "In progress"
										: "Not started"}
							</span>
						</div>

						{evaluationView === "submitted" ? (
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
											const answered = Object.keys(
												ratings[selectedId]?.[category.id] ?? {},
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
														{answered}/{questionsPerCategory}
													</span>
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
											<p className="question-count">
												{currentCategory.name} · Question {questionIndex + 1} of{" "}
												{questionsPerCategory}
											</p>
											<h3>{currentCategory.questions[questionIndex]}</h3>
											<p className="muted">
												Rate the contribution you observed during the course.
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
													className="button primary"
													onClick={goToNextQuestion}
													type="button"
												>
													{questionIndex === questionsPerCategory - 1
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
												What else would you like to share about this teammate?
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
													setActiveCategory("research");
													setQuestionIndex(questionsPerCategory - 1);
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
																questionsPerCategory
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
												<ol className="review-ratings">
													{category.questions.map((question, index) => (
														<li key={question}>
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
													setActiveCategory("research");
													setQuestionIndex(questionsPerCategory - 1);
													setFormError("");
												}}
												type="button"
											>
												Back to questions
											</button>
											<button
												className="button primary"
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
}
