import {
  auth,
  db,
  collection,
  doc,
  getDoc,
  getDocs,
  updateDoc,
  query,
  where,
  serverTimestamp
} from "./firebase-config.js";

import { showToast } from "./sidebar.js";

// Page States
let currentUser = null;
let allStories = [];
let totalUsers = 0;
let totalViews = 0;

// DOM Elements
const statTotalUsers = document.getElementById("stat-total-users");
const statTotalStories = document.getElementById("stat-total-stories");
const statTotalViews = document.getElementById("stat-total-views");

const searchInput = document.getElementById("catalog-search");
const filterFeatured = document.getElementById("catalog-filter-featured");
const storiesTbody = document.getElementById("admin-stories-tbody");

// Initial Setup
document.addEventListener("DOMContentLoaded", () => {
  // Enforce admin check
  auth.onAuthStateChanged(async (user) => {
    currentUser = user;
    if (!user) {
      redirectToHome();
      return;
    }
    
    try {
      const userSnap = await getDoc(doc(db, "users", user.uid));
      if (!userSnap.exists() || userSnap.data().role !== "admin") {
        showToast("Unauthorized access. Admin privileges required.", "error");
        setTimeout(redirectToHome, 1500);
        return;
      }
      
      // Load Dashboard Data
      await loadAdminDashboard();
      bindControls();
    } catch (err) {
      console.error("Admin initialization failed:", err);
      redirectToHome();
    }
  });
});

function redirectToHome() {
  window.location.href = "index.html";
}

// Fetch stats and stories
async function loadAdminDashboard() {
  try {
    // 1. Fetch Users
    const usersSnap = await getDocs(collection(db, "users"));
    totalUsers = usersSnap.size;
    statTotalUsers.textContent = totalUsers.toLocaleString();

    // 2. Fetch Stories
    const storiesSnap = await getDocs(collection(db, "stories"));
    allStories = storiesSnap.docs.map(docSnap => docSnap.data());
    
    // Calculate total view counts
    totalViews = allStories.reduce((acc, story) => acc + (story.viewCount || 0), 0);
    
    statTotalStories.textContent = allStories.length.toLocaleString();
    statTotalViews.textContent = totalViews.toLocaleString();

    // 3. Render Stories Table
    renderStoriesTable();
    
  } catch (err) {
    console.error("Error retrieving admin details:", err);
    showToast("Failed to retrieve dashboard analytics", "error");
  }
}

// Render Stories
function renderStoriesTable() {
  const searchTerm = searchInput.value.trim().toLowerCase();
  const curateFilter = filterFeatured.value;

  // Filter
  let filtered = allStories.filter(story => {
    // Search Title/Author
    if (searchTerm) {
      const titleMatch = story.title ? story.title.toLowerCase().includes(searchTerm) : false;
      const authorMatch = story.authorName ? story.authorName.toLowerCase().includes(searchTerm) : false;
      if (!titleMatch && !authorMatch) return false;
    }

    // Featured dropdown
    if (curateFilter === "featured") {
      if (story.isFeatured !== true) return false;
    } else if (curateFilter === "normal") {
      if (story.isFeatured === true) return false;
    }

    return true;
  });

  // Sort by updatedAt desc
  filtered.sort((a, b) => {
    const timeA = a.updatedAt?.toMillis ? a.updatedAt.toMillis() : (a.updatedAt instanceof Date ? a.updatedAt.getTime() : 0);
    const timeB = b.updatedAt?.toMillis ? b.updatedAt.toMillis() : (b.updatedAt instanceof Date ? b.updatedAt.getTime() : 0);
    return timeB - timeA;
  });

  storiesTbody.innerHTML = "";

  if (filtered.length === 0) {
    storiesTbody.innerHTML = `
      <tr>
        <td colspan="6" style="text-align: center; color: var(--muted-text-color); padding: 30px;">
          No stories matched current search filters.
        </td>
      </tr>
    `;
    return;
  }

  filtered.forEach(story => {
    const isFeatured = story.isFeatured === true;
    const isHidden = story.isHidden === true;
    const visibilityText = story.visibility === "public" ? "Public" : "Draft";
    const visibilityClass = story.visibility === "public" ? "public" : "draft";
    const coverUrl = story.coverImageUrl || "https://placehold.co/100x150/1e293b/ffffff?text=Cover";

    const tr = document.createElement("tr");
    tr.innerHTML = `
      <td>
        <img src="${coverUrl}" class="admin-table-cover" alt="Cover" onerror="this.onerror=null; this.src='https://placehold.co/100x150/1e293b/ffffff?text=Novela';">
      </td>
      <td>
        <div class="admin-table-title-col">
          <a href="story.html?id=${story.storyId}" class="admin-table-title" target="_blank">${story.title}</a>
          <span class="admin-table-author">by ${story.authorName}</span>
        </div>
      </td>
      <td>
        <div class="admin-table-stats">
          <span>👁️ ${story.viewCount || 0} views</span>
          <span>⭐ ${story.averageRating || 0} rating</span>
          <span>📖 ${story.chapterCount || 0} chapters</span>
        </div>
      </td>
      <td>
        <span class="admin-badge ${visibilityClass}">${visibilityText}</span>
      </td>
      <td>
        <button class="btn-curation ${isFeatured ? 'featured' : 'normal'}" data-storyid="${story.storyId}" data-action="feature">
          <svg viewBox="0 0 24 24"><polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"/></svg>
          <span>${isFeatured ? 'Featured' : 'Feature'}</span>
        </button>
      </td>
      <td>
        <button class="btn-curation ${isHidden ? 'hidden' : 'visible'}" data-storyid="${story.storyId}" data-action="hide">
          <svg viewBox="0 0 24 24"><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/><circle cx="12" cy="12" r="3"/><line x1="1" y1="1" x2="23" y2="23" style="${isHidden ? '' : 'display:none;'}"/></svg>
          <span>${isHidden ? 'Hidden' : 'Hide'}</span>
        </button>
      </td>
    `;

    // Wire buttons
    tr.querySelector('[data-action="feature"]').onclick = () => toggleFeature(story.storyId, isFeatured);
    tr.querySelector('[data-action="hide"]').onclick = () => toggleHide(story.storyId, isHidden);

    storiesTbody.appendChild(tr);
  });
}

// Toggle Featured Story status
async function toggleFeature(storyId, currentStatus) {
  const newStatus = !currentStatus;
  
  try {
    const storyRef = doc(db, "stories", storyId);
    
    // Optional curation control: Only allow one featured story at a time
    if (newStatus) {
      const confirmFeature = confirm("Do you want to make this the primary featured story? (This toggles off other featured stories).");
      if (!confirmFeature) return;
      
      // Update other featured stories in Firestore to false
      const featuredSnap = await getDocs(query(collection(db, "stories"), where("isFeatured", "==", true)));
      for (const docSnap of featuredSnap.docs) {
        await updateDoc(docSnap.ref, { isFeatured: false });
      }
    }
    
    await updateDoc(storyRef, {
      isFeatured: newStatus,
      updatedAt: serverTimestamp()
    });
    
    showToast(newStatus ? "Story added to homepage banner features! ✓" : "Story removed from features", "success");
    
    // Refresh local list state
    allStories = allStories.map(story => {
      if (story.storyId === storyId) {
        return { ...story, isFeatured: newStatus };
      } else if (newStatus) {
        // Set others to false since we only want one primary featured
        return { ...story, isFeatured: false };
      }
      return story;
    });
    
    renderStoriesTable();
    
  } catch (err) {
    console.error("Failed to curate story features:", err);
    showToast("Error updating story curation status", "error");
  }
}

// Toggle Hidden Story status
async function toggleHide(storyId, currentStatus) {
  const newStatus = !currentStatus;
  
  try {
    const storyRef = doc(db, "stories", storyId);
    
    await updateDoc(storyRef, {
      isHidden: newStatus,
      updatedAt: serverTimestamp()
    });
    
    showToast(newStatus ? "Story hidden from lists & catalogs" : "Story unhidden! ✓", "success");
    
    // Refresh local list state
    allStories = allStories.map(story => {
      if (story.storyId === storyId) {
        return { ...story, isHidden: newStatus };
      }
      return story;
    });
    
    renderStoriesTable();
    
  } catch (err) {
    console.error("Failed to update story visibility status:", err);
    showToast("Error updating story visibility controls", "error");
  }
}

// Bind search and filter events
function bindControls() {
  searchInput.addEventListener("input", renderStoriesTable);
  filterFeatured.addEventListener("change", renderStoriesTable);
}
