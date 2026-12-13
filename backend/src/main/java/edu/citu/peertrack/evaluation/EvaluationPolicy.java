package edu.citu.peertrack.evaluation;

import java.math.BigDecimal;

public record EvaluationPolicy(
        int scaleMin,
        int scaleMax,
        BigDecimal justificationThreshold,
        boolean selfEvaluationAllowed,
        boolean perfectScoreLimitEnabled,
        int minimumAggregateRaters
) {
    public EvaluationPolicy {
        if (scaleMin < 1 || scaleMax > 20 || scaleMin >= scaleMax) {
            throw new IllegalArgumentException("Invalid evaluation scale");
        }
        if (justificationThreshold == null
                || justificationThreshold.compareTo(BigDecimal.valueOf(scaleMin)) <= 0
                || justificationThreshold.compareTo(BigDecimal.valueOf(scaleMax)) > 0) {
            throw new IllegalArgumentException("Invalid justification threshold");
        }
        if (minimumAggregateRaters < 1) {
            throw new IllegalArgumentException("Minimum aggregate raters must be positive");
        }
    }

    public static EvaluationPolicy defaults() {
        return new EvaluationPolicy(1, 10, new BigDecimal("7.50"), false, false, 1);
    }
}
