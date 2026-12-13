package edu.citu.peertrack.evaluation;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.math.BigDecimal;
import java.util.List;
import org.junit.jupiter.api.Test;

class EvaluationRulesTest {
    private final EvaluationPolicy policy = EvaluationPolicy.defaults();

    @Test
    void calculatesArithmeticMean() {
        assertEquals(
                new BigDecimal("7.50"),
                EvaluationRules.average(List.of(8, 7, 8, 7), policy)
        );
    }

    @Test
    void requiresJustificationBelowThreshold() {
        assertTrue(EvaluationRules.justificationRequired(List.of(7, 7, 7, 7), policy));
        assertFalse(EvaluationRules.justificationRequired(List.of(8, 8, 8, 8), policy));
    }

    @Test
    void rejectsOutOfRangeRatings() {
        assertThrows(
                IllegalArgumentException.class,
                () -> EvaluationRules.average(List.of(11), policy)
        );
    }
}
