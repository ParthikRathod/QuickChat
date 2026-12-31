
package com.csf.quickchat.dto;

import com.csf.quickchat.entity.ChatMessage;

public class Conversation {

    private Person person;
    private ChatMessage lastMessage;
    private long unreadCount;

    public Conversation() {}

    public Conversation(Person person, ChatMessage lastMessage) {
        this.person = person;
        this.lastMessage = lastMessage;
    }

    public Conversation(Person person, ChatMessage lastMessage, long unreadCount) {
        this.person = person;
        this.lastMessage = lastMessage;
        this.unreadCount = unreadCount;
    }

    public Person getPerson() {
        return person;
    }

    public void setPerson(Person person) {
        this.person = person;
    }

    public ChatMessage getLastMessage() {
        return lastMessage;
    }

    public void setLastMessage(ChatMessage lastMessage) {
        this.lastMessage = lastMessage;
    }

    public long getUnreadCount() {
        return unreadCount;
    }

    public void setUnreadCount(long unreadCount) {
        this.unreadCount = unreadCount;
    }
}
