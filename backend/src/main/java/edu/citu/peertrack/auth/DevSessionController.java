package edu.citu.peertrack.auth;

import java.util.List;
import java.util.Locale;

import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpSession;
import jakarta.validation.Valid;
import jakarta.validation.constraints.Email;
import jakarta.validation.constraints.NotBlank;
import org.springframework.context.annotation.Profile;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.security.core.context.SecurityContext;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.security.web.context.HttpSessionSecurityContextRepository;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.server.ResponseStatusException;

@RestController
@Profile("local")
@RequestMapping("/api/dev")
public class DevSessionController {
    private final JdbcTemplate jdbc;

    public DevSessionController(JdbcTemplate jdbc) {
        this.jdbc = jdbc;
    }

    @PostMapping("/session")
    public DevSessionResponse createSession(
            @Valid @RequestBody DevSessionRequest body,
            HttpServletRequest request
    ) {
        String email = body.email().trim().toLowerCase(Locale.ROOT);
        List<String> roles = jdbc.queryForList(
            """
            SELECT ra.role FROM student s
            JOIN role_assignment ra ON ra.student_id = s.id
            WHERE lower(s.email) = ? AND s.active = true
            ORDER BY ra.role
            """,
            String.class,
            email
        );
        if (roles.isEmpty()) {
            throw new ResponseStatusException(
                HttpStatus.FORBIDDEN,
                "No active roster entry with an assigned PeerTrack role matches that email."
            );
        }
        var authorities = roles.stream().map(role -> new SimpleGrantedAuthority("ROLE_" + role)).toList();
        var authentication = new UsernamePasswordAuthenticationToken(email, null, authorities);
        SecurityContext context = SecurityContextHolder.createEmptyContext();
        context.setAuthentication(authentication);
        SecurityContextHolder.setContext(context);

        HttpSession session = request.getSession(true);
        request.changeSessionId();
        session = request.getSession(false);
        session.setAttribute(HttpSessionSecurityContextRepository.SPRING_SECURITY_CONTEXT_KEY, context);
        return new DevSessionResponse(email, roles);
    }

    public record DevSessionRequest(@NotBlank @Email String email) {}
    public record DevSessionResponse(String email, List<String> roles) {}
}
