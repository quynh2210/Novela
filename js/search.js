import { db, collection, getDocs, query, where } from "./firebase-config.js";

// --- DOM elements ---
const searchInput = document.getElementById("search-input");
const searchClearBtn = document.getElementById("search-clear-btn");
const filterCategory = document.getElementById("filter-category");
const filterStatus = document.getElementById("filter-status");
const filterRating = document.getElementById("filter-rating");
const sortBy = document.getElementById("sort-by");
const tagsContainer = document.getElementById("tags-cloud-container");
const resultsGrid = document.getElementById("search-results-grid");
const resultsCount = document.getElementById("results-count");

// --- Page States ---
let allStories = [];
let activeTag = null; // Single active tag chip filter

// --- URL Params extraction ---
const urlParams = new URLSearchParams(window.location.search);
let initialQuery = urlParams.get("query") || "";
let initialTag = urlParams.get("tag") || "";
let initialAuthor = urlParams.get("author") || "";
let initialSort = urlParams.get("sort") || "updated";
let initialStatus = urlParams.get("status") || "all";

// Initialize Page
document.addEventListener("DOMContentLoaded", async () => {
  setupURLDefaults();
  bindEventHandlers();
  await fetchAllStories();
});

// Set inputs and variables from URL parameters
function setupURLDefaults() {
  if (initialQuery) {
    searchInput.value = initialQuery;
    searchClearBtn.style.display = "block";
  }
  if (initialTag) {
    activeTag = initialTag.toLowerCase();
    highlightActiveTagChip(activeTag);
  }
  if (initialSort) {
    sortBy.value = initialSort;
  }
  if (initialStatus) {
    filterStatus.value = initialStatus;
  }
}

// Fetch all public stories in one clean query
async function fetchAllStories() {
  try {
    const storiesCol = collection(db, "stories");
    // Filter public visibility stories directly in Firestore
    const q = query(storiesCol, where("visibility", "==", "public"));
    const snap = await getDocs(q);
    
    allStories = snap.docs.map(doc => doc.data());
    applyFiltersAndRender();
  } catch (err) {
    console.error("Error fetching stories for search:", err);
    resultsGrid.innerHTML = `
      <div class="empty-state">
        <svg viewBox="0 0 24 24"><polygon points="7.86 2 16.14 2 22 7.86 22 16.14 16.14 22 7.86 22 2 16.14 2 7.86 7.86 2"/><line x1="12" y1="8" x2="12" y2="12"/><line x1="12" y1="16" x2="12.01" y2="16"/></svg>
        <h3>Connection Error</h3>
        <p>Could not retrieve stories catalog. Please check your Firestore rules or connection.</p>
      </div>
    `;
    resultsCount.textContent = "Error loading catalog";
  }
}

// Apply Filters & Sorting client-side
function applyFiltersAndRender() {
  const searchTerm = searchInput.value.trim().toLowerCase();
  const category = filterCategory.value;
  const status = filterStatus.value;
  const sortMode = sortBy.value;

  let filtered = allStories.filter(story => {
    // 1. Filter by search input (Title, Description, or Author Name)
    if (searchTerm) {
      const titleMatch = story.title ? story.title.toLowerCase().includes(searchTerm) : false;
      const descMatch = story.description ? story.description.toLowerCase().includes(searchTerm) : false;
      const authorMatch = story.authorName ? story.authorName.toLowerCase().includes(searchTerm) : false;
      if (!titleMatch && !descMatch && !authorMatch) return false;
    }

    // 2. Filter by Category dropdown
    if (category !== "all") {
      const matchGenre = story.categories && story.categories.some(cat => cat.toLowerCase() === category);
      const matchTagGenre = story.tags && story.tags.some(tag => tag.toLowerCase() === category);
      if (!matchGenre && !matchTagGenre) return false;
    }

    // 3. Filter by Status dropdown
    if (status !== "all") {
      const storyStatus = story.status || "ongoing";
      if (storyStatus !== status) return false;
    }

    // 4. Filter by minimum rating
    const minRating = parseFloat(filterRating.value || "0");
    if (minRating > 0) {
      const storyRating = story.averageRating || 0;
      if (storyRating < minRating) return false;
    }

    // Filter out hidden stories
    if (story.isHidden === true) {
      return false;
    }

    // 5. Filter by Active Tag Chip
    if (activeTag) {
      const hasTag = story.tags && story.tags.some(tag => tag.toLowerCase() === activeTag);
      if (!hasTag) return false;
    }

    // 5. Filter by initialAuthor if specified via URL
    if (initialAuthor) {
      if (story.authorId !== initialAuthor) return false;
    }

    return true;
  });

  // Apply Sorting
  filtered.sort((a, b) => {
    if (sortMode === "views") {
      return (b.viewCount || 0) - (a.viewCount || 0);
    } else if (sortMode === "rating") {
      return (b.averageRating || 0) - (a.averageRating || 0);
    } else if (sortMode === "alphabetical") {
      const titleA = a.title || "";
      const titleB = b.title || "";
      return titleA.localeCompare(titleB);
    } else {
      // "updated" mode (default)
      const timeA = a.updatedAt?.toMillis ? a.updatedAt.toMillis() : (a.updatedAt instanceof Date ? a.updatedAt.getTime() : 0);
      const timeB = b.updatedAt?.toMillis ? b.updatedAt.toMillis() : (b.updatedAt instanceof Date ? b.updatedAt.getTime() : 0);
      return timeB - timeA;
    }
  });

  renderStories(filtered);
}

// Render filtered stories grid
function renderStories(storiesList) {
  resultsGrid.innerHTML = "";
  
  if (storiesList.length === 0) {
    resultsGrid.innerHTML = `
      <div class="empty-state">
        <svg viewBox="0 0 24 24"><circle cx="11" cy="11" r="8"/><line x1="21" y1="21" x2="16.65" y2="16.65"/></svg>
        <h3>No stories found</h3>
        <p>Try modifying your search text, clearing filters, or select a different category.</p>
      </div>
    `;
    resultsCount.textContent = "0 stories found";
    return;
  }

  resultsCount.textContent = `${storiesList.length} stor${storiesList.length > 1 ? "ies" : "y"} found`;

  storiesList.forEach(story => {
    const statusText = story.status === "completed" ? "Completed" : "Ongoing";
    const statusClass = story.status === "completed" ? "completed" : "";
    const coverUrl = story.coverImageUrl || "https://placehold.co/200x300/1e293b/ffffff?text=Novela";
    
    // Build tags badges HTML (limit to 3 for clean display)
    const tagsHTML = story.tags ? story.tags.slice(0, 3).map(tag => `
      <span class="search-tag-badge">${tag}</span>
    `).join("") : "";

    const card = document.createElement("a");
    card.className = "search-story-card";
    card.href = `story.html?id=${story.storyId}`;
    card.innerHTML = `
      <div class="search-story-cover-wrapper">
        <img src="${coverUrl}" alt="${story.title}" class="search-story-cover" loading="lazy" onerror="this.src='https://placehold.co/200x300/1e293b/ffffff?text=Novela'">
        <span class="search-story-badge ${statusClass}">${statusText}</span>
      </div>
      <div class="search-story-details">
        <h3 class="search-story-title" title="${story.title}">${story.title}</h3>
        <span class="search-story-author">By ${story.authorName}</span>
        <p class="search-story-desc">${story.description || "No synopsis available."}</p>
        <div class="search-story-tags">
          ${tagsHTML}
        </div>
        <div class="search-story-stats">
          <div class="search-stat-item">
            <svg viewBox="0 0 24 24"><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/><circle cx="12" cy="12" r="3"/></svg>
            <span>${story.viewCount || 0}</span>
          </div>
          <div class="search-stat-item">
            <svg viewBox="0 0 24 24"><polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"/></svg>
            <span>${story.averageRating || "—"}</span>
          </div>
          <div class="search-stat-item">
            <svg viewBox="0 0 24 24"><path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20M4 19.5A2.5 2.5 0 0 0 6.5 22H20M4 19.5V5a2.5 2.5 0 0 1 2.5-2.5H20v14H6.5a2.5 2.5 0 0 0-2.5 2.5z"/></svg>
            <span>${story.chapterCount || 0} ch</span>
          </div>
        </div>
      </div>
    `;
    resultsGrid.appendChild(card);
  });
}

// Highlight active tag chip in tags cloud
function highlightActiveTagChip(tagName) {
  const chips = tagsContainer.querySelectorAll(".filter-tag-chip");
  chips.forEach(chip => {
    if (chip.getAttribute("data-tag") === tagName) {
      chip.classList.add("active");
    } else {
      chip.classList.remove("active");
    }
  });
}

// Bind event handlers to inputs and chips
function bindEventHandlers() {
  // Input search text (Debounced slightly for smoother UI updates)
  let debounceTimer;
  searchInput.addEventListener("input", () => {
    searchClearBtn.style.display = searchInput.value ? "block" : "none";
    
    clearTimeout(debounceTimer);
    debounceTimer = setTimeout(() => {
      applyFiltersAndRender();
    }, 250);
  });

  // Clear button click
  searchClearBtn.addEventListener("click", () => {
    searchInput.value = "";
    searchClearBtn.style.display = "none";
    applyFiltersAndRender();
    searchInput.focus();
  });

  // Dropdowns change
  filterCategory.addEventListener("change", applyFiltersAndRender);
  filterStatus.addEventListener("change", applyFiltersAndRender);
  filterRating.addEventListener("change", applyFiltersAndRender);
  sortBy.addEventListener("change", applyFiltersAndRender);

  // Tag Chips click toggle
  tagsContainer.addEventListener("click", (e) => {
    const chip = e.target.closest(".filter-tag-chip");
    if (!chip) return;

    const clickedTag = chip.getAttribute("data-tag");
    
    if (activeTag === clickedTag) {
      activeTag = null;
      chip.classList.remove("active");
    } else {
      activeTag = clickedTag;
      highlightActiveTagChip(activeTag);
    }
    
    applyFiltersAndRender();
  });
}
