package edu.citu.peertrack.student;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.sql.Timestamp;
import java.time.Instant;
import java.time.OffsetDateTime;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;

import edu.citu.peertrack.security.ActorService.Actor;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotNull;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

@Service
public class StudentEvaluationService {
    private static final List<String> CATEGORIES = List.of("DOCUMENTATION", "SOFTWARE", "RESEARCH");
    private final JdbcTemplate jdbc;

    public StudentEvaluationService(JdbcTemplate jdbc) {
        this.jdbc = jdbc;
    }

    @Transactional(readOnly = true)
    public WorkspaceResponse workspace(Actor actor) {
        List<Map<String, Object>> memberships = jdbc.queryForList(
                """
                SELECT co.id AS class_id, co.code AS class_code, co.title AS class_title,
                       co.term_label, tm.team_id, t.name AS team_name
                FROM team_membership tm
                JOIN team t ON t.id = tm.team_id AND t.active = true
                JOIN class_offering co ON co.id = tm.class_offering_id AND co.active = true
                WHERE tm.student_id = ? AND tm.active = true
                ORDER BY co.code, t.name
                """,
                actor.id()
        );

        List<ClassWorkspaceResponse> classes = new ArrayList<>();
        for (Map<String, Object> row : memberships) {
            UUID classId = uuid(row.get("class_id"));
            UUID teamId = uuid(row.get("team_id"));
            CycleView cycle = findOpenCycle(classId);
            List<TeammateView> teammates = findTeammates(teamId, actor.id(), cycle == null ? null : cycle.id());
            classes.add(new ClassWorkspaceResponse(
                    classId,
                    str(row.get("class_code")),
                    str(row.get("class_title")),
                    str(row.get("term_label")),
                    teamId,
                    str(row.get("team_name")),
                    cycle,
                    teammates
            ));
        }

        return new WorkspaceResponse(
                new ActorView(actor.id(), actor.email(), actor.displayName(), actor.roles().stream().sorted().toList()),
                classes
        );
    }

    @Transactional(readOnly = true)
    public EvaluationDetailResponse detail(Actor actor, UUID cycleId, UUID targetId) {
        Scope scope = requireScope(actor.id(), cycleId, targetId);
        List<QuestionView> questions = loadQuestions(cycleId);
        List<Map<String, Object>> evaluationRows = jdbc.queryForList(
                "SELECT id, status FROM peer_evaluation WHERE cycle_id = ? AND evaluator_id = ? AND target_id = ?",
                cycleId, actor.id(), targetId
        );

        UUID evaluationId = null;
        String status = "NOT_STARTED";
        Map<UUID, Integer> answers = new HashMap<>();
        String justification = "";
        if (!evaluationRows.isEmpty()) {
            Map<String, Object> evaluation = evaluationRows.getFirst();
            evaluationId = uuid(evaluation.get("id"));
            status = str(evaluation.get("status"));
            for (Map<String, Object> answer : jdbc.queryForList(
                    "SELECT cycle_question_id, rating FROM criterion_response WHERE evaluation_id = ?",
                    evaluationId
            )) {
                answers.put(uuid(answer.get("cycle_question_id")), ((Number) answer.get("rating")).intValue());
            }
            List<String> explanations = jdbc.queryForList(
                    "SELECT explanation FROM evaluation_justification WHERE evaluation_id = ?",
                    String.class, evaluationId
            );
            if (!explanations.isEmpty()) justification = explanations.getFirst();
        }

        return new EvaluationDetailResponse(
                cycleId, targetId, evaluationId, status, questions, answers, justification,
                scope.justificationThreshold()
        );
    }

    @Transactional
    public EvaluationActionResponse saveDraft(Actor actor, UUID cycleId, UUID targetId, DraftRequest request) {
        Scope scope = requireScope(actor.id(), cycleId, targetId);
        requireOpen(scope);
        UUID evaluationId = persistDraft(actor.id(), targetId, cycleId, scope, request);
        Instant now = Instant.now();
        jdbc.update(
                "INSERT INTO audit_event (id, actor_student_id, action, subject_type, subject_id, created_at) VALUES (?, ?, 'EVALUATION_DRAFT_SAVED', 'PEER_EVALUATION', ?, ?)",
                UUID.randomUUID(), actor.id(), evaluationId, Timestamp.from(now)
        );
        return new EvaluationActionResponse(evaluationId, "DRAFT", "Draft saved to the database.");
    }

    @Transactional
    public EvaluationActionResponse submit(Actor actor, UUID cycleId, UUID targetId, DraftRequest request) {
        Scope scope = requireScope(actor.id(), cycleId, targetId);
        requireOpen(scope);
        List<QuestionView> questions = loadQuestions(cycleId);
        if (questions.size() != 30 || CATEGORIES.stream().anyMatch(category ->
                questions.stream().filter(question -> question.category().equals(category)).count() != 10)) {
            throw conflict("This cycle must contain 10 published questions in each category before submissions are accepted.");
        }

        List<AnswerRequest> answers = normalizedAnswers(request);
        if (answers.size() != 30) throw badRequest("Answer all 30 questions before submitting.");
        Set<UUID> expectedIds = questions.stream().map(QuestionView::id).collect(java.util.stream.Collectors.toSet());
        Set<UUID> receivedIds = new HashSet<>();
        for (AnswerRequest answer : answers) {
            validateAnswer(answer, expectedIds, receivedIds, scope);
        }
        if (!receivedIds.equals(expectedIds)) throw badRequest("Every published question must have exactly one rating.");

        BigDecimal average = average(answers);
        String explanation = request.justification() == null ? "" : request.justification().trim();
        if (explanation.length() > 4000) throw badRequest("The justification must be 4,000 characters or fewer.");
        if (average.compareTo(scope.justificationThreshold()) < 0 && explanation.isBlank()) {
            throw badRequest("A written justification is required when the target's overall average is below "
                    + scope.justificationThreshold() + ".");
        }

        UUID evaluationId = persistDraft(actor.id(), targetId, cycleId, scope, request);
        Instant now = Instant.now();
        int changed = jdbc.update(
                """
                UPDATE peer_evaluation
                SET status = 'SUBMITTED', submitted_at = ?, updated_at = ?, version = version + 1
                WHERE id = ? AND status = 'DRAFT'
                """,
                Timestamp.from(now), Timestamp.from(now), evaluationId
        );
        if (changed != 1) throw conflict("This evaluation has already been submitted or changed.");

        jdbc.update(
                "INSERT INTO audit_event (id, actor_student_id, action, subject_type, subject_id, created_at) VALUES (?, ?, 'EVALUATION_SUBMITTED', 'PEER_EVALUATION', ?, ?)",
                UUID.randomUUID(), actor.id(), evaluationId, Timestamp.from(now)
        );
        return new EvaluationActionResponse(evaluationId, "SUBMITTED", "Evaluation submitted and locked.");
    }

    private UUID persistDraft(UUID evaluatorId, UUID targetId, UUID cycleId, Scope scope, DraftRequest request) {
        List<QuestionView> questions = loadQuestions(cycleId);
        Set<UUID> questionIds = questions.stream().map(QuestionView::id).collect(java.util.stream.Collectors.toSet());
        List<AnswerRequest> answers = normalizedAnswers(request);
        Set<UUID> received = new HashSet<>();
        for (AnswerRequest answer : answers) validateAnswer(answer, questionIds, received, scope);

        List<Map<String, Object>> existing = jdbc.queryForList(
                """
                SELECT id, status FROM peer_evaluation
                WHERE cycle_id = ? AND evaluator_id = ? AND target_id = ?
                FOR UPDATE
                """,
                cycleId, evaluatorId, targetId
        );

        UUID evaluationId;
        if (existing.isEmpty()) {
            evaluationId = UUID.randomUUID();
            Instant now = Instant.now();
            jdbc.update(
                    """
                    INSERT INTO peer_evaluation
                        (id, cycle_id, evaluator_id, target_id, status, submitted_at, version, created_at, updated_at)
                    VALUES (?, ?, ?, ?, 'DRAFT', NULL, 0, ?, ?)
                    """,
                    evaluationId, cycleId, evaluatorId, targetId, Timestamp.from(now), Timestamp.from(now)
            );
        } else {
            Map<String, Object> row = existing.getFirst();
            evaluationId = uuid(row.get("id"));
            if ("SUBMITTED".equals(str(row.get("status")))) {
                throw conflict("Submitted evaluations cannot be changed.");
            }
        }

        jdbc.update("DELETE FROM criterion_response WHERE evaluation_id = ?", evaluationId);
        Instant now = Instant.now();
        for (AnswerRequest answer : answers) {
            jdbc.update(
                    """
                    INSERT INTO criterion_response (id, evaluation_id, cycle_question_id, rating, created_at, updated_at)
                    VALUES (?, ?, ?, ?, ?, ?)
                    """,
                    UUID.randomUUID(), evaluationId, answer.questionId(), answer.rating(),
                    Timestamp.from(now), Timestamp.from(now)
            );
        }

        String explanation = request.justification() == null ? "" : request.justification().trim();
        if (explanation.length() > 4000) throw badRequest("The justification must be 4,000 characters or fewer.");
        if (explanation.isBlank()) {
            jdbc.update("DELETE FROM evaluation_justification WHERE evaluation_id = ?", evaluationId);
        } else {
            jdbc.update(
                    """
                    INSERT INTO evaluation_justification (id, evaluation_id, explanation, created_at, updated_at)
                    VALUES (?, ?, ?, ?, ?)
                    ON CONFLICT (evaluation_id) DO UPDATE
                    SET explanation = EXCLUDED.explanation, updated_at = EXCLUDED.updated_at
                    """,
                    UUID.randomUUID(), evaluationId, explanation, Timestamp.from(now), Timestamp.from(now)
            );
        }
        jdbc.update("UPDATE peer_evaluation SET updated_at = ?, version = version + 1 WHERE id = ? AND status = 'DRAFT'",
                Timestamp.from(now), evaluationId);
        return evaluationId;
    }

    private void validateAnswer(
            AnswerRequest answer,
            Set<UUID> allowedQuestionIds,
            Set<UUID> receivedQuestionIds,
            Scope scope
    ) {
        if (answer == null || answer.questionId() == null || answer.rating() == null) {
            throw badRequest("Each answer must include a question and a rating.");
        }
        if (!allowedQuestionIds.contains(answer.questionId())) {
            throw badRequest("An answer references a question outside this cycle.");
        }
        if (!receivedQuestionIds.add(answer.questionId())) {
            throw badRequest("Each question can only be answered once.");
        }
        if (answer.rating() < scope.scaleMin() || answer.rating() > scope.scaleMax()) {
            throw badRequest("Ratings must be between " + scope.scaleMin() + " and " + scope.scaleMax() + ".");
        }
    }

    private Scope requireScope(UUID evaluatorId, UUID cycleId, UUID targetId) {
        List<Map<String, Object>> rows = jdbc.queryForList(
                """
                SELECT ec.id, ec.status, ec.opens_at, ec.closes_at, ec.scale_min, ec.scale_max,
                       ec.justification_threshold, ec.self_evaluation_allowed
                FROM evaluation_cycle ec
                JOIN team_membership evaluator_tm
                  ON evaluator_tm.class_offering_id = ec.class_offering_id
                 AND evaluator_tm.student_id = ? AND evaluator_tm.active = true
                JOIN team evaluator_team
                  ON evaluator_team.id = evaluator_tm.team_id
                 AND evaluator_team.class_offering_id = ec.class_offering_id AND evaluator_team.active = true
                JOIN team_membership target_tm
                  ON target_tm.team_id = evaluator_team.id
                 AND target_tm.class_offering_id = ec.class_offering_id
                 AND target_tm.student_id = ? AND target_tm.active = true
                JOIN student target ON target.id = target_tm.student_id AND target.active = true
                WHERE ec.id = ?
                LIMIT 1
                """,
                evaluatorId, targetId, cycleId
        );
        if (rows.isEmpty()) {
            throw new ResponseStatusException(HttpStatus.NOT_FOUND, "The teammate or evaluation cycle is not available.");
        }
        Map<String, Object> row = rows.getFirst();
        if (evaluatorId.equals(targetId) && !Boolean.TRUE.equals(row.get("self_evaluation_allowed"))) {
            throw badRequest("Self-evaluation is disabled for this cycle.");
        }
        return new Scope(
                uuid(row.get("id")), str(row.get("status")),
                toInstant(row.get("opens_at")), toInstant(row.get("closes_at")),
                ((Number) row.get("scale_min")).intValue(),
                ((Number) row.get("scale_max")).intValue(),
                (BigDecimal) row.get("justification_threshold")
        );
    }

    private void requireOpen(Scope scope) {
        Instant now = Instant.now();
        if (!"OPEN".equals(scope.status())
                || (scope.opensAt() != null && now.isBefore(scope.opensAt()))
                || (scope.closesAt() != null && !now.isBefore(scope.closesAt()))) {
            throw conflict("This evaluation cycle is not open for changes.");
        }
    }

    private CycleView findOpenCycle(UUID classId) {
        List<Map<String, Object>> rows = jdbc.queryForList(
                """
                SELECT id, name, status, opens_at, closes_at, justification_threshold
                FROM evaluation_cycle
                WHERE class_offering_id = ? AND status = 'OPEN'
                  AND (opens_at IS NULL OR opens_at <= now())
                  AND (closes_at IS NULL OR closes_at > now())
                ORDER BY opens_at DESC NULLS LAST, created_at DESC LIMIT 1
                """,
                classId
        );
        if (rows.isEmpty()) return null;
        Map<String, Object> row = rows.getFirst();
        return new CycleView(
                uuid(row.get("id")), str(row.get("name")), str(row.get("status")),
                iso(row.get("opens_at")), iso(row.get("closes_at")),
                (BigDecimal) row.get("justification_threshold")
        );
    }

    private List<TeammateView> findTeammates(UUID teamId, UUID currentId, UUID cycleId) {
        String query = cycleId == null
                ? """
                  SELECT s.id, s.display_name, 'NOT_STARTED' AS evaluation_status
                  FROM team_membership tm JOIN student s ON s.id = tm.student_id
                  WHERE tm.team_id = ? AND tm.active = true AND s.active = true AND s.id <> ?
                  ORDER BY s.display_name
                  """
                : """
                  SELECT s.id, s.display_name, COALESCE(pe.status, 'NOT_STARTED') AS evaluation_status
                  FROM team_membership tm JOIN student s ON s.id = tm.student_id
                  LEFT JOIN peer_evaluation pe
                    ON pe.cycle_id = ? AND pe.evaluator_id = ? AND pe.target_id = s.id
                  WHERE tm.team_id = ? AND tm.active = true AND s.active = true AND s.id <> ?
                  ORDER BY s.display_name
                  """;
        List<Map<String, Object>> rows = cycleId == null
                ? jdbc.queryForList(query, teamId, currentId)
                : jdbc.queryForList(query, cycleId, currentId, teamId, currentId);
        return rows.stream().map(row -> new TeammateView(
                uuid(row.get("id")), str(row.get("display_name")), str(row.get("evaluation_status"))
        )).toList();
    }

    private List<QuestionView> loadQuestions(UUID cycleId) {
        List<Map<String, Object>> rows = jdbc.queryForList(
                """
                SELECT id, category, position, wording
                FROM cycle_question WHERE cycle_id = ?
                ORDER BY CASE category WHEN 'DOCUMENTATION' THEN 1 WHEN 'SOFTWARE' THEN 2 WHEN 'RESEARCH' THEN 3 ELSE 4 END,
                         position
                """,
                cycleId
        );
        return rows.stream().map(row -> new QuestionView(
                uuid(row.get("id")), str(row.get("category")),
                ((Number) row.get("position")).intValue(), str(row.get("wording"))
        )).toList();
    }

    private static BigDecimal average(List<AnswerRequest> answers) {
        BigDecimal sum = BigDecimal.ZERO;
        for (AnswerRequest answer : answers) sum = sum.add(BigDecimal.valueOf(answer.rating()));
        return sum.divide(BigDecimal.valueOf(answers.size()), 2, RoundingMode.HALF_UP);
    }

    private static List<AnswerRequest> normalizedAnswers(DraftRequest request) {
        return request == null || request.answers() == null ? List.of() : request.answers();
    }

    private static UUID uuid(Object value) {
        return value instanceof UUID id ? id : UUID.fromString(String.valueOf(value));
    }
    private static String str(Object value) { return value == null ? "" : value.toString(); }
    private static Instant toInstant(Object value) {
        if (value == null) return null;
        if (value instanceof Timestamp timestamp) return timestamp.toInstant();
        if (value instanceof OffsetDateTime dateTime) return dateTime.toInstant();
        if (value instanceof Instant instant) return instant;
        return Instant.parse(value.toString());
    }
    private static String iso(Object value) {
        Instant instant = toInstant(value);
        return instant == null ? null : instant.toString();
    }
    private static ResponseStatusException badRequest(String message) {
        return new ResponseStatusException(HttpStatus.BAD_REQUEST, message);
    }
    private static ResponseStatusException conflict(String message) {
        return new ResponseStatusException(HttpStatus.CONFLICT, message);
    }

    private record Scope(
            UUID id, String status, Instant opensAt, Instant closesAt,
            int scaleMin, int scaleMax, BigDecimal justificationThreshold
    ) {}

    public record ActorView(UUID id, String email, String displayName, List<String> roles) {}
    public record WorkspaceResponse(ActorView actor, List<ClassWorkspaceResponse> classes) {}
    public record ClassWorkspaceResponse(
            UUID classId, String classCode, String classTitle, String termLabel,
            UUID teamId, String teamName, CycleView cycle, List<TeammateView> teammates
    ) {}
    public record CycleView(
            UUID id, String name, String status, String opensAt, String closesAt, BigDecimal justificationThreshold
    ) {}
    public record TeammateView(UUID id, String displayName, String evaluationStatus) {}
    public record QuestionView(UUID id, String category, int position, String wording) {}
    public record EvaluationDetailResponse(
            UUID cycleId, UUID targetId, UUID evaluationId, String status, List<QuestionView> questions,
            Map<UUID, Integer> answers, String justification, BigDecimal justificationThreshold
    ) {}
    public record AnswerRequest(@NotNull UUID questionId, @NotNull @Min(1) @Max(10) Integer rating) {}
    public record DraftRequest(List<@NotNull AnswerRequest> answers, String justification) {}
    public record EvaluationActionResponse(UUID evaluationId, String status, String message) {}
}
