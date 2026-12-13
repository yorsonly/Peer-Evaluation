import { useEffect, useMemo, useState } from "react";
import type { FormEvent } from "react";

type ApiErrorPayload = { detail?: string; message?: string };
type AuthMode = { mode: string };
type Account = { id: string; email: string; displayName: string; roles: string[] };
type Category = "DOCUMENTATION" | "SOFTWARE" | "RESEARCH";
type Cycle = {
  id: string;
  name: string;
  status: string;
  opensAt: string | null;
  closesAt: string | null;
  justificationThreshold: number;
};
type Teammate = { id: string; displayName: string; evaluationStatus: string };
type ClassWorkspace = {
  classId: string;
  classCode: string;
  classTitle: string;
  termLabel: string;
  teamId: string;
  teamName: string;
  cycle: Cycle | null;
  teammates: Teammate[];
};
type Workspace = { actor: Account; classes: ClassWorkspace[] };
type Question = { id: string; category: Category; position: number; wording: string };
type EvaluationDetail = {
  cycleId: string;
  targetId: string;
  evaluationId: string | null;
  status: string;
  questions: Question[];
  answers: Record<string, number>;
  justification: string | null;
  justificationThreshold: number;
};
type AnswerRequest = { questionId: string; rating: number };
type DraftRequest = { answers: AnswerRequest[]; justification: string | null };

const categories: Category[] = ["DOCUMENTATION", "SOFTWARE", "RESEARCH"];
const categoryLabels: Record<Category, string> = {
  DOCUMENTATION: "Documentation",
  SOFTWARE: "Software",
  RESEARCH: "Research",
};
let csrfTokenCache: string | null = null;

class ApiError extends Error {
  constructor(message: string, public status: number) {
    super(message);
    this.name = "ApiError";
  }
}

async function getCsrfToken(force = false): Promise<string> {
  if (!force && csrfTokenCache) return csrfTokenCache;
  const response = await fetch("/api/auth/csrf", { credentials: "same-origin" });
  if (!response.ok) throw new ApiError("Could not initialize secure requests.", response.status);
  const body = (await response.json()) as { token: string };
  csrfTokenCache = body.token;
  return body.token;
}

async function api<T>(path: string, options: RequestInit = {}): Promise<T> {
  const method = (options.method ?? "GET").toUpperCase();
  const headers = new Headers(options.headers);
  if (options.body && !headers.has("Content-Type")) headers.set("Content-Type", "application/json");
  if (!["GET", "HEAD", "OPTIONS"].includes(method)) {
    headers.set("X-XSRF-TOKEN", await getCsrfToken());
  }

  const response = await fetch(path, {
    ...options,
    method,
    headers,
    credentials: "same-origin",
  });
  if (!response.ok) {
    const body = (await response.json().catch(() => null)) as ApiErrorPayload | null;
    const fallback = response.status === 401
      ? "Please sign in to continue."
      : response.status === 403
        ? "Your account is not authorized for this action."
        : "The request could not be completed.";
    throw new ApiError(body?.detail ?? body?.message ?? fallback, response.status);
  }
  if (response.status === 204) return undefined as T;
  return (await response.json()) as T;
}

function statusLabel(status: string): string {
  if (status === "SUBMITTED") return "Submitted";
  if (status === "DRAFT") return "Draft saved";
  return "Not started";
}

export default function App() {
  const [authMode, setAuthMode] = useState("local");
  const [account, setAccount] = useState<Account | null>(null);
  const [workspace, setWorkspace] = useState<Workspace | null>(null);
  const [loginEmail, setLoginEmail] = useState("");
  const [selectedClassId, setSelectedClassId] = useState("");
  const [selectedTargetId, setSelectedTargetId] = useState("");
  const [detail, setDetail] = useState<EvaluationDetail | null>(null);
  const [answers, setAnswers] = useState<Record<string, number>>({});
  const [justification, setJustification] = useState("");
  const [activeCategory, setActiveCategory] = useState<Category>("DOCUMENTATION");
  const [questionIndex, setQuestionIndex] = useState(0);
  const [loading, setLoading] = useState(true);
  const [detailLoading, setDetailLoading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [savedLabel, setSavedLabel] = useState("Not saved");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const activeClass = useMemo(
    () => workspace?.classes.find((item) => item.classId === selectedClassId) ?? null,
    [workspace, selectedClassId],
  );
  const target = activeClass?.teammates.find((item) => item.id === selectedTargetId) ?? null;
  const categoryQuestions = detail?.questions.filter((question) => question.category === activeCategory) ?? [];
  const currentQuestion = categoryQuestions[questionIndex] ?? null;
  const answeredCount = Object.keys(answers).length;
  const average = useMemo(() => {
    const ratings = Object.values(answers);
    if (ratings.length === 0) return null;
    return ratings.reduce((total, rating) => total + rating, 0) / ratings.length;
  }, [answers]);
  const justificationNeeded = average !== null && average < (detail?.justificationThreshold ?? 7.5);

  async function loadWorkspace(): Promise<Workspace> {
    const result = await api<Workspace>("/api/student/workspace");
    setWorkspace(result);
    return result;
  }

  async function loadAccountAndData() {
    const nextAccount = await api<Account>("/api/auth/me");
    setAccount(nextAccount);
    if (nextAccount.roles.includes("STUDENT")) {
      const nextWorkspace = await loadWorkspace();
      setSelectedClassId((current) =>
        nextWorkspace.classes.some((item) => item.classId === current)
          ? current
          : (nextWorkspace.classes.find((item) => item.cycle) ?? nextWorkspace.classes[0])?.classId ?? "",
      );
    } else {
      setWorkspace(null);
    }
  }

  useEffect(() => {
    let disposed = false;
    async function boot() {
      try {
        await getCsrfToken();
        const mode = await api<AuthMode>("/api/auth/mode");
        if (disposed) return;
        setAuthMode(mode.mode);
        try {
          const current = await api<Account>("/api/auth/me");
          if (disposed) return;
          setAccount(current);
          if (current.roles.includes("STUDENT")) {
            const next = await api<Workspace>("/api/student/workspace");
            if (!disposed) {
              setWorkspace(next);
              setSelectedClassId((next.classes.find((item) => item.cycle) ?? next.classes[0])?.classId ?? "");
            }
          }
        } catch (caught) {
          if (!(caught instanceof ApiError && (caught.status === 401 || caught.status === 403))) throw caught;
        }
      } catch (caught) {
        if (!disposed) setError(caught instanceof Error ? caught.message : "Could not connect to PeerTrack.");
      } finally {
        if (!disposed) setLoading(false);
      }
    }
    void boot();
    return () => { disposed = true; };
  }, []);

  useEffect(() => {
    if (!workspace) return;
    if (!workspace.classes.some((item) => item.classId === selectedClassId)) {
      setSelectedClassId((workspace.classes.find((item) => item.cycle) ?? workspace.classes[0])?.classId ?? "");
    }
  }, [workspace, selectedClassId]);

  useEffect(() => {
    if (!activeClass) {
      setSelectedTargetId("");
      return;
    }
    if (!activeClass.teammates.some((item) => item.id === selectedTargetId)) {
      setSelectedTargetId(activeClass.teammates[0]?.id ?? "");
    }
  }, [activeClass, selectedTargetId]);

  useEffect(() => {
    const cycleId = activeClass?.cycle?.id;
    if (!cycleId || !selectedTargetId) {
      setDetail(null);
      setAnswers({});
      setJustification("");
      return;
    }
    let disposed = false;
    async function loadEvaluation() {
      setDetailLoading(true);
      setError("");
      try {
        const next = await api<EvaluationDetail>(
          `/api/student/evaluations/${cycleId}/${selectedTargetId}`,
        );
        if (disposed) return;
        setDetail(next);
        setAnswers(next.answers ?? {});
        setJustification(next.justification ?? "");
        setSavedLabel(statusLabel(next.status));
        setActiveCategory("DOCUMENTATION");
        setQuestionIndex(0);
      } catch (caught) {
        if (!disposed) {
          setDetail(null);
          setError(caught instanceof Error ? caught.message : "Could not load this evaluation.");
        }
      } finally {
        if (!disposed) setDetailLoading(false);
      }
    }
    void loadEvaluation();
    return () => { disposed = true; };
  }, [activeClass?.cycle?.id, selectedTargetId]);

  async function signIn(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      if (authMode === "oidc") {
        window.location.assign("/oauth2/authorization/school");
        return;
      }
      await api("/api/dev/session", {
        method: "POST",
        body: JSON.stringify({ email: loginEmail }),
      });
      await loadAccountAndData();
      setNotice("Local development session started.");
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Sign-in failed.");
    } finally {
      setBusy(false);
    }
  }

  async function signOut() {
    setBusy(true);
    setError("");
    try {
      await api<void>("/api/auth/logout", { method: "POST" });
      csrfTokenCache = null;
      setAccount(null);
      setWorkspace(null);
      setDetail(null);
      setAnswers({});
      setJustification("");
      setNotice("");
      await getCsrfToken(true);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Sign-out failed.");
    } finally {
      setBusy(false);
    }
  }

  function requestBody(): DraftRequest {
    return {
      answers: Object.entries(answers).map(([questionId, rating]) => ({ questionId, rating })),
      justification: justification.trim() || null,
    };
  }

  async function saveDraft(): Promise<boolean> {
    if (!activeClass?.cycle || !selectedTargetId || detail?.status === "SUBMITTED") return false;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const result = await api<{ status: string; message: string }>(
        `/api/student/evaluations/${activeClass.cycle.id}/${selectedTargetId}/draft`,
        { method: "PUT", body: JSON.stringify(requestBody()) },
      );
      setDetail((current) => current ? { ...current, status: "DRAFT" } : current);
      setSavedLabel("Saved to database");
      setNotice(result.message);
      await loadWorkspace();
      return true;
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Could not save the draft.");
      return false;
    } finally {
      setBusy(false);
    }
  }

  function previousQuestion() {
    const categoryPosition = categories.indexOf(activeCategory);
    if (questionIndex > 0) {
      setQuestionIndex((value) => value - 1);
    } else if (categoryPosition > 0) {
      setActiveCategory(categories[categoryPosition - 1]);
      setQuestionIndex(9);
    }
  }

  async function saveAndContinue() {
    if (!(await saveDraft())) return;
    if (questionIndex < 9) {
      setQuestionIndex((value) => value + 1);
      return;
    }
    const currentCategoryPosition = categories.indexOf(activeCategory);
    if (currentCategoryPosition < categories.length - 1) {
      setActiveCategory(categories[currentCategoryPosition + 1]);
      setQuestionIndex(0);
    }
  }

  async function submitEvaluation() {
    if (!activeClass?.cycle || !selectedTargetId || detail?.status === "SUBMITTED") return;
    if (detail?.questions.length !== 30 || answeredCount !== 30) {
      setError("Answer all 30 published questions before submitting.");
      return;
    }
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const result = await api<{ status: string; message: string }>(
        `/api/student/evaluations/${activeClass.cycle.id}/${selectedTargetId}/submit`,
        { method: "POST", body: JSON.stringify(requestBody()) },
      );
      setDetail((current) => current ? { ...current, status: "SUBMITTED" } : current);
      setSavedLabel("Submitted · locked");
      setNotice(result.message);
      await loadWorkspace();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Could not submit the evaluation.");
    } finally {
      setBusy(false);
    }
  }

  if (loading) {
    return <div className="login-page"><div className="login-card"><Brand /><p className="muted">Connecting to the PeerTrack API…</p></div></div>;
  }

  if (!account) {
    return (
      <div className="login-page">
        <div className="login-card">
          <Brand />
          <p className="eyebrow">CIT-U Technopreneurship</p>
          <h1>Peer evaluation</h1>
          <p className="muted">Sign in using an approved institutional account. PeerTrack checks the signed-in identity against the active roster.</p>
          {error && <p className="notice error-banner" role="alert">{error}</p>}
          {authMode === "oidc" ? (
            <button className="button primary full-width" type="button" onClick={() => window.location.assign("/oauth2/authorization/school")}>
              Continue with institutional sign-in
            </button>
          ) : (
            <form onSubmit={signIn}>
              <label className="form-label" htmlFor="login-email">Roster email (local development only)</label>
              <input id="login-email" className="text-input" type="email" autoComplete="email" required
                value={loginEmail} onChange={(event) => setLoginEmail(event.target.value)} placeholder="existing-roster@example.edu" />
              <p className="muted tiny">This development flow only selects an existing active roster account. It does not create a user or grant a role.</p>
              <button className="button primary full-width" type="submit" disabled={busy || !loginEmail.trim()}>
                {busy ? "Checking roster…" : "Continue"}
              </button>
            </form>
          )}
          <p className="tiny muted security-note">No public registration. Email text alone is not authentication in the hosted configuration.</p>
        </div>
      </div>
    );
  }

  if (account.roles.includes("ADMIN")) {
    return <AdminPanel account={account} onSignOut={signOut} />;
  }

  if (!account.roles.includes("STUDENT")) {
    return (
      <div className="app-shell">
        <header className="topbar"><Brand /><button className="button secondary" type="button" onClick={signOut} disabled={busy}>Sign out</button></header>
        <main className="single-panel">
          <h1>No student workspace assigned</h1>
          <p className="muted">This account has the role {account.roles.join(", ")}. The student evaluation workspace requires the STUDENT role.</p>
          {error && <p className="notice error-banner">{error}</p>}
        </main>
      </div>
    );
  }

  return (
    <div className="app-shell">
      <header className="topbar">
        <Brand />
        <div className="account-summary">
          <span className="account-name">{account.displayName}</span>
          <button className="button secondary" type="button" onClick={signOut} disabled={busy}>Sign out</button>
        </div>
      </header>

      <main className="workspace">
        <aside className="sidebar" aria-label="Evaluation teammates">
          <p className="eyebrow">Your workspace</p>
          <h1>Team evaluation</h1>
          {workspace && workspace.classes.length > 1 && (
            <>
              <label className="form-label" htmlFor="class-select">Class</label>
              <select id="class-select" className="text-input class-select" value={selectedClassId}
                onChange={(event) => setSelectedClassId(event.target.value)}>
                {workspace.classes.map((item) =>
                  <option key={item.classId} value={item.classId}>{item.classCode} · {item.classTitle}</option>)}
              </select>
            </>
          )}
          {activeClass && (
            <>
              <p className="course-name">{activeClass.classCode} · {activeClass.classTitle}</p>
              <p className="muted tiny">{activeClass.termLabel}</p>
              <p className="team-name">{activeClass.teamName}</p>
            </>
          )}
          {activeClass?.cycle ? (
            <div className="cycle-status"><span className="status-dot" aria-hidden="true" />{activeClass.cycle.name}</div>
          ) : <p className="muted tiny">No open evaluation cycle for this class.</p>}
          {workspace?.classes.length === 0 && <p className="empty-small">Your roster record is not assigned to an active team.</p>}
          <nav className="teammate-list">
            {activeClass?.teammates.map((member) => (
              <button className={selectedTargetId === member.id ? "teammate active" : "teammate"}
                key={member.id} type="button"
                onClick={() => { setSelectedTargetId(member.id); setError(""); setNotice(""); }}>
                <span>{member.displayName}</span><small>{statusLabel(member.evaluationStatus)}</small>
              </button>
            ))}
          </nav>
        </aside>

        <section className="evaluation-panel" aria-live="polite">
          {error && <p className="notice error-banner" role="alert">{error}</p>}
          {notice && <p className="notice success-banner" role="status">{notice}</p>}
          {!activeClass ? (
            <EmptyState title="No class assignment yet" text="An administrator must import the approved roster and assign your account to a class and team." />
          ) : !activeClass.cycle ? (
            <EmptyState title="No open evaluation cycle" text="Your team information is loaded from the database. Your instructor has not opened an evaluation cycle for this class, so no sample teammates or questions are shown." />
          ) : !target ? (
            <EmptyState title="No teammates to evaluate" text="There are no other active roster members assigned to this team." />
          ) : detailLoading || !detail ? (
            <EmptyState title="Loading evaluation" text="Retrieving your current draft and published questions from the database…" />
          ) : (
            <>
              <div className="panel-heading">
                <div><p className="eyebrow">Evaluating teammate</p><h2>{target.displayName}</h2></div>
                <span className="saved-state">{detail.status === "SUBMITTED" ? "Submitted · locked" : savedLabel}</span>
              </div>
              <div className="cycle-meta"><span>{activeClass.cycle.name}</span><span>·</span><span>{answeredCount}/30 answered</span></div>

              <div className="category-tabs" role="tablist" aria-label="Evaluation categories">
                {categories.map((category) => {
                  const count = detail.questions.filter((question) => question.category === category && answers[question.id] !== undefined).length;
                  return (
                    <button className={activeCategory === category ? "active" : ""} key={category}
                      type="button" role="tab" aria-selected={activeCategory === category}
                      onClick={() => { setActiveCategory(category); setQuestionIndex(0); }}>
                      {categoryLabels[category]} <small>{count}/10</small>
                    </button>
                  );
                })}
              </div>

              {detail.questions.length !== 30 ? (
                <EmptyState title="Question set is not ready" text="The administrator must publish exactly 10 approved questions in each category before evaluations can be submitted." />
              ) : currentQuestion ? (
                <div className="question-card">
                  <p className="question-count">{categoryLabels[activeCategory]} · Question {questionIndex + 1} of 10</p>
                  <h3>{currentQuestion.wording}</h3>
                  <p className="muted">Rate from 1 (lowest) to 10 (highest).</p>
                  <fieldset disabled={detail.status === "SUBMITTED"}>
                    <legend>Rating</legend>
                    <div className="rating-grid">
                      {Array.from({ length: 10 }, (_, index) => index + 1).map((rating) => (
                        <label key={rating}>
                          <input type="radio" name={currentQuestion.id} value={rating}
                            checked={answers[currentQuestion.id] === rating}
                            onChange={() => setAnswers((current) => ({ ...current, [currentQuestion.id]: rating }))} />
                          <span>{rating}</span>
                        </label>
                      ))}
                    </div>
                  </fieldset>
                  {activeCategory === "RESEARCH" && questionIndex === 9 && (
                    <div className="justification">
                      <label className="form-label" htmlFor="justification">Explanation {justificationNeeded ? "(required for this score)" : "(optional)"}</label>
                      <textarea id="justification" className="text-input" rows={4} maxLength={4000}
                        disabled={detail.status === "SUBMITTED"} value={justification}
                        onChange={(event) => setJustification(event.target.value)}
                        placeholder="Explain the low overall rating if required by the cycle policy." />
                      {justificationNeeded && <p className="muted tiny">Current selected-answer average: {average?.toFixed(2)}. An explanation is required below {detail.justificationThreshold.toFixed(2)}.</p>}
                    </div>
                  )}
                </div>
              ) : <EmptyState title="No questions in this category" text="No published questions were returned for this category." />}

              <div className="panel-actions">
                <button className="button secondary" type="button" onClick={previousQuestion}
                  disabled={busy || detail.status === "SUBMITTED" || (activeCategory === "DOCUMENTATION" && questionIndex === 0)}>
                  Previous
                </button>
                {detail.status !== "SUBMITTED" ? (
                  <div className="action-group">
                    <button className="button secondary" type="button" onClick={() => void saveDraft()} disabled={busy || detail.questions.length !== 30}>Save draft</button>
                    <button className="button primary" type="button" onClick={() => void saveAndContinue()} disabled={busy || detail.questions.length !== 30 || !currentQuestion}>
                      {activeCategory === "RESEARCH" && questionIndex === 9 ? "Save current progress" : "Save and continue"}
                    </button>
                  </div>
                ) : <span className="locked-label">Submitted responses cannot be edited.</span>}
              </div>
              {detail.status !== "SUBMITTED" && (
                <div className="submit-section">
                  <p className="muted tiny">Submission locks these answers. The server rechecks cycle dates, team membership, rating values, duplicate submissions, and any required justification.</p>
                  <button className="button primary" type="button" onClick={() => void submitEvaluation()}
                    disabled={busy || answeredCount !== 30 || detail.questions.length !== 30}>
                    {busy ? "Saving…" : "Submit evaluation"}
                  </button>
                </div>
              )}
            </>
          )}
        </section>
      </main>
    </div>
  );
}

function Brand() {
  return <div className="brand"><span className="brand-mark" aria-hidden="true">P</span><span>PeerTrack</span></div>;
}

function EmptyState({ title, text }: { title: string; text: string }) {
  return <div className="empty-state"><h2>{title}</h2><p className="muted">{text}</p></div>;
}

type AdminCycle = {
  id: string;
  class_code: string;
  class_title: string;
  name: string;
  status: string;
  opens_at: string;
  closes_at: string;
  justification_threshold: number;
};

type AdminClass = { id: string; code: string; title: string; term_label: string; active: boolean };
type AdminQuestion = { id: string; category: Category; position: number; wording: string };

function AdminPanel({ account, onSignOut }: { account: Account; onSignOut: () => Promise<void> }) {
  const [classes, setClasses] = useState<AdminClass[]>([]);
  const [cycles, setCycles] = useState<AdminCycle[]>([]);
  const [rosterCount, setRosterCount] = useState(0);
  const [selectedCycleId, setSelectedCycleId] = useState("");
  const [rosterJson, setRosterJson] = useState('{\n  "students": []\n}');
  const [classCode, setClassCode] = useState("");
  const [cycleName, setCycleName] = useState("");
  const [opensAt, setOpensAt] = useState("");
  const [closesAt, setClosesAt] = useState("");
  const [threshold, setThreshold] = useState("7.50");
  const [questions, setQuestions] = useState<string[]>(Array.from({ length: 30 }, () => ""));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const selectedCycle = cycles.find((cycle) => cycle.id === selectedCycleId) ?? null;
  async function refreshAdminData() {
    const [nextClasses, nextCycles, roster] = await Promise.all([
      api<AdminClass[]>("/api/admin/classes"),
      api<AdminCycle[]>("/api/admin/cycles"),
      api<unknown[]>("/api/admin/roster"),
    ]);
    setClasses(nextClasses);
    setCycles(nextCycles);
    setRosterCount(roster.length);
    setSelectedCycleId((current) => nextCycles.some((cycle) => cycle.id === current) ? current : (nextCycles[0]?.id ?? ""));
  }

  useEffect(() => {
    let disposed = false;
    async function load() {
      try {
        const [nextClasses, nextCycles, roster] = await Promise.all([
          api<AdminClass[]>("/api/admin/classes"),
          api<AdminCycle[]>("/api/admin/cycles"),
          api<unknown[]>("/api/admin/roster"),
        ]);
        if (disposed) return;
        setClasses(nextClasses);
        setCycles(nextCycles);
        setRosterCount(roster.length);
        setSelectedCycleId(nextCycles[0]?.id ?? "");
      } catch (caught) {
        if (!disposed) setError(caught instanceof Error ? caught.message : "Could not load the administration workspace.");
      }
    }
    void load();
    return () => { disposed = true; };
  }, []);

  useEffect(() => {
    if (!selectedCycleId) {
      setQuestions(Array.from({ length: 30 }, () => ""));
      return;
    }
    let disposed = false;
    async function loadSavedQuestions() {
      try {
        const saved = await api<AdminQuestion[]>(`/api/admin/cycles/${selectedCycleId}/questions`);
        const next = Array.from({ length: 30 }, () => "");
        for (const question of saved) {
          const categoryIndex = categories.indexOf(question.category);
          const index = categoryIndex * 10 + question.position - 1;
          if (categoryIndex >= 0 && question.position >= 1 && question.position <= 10) {
            next[index] = question.wording;
          }
        }
        if (!disposed) setQuestions(next);
      } catch (caught) {
        if (!disposed) setError(caught instanceof Error ? caught.message : "Could not load saved questions.");
      }
    }
    void loadSavedQuestions();
    return () => { disposed = true; };
  }, [selectedCycleId, selectedCycle?.status]);

  async function importRoster(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const payload = JSON.parse(rosterJson) as { students: unknown[] };
      if (!Array.isArray(payload.students) || payload.students.length === 0) {
        throw new Error('JSON must contain a non-empty "students" array.');
      }
      const result = await api<{ processed: number; message: string }>("/api/admin/roster/import", {
        method: "POST",
        body: JSON.stringify(payload),
      });
      setNotice(`${result.message} Processed: ${result.processed}.`);
      await refreshAdminData();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Roster import failed.");
    } finally {
      setBusy(false);
    }
  }

  async function createCycle(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const result = await api<{ id: string; message: string }>("/api/admin/cycles", {
        method: "POST",
        body: JSON.stringify({
          classCode,
          name: cycleName,
          opensAt: new Date(opensAt).toISOString(),
          closesAt: new Date(closesAt).toISOString(),
          justificationThreshold: threshold,
        }),
      });
      await refreshAdminData();
      setSelectedCycleId(result.id);
      setQuestions(Array.from({ length: 30 }, () => ""));
      setNotice(`${result.message} Add the instructor-approved questions below.`);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Could not create the cycle.");
    } finally {
      setBusy(false);
    }
  }

  async function saveQuestions() {
    if (!selectedCycle) return;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const entries = questions.map((wording, index) => ({
        category: categories[Math.floor(index / 10)],
        position: (index % 10) + 1,
        wording,
      }));
      const result = await api<{ message: string }>(`/api/admin/cycles/${selectedCycle.id}/questions`, {
        method: "PUT",
        body: JSON.stringify({ questions: entries }),
      });
      setNotice(result.message);
      await refreshAdminData();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Question save failed.");
    } finally {
      setBusy(false);
    }
  }

  async function cycleAction(action: "publish" | "open" | "close") {
    if (!selectedCycle) return;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const result = await api<{ message: string }>(`/api/admin/cycles/${selectedCycle.id}/${action}`, { method: "POST" });
      setNotice(result.message);
      await refreshAdminData();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Cycle action failed.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="app-shell">
      <header className="topbar">
        <Brand />
        <div className="account-summary"><span className="account-name">{account.displayName} · Admin</span>
          <button className="button secondary" type="button" disabled={busy} onClick={() => void onSignOut()}>Sign out</button>
        </div>
      </header>
      <main className="admin-page">
        <div className="admin-heading"><p className="eyebrow">System administration</p><h1>PeerTrack setup</h1>
          <p className="muted">This workspace uses live API data. Import an approved roster, create an evaluation cycle, then enter the instructor-approved questions before publishing.</p>
        </div>
        {(error) && <p className="notice error-banner" role="alert">{error}</p>}
        {(notice) && <p className="notice success-banner" role="status">{notice}</p>}
        <div className="admin-stats">
          <div className="stat-card"><span>Active classes</span><strong>{classes.length}</strong></div>
          <div className="stat-card"><span>Roster accounts</span><strong>{rosterCount}</strong></div>
          <div className="stat-card"><span>Evaluation cycles</span><strong>{cycles.length}</strong></div>
        </div>

        <section className="admin-card">
          <p className="eyebrow">Step 1</p><h2>Import roster</h2>
          <p className="muted">Paste the approved roster as JSON. Do not include grades or data that PeerTrack does not need. Roles are server-side access grants.</p>
          <form onSubmit={(event) => void importRoster(event)}>
            <label className="form-label" htmlFor="roster-json">Roster JSON</label>
            <textarea id="roster-json" className="text-input code-input" value={rosterJson} onChange={(event) => setRosterJson(event.target.value)} rows={8} spellCheck={false} />
            <p className="tiny muted">Expected entry: email, displayName, roles, and optionally studentNumber, classCode, classTitle, termLabel, teamName.</p>
            <button className="button primary" type="submit" disabled={busy}>Import roster</button>
          </form>
        </section>

        <section className="admin-card">
          <p className="eyebrow">Step 2</p><h2>Create evaluation cycle</h2>
          <form className="admin-form-grid" onSubmit={(event) => void createCycle(event)}>
            <div><label className="form-label" htmlFor="cycle-class">Class</label>
              <select className="text-input" id="cycle-class" value={classCode} onChange={(event) => setClassCode(event.target.value)} required>
                <option value="">Select a class</option>{classes.map((item) => <option key={item.id} value={item.code}>{item.code} · {item.title}</option>)}
              </select></div>
            <div><label className="form-label" htmlFor="cycle-name">Cycle name</label>
              <input className="text-input" id="cycle-name" value={cycleName} onChange={(event) => setCycleName(event.target.value)} required maxLength={200} /></div>
            <div><label className="form-label" htmlFor="cycle-opens">Opens at</label>
              <input className="text-input" id="cycle-opens" type="datetime-local" value={opensAt} onChange={(event) => setOpensAt(event.target.value)} required /></div>
            <div><label className="form-label" htmlFor="cycle-closes">Closes at</label>
              <input className="text-input" id="cycle-closes" type="datetime-local" value={closesAt} onChange={(event) => setClosesAt(event.target.value)} required /></div>
            <div><label className="form-label" htmlFor="threshold">Low-rating justification threshold</label>
              <input className="text-input" id="threshold" type="number" min="1.01" max="10" step="0.01" value={threshold} onChange={(event) => setThreshold(event.target.value)} required /></div>
            <div className="form-submit"><button className="button primary" type="submit" disabled={busy || classes.length === 0}>Create draft cycle</button></div>
          </form>
        </section>

        <section className="admin-card">
          <p className="eyebrow">Step 3</p><h2>Question set and cycle status</h2>
          <div className="cycle-picker">
            <label className="form-label" htmlFor="cycle-pick">Cycle</label>
            <select className="text-input" id="cycle-pick" value={selectedCycleId} onChange={(event) => setSelectedCycleId(event.target.value)}>
              <option value="">Select a cycle</option>
              {cycles.map((cycle) => <option key={cycle.id} value={cycle.id}>{cycle.class_code} · {cycle.name} · {cycle.status}</option>)}
            </select>
          </div>
          {selectedCycle ? (
            <>
              <div className="cycle-detail-row">
                <div><span className="muted tiny">Status</span><strong>{selectedCycle.status}</strong></div>
                <div><span className="muted tiny">Window</span><strong>{new Date(selectedCycle.opens_at).toLocaleString()} – {new Date(selectedCycle.closes_at).toLocaleString()}</strong></div>
              </div>
              {selectedCycle.status === "DRAFT" ? (
                <>
                  <p className="muted">Enter exactly the 30 question texts approved by your instructor. These remain empty until you enter the real rubric.</p>
                  {categories.map((category, categoryIndex) => (
                    <div className="question-editor-group" key={category}>
                      <h3>{categoryLabels[category]}</h3>
                      {Array.from({ length: 10 }, (_, positionIndex) => {
                        const index = categoryIndex * 10 + positionIndex;
                        return <div className="question-editor" key={index}>
                          <label className="form-label" htmlFor={`question-${index}`}>Question {positionIndex + 1}</label>
                          <textarea id={`question-${index}`} className="text-input" rows={2} maxLength={2000}
                            value={questions[index]} onChange={(event) => setQuestions((current) => current.map((value, i) => i === index ? event.target.value : value))}
                            placeholder="Paste the instructor-approved question text." />
                        </div>;
                      })}
                    </div>
                  ))}
                  <div className="admin-action-row">
                    <button className="button secondary" type="button" onClick={() => void saveQuestions()} disabled={busy || questions.some((text) => !text.trim())}>Save 30 questions</button>
                    <button className="button primary" type="button" onClick={() => void cycleAction("publish")} disabled={busy}>Publish saved questions</button>
                  </div>
                </>
              ) : (
                <p className="muted">This question snapshot is locked after publication, so edits here are disabled.</p>
              )}
              <div className="admin-action-row">
                {selectedCycle.status === "PUBLISHED" && <button className="button primary" type="button" onClick={() => void cycleAction("open")} disabled={busy}>Open cycle</button>}
                {selectedCycle.status === "OPEN" && <button className="button secondary" type="button" onClick={() => void cycleAction("close")} disabled={busy}>Close cycle</button>}
                <button className="button secondary" type="button" onClick={() => void refreshAdminData()} disabled={busy}>Refresh live data</button>
              </div>
            </>
          ) : <p className="muted">Create a cycle first. No placeholder questions are provided.</p>}
        </section>
      </main>
    </div>
  );
}
