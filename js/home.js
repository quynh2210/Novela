import {
  db,
  collection,
  query,
  where,
  orderBy,
  limit,
  getDocs,
  doc,
  setDoc,
  serverTimestamp
} from "./firebase-config.js";

document.addEventListener("DOMContentLoaded", () => {
  initHome();
});

// Relative time formatting in English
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

// Initializer
async function initHome() {
  try {
    await checkAndInjectMockData();
    await loadFeaturedStory();
    await loadTrendingStories();
    await loadNewStories();
  } catch (err) {
    console.error("Error loading homepage:", err);
  }
}

// Auto inject mock stories if Firestore is blank
async function checkAndInjectMockData() {
  try {
    const storiesCol = collection(db, "stories");
    const q = query(storiesCol, limit(1));
    const snap = await getDocs(q);

    if (snap.empty) {
      console.log("Firestore stories empty!...");
      
      const mockStories = [
        {
          storyId: "story_mock_1",
          authorId: "admin_novela",
          authorName: "Summer Rain",
          title: "Just some sample: To exhibit things",
          slug: "just-some-sample",
          coverImageUrl: "https://i.pinimg.com/control1/1200x/12/72/2f/12722f6a8700d63448b70c43b750a503.jpg",
          description: "Some cool desciption ig, pls going viral",
          tags: ["Sci-Fi", "Fantasy", "System"],
          categories: ["Sci-Fi", "Webnovel"],
          language: "English",
          status: "ongoing",
          visibility: "public",
          contentRating: "G",
          averageRating: 4.8,
          ratingCount: 12,
          viewCount: 1540,
          followCount: 89,
          bookmarkCount: 45,
          chapterCount: 3,
          latestChapterId: "chap_mock_3",
          latestChapterPublishedAt: new Date(Date.now() - 3600000 * 2), // 2 hours ago
          createdAt: new Date(Date.now() - 86400000 * 5),
          updatedAt: new Date(Date.now() - 3600000 * 2),
          publishedAt: new Date(Date.now() - 86400000 * 5),
          isFeatured: true,
          isDeleted: false,
          isHidden: false,
          reportCount: 0
        },
        {
          storyId: "story_mock_2",
          authorId: "author_mystic",
          authorName: "Blue River",
          title: "Echoes from the Misty Forest",
          slug: "echoes-from-the-misty-forest",
          coverImageUrl: "https://i.pinimg.com/control1/1200x/a9/da/8d/a9da8d85484ec72ed67dfc7f382a634e.jpg",
          description: "A small border town is constantly covered in thick mist. Everything changes when a mute girl hears ancient songs coming from the forbidden woods.",
          tags: ["Mystery", "Detective", "Romance"],
          categories: ["Mystery", "Romance"],
          language: "English",
          status: "ongoing",
          visibility: "public",
          contentRating: "PG-13",
          averageRating: 4.5,
          ratingCount: 8,
          viewCount: 820,
          followCount: 50,
          bookmarkCount: 30,
          chapterCount: 1,
          latestChapterId: "chap_mock_4",
          latestChapterPublishedAt: new Date(Date.now() - 86400000 * 1), // 1 day ago
          createdAt: new Date(Date.now() - 86400000 * 3),
          updatedAt: new Date(Date.now() - 86400000 * 1),
          publishedAt: new Date(Date.now() - 86400000 * 3),
          isFeatured: false,
          isDeleted: false,
          isHidden: false,
          reportCount: 0
        },
        {
          storyId: "story_mock_3",
          authorId: "author_cyber",
          authorName: "Space Coder",
          title: "Love & Algorithms",
          slug: "love-and-algorithms",
          coverImageUrl: "https://i.pinimg.com/control1/736x/66/7c/ef/667cefeeed7b8325b432eea93d343412.jpg",
          description: "Can a heart be programmed to love? A lighthearted romance between an artificial intelligence developer and a traditional painter girl.",
          tags: ["Urban", "Sweet", "Slice of Life"],
          categories: ["Slice of Life", "Romance"],
          language: "English",
          status: "completed",
          visibility: "public",
          contentRating: "G",
          averageRating: 4.9,
          ratingCount: 20,
          viewCount: 2100,
          followCount: 120,
          bookmarkCount: 95,
          chapterCount: 2,
          latestChapterId: "chap_mock_6",
          latestChapterPublishedAt: new Date(Date.now() - 86400000 * 3), // 3 days ago
          createdAt: new Date(Date.now() - 86400000 * 10),
          updatedAt: new Date(Date.now() - 86400000 * 3),
          publishedAt: new Date(Date.now() - 86400000 * 10),
          isFeatured: false,
          isDeleted: false,
          isHidden: false,
          reportCount: 0
        }
      ];

      for (const story of mockStories) {
        await setDoc(doc(db, "stories", story.storyId), story);
        
        const chapters = [];
        if (story.storyId === "story_mock_1") {
          chapters.push(
            { chapterId: "chap_mock_1", storyId: story.storyId, order: 1, title: "Starting from Zero", content: "Chapter 1 content: The young kid stared at the glowing CRT monitor...", status: "published", createdAt: new Date(Date.now() - 86400000 * 5), publishedAt: new Date(Date.now() - 86400000 * 5), viewCount: 600 },
            { chapterId: "chap_mock_2", storyId: story.storyId, order: 2, title: "Mysterious System Glitch", content: "Chapter 2 content: A red console print sparked a wave of confusion...", status: "published", createdAt: new Date(Date.now() - 86400000 * 4), publishedAt: new Date(Date.now() - 86400000 * 4), viewCount: 500 },
            { chapterId: "chap_mock_3", storyId: story.storyId, order: 3, title: "The World Behind the Lines", content: "Chapter 3 content: The editor screen expanded, replacing the wall...", status: "published", createdAt: new Date(Date.now() - 3600000 * 2), publishedAt: new Date(Date.now() - 3600000 * 2), viewCount: 440 }
          );
        } else if (story.storyId === "story_mock_2") {
          chapters.push(
            { chapterId: "chap_mock_4", storyId: story.storyId, order: 1, title: "Singing in the Fog", content: "Chapter 1 content: A melodic hum echoed through the quiet woodland paths...", status: "published", createdAt: new Date(Date.now() - 86400000 * 1), publishedAt: new Date(Date.now() - 86400000 * 1), viewCount: 820 }
          );
        } else if (story.storyId === "story_mock_3") {
          chapters.push(
            { chapterId: "chap_mock_5", storyId: story.storyId, order: 1, title: "The Initialization of Love", content: "Chapter 1 content: Meeting for the first time during the art museum gallery opening...", status: "published", createdAt: new Date(Date.now() - 86400000 * 10), publishedAt: new Date(Date.now() - 86400000 * 10), viewCount: 1100 },
            { chapterId: "chap_mock_6", storyId: story.storyId, order: 2, title: "Convergence of Two Souls", content: "Chapter 2 content: Two parallel lines finally cross...", status: "published", createdAt: new Date(Date.now() - 86400000 * 3), publishedAt: new Date(Date.now() - 86400000 * 3), viewCount: 1000 }
          );
        }

        for (const chap of chapters) {
          await setDoc(doc(db, "stories", story.storyId, "chapters", chap.chapterId), chap);
        }
      }
      console.log("Mock database injected successfully!");
    }
  } catch (error) {
    // Fail silently or warning if firestore write rules are blocked
    console.warn("Could not inject mock data (likely database Security Rules write block):", error);
  }
}

// Load Featured Banner
async function loadFeaturedStory() {
  const titleEl = document.getElementById("featured-title");
  const descEl = document.getElementById("featured-desc");
  const coverEl = document.getElementById("featured-cover");
  const readBtn = document.getElementById("btn-read-featured");
  const bookmarkBtn = document.getElementById("btn-bookmark-featured");

  try {
    const storiesCol = collection(db, "stories");
    const q = query(storiesCol, where("isFeatured", "==", true), limit(1));
    const snap = await getDocs(q);

    if (!snap.empty) {
      const storyData = snap.docs[0].data();
      
      if (storyData.isHidden === true) {
        // Fallback if the featured story is hidden
        titleEl.textContent = "Welcome to Novela!";
        descEl.textContent = "Explore our massive collection of web novels or publish your own work to build an audience!";
        coverEl.style.display = "none";
        return;
      }
      
      titleEl.textContent = storyData.title;
      descEl.textContent = storyData.description;
      
      coverEl.src = storyData.coverImageUrl;
      coverEl.style.display = "block";
      
      readBtn.href = `story.html?id=${storyData.storyId}`;
      
      bookmarkBtn.onclick = () => {
        if (window.showToast) window.showToast(`Added "${storyData.title}" to library!`, "success");
      };
    } else {
      // Default empty banner
      titleEl.textContent = "Welcome to Novela!";
      descEl.textContent = "Explore our massive collection of web novels or publish your own work to build an audience!";
      coverEl.style.display = "none";
    }
  } catch (error) {
    console.warn("Could not load featured story:", error);
    titleEl.textContent = "Welcome to Novela!";
    descEl.textContent = "Explore our massive collection of web novels or publish your own work to build an audience!";
    coverEl.style.display = "none";
  }
}

// Load Trending Stories
async function loadTrendingStories() {
  const gridContainer = document.getElementById("trending-stories-grid");
  
  try {
    const storiesCol = collection(db, "stories");
    const q = query(storiesCol, where("visibility", "==", "public"));
    const snap = await getDocs(q);
    gridContainer.innerHTML = "";

    if (snap.empty) {
      gridContainer.innerHTML = `<div class="empty-state"><p>No trending stories available.</p></div>`;
      return;
    }

    const stories = snap.docs.map(doc => doc.data()).filter(story => story.isHidden !== true);
    // Sort in memory by viewCount desc
    stories.sort((a, b) => (b.viewCount || 0) - (a.viewCount || 0));
    
    // Slice to first 12
    const trending = stories.slice(0, 12);

    trending.forEach((story) => {
      const statusText = story.status === "completed" ? "Completed" : "Ongoing";
      
      const coverHTML = story.coverImageUrl 
        ? `<img src="${story.coverImageUrl}" alt="${story.title}" class="card-cover"  onerror="this.onerror=null; this.src='https://placehold.co/200x300/1e293b/ffffff?text=Novela';">`
        : `<div class="story-card-cover-placeholder">
            <svg viewBox="0 0 24 24"><rect x="3" y="3" width="18" height="18" rx="2" ry="2"/><circle cx="8.5" cy="8.5" r="1.5"/><polyline points="21 15 16 10 5 21"/></svg>
          </div>`;

      const cardHTML = `
        <a href="story.html?id=${story.storyId}" class="story-card">
          <div class="card-cover-wrapper">${coverHTML}
            <span class="card-badge">${statusText}</span>
          </div>
          <div class="card-info">
            <h3 class="card-title" title="${story.title}">${story.title}</h3>
            <span class="card-author">By ${story.authorName}</span>
            <div class="card-stats">
              <div class="card-stat-item">
                <svg viewBox="0 0 24 24"><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/><circle cx="12" cy="12" r="3"/></svg>
                <span>${story.viewCount || 0}</span>
              </div>
              <div class="card-stat-item">
                <svg viewBox="0 0 24 24"><polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"/></svg>
                <span>${story.averageRating || "—"}</span>
              </div>
            </div>
          </div>
        </a>
      `;
      gridContainer.innerHTML += cardHTML;
    });

  } catch (err) {
    console.error("Error loading trending stories:", err);
    gridContainer.innerHTML = `<div class="empty-state"><p>Error loading stories list.</p></div>`;
  }
}

// Load New Stories
async function loadNewStories() {
  const listContainer = document.getElementById("new-stories-list");
  
  try {
    const storiesCol = collection(db, "stories");
    const q = query(storiesCol, where("visibility", "==", "public"));
    const snap = await getDocs(q);
    listContainer.innerHTML = "";

    if (snap.empty) {
      listContainer.innerHTML = `<div class="empty-state"><p>No new updates found.</p></div>`;
      return;
    }

    const stories = snap.docs.map(doc => doc.data()).filter(story => story.isHidden !== true);
    // Sort in memory by updatedAt desc
    stories.sort((a, b) => {
      const timeA = a.updatedAt?.toMillis ? a.updatedAt.toMillis() : (a.updatedAt instanceof Date ? a.updatedAt.getTime() : 0);
      const timeB = b.updatedAt?.toMillis ? b.updatedAt.toMillis() : (b.updatedAt instanceof Date ? b.updatedAt.getTime() : 0);
      return timeB - timeA;
    });
    
    // Slice to first 10
    const updates = stories.slice(0, 10);

    updates.forEach((story) => {
      const timeText = timeAgo(story.updatedAt);
      
      let tagsHTML = "";
      if (story.tags && story.tags.length > 0) {
        tagsHTML = story.tags.map(tag => `<span class="list-tag">${tag}</span>`).join("");
      }

      const listCoverHTML = story.coverImageUrl 
        ? `<img src="${story.coverImageUrl}" alt="${story.title}" class="list-cover" loading="lazy" onerror="this.onerror=null; this.src='https://placehold.co/100x150/1e293b/ffffff?text=Novela';">`
        : `<div class="story-list-cover-placeholder">
            <svg viewBox="0 0 24 24"><rect x="3" y="3" width="18" height="18" rx="2" ry="2"/><circle cx="8.5" cy="8.5" r="1.5"/><polyline points="21 15 16 10 5 21"/></svg>
          </div>`;

      const listItemHTML = `
        <a href="story.html?id=${story.storyId}" class="story-list-item">
          <div class="list-cover-wrapper">
            ${listCoverHTML}
          </div>
          <div class="list-info">
            <div class="list-title-row">
              <h3 class="list-title">${story.title}</h3>
            </div>
            <span class="list-author">By ${story.authorName}</span>
            <p class="list-desc">${story.description}</p>
            <div class="list-tags">
              ${tagsHTML}
            </div>
          </div>
          <div class="list-meta">
            <span class="list-time">${timeText}</span>
          </div>
        </a>
      `;
      listContainer.innerHTML += listItemHTML;
    });

  } catch (err) {
    console.error("Error loading new updates:", err);
    listContainer.innerHTML = `<div class="empty-state"><p>Error loading new updates.</p></div>`;
  }
}
