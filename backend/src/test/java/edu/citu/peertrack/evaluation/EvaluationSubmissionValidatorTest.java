package edu.citu.peertrack.evaluation;

import static org.junit.jupiter.api.Assertions.assertThrows;

import java.time.Instant;
import java.util.List;
import java.util.UUID;
import org.junit.jupiter.api.Test;

class EvaluationSubmissionValidatorTest {
    private final EvaluationPolicy policy = EvaluationPolicy.defaults();
    private final Instant now = Instant.parse("2026-01-10T10:00:00Z");

    @Test
    void rejectsMissingAnswers() {
        var submission = new EvaluationSubmissionValidator.EvaluationSubmission(
                "OPEN",
                now.minusSeconds(60),
                now.plusSeconds(60),
                UUID.randomUUID(),
                UUID.randomUUID(),
                false,
                30,
                List.of(8),
                null
        );

        assertThrows(
                IllegalArgumentException.class,
                () -> EvaluationSubmissionValidator.validate(submission, policy, now)
        );
    }

    @Test
    void rejectsMissingLowRatingJustification() {
        var evaluatorId = UUID.randomUUID();
        var targetId = UUID.randomUUID();
        var submission = new EvaluationSubmissionValidator.EvaluationSubmission(
                "OPEN",
                now.minusSeconds(60),
                now.plusSeconds(60),
                evaluatorId,
                targetId,
                false,
                4,
                List.of(7, 7, 7, 7),
                " "
        );

        assertThrows(
                IllegalArgumentException.class,
                () -> EvaluationSubmissionValidator.validate(submission, policy, now)
        );
    }

    @Test
    void rejectsSubmissionOutsideCycleWindow() {
        var submission = new EvaluationSubmissionValidator.EvaluationSubmission(
                "OPEN",
                now.minusSeconds(60),
                now.minusSeconds(1),
                UUID.randomUUID(),
                UUID.randomUUID(),
                false,
                4,
                List.of(8, 8, 8, 8),
                null
        );

        assertThrows(
                IllegalStateException.class,
                () -> EvaluationSubmissionValidator.validate(submission, policy, now)
        );
    }
}
