package edu.citu.peertrack.evaluation;

import java.time.Instant;
import java.util.Collection;
import java.util.Objects;

public final class EvaluationSubmissionValidator {
    private EvaluationSubmissionValidator() {
    }

    public static void validate(
            EvaluationSubmission submission,
            EvaluationPolicy policy,
            Instant serverTime
    ) {
        Objects.requireNonNull(submission, "submission");
        Objects.requireNonNull(policy, "policy");
        Objects.requireNonNull(serverTime, "serverTime");

        if (!"OPEN".equals(submission.cycleStatus())) {
            throw new IllegalStateException("Evaluation cycle is not open");
        }
        if (submission.opensAt() != null && serverTime.isBefore(submission.opensAt())) {
            throw new IllegalStateException("Evaluation cycle has not opened");
        }
        if (submission.closesAt() != null && !serverTime.isBefore(submission.closesAt())) {
            throw new IllegalStateException("Evaluation cycle has closed");
        }
        if (submission.evaluatorId() == null || submission.targetId() == null) {
            throw new IllegalArgumentException("Evaluator and target are required");
        }
        if (submission.evaluatorId().equals(submission.targetId())) {
            if (!policy.selfEvaluationAllowed()) {
                throw new IllegalArgumentException("Self-evaluation is not allowed");
            }
        }
        if (submission.alreadySubmitted()) {
            throw new IllegalStateException("Submitted evaluations are immutable");
        }
        if (!EvaluationRules.allRatingsPresent(
                submission.requiredQuestionCount(),
                submission.ratings()
        )) {
            throw new IllegalArgumentException("All required answers must be provided");
        }
        if (EvaluationRules.justificationRequired(submission.ratings(), policy)
                && (submission.justification() == null
                || submission.justification().isBlank())) {
            throw new IllegalArgumentException("A justification is required for this target average");
        }
    }

    public record EvaluationSubmission(
            String cycleStatus,
            Instant opensAt,
            Instant closesAt,
            java.util.UUID evaluatorId,
            java.util.UUID targetId,
            boolean alreadySubmitted,
            int requiredQuestionCount,
            Collection<Integer> ratings,
            String justification
    ) {
    }
}
