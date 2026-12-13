package edu.citu.peertrack.admin;

import java.math.BigDecimal;
import java.sql.Timestamp;
import java.time.Instant;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.UUID;

import jakarta.validation.Valid;
import jakarta.validation.constraints.Email;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotEmpty;
import jakarta.validation.constraints.NotNull;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.server.ResponseStatusException;

@RestController
@RequestMapping("/api/admin")
public class AdminSetupController {
    private static final Set<String> VALID_ROLES = Set.of("STUDENT", "INSTRUCTOR", "ADMIN");
    private static final List<String> CATEGORIES = List.of("DOCUMENTATION", "SOFTWARE", "RESEARCH");
    private final JdbcTemplate jdbc;

    public AdminSetupController(JdbcTemplate jdbc) {
        this.jdbc = jdbc;
    }

    @GetMapping("/classes")
    public List<Map<String, Object>> classes() {
        return jdbc.queryForList("SELECT id, code, title, term_label, active FROM class_offering ORDER BY code");
    }

    @GetMapping("/roster")
    public List<Map<String, Object>> roster() {
        return jdbc.queryForList(
                """
                SELECT s.id, s.email, s.display_name, s.student_number, s.active,
                       string_agg(DISTINCT ra.role, ',' ORDER BY ra.role) AS roles
                FROM student s JOIN role_assignment ra ON ra.student_id = s.id
                GROUP BY s.id ORDER BY s.display_name LIMIT 1000
                """
        );
    }

    @GetMapping("/cycles")
    public List<Map<String, Object>> cycles() {
        return jdbc.queryForList(
                """
                SELECT ec.id, co.code AS class_code, co.title AS class_title, ec.name, ec.status,
                       ec.opens_at, ec.closes_at, ec.justification_threshold
                FROM evaluation_cycle ec JOIN class_offering co ON co.id = ec.class_offering_id
                ORDER BY ec.created_at DESC
                """
        );
    }

    @PostMapping("/roster/import")
    @Transactional
    public Map<String, Object> importRoster(@Valid @RequestBody RosterImportRequest request) {
        int imported = 0;
        for (RosterEntry entry : request.students()) {
            String email = entry.email().trim().toLowerCase(Locale.ROOT);
            String displayName = entry.displayName().trim();
            if (displayName.isBlank()) throw badRequest("A display name is required.");

            Set<String> roles = new HashSet<>();
            for (String rawRole : entry.roles()) {
                String role = rawRole.trim().toUpperCase(Locale.ROOT);
                if (!VALID_ROLES.contains(role)) throw badRequest("Roles must be STUDENT, INSTRUCTOR, or ADMIN.");
                roles.add(role);
            }
            if (roles.isEmpty()) throw badRequest("Each roster entry must have at least one role.");

            boolean anyClass = hasText(entry.classCode()) || hasText(entry.classTitle()) || hasText(entry.termLabel());
            boolean completeClass = hasText(entry.classCode()) && hasText(entry.classTitle()) && hasText(entry.termLabel());
            if (anyClass && !completeClass) throw badRequest("Class code, title, and term are required together.");
            if (hasText(entry.teamName()) && (!completeClass || !roles.contains("STUDENT"))) {
                throw badRequest("A team assignment requires a class assignment and the STUDENT role.");
            }

            Instant now = Instant.now();
            UUID studentId = jdbc.queryForObject(
                    """
                    INSERT INTO student (id, email, display_name, student_number, active, created_at, updated_at)
                    VALUES (?, ?, ?, ?, true, ?, ?)
                    ON CONFLICT (email) DO UPDATE
                    SET display_name = EXCLUDED.display_name,
                        student_number = COALESCE(EXCLUDED.student_number, student.student_number),
                        active = true, updated_at = EXCLUDED.updated_at
                    RETURNING id
                    """,
                    UUID.class,
                    UUID.randomUUID(), email, displayName, nullIfBlank(entry.studentNumber()),
                    Timestamp.from(now), Timestamp.from(now)
            );

            for (String role : roles) {
                jdbc.update(
                        "INSERT INTO role_assignment (id, student_id, role, created_at) VALUES (?, ?, ?, ?) ON CONFLICT (student_id, role) DO NOTHING",
                        UUID.randomUUID(), studentId, role, Timestamp.from(now)
                );
            }

            if (completeClass) {
                String classCode = entry.classCode().trim().toUpperCase(Locale.ROOT);
                UUID classId = jdbc.queryForObject(
                        """
                        INSERT INTO class_offering (id, code, title, term_label, active, created_at, updated_at)
                        VALUES (?, ?, ?, ?, true, ?, ?)
                        ON CONFLICT (code) DO UPDATE
                        SET title = EXCLUDED.title, term_label = EXCLUDED.term_label,
                            active = true, updated_at = EXCLUDED.updated_at
                        RETURNING id
                        """,
                        UUID.class, UUID.randomUUID(), classCode, entry.classTitle().trim(),
                        entry.termLabel().trim(), Timestamp.from(now), Timestamp.from(now)
                );

                if (roles.contains("INSTRUCTOR")) {
                    jdbc.update(
                            "INSERT INTO class_instructor (id, class_offering_id, student_id, created_at) VALUES (?, ?, ?, ?) ON CONFLICT (class_offering_id, student_id) DO NOTHING",
                            UUID.randomUUID(), classId, studentId, Timestamp.from(now)
                    );
                }
                if (hasText(entry.teamName())) {
                    UUID teamId = jdbc.queryForObject(
                            """
                            INSERT INTO team (id, class_offering_id, name, active, created_at, updated_at)
                            VALUES (?, ?, ?, true, ?, ?)
                            ON CONFLICT (class_offering_id, name) DO UPDATE
                            SET active = true, updated_at = EXCLUDED.updated_at
                            RETURNING id
                            """,
                            UUID.class, UUID.randomUUID(), classId, entry.teamName().trim(),
                            Timestamp.from(now), Timestamp.from(now)
                    );
                    jdbc.update(
                            "UPDATE team_membership SET active = false, updated_at = ? WHERE student_id = ? AND class_offering_id = ? AND active = true AND team_id <> ?",
                            Timestamp.from(now), studentId, classId, teamId
                    );
                    jdbc.update(
                            """
                            INSERT INTO team_membership
                                (id, team_id, class_offering_id, student_id, active, created_at, updated_at)
                            VALUES (?, ?, ?, ?, true, ?, ?)
                            ON CONFLICT (team_id, student_id) DO UPDATE
                            SET class_offering_id = EXCLUDED.class_offering_id,
                                active = true, updated_at = EXCLUDED.updated_at
                            """,
                            UUID.randomUUID(), teamId, classId, studentId, Timestamp.from(now), Timestamp.from(now)
                    );
                }
            }
            imported++;
        }
        return Map.of("processed", imported, "message", "Roster entries were processed.");
    }

    @PostMapping("/cycles")
    @Transactional
    public Map<String, Object> createCycle(@Valid @RequestBody CreateCycleRequest request) {
        if (!request.opensAt().isBefore(request.closesAt())) {
            throw badRequest("The closing time must be after the opening time.");
        }
        List<UUID> classIds = jdbc.queryForList(
                "SELECT id FROM class_offering WHERE code = ? AND active = true",
                UUID.class, request.classCode().trim().toUpperCase(Locale.ROOT)
        );
        if (classIds.isEmpty()) throw new ResponseStatusException(HttpStatus.NOT_FOUND, "The class code does not exist.");

        BigDecimal threshold;
        try {
            threshold = request.justificationThreshold() == null || request.justificationThreshold().isBlank()
                    ? new BigDecimal("7.50")
                    : new BigDecimal(request.justificationThreshold().trim());
        } catch (NumberFormatException exception) {
            throw badRequest("The justification threshold must be a number.");
        }
        if (threshold.compareTo(BigDecimal.ONE) <= 0 || threshold.compareTo(BigDecimal.TEN) > 0) {
            throw badRequest("The justification threshold must be greater than 1 and no more than 10.");
        }

        UUID cycleId = UUID.randomUUID();
        Instant now = Instant.now();
        jdbc.update(
                """
                INSERT INTO evaluation_cycle
                    (id, class_offering_id, name, status, opens_at, closes_at, scale_min, scale_max,
                     justification_threshold, self_evaluation_allowed, perfect_score_limit_enabled,
                     minimum_aggregate_raters, version, created_at, updated_at)
                VALUES (?, ?, ?, 'DRAFT', ?, ?, 1, 10, ?, false, false, 1, 0, ?, ?)
                """,
                cycleId, classIds.getFirst(), request.name().trim(), Timestamp.from(request.opensAt()),
                Timestamp.from(request.closesAt()), threshold, Timestamp.from(now), Timestamp.from(now)
        );
        return Map.of("id", cycleId, "status", "DRAFT", "message", "Draft evaluation cycle created.");
    }

    @GetMapping("/cycles/{cycleId}/questions")
    public List<QuestionView> getQuestions(@PathVariable UUID cycleId) {
        List<String> statuses = jdbc.queryForList(
                "SELECT status FROM evaluation_cycle WHERE id = ?",
                String.class,
                cycleId
        );
        if (statuses.isEmpty()) {
            throw new ResponseStatusException(HttpStatus.NOT_FOUND, "Cycle not found.");
        }

        String status = statuses.getFirst();
        List<Map<String, Object>> rows;
        if ("DRAFT".equals(status)) {
            rows = jdbc.queryForList(
                    """
                    SELECT id, category, position, wording
                    FROM assessment_question
                    WHERE cycle_id = ?
                    ORDER BY CASE category
                        WHEN 'DOCUMENTATION' THEN 1
                        WHEN 'SOFTWARE' THEN 2
                        WHEN 'RESEARCH' THEN 3
                        ELSE 4
                    END, position
                    """,
                    cycleId
            );
        } else {
            rows = jdbc.queryForList(
                    """
                    SELECT id, category, position, wording
                    FROM cycle_question
                    WHERE cycle_id = ?
                    ORDER BY CASE category
                        WHEN 'DOCUMENTATION' THEN 1
                        WHEN 'SOFTWARE' THEN 2
                        WHEN 'RESEARCH' THEN 3
                        ELSE 4
                    END, position
                    """,
                    cycleId
            );
        }
        return rows.stream().map(row -> new QuestionView(
                row.get("id").toString(),
                row.get("category").toString(),
                ((Number) row.get("position")).intValue(),
                row.get("wording").toString()
        )).toList();
    }

    @PutMapping("/cycles/{cycleId}/questions")
    @Transactional
    public Map<String, Object> replaceQuestions(
            @PathVariable UUID cycleId,
            @Valid @RequestBody QuestionsRequest request
    ) {
        requireStatus(cycleId, "DRAFT");
        if (request.questions().size() != 30) {
            throw badRequest("Provide exactly 30 questions: 10 Documentation, 10 Software, and 10 Research.");
        }
        Map<String, Set<Integer>> positions = new HashMap<>();
        for (String category : CATEGORIES) positions.put(category, new HashSet<>());

        for (QuestionInput question : request.questions()) {
            String category = question.category().trim().toUpperCase(Locale.ROOT);
            if (!positions.containsKey(category)) throw badRequest("Unknown question category.");
            if (question.position() < 1 || question.position() > 10) {
                throw badRequest("Question positions must be from 1 through 10.");
            }
            if (!positions.get(category).add(question.position())) {
                throw badRequest("Each question position must be unique within its category.");
            }
            String wording = question.wording().trim();
            if (wording.isBlank() || wording.length() > 2000) {
                throw badRequest("Question wording must contain 1 to 2,000 characters.");
            }
        }
        if (CATEGORIES.stream().anyMatch(category -> positions.get(category).size() != 10)) {
            throw badRequest("Each category must contain positions 1 through 10.");
        }

        jdbc.update("DELETE FROM assessment_question WHERE cycle_id = ?", cycleId);
        Instant now = Instant.now();
        for (QuestionInput question : request.questions()) {
            jdbc.update(
                    """
                    INSERT INTO assessment_question
                        (id, cycle_id, category, position, wording, placeholder, approval_status, created_at, updated_at)
                    VALUES (?, ?, ?, ?, ?, false, 'APPROVED', ?, ?)
                    """,
                    UUID.randomUUID(), cycleId, question.category().trim().toUpperCase(Locale.ROOT),
                    question.position(), question.wording().trim(), Timestamp.from(now), Timestamp.from(now)
            );
        }
        return Map.of("cycleId", cycleId, "questionCount", 30, "message", "Administrator-approved question set saved.");
    }

    @PostMapping("/cycles/{cycleId}/publish")
    @Transactional
    public Map<String, Object> publishCycle(@PathVariable UUID cycleId) {
        requireStatus(cycleId, "DRAFT");
        List<Map<String, Object>> questions = jdbc.queryForList(
                """
                SELECT id, category, position, wording FROM assessment_question
                WHERE cycle_id = ? AND approval_status = 'APPROVED' AND placeholder = false
                ORDER BY category, position
                """,
                cycleId
        );
        Map<String, Integer> counts = new HashMap<>();
        for (Map<String, Object> question : questions) {
            counts.merge(question.get("category").toString(), 1, Integer::sum);
        }
        if (questions.size() != 30 || CATEGORIES.stream().anyMatch(category -> counts.getOrDefault(category, 0) != 10)) {
            throw badRequest("Publishing requires exactly 10 approved questions in each category.");
        }

        Instant now = Instant.now();
        for (Map<String, Object> question : questions) {
            jdbc.update(
                    "INSERT INTO cycle_question (id, cycle_id, category, position, wording, source_question_id, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)",
                    UUID.randomUUID(), cycleId, question.get("category"), question.get("position"),
                    question.get("wording"), question.get("id"), Timestamp.from(now)
            );
        }
        jdbc.update(
                "UPDATE evaluation_cycle SET status = 'PUBLISHED', version = version + 1, updated_at = ? WHERE id = ? AND status = 'DRAFT'",
                Timestamp.from(now), cycleId
        );
        return Map.of("cycleId", cycleId, "status", "PUBLISHED", "message", "The immutable 30-question snapshot was published.");
    }

    @PostMapping("/cycles/{cycleId}/open")
    @Transactional
    public Map<String, Object> openCycle(@PathVariable UUID cycleId) {
        List<Map<String, Object>> rows = jdbc.queryForList(
                "SELECT class_offering_id, opens_at, closes_at, status FROM evaluation_cycle WHERE id = ? FOR UPDATE",
                cycleId
        );
        if (rows.isEmpty()) throw new ResponseStatusException(HttpStatus.NOT_FOUND, "Cycle not found.");
        Map<String, Object> row = rows.getFirst();
        if (!"PUBLISHED".equals(row.get("status"))) throw conflict("Only a published cycle can be opened.");

        Instant now = Instant.now();
        Instant opensAt = toInstant(row.get("opens_at"));
        Instant closesAt = toInstant(row.get("closes_at"));
        if (opensAt == null || closesAt == null || now.isBefore(opensAt) || !now.isBefore(closesAt)) {
            throw conflict("The current time must fall inside the configured evaluation window.");
        }
        Integer openCount = jdbc.queryForObject(
                "SELECT COUNT(*) FROM evaluation_cycle WHERE class_offering_id = ? AND status = 'OPEN' AND id <> ?",
                Integer.class, row.get("class_offering_id"), cycleId
        );
        if (openCount != null && openCount > 0) throw conflict("Close the class's other open cycle first.");

        jdbc.update(
                "UPDATE evaluation_cycle SET status = 'OPEN', version = version + 1, updated_at = ? WHERE id = ? AND status = 'PUBLISHED'",
                Timestamp.from(now), cycleId
        );
        return Map.of("cycleId", cycleId, "status", "OPEN", "message", "Evaluation cycle opened.");
    }

    @PostMapping("/cycles/{cycleId}/close")
    @Transactional
    public Map<String, Object> closeCycle(@PathVariable UUID cycleId) {
        int updated = jdbc.update(
                "UPDATE evaluation_cycle SET status = 'CLOSED', version = version + 1, updated_at = now() WHERE id = ? AND status = 'OPEN'",
                cycleId
        );
        if (updated != 1) throw conflict("Only an open cycle can be closed.");
        return Map.of("cycleId", cycleId, "status", "CLOSED", "message", "Evaluation cycle closed.");
    }

    private void requireStatus(UUID cycleId, String expected) {
        List<String> statuses = jdbc.queryForList("SELECT status FROM evaluation_cycle WHERE id = ?", String.class, cycleId);
        if (statuses.isEmpty()) throw new ResponseStatusException(HttpStatus.NOT_FOUND, "Cycle not found.");
        if (!expected.equals(statuses.getFirst())) throw conflict("This action is not allowed for the cycle's current status.");
    }

    private static boolean hasText(String value) { return value != null && !value.isBlank(); }
    private static Object nullIfBlank(String value) { return hasText(value) ? value.trim() : null; }
    private static Instant toInstant(Object value) {
        if (value == null) return null;
        if (value instanceof Timestamp timestamp) return timestamp.toInstant();
        if (value instanceof java.time.OffsetDateTime offsetDateTime) return offsetDateTime.toInstant();
        if (value instanceof Instant instant) return instant;
        return Instant.parse(value.toString());
    }
    private static ResponseStatusException badRequest(String message) {
        return new ResponseStatusException(HttpStatus.BAD_REQUEST, message);
    }
    private static ResponseStatusException conflict(String message) {
        return new ResponseStatusException(HttpStatus.CONFLICT, message);
    }

    public record RosterImportRequest(@NotEmpty List<@Valid RosterEntry> students) {}
    public record RosterEntry(
            @NotBlank @Email String email,
            @NotBlank String displayName,
            String studentNumber,
            @NotEmpty List<@NotBlank String> roles,
            String classCode,
            String classTitle,
            String termLabel,
            String teamName
    ) {}
    public record CreateCycleRequest(
            @NotBlank String classCode,
            @NotBlank String name,
            @NotNull Instant opensAt,
            @NotNull Instant closesAt,
            String justificationThreshold
    ) {}
    public record QuestionsRequest(@NotEmpty List<@Valid QuestionInput> questions) {}
    public record QuestionView(String id, String category, int position, String wording) {}
    public record QuestionInput(
            @NotBlank String category,
            @Min(1) @Max(10) int position,
            @NotBlank String wording
    ) {}
}
