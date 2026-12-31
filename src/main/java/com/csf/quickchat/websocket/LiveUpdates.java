
package com.csf.quickchat.websocket;

import com.csf.quickchat.entity.ChatMessage;
import jakarta.servlet.http.HttpSession;
import org.springframework.stereotype.Component;
import org.springframework.web.socket.CloseStatus;
import org.springframework.web.socket.TextMessage;
import org.springframework.web.socket.WebSocketSession;
import org.springframework.web.socket.handler.ConcurrentWebSocketSessionDecorator;
import org.springframework.web.socket.handler.TextWebSocketHandler;
import tools.jackson.databind.ObjectMapper;

import java.io.IOException;
import java.util.List;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.ConcurrentMap;

@Component
public class LiveUpdates extends TextWebSocketHandler {

    private final ConcurrentMap<String, WebSocketSession> sessions =
            new ConcurrentHashMap<>();

    private final ObjectMapper mapper;

    public LiveUpdates(ObjectMapper mapper) {
        this.mapper = mapper;
    }

    @Override
    public void afterConnectionEstablished(WebSocketSession session)
            throws Exception {

        if (session.getPrincipal() == null) {
            session.close(CloseStatus.POLICY_VIOLATION);
            return;
        }

        sessions.put(
                session.getId(),
                new ConcurrentWebSocketSessionDecorator(session, 5000, 65536)
        );
    }

    @Override
    public void afterConnectionClosed(
            WebSocketSession session, CloseStatus status) {

        sessions.remove(session.getId());
    }

    // Send normal messages to sender and receiver
    public void publish(ChatMessage message) {

        sendToUser(message.sender, Map.of(
                "type", "MESSAGE",
                "message", message
        ));

        sendToUser(message.recipient, Map.of(
                "type", "MESSAGE",
                "message", message
        ));
    }

    // Send delivery receipt to sender
    public void publishDelivered(ChatMessage message) {

        sendToUser(message.sender, Map.of(
                "type", "DELIVERED",
                "messageId", message.id,
                "deliveredAt", message.deliveredAt
        ));
    }

    // Send read receipt to sender
    public void publishReadReceipt(
            String sender,
            String reader,
            List<Long> messageIds) {

        sendToUser(sender, Map.of(
                "type", "READ_RECEIPT",
                "reader", reader,
                "messageIds", messageIds
        ));
    }

    // Common method for sending WebSocket events
    private void sendToUser(String username, Object event) {

        try {
            TextMessage payload = new TextMessage(
                    mapper.writeValueAsString(event)
            );

            sessions.forEach((id, session) -> {

                if (!validSession(session)) {
                    sessions.remove(id);
                    return;
                }

                if (session.getPrincipal().getName().equals(username)) {

                    try {
                        session.sendMessage(payload);
                    } catch (Exception e) {
                        sessions.remove(id);
                        try {
                            session.close();
                        } catch (IOException ignored) {
                        }
                    }
                }
            });

        } catch (Exception e) {
            throw new RuntimeException("Unable to publish WebSocket event", e);
        }
    }

    public boolean validSession(WebSocketSession socket) {

        try {
            HttpSession session = (HttpSession)
                    socket.getAttributes().get("httpSession");

            return session != null &&
                    (session.getMaxInactiveInterval() <= 0 ||
                            System.currentTimeMillis() -
                                    session.getLastAccessedTime() <
                                    session.getMaxInactiveInterval() * 1000L);

        } catch (IllegalStateException e) {
            return false;
        }
    }

    public void closeUser(String username) {

        sessions.forEach((id, session) -> {

            if (session.getPrincipal() != null &&
                    session.getPrincipal().getName().equals(username)) {

                sessions.remove(id);

                try {
                    session.close(CloseStatus.NORMAL);
                } catch (IOException ignored) {
                }
            }
        });
    }
}
