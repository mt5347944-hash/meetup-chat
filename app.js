// Firebase Compat — config
const firebaseConfig = {
    apiKey: "AIzaSyA30S-nDnta7PhkqOXov9bsPvrXzs3XbBc",
    authDomain: "meetup-3eb29.firebaseapp.com",
    projectId: "meetup-3eb29",
    storageBucket: "meetup-3eb29.appspot.com",
    messagingSenderId: "499922557217",
    appId: "1:499922557217:web:805a9f47b3d7107bb6c660",
    databaseURL: "https://meetup-3eb29-default-rtdb.firebaseio.com/"
};

firebase.initializeApp(firebaseConfig);
const db = firebase.database();
const auth = firebase.auth();

const loginScreen = document.getElementById("login-screen");
const chatListScreen = document.getElementById("chat-list-screen");
const chatRoomScreen = document.getElementById("chat-room-screen");
const emailInput = document.getElementById("email-input");
const passwordInput = document.getElementById("password-input");
const loginBtn = document.getElementById("login-btn");
const signupBtn = document.getElementById("signup-btn");
const logoutBtn = document.getElementById("logout-btn");
const authError = document.getElementById("auth-error");
const contactsContainer = document.getElementById("contacts-container");
const chatUserName = document.getElementById("chat-user-name");
const chatAvatar = document.getElementById("chat-avatar");
const backBtn = document.getElementById("back-btn");
const voiceCallBtn = document.getElementById("voice-call-btn");
const videoCallBtn = document.getElementById("video-call-btn");
const clearAllBtn = document.getElementById("clear-all-btn");
const messageInput = document.getElementById("message-input");
const sendBtn = document.getElementById("send-btn");
const chatBox = document.getElementById("chat-box");

let currentUser = null;
let selectedContact = null;
let activeChatId = "";
let contactsListenerRef = null;
let messagesListenerRef = null;

function showScreen(screen) {
    loginScreen.classList.add("hidden");
    chatListScreen.classList.add("hidden");
    chatRoomScreen.classList.add("hidden");
    screen.classList.remove("hidden");
}

/** Email prefix (local part) as username. */
function usernameFromEmail(email) {
    return (email || "").split("@")[0] || "user";
}

/** Unique private chat id from two UIDs (sorted). */
function getPrivateChatId(uid1, uid2) {
    return [uid1, uid2].sort().join("_");
}

function formatTime(ts) {
    return new Date(ts || Date.now()).toLocaleTimeString([], {
        hour: "2-digit",
        minute: "2-digit"
    });
}

/** Resolve display username from stored user record (supports legacy displayName). */
function contactUsername(user) {
    if (!user) return "user";
    return user.username || user.displayName || usernameFromEmail(user.email);
}

// Signup: create Auth user + Realtime DB record under users/{uid}
signupBtn.addEventListener("click", async () => {
    authError.innerText = "";
    const email = emailInput.value.trim();
    const pass = passwordInput.value.trim();
    if (!email || !pass) {
        authError.innerText = "Email and password are required.";
        return;
    }

    try {
        const credential = await auth.createUserWithEmailAndPassword(email, pass);
        const user = credential.user;
        const username = usernameFromEmail(email);

        await db.ref(`users/${user.uid}`).set({
            uid: user.uid,
            email,
            username
        });

        alert("Account created. You can sign in now.");
        await auth.signOut();
        showScreen(loginScreen);
    } catch (error) {
        authError.innerText = error.message;
    }
});

loginBtn.addEventListener("click", async () => {
    authError.innerText = "";
    const email = emailInput.value.trim();
    const pass = passwordInput.value.trim();
    try {
        await auth.signInWithEmailAndPassword(email, pass);
    } catch (error) {
        authError.innerText = error.message || "Login failed.";
    }
});

logoutBtn.addEventListener("click", async () => {
    try {
        await auth.signOut();
    } catch (e) {
        console.error(e);
    }
});

auth.onAuthStateChanged(async (user) => {
    cleanupRoomListener();
    cleanupContactsListener();

    if (!user) {
        currentUser = null;
        selectedContact = null;
        activeChatId = "";
        contactsContainer.innerHTML = "";
        chatBox.innerHTML = "";
        showScreen(loginScreen);
        return;
    }

    const profileSnap = await db.ref(`users/${user.uid}`).once("value");
    const profile = profileSnap.val() || {};
    const username =
        profile.username ||
        profile.displayName ||
        usernameFromEmail(user.email || "");

    currentUser = {
        uid: user.uid,
        email: user.email || "",
        username
    };

    // Keep /users in sync (uid, email, username)
    await db.ref(`users/${currentUser.uid}`).update({
        uid: currentUser.uid,
        email: currentUser.email,
        username: currentUser.username
    });

    showScreen(chatListScreen);
    loadContacts();
});

function cleanupContactsListener() {
    if (contactsListenerRef) {
        contactsListenerRef.off();
        contactsListenerRef = null;
    }
}

function cleanupRoomListener() {
    if (messagesListenerRef) {
        messagesListenerRef.off();
        messagesListenerRef = null;
    }
}

function loadContacts() {
    cleanupContactsListener();
    contactsListenerRef = db.ref("users");

    contactsListenerRef.on("value", (snapshot) => {
        contactsContainer.innerHTML = "";
        const users = snapshot.val() || {};
        let count = 0;

        Object.keys(users).forEach((uid) => {
            if (!currentUser || uid === currentUser.uid) return;

            const u = users[uid];
            const name = contactUsername(u);

            const item = document.createElement("div");
            item.className = "chat-list-item";
            item.dataset.uid = uid;
            item.dataset.name = name;

            const initial = name.charAt(0).toUpperCase();
            item.innerHTML = `
                <div class="avatar" aria-hidden="true">${initial}</div>
                <div class="chat-preview">
                    <h3>${escapeHtml(name)}</h3>
                    <p>Tap to chat</p>
                </div>
            `;

            item.addEventListener("click", () => openPrivateChat(uid, name));
            contactsContainer.appendChild(item);
            count += 1;
        });

        if (count === 0) {
            contactsContainer.innerHTML =
                '<div class="empty-state">No contacts yet. Invite others to sign up.</div>';
        }
    });
}

function escapeHtml(text) {
    const div = document.createElement("div");
    div.textContent = text;
    return div.innerHTML;
}

function openPrivateChat(contactUid, contactName) {
    if (!currentUser) return;

    selectedContact = { uid: contactUid, name: contactName };
    activeChatId = getPrivateChatId(currentUser.uid, contactUid);
    chatUserName.innerText = contactName;
    chatAvatar.innerText = contactName.charAt(0).toUpperCase();
    messageInput.value = "";
    showScreen(chatRoomScreen);
    subscribeMessages();
}

function closePrivateChat() {
    cleanupRoomListener();
    selectedContact = null;
    activeChatId = "";
    chatBox.innerHTML = "";
    showScreen(chatListScreen);
}

function subscribeMessages() {
    if (!activeChatId || !currentUser) return;

    cleanupRoomListener();
    messagesListenerRef = db.ref(`chats/${activeChatId}/messages`);

    messagesListenerRef.on("value", (snapshot) => {
        const raw = snapshot.val() || {};
        const messages = Object.values(raw).sort(
            (a, b) => (a.timestamp || 0) - (b.timestamp || 0)
        );

        chatBox.innerHTML = "";
        messages.forEach((msg) => {
            const isMine = msg.senderId === currentUser.uid;
            const msgEl = document.createElement("div");
            msgEl.className = `message ${isMine ? "sent" : "received"}`;

            const sender = document.createElement("span");
            sender.className = "sender-name";
            sender.innerText = msg.senderName || "Unknown";

            const text = document.createElement("p");
            text.className = "message-text";
            text.innerText = msg.text || "";

            const time = document.createElement("span");
            time.className = "time";
            time.innerText = formatTime(msg.timestamp);

            msgEl.appendChild(sender);
            msgEl.appendChild(text);
            msgEl.appendChild(time);
            chatBox.appendChild(msgEl);
        });

        chatBox.scrollTop = chatBox.scrollHeight;
    });
}

async function sendMessage() {
    if (!currentUser || !selectedContact || !activeChatId) return;

    const text = messageInput.value.trim();
    if (!text) return;

    const messagePayload = {
        senderId: currentUser.uid,
        senderName: currentUser.username,
        text,
        timestamp: firebase.database.ServerValue.TIMESTAMP
    };

    const chatRef = db.ref(`chats/${activeChatId}`);

    await chatRef.child("participants").update({
        [currentUser.uid]: true,
        [selectedContact.uid]: true
    });

    await chatRef.child("messages").push(messagePayload);

    await chatRef.child("lastMessage").set({
        text,
        senderName: currentUser.username,
        timestamp: firebase.database.ServerValue.TIMESTAMP
    });

    messageInput.value = "";
}

/** Clear all messages for the currently open private chat (both users lose history here). */
async function clearActiveChatMessages() {
    if (!activeChatId || !currentUser) return;
    const ok = confirm(
        "Delete all messages in this conversation? This cannot be undone."
    );
    if (!ok) return;

    try {
        await db.ref(`chats/${activeChatId}/messages`).remove();
        await db.ref(`chats/${activeChatId}/lastMessage`).remove();
    } catch (e) {
        alert(e.message || "Could not clear messages.");
    }
}

sendBtn.addEventListener("click", sendMessage);
messageInput.addEventListener("keypress", (event) => {
    if (event.key === "Enter") sendMessage();
});
backBtn.addEventListener("click", closePrivateChat);
voiceCallBtn.addEventListener("click", () => alert("Calling..."));
videoCallBtn.addEventListener("click", () => alert("Calling..."));
clearAllBtn.addEventListener("click", clearActiveChatMessages);
