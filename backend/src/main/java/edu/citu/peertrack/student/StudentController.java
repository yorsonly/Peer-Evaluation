package edu.citu.peertrack.student;

import java.util.UUID;

import edu.citu.peertrack.security.ActorService;
import edu.citu.peertrack.student.StudentEvaluationService.DraftRequest;
import edu.citu.peertrack.student.StudentEvaluationService.EvaluationActionResponse;
import edu.citu.peertrack.student.StudentEvaluationService.EvaluationDetailResponse;
import edu.citu.peertrack.student.StudentEvaluationService.WorkspaceResponse;
import jakarta.validation.Valid;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/student")
public class StudentController {
    private final ActorService actors;
    private final StudentEvaluationService evaluations;

    public StudentController(ActorService actors, StudentEvaluationService evaluations) {
        this.actors = actors;
        this.evaluations = evaluations;
    }

    @GetMapping("/workspace")
    public WorkspaceResponse workspace(Authentication authentication) {
        return evaluations.workspace(actors.requireActor(authentication));
    }

    @GetMapping("/evaluations/{cycleId}/{targetId}")
    public EvaluationDetailResponse detail(
            Authentication authentication,
            @PathVariable UUID cycleId,
            @PathVariable UUID targetId
    ) {
        return evaluations.detail(actors.requireActor(authentication), cycleId, targetId);
    }

    @PutMapping("/evaluations/{cycleId}/{targetId}/draft")
    public EvaluationActionResponse saveDraft(
            Authentication authentication,
            @PathVariable UUID cycleId,
            @PathVariable UUID targetId,
            @Valid @RequestBody DraftRequest request
    ) {
        return evaluations.saveDraft(actors.requireActor(authentication), cycleId, targetId, request);
    }

    @PostMapping("/evaluations/{cycleId}/{targetId}/submit")
    public EvaluationActionResponse submit(
            Authentication authentication,
            @PathVariable UUID cycleId,
            @PathVariable UUID targetId,
            @Valid @RequestBody DraftRequest request
    ) {
        return evaluations.submit(actors.requireActor(authentication), cycleId, targetId, request);
    }
}
