// js/sidebar.js
// Shared Sidebar component - English Version
// Dynamically renders the classic sidebar layout matching home.html and user image.

import { auth, db, doc, getDoc, onAuthStateChanged, signOut, collection, query, where, onSnapshot } from "./firebase-config.js";

// Apply active theme immediately on load to prevent flash of wrong theme
const savedTheme = localStorage.getItem("novela_active_theme") || "default";
if (savedTheme && savedTheme !== "default") {
  document.body.className = `theme-${savedTheme}`;
} else {
  document.body.className = "";
}


// Initialize Sidebar render on load
document.addEventListener("DOMContentLoaded", () => {
  renderSidebar();
});

// Render dynamic sidebar
function renderSidebar() {
  const container = document.getElementById("sidebar-container");
  if (!container) return;

  // Determine current page to mark active link
  const path = window.location.pathname;
  const page = path.substring(path.lastIndexOf("/") + 1) || "index.html";

  // Force sidebar-width on main-content (no collapse mode)
  const mainContent = document.querySelector(".main-content");
  if (mainContent) {
    mainContent.classList.remove("collapsed");
  }

  container.className = "sidebar";

  // HTML content matching home.html layout with English labels
  container.innerHTML = `
    <div class="sidebar-top">
      <div class="sidebar-header">
        <a href="index.html" class="logo-img-wrapper">
          <img src="img/textlogo.png" alt="Logo" class="logo-text-image" onerror="this.style.display='none'">
        </a>
      </div>
      
      <nav class="menu-list">
        <a href="index.html" class="menu-item ${page === 'index.html' || page === '' ? 'active' : ''}">
          <svg viewBox="0 0 24 24"><path d="m3 9 9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/><polyline points="9 22 9 12 15 12 15 22"/></svg>
          <span>Home</span>
        </a>
    
        <a href="search.html" class="menu-item ${page === 'search.html' ? 'active' : ''}">
          <svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="10"/><polygon points="16.24 7.76 14.12 14.12 7.76 16.24 9.88 9.88 16.24 7.76"/></svg>
          <span>Explore</span>
        </a>
    
        <a href="library.html" class="menu-item ${page === 'library.html' ? 'active' : ''}" id="menu-library">
          <svg viewBox="0 0 24 24"><path d="M4 19.5v-15A2.5 2.5 0 0 1 6.5 2H20v20H6.5a2.5 2.5 0 0 1-2-2.5z"/><path d="M6 6h10M6 10h10"/></svg>
          <span>Library</span>
        </a>
    
        <a href="write.html" class="menu-item ${page === 'write.html' ? 'active' : ''}" id="menu-write">
          <svg viewBox="0 0 24 24"><path d="M12 20h9"/><path d="M16.5 3.5a2.12 2.12 0 0 1 3 3L7 19l-4 1 1-4Z"/></svg>
          <span>Write</span>
        </a>
    
        <a href="chat.html" class="menu-item ${page === 'chat.html' ? 'active' : ''}" id="menu-chat">
          <svg viewBox="0 0 24 24"><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/></svg>
          <span>Messages</span>
        </a>
    
        <a href="notifications.html" class="menu-item ${page === 'notifications.html' ? 'active' : ''}" id="menu-notifications">
          <svg viewBox="0 0 24 24"><path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9"/><path d="M10.3 21a1.94 1.94 0 0 0 3.4 0"/></svg>
          <span>Notifications</span>
          <span class="sidebar-unread-badge" id="sidebar-notif-badge" style="display:none; margin-left: auto; background: var(--danger-color); color: #fff; font-size: 10px; font-weight: 700; padding: 2px 6px; border-radius: 10px;">0</span>
        </a>
    
        <a href="store.html" class="menu-item ${page === 'store.html' ? 'active' : ''}">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 9h18v10a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V9Z"/><path d="M3 9l2.44-4.88A2 2 0 0 1 7.23 3h9.54a2 2 0 0 1 1.79 1.12L21 9"/><path d="M12 3v6"/></svg>
          <span>Store</span>
        </a>
      </nav>
    </div>

    <div class="sidebar-bottom">
      <!-- Account Dropdown Menu -->
      <div class="account-dropdown-menu" id="account-dropdown">
        <a href="profile.html" class="dropdown-item">
          <svg viewBox="0 0 24 24" width="18" height="18"><path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"/><circle cx="12" cy="7" r="4"/></svg>
          Profile
        </a>
        <a href="profile.html?tab=settings" class="dropdown-item">
          <svg viewBox="0 0 24 24" width="18" height="18"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"/></svg>
          Settings
        </a>
        <div class="dropdown-item logout" id="logout-btn">
          <svg viewBox="0 0 24 24" width="18" height="18"><path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/><polyline points="16 17 21 12 16 7"/><line x1="21" y1="12" x2="9" y2="12"/></svg>
          Log Out
        </div>
      </div>

      <div class="user-account-section" id="user-account-section">
        <!-- Loading spinner -->
        <div class="dots-loader"><span></span><span></span><span></span></div>
      </div>
    </div>
  `;

  // Attach auth listener
  setupAuthStateListener();
}

// Attach Auth State Listener to sync bottom avatar & profile box
function setupAuthStateListener() {
  const accountSection = document.getElementById("user-account-section");
  const dropdownMenu = document.getElementById("account-dropdown");

  onAuthStateChanged(auth, async (user) => {
    if (user) {
      listenSidebarNotifications(user.uid);
      try {
        const userRef = doc(db, "users", user.uid);
        const userSnap = await getDoc(userRef);
        
        let displayName = user.displayName || "Member";
        let avatarUrl = user.photoURL || "img/default-avatar.jpg";
        
        if (userSnap.exists()) {
          const userData = userSnap.data();
          displayName = userData.displayName || displayName;
          avatarUrl = userData.avatarUrl || avatarUrl;
          
          // Apply active Custom Theme (if any) from localStorage
          const activeTheme = localStorage.getItem("novela_active_theme") || "default";
          if (activeTheme && activeTheme !== "default") {
            document.body.className = `theme-${activeTheme}`;
          } else {
            document.body.className = "";
          }

          // If Admin, inject Admin Panel link in sidebar dropdown
          if (userData.role === "admin") {
            const dropdown = document.getElementById("account-dropdown");
            if (dropdown && !document.getElementById("admin-dropdown-link")) {
              const adminLink = document.createElement("a");
              adminLink.id = "admin-dropdown-link";
              adminLink.href = "admin.html";
              adminLink.className = "dropdown-item";
              adminLink.innerHTML = `
                <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="3" width="7" height="9"/><rect x="14" y="3" width="7" height="5"/><rect x="14" y="12" width="7" height="9"/><rect x="3" y="16" width="7" height="5"/></svg>
                Admin Panel
              `;
              const logoutItem = document.getElementById("logout-btn");
              if (logoutItem) {
                dropdown.insertBefore(adminLink, logoutItem);
              } else {
                dropdown.appendChild(adminLink);
              }
            }
          }
        }
        
        // Render minimal profile block matching user image
        accountSection.innerHTML = `
          <div class="user-profile-box" id="user-profile-toggle">
            <img src="${avatarUrl}" alt="Avatar" class="user-avatar" onerror="this.src='https://placehold.co/100x100/1e293b/ffffff?text=U'">
            <div class="user-info">
              <span class="user-name" title="${displayName}">${displayName}</span>
            </div>
          </div>
        `;

        // Click Avatar to Toggle Dropdown
        const profileToggle = document.getElementById("user-profile-toggle");
        profileToggle.addEventListener("click", (e) => {
          e.stopPropagation();
          dropdownMenu.classList.toggle("show");
        });

      } catch (err) {
        console.error("Error retrieving user profile from Firestore:", err);
      }
    } else {
      // Guest state
      if (sidebarNotifUnsubscribe) {
        sidebarNotifUnsubscribe();
        sidebarNotifUnsubscribe = null;
      }
      accountSection.innerHTML = `
        <a href="auth.html" class="btn btn-primary" style="width: calc(100% - 16px); margin: 0 8px; border-radius: 12px; padding: 12px; gap: 8px;">
          <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2"><path d="M15 3h4a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2h-4"/><polyline points="10 17 15 12 10 7"/><line x1="15" y1="12" x2="3" y2="12"/></svg>
          <span>Sign In</span>
        </a>
      `;
      
      document.body.className = "";

      // Blocks protected pages for Guest
      const guestBlockedMenus = ["menu-library", "menu-write", "menu-chat", "menu-notifications"];
      guestBlockedMenus.forEach(id => {
        const menuEl = document.getElementById(id);
        if (menuEl) {
          menuEl.addEventListener("click", (e) => {
            e.preventDefault();
            showToast("Please sign in to use this feature!", "warning");
            setTimeout(() => {
              window.location.href = "auth.html";
            }, 1500);
          });
        }
      });
    }
  });

  // Log Out handler
  document.getElementById("logout-btn").addEventListener("click", async () => {
    try {
      await signOut(auth);
      showToast("Logged out successfully!", "success");
      setTimeout(() => {
        window.location.href = "index.html";
      }, 1000);
    } catch (err) {
      console.error("Logout error:", err);
      showToast("Error occurred during logout", "error");
    }
  });

  // Close dropdown on clicking outside
  document.addEventListener("click", () => {
    dropdownMenu.classList.remove("show");
  });
}

// Dynamic toast system
export function showToast(message, type = "info", duration = 3000) {
  let container = document.querySelector(".toast-container");
  if (!container) {
    container = document.createElement("div");
    container.className = "toast-container";
    document.body.appendChild(container);
  }

  const toast = document.createElement("div");
  toast.className = `toast ${type}`;
  
  let icon = "";
  if (type === "success") icon = `<svg viewBox="0 0 24 24" width="20" height="20" stroke="currentColor" stroke-width="2" fill="none"><polyline points="20 6 9 17 4 12"/></svg>`;
  else if (type === "error") icon = `<svg viewBox="0 0 24 24" width="20" height="20" stroke="currentColor" stroke-width="2" fill="none"><circle cx="12" cy="12" r="10"/><line x1="12" y1="8" x2="12" y2="12"/><line x1="12" y1="16" x2="12.01" y2="16"/></svg>`;
  else if (type === "warning") icon = `<svg viewBox="0 0 24 24" width="20" height="20" stroke="currentColor" stroke-width="2" fill="none"><path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"/><line x1="12" y1="9" x2="12" y2="13"/><line x1="12" y1="17" x2="12.01" y2="17"/></svg>`;
  else icon = `<svg viewBox="0 0 24 24" width="20" height="20" stroke="currentColor" stroke-width="2" fill="none"><circle cx="12" cy="12" r="10"/><line x1="12" y1="16" x2="12" y2="12"/><line x1="12" y1="8" x2="12.01" y2="8"/></svg>`;

  toast.innerHTML = `
    ${icon}
    <span>${message}</span>
  `;

  container.appendChild(toast);

  setTimeout(() => {
    toast.classList.add("fade-out");
    toast.addEventListener("animationend", () => {
      toast.remove();
      if (container.childNodes.length === 0) {
        container.remove();
      }
    });
  }, duration);
}
window.showToast = showToast;

// Real-time listener for sidebar notifications count
let sidebarNotifUnsubscribe = null;
function listenSidebarNotifications(uid) {
  if (sidebarNotifUnsubscribe) sidebarNotifUnsubscribe();
  
  const q = query(
    collection(db, "notifications"),
    where("toUid", "==", uid),
    where("read", "==", false)
  );
  
  sidebarNotifUnsubscribe = onSnapshot(q, (snap) => {
    const badge = document.getElementById("sidebar-notif-badge");
    if (badge) {
      const count = snap.size;
      if (count > 0) {
        badge.textContent = count > 99 ? "99+" : count;
        badge.style.display = "inline-block";
      } else {
        badge.style.display = "none";
      }
    }
  }, (err) => {
    console.warn("Error listening to sidebar notifications:", err);
  });
}

