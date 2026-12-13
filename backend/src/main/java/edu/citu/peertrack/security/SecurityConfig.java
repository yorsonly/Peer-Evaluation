package edu.citu.peertrack.security;

import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.context.annotation.Profile;
import org.springframework.http.HttpStatus;
import org.springframework.security.config.annotation.web.builders.HttpSecurity;
import org.springframework.security.web.SecurityFilterChain;
import org.springframework.security.web.authentication.HttpStatusEntryPoint;
import org.springframework.security.web.csrf.CookieCsrfTokenRepository;
import org.springframework.security.web.util.matcher.AntPathRequestMatcher;

@Configuration
public class SecurityConfig {
    private static void configureApiAuthorization(HttpSecurity http) throws Exception {
        http
            .csrf(csrf -> csrf.csrfTokenRepository(CookieCsrfTokenRepository.withHttpOnlyFalse()))
            .authorizeHttpRequests(authorize -> authorize
                .requestMatchers("/api/health", "/api/auth/csrf", "/api/auth/mode", "/error").permitAll()
                .requestMatchers("/api/dev/**").permitAll()
                .requestMatchers("/api/admin/**").hasRole("ADMIN")
                .requestMatchers("/api/instructor/**").hasAnyRole("ADMIN", "INSTRUCTOR")
                .requestMatchers("/api/student/**").hasRole("STUDENT")
                .requestMatchers("/api/auth/me").authenticated()
                .anyRequest().denyAll()
            )
            .exceptionHandling(exceptions -> exceptions.defaultAuthenticationEntryPointFor(
                new HttpStatusEntryPoint(HttpStatus.UNAUTHORIZED),
                new AntPathRequestMatcher("/api/**")
            ))
            .logout(logout -> logout
                .logoutUrl("/api/auth/logout")
                .logoutSuccessHandler((request, response, authentication) ->
                    response.setStatus(HttpStatus.NO_CONTENT.value()))
            );
    }

    @Bean
    @Profile("local")
    SecurityFilterChain localSecurityFilterChain(HttpSecurity http) throws Exception {
        configureApiAuthorization(http);
        return http.build();
    }

    @Bean
    @Profile("supabase")
    SecurityFilterChain hostedSecurityFilterChain(
            HttpSecurity http,
            RosterOidcUserService rosterOidcUserService
    ) throws Exception {
        configureApiAuthorization(http);
        http
            .authorizeHttpRequests(authorize -> authorize
                .requestMatchers("/oauth2/**", "/login/**").permitAll()
            )
            .oauth2Login(login -> login.userInfoEndpoint(userInfo ->
                userInfo.oidcUserService(rosterOidcUserService)));
        return http.build();
    }
}
