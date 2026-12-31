

/* =========================================================
   CSRF
========================================================= */

async function refreshCsrf() {
    const response = await fetch(`${API_BASE}/csrf`, {
        method: 'GET',
        credentials: 'include',
        headers: {
            Accept: 'application/json'
        }
    });

    const text = await response.text();

    if (!response.ok) {
        throw new Error(`CSRF request failed (${response.status}).`);
    }

    if (!text.trim()) {
        throw new Error('The CSRF endpoint returned an empty response.');
    }

    try {
        csrf = JSON.parse(text);
    } catch {
        console.error('Invalid CSRF response:', text);
        throw new Error('The CSRF endpoint did not return valid JSON.');
    }

    if (!csrf.token || !csrf.headerName) {
        throw new Error('CSRF token or header name is missing.');
    }

    return csrf;
}

/* =========================================================
   API
========================================================= */

async function api(path, options = {}) {
    const method = (options.method || 'GET').toUpperCase();
    const headers = { ...options.headers };

    headers.Accept = 'application/json';

    if (
        options.body &&
        !(options.body instanceof URLSearchParams) &&
        !headers['Content-Type']
    ) {
        headers['Content-Type'] = 'application/json';
    }

    if (method !== 'GET' && method !== 'HEAD') {
        if (!csrf) {
            await refreshCsrf();
        }

        headers[csrf.headerName] = csrf.token;
    }

    const response = await fetch(`${API_BASE}/api${path}`, {
        ...options,
        method,
        headers,
        credentials: 'include'
    });

    const text = await response.text();

    if (!response.ok) {
        let detail = '';

        try {
            const data = JSON.parse(text);
            detail = data.error || data.message || '';
        } catch {
            detail = text.substring(0, 200);
        }

        const error = new Error(
            detail ||
            (response.status === 401
                ? 'Please sign in to continue.'
                : `Request failed (${response.status}).`)
        );

        error.status = response.status;
        throw error;
    }

    if (response.status === 204 || !text.trim()) {
        return null;
    }

    try {
        return JSON.parse(text);
    } catch {
        console.error('Invalid JSON response:', {
            path,
            status: response.status,
            response: text
        });

        throw new Error(`Invalid JSON response from ${path}.`);
    }
}

/* =========================================================
   HELPERS
========================================================= */

function initials(person) {
    return (person.displayName || person.username || '?')
        .split(/\s+/)
        .slice(0, 2)
        .map(x => x[0])
        .join('')
        .toUpperCase();
}

function time(value) {
    if (!value) return '';

    return new Date(value).toLocaleTimeString([], {
        hour: '2-digit',
        minute: '2-digit'
    });
}

function el(tag, className, text) {
    const node = document.createElement(tag);

    node.className = className;

    if (text !== undefined) {
        node.textContent = text;
    }

    return node;
}

/* =========================================================
   RESET / LOGOUT
========================================================= */

function reset() {
    me = null;
    peer = null;
    csrf = null;

    selectionId++;
    queryId++;

    chats = [];
    history = [];

    clearTimeout(reconnect);
    clearTimeout(searchTimer);

    if (socket) {
        const oldSocket = socket;
        socket = null;
        oldSocket.onclose = null;
        oldSocket.close();
    }

    $('app').hidden = true;
    $('auth').hidden = false;

    $('app').classList.remove('chat-open');

    $('active-chat').hidden = true;
    $('empty-chat').hidden = false;

    $('search').value = '';
    $('message').value = '';

    $('messages').replaceChildren();
    $('people').replaceChildren();

    $('connection').textContent = '';

    if (emojiPicker) {
        emojiPicker.classList.remove('show');
    }

    clearError();
}

/* =========================================================
   LOGIN / REGISTRATION
========================================================= */

$('switch-mode').onclick = () => {
    registering = !registering;

    $('auth-title').textContent = registering
        ? 'Make yourself at home.'
        : 'Good to see you.';

    $('auth-subtitle').textContent = registering
        ? 'Create your QuickChat account and meet your people.'
        : 'Sign in to pick up where you left off.';

    $('name-label').hidden = !registering;
    $('display-name').required = registering;

    $('password').autocomplete = registering
        ? 'new-password'
        : 'current-password';

    $('auth-submit').textContent = registering
        ? 'Create account →'
        : 'Sign in →';

    $('switch-copy').textContent = registering
        ? 'Already on QuickChat?'
        : 'New around here?';

    $('switch-mode').textContent = registering
        ? 'Sign in'
        : 'Create an account';

    $('auth-error').textContent = '';
};

$('auth-form').onsubmit = async e => {
    e.preventDefault();

    $('auth-submit').disabled = true;
    $('auth-error').textContent = '';

    try {
        await refreshCsrf();

        const username = $('username').value.trim();
        const password = $('password').value;

        if (registering) {
            await api('/register', {
                method: 'POST',
                body: JSON.stringify({
                    username,
                    password,
                    displayName: $('display-name').value.trim()
                })
            });
        }

        await api('/login', {
            method: 'POST',
            body: new URLSearchParams({
                username,
                password
            })
        });

        $('password').value = '';

        await enter();

    } catch (error) {
        $('auth-error').textContent = error.message;

    } finally {
        $('auth-submit').disabled = false;
    }
};

/* =========================================================
   ENTER APPLICATION
========================================================= */

async function enter() {
    await refreshCsrf();

    try {
        me = await api('/me');

    } catch (error) {
        if (error.status === 401) {
            me = null;
            $('auth').hidden = false;
            $('app').hidden = true;
            return;
        }

        throw error;
    }

    $('auth').hidden = true;
    $('app').hidden = false;

    $('rail-avatar').textContent = initials(me);
    $('my-username').textContent = '@' + me.username;

    await loadChats();

    connect();
}

/* =========================================================
   LOAD CONVERSATIONS
========================================================= */

async function loadChats() {
    if (!me) return;

    const result = await api('/conversations');

    if (!Array.isArray(result)) {
        throw new Error('Invalid conversations response.');
    }

    chats = result;

    if (!$('search').value.trim()) {
        renderPeople();
    }
}

/* =========================================================
   RENDER PEOPLE
========================================================= */

function renderPeople(results) {
    const searching = results !== undefined;

    $('list-label').textContent = searching
        ? 'PEOPLE ON QUICKCHAT'
        : 'ALL CONVERSATIONS';

    const items = searching
        ? results.map(person => ({ person }))
        : chats;

    $('conversation-count').textContent = items.length;

    $('people').replaceChildren();

    if (!items.length) {
        $('people').append(
            el(
                'p',
                'list-empty',
                searching
                    ? 'No usernames found. Try another search.'
                    : 'Your conversations start here. Search a username to say hello.'
            )
        );

        return;
    }

    items.forEach(item => {
        const person = item.person;

        if (!person) return;

        const lastMessage = item.lastMessage;
        const unreadCount = searching
            ? 0
            : Number(item.unreadCount || 0);

        const button = el(
            'button',
            'person' +
            (peer?.username === person.username ? ' selected' : '')
        );

        button.type = 'button';

        const avatar = el('span', 'avatar', initials(person));
        const details = el('div', 'person-details');
        const top = el('div', 'person-top');

        const name = el(
            'strong',
            '',
            person.displayName || person.username
        );

        const right = el('div', 'person-right');

        right.append(
            el('time', '', lastMessage ? time(lastMessage.sentAt) : '')
        );

        if (!searching && unreadCount > 0) {
            const badge = el(
                'span',
                'unread-badge',
                unreadCount > 99 ? '99+' : String(unreadCount)
            );

            badge.setAttribute(
                'aria-label',
                `${unreadCount} unread messages`
            );

            right.append(badge);
        }

        top.append(name, right);

        const preview = lastMessage
            ? (lastMessage.sender === me.username ? 'You: ' : '') +
              lastMessage.body
            : '@' + person.username;

        details.append(top, el('p', '', preview));

        button.append(avatar, details);

        button.onclick = () => {
            openChat(person).catch(showError);
        };

        $('people').append(button);
    });
}

/* =========================================================
   SEARCH USERS
========================================================= */

$('search').oninput = () => {
    clearTimeout(searchTimer);

    const id = ++queryId;
    const query = $('search').value.trim();

    if (!query) {
        renderPeople();
        return;
    }

    searchTimer = setTimeout(async () => {
        try {
            const people = await api(
                '/users?q=' + encodeURIComponent(query)
            );

            if (id === queryId) {
                renderPeople(people);
            }

        } catch (error) {
            if (id === queryId) {
                $('people').replaceChildren(
                    el('p', 'list-empty', error.message)
                );
            }
        }
    }, 250);
};

/* =========================================================
   OPEN CHAT
========================================================= */

async function openChat(person) {
    const id = ++selectionId;

    peer = person;
    history = [];

    $('message').value = '';

    clearError();

    $('messages').replaceChildren();

    $('empty-chat').hidden = true;
    $('active-chat').hidden = false;

    $('app').classList.add('chat-open');

    $('peer-name').textContent = person.displayName || person.username;
    $('peer-username').textContent = '@' + person.username;
    $('peer-avatar').textContent = initials(person);

    if (!$('search').value.trim()) {
        renderPeople();
    }

    try {
        const batch = await api(
            '/message/' +
            encodeURIComponent(person.username) +
            '?before=' +
            Number.MAX_SAFE_INTEGER
        );

        if (selectionId !== id) return;

        history = merge(history, batch);

        $('older').hidden = batch.length < 50;

        renderMessages();

        await markCurrentChatRead(person.username);

        if (selectionId !== id) return;

        await loadChats();

        $('message').focus();

    } catch (error) {
        if (selectionId === id) {
            showError(error);
        }
    }
}

/* =========================================================
   MERGE MESSAGES
========================================================= */

function merge(a, b) {
    return [
        ...new Map(
            [...a, ...b].map(message => [
                message.id,
                message
            ])
        ).values()
    ].sort((a, b) => Number(a.id) - Number(b.id));
}

/* =========================================================
   RENDER MESSAGES
========================================================= */

function renderMessages(scroll = true) {
    $('messages').replaceChildren();

    let day = '';

    if (!history.length) {
        $('messages').append(
            el(
                'p',
                'list-empty',
                'This is the beginning of your conversation. Say hello!'
            )
        );
    }

    for (const message of history) {
        const date = new Date(message.sentAt).toLocaleDateString([], {
            day: 'numeric',
            month: 'short',
            year: 'numeric'
        });

        if (date !== day) {
            $('messages').append(
                el('div', 'date-divider', date)
            );

            day = date;
        }

        const mine = message.sender === me.username;

        const row = el(
            'div',
            'message-row' + (mine ? ' mine' : '')
        );

        const bubble = el('div', 'bubble');

        bubble.append(
            el('div', 'body', message.body)
        );

        const footer = el('div', 'message-footer');

        footer.append(
            el('time', '', time(message.sentAt))
        );

        if (mine) {
            const status = String(
                message.status || 'SENT'
            ).toUpperCase();

            const tick = el(
                'span',
                'message-tick',
                status === 'SENT' ? '✓' : '✓✓'
            );

            if (status === 'READ') {
                tick.classList.add('read');
                tick.title = 'Read';

            } else if (status === 'DELIVERED') {
                tick.classList.add('delivered');
                tick.title = 'Delivered';

            } else {
                tick.classList.add('sent');
                tick.title = 'Sent';
            }

            footer.append(tick);
        }

        bubble.append(footer);
        row.append(bubble);

        $('messages').append(row);
    }

    if (scroll) {
        $('message-area').scrollTop =
            $('message-area').scrollHeight;
    }
}

/* =========================================================
   MARK MESSAGES AS READ
========================================================= */

async function markCurrentChatRead(username) {
    if (!username || !me) return;

    await api(
        '/messages/read/' + encodeURIComponent(username),
        {
            method: 'POST'
        }
    );
}

/* =========================================================
   WEBSOCKET EVENTS
========================================================= */

function receive(event) {
    if (!me || !event) return;

    if (event.type === 'MESSAGE' && event.message) {
        event = event.message;
    }

    // DELIVERY RECEIPT
    if (event.type === 'DELIVERED') {
        history = history.map(message => {
            if (Number(message.id) !== Number(event.messageId)) {
                return message;
            }

            if (String(message.status).toUpperCase() === 'READ') {
                return message;
            }

            return {
                ...message,
                status: 'DELIVERED',
                deliveredAt: event.deliveredAt
            };
        });

        if (peer) {
            renderMessages(false);
        }

        return;
    }

    // READ RECEIPT
    if (event.type === 'READ_RECEIPT') {
        if (event.reader !== peer?.username) {
            return;
        }

        const ids = new Set(
            (event.messageIds || []).map(Number)
        );

        history = history.map(message =>
            ids.has(Number(message.id)) &&
            message.sender === me.username
                ? { ...message, status: 'READ' }
                : message
        );

        renderMessages(false);
        loadChats().catch(showError);

        return;
    }

    // NORMAL MESSAGE
    if (!event.id || !event.sender || !event.recipient) {
        return;
    }

    const other = event.sender === me.username
        ? event.recipient
        : event.sender;

    const isCurrentChat = peer?.username === other;

    if (isCurrentChat) {
        history = merge(history, [event]);

        renderMessages();

        if (event.recipient === me.username) {
            markCurrentChatRead(other)
                .then(() => loadChats())
                .catch(showError);

            return;
        }
    }

    loadChats().catch(showError);
}

/* =========================================================
   WEBSOCKET CONNECTION
========================================================= */

function connect() {
    clearTimeout(reconnect);

    if (!me) return;

    if (
        socket &&
        (
            socket.readyState === WebSocket.OPEN ||
            socket.readyState === WebSocket.CONNECTING
        )
    ) {
        return;
    }

    // IMPORTANT: Connect to backend port 8080, not frontend 3000.
    const wsUrl = API_BASE.replace(/^http/, 'ws') + '/ws';

    const ws = new WebSocket(wsUrl);

    socket = ws;

    ws.onopen = async () => {
        if (socket !== ws || !me) return;

        $('connection').textContent = 'Live connection';

        try {
            await loadChats();

            if (!peer) return;

            const id = selectionId;
            const username = peer.username;

            const latest = await api(
                '/message/' +
                encodeURIComponent(username) +
                '?before=' +
                Number.MAX_SAFE_INTEGER
            );

            if (socket !== ws || id !== selectionId) {
                return;
            }

            history = merge(history, latest);

            $('older').hidden = latest.length < 50;

            renderMessages();

            await markCurrentChatRead(username);

            if (id === selectionId) {
                await loadChats();
            }

        } catch (error) {
            if (socket === ws) {
                showError(error);
            }
        }
    };

    ws.onmessage = event => {
        if (socket !== ws || !me) return;

        try {
            receive(JSON.parse(event.data));
        } catch (error) {
            console.error('Invalid WebSocket message:', error);
        }
    };

    ws.onerror = () => {
        if (socket === ws) {
            $('connection').textContent = 'Connection issue';
        }
    };

    ws.onclose = () => {
        if (socket !== ws || !me) return;

        $('connection').textContent = 'Reconnecting…';

        reconnect = setTimeout(async () => {
            if (!me) return;

            try {
                await api('/me');

                if (me) {
                    connect();
                }

            } catch (error) {
                console.error('Session validation failed:', error);

                if (me) {
                    reset();

                    $('auth-error').textContent =
                        'Your session has expired. Please sign in again.';
                }
            }
        }, 2500);
    };
}

/* =========================================================
   SEND MESSAGE
========================================================= */

$('composer').onsubmit = async e => {
    e.preventDefault();

    const body = $('message').value.trim();

    if (!body || !peer) return;

    const id = selectionId;
    const original = $('message').value;

    $('send').disabled = true;

    clearError();

    try {
        const sent = await api('/messages', {
            method: 'POST',
            body: JSON.stringify({
                recipient: peer.username,
                body
            })
        });

        if (
            id === selectionId &&
            $('message').value === original
        ) {
            $('message').value = '';
        }

        if (me && sent) {
            receive(sent);
        }

    } catch (error) {
        showError(error);

    } finally {
        $('send').disabled = false;

        if (peer) {
            $('message').focus();
        }
    }
};

/* =========================================================
   ENTER TO SEND
========================================================= */

$('message').onkeydown = e => {
    if (
        e.key === 'Enter' &&
        !e.shiftKey &&
        !e.isComposing
    ) {
        e.preventDefault();

        if (!$('send').disabled) {
            $('composer').requestSubmit();
        }
    }
};

/* =========================================================
   EMOJI PICKER
========================================================= */

const emojiList = [
    '😀','😃','😄','😁','😆','😅','🤣','😂','🙂','🙃',
    '😉','😊','😇','🥰','😍','🤩','😘','😋','😜','🤪',
    '🤗','🤔','🤫','🤭','😎','🥳','😭','😢','😡','🤯',
    '🥺','😴','🤒','🤢','💀','👻','🤖',
    '❤️','🧡','💛','💚','💙','💜','🖤','🤍','🤎',
    '💔','💕','💞','💓','💗','💖','💘','💝','💟','💋',
    '👋','👌','✌️','🤞','🤟','🤘','👍','👎','✊','👊',
    '👏','🙌','🙏','🤝','💪','🫶','🫂',
    '👶','🧒','👦','👧','🧑','👨','👩','👴','👵',
    '🐶','🐱','🐭','🐹','🐰','🦊','🐻','🐼','🐨','🐯',
    '🦁','🐮','🐷','🐸','🐵','🐔','🐧','🐦','🦆','🦉',
    '🐝','🦋','🐌','🐞','🐢','🐍','🐙','🦑','🦀','🐬',
    '🍏','🍎','🍐','🍊','🍋','🍌','🍉','🍇','🍓','🫐',
    '🍒','🍑','🥭','🍍','🥥','🥝','🍅','🍆','🥑','🥦',
    '🥕','🥔','🍞','🧀','🍳','🥞','🥓','🍗','🍔','🍟',
    '🍕','🌮','🌯','🥗','🍝','🍜','🍣','🍱','🍰','🎂',
    '🍫','🍿','🍩','🍪','☕','🍵','🧋','🥤',
    '🚗','🚕','🚙','🚌','🏎️','🚓','🚑','🚒','🚲','✈️',
    '🚀','🚁','🚂','🚆','🚢','🏠','🏡','🏢','🏖️','🏕️',
    '🌸','💐','🌹','🌺','🌻','🌷','🌱','🌲','🌳','🌴',
    '🌍','🌙','🌞','☀️','🌧️','⛈️','❄️','🌈','⚡','🔥',
    '⚽','🏀','🏈','⚾','🎾','🏐','🎱','🏓','🏸','🥊',
    '🎮','🎯','🎲','🎨','🎤','🎧','🎼',
    '🎉','🎊','🎈','🎁','🏆','🥇','🥈','🥉','⭐','🌟',
    '📱','💻','⌚','📷','💡','📚','📖','📝','✏️','📌',
    '💯','💥','💫','💦','💨','💤','🔴','🟠','🟡','🟢',
    '🔵','🟣','⭐','✅','❌','💬','💭','🔒','🔑'
];

function insertEmoji(emoji) {
    const input = $('message');

    const start = input.selectionStart ?? input.value.length;
    const end = input.selectionEnd ?? input.value.length;

    input.value =
        input.value.slice(0, start) +
        emoji +
        input.value.slice(end);

    const position = start + emoji.length;

    input.focus();
    input.setSelectionRange(position, position);

    if (emojiPicker) {
        emojiPicker.classList.remove('show');
    }
}

function createEmojiPicker() {
    if (emojiPicker) return emojiPicker;

    emojiPicker = el('div', 'emoji-picker');

    emojiList.forEach(emoji => {
        const button = el('button', 'emoji-option', emoji);

        button.type = 'button';

        button.onclick = e => {
            e.stopPropagation();
            insertEmoji(emoji);
        };

        emojiPicker.append(button);
    });

    $('composer').append(emojiPicker);

    return emojiPicker;
}

$('emoji').onclick = e => {
    e.stopPropagation();

    const picker = createEmojiPicker();

    picker.classList.toggle('show');
};

document.addEventListener('click', e => {
    if (
        emojiPicker &&
        !emojiPicker.contains(e.target) &&
        e.target !== $('emoji')
    ) {
        emojiPicker.classList.remove('show');
    }
});

/* =========================================================
   LOGOUT
========================================================= */

$('logout').onclick = async () => {
    try {
        await api('/logout', {
            method: 'POST'
        });

        reset();

        await refreshCsrf();

    } catch (error) {
        console.error('Logout failed:', error);

        $('auth-error').textContent = error.message;
    }
};

/* =========================================================
   NAVIGATION
========================================================= */

$('back').onclick = () => {
    $('app').classList.remove('chat-open');
};

$('start-chat').onclick =
$('new-chat').onclick = () => {
    $('search').focus();
};

/* =========================================================
   INITIALIZE APPLICATION
========================================================= */

(async () => {
    try {
        await enter();

    } catch (error) {
        console.error('Application initialization failed:', error);

        $('auth').hidden = false;
        $('app').hidden = true;

        $('auth-error').textContent =
            'Cannot connect to the server. Please check that your Spring Boot server is running on port 8080.';
    }
})();