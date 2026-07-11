

import {
  auth,
  db,
  storage,
  collection,
  doc,
  getDoc,
  getDocs,
  setDoc,
  updateDoc,
  deleteDoc,
  addDoc,
  onSnapshot,
  query,
  where,
  orderBy,
  limit,
  serverTimestamp,
  increment,
  ref,
  uploadBytes,
  getDownloadURL,
  deleteObject,
  onAuthStateChanged
} from "./firebase-config.js";

import { showToast } from "./sidebar.js";
import { notifyBookmarkersNewChapter } from "./notificationSender.js";

// Global workspace states
let currentUser = null;
let currentStoryId = null;
let currentChapterId = null;
let selectedCoverFile = null; // Temp holder for uploaded image file
let autoSaveTimer = null; // Timeout holder for debouncing
let unsubscribeChapters = null; // Live snapshot listener unsubscribe function

// DOM Elements - Navigation Views
const viewDashboard = document.getElementById("writer-dashboard");
const viewEditor = document.getElementById("writer-editor");

// DOM Elements - Dashboard
const listStories = document.getElementById("dashboard-stories-list");
const btnOpenCreateStory = document.getElementById("btn-open-create-story");

// DOM Elements - Editor
const displayStoryTitle = document.getElementById("editor-story-title-display");
const btnEditorBack = document.getElementById("btn-editor-back");
const btnStorySettings = document.getElementById("btn-story-settings");
const btnCreateChapter = document.getElementById("btn-create-chapter");
const listChapters = document.getElementById("editor-chapters-list");

// DOM Elements - Editor Body
const btnToggleEditorSidebar = document.getElementById("btn-toggle-editor-sidebar");
const editorSidebar = document.getElementById("editor-sidebar");
const btnFontDec = document.getElementById("btn-font-dec");
const btnFontInc = document.getElementById("btn-font-inc");
const displaySaveStatus = document.getElementById("editor-save-status");
const badgeChapterStatus = document.getElementById("chapter-status-badge");
const btnPublishChapter = document.getElementById("btn-publish-chapter");
const btnDeleteChapter = document.getElementById("btn-delete-chapter");
const inputChapterTitle = document.getElementById("chapter-title-input");
const textareaChapterContent = document.getElementById("chapter-content-input");

// DOM Elements - Modal popup
const storyModal = document.getElementById("story-modal");
const modalTitleText = document.getElementById("modal-title-text");
const formStoryDetails = document.getElementById("story-details-form");
const coverDropzone = document.getElementById("cover-dropzone");
const coverFileInput = document.getElementById("cover-file-input");
const coverPlaceholder = document.getElementById("cover-upload-placeholder");
const coverPreview = document.getElementById("cover-preview");
const inputStoryTitle = document.getElementById("story-title");
const inputStoryTags = document.getElementById("story-tags");
const textareaStoryDesc = document.getElementById("story-description");
const btnCloseModal = document.getElementById("btn-close-modal");
const btnDeleteStory = document.getElementById("btn-delete-story");
const btnToggleStatus = document.getElementById("btn-toggle-status");

// Editor Font Size State
let currentFontSize = 16;

// 1. Initial State checks on page load
onAuthStateChanged(auth, (user) => {
  if (user) {
    currentUser = user;
    loadDashboardStories();
  } else {
    // Redirect guests to sign in page
    window.location.href = "auth.html";
  }
});

// 2. Load and Display Stories list in Dashboard
async function loadDashboardStories() {
  listStories.innerHTML = `<div class="dots-loader"><span></span><span></span><span></span></div>`;
  
  try {
    const storiesCol = collection(db, "stories");
    // Query only stories authored by current signed-in user without orderBy to avoid composite index requirements
    const q = query(storiesCol, where("authorId", "==", currentUser.uid));
    const snap = await getDocs(q);
    
    listStories.innerHTML = "";

    if (snap.empty) {
      listStories.innerHTML = `
        <div style="width: 600px;margin-left: 200px;" class="empty-state">
          <svg viewBox="0 0 24 24"><path d="M4 19.5v-15A2.5 2.5 0 0 1 6.5 2H20v20H6.5a2.5 2.5 0 0 1-2-2.5z"/><path d="M6 6h10M6 10h10"/></svg>
          <h3>No stories created yet</h3>
          <p>Click "Create Story" to start publishing your first work.</p>
        </div>
      `;
      return;
    }

    // Sort in memory (client-side) to prevent index errors
    const docs = snap.docs.slice().sort((a, b) => {
      const aData = a.data();
      const bData = b.data();
      const aTime = aData.createdAt?.toMillis ? aData.createdAt.toMillis() : (aData.createdAt instanceof Date ? aData.createdAt.getTime() : 0);
      const bTime = bData.createdAt?.toMillis ? bData.createdAt.toMillis() : (bData.createdAt instanceof Date ? bData.createdAt.getTime() : 0);
      return bTime - aTime;
    });

    docs.forEach((docSnap) => {
      const story = docSnap.data();
      const statusText = story.status === "completed" ? "Completed" : (story.visibility === "public" ? "Published" : "Draft");
      const statusClass = story.visibility === "public" ? "published" : "draft";

      const coverHTML = story.coverImageUrl 
        ? `<img src="${story.coverImageUrl}" alt="${story.title}" class="story-card-cover-img" onerror="this.style.display='none'">`
        : `
          <div class="story-card-cover-placeholder">
            <svg viewBox="0 0 24 24"><rect x="3" y="3" width="18" height="18" rx="2" ry="2"/><circle cx="8.5" cy="8.5" r="1.5"/><polyline points="21 15 16 10 5 21"/></svg>
          </div>
        `;

      const card = document.createElement("div");
      card.className = "story-card";
      card.innerHTML = `
        <div class="story-card-cover-container">
          ${coverHTML}
        </div>
        <div class="story-card-details">
          <div>
            <h3 class="story-card-title" title="${story.title}">${story.title}</h3>
            <span class="story-card-author">By ${story.authorName}</span>
          </div>
          <div class="story-card-footer">
            <span class="badge-status ${statusClass}">${statusText}</span>
            <a href="#" class="story-card-edit-btn" data-id="${story.storyId}">Edit &rarr;</a>
          </div>
        </div>
      `;

      // Event listener to open story editor
      card.querySelector(".story-card-edit-btn").addEventListener("click", (e) => {
        e.preventDefault();
        openStoryEditor(story.storyId);
      });

      listStories.appendChild(card);
    });

  } catch (err) {
    console.error("Error loading dashboard stories:", err);
    listStories.innerHTML = `<div class="empty-state"><p>Error retrieving stories. Please ensure your Firestore Security Rules allow authored reads.</p></div>`;
  }
}

// 3. Toggle views
function switchView(viewName) {
  if (viewName === "dashboard") {
    // Clean up real-time snapshot listener on view switch
    if (unsubscribeChapters) {
      unsubscribeChapters();
      unsubscribeChapters = null;
    }
    viewDashboard.classList.add("active");
    viewEditor.classList.remove("active");
    currentStoryId = null;
    currentChapterId = null;
    loadDashboardStories();
  } else if (viewName === "editor") {
    viewDashboard.classList.remove("active");
    viewEditor.classList.add("active");
  }
}

btnEditorBack.addEventListener("click", () => {
  switchView("dashboard");
});

// 4. Modal Open/Close handlers
btnOpenCreateStory.addEventListener("click", () => {
  openStoryModal(null); // Open modal in create mode
});

btnCloseModal.addEventListener("click", () => {
  closeStoryModal();
});

// Click outside modal overlay to close it
storyModal.addEventListener("click", (e) => {
  if (e.target === storyModal) {
    closeStoryModal();
  }
});

// Toggle Story Status (Completed / Ongoing)
btnToggleStatus.addEventListener("click", async () => {
  if (!currentStoryId) return;

  btnToggleStatus.disabled = true;
  try {
    const storyRef = doc(db, "stories", currentStoryId);
    const snap = await getDoc(storyRef);
    if (snap.exists()) {
      const currentStatus = snap.data().status || "ongoing";
      const newStatus = currentStatus === "completed" ? "ongoing" : "completed";
      
      await updateDoc(storyRef, { status: newStatus });
      showToast(`Story marked as ${newStatus === "completed" ? "Completed" : "Ongoing"}!`, "success");
      
      btnToggleStatus.textContent = newStatus === "completed" ? "Mark as Ongoing" : "Mark as Completed";
      
      // Reload dashboard or update views
      if (!viewEditor.classList.contains("active")) {
        loadDashboardStories();
      }
    }
  } catch (err) {
    console.error("Error toggling story status:", err);
    showToast("Failed to update story status", "error");
  } finally {
    btnToggleStatus.disabled = false;
  }
});

// Delete whole story and all its chapters
btnDeleteStory.addEventListener("click", async () => {
  if (!currentStoryId) return;

  const confirmDelete = confirm("Are you sure you want to delete this story and all of its chapters? This action cannot be undone.");
  if (!confirmDelete) return;

  btnDeleteStory.disabled = true;
  const originalText = btnDeleteStory.textContent;
  btnDeleteStory.textContent = "Deleting...";

  try {
    // 1. Delete cover image from Storage if exists
    const storySnap = await getDoc(doc(db, "stories", currentStoryId));
    if (storySnap.exists()) {
      const storyData = storySnap.data();
      if (storyData.coverImageUrl && storyData.coverImageUrl.includes("firebasestorage")) {
        try {
          const coverRef = ref(storage, storyData.coverImageUrl);
          await deleteObject(coverRef);
        } catch (storageErr) {
          console.warn("Storage cover image deletion warning:", storageErr);
        }
      }
    }

    // 2. Delete all chapter subdocuments
    const chaptersCol = collection(db, "stories", currentStoryId, "chapters");
    const chaptersSnap = await getDocs(chaptersCol);
    const deletePromises = chaptersSnap.docs.map(chDoc => deleteDoc(chDoc.ref));
    await Promise.all(deletePromises);

    // 3. Delete story document itself
    await deleteDoc(doc(db, "stories", currentStoryId));

    showToast("Story deleted successfully!", "success");
    closeStoryModal();
    switchView("dashboard");
  } catch (err) {
    console.error("Error deleting story:", err);
    showToast("Failed to delete story", "error");
  } finally {
    btnDeleteStory.disabled = false;
    btnDeleteStory.textContent = originalText;
  }
});

function openStoryModal(storyId = null) {
  // Clear file values
  selectedCoverFile = null;
  coverFileInput.value = "";
  coverPreview.src = "";
  coverPreview.dataset.remoteUrl = "";
  coverPreview.style.display = "none";
  coverPlaceholder.style.display = "flex";

  if (storyId) {
    // Edit Mode
    modalTitleText.textContent = "Story Settings";
    currentStoryId = storyId;
    
    // Show buttons
    btnDeleteStory.style.display = "inline-flex";
    btnToggleStatus.style.display = "inline-flex";
    
    // Fetch details to fill inputs
    const docRef = doc(db, "stories", storyId);
    getDoc(docRef).then((snap) => {
      if (snap.exists()) {
        const story = snap.data();
        inputStoryTitle.value = story.title;
        inputStoryTags.value = story.tags ? story.tags.join(", ") : "";
        textareaStoryDesc.value = story.description;
        
        // Set toggle status text
        const status = story.status || "ongoing";
        btnToggleStatus.textContent = status === "completed" ? "Mark as Ongoing" : "Mark as Completed";
        
        if (story.coverImageUrl && !story.coverImageUrl.startsWith("data:")) {
          coverPreview.src = story.coverImageUrl;
          coverPreview.dataset.remoteUrl = story.coverImageUrl; // Store the real URL
          coverPreview.style.display = "block";
          coverPlaceholder.style.display = "none";
        }
      }
    });
  } else {
    // Create Mode
    modalTitleText.textContent = "Create New Story";
    currentStoryId = null;
    formStoryDetails.reset();
    
    // Hide buttons
    btnDeleteStory.style.display = "none";
    btnToggleStatus.style.display = "none";
  }

  storyModal.classList.add("active");
}

function closeStoryModal() {
  storyModal.classList.remove("active");
}

// Drag & Drop Image triggers
coverDropzone.addEventListener("click", () => coverFileInput.click());

coverDropzone.addEventListener("dragover", (e) => {
  e.preventDefault();
  coverDropzone.classList.add("dragover");
});

coverDropzone.addEventListener("dragleave", () => {
  coverDropzone.classList.remove("dragover");
});

coverDropzone.addEventListener("drop", (e) => {
  e.preventDefault();
  coverDropzone.classList.remove("dragover");
  
  if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
    handleSelectedCoverImage(e.dataTransfer.files[0]);
  }
});

coverFileInput.addEventListener("change", (e) => {
  if (e.target.files && e.target.files.length > 0) {
    handleSelectedCoverImage(e.target.files[0]);
  }
});

function handleSelectedCoverImage(file) {
  if (!file.type.startsWith("image/")) {
    showToast("Invalid file! Please upload an image file.", "error");
    return;
  }
  selectedCoverFile = file;

  // Use object URL for preview — never writes base64 to .src
  const objectUrl = URL.createObjectURL(file);
  coverPreview.src = objectUrl;
  coverPreview.dataset.remoteUrl = ""; // Clear any previously stored remote URL
  coverPreview.style.display = "block";
  coverPlaceholder.style.display = "none";
}

// Helper to upload image to local server -> Cloudinary (with 30s timeout)
const uploadToCloudinary = async (file) => {
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), 30000); // 30 second timeout

  const formData = new FormData();
  formData.append("image", file);

  try {
    const response = await fetch("http://localhost:3000/upload", {
      method: "POST",
      body: formData,
      signal: controller.signal
    });

    clearTimeout(timeoutId);

    let data;
    try {
      data = await response.json();
    } catch (e) {
      throw new Error("Server returned an unreadable response");
    }

    if (!response.ok) {
      const errorMsg = (data && data.error) ? data.error : `Server error ${response.status}`;
      throw new Error(errorMsg);
    }

    if (!data || !data.imageUrl) {
      throw new Error("Invalid response format from upload server");
    }
    return data.imageUrl;
  } catch (err) {
    clearTimeout(timeoutId);
    if (err.name === "AbortError") {
      throw new Error("Upload timed out after 30s — check the server is running");
    }
    throw err;
  }
};

// 5. Submit Form: Save details (Create/Update Story)
formStoryDetails.addEventListener("submit", async (e) => {
  e.preventDefault();

  const title = inputStoryTitle.value.trim();
  const desc = textareaStoryDesc.value.trim();
  
  // Tag processing: Split by commas, trim whitespaces, remove empty values
  const tagsRaw = inputStoryTags.value.trim();
  const tags = tagsRaw 
    ? tagsRaw.split(",").map(tag => tag.trim().toLowerCase()).filter(tag => tag.length > 0)
    : [];

  const btnSave = document.getElementById("btn-save-story");
  setButtonLoading(btnSave, true, "Saving...");

  try {
    // Keep the existing remote URL (if it's a real http URL from a previous save).
    // Do NOT read coverPreview.src here because it may contain a base64 preview string.
    const existingUrl = coverPreview.dataset.remoteUrl || "";
    let coverUrl = existingUrl;
    const isNew = !currentStoryId;
    const storyId = isNew ? "story_" + Math.random().toString(36).substring(2, 12) : currentStoryId;

    // A. Upload cover image to Cloudinary via local server if a new file is uploaded locally
    if (selectedCoverFile) {
      try {
        showToast("Uploading cover image...", "info");
        coverUrl = await uploadToCloudinary(selectedCoverFile);
      } catch (uploadErr) {
        console.error("Cloudinary upload failed:", uploadErr);
        showToast(`Cover upload failed: ${uploadErr.message}. Save aborted.`, "error");
        setButtonLoading(btnSave, false);
        return; // Abort save operation
      }
    } else {
      // Safety check: if no new file is uploaded, but the existing URL is a base64 data string, block it
      if (coverUrl && coverUrl.startsWith("data:")) {
        showToast("Error: Current cover is in base64 format. Please select a new image file to upload.", "error");
        setButtonLoading(btnSave, false);
        return; // Abort save operation
      }
    }

    // Generate simple slug
    const slug = title
      .toLowerCase()
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/(^-|-$)+/g, "");

    const storyData = {
      title: title,
      slug: slug,
      description: desc,
      tags: tags,
      coverImageUrl: coverUrl,
      updatedAt: serverTimestamp()
    };

    const docRef = doc(db, "stories", storyId);

    if (isNew) {
      // New story additions
      storyData.storyId = storyId;
      storyData.authorId = currentUser.uid;
      storyData.authorName = currentUser.displayName || "Unknown Author";
      storyData.categories = [];
      storyData.language = "English";
      storyData.status = "ongoing";
      storyData.visibility = "draft";
      storyData.contentRating = "G";
      storyData.averageRating = 0;
      storyData.ratingCount = 0;
      storyData.viewCount = 0;
      storyData.followCount = 0;
      storyData.bookmarkCount = 0;
      storyData.chapterCount = 0;
      storyData.createdAt = serverTimestamp();
      storyData.publishedAt = null;
      storyData.isFeatured = false;
      storyData.isDeleted = false;
      storyData.isHidden = false;
      storyData.reportCount = 0;

      await setDoc(docRef, storyData);
      showToast("Story created successfully!", "success");
    } else {
      // Updates existing story
      await updateDoc(docRef, storyData);
      showToast("Story settings updated!", "success");
    }

    closeStoryModal();
    setButtonLoading(btnSave, false, "Save Details");

    if (isNew) {
      openStoryEditor(storyId);
    } else {
      // If we were in editor, update displays
      if (viewEditor.classList.contains("active")) {
        displayStoryTitle.textContent = title;
      } else {
        loadDashboardStories();
      }
    }

  } catch (error) {
    console.error("Error saving story details:", error);
    showToast(`Failed to save story: ${error.message}`, "error");
    setButtonLoading(btnSave, false, "Save Details");
  }
});

// Helper: Custom loader configuration
function setButtonLoading(button, isLoading, textDefault) {
  if (isLoading) {
    button.disabled = true;
    button.innerHTML = `<div class="dots-loader"><span></span><span></span><span></span></div>`;
  } else {
    button.disabled = false;
    button.innerHTML = `<span>${textDefault}</span>`;
  }
}

// =========================================================================
// EDITOR FUNCTIONS
// =========================================================================

// Open Story Editor View
async function openStoryEditor(storyId) {
  currentStoryId = storyId;
  currentChapterId = null;
  
  // Clear textarea & input
  inputChapterTitle.value = "";
  inputChapterTitle.disabled = true;
  textareaChapterContent.value = "";
  textareaChapterContent.disabled = true;
  badgeChapterStatus.style.display = "none";
  btnPublishChapter.style.display = "none";
  btnDeleteChapter.style.display = "none";

  switchView("editor");

  try {
    // 1. Fetch story details
    const storySnap = await getDoc(doc(db, "stories", storyId));
    if (storySnap.exists()) {
      displayStoryTitle.textContent = storySnap.data().title;
    }

    // 2. Load chapter lists
    loadChaptersList();

  } catch (error) {
    console.error("Error opening story editor:", error);
    showToast("Error retrieving story data", "error");
  }
}

// Binds Settings button inside editor sidebar
btnStorySettings.addEventListener("click", () => {
  openStoryModal(currentStoryId);
});

// Load Chapters list in left side of Editor
async function loadChaptersList() {
  // Clean up any existing active listener
  if (unsubscribeChapters) {
    unsubscribeChapters();
    unsubscribeChapters = null;
  }

  const chaptersCol = collection(db, "stories", currentStoryId, "chapters");
  const q = query(chaptersCol, orderBy("order", "asc"));
  
  // real-time listener for chapter changes
  unsubscribeChapters = onSnapshot(q, (snap) => {
    listChapters.innerHTML = "";
    
    if (snap.empty) {
      listChapters.innerHTML = `<div style="text-align: center; color: var(--muted-text-color); font-size: 13px; padding: 20px;">No chapters yet</div>`;
      return;
    }

    snap.forEach((docSnap) => {
      const chapter = docSnap.data();
      const dotClass = chapter.status === "published" ? "" : "draft";
      
      const item = document.createElement("div");
      item.className = `chapter-item ${chapter.chapterId === currentChapterId ? 'active' : ''}`;
      item.setAttribute("draggable", "true");
      item.setAttribute("data-id", chapter.chapterId);
      item.setAttribute("data-order", chapter.order);

      item.innerHTML = `
        <div class="drag-handle" title="Drag to reorder">
          <svg viewBox="0 0 24 24"><circle cx="9" cy="5" r="1"/><circle cx="9" cy="12" r="1"/><circle cx="9" cy="19" r="1"/><circle cx="15" cy="5" r="1"/><circle cx="15" cy="12" r="1"/><circle cx="15" cy="19" r="1"/></svg>
        </div>
        <span class="chapter-title-text">${chapter.title || "Untitled Chapter"}</span>
        <span class="chapter-dot ${dotClass}"></span>
      `;

      // Open chapter on click (excluding drag handle clicks)
      item.addEventListener("click", (e) => {
        if (e.target.closest(".drag-handle")) return;
        selectChapter(chapter.chapterId);
      });

      listChapters.appendChild(item);
    });

    // Initialize drag-and-drop triggers
    setupDragAndDrop();
  });
}

// Select and load specific chapter inside writing fields
async function selectChapter(chapterId) {
  // Clear any existing save timers before switching chapters
  if (autoSaveTimer) clearTimeout(autoSaveTimer);

  currentChapterId = chapterId;

  // Add active classes locally immediately
  const items = listChapters.querySelectorAll(".chapter-item");
  items.forEach(el => {
    if (el.getAttribute("data-id") === chapterId) el.classList.add("active");
    else el.classList.remove("active");
  });

  displaySaveStatus.textContent = "Loading...";

  try {
    const chapSnap = await getDoc(doc(db, "stories", currentStoryId, "chapters", chapterId));
    
    if (chapSnap.exists()) {
      const chapData = chapSnap.data();
      
      inputChapterTitle.value = chapData.title || "";
      inputChapterTitle.disabled = false;
      textareaChapterContent.value = chapData.content || "";
      textareaChapterContent.disabled = false;

      // Reset style config
      textareaChapterContent.style.fontSize = `${currentFontSize}px`;

      // Configure badge & buttons
      badgeChapterStatus.style.display = "inline";
      btnPublishChapter.style.display = "inline-flex";
      btnDeleteChapter.style.display = "inline-flex";

      if (chapData.status === "published") {
        badgeChapterStatus.textContent = "PUBLISHED";
        badgeChapterStatus.className = "editor-status-badge published";
        btnPublishChapter.textContent = "Unpublish";
      } else {
        badgeChapterStatus.textContent = "DRAFT MODE";
        badgeChapterStatus.className = "editor-status-badge";
        btnPublishChapter.textContent = "Publish";
      }

      displaySaveStatus.textContent = "Saved";
    }

  } catch (error) {
    console.error("Error loading chapter details:", error);
    showToast("Error retrieving chapter details", "error");
    displaySaveStatus.textContent = "Load failed";
  }
}

// 6. Create New Chapter
btnCreateChapter.addEventListener("click", async () => {
  try {
    // Retrieve current chapter counts to append "order" correctly
    const chaptersCol = collection(db, "stories", currentStoryId, "chapters");
    const snap = await getDocs(chaptersCol);
    const count = snap.size;

    const newChapterId = "chap_" + Math.random().toString(36).substring(2, 12);
    const order = count + 1;
    const title = `New Chapter ${order}`;

    await setDoc(doc(db, "stories", currentStoryId, "chapters", newChapterId), {
      chapterId: newChapterId,
      storyId: currentStoryId,
      order: order,
      title: title,
      content: "",
      wordCount: 0,
      status: "draft",
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp()
    });

    // Increment overall chapterCount in Story metadata
    await updateDoc(doc(db, "stories", currentStoryId), {
      chapterCount: increment(1)
    });

    showToast("New chapter added!", "success");
    selectChapter(newChapterId);

  } catch (err) {
    console.error("Error creating new chapter:", err);
    showToast("Could not create chapter", "error");
  }
});

// 7. Auto-save triggers (Debounced inputs)
inputChapterTitle.addEventListener("input", triggerAutoSave);
textareaChapterContent.addEventListener("input", triggerAutoSave);

function triggerAutoSave() {
  if (!currentStoryId || !currentChapterId) return;

  displaySaveStatus.textContent = "Saving...";

  if (autoSaveTimer) clearTimeout(autoSaveTimer);

  // Auto-save debounced: Save 1.5 seconds after user stops typing
  autoSaveTimer = setTimeout(saveChapterData, 1500);
}

async function saveChapterData() {
  if (!currentStoryId || !currentChapterId) return;

  const title = inputChapterTitle.value.trim();
  const content = textareaChapterContent.value;
  
  // Simple word count parsing
  const wordCount = content.trim() ? content.trim().split(/\s+/).length : 0;

  try {
    const chapRef = doc(db, "stories", currentStoryId, "chapters", currentChapterId);
    await updateDoc(chapRef, {
      title: title || "Untitled Chapter",
      content: content,
      wordCount: wordCount,
      updatedAt: serverTimestamp()
    });

    // Update the visual name in the sidebar immediately
    const activeItem = listChapters.querySelector(`.chapter-item[data-id="${currentChapterId}"]`);
    if (activeItem) {
      activeItem.querySelector(".chapter-title-text").textContent = title || "Untitled Chapter";
    }

    displaySaveStatus.textContent = "Saved";

  } catch (err) {
    console.error("Error auto-saving chapter:", err);
    displaySaveStatus.textContent = "Save failed";
  }
}

// 8. Publish / Unpublish Chapter
btnPublishChapter.addEventListener("click", async () => {
  if (!currentStoryId || !currentChapterId) return;

  const currentStatus = badgeChapterStatus.textContent; // "PUBLISHED" or "DRAFT MODE"
  const isPublishing = currentStatus !== "PUBLISHED";
  const nextStatus = isPublishing ? "published" : "draft";

  displaySaveStatus.textContent = "Updating...";

  try {
    // A. Update chapter status
    const chapRef = doc(db, "stories", currentStoryId, "chapters", currentChapterId);
    await updateDoc(chapRef, {
      status: nextStatus,
      publishedAt: isPublishing ? serverTimestamp() : null,
      updatedAt: serverTimestamp()
    });

    // B. Trigger overall story updates if published
    const storyRef = doc(db, "stories", currentStoryId);
    if (isPublishing) {
      await updateDoc(storyRef, {
        visibility: "public",
        latestChapterId: currentChapterId,
        latestChapterPublishedAt: serverTimestamp(),
        publishedAt: serverTimestamp(),
        updatedAt: serverTimestamp() // Set updatedAt to now so it appears on top of updates
      });
      badgeChapterStatus.textContent = "PUBLISHED";
      badgeChapterStatus.className = "editor-status-badge published";
      btnPublishChapter.textContent = "Unpublish";
      showToast("Chapter published successfully!", "success");

      // Notify all users who bookmarked this story (fire-and-forget)
      const chapSnap = await getDoc(chapRef);
      const chapData = chapSnap.exists() ? chapSnap.data() : {};
      const storySnap = await getDoc(storyRef);
      const storyData = storySnap.exists() ? storySnap.data() : {};
      notifyBookmarkersNewChapter(
        currentStoryId,
        storyData.title || "a story",
        chapData.title || "New Chapter",
        currentChapterId,
        storyData.coverImageUrl || ""
      ).catch(() => {});
    } else {
      await updateDoc(storyRef, {
        updatedAt: serverTimestamp() // Set updatedAt on unpublish too
      });
      badgeChapterStatus.textContent = "DRAFT MODE";
      badgeChapterStatus.className = "editor-status-badge";
      btnPublishChapter.textContent = "Publish";
      showToast("Chapter unpublished.", "info");
    }

    displaySaveStatus.textContent = "Saved";

  } catch (err) {
    console.error("Error updating publish status:", err);
    showToast("Publish status update failed", "error");
    displaySaveStatus.textContent = "Update failed";
  }
});

// 9. Delete Chapter
btnDeleteChapter.addEventListener("click", async () => {
  if (!currentStoryId || !currentChapterId) return;

  const confirmDelete = confirm("Are you sure you want to delete this chapter? This action cannot be undone.");
  if (!confirmDelete) return;

  try {
    const chapRef = doc(db, "stories", currentStoryId, "chapters", currentChapterId);
    
    // A. Delete chapter document
    await deleteDoc(chapRef);

    // B. Decrement story chapterCount
    await updateDoc(doc(db, "stories", currentStoryId), {
      chapterCount: increment(-1)
    });

    showToast("Chapter deleted successfully", "success");
    
    // Reset editor workspace
    currentChapterId = null;
    inputChapterTitle.value = "";
    inputChapterTitle.disabled = true;
    textareaChapterContent.value = "";
    textareaChapterContent.disabled = true;
    badgeChapterStatus.style.display = "none";
    btnPublishChapter.style.display = "none";
    btnDeleteChapter.style.display = "none";
    displaySaveStatus.textContent = "";

    // Refresh lists
    loadChaptersList();

  } catch (error) {
    console.error("Error deleting chapter:", error);
    showToast("Could not delete chapter", "error");
  }
});

// 10. Toolbar Controls (Toggle Sidebar Drawer & Font size sizing)
btnToggleEditorSidebar.addEventListener("click", () => {
  editorSidebar.classList.toggle("collapsed");
});

btnFontInc.addEventListener("click", () => {
  if (currentFontSize < 32) {
    currentFontSize += 2;
    textareaChapterContent.style.fontSize = `${currentFontSize}px`;
  }
});

btnFontDec.addEventListener("click", () => {
  if (currentFontSize > 12) {
    currentFontSize -= 2;
    textareaChapterContent.style.fontSize = `${currentFontSize}px`;
  }
});

// =========================================================================
// DRAG & DROP CHAPTER REORDERING LOGIC
// =========================================================================
let dragSrcEl = null;

function setupDragAndDrop() {
  const items = listChapters.querySelectorAll(".chapter-item");
  
  items.forEach(item => {
    item.addEventListener("dragstart", handleDragStart);
    item.addEventListener("dragover", handleDragOver);
    item.addEventListener("dragleave", handleDragLeave);
    item.addEventListener("dragend", handleDragEnd);
    item.addEventListener("drop", handleDrop);
  });
}

function handleDragStart(e) {
  this.classList.add("dragging");
  dragSrcEl = this;
  e.dataTransfer.effectAllowed = "move";
  e.dataTransfer.setData("text/html", this.innerHTML);
}

function handleDragOver(e) {
  e.preventDefault();
  this.classList.add("dragover");
  return false;
}

function handleDragLeave() {
  this.classList.remove("dragover");
}

function handleDragEnd() {
  this.classList.remove("dragging");
  const items = listChapters.querySelectorAll(".chapter-item");
  items.forEach(item => {
    item.classList.remove("dragover");
  });
}

async function handleDrop(e) {
  e.preventDefault();
  this.classList.remove("dragover");

  if (dragSrcEl !== this) {
    const activeItemBefore = listChapters.querySelector(".chapter-item.active");
    const activeChapterIdBefore = activeItemBefore ? activeItemBefore.getAttribute("data-id") : null;

    // Rearrange nodes visually in the DOM
    const list = Array.from(listChapters.querySelectorAll(".chapter-item"));
    const srcIndex = list.indexOf(dragSrcEl);
    const destIndex = list.indexOf(this);

    if (srcIndex < destIndex) {
      this.after(dragSrcEl);
    } else {
      this.before(dragSrcEl);
    }

    // Rewrite order sequences inside Firestore
    const updatedList = Array.from(listChapters.querySelectorAll(".chapter-item"));
    displaySaveStatus.textContent = "Reordering...";

    try {
      // Run updates asynchronously for orders
      for (let i = 0; i < updatedList.length; i++) {
        const itemEl = updatedList[i];
        const chapterId = itemEl.getAttribute("data-id");
        const newOrder = i + 1;

        const chapRef = doc(db, "stories", currentStoryId, "chapters", chapterId);
        await updateDoc(chapRef, {
          order: newOrder
        });
        
        // Update local DOM data order value
        itemEl.setAttribute("data-order", newOrder);
      }
      
      showToast("Chapter order updated!", "success");
      displaySaveStatus.textContent = "Saved";

      // Re-apply active class correctly
      if (activeChapterIdBefore) {
        const newActiveEl = listChapters.querySelector(`.chapter-item[data-id="${activeChapterIdBefore}"]`);
        if (newActiveEl) newActiveEl.classList.add("active");
      }

    } catch (err) {
      console.error("Firestore reorder write failed:", err);
      showToast("Could not update chapter ordering database. Permission Denied.", "error");
      displaySaveStatus.textContent = "Reorder failed";
    }
  }
  return false;
}
