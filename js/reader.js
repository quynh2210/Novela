// js/reader.js
// Chapter Reader - loads content, handles preferences, progress bar, chapter nav

import {
  auth, db,
  doc, getDoc, getDocs, setDoc, addDoc, updateDoc, query, where, orderBy, collection,
  serverTimestamp, onAuthStateChanged, increment
} from "./firebase-config.js";

// ─── URL Params ──────────────────────────────────────────
const params = new URLSearchParams(window.location.search);
const storyId = params.get("story");
const chapterId = params.get("chapter");

// ─── State ───────────────────────────────────────────────
let allChapters = [];
let currentIndex = -1;
let currentUser = null;

// Reader preferences (persisted in localStorage)
const PREF_KEY = "novela_reader_prefs";
let prefs = {
  fontSize:18,
  lineHeight:1.9,
  theme:"dark",
  font:"serif",
  width:"normal"
};

// ─── Auth ────────────────────────────────────────────────
onAuthStateChanged(auth, (user) => {
  currentUser = user;
});

// ─── Init ─────────────────────────────────────────────────
document.addEventListener("DOMContentLoaded", async () => {
  if (!storyId || !chapterId) {
    document.getElementById("reader-content").textContent = "Missing story or chapter ID in URL.";
    return;
  }

  loadPrefs();
  applyPrefs();
  bindSettingsUI();
  bindHeaderAutoHide();
  bindProgressBar();
  bindSidePanel();
  bindExpOnChapterEnd();
  bindChapterComments();

  await loadAllChapters();
  await loadChapterContent();
  await loadChapterComments();
});

// ─── Load All Chapters (for nav & side panel) ─────────────
async function loadAllChapters() {
  try {
    const snap = await getDocs(collection(db, "stories", storyId, "chapters"));
    allChapters = snap.docs
      .map(d => d.data())
      .filter(c => c.status === "published")
      .sort((a, b) => (a.order || 0) - (b.order || 0));

    currentIndex = allChapters.findIndex(c => c.chapterId === chapterId);

    // Build side panel list
    const sideList = document.getElementById("side-chapters-list");
    sideList.innerHTML = "";
    allChapters.forEach((c, i) => {
      const item = document.createElement("a");
      item.className = `side-chapter-item${c.chapterId === chapterId ? " active" : ""}`;
      item.href = `reader.html?story=${storyId}&chapter=${c.chapterId}`;
      item.innerHTML = `<span class="side-chapter-num">${c.order}</span><span>${c.title || "Untitled"}</span>`;
      sideList.appendChild(item);
    });

    // Wire Prev/Next
    updateNavButtons();
  } catch (err) {
    console.error("Error loading chapter list:", err);
  }
}

// ─── Load Chapter Content ─────────────────────────────────
async function loadChapterContent() {
  const contentEl = document.getElementById("reader-content");
  const headingEl = document.getElementById("reader-chapter-heading");
  const breadcrumb = document.getElementById("reader-chapter-title");
  const dateEl = document.getElementById("reader-chapter-date");
  const wcEl  = document.getElementById("reader-word-count");

  try {
    const chapSnap = await getDoc(doc(db, "stories", storyId, "chapters", chapterId));
    const storySnap = await getDoc(doc(db, "stories", storyId));

    if (!chapSnap.exists()) {
      contentEl.textContent = "Chapter not found.";
      return;
    }

    const chap  = chapSnap.data();
    const story = storySnap.exists() ? storySnap.data() : {};

    // Update <title>
    document.title = `${chap.title || "Chapter"} — ${story.title || "Novela"}`;

    // Heading & breadcrumb
    headingEl.textContent  = chap.title || "Untitled Chapter";
    breadcrumb.textContent = chap.title || "Chapter";

    // Back link → story page
    document.getElementById("reader-back-btn").href = `story.html?id=${storyId}`;
    document.getElementById("btn-story-index").href = `story.html?id=${storyId}`;
    document.getElementById("link-story-comments").href = `story.html?id=${storyId}#comments`;

    document.getElementById("reader-story-title").textContent = story.title || "";

    // Date & word count
    if (chap.publishedAt) {
      const d = chap.publishedAt.toDate ? chap.publishedAt.toDate() : new Date(chap.publishedAt);
      dateEl.textContent = d.toLocaleDateString("en-US", { year: "numeric", month: "long", day: "numeric" });
    }
    const wc = chap.content ? chap.content.trim().split(/\s+/).filter(Boolean).length : 0;
    wcEl.textContent = `${wc.toLocaleString()} words`;

    // Render content
    contentEl.textContent = chap.content || "(This chapter has no content yet.)";

    // Increment view count silently
    updateDoc(doc(db, "stories", storyId, "chapters", chapterId), {
      viewCount: increment(1)
    }).catch(() => {});

    // Save reading position to Firestore (if logged in)
    if (currentUser) {
      saveReadingProgress();
    }

  } catch (err) {
    console.error("Error loading chapter:", err);
    contentEl.textContent = "Error loading chapter content. Please try again.";
  }
}

// ─── Save Reading Progress ────────────────────────────────
async function saveReadingProgress() {
  try {
    const historyRef = doc(db, "users", currentUser.uid, "readingHistory", storyId);
    
    // Fetch story details
    const storySnap = await getDoc(doc(db, "stories", storyId));
    const storyData = storySnap.exists() ? storySnap.data() : {};
    
    // Fetch chapter details
    const chapSnap = await getDoc(doc(db, "stories", storyId, "chapters", chapterId));
    const chapData = chapSnap.exists() ? chapSnap.data() : {};

    await setDoc(historyRef, {
      storyId,
      chapterId,
      chapterIndex: currentIndex,
      storyTitle: storyData.title || "Unknown Novel",
      storyCoverUrl: storyData.coverImageUrl || "",
      authorName: storyData.authorName || "Unknown Author",
      chapterTitle: chapData.title || `Chapter ${chapData.order || currentIndex + 1}`,
      chapterOrder: chapData.order || currentIndex + 1,
      updatedAt: serverTimestamp()
    }, { merge: true });
  } catch (_) { /* silent */ }
}



// ─── Chapter Navigation ───────────────────────────────────
function updateNavButtons() {
  const prevBtn = document.getElementById("btn-prev-chapter");
  const nextBtn = document.getElementById("btn-next-chapter");

  prevBtn.disabled = currentIndex <= 0;
  nextBtn.disabled = currentIndex >= allChapters.length - 1;

  prevBtn.onclick = () => {
    if (currentIndex > 0) {
      const prev = allChapters[currentIndex - 1];
      window.location.href = `reader.html?story=${storyId}&chapter=${prev.chapterId}`;
    }
  };
  nextBtn.onclick = () => {
    if (currentIndex < allChapters.length - 1) {
      const next = allChapters[currentIndex + 1];
      window.location.href = `reader.html?story=${storyId}&chapter=${next.chapterId}`;
    }
  };
}

// ─── Preferences ─────────────────────────────────────────
function loadPrefs() {
  try {
    const saved = localStorage.getItem(PREF_KEY);
    if (saved) prefs = { ...prefs, ...JSON.parse(saved) };
  } catch (_) {}
}

function savePrefs() {
  localStorage.setItem(PREF_KEY, JSON.stringify(prefs));
}

function applyPrefs() {
  const main = document.getElementById("reader-main");
  const content = document.getElementById("reader-content");
  const heading = document.getElementById("reader-chapter-heading");

  // Font size
  content.style.fontSize  = `${prefs.fontSize}px`;
  document.getElementById("font-size-display").textContent = `${prefs.fontSize}px`;

  // Line height
  content.style.lineHeight = prefs.lineHeight;
  document.getElementById("spacing-display").textContent = prefs.lineHeight;

  // Theme
  document.body.classList.remove("theme-dark", "theme-sepia", "theme-light");
  if (prefs.theme !== "dark") document.body.classList.add(`theme-${prefs.theme}`);
  document.querySelectorAll(".swatch").forEach(s => {
    s.classList.toggle("active", s.dataset.theme === prefs.theme);
  });

  // Font
  const fontVal = prefs.font === "serif"
    ? "'Merriweather', Georgia, serif"
    : "'Outfit', -apple-system, sans-serif";
  content.style.fontFamily = fontVal;
  heading.style.fontFamily = fontVal;
  document.querySelectorAll("[data-font]").forEach(b => b.classList.toggle("active", b.dataset.font === prefs.font));

  // Width
  main.classList.remove("narrow", "wide");
  if (prefs.width !== "normal") main.classList.add(prefs.width);
  document.querySelectorAll(".settings-btn[id^='btn-width']").forEach(b => {
    b.classList.toggle("active", b.id === `btn-width-${prefs.width}`);
  });
}

// ─── Settings UI Bindings ─────────────────────────────────
function bindSettingsUI() {
  const panel   = document.getElementById("reader-settings-panel");
  const openBtn = document.getElementById("btn-reader-settings");

  openBtn.addEventListener("click", () => {
    panel.classList.toggle("open");
    openBtn.classList.toggle("active");
  });

  // Close settings when clicking outside
  document.addEventListener("click", (e) => {
    if (!panel.contains(e.target) && !openBtn.contains(e.target)) {
      panel.classList.remove("open");
      openBtn.classList.remove("active");
    }
  });

  // Font size
  document.getElementById("btn-font-inc").addEventListener("click", () => {
    if (prefs.fontSize < 32) { prefs.fontSize += 2; savePrefs(); applyPrefs(); }
  });
  document.getElementById("btn-font-dec").addEventListener("click", () => {
    if (prefs.fontSize > 12) { prefs.fontSize -= 2; savePrefs(); applyPrefs(); }
  });

  // Line spacing
  document.getElementById("btn-spacing-inc").addEventListener("click", () => {
    if (prefs.lineHeight < 3.0) { prefs.lineHeight = Math.round((prefs.lineHeight + 0.1) * 10) / 10; savePrefs(); applyPrefs(); }
  });
  document.getElementById("btn-spacing-dec").addEventListener("click", () => {
    if (prefs.lineHeight > 1.2) { prefs.lineHeight = Math.round((prefs.lineHeight - 0.1) * 10) / 10; savePrefs(); applyPrefs(); }
  });

  // Width
  ["narrow", "normal", "wide"].forEach(w => {
    document.getElementById(`btn-width-${w}`).addEventListener("click", () => {
      prefs.width = w; savePrefs(); applyPrefs();
    });
  });

  // Theme swatches
  document.querySelectorAll(".swatch").forEach(s => {
    s.addEventListener("click", () => { prefs.theme = s.dataset.theme; savePrefs(); applyPrefs(); });
  });

  // Font family
  document.getElementById("btn-font-serif").addEventListener("click", () => { prefs.font = "serif"; savePrefs(); applyPrefs(); });
  document.getElementById("btn-font-sans").addEventListener("click",  () => { prefs.font = "sans";  savePrefs(); applyPrefs(); });
}

// ─── Auto-hide Header ─────────────────────────────────────
function bindHeaderAutoHide() {
  const header = document.getElementById("reader-header");
  let lastY    = 0;
  let ticking  = false;

  window.addEventListener("scroll", () => {
    if (!ticking) {
      requestAnimationFrame(() => {
        const y = window.scrollY;
        if (y > 100) {
          header.classList.toggle("hide", y > lastY);
        } else {
          header.classList.remove("hide");
        }
        lastY = y;
        ticking = false;
      });
      ticking = true;
    }
  });
}

// ─── Reading Progress Bar ─────────────────────────────────
function bindProgressBar() {
  const bar = document.getElementById("reading-progress-bar");
  window.addEventListener("scroll", () => {
    const scrollTop = window.scrollY;
    const docHeight = document.documentElement.scrollHeight - window.innerHeight;
    const pct = docHeight > 0 ? Math.min(100, (scrollTop / docHeight) * 100) : 0;
    bar.style.width = `${pct}%`;
  });
}

// ─── Side Chapters Panel ──────────────────────────────────
function bindSidePanel() {
  const panel = document.getElementById("chapters-side-panel");
  const backdrop = document.getElementById("side-panel-backdrop");
  const openBtn = document.getElementById("btn-chapters-panel");
  const closeBtn = document.getElementById("btn-close-chapters-panel");

  const open = () => { panel.classList.add("open"); backdrop.classList.add("active"); };
  const close = () => { panel.classList.remove("open"); backdrop.classList.remove("active"); };

  openBtn.addEventListener("click", open);
  closeBtn.addEventListener("click", close);
  backdrop.addEventListener("click", close);
}

// ─── EXP System ─────────────────────────────────────────────
const EXP_PER_CHAPTER = 25;
let expAwarded = false; // Prevent double awarding per chapter
const EXP_STORAGE_KEY = `novela_exp_awarded_${storyId}_${chapterId}`;

function bindExpOnChapterEnd() {
  // Check if already awarded in this session
  if (sessionStorage.getItem(EXP_STORAGE_KEY)) {
    expAwarded = true;
    return;
  }

  // Watch scroll progress — award EXP when user reaches >90% of the chapter content
  window.addEventListener("scroll", checkExpThreshold, { passive: true });
}

function checkExpThreshold() {
  if (expAwarded) return;

  const article = document.getElementById("reader-article");
  if (!article) return;

  const rect = article.getBoundingClientRect();
  const bottom = rect.bottom;
  const winH = window.innerHeight;

  // Award when chapter end comes into view (bottom of article is within viewport)
  if (bottom <= winH + 100) {
    expAwarded = true;
    sessionStorage.setItem(EXP_STORAGE_KEY, "1");
    window.removeEventListener("scroll", checkExpThreshold);
    awardExp();
  }
}

async function awardExp() {
  if (!currentUser) return;

  const notify = JSON.parse(localStorage.getItem("novela_settings") || "{}");
  const muteExp = notify.muteExpNotifications === true;

  try {
    const userRef = doc(db, "users", currentUser.uid);
    const userSnap = await getDoc(userRef);

    if (userSnap.exists()) {
      await updateDoc(userRef, { exp: increment(EXP_PER_CHAPTER) });
    } else {
      await setDoc(userRef, {
        uid: currentUser.uid,
        displayName: currentUser.displayName || "Anonymous",
        exp: EXP_PER_CHAPTER,
        createdAt: serverTimestamp()
      }, { merge: true });
    }

    if (!muteExp) {
      showExpPopup();
    }
  } catch (err) {
    console.warn("Could not award EXP:", err);
  }
}

function showExpPopup() {
  const popup = document.getElementById("exp-popup");
  if (!popup) return;
  popup.classList.add("visible");
  setTimeout(() => popup.classList.remove("visible"), 4000);
}

// ─── Chapter Comments ─────────────────────────────────────
async function loadChapterComments() {
  const list = document.getElementById("chapter-comments-list");
  if (!list) return;

  try {
    const snap = await getDocs(
      query(collection(db, "stories", storyId, "chapters", chapterId, "comments"),
        orderBy("createdAt", "desc"))
    );

    list.innerHTML = "";

    if (snap.empty) {
      list.innerHTML = `<div class="rcc-empty">No comments yet. Be the first!</div>`;
      return;
    }

    snap.forEach(docSnap => {
      const c = docSnap.data();
      list.appendChild(buildChapterCommentEl(c));
    });
  } catch (err) {
    console.warn("Could not load chapter comments:", err);
    list.innerHTML = `<div class="rcc-empty">Could not load comments.</div>`;
  }
}

function buildChapterCommentEl(c) {
  const el = document.createElement("div");
  el.className = "rcc-item";
  const avatarChar = (c.userName || "?")[0].toUpperCase();
  const avatar = c.avatarUrl
    ? `<img src="${c.avatarUrl}" alt="${c.userName}" class="rcc-avatar">`
    : `<div class="rcc-avatar rcc-avatar-char">${avatarChar}</div>`;

  const date = c.createdAt?.toDate ? c.createdAt.toDate().toLocaleDateString("en-US", { month: "short", day: "numeric" }) : "now";

  el.innerHTML = `
    ${avatar}
    <div class="rcc-body">
      <div class="rcc-meta">
        <span class="rcc-name">${c.userName || "Anonymous"}</span>
        <span class="rcc-date">${date}</span>
      </div>
      <p class="rcc-text">${c.text.replace(/</g,"&lt;").replace(/>/g,"&gt;")}</p>
    </div>
  `;
  return el;
}

function bindChapterComments() {
  const form = document.getElementById("chapter-comment-form");
  const prompt = document.getElementById("rcc-sign-prompt");
  const postBtn = document.getElementById("btn-post-chapter-comment");
  const input = document.getElementById("chapter-comment-input");

  onAuthStateChanged(auth, (user) => {
    currentUser = user;
    if (user) {
      if (form)   form.style.display = "flex";
      if (prompt) prompt.style.display = "none";
    } else {
      if (form)   form.style.display = "none";
      if (prompt) prompt.style.display = "block";
    }
  });

  if (postBtn) {
    postBtn.addEventListener("click", async () => {
      if (!currentUser) return;
      const text = input.value.trim();
      if (!text) return;

      try {
        const commentData = {
          text,
          userId: currentUser.uid,
          userName:currentUser.displayName || "Anonymous",
          avatarUrl: currentUser.photoURL    || "",
          createdAt: serverTimestamp()
        };

        await addDoc(
          collection(db, "stories", storyId, "chapters", chapterId, "comments"),
          commentData
        );

        input.value = "";

        const list = document.getElementById("chapter-comments-list");
        if (list) {
          const empty = list.querySelector(".rcc-empty");
          if (empty) list.innerHTML = "";
          list.prepend(buildChapterCommentEl({
            ...commentData,
            createdAt: { toDate: () => new Date() }
          }));
        }
      } catch (err) {
        console.warn("Could not post chapter comment:", err);
      }
    });
  }
}

