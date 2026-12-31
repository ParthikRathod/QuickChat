package com.csf.quickchat.repo;

import com.csf.quickchat.entity.Account;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.stereotype.Repository;

import java.util.List;

@Repository
public interface AccountRepository extends JpaRepository<Account,String> {

    List<Account> findTop20ByUsernameStartingWithAndUsernameNotOrderByUsername(String prefix,String exclude);

}
