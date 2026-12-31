package com.csf.quickchat.service;

import com.csf.quickchat.dto.Conversation;
import com.csf.quickchat.dto.OutGoing;
import com.csf.quickchat.dto.Person;
import com.csf.quickchat.dto.Registration;
import com.csf.quickchat.entity.Account;
import com.csf.quickchat.entity.ChatMessage;
import com.csf.quickchat.entity.MessageStatus;
import com.csf.quickchat.repo.AccountRepository;
import com.csf.quickchat.repo.MessageRepository;
import com.csf.quickchat.websocket.LiveUpdates;
import org.springframework.data.domain.PageRequest;
import org.springframework.http.HttpStatus;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;
import org.springframework.web.server.ResponseStatusException;

import java.time.Instant;
import java.util.ArrayList;
import java.util.Collections;
import java.util.List;
import java.util.Locale;
import java.util.stream.Collectors;

@Service
public class ChatService {

    private final AccountRepository accounts;
    private final MessageRepository messages;
    private final PasswordEncoder passwords;
    private final LiveUpdates updates;


    public ChatService(AccountRepository accounts, MessageRepository messages, PasswordEncoder passwords, LiveUpdates updates) {
        this.accounts = accounts;
        this.messages = messages;
        this.passwords = passwords;
        this.updates = updates;
    }

    public Person register(Registration data)
    {
        String username = data.getUsername();
        String displayName = data.getDisplayName();
        String password = data.getPassword();

        Account account = new Account(username, displayName, passwords.encode(password));
        accounts.saveAndFlush(account);
        return new Person(account.username, account.displayName);
    }

    public Person getPerson(String username)
    {
        Account account=accounts.findById(username).orElseThrow(()->new ResponseStatusException(HttpStatus.NOT_FOUND,"User not found"));
        return new Person(account.username, account.displayName);
    }


    public List<Person> search(String query,String currentUsername)
    {
        String prefix = query.trim().toLowerCase(Locale.ROOT);
        List<Person> people=new ArrayList<>();

        if (!prefix.matches("[a-z0-9]{1,24}"))
        {
            return people;
        }

        for (Account account:accounts.findTop20ByUsernameStartingWithAndUsernameNotOrderByUsername(prefix,currentUsername))
        {
            people.add(new Person(account.username, account.displayName));
        }
        return people;
    }


    public List<Conversation> conversations(String currentUsername){
        List<Conversation> conversations=new ArrayList<>();

        for (ChatMessage message:messages.conversations(currentUsername))
        {
            String peer = message.sender.equals(currentUsername) ? message.recipient:message.sender;
            conversations.add(new Conversation(getPerson(peer),message));
        }
        return conversations;
    }


    public ChatMessage send(OutGoing data,String currentUsername)
    {
        String recipient = data.getRecipient();
        String body = data.getBody();

        if (recipient == null || recipient.isBlank())
        {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST,"choose a recipient");
        }

        ChatMessage message = messages.saveAndFlush(new ChatMessage(currentUsername,recipient,body.trim()));
        updates.publish(message);
        return message;
    }

    public List<ChatMessage> history(String currentUsername,String peer,long before)
    {
        List<ChatMessage> res=new ArrayList<>(messages.history(currentUsername,peer,before, PageRequest.of(0,50)));
        Collections.reverse(res);
        return res;
    }

    // ===================================================


    public void markRead(String peer, String currentUsername) {

        if (peer == null || peer.isBlank()
                || !accounts.existsById(peer)) {
            throw new ResponseStatusException(
                    HttpStatus.NOT_FOUND, "User not found"
            );
        }

        List<ChatMessage> unreadMessages =
                messages.findBySenderAndRecipientAndStatusIn(
                        peer,
                        currentUsername,
                        List.of(
                                MessageStatus.SENT,
                                MessageStatus.DELIVERED
                        )
                );

        if (unreadMessages.isEmpty()) {
            return;
        }

        Instant now = Instant.now();

        for (ChatMessage message : unreadMessages) {
            message.status = MessageStatus.READ;
            message.readAt = now;
        }

        messages.saveAll(unreadMessages);

        List<Long> messageIds = unreadMessages.stream()
                .map(message -> message.id)
                .collect(Collectors.toList());

        updates.publishReadReceipt(
                peer,
                currentUsername,
                messageIds
        );
    }

}
