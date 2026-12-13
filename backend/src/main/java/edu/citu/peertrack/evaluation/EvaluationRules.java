package edu.citu.peertrack.evaluation;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.util.Collection;
import java.util.Objects;

public final class EvaluationRules {
    private EvaluationRules() {
    }

    public static BigDecimal average(Collection<Integer> ratings, EvaluationPolicy policy) {
        Objects.requireNonNull(ratings, "ratings");
        Objects.requireNonNull(policy, "policy");
        if (ratings.isEmpty()) {
            throw new IllegalArgumentException("At least one rating is required");
        }

        BigDecimal sum = BigDecimal.ZERO;
        for (Integer rating : ratings) {
            if (rating == null
                    || rating < policy.scaleMin()
                    || rating > policy.scaleMax()) {
                throw new IllegalArgumentException("Rating is outside the configured scale");
            }
            sum = sum.add(BigDecimal.valueOf(rating));
        }

        return sum.divide(BigDecimal.valueOf(ratings.size()), 2, RoundingMode.HALF_UP);
    }

    public static boolean justificationRequired(
            Collection<Integer> ratings,
            EvaluationPolicy policy
    ) {
        return average(ratings, policy).compareTo(policy.justificationThreshold()) < 0;
    }

    public static boolean allRatingsPresent(
            int requiredQuestionCount,
            Collection<Integer> ratings
    ) {
        return requiredQuestionCount > 0 && ratings != null
                && ratings.size() == requiredQuestionCount;
    }
}
