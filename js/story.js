// js/story.js
// Story Detail Page - loads story info, chapters list and comments from Firestore

import {
  auth, db,
  doc, getDoc, getDocs, setDoc, deleteDoc, addDoc, query, orderBy, where, collection,
  serverTimestamp, onAuthStateChanged, updateDoc, increment, runTransaction
} from "./firebase-config.js";

import { showToast } from "./sidebar.js";
import { sendNotification, notifyStoryComment } from "./notificationSender.js";

// ─── State ───────────────────────────────────────────────
const params   = new URLSearchParams(window.location.search);
const storyId  = params.get("id");
let   currentUser = null;
let   storyAuthorId = null;
let   storyAuthorName = "Unknown Author";
let   storyAuthorAvatar = "";
let   isFollowingAuthor = false;


// (auth state handled below in the Rating section)


// ─── Init ─────────────────────────────────────────────────
document.addEventListener("DOMContentLoaded", () => {
  if (!storyId) {
    document.querySelector(".main-content").innerHTML =
      `<div class="glass-card empty-state"><p>Story not found. <a href="index.html">Go home</a></p></div>`;
    return;
  }
  loadStoryDetails();
  loadChapters();
  loadComments();
});

// ─── Helpers ─────────────────────────────────────────────
function timeAgo(timestamp) {
  if (!timestamp) return "—";
  const date = timestamp.toDate ? timestamp.toDate() : new Date(timestamp);
  const s = Math.floor((Date.now() - date) / 1000);
  if (s < 60)   return "Just now";
  const m = Math.floor(s / 60);   if (m < 60)  return `${m}m ago`;
  const h = Math.floor(m / 60);   if (h < 24)  return `${h}h ago`;
  const d = Math.floor(h / 24);   if (d < 30)  return `${d}d ago`;
  return `${Math.floor(d / 30)}mo ago`;
}

function fmtNum(n) {
  if (!n && n !== 0) return "—";
  if (n >= 1000) return (n / 1000).toFixed(1) + "k";
  return n;
}

// ─── Load Story Details ───────────────────────────────────
async function loadStoryDetails() {
  try {
    const snap = await getDoc(doc(db, "stories", storyId));
    if (!snap.exists()) {
      document.getElementById("story-title").textContent = "Story not found";
      return;
    }
    const s = snap.data();

    // Check if story is hidden by administrators
    if (s.isHidden === true) {
      let isAdmin = false;
      const user = auth.currentUser;
      if (user) {
        const userSnap = await getDoc(doc(db, "users", user.uid));
        if (userSnap.exists() && userSnap.data().role === "admin") {
          isAdmin = true;
        }
      }
      if (!isAdmin) {
        document.querySelector(".main-content").innerHTML =
          `<div class="glass-card empty-state"><p>This story has been hidden by administrators. <a href="index.html">Go home</a></p></div>`;
        return;
      }
    }

    // <title>
    document.title = `${s.title} - Novela`;

    // Background blur
   // Tìm các Element để điều khiển
const coverImg = document.getElementById("story-cover-img");
const coverSkeleton = document.getElementById("story-cover-skeleton");
const heroBg = document.getElementById("story-hero-bg");

if (s.coverImageUrl) {
  heroBg.style.backgroundImage = `url('${s.coverImageUrl}')`;
  coverImg.src = s.coverImageUrl;
  coverImg.style.display = "block";
  if (coverSkeleton) coverSkeleton.style.display = "none";

} else {
  heroBg.style.backgroundImage = "linear-gradient(135deg, #1f1c2c, #928dab)"; 
  coverImg.style.display = "none";
  if (coverSkeleton) {
    coverSkeleton.style.display = "flex"; 
    coverSkeleton.innerHTML = `
      <div class="story-card-cover-placeholder" style="width: 100%; height: 100%; display: flex; align-items: center; justify-content: center; background: #222;">
        <svg viewBox="0 0 24 24" style="width: 48px; height: 48px; fill: none; stroke: #555; stroke-width: 2; stroke-linecap: round; stroke-linejoin: round;">
          <rect x="3" y="3" width="18" height="18" rx="2" ry="2"/>
          <circle cx="8.5" cy="8.5" r="1.5"/>
          <polyline points="21 15 16 10 5 21"/>
        </svg>
      </div>
    `;
  }
}
    // Title / author / desc
    document.getElementById("story-title").textContent = s.title;
    document.getElementById("story-description").textContent = s.description;

    const authorLink = document.getElementById("story-author-link");
    authorLink.textContent = s.authorName || "Unknown Author";
    authorLink.href = `profile.html?uid=${s.authorId}`;

    // Badges
    const statusEl = document.getElementById("story-status-badge");
    statusEl.textContent = s.status === "completed" ? "Completed" : "Ongoing";
    if (s.status === "completed") { statusEl.style.background = "rgba(16,185,129,.12)"; statusEl.style.color = "#10b981"; }

    document.getElementById("story-rating-badge").textContent  = `⭐ ${s.averageRating || "—"}`;

    // Stats
    document.getElementById("stat-views").textContent = fmtNum(s.viewCount);
    document.getElementById("stat-bookmarks").textContent = fmtNum(s.bookmarkCount);
    document.getElementById("stat-chapters").textContent = fmtNum(s.chapterCount);

    // Tags
    const tagsRow = document.getElementById("story-tags-row");
    if (s.tags && s.tags.length > 0) {
      tagsRow.innerHTML = s.tags
        .map(t => `<a href="search.html?tag=${encodeURIComponent(t)}" class="tag-chip">${t}</a>`)
        .join("");
    }

    // "Start Reading" → first chapter
    const readBtn = document.getElementById("btn-start-reading");
    if (s.chapterCount > 0) {
      const chapSnap = await getDocs(collection(db, "stories", storyId, "chapters"));
      const publishedChapters = chapSnap.docs
        .map(d => d.data())
        .filter(c => c.status === "published")
        .sort((a, b) => (a.order || 0) - (b.order || 0));
        
      if (publishedChapters.length > 0) {
        const firstId = publishedChapters[0].chapterId;
        readBtn.href = `reader.html?story=${storyId}&chapter=${firstId}`;
      } else {
        readBtn.style.display = "none";
      }
    } else {
      readBtn.style.display = "none";
    }

    // Bookmark
    document.getElementById("btn-bookmark-story").addEventListener("click", async () => {
      if (!currentUser) { showToast("Sign in to add to your library", "info"); return; }
      
      const bookmarkBtn = document.getElementById("btn-bookmark-story");
      const bookmarkRef = doc(db, "users", currentUser.uid, "bookmarks", storyId);
      
      try {
        const snap = await getDoc(bookmarkRef);
        if (snap.exists()) {
          // Remove bookmark
          await deleteDoc(bookmarkRef);
          // Also remove from flat userBookmarks collection (used for new-chapter notifications)
          deleteDoc(doc(db, "userBookmarks", `${currentUser.uid}_${storyId}`)).catch(() => {});
          bookmarkBtn.querySelector("span").textContent = "Add to Library";
          bookmarkBtn.classList.remove("active");
          showToast("Removed from your library.", "info");
          // Decrement bookmarkCount on story
          await updateDoc(doc(db, "stories", storyId), { bookmarkCount: increment(-1) }).catch(() => {});
        } else {
          // Add bookmark
          await setDoc(bookmarkRef, {
            storyId: storyId,
            title: s.title,
            coverImageUrl: s.coverImageUrl || "",
            authorName: s.authorName || "Unknown Author",
            bookmarkedAt: serverTimestamp()
          });
          // Also write to flat userBookmarks collection (used for new-chapter notifications)
          setDoc(doc(db, "userBookmarks", `${currentUser.uid}_${storyId}`), {
            uid: currentUser.uid,
            storyId: storyId,
            bookmarkedAt: serverTimestamp()
          }).catch(() => {});
          bookmarkBtn.querySelector("span").textContent = "Bookmarked";
          bookmarkBtn.classList.add("active");
          showToast(`"${s.title}" added to your library! ✓`, "success");
          // Increment bookmarkCount on story
          await updateDoc(doc(db, "stories", storyId), { bookmarkCount: increment(1) }).catch(() => {});
        }
      } catch (err) {
        console.error("Error toggling bookmark:", err);
        showToast("Could not update bookmark", "error");
      }
    });

    storyAuthorId = s.authorId;
    storyAuthorName = s.authorName || "Unknown Author";
    if (storyAuthorId) {
      getDoc(doc(db, "users", storyAuthorId)).then((authorSnap) => {
        if (authorSnap.exists()) {
          const authorData = authorSnap.data();
          storyAuthorName = authorData.displayName || storyAuthorName;
          storyAuthorAvatar = authorData.avatarUrl || "";
        }
        checkAuthorFollowState();
      }).catch(() => {
        checkAuthorFollowState();
      });
    }

    // Follow author
    const followBtn = document.getElementById("btn-follow-author");
    followBtn.addEventListener("click", async () => {
      if (!currentUser) { showToast("Sign in to follow this author", "info"); return; }
      if (currentUser.uid === storyAuthorId) { showToast("You cannot follow yourself.", "warning"); return; }
      
      followBtn.disabled = true;
      try {
        if (isFollowingAuthor) {
          // Unfollow
          await deleteDoc(doc(db, "users", currentUser.uid, "following", storyAuthorId));
          await deleteDoc(doc(db, "users", storyAuthorId, "followers", currentUser.uid));
          await updateDoc(doc(db, "users", currentUser.uid), { followingCount: increment(-1) });
          await updateDoc(doc(db, "users", storyAuthorId), { followersCount: increment(-1) });
          
          isFollowingAuthor = false;
          followBtn.classList.remove("active");
          followBtn.setAttribute("title", "Follow Author");
          showToast(`Unfollowed ${storyAuthorName}.`, "info");
        } else {
          // Follow
          await setDoc(doc(db, "users", currentUser.uid, "following", storyAuthorId), {
            uid: storyAuthorId,
            displayName: storyAuthorName,
            avatarUrl: storyAuthorAvatar,
            followedAt: serverTimestamp()
          });
          await setDoc(doc(db, "users", storyAuthorId, "followers", currentUser.uid), {
            uid: currentUser.uid,
            displayName: currentUser.displayName || "Someone",
            avatarUrl: currentUser.photoURL || "",
            followedAt: serverTimestamp()
          });
          await updateDoc(doc(db, "users", currentUser.uid), { followingCount: increment(1) });
          await updateDoc(doc(db, "users", storyAuthorId), { followersCount: increment(1) });
          
          isFollowingAuthor = true;
          followBtn.classList.add("active");
          followBtn.setAttribute("title", "Unfollow Author");
          showToast(`Following ${storyAuthorName}! ✓`, "success");
          
          // Send notification
          await sendNotification(storyAuthorId, {
            type: "new_follower",
            fromUid: currentUser.uid,
            fromName: currentUser.displayName || "Someone",
            fromAvatar: currentUser.photoURL || "img/default-avatar.jpg",
            link: `profile.html?uid=${currentUser.uid}`,
            message: `<strong>${currentUser.displayName || "Someone"}</strong> started following you.`,
            createdAt: serverTimestamp()
          });
        }
      } catch (err) {
        console.error("Error updating follow status:", err);
        showToast("Could not update follow status.", "error");
      } finally {
        followBtn.disabled = false;
      }
    });

    // Increment view count (fire-and-forget)
    updateDoc(doc(db, "stories", storyId), { viewCount: increment(1) }).catch(() => {});

  } catch (err) {
    console.error("Error loading story:", err);
    document.getElementById("story-title").textContent = "Error loading story";
  }
}

// ─── Load Chapters ────────────────────────────────────────
async function loadChapters() {
  const container = document.getElementById("chapters-list-container");
  const countLabel = document.getElementById("chapters-count-label");

  try {
    const snap = await getDocs(collection(db, "stories", storyId, "chapters"));
    container.innerHTML = "";

    const publishedChapters = snap.docs
      .map(d => d.data())
      .filter(c => c.status === "published")
      .sort((a, b) => (a.order || 0) - (b.order || 0));

    if (publishedChapters.length === 0) {
      countLabel.textContent = "0 chapters";
      container.innerHTML = `<div class="empty-state" style="padding:30px 0"><p>No chapters published yet.</p></div>`;
      return;
    }

    countLabel.textContent = `${publishedChapters.length} chapter${publishedChapters.length > 1 ? "s" : ""}`;

    publishedChapters.forEach((c) => {
      const dateText = c.publishedAt ? timeAgo(c.publishedAt) : "—";
      const views = fmtNum(c.viewCount || 0);

      const row = document.createElement("a");
      row.className = "chapter-row";
      row.href = `reader.html?story=${storyId}&chapter=${c.chapterId}`;
      row.innerHTML = `
        <div class="chapter-row-left">
          <span class="chapter-num">${c.order}</span>
          <div class="chapter-row-info">
            <span class="chapter-row-title">${c.title || "Untitled Chapter"}</span>
            <span class="chapter-row-date">${dateText}</span>
          </div>
        </div>
        <div class="chapter-row-views">
          <svg viewBox="0 0 24 24"><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/><circle cx="12" cy="12" r="3"/></svg>
          ${views}
        </div>
      `;
      container.appendChild(row);
    });

  } catch (err) {
    console.error("Error loading chapters:", err);
    container.innerHTML = `<div class="empty-state"><p>Could not load chapters.</p></div>`;
  }
}

// ─── Load Comments ────────────────────────────────────────
async function loadComments() {
  const list = document.getElementById("comments-list");

  try {
    const q = query(
      collection(db, "stories", storyId, "comments"),
      orderBy("createdAt", "desc")
    );
    const snap = await getDocs(q);
    list.innerHTML = "";

    if (snap.empty) {
      list.innerHTML = `<div class="empty-state"><svg viewBox="0 0 24 24"><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/></svg><p>No comments yet. Be the first!</p></div>`;
      return;
    }

    snap.forEach((docSnap) => {
      const c = docSnap.data();
      list.appendChild(buildCommentEl(c));
    });
  } catch (err) {
    console.error("Error loading comments:", err);
  }
}

function buildCommentEl(c) {
  const el = document.createElement("div");
  el.className = "comment-item";
  const avatar = c.avatarUrl
    ? `<img src="${c.avatarUrl}" alt="${c.userName}" class="comment-avatar">`
    : `<div class="comment-avatar" style="background:var(--active-bg);display:flex;align-items:center;justify-content:center;font-weight:700;color:var(--active-color)">${(c.userName || "?")[0].toUpperCase()}</div>`;

  el.innerHTML = `
    ${avatar}
    <div class="comment-body">
      <div class="comment-header">
        <span class="comment-name">${c.userName || "Anonymous"}</span>
        <span class="comment-time">${timeAgo(c.createdAt)}</span>
      </div>
      <p class="comment-text">${escapeHtml(c.text)}</p>
    </div>
  `;
  return el;
}

function escapeHtml(str) {
  return str.replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;").replace(/"/g,"&quot;");
}

// ─── Post Comment ─────────────────────────────────────────
document.getElementById("btn-post-comment").addEventListener("click", async () => {
  if (!currentUser) { showToast("Sign in to comment", "info"); return; }

  const input = document.getElementById("comment-input");
  const text  = input.value.trim();
  if (!text) { showToast("Comment cannot be empty", "warning"); return; }

  try {
    const commentData = {
      text,
      userId:    currentUser.uid,
      userName:  currentUser.displayName || "Anonymous",
      avatarUrl: currentUser.photoURL    || "",
      createdAt: serverTimestamp()
    };

    await addDoc(collection(db, "stories", storyId, "comments"), commentData);
    input.value = "";
    showToast("Comment posted! ✓", "success");

    // Prepend optimistically
    const list = document.getElementById("comments-list");
    if (list.querySelector(".empty-state")) list.innerHTML = "";
    list.prepend(buildCommentEl({ ...commentData, createdAt: { toDate: () => new Date() } }));

    // Notify the story author (fire-and-forget)
    if (storyAuthorId) {
      const storySnap = await getDoc(doc(db, "stories", storyId));
      const storyData = storySnap.exists() ? storySnap.data() : {};
      notifyStoryComment(
        storyAuthorId,
        currentUser.displayName || "Someone",
        storyData.title || "a story",
        storyId,
        storyData.coverImageUrl || ""
      ).catch(() => {});
    }

  } catch (err) {
    console.error("Error posting comment:", err);
    showToast("Failed to post comment", "error");
  }
});

// ─── Rating System ────────────────────────────────────────
let currentUserRating = 0;

async function loadRatingWidget() {
  const avgDisplay   = document.getElementById("rating-avg-display");
  const countDisplay = document.getElementById("rating-count-display");
  const starsRow     = document.getElementById("stars-row");
  const ratingPrompt = document.getElementById("rating-prompt");
  const ratingLabel  = document.getElementById("rating-label");

  try {
    const storySnap = await getDoc(doc(db, "stories", storyId));
    if (storySnap.exists()) {
      const s = storySnap.data();
      const avg   = s.averageRating || 0;
      const count = s.ratingCount   || 0;
      avgDisplay.textContent   = count > 0 ? avg.toFixed(1) : "—";
      countDisplay.textContent = count > 0 ? `${count} rating${count > 1 ? "s" : ""}` : "No ratings yet";
    }
  } catch (_) {}

  // Check if user already rated
  if (currentUser) {
    ratingPrompt.textContent = "Your rating:";
    try {
      const myRatingSnap = await getDoc(doc(db, "stories", storyId, "ratings", currentUser.uid));
      if (myRatingSnap.exists()) {
        currentUserRating = myRatingSnap.data().value || 0;
        ratingLabel.textContent = `You rated: ${currentUserRating} star${currentUserRating > 1 ? "s" : ""}`;
        highlightStars(currentUserRating);
      }
    } catch (_) {}

    // Wire star click
    starsRow.querySelectorAll(".star-btn").forEach(btn => {
      btn.addEventListener("mouseenter", () => highlightStars(parseInt(btn.dataset.value)));
      btn.addEventListener("mouseleave", () => highlightStars(currentUserRating));
      btn.addEventListener("click", () => submitRating(parseInt(btn.dataset.value)));
    });
  } else {
    starsRow.style.pointerEvents = "none";
    starsRow.style.opacity = "0.4";
  }
}

function highlightStars(value) {
  const starsRow = document.getElementById("stars-row");
  starsRow.querySelectorAll(".star-btn").forEach(btn => {
    const v = parseInt(btn.dataset.value);
    btn.classList.toggle("active", v <= value);
  });
}

async function submitRating(value) {
  if (!currentUser || !storyId) return;
  const ratingLabel = document.getElementById("rating-label");
  const avgDisplay = document.getElementById("rating-avg-display");
  const countDisplay= document.getElementById("rating-count-display");

  try {
    const ratingRef = doc(db, "stories", storyId, "ratings", currentUser.uid);
    const storyRef = doc(db, "stories", storyId);

    const prevSnap = await getDoc(ratingRef);
    const isNew = !prevSnap.exists();
    const prevVal = isNew ? 0 : (prevSnap.data().value || 0);

    // Write rating doc
    await setDoc(ratingRef, {
      userId: currentUser.uid,
      value:  value,
      updatedAt: serverTimestamp()
    });

    // Recalculate average using runTransaction
    await runTransaction(db, async (tx) => {
      const storySnap = await tx.get(storyRef);
      if (!storySnap.exists()) return;

      const s = storySnap.data();
      let count = s.ratingCount || 0;
      let total = (s.averageRating || 0) * count;

      if (isNew) {
        count += 1;
        total += value;
      } else {
        total = total - prevVal + value;
      }

      const newAvg = count > 0 ? total / count : 0;
      tx.update(storyRef, {
        averageRating: Math.round(newAvg * 10) / 10,
        ratingCount: count
      });

      avgDisplay.textContent = newAvg.toFixed(1);
      countDisplay.textContent = `${count} rating${count > 1 ? "s" : ""}`;
    });

    currentUserRating = value;
    highlightStars(value);
    ratingLabel.textContent = `You rated: ${value} star${value > 1 ? "s" : ""}`;
    // update badge in hero
    const badge = document.getElementById("story-rating-badge");
    if (badge) badge.textContent = `⭐ ${(await getDoc(storyRef)).data().averageRating?.toFixed(1) || value}`;

    showToast(`Rated ${value} star${value > 1 ? "s" : ""}! ✓`, "success");
  } catch (err) {
    console.error("Error submitting rating:", err);
    showToast("Could not submit rating", "error");
  }
}

// Init rating after auth state is known
onAuthStateChanged(auth, async (user) => {
  currentUser = user;
  const commentArea = document.getElementById("comment-form-area");
  if (commentArea) commentArea.style.display = user ? "flex" : "none";

  if (user && storyId) {
    try {
      const bookmarkRef  = doc(db, "users", user.uid, "bookmarks", storyId);
      const bookmarkSnap = await getDoc(bookmarkRef);
      const bookmarkBtn  = document.getElementById("btn-bookmark-story");
      if (bookmarkBtn && bookmarkSnap.exists()) {
        bookmarkBtn.querySelector("span").textContent = "Bookmarked";
        bookmarkBtn.classList.add("active");
      }
      checkAuthorFollowState();
    } catch (e) {
      console.warn("Could not retrieve bookmark state:", e);
    }
  }

  if (storyId) loadRatingWidget();
});

// Helper to check author follow status
async function checkAuthorFollowState() {
  if (!currentUser || !storyAuthorId) return;
  const followBtn = document.getElementById("btn-follow-author");
  if (!followBtn) return;
  try {
    const followSnap = await getDoc(doc(db, "users", currentUser.uid, "following", storyAuthorId));
    isFollowingAuthor = followSnap.exists();
    if (isFollowingAuthor) {
      followBtn.classList.add("active");
      followBtn.setAttribute("title", "Unfollow Author");
    } else {
      followBtn.classList.remove("active");
      followBtn.setAttribute("title", "Follow Author");
    }
  } catch (err) {
    console.warn("Could not retrieve author follow state:", err);
  }
}

