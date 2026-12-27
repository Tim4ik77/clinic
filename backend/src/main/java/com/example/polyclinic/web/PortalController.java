package com.example.polyclinic.web;

import org.springframework.stereotype.Controller;
import org.springframework.web.bind.annotation.GetMapping;

@Controller
public class PortalController {
    @GetMapping({"/staff", "/staff/"})
    public String staff() {
        return "forward:/staff/index.html";
    }
}
