// js/library.js
// My Library controller - English Version
// Handles bookmark list, reading progress history, and bookmarks removal.

import { auth, db, doc, getDoc, getDocs, deleteDoc, updateDoc, collection, onAuthStateChanged, serverTimestamp, increment } from "./firebase-config.js";
import { showToast } from "./sidebar.js";

// --- DOM Elements ---
const tabBookmarks = document.getElementById("tab-bookmarks");
const tabHistory = document.getElementById("tab-history");
const authWall = document.getElementById("library-auth-wall");
const contentSection = document.getElementById("library-content-section");
const libraryGrid = document.getElementById("library-grid");

// --- States ---
let currentUser = null;
let currentTab = "bookmarks"; // bookmarks | history
let bookmarksList = [];
let historyList = [];

// --- Init on page load ---
onAuthStateChanged(auth, async (user) => {
  if (user) {
    currentUser = user;
    authWall.style.display = "none";
    contentSection.style.display = "block";
    
    // Initial fetch of library data
    await Promise.all([fetchBookmarks(), fetchHistory()]);
    renderCurrentTab();
  } else {
    currentUser = null;
    contentSection.style.display = "none";
    authWall.style.display = "block";
  }
});

// Bind UI event handlers
document.addEventListener("DOMContentLoaded", () => {
  setupTabs();
});

function setupTabs() {
  const tabs = [tabBookmarks, tabHistory];
  tabs.forEach(tab => {
    tab.addEventListener("click", () => {
      tabs.forEach(t => t.classList.remove("active"));
      tab.classList.add("active");
      
      currentTab = tab.getAttribute("data-tab");
      renderCurrentTab();
    });
  });
}

// Fetch user's bookmarks list from Firestore
async function fetchBookmarks() {
  if (!currentUser) return;
  
  try {
    const colRef = collection(db, "users", currentUser.uid, "bookmarks");
    const snap = await getDocs(colRef);
    bookmarksList = snap.docs.map(doc => doc.data());
    
    // Sort bookmarks client-side by bookmarkedAt desc (avoiding index errors)
    bookmarksList.sort((a, b) => {
      const timeA = a.bookmarkedAt?.toMillis ? a.bookmarkedAt.toMillis() : (a.bookmarkedAt instanceof Date ? a.bookmarkedAt.getTime() : 0);
      const timeB = b.bookmarkedAt?.toMillis ? b.bookmarkedAt.toMillis() : (b.bookmarkedAt instanceof Date ? b.bookmarkedAt.getTime() : 0);
      return timeB - timeA;
    });
  } catch (err) {
    console.error("Error fetching bookmarks:", err);
  }
}

// Fetch user's reading history list from Firestore
async function fetchHistory() {
  if (!currentUser) return;
  
  try {
    const colRef = collection(db, "users", currentUser.uid, "readingHistory");
    const snap = await getDocs(colRef);
    historyList = snap.docs.map(doc => doc.data());
    
    // Sort reading history client-side by updatedAt desc (avoiding index errors)
    historyList.sort((a, b) => {
      const timeA = a.updatedAt?.toMillis ? a.updatedAt.toMillis() : (a.updatedAt instanceof Date ? a.updatedAt.getTime() : 0);
      const timeB = b.updatedAt?.toMillis ? b.updatedAt.toMillis() : (b.updatedAt instanceof Date ? b.updatedAt.getTime() : 0);
      return timeB - timeA;
    });
  } catch (err) {
    console.error("Error fetching reading history:", err);
  }
}

// Render the active tab content
function renderCurrentTab() {
  libraryGrid.innerHTML = "";
  
  if (currentTab === "bookmarks") {
    renderBookmarks();
  } else {
    renderHistory();
  }
}

// Render Bookmarks items
function renderBookmarks() {
  if (bookmarksList.length === 0) {
    libraryGrid.innerHTML = `
      <div class="empty-state">
        <svg viewBox="0 0 24 24"><path d="M19 21l-7-5-7 5V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2z"/></svg>
        <h3>Your library is empty</h3>
        <p>Keep track of stories you love by clicking "Add to Library" on their info page.</p>
        <a href="search.html" class="btn btn-primary" style="margin-top: 16px;">Discover Novels</a>
      </div>
    `;
    return;
  }

  bookmarksList.forEach(item => {
    const coverUrl = item.coverImageUrl || "https://placehold.co/200x300/1e293b/ffffff?text=Novela";
    const card = document.createElement("div");
    card.className = "bookmark-card";
    
    // Clicking card takes to story details page, unless clicking an action button
    card.addEventListener("click", (e) => {
      if (e.target.closest(".action-btn")) return;
      window.location.href = `story.html?id=${item.storyId}`;
    });
    
    card.innerHTML = `
      <div class="bookmark-cover-wrapper">
        <img src="${coverUrl}" alt="${item.title}" class="bookmark-cover" loading="lazy" onerror="this.src='https://placehold.co/200x300/1e293b/ffffff?text=Novela'">
      </div>
      <div class="bookmark-details">
        <h3 class="bookmark-title" title="${item.title}">${item.title}</h3>
        <span class="bookmark-author">By ${item.authorName}</span>
        
        <div class="bookmark-actions">
          <a href="story.html?id=${item.storyId}" class="action-btn action-btn-read">
            <span>Read Details</span>
          </a>
          <button class="action-btn action-btn-remove" data-id="${item.storyId}">
            <span>Remove</span>
          </button>
        </div>
      </div>
    `;
    
    // Wire up delete bookmark trigger
    card.querySelector(".action-btn-remove").addEventListener("click", async (e) => {
      e.stopPropagation();
      const confirmRemove = confirm(`Are you sure you want to remove "${item.title}" from your library?`);
      if (!confirmRemove) return;
      
      const removeBtn = e.target.closest(".action-btn-remove");
      removeBtn.disabled = true;
      removeBtn.textContent = "Removing...";
      
      try {
        const bookmarkRef = doc(db, "users", currentUser.uid, "bookmarks", item.storyId);
        await deleteDoc(bookmarkRef);
        showToast("Removed from library.", "info");
        
        // Decrement bookmarkCount in Firestore
        await updateDoc(doc(db, "stories", item.storyId), { bookmarkCount: increment(-1) }).catch(() => {});
        
        // Remove locally and re-render
        bookmarksList = bookmarksList.filter(b => b.storyId !== item.storyId);
        renderCurrentTab();
      } catch (err) {
        console.error("Error removing bookmark:", err);
        showToast("Failed to remove bookmark", "error");
        removeBtn.disabled = false;
        removeBtn.textContent = "Remove";
      }
    });
    
    libraryGrid.appendChild(card);
  });
}

// Render Reading History items
function renderHistory() {
  if (historyList.length === 0) {
    libraryGrid.innerHTML = `
      <div class="empty-state">
        <svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/></svg>
        <h3>No reading history</h3>
        <p>Start reading community novels and your progress will automatically appear here!</p>
        <a href="search.html" class="btn btn-primary" style="margin-top: 16px;">Browse Stories</a>
      </div>
    `;
    return;
  }

  historyList.forEach(item => {
    const coverUrl = item.storyCoverUrl || "https://placehold.co/200x300/1e293b/ffffff?text=Novela";
    const lastReadTime = item.updatedAt ? timeAgo(item.updatedAt) : "Just now";
    
    const card = document.createElement("div");
    card.className = "history-card";
    
    // Clicking history card resumes reading
    card.addEventListener("click", (e) => {
      window.location.href = `reader.html?story=${item.storyId}&chapter=${item.chapterId}`;
    });
    
    card.innerHTML = `
      <div class="history-cover-wrapper">
        <img src="${coverUrl}" alt="${item.storyTitle}" class="history-cover" loading="lazy" onerror="this.src='https://placehold.co/200x300/1e293b/ffffff?text=Novela'">
      </div>
      <div class="history-details">
        <h3 class="history-title" title="${item.storyTitle}">${item.storyTitle}</h3>
        <span class="history-author">By ${item.authorName}</span>
        
        <div class="history-progress-info">
          <span class="history-chapter-info">Last read: ${item.chapterTitle || `Chapter ${item.chapterOrder}`}</span>
          <span class="history-time-info">Read ${lastReadTime}</span>
        </div>
        
        <button class="action-btn action-btn-resume">
          <span>Continue Reading</span>
        </button>
      </div>
    `;
    
    libraryGrid.appendChild(card);
  });
}

// Relative time formatting utility
function timeAgo(timestamp) {
  if (!timestamp) return "Just now";
  
  const date = timestamp.toDate ? timestamp.toDate() : new Date(timestamp);
  const now = new Date();
  const seconds = Math.floor((now - date) / 1000);
  
  if (seconds < 60) return "Just now";
  
  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) return `${minutes}m ago`;
  
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}h ago`;
  
  const days = Math.floor(hours / 24);
  if (days < 30) return `${days}d ago`;
  
  const months = Math.floor(days / 30);
  return `${months}mo ago`;
}
