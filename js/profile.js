
import {
  auth,
  db,
  doc,
  getDoc,
  getDocs,
  setDoc,
  updateDoc,
  deleteDoc,
  collection,
  increment,
  serverTimestamp,
  onAuthStateChanged,
  updateProfile
} from "./firebase-config.js";

import { showToast } from "./sidebar.js";

// ── State ────────────────────────────────────────────────────
const urlParams   = new URLSearchParams(window.location.search);
const targetUid   = urlParams.get("uid") || urlParams.get("id");

let currentUser   = null;
let profileUser   = null;
let profileUidRef = null;  // UID currently being viewed
let isOwnProfile  = false;
let isFollowing   = false;

// ── DOM ─────────────────────────────────────────────────────
const profileName = document.getElementById("profile-name");
const profileBio = document.getElementById("profile-bio");
const expValue = document.getElementById("exp-value");
const profileAvatar = document.getElementById("profile-avatar");
const profileAvatarPlaceholder= document.getElementById("profile-avatar-placeholder");
const profileActions = document.getElementById("profile-actions");

const statStories = document.getElementById("stat-stories");
const statFollows = document.getElementById("stat-follows");
const statFollowing = document.getElementById("stat-following");

const profileTabStories = document.getElementById("tab-stories");
const profileTabSettings = document.getElementById("tab-settings");
const tabContentStories = document.getElementById("tab-content-stories");
const tabContentSettings = document.getElementById("tab-content-settings");
const storiesGrid = document.getElementById("profile-stories-grid");

// Settings
const settingsDisplayName = document.getElementById("settings-displayname");
const settingsBio = document.getElementById("settings-bio");
const settingsMuteExp  = document.getElementById("settings-mute-exp");
const settingsMuteNotif = document.getElementById("settings-mute-notif");
const btnSaveSettings = document.getElementById("btn-save-settings");

// Follows Modal
const followsModalOverlay = document.getElementById("follows-modal-overlay");
const followsModal = document.getElementById("follows-modal");
const followsModalBody = document.getElementById("follows-modal-body");
const followsModalClose = document.getElementById("follows-modal-close");
const fmTabFollowers = document.getElementById("fmtab-followers");
const fmTabFollowing = document.getElementById("fmtab-following");

let activeFollowModalType = "followers"; // "followers" | "following"

// ── Init ──────────────────
document.addEventListener("DOMContentLoaded", () => {
  initTabs();
  initFollowsModal();

  onAuthStateChanged(auth, async (user) => {
    currentUser = user;

    let uid = targetUid;
    if (!uid) {
      if (user) {
        uid = user.uid;
      } else {
        showToast("Please sign in to view your profile.", "info");
        setTimeout(() => { window.location.href = "auth.html"; }, 1200);
        return;
      }
    }

    profileUidRef = uid;
    isOwnProfile  = (user && user.uid === uid);

    // Show/hide own-only elements
    document.querySelectorAll(".own-only").forEach(el => {
      el.style.display = isOwnProfile ? "block" : "none";
    });

    if (isOwnProfile) {
      settingsDisplayName.value = user.displayName || "";
      const saved = JSON.parse(localStorage.getItem("novela_settings") || "{}");
      if (settingsMuteExp)    settingsMuteExp.checked    = saved.muteExpNotifications === true;
      if (settingsMuteNotif)  settingsMuteNotif.checked  = saved.muteAllNotifications === true;
    }

    // Make followers/following stat clickable ONLY for own profile
    const followersBtn = document.getElementById("stat-followers-btn");
    const followingBtn = document.getElementById("stat-following-btn");

    if (isOwnProfile) {
      if (followersBtn) {
        followersBtn.style.cursor = "pointer";
        followersBtn.onclick = () => openFollowsModal("followers");
      }
      if (followingBtn) {
        followingBtn.style.cursor = "pointer";
        followingBtn.onclick = () => openFollowsModal("following");
      }
    } else {
      if (followersBtn) followersBtn.style.cursor = "default";
      if (followingBtn) followingBtn.style.cursor = "default";
    }

    await loadUserProfile(uid);
    await loadStories(uid);
  });
});

// ── Tabs ────────────────────────────────────────────────────
function initTabs() {
  const tabs = [
    { btn: profileTabStories,  content: tabContentStories },
    { btn: profileTabSettings, content: tabContentSettings },
  ];

  tabs.forEach(tab => {
    if (!tab.btn) return;
    tab.btn.addEventListener("click", () => {
      tabs.forEach(t => {
        if (t.btn)     t.btn.classList.remove("active");
        if (t.content) t.content.classList.remove("active");
      });
      tab.btn.classList.add("active");
      if (tab.content) tab.content.classList.add("active");

      if (tab.btn === profileTabSettings && isOwnProfile && profileUser) {
        settingsBio.value = profileUser.bio || "";
      }
    });
  });

  const urlTab = urlParams.get("tab");
  if (urlTab === "settings" && profileTabSettings) {
    setTimeout(() => profileTabSettings.click(), 300);
  }
}

// ── Follows Modal ───────────────────────────────────────────
function initFollowsModal() {
  // Close button
  if (followsModalClose) {
    followsModalClose.addEventListener("click", closeFollowsModal);
  }
  // Click outside modal to close
  if (followsModalOverlay) {
    followsModalOverlay.addEventListener("click", (e) => {
      if (e.target === followsModalOverlay) closeFollowsModal();
    });
  }
  // Escape key
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape") closeFollowsModal();
  });

  // Sub-tabs inside modal
  if (fmTabFollowers) {
    fmTabFollowers.addEventListener("click", () => switchFollowModalTab("followers"));
  }
  if (fmTabFollowing) {
    fmTabFollowing.addEventListener("click", () => switchFollowModalTab("following"));
  }
}

function openFollowsModal(type = "followers") {
  activeFollowModalType = type;
  if (!followsModalOverlay || !followsModal) return;

  // Reset tabs
  if (fmTabFollowers) fmTabFollowers.classList.toggle("active", type === "followers");
  if (fmTabFollowing) fmTabFollowing.classList.toggle("active", type === "following");

  followsModalOverlay.classList.add("active");
  followsModal.classList.add("active");
  document.body.style.overflow = "hidden";

  loadFollowsList(profileUidRef, type);
}

function closeFollowsModal() {
  if (!followsModalOverlay) return;
  followsModalOverlay.classList.remove("active");
  followsModal.classList.remove("active");
  document.body.style.overflow = "";
}

function switchFollowModalTab(type) {
  activeFollowModalType = type;
  if (fmTabFollowers) fmTabFollowers.classList.toggle("active", type === "followers");
  if (fmTabFollowing) fmTabFollowing.classList.toggle("active", type === "following");
  loadFollowsList(profileUidRef, type);
}

async function loadFollowsList(uid, type) {
  if (!followsModalBody) return;
  followsModalBody.innerHTML = `<div class="dots-loader"><span></span><span></span><span></span></div>`;

  try {
    const snap = await getDocs(collection(db, "users", uid, type));

    if (snap.empty) {
      const label = type === "followers" ? "followers" : "following";
      followsModalBody.innerHTML = `<div class="fm-empty">No ${label} yet.</div>`;
      return;
    }

    followsModalBody.innerHTML = "";

    // Fetch all user docs in parallel for fresh data
    const items = await Promise.all(snap.docs.map(async d => {
      const info = d.data();
      try {
        const uSnap = await getDoc(doc(db, "users", info.uid));
        return uSnap.exists() ? uSnap.data() : info;
      } catch { return info; }
    }));

    items.forEach(u => {
      const char = (u.displayName || "?")[0].toUpperCase();
      const avatarHTML = (u.avatarUrl && u.avatarUrl !== "img/default-avatar.jpg")
        ? `<img src="${u.avatarUrl}" class="fm-avatar" alt="${u.displayName}" onerror="this.onerror=null;this.src='https://placehold.co/80/1e293b/ffffff?text=${char}'">`
        : `<div class="fm-avatar fm-avatar-char">${char}</div>`;

      const item = document.createElement("a");
      item.href = `profile.html?uid=${u.uid}`;
      item.className = "fm-item";
      item.innerHTML = `
        ${avatarHTML}
        <div class="fm-info">
          <span class="fm-name">${u.displayName || "Unknown"}</span>
          <span class="fm-bio">${u.bio ? u.bio.substring(0, 60) + (u.bio.length > 60 ? "…" : "") : "No bio"}</span>
        </div>
      `;
      followsModalBody.appendChild(item);
    });

  } catch (err) {
    console.error("Error loading follows list:", err);
    followsModalBody.innerHTML = `<div class="fm-empty">Could not load list.</div>`;
  }
}

// ── Load Profile ─────────────────────────────────────────────
async function loadUserProfile(uid) {
  try {
    const snap = await getDoc(doc(db, "users", uid));
    if (!snap.exists()) {
      profileName.textContent = "User Not Found";
      profileBio.textContent  = "The specified user does not exist.";
      return;
    }

    profileUser = snap.data();

    profileName.textContent = profileUser.displayName || "Unknown User";
    profileBio.textContent  = profileUser.bio || "No biography provided.";
    expValue.textContent    = `${profileUser.exp || 0} EXP`;

    if (profileUser.avatarUrl && profileUser.avatarUrl !== "img/default-avatar.jpg") {
      profileAvatar.src = profileUser.avatarUrl;
      profileAvatar.style.display = "block";
      profileAvatarPlaceholder.style.display = "none";
    } else {
      profileAvatar.style.display = "none";
      profileAvatarPlaceholder.style.display = "flex";
      profileAvatarPlaceholder.textContent = (profileUser.displayName || "?")[0].toUpperCase();
    }

    statStories.textContent   = profileUser.storiesCount  || 0;
    statFollows.textContent   = profileUser.followersCount || 0;
    statFollowing.textContent = profileUser.followingCount || 0;

    // EXP row visibility: hide for other profiles
    const expRow = document.getElementById("profile-exp-row");
    if (expRow) expRow.style.display = isOwnProfile ? "flex" : "none";

    renderProfileActions(uid);

  } catch (err) {
    console.error("Error loading user profile:", err);
    showToast("Failed to load user profile.", "error");
  }
}

// ── Profile Actions (Follow / Edit) ─────────────────────────
async function renderProfileActions(uid) {
  profileActions.innerHTML = "";

  if (isOwnProfile) {
    const editBtn = document.createElement("button");
    editBtn.className = "btn btn-secondary";
    editBtn.innerHTML = `<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2"><path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/><path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"/></svg> Edit Profile`;
    editBtn.onclick = () => profileTabSettings && profileTabSettings.click();
    profileActions.appendChild(editBtn);

    if (profileUser?.role === "admin") {
      const adminBtn = document.createElement("a");
      adminBtn.href = "admin.html";
      adminBtn.className = "btn btn-primary";
      adminBtn.innerHTML = `<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="3" width="7" height="9"/><rect x="14" y="3" width="7" height="5"/><rect x="14" y="12" width="7" height="9"/><rect x="3" y="16" width="7" height="5"/></svg> Admin Panel`;
      profileActions.appendChild(adminBtn);
    }
    return;
  }

  // Visitor — follow/unfollow
  if (!currentUser) {
    const btn = document.createElement("button");
    btn.className = "btn btn-primary";
    btn.textContent = "Follow";
    btn.onclick = () => showToast("Sign in to follow this author.", "info");
    profileActions.appendChild(btn);

    const msgBtn = document.createElement("button");
    msgBtn.className = "btn btn-secondary btn-icon-only";
    msgBtn.innerHTML = `<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/></svg>`;
    msgBtn.title = "Message Author";
    msgBtn.onclick = () => showToast("Sign in to message this author.", "info");
    profileActions.appendChild(msgBtn);
    return;
  }

  try {
    const followSnap = await getDoc(doc(db, "users", currentUser.uid, "following", uid));
    isFollowing = followSnap.exists();
    const btn = buildFollowButton(uid);
    profileActions.appendChild(btn);

    const msgBtn = document.createElement("button");
    msgBtn.className = "btn btn-secondary btn-icon-only";
    msgBtn.innerHTML = `<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/></svg>`;
    msgBtn.title = "Message Author";
    msgBtn.onclick = () => {
      window.location.href = `chat.html?to=${uid}`;
    };
    profileActions.appendChild(msgBtn);
  } catch (err) {
    console.error("Error checking follow state:", err);
  }
}

function buildFollowButton(targetUid) {
  const btn = document.createElement("button");
  const refresh = () => {
    btn.className = isFollowing ? "btn btn-secondary" : "btn btn-primary";
    btn.innerHTML  = isFollowing
      ? `<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2"><polyline points="20 6 9 17 4 12"/></svg> Following`
      : `<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2"><path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><line x1="19" y1="8" x2="19" y2="14"/><line x1="22" y1="11" x2="16" y2="11"/></svg> Follow`;
  };
  refresh();

  btn.addEventListener("click", async () => {
    btn.disabled = true;
    try {
      if (isFollowing) {
        // Unfollow
        await deleteDoc(doc(db, "users", currentUser.uid, "following", targetUid));
        await deleteDoc(doc(db, "users", targetUid, "followers", currentUser.uid));
        await updateDoc(doc(db, "users", currentUser.uid), { followingCount: increment(-1) });
        await updateDoc(doc(db, "users", targetUid), { followersCount: increment(-1) });
        isFollowing = false;
        showToast("Unfollowed.", "info");
      } else {
        
        // Follow
        await setDoc(doc(db, "users", currentUser.uid, "following", targetUid), {
          uid: targetUid,
          displayName: profileUser?.displayName || "",
          avatarUrl:   profileUser?.avatarUrl   || "",
          followedAt:  serverTimestamp()
        });
        await setDoc(doc(db, "users", targetUid, "followers", currentUser.uid), {
          uid:         currentUser.uid,
          displayName: currentUser.displayName || "",
          avatarUrl:   currentUser.photoURL    || "",
          followedAt:  serverTimestamp()
        });
        await updateDoc(doc(db, "users", currentUser.uid), { followingCount: increment(1) });
        await updateDoc(doc(db, "users", targetUid), { followersCount: increment(1) });
        isFollowing = true;
        showToast(`Following ${profileUser?.displayName || "this author"}! ✓`, "success");

        // Send notification to target user
        await sendNotification(targetUid, {
          type:     "new_follower",
          fromUid:  currentUser.uid,
          fromName: currentUser.displayName || "Someone",
          fromAvatar: currentUser.photoURL || "img/default-avatar.jpg",
          link: `profile.html?uid=${currentUser.uid}`,
          message:  `<strong>${currentUser.displayName || "Someone"}</strong> started following you.`,
          createdAt: serverTimestamp()
        });
      }

      // Update counts in UI
      const updSnap = await getDoc(doc(db, "users", targetUid));
      if (updSnap.exists()) statFollows.textContent = updSnap.data().followersCount || 0;
      const mySnap = await getDoc(doc(db, "users", currentUser.uid));
      if (mySnap.exists()) statFollowing.textContent = mySnap.data().followingCount || 0;

      refresh();
    } catch (e) {
      console.error("Follow toggle error:", e);
      showToast("Error processing follow.", "error");
    } finally {
      btn.disabled = false;
    }
  });

  return btn;
}

// ── Stories Tab ──────────────────────────────────────────────
async function loadStories(uid) {
  storiesGrid.innerHTML = `<div class="dots-loader"><span></span><span></span><span></span></div>`;

  try {
    const { getDocs, collection, query, where } = await import("./firebase-config.js");
    const snap = await getDocs(
      (await import("./firebase-config.js")).query(
        collection(db, "stories"),
        where("authorId", "==", uid)
      )
    );

    let stories = snap.docs.map(d => d.data());
    stories.sort((a, b) => {
      const ta = a.updatedAt?.toMillis?.() ?? 0;
      const tb = b.updatedAt?.toMillis?.() ?? 0;
      return tb - ta;
    });
    if (!isOwnProfile) stories = stories.filter(s => s.visibility === "public");

    storiesGrid.innerHTML = "";

    if (stories.length === 0) {
      storiesGrid.innerHTML = `
        <div class="profile-empty" style="grid-column:1/-1;">
          <svg viewBox="0 0 24 24"><path d="M4 19.5v-15A2.5 2.5 0 0 1 6.5 2H20v20H6.5a2.5 2.5 0 0 1-2-2.5z"/></svg>
          <p>No stories yet.</p>
        </div>`;
      return;
    }

    stories.forEach(story => {
      const isComplete = story.status === "completed";
      const isDraft    = story.visibility !== "public";
      const badge      = isDraft ? "Draft" : (isComplete ? "Completed" : "Ongoing");
      const badgeClass = isDraft ? "" : (isComplete ? "completed" : "");
      const cover      = story.coverImageUrl || "https://placehold.co/200x300/1e293b/ffffff?text=Novela";

      const card = document.createElement("a");
      card.href = `story.html?id=${story.storyId}`;
      card.className = "profile-story-card";
      card.innerHTML = `
        <img src="${cover}" class="psc-cover" alt="${story.title}" onerror="this.onerror=null;this.src='https://placehold.co/200x300/1e293b/ffffff?text=Novela'">
        <div class="psc-info">
          <h3 class="psc-title" title="${story.title}">${story.title}</h3>
          <span class="psc-badge ${badgeClass}">${badge}</span>
        </div>`;
      storiesGrid.appendChild(card);
    });

  } catch (err) {
    console.error("Error loading stories:", err);
    storiesGrid.innerHTML = `<div class="profile-empty" style="grid-column:1/-1;"><p>Error loading stories.</p></div>`;
  }
}

// ── Settings Save ────────────────────────────────────────────
if (btnSaveSettings) {
  btnSaveSettings.addEventListener("click", async () => {
    if (!isOwnProfile || !currentUser) return;

    const newName    = settingsDisplayName?.value.trim() || "";
    const newBio     = settingsBio?.value.trim()         || "";
    const muteExp    = settingsMuteExp?.checked    ?? false;
    const muteNotif  = settingsMuteNotif?.checked  ?? false;

    if (!newName) { showToast("Display name cannot be empty.", "warning"); return; }

    btnSaveSettings.disabled = true;
    btnSaveSettings.innerHTML = `<div class="dots-loader" style="padding:0"><span></span><span></span><span></span></div>`;

    try {
      await updateProfile(currentUser, { displayName: newName });
      await updateDoc(doc(db, "users", currentUser.uid), {
        displayName: newName,
        bio:         newBio,
        updatedAt:   serverTimestamp()
      });

      const saved = JSON.parse(localStorage.getItem("novela_settings") || "{}");
      saved.muteExpNotifications  = muteExp;
      saved.muteAllNotifications  = muteNotif;
      localStorage.setItem("novela_settings", JSON.stringify(saved));

      showToast("Profile updated! ✓", "success");
      await loadUserProfile(currentUser.uid);
    } catch (err) {
      console.error("Save settings error:", err);
      showToast("Could not save settings.", "error");
    } finally {
      btnSaveSettings.disabled  = false;
      btnSaveSettings.textContent = "Save Settings";
    }
  });
}

// ── Send Notification Helper ─────────────────────────────────
async function sendNotification(targetUid, data) {
  try {
    // Check if target user has muted notifications
    const targetSnap = await getDoc(doc(db, "users", targetUid));
    if (targetSnap.exists()) {
      const saved = targetSnap.data().notifSettings || {};
      if (saved.muteAll) return; // user muted everything
    }

    const { addDoc, collection: col } = await import("./firebase-config.js");
    await addDoc(col(db, "notifications"), {
      ...data,
      toUid:    targetUid,
      read:     false,
      createdAt: serverTimestamp()
    });
  } catch (err) {
    console.warn("Could not send notification:", err);
  }
}
