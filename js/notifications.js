import {
  auth,
  db,
  collection,
  doc,
  getDoc,
  getDocs,
  updateDoc,
  deleteDoc,
  query,
  where,
  orderBy,
  limit,
  onSnapshot,
  serverTimestamp,
  onAuthStateChanged
} from "./firebase-config.js";

import { showToast } from "./sidebar.js";

// ── State ───
let currentUser    = null;
let allNotifs      = [];
let activeFilter   = "all";
let unsubscribe    = null;

// ── DOM ─────────────────────────────────────────────────────
const notifList = document.getElementById("notif-list");
const notifEmpty = document.getElementById("notif-empty");
const notifUnreadCount = document.getElementById("notif-unread-count");
const btnMarkAllRead = document.getElementById("btn-mark-all-read");
const btnClearAll = document.getElementById("btn-clear-all");
const filterTabs  = document.querySelectorAll(".notif-filter-tab");

// ── Init ───────────
document.addEventListener("DOMContentLoaded", () => {
  onAuthStateChanged(auth, (user) => {
    currentUser = user;
    if (!user) {
      showToast("Sign in to view notifications.", "info");
      setTimeout(() => { window.location.href = "auth.html"; }, 1200);
      return;
    }
    setupFilterTabs();
    listenNotifications();
    setupActions();
  });
});

// ── Filter Tabs ─────────────────────────────────────────────
function setupFilterTabs() {
  filterTabs.forEach(tab => {
    tab.addEventListener("click", () => {
      filterTabs.forEach(t => t.classList.remove("active"));
      tab.classList.add("active");
      activeFilter = tab.dataset.type;
      renderNotifs();
    });
  });
}

// ── Real-time listener ───────────────
function listenNotifications() {
  if (unsubscribe) unsubscribe();

  const q = query(
    collection(db, "notifications"),
    where("toUid", "==", currentUser.uid)
  );

  unsubscribe = onSnapshot(q, (snap) => {
    allNotifs = snap.docs.map(d => ({ id: d.id, ...d.data() }));
    
    // Client-side sort by createdAt desc to avoid composite index error
    allNotifs.sort((a, b) => {
      const tA = a.createdAt ? (a.createdAt.toMillis ? a.createdAt.toMillis() : new Date(a.createdAt).getTime()) : 0;
      const tB = b.createdAt ? (b.createdAt.toMillis ? b.createdAt.toMillis() : new Date(b.createdAt).getTime()) : 0;
      return tB - tA;
    });

    // Limit to 60 items
    if (allNotifs.length > 60) {
      allNotifs = allNotifs.slice(0, 60);
    }

    updateUnreadBadge();
    renderNotifs();
  }, (err) => {
    console.error("Notifications listener error:", err);
    notifList.innerHTML = `<div style="text-align:center;padding:40px;color:var(--muted-text-color);">Could not load notifications.</div>`;
  });
}

// ── Render ────────────────────
function renderNotifs() {
  notifList.innerHTML = "";

  let filtered = allNotifs;
  if (activeFilter !== "all") {
    filtered = allNotifs.filter(n => n.type === activeFilter);
  }

  if (filtered.length === 0) {
    notifList.style.display = "none";
    notifEmpty.style.display = "flex";
    return;
  }

  notifList.style.display = "flex";
  notifEmpty.style.display = "none";

  filtered.forEach(n => {
    const card = buildNotifCard(n);
    notifList.appendChild(card);
  });
}

function buildNotifCard(notif) {
  const isUnread = notif.read === false;
  const timeStr  = notif.createdAt ? timeAgo(notif.createdAt) : "";

  // Icon / avatar area
  let iconHTML = "";
  if (notif.type === "new_follower" && notif.fromAvatar) {
    iconHTML = `<div class="notif-icon">
      <img src="${notif.fromAvatar}" alt="" onerror="this.style.display='none'; if(this.nextElementSibling) this.nextElementSibling.style.display='flex';">
      <div class="notif-icon-inner follower" style="display: none;">
        <svg viewBox="0 0 24 24"><path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><line x1="19" y1="8" x2="19" y2="14"/><line x1="22" y1="11" x2="16" y2="11"/></svg>
      </div>
    </div>`;
  } else if (notif.type === "new_follower") {
    iconHTML = `<div class="notif-icon"><div class="notif-icon-inner follower"><svg viewBox="0 0 24 24"><path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><line x1="19" y1="8" x2="19" y2="14"/><line x1="22" y1="11" x2="16" y2="11"/></svg></div></div>`;
  } else if (notif.type === "new_chapter") {
    iconHTML = `<div class="notif-icon"><div class="notif-icon-inner chapter"><svg viewBox="0 0 24 24"><path d="M4 19.5v-15A2.5 2.5 0 0 1 6.5 2H20v20H6.5a2.5 2.5 0 0 1-2-2.5z"/><path d="M8 7h8M8 11h8"/></svg></div></div>`;
  } else if (notif.type === "new_comment") {
    iconHTML = `<div class="notif-icon"><div class="notif-icon-inner comment"><svg viewBox="0 0 24 24"><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/></svg></div></div>`;
  } else {
    iconHTML = `<div class="notif-icon"><div class="notif-icon-inner chapter"><svg viewBox="0 0 24 24"><path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9"/></svg></div></div>`;
  }

  // Cover thumbnail (for chapter/comment notifs)
  let coverHTML = "";
  if (notif.coverUrl) {
    coverHTML = `<img src="${notif.coverUrl}" class="notif-cover" alt="" onerror="this.style.display='none'">`;
  }

  const card = document.createElement("div");
  card.className = `notif-card${isUnread ? " unread" : ""}`;
  card.setAttribute("data-id", notif.id);
  card.innerHTML = `
    ${iconHTML}
    <div class="notif-body">
      <div class="notif-message">${(notif.message || "You have a notification.")}</div>
      <div class="notif-time">${timeStr}</div>
    </div>
    ${coverHTML}
    ${isUnread ? '<div class="notif-unread-dot"></div>' : ""}
  `;

  // Click -> navigate + mark read
  card.addEventListener("click", async () => {
    if (isUnread) {
      try {
        await updateDoc(doc(db, "notifications", notif.id), { read: true });
      } catch {}
    }
    if (notif.link) {
      window.location.href = notif.link;
    }
  });

  return card;
}

// ── Actions ─────────────────────────────────────────────────
function setupActions() {
  if (btnMarkAllRead) {
    btnMarkAllRead.addEventListener("click", async () => {
      const unread = allNotifs.filter(n => n.read === false);
      if (unread.length === 0) {
        showToast("No unread notifications.", "info"); return;
      }
      try {
        await Promise.all(unread.map(n =>
          updateDoc(doc(db, "notifications", n.id), { read: true })
        ));
        showToast("All marked as read ✓", "success");
      } catch { showToast("Error marking read.", "error"); }
    });
  }

  if (btnClearAll) {
    btnClearAll.addEventListener("click", async () => {
      if (allNotifs.length === 0) {
        showToast("No notifications to clear.", "info"); return;
      }
      if (!confirm("Delete all notifications? This cannot be undone.")) return;
      try {
        await Promise.all(allNotifs.map(n =>
          deleteDoc(doc(db, "notifications", n.id))
        ));
        showToast("All notifications cleared.", "success");
      } catch { showToast("Error clearing notifications.", "error"); }
    });
  }
}

// ── Unread badge ─────────────────────────────────────────────
function updateUnreadBadge() {
  const count = allNotifs.filter(n => n.read === false).length;
  if (notifUnreadCount) {
    if (count > 0) {
      notifUnreadCount.textContent = count > 99 ? "99+" : count;
      notifUnreadCount.style.display = "inline-block";
    } else {
      notifUnreadCount.style.display = "none";
    }
  }
}

// ── Helpers ──────────────────────────────────────────────────
function timeAgo(ts) {
  if (!ts) return "";
  const now = Date.now();
  const t   = ts.toMillis ? ts.toMillis() : new Date(ts).getTime();
  const diff = Math.floor((now - t) / 1000);
  if (diff < 60)   return "just now";
  if (diff < 3600) return `${Math.floor(diff / 60)}m ago`;
  if (diff < 86400) return `${Math.floor(diff / 3600)}h ago`;
  return `${Math.floor(diff / 86400)}d ago`;
}

function escapeHtml(str) {
  return String(str)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}
