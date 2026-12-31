package com.csf.quickchat.controller;

import com.csf.quickchat.dto.Conversation;
import com.csf.quickchat.dto.OutGoing;
import com.csf.quickchat.dto.Person;
import com.csf.quickchat.dto.Registration;
import com.csf.quickchat.entity.ChatMessage;
import com.csf.quickchat.service.ChatService;
import org.springframework.http.HttpStatus;
import org.springframework.security.web.csrf.CsrfToken;
import org.springframework.web.bind.annotation.*;

import java.security.Principal;
import java.util.List;
import java.util.Map;

@RestController
@RequestMapping("/api")
public class ChatController {

    private final ChatService chatService;

    public ChatController(ChatService chatService) {
        this.chatService = chatService;
    }

    @GetMapping("/csrf")
    public Map<String,String> csrf(CsrfToken token){
        return Map.of("token",token.getToken(),"headerName",token.getHeaderName());
    }

    @PostMapping("/register")
    @ResponseStatus(HttpStatus.CREATED)
    public Person register(@RequestBody Registration data)
    {
        return chatService.register(data);
    }

    @GetMapping("/me")
    public Person csrf(Principal principal)
    {
            return chatService.getPerson(principal.getName());
    }

    @GetMapping("/users")
    public List<Person> search(@RequestParam String q,Principal principal)
    {
        return chatService.search(q,principal.getName());
    }

    @GetMapping("/conversations")
    public List<Conversation> conversations(Principal principal)
    {
        return chatService.conversations(principal.getName());
    }

    @GetMapping("/message/{peer}")
    public List<ChatMessage> history(@PathVariable String peer,@RequestParam long before,Principal principal)
    {
        return chatService.history(principal.getName(),peer,before);
    }

    @PostMapping("/messages")
    public ChatMessage send(
            @RequestBody OutGoing data,
            Principal principal) {

        return chatService.send(data, principal.getName());
    }

    @PostMapping("/messages/read/{peer}")
    public void markRead(
            @PathVariable String peer,
            Principal principal) {

        chatService.markRead(peer, principal.getName());
    }
}
