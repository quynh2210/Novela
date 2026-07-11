// js/store.js
// Controller for the Theme Shop

import {
  auth,
  db,
  doc,
  getDoc,
  updateDoc,
  collection,
  setDoc,
  getDocs,
  serverTimestamp,
  onAuthStateChanged,
  runTransaction
} from "./firebase-config.js";

import { showToast } from "./sidebar.js";

// Global Store State
let currentUser = null;
let userExp = 0;
let equippedThemeId = "default";
let ownedThemes = ["default"]; // default theme is always owned

// DOM Elements
const userExpDisplay = document.getElementById("user-exp-display");
const themesGrid = document.getElementById("store-themes-grid");

// Define 8 Theme Models
const THEMES_DATA = [
  {
    id: "default",
    name: "Default Dark",
    price: 0,
    desc: "The classic dark mode interface with deep indigo accents. Sleek and professional.",
    bg: "#000000",
    accent: "#5865f2",
    icon: `<svg viewBox="0 0 24 24"><path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"/></svg>`
  },
  {
    id: "light",
    name: "Cozy Light",
    price: 50,
    desc: "A cozy and elegant light mode theme. Gentle, warm, and highly readable in daylight.",
    bg: "#f8fafc",
    accent: "#b2d0ff",
    icon: `<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="5"/><line x1="12" y1="1" x2="12" y2="3"/><line x1="12" y1="21" x2="12" y2="23"/><line x1="4.22" y1="4.22" x2="5.64" y2="5.64"/><line x1="18.36" y1="18.36" x2="19.78" y2="19.78"/><line x1="1" y1="12" x2="3" y2="12"/><line x1="21" y1="12" x2="23" y2="12"/><line x1="4.22" y1="19.78" x2="5.64" y2="18.36"/><line x1="18.36" y1="5.64" x2="19.78" y2="4.22"/></svg>`
  },
  {
    id: "cyber",
    name: "Cyber Neon",
    price: 100,
    desc: "A futuristic cyberpunk aesthetic with glowing cyan accents and dark overlay grids.",
    bg: "#080b11",
    accent: "#0044ff",
    icon: `<svg viewBox="0 0 24 24"><polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2"/></svg>`
  },
  {
    id: "emerald",
    name: "Emerald Forest",
    price: 150,
    desc: "A calming emerald green palette. Brings the tranquility of a quiet forest to your workspace.",
    bg: "#050a08",
    accent: "#10b981",
    icon: `<svg viewBox="0 0 24 24"><path d="M2 22C2 22 8.5 21 12 17.5C15.5 14 16.5 7.5 16.5 7.5C16.5 7.5 10 8.5 6.5 12C3 15.5 2 22 2 22Z"/><path d="M12 12L19 5"/></svg>`
  },
  {
    id: "rose",
    name: "Sunset Rose",
    price: 200,
    desc: "A gorgeous sunset pink theme. Add warmth, romanticism, and playful energy to Novela.",
    bg: "#0c080d",
    accent: "#c04b89",
    icon: `<svg viewBox="0 0 24 24"><path d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78z"/></svg>`
  },
  {
    id: "gold",
    name: "Golden Sands",
    price: 250,
    desc: "A luxurious amber-gold variant. Elegant, brilliant, and designed for VIP authors.",
    bg: "#0d0c08",
    accent: "#f59e0b",
    icon: `<svg viewBox="0 0 24 24"><path d="M2 4L5 12H19L22 4L17 8L12 2L7 8L2 4Z"/><path d="M5 20H19V22H5V20Z"/></svg>`
  },
  {
    id: "amethyst",
    name: "Royal Amethyst",
    price: 300,
    desc: "A mystical theme driven by bright purple gemstones. Inspires creativity and mystery.",
    bg: "#09080e",
    accent: "#8b5cf6",
    icon: `<svg viewBox="0 0 24 24"><polygon points="12 2 22 8.5 12 22 2 8.5 12 2"/><polygon points="12 2 12 22"/></svg>`
  },
  {
    id: "crimson",
    name: "Crimson Vampire",
    price: 350,
    desc: "A deep gothic crimson red accent. Bold, intense, and perfect for horror or action writers.",
    bg: "#0b0606",
    accent: "#ef4444",
    icon: `<svg viewBox="0 0 24 24"><path d="M8.5 14.5A2.5 2.5 0 0 0 11 12c0-1.38-.5-2-1-3-1.072-2.143-.224-4.054 2-6 .5 2.5 2 4.9 4 6.5 2 1.6 3 3.5 3 5.5a7 7 0 1 1-14 0c0-1.153.433-2.294 1-3a2.5 2.5 0 0 0 2.5 2.5z"/></svg>`
  }
];

// Check Auth State on Page Load
onAuthStateChanged(auth, (user) => {
  if (user) {
    currentUser = user;
    loadStoreData();
  } else {
    // Blocks guest access
    window.location.href = "auth.html";
  }
});

// Load User profile & Theme inventory data
async function loadStoreData() {
  themesGrid.innerHTML = `<div class="dots-loader"><span></span><span></span><span></span></div>`;
  
  try {
    // 1. Get User EXP & Current Theme
    const userRef = doc(db, "users", currentUser.uid);
    const userSnap = await getDoc(userRef);
    
    if (userSnap.exists()) {
      const userData = userSnap.data();
      userExp = userData.exp || 0;
      equippedThemeId = localStorage.getItem("novela_active_theme") || "default";
      
      // Update display balance
      userExpDisplay.textContent = `${userExp} EXP`;
    }

    // 2. Fetch User Theme Inventory
    const inventoryRef = collection(db, "users", currentUser.uid, "themeInventory");
    const inventorySnap = await getDocs(inventoryRef);
    
    ownedThemes = ["default"]; // Reset to default
    inventorySnap.forEach((docSnap) => {
      ownedThemes.push(docSnap.id);
    });

    // 3. Render Themes Grid
    renderStoreGrid();

  } catch (error) {
    console.error("Error loading store data:", error);
    showToast("Failed to load store data", "error");
    themesGrid.innerHTML = `<div class="empty-state"><p>Error retrieving theme inventory details. Check network connection.</p></div>`;
  }
}


function renderStoreGrid() {
  themesGrid.innerHTML = "";

  THEMES_DATA.forEach((theme) => {
    const isEquipped = equippedThemeId === theme.id;
    const isOwned = ownedThemes.includes(theme.id);
    
    // Create card container
    const card = document.createElement("div");
    card.className = "theme-card";
    // Set customized CSS variable on the element to style the preview
    card.style.setProperty("--theme-accent", theme.accent);

    // Build Price Tag HTML
    let priceHTML = "";
    if (theme.price === 0) {
      priceHTML = `<span class="theme-price-badge free">Free</span>`;
    } else {
      priceHTML = `
        <span class="theme-price-badge">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor"><polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"/></svg>
          ${theme.price} EXP
        </span>
      `;
    }

    // Build Action Button HTML
    let actionBtnHTML = "";
    if (isEquipped) {
      actionBtnHTML = `<button class="btn-theme-action active" disabled>Equipped</button>`;
    } else if (isOwned) {
      actionBtnHTML = `<button class="btn-theme-action equip" data-id="${theme.id}">Equip</button>`;
    } else {
      actionBtnHTML = `<button class="btn-theme-action buy" data-id="${theme.id}" data-price="${theme.price}">Unlock</button>`;
    }

    // HTML Structure
    card.innerHTML = `
      <div class="theme-preview" style="background: linear-gradient(135deg, ${theme.bg} 0%, rgba(0,0,0,0.85) 100%);">
        <div class="theme-preview-overlay"></div>
        <div class="theme-preview-icon">
          ${theme.icon}
        </div>
      </div>
      <div class="theme-info">
        <div class="theme-meta">
          <h3 class="theme-name">${theme.name}</h3>
          <p class="theme-desc">${theme.desc}</p>
        </div>
        <div class="theme-footer">
          ${priceHTML}
          ${actionBtnHTML}
        </div>
      </div>
    `;

    // Event listener setup
    const actionBtn = card.querySelector(".btn-theme-action");
    if (actionBtn && !actionBtn.disabled) {
      actionBtn.addEventListener("click", () => {
        if (actionBtn.classList.contains("equip")) {
          equipTheme(theme.id);
        } else if (actionBtn.classList.contains("buy")) {
          purchaseTheme(theme);
        }
      });
    }

    themesGrid.appendChild(card);
  });
}

// Action: Equip Owned Theme
async function equipTheme(themeId) {
  try {
    showToast("Equipping theme...", "info", 1000);
    
    // Save active theme to localStorage instead of Firestore
    localStorage.setItem("novela_active_theme", themeId);
    equippedThemeId = themeId;
    
    // Apply theme changes to body instantly
    if (themeId && themeId !== "default") {
      document.body.className = `theme-${themeId}`;
    } else {
      document.body.className = "";
    }

    showToast("Theme equipped successfully!", "success");
    loadStoreData(); // Refresh UI layout state

  } catch (error) {
    console.error("Error equipping theme:", error);
    showToast("Failed to equip theme", "error");
  }
}

// Action: Purchase Theme via Firestore Transaction
async function purchaseTheme(theme) {
  if (userExp < theme.price) {
    showToast(`Insufficient EXP! You need ${theme.price - userExp} more EXP to unlock this theme.`, "warning");
    return;
  }

  const confirmPurchase = confirm(`Unlock "${theme.name}" for ${theme.price} EXP?`);
  if (!confirmPurchase) return;

  try {
    showToast("Processing transaction...", "info", 1500);

    await runTransaction(db, async (transaction) => {
      const userRef = doc(db, "users", currentUser.uid);
      const userSnap = await transaction.get(userRef);
      
      if (!userSnap.exists()) {
        throw new Error("User document does not exist");
      }

      const userData = userSnap.data();
      const currentExp = userData.exp || 0;

      if (currentExp < theme.price) {
        throw new Error("Insufficient EXP!");
      }

      // 1. Deduct EXP balance
      transaction.update(userRef, {
        exp: currentExp - theme.price
      });

      // 2. Add theme to inventory collection
      const inventoryDocRef = doc(db, "users", currentUser.uid, "themeInventory", theme.id);
      transaction.set(inventoryDocRef, {
        themeId: theme.id,
        ownedAt: serverTimestamp()
      });
    });

    showToast(`Successfully unlocked "${theme.name}"!`, "success");
    
    // Automatically equip the newly purchased theme
    await equipTheme(theme.id);

  } catch (error) {
    console.error("Purchase transaction failed:", error);
    showToast(`Transaction failed: ${error.message}`, "error");
  }
}
