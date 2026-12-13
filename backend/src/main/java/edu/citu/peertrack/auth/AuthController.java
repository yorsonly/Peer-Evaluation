package edu.citu.peertrack.auth;

import java.util.List;
import java.util.UUID;

import edu.citu.peertrack.security.ActorService;
import edu.citu.peertrack.security.ActorService.Actor;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.security.core.Authentication;
import org.springframework.security.web.csrf.CsrfToken;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/auth")
public class AuthController {
    private final ActorService actors;
    private final String authMode;

    public AuthController(
            ActorService actors,
            @Value("${peertrack.auth.mode:local}") String authMode
    ) {
        this.actors = actors;
        this.authMode = authMode;
    }

    @GetMapping("/mode")
    public AuthModeResponse mode() {
        return new AuthModeResponse(authMode);
    }

    @GetMapping("/csrf")
    public CsrfResponse csrf(CsrfToken csrfToken) {
        return new CsrfResponse(csrfToken.getToken());
    }

    @GetMapping("/me")
    public MeResponse me(Authentication authentication) {
        Actor actor = actors.requireActor(authentication);
        return new MeResponse(actor.id(), actor.email(), actor.displayName(), actor.roles().stream().sorted().toList());
    }

    public record AuthModeResponse(String mode) {}
    public record CsrfResponse(String token) {}
    public record MeResponse(UUID id, String email, String displayName, List<String> roles) {}
}
