// js/chat.js
// Standard Real-time Chat Controller for Novela

import {
  auth,
  db,
  doc,
  getDoc,
  getDocs,
  setDoc,
  addDoc,
  updateDoc,
  collection,
  query,
  where,
  orderBy,
  onSnapshot,
  serverTimestamp,
  onAuthStateChanged
} from "./firebase-config.js";

import { showToast } from "./sidebar.js";

// ── State ────────────────────────────────────────────────────
let currentUser = null;
let activeThreadId = null;
let activePartnerUid = null;
let activePartnerProfile = null;
let unsubscribeThreads = null;
let unsubscribeMessages = null;

// User profile cache to minimize reads
const profileCache = new Map();

// URL Query Check
const urlParams = new URLSearchParams(window.location.search);
const startChatWithUid = urlParams.get("to");

// DOM Elements
const chatList = document.getElementById("chat-list");
const chatViewportEmpty = document.getElementById("chat-viewport-empty");
const chatViewportContent = document.getElementById("chat-viewport-content");
const partnerAvatar = document.getElementById("partner-avatar");
const partnerAvatarPlaceholder = document.getElementById("partner-avatar-placeholder");
const partnerName = document.getElementById("partner-name");
const partnerProfileLink = document.getElementById("partner-profile-link");
const chatMessagesContainer = document.getElementById("chat-messages-container");
const messageInput = document.getElementById("chat-message-input");
const btnSendMessage = document.getElementById("btn-send-message");

// ── Init ──────────────────
document.addEventListener("DOMContentLoaded", () => {
  onAuthStateChanged(auth, async (user) => {
    if (!user) {
      showToast("Sign in to view messages.", "info");
      setTimeout(() => { window.location.href = "auth.html"; }, 1200);
      return;
    }
    currentUser = user;
    
    // Wire send action events
    setupSendActions();

    // Start listening to all threads
    listenChatThreads();

    // If '?to=UID' parameter is set, prepare/start that conversation immediately
    if (startChatWithUid) {
      if (startChatWithUid === currentUser.uid) {
        showToast("You cannot message yourself.", "warning");
        return;
      }
      await initiateChatWith(startChatWithUid);
    }
  });
});

// ── Initiate Chat With Specific User ─────────────────────────
async function initiateChatWith(partnerUid) {
  try {
    // 1. Fetch partner details
    const partnerDoc = await getUserProfile(partnerUid);
    if (!partnerDoc) {
      showToast("User not found.", "error");
      return;
    }

    // 2. Generate thread ID
    const threadId = [currentUser.uid, partnerUid].sort().join("_");
    
    // 3. Create thread in database if it doesn't exist
    const threadRef = doc(db, "chatThreads", threadId);
    const threadSnap = await getDoc(threadRef);
    
    if (!threadSnap.exists()) {
      await setDoc(threadRef, {
        users: [currentUser.uid, partnerUid],
        lastMessage: "Conversation started.",
        lastMessageAt: serverTimestamp(),
        lastMessageSender: currentUser.uid
      });
    }

    // 4. Open thread
    selectThread(threadId, partnerUid);

  } catch (err) {
    console.error("Error initiating chat:", err);
    showToast("Failed to start chat.", "error");
  }
}

// ── Listen to Chat Threads (Left Sidebar) ─────────────────────
function listenChatThreads() {
  if (unsubscribeThreads) unsubscribeThreads();

  const q = query(
    collection(db, "chatThreads"),
    where("users", "array-contains", currentUser.uid)
  );

  chatList.innerHTML = `<div class="dots-loader"><span></span><span></span><span></span></div>`;

  unsubscribeThreads = onSnapshot(q, async (snap) => {
    if (snap.empty) {
      chatList.innerHTML = `<div class="fm-empty" style="padding:40px 10px; text-align:center; color:var(--muted-text-color); font-size:13px;">No messages yet.</div>`;
      return;
    }

    // Process all thread docs
    const threads = snap.docs.map(d => ({ id: d.id, ...d.data() }));

    // Client-side sort by lastMessageAt desc to prevent composite index requirement
    threads.sort((a, b) => {
      const tA = a.lastMessageAt ? (a.lastMessageAt.toMillis ? a.lastMessageAt.toMillis() : new Date(a.lastMessageAt).getTime()) : 0;
      const tB = b.lastMessageAt ? (b.lastMessageAt.toMillis ? b.lastMessageAt.toMillis() : new Date(b.lastMessageAt).getTime()) : 0;
      return tB - tA;
    });

    chatList.innerHTML = "";

    for (const thread of threads) {
      const partnerUid = thread.users.find(uid => uid !== currentUser.uid);
      if (!partnerUid) continue;

      // Fetch or cache partner profile
      const partnerProfile = await getUserProfile(partnerUid);
      if (!partnerProfile) continue;

      const card = buildThreadCard(thread, partnerUid, partnerProfile);
      chatList.appendChild(card);
    }
  }, (err) => {
    console.error("Error loading chat threads:", err);
    chatList.innerHTML = `<div class="fm-empty">Could not load chats.</div>`;
  });
}

// ── Build Chat Thread Item Card ────────────────────────────────
function buildThreadCard(thread, partnerUid, partnerProfile) {
  const isActive = activeThreadId === thread.id;
  const isSentByMe = thread.lastMessageSender === currentUser.uid;
  const timeStr = thread.lastMessageAt ? timeAgo(thread.lastMessageAt) : "";

  const char = (partnerProfile.displayName || "?")[0].toUpperCase();
  const avatarHTML = (partnerProfile.avatarUrl && partnerProfile.avatarUrl !== "img/default-avatar.jpg")
    ? `<img src="${partnerProfile.avatarUrl}" class="thread-avatar" alt="${partnerProfile.displayName}" onerror="this.onerror=null;this.parentElement.innerHTML='<div class=\\'thread-avatar-placeholder\\'>${char}</div>'">`
    : `<div class="thread-avatar-placeholder">${char}</div>`;

  const item = document.createElement("div");
  item.className = `chat-thread-item${isActive ? " active" : ""}`;
  item.innerHTML = `
    <div class="thread-avatar-wrap">
      ${avatarHTML}
    </div>
    <div class="thread-info">
      <div class="thread-header">
        <span class="thread-name">${partnerProfile.displayName || "Unknown User"}</span>
        <span class="thread-time">${timeStr}</span>
      </div>
      <div class="thread-last-msg">${isSentByMe ? "You: " : ""}${escapeHtml(thread.lastMessage || "")}</div>
    </div>
  `;

  item.addEventListener("click", () => {
    selectThread(thread.id, partnerUid);
  });

  return item;
}

// ── Select and Open Active Conversation ───────────────────────
async function selectThread(threadId, partnerUid) {
  activeThreadId = threadId;
  activePartnerUid = partnerUid;
  
  // Highlight active item in sidebar
  const items = chatList.querySelectorAll(".chat-thread-item");
  const threads = Array.from(chatList.childNodes);
  // Re-run listener rendering will highlight it, but let's highlight immediately for responsive feedback
  items.forEach(el => el.classList.remove("active"));
  
  // Update viewports
  chatViewportEmpty.style.display = "none";
  chatViewportContent.style.display = "flex";

  // Load partner details
  const partnerProfile = await getUserProfile(partnerUid);
  activePartnerProfile = partnerProfile;

  if (partnerProfile) {
    partnerName.textContent = partnerProfile.displayName || "Unknown User";
    partnerProfileLink.href = `profile.html?uid=${partnerUid}`;

    const char = (partnerProfile.displayName || "?")[0].toUpperCase();
    if (partnerProfile.avatarUrl && partnerProfile.avatarUrl !== "img/default-avatar.jpg") {
      partnerAvatar.src = partnerProfile.avatarUrl;
      partnerAvatar.style.display = "block";
      partnerAvatarPlaceholder.style.display = "none";
    } else {
      partnerAvatar.style.display = "none";
      partnerAvatarPlaceholder.style.display = "flex";
      partnerAvatarPlaceholder.textContent = char;
    }
  }

  // Listen to messages
  listenMessages(threadId);

  // Scroll to bottom
  setTimeout(() => {
    chatMessagesContainer.scrollTop = chatMessagesContainer.scrollHeight;
  }, 100);
}

// ── Listen to Messages in Active Thread ───────────────────────
function listenMessages(threadId) {
  if (unsubscribeMessages) unsubscribeMessages();

  const q = query(
    collection(db, "chatThreads", threadId, "messages"),
    orderBy("createdAt", "asc")
  );

  chatMessagesContainer.innerHTML = `<div class="dots-loader" style="align-self:center;margin:auto;"><span></span><span></span><span></span></div>`;

  unsubscribeMessages = onSnapshot(q, (snap) => {
    chatMessagesContainer.innerHTML = "";
    
    if (snap.empty) {
      chatMessagesContainer.innerHTML = `<div style="text-align:center;padding:40px;color:var(--muted-text-color);font-size:13px;margin:auto;">Send a message to start the conversation!</div>`;
      return;
    }

    snap.forEach((docSnap) => {
      const msg = docSnap.data();
      const bubble = buildMessageBubble(msg);
      chatMessagesContainer.appendChild(bubble);
    });

    // Auto scroll to bottom
    chatMessagesContainer.scrollTop = chatMessagesContainer.scrollHeight;
  }, (err) => {
    console.error("Error listening to messages:", err);
    chatMessagesContainer.innerHTML = `<div style="text-align:center;padding:40px;color:var(--muted-text-color);">Could not load messages.</div>`;
  });
}

// ── Build Message Bubble HTML ─────────────────────────────────
function buildMessageBubble(msg) {
  const isMe = msg.senderId === currentUser.uid;
  const timeStr = msg.createdAt ? formatTime(msg.createdAt) : "";

  const bubble = document.createElement("div");
  bubble.className = `message-bubble ${isMe ? "sent" : "received"}`;
  bubble.innerHTML = `
    <div class="message-content">${escapeHtml(msg.text || "")}</div>
    <span class="message-time">${timeStr}</span>
  `;
  return bubble;
}

// ── Setup Send Message Handlers ────────────────────────────────
function setupSendActions() {
  btnSendMessage.addEventListener("click", sendMessage);
  messageInput.addEventListener("keydown", (e) => {
    if (e.key === "Enter") {
      sendMessage();
    }
  });
}

// ── Action: Send Message ─────────────────────────────────────
async function sendMessage() {
  const text = messageInput.value.trim();
  if (!text || !activeThreadId || !currentUser) return;

  messageInput.value = "";
  messageInput.focus();

  try {
    const threadId = activeThreadId;
    const partnerUid = activePartnerUid;

    // 1. Add message doc to subcollection
    const msgData = {
      senderId: currentUser.uid,
      receiverId: partnerUid,
      text: text,
      createdAt: serverTimestamp()
    };
    await addDoc(collection(db, "chatThreads", threadId, "messages"), msgData);

    // 2. Update thread document info (last message)
    await updateDoc(doc(db, "chatThreads", threadId), {
      lastMessage: text,
      lastMessageAt: serverTimestamp(),
      lastMessageSender: currentUser.uid
    });

  } catch (err) {
    console.error("Error sending message:", err);
    showToast("Failed to send message.", "error");
  }
}

// ── Helper: Get/Cache User Profile ──────────────────────────
async function getUserProfile(uid) {
  if (profileCache.has(uid)) {
    return profileCache.get(uid);
  }

  try {
    const snap = await getDoc(doc(db, "users", uid));
    if (snap.exists()) {
      const data = snap.data();
      profileCache.set(uid, data);
      return data;
    }
  } catch (err) {
    console.warn(`Could not load profile for ${uid}:`, err);
  }
  return null;
}

// ── Helper: Time Ago formatter ───────────────────────────────
function timeAgo(ts) {
  if (!ts) return "";
  const now = Date.now();
  const t = ts.toMillis ? ts.toMillis() : new Date(ts).getTime();
  const diff = Math.floor((now - t) / 1000);
  
  if (diff < 60) return "now";
  if (diff < 3600) return `${Math.floor(diff / 60)}m`;
  if (diff < 86400) return `${Math.floor(diff / 3600)}h`;
  return `${Math.floor(diff / 86400)}d`;
}

// ── Helper: Time Bubble formatter ────────────────────────────
function formatTime(ts) {
  if (!ts) return "";
  const date = ts.toDate ? ts.toDate() : new Date(ts);
  let hrs = date.getHours();
  let mins = date.getMinutes();
  const ampm = hrs >= 12 ? "PM" : "AM";
  hrs = hrs % 12;
  hrs = hrs ? hrs : 12; // hour '0' should be '12'
  mins = mins < 10 ? "0" + mins : mins;
  return `${hrs}:${mins} ${ampm}`;
}

// ── Helper: Escape HTML ──────────────────────────────────────
function escapeHtml(str) {
  return String(str)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}
