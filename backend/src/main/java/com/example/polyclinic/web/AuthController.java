package com.example.polyclinic.web;

import com.example.polyclinic.dto.Requests;
import com.example.polyclinic.security.UserPrincipal;
import com.example.polyclinic.service.AuthService;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.validation.Valid;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import java.util.Map;

@RestController
@RequestMapping("/api/auth")
public class AuthController {
    private final AuthService authService;

    public AuthController(AuthService authService) {
        this.authService = authService;
    }

    @PostMapping("/login")
    public Map<String, Object> login(@Valid @RequestBody Requests.Login request, HttpServletRequest http) {
        return authService.login(request, http.getRemoteAddr());
    }

    @PostMapping("/patient/login")
    public Map<String, Object> loginPatient(@Valid @RequestBody Requests.PatientLogin request, HttpServletRequest http) {
        return authService.loginPatient(request, http.getRemoteAddr());
    }

    @PostMapping("/register/start")
    public Map<String, Object> start(@Valid @RequestBody Requests.StartRegistration request) {
        return authService.startRegistration(request);
    }

    @PostMapping("/register/cancel")
    public Map<String, Object> cancel(@Valid @RequestBody Requests.CancelRegistration request) {
        return authService.cancelRegistration(request);
    }

    @PostMapping("/register/complete")
    public Map<String, Object> complete(@Valid @RequestBody Requests.CompleteRegistration request) {
        return authService.completeRegistration(request);
    }

    @PostMapping("/register")
    public Map<String, Object> register(@Valid @RequestBody Requests.RegisterPatient request) {
        return authService.register(request);
    }

    @GetMapping("/me")
    public Map<String, Object> me(@AuthenticationPrincipal UserPrincipal user) {
        return authService.me(user);
    }

    @PostMapping("/password")
    public Map<String, Object> changePassword(@Valid @RequestBody Requests.ChangePassword request,
                                              @AuthenticationPrincipal UserPrincipal user) {
        return authService.changePassword(request, user);
    }

    @PostMapping("/logout")
    public Map<String, Object> logout(@AuthenticationPrincipal UserPrincipal user) {
        return authService.logout(user);
    }
}
