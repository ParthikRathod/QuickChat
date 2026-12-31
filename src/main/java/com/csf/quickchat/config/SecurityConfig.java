
package com.csf.quickchat.config;

import com.csf.quickchat.entity.Account;
import com.csf.quickchat.repo.AccountRepository;
import com.csf.quickchat.websocket.LiveUpdates;

import java.util.List;

import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;

import org.springframework.http.HttpStatus;

import org.springframework.security.config.Customizer;
import org.springframework.security.config.annotation.web.builders.HttpSecurity;
import org.springframework.security.config.annotation.web.configurers.AbstractHttpConfigurer;

import org.springframework.security.core.userdetails.User;
import org.springframework.security.core.userdetails.UserDetailsService;
import org.springframework.security.core.userdetails.UsernameNotFoundException;

import org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder;
import org.springframework.security.crypto.password.PasswordEncoder;

import org.springframework.security.web.SecurityFilterChain;
import org.springframework.security.web.authentication.HttpStatusEntryPoint;
import org.springframework.security.web.csrf.CookieCsrfTokenRepository;

import org.springframework.web.cors.CorsConfiguration;
import org.springframework.web.cors.CorsConfigurationSource;
import org.springframework.web.cors.UrlBasedCorsConfigurationSource;

@Configuration
public class SecurityConfig {

    // PASSWORD ENCODER
    @Bean
    public PasswordEncoder getInstance() {
        return new BCryptPasswordEncoder();
    }

    // USER DETAILS SERVICE
    @Bean
    public UserDetailsService user(
            AccountRepository accountRepository) {

        return username -> {

            Account account = accountRepository.findById(username)
                    .orElseThrow(() ->
                            new UsernameNotFoundException(
                                    "Invalid credentials"
                            )
                    );

            return User.withUsername(account.username)
                    .password(account.passwordHash)
                    .roles("USER")
                    .build();
        };
    }

    // CORS CONFIGURATION
    @Bean
    public CorsConfigurationSource corsConfigurationSource() {

        CorsConfiguration config = new CorsConfiguration();

        config.setAllowedOrigins(
                List.of("http://localhost:3000")
        );

        config.setAllowedMethods(
                List.of(
                        "GET",
                        "POST",
                        "PUT",
                        "PATCH",
                        "DELETE",
                        "OPTIONS"
                )
        );

        config.setAllowedHeaders(
                List.of("*")
        );

        config.setAllowCredentials(true);

        config.setMaxAge(3600L);

        UrlBasedCorsConfigurationSource source =
                new UrlBasedCorsConfigurationSource();

        source.registerCorsConfiguration("/**", config);

        return source;
    }

    // SECURITY FILTER CHAIN
    @Bean
    public SecurityFilterChain security(
            HttpSecurity http,
            LiveUpdates live) throws Exception {

        return http

                // ENABLE CORS
                .cors(Customizer.withDefaults())

                // CSRF CONFIGURATION
                .csrf(csrf -> csrf
                        .csrfTokenRepository(
                                CookieCsrfTokenRepository.withHttpOnlyFalse()
                        )
                )

                // DISABLE HTTP BASIC
                .httpBasic(AbstractHttpConfigurer::disable)

                // ENDPOINT PERMISSIONS
                .authorizeHttpRequests(auth -> auth

                        .requestMatchers(
                                "/csrf",
                                "/api/csrf",
                                "/api/register",
                                "/api/login",
                                "/error"
                        ).permitAll()

                        .anyRequest().authenticated()
                )

                // UNAUTHORIZED RESPONSE
                .exceptionHandling(e -> e
                        .authenticationEntryPoint(
                                new HttpStatusEntryPoint(
                                        HttpStatus.UNAUTHORIZED
                                )
                        )
                )

                // REST LOGIN
                .formLogin(f -> f

                        .loginProcessingUrl("/api/login")

                        .successHandler(
                                (request, response, authentication) ->
                                        response.setStatus(204)
                        )

                        .failureHandler(
                                (request, response, exception) ->
                                        response.setStatus(401)
                        )
                )

                // LOGOUT
                .logout(logout -> logout

                        .logoutUrl("/api/logout")

                        .addLogoutHandler(
                                (request, response, authentication) -> {

                                    if (authentication != null) {
                                        live.closeUser(
                                                authentication.getName()
                                        );
                                    }
                                }
                        )

                        .logoutSuccessHandler(
                                (request, response, authentication) ->
                                        response.setStatus(204)
                        )
                )

                .build();
    }
}
