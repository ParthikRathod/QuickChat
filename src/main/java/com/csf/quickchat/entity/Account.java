
package com.csf.quickchat.entity;

import jakarta.persistence.*;

@Entity
@Table(name = "accounts")
public class Account {

    @Id
    @Column(name = "user_name", length = 24, nullable = false)
    public String username;

    @Version
    private long version;

    @Column(name = "display_name", nullable = false, length = 50)
    public String displayName;

    @Column(name = "password_hash", nullable = false, length = 70)
    public String passwordHash;

    protected Account() {}

    public Account(String userName, String displayName, String passwordHash) {
        this.username = userName;
        this.displayName = displayName;
        this.passwordHash = passwordHash;
    }
}
