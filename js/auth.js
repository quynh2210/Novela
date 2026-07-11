import {
  auth,
  db,
  doc,
  getDoc,
  getDocs,
  setDoc,
  updateDoc,
  collection,
  query,
  where,
  limit,
  signInWithEmailAndPassword,
  createUserWithEmailAndPassword,
  updateProfile,
  GoogleAuthProvider,
  signInWithPopup,
  serverTimestamp
} from "./firebase-config.js";

import { showToast } from "./sidebar.js";

// DOM Elements
const loginForm = document.getElementById("login-form");
const registerForm = document.getElementById("register-form");
const authTitle = document.getElementById("auth-title");
const authSubtitle = document.getElementById("auth-subtitle-text");
const btnSwitchAuth = document.getElementById("btn-switch-auth");
const switchText = document.getElementById("switch-text");
const btnGoogleSignIn = document.getElementById("btn-google-signin");

// Form submit buttons for loaders
const btnLoginSubmit = document.getElementById("btn-login-submit");
const btnRegisterSubmit = document.getElementById("btn-register-submit");

let isLoginMode = true;

// 1. Toggle between Login and Register Mode
btnSwitchAuth.addEventListener("click", () => {
  isLoginMode = !isLoginMode;
  
  if (isLoginMode) {
    // Switch to Sign In
    registerForm.classList.remove("active");
    setTimeout(() => {
      registerForm.style.display = "none";
      loginForm.style.display = "flex";
      setTimeout(() => loginForm.classList.add("active"), 50);
    }, 250);
    
    authTitle.textContent = "Sign In";
    authSubtitle.textContent = "Welcome back! Please enter your details.";
    switchText.textContent = "Don't have an account?";
    btnSwitchAuth.textContent = "Sign up now";
  } else {
    // Switch to Sign Up
    loginForm.classList.remove("active");
    setTimeout(() => {
      loginForm.style.display = "none";
      registerForm.style.display = "flex";
      setTimeout(() => registerForm.classList.add("active"), 50);
    }, 250);

    authTitle.textContent = "Sign Up";
    authSubtitle.textContent = "Create an account to start reading and writing!";
    switchText.textContent = "Already have an account?";
    btnSwitchAuth.textContent = "Sign in now";
  }
});

// Helper: Show Loading state on submit buttons
function setButtonLoading(button, isLoading, textDefault) {
  if (isLoading) {
    button.disabled = true;
    button.innerHTML = `<div class="dots-loader"><span></span><span></span><span></span></div>`;
  } else {
    button.disabled = false;
    button.innerHTML = `<span>${textDefault}</span>`;
  }
}

// Helper: Check if a username is already occupied
async function isUsernameTaken(username) {
  try {
    const usersRef = collection(db, "users");
    const q = query(usersRef, where("username", "==", username), limit(1));
    const querySnapshot = await getDocs(q);
    return !querySnapshot.empty;
  } catch (error) {
      console.warn("Username unique-check failed (Firestore security rules might restrict guest reads). Proceeding with registration. Error:", error);
      return false;
  }
}

// Helper: Generates a unique username automatically for Google users
async function generateUniqueUsername(baseString) {
  let baseUsername = baseString
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9_]/g, "");

  if (baseUsername.length < 3) {
    baseUsername = "user_" + Math.random().toString(36).substring(2, 7);
  }

  if (baseUsername.length > 12) {
    baseUsername = baseUsername.substring(0, 12);
  }

  let username = baseUsername;
  let isTaken = await isUsernameTaken(username);
  let counter = 1;

  while (isTaken) {
    username = `${baseUsername}_${counter}`;
    isTaken = await isUsernameTaken(username);
    counter++;
  }

  return username;
}

// 2. Sign Up Handler (Email/Password)
registerForm.addEventListener("submit", async (e) => {
  e.preventDefault();
  
  const displayName = document.getElementById("register-displayname").value.trim();
  const username = document.getElementById("register-username").value.trim().toLowerCase();
  const email = document.getElementById("register-email").value.trim();
  const password = document.getElementById("register-password").value;

  const usernameRegex = /^[a-zA-Z0-9_]{3,15}$/;
  if (!usernameRegex.test(username)) {
    showToast("Username must be 3-15 characters, alphanumeric/underscores only.", "error");
    return;
  }

  setButtonLoading(btnRegisterSubmit, true, "Create Account");

  try {
    // A. Verify uniqueness (if possible under security rules)
    const taken = await isUsernameTaken(username);
    if (taken) {
      showToast("This username is already taken. Please choose another.", "error");
      setButtonLoading(btnRegisterSubmit, false, "Create Account");
      return;
    }

    // B. Create account in Firebase Auth
    const userCredential = await createUserWithEmailAndPassword(auth, email, password);
    const user = userCredential.user;

    // C. Update DisplayName in Auth profile
    await updateProfile(user, { displayName: displayName });

    // D. Write user document to Firestore
    try {
      const userDocRef = doc(db, "users", user.uid);
      await setDoc(userDocRef, {
        uid: user.uid,
        username: username,
        displayName: displayName,
        email: email,
        avatarUrl: "img/default-avatar.jpg",
        bio: "",
        role: "user",
        exp: 0,
        themeId: "default",
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
        lastLoginAt: serverTimestamp(),
        followersCount: 0,
        followingCount: 0,
        storiesCount: 0,
        bookmarksCount: 0
      });
    } catch (dbError) {
      console.error("Firestore database profile creation failed:", dbError);
      // Inform the developer that Firestore rules blocked writing
      showToast(`Auth successful, but Firestore profile failed: ${dbError.message}`, "warning", 6000);
      setButtonLoading(btnRegisterSubmit, false, "Create Account");
      return;
    }

    showToast("Registration successful!", "success");
    setTimeout(() => {
      window.location.href = "index.html";
    }, 1500);

  } catch (error) {
    console.error("Auth Sign Up Error:", error);
    let errorMsg = `SignUp Failed: ${error.message}`;
    
    if (error.code === "auth/email-already-in-use") {
      errorMsg = "This email is already in use by another account.";
    } else if (error.code === "auth/invalid-email") {
      errorMsg = "Invalid email format.";
    } else if (error.code === "auth/weak-password") {
      errorMsg = "Password is too weak. Must be at least 6 characters.";
    }
    
    showToast(errorMsg, "error");
    setButtonLoading(btnRegisterSubmit, false, "Create Account");
  }
});

// 3. Sign In Handler (Email/Password)
loginForm.addEventListener("submit", async (e) => {
  e.preventDefault();
  
  const email = document.getElementById("login-email").value.trim();
  const password = document.getElementById("login-password").value;

  setButtonLoading(btnLoginSubmit, true, "Sign In");

  try {
    const userCredential = await signInWithEmailAndPassword(auth, email, password);
    const user = userCredential.user;

    // Sync lastLoginAt to Firestore
    try {
      const userDocRef = doc(db, "users", user.uid);
      const userSnap = await getDoc(userDocRef);
      if (userSnap.exists()) {
        await updateDoc(userDocRef, {
          lastLoginAt: serverTimestamp()
        });
      } else {
        // Automatically create missing document
        const tempUsername = await generateUniqueUsername(user.displayName || email.split("@")[0]);
        await setDoc(userDocRef, {
          uid: user.uid,
          username: tempUsername,
          displayName: user.displayName || "Member",
          email: user.email,
          avatarUrl: user.photoURL || "img/default-avatar.jpg",
          bio: "",
          role: "user",
          exp: 0,
          themeId: "default",
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
          lastLoginAt: serverTimestamp(),
          followersCount: 0,
          followingCount: 0,
          storiesCount: 0,
          bookmarksCount: 0
        });
      }
    } catch (dbError) {
      console.warn("Could not sync profile to Firestore (likely Security Rules restriction):", dbError);
    }

    showToast("Signed in successfully!", "success");
    setTimeout(() => {
      window.location.href = "index.html";
    }, 1500);

  } catch (error) {
    console.error("Auth Sign In Error:", error);
    let errorMsg = `SignIn Failed: ${error.message}`;
    
    if (error.code === "auth/invalid-credential" || error.code === "auth/wrong-password" || error.code === "auth/user-not-found") {
      errorMsg = "Incorrect email or password.";
    } else if (error.code === "auth/too-many-requests") {
      errorMsg = "Access to this account has been temporarily disabled due to many failed login attempts.";
    }
    
    showToast(errorMsg, "error");
    setButtonLoading(btnLoginSubmit, false, "Sign In");
  }
});

// 4. Google Sign-In Handler
btnGoogleSignIn.addEventListener("click", async () => {
  const provider = new GoogleAuthProvider();
  
  try {
    const result = await signInWithPopup(auth, provider);
    const user = result.user;

    try {
      const userDocRef = doc(db, "users", user.uid);
      const userSnap = await getDoc(userDocRef);

      if (!userSnap.exists()) {
        const autoUsername = await generateUniqueUsername(user.displayName || "user");

        await setDoc(userDocRef, {
          uid: user.uid,
          username: autoUsername,
          displayName: user.displayName || "Google Member",
          email: user.email,
          avatarUrl: user.photoURL || "img/default-avatar.jpg",
          bio: "",
          role: "user",
          exp: 0,
          themeId: "default",
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
          lastLoginAt: serverTimestamp(),
          followersCount: 0,
          followingCount: 0,
          storiesCount: 0,
          bookmarksCount: 0
        });
        showToast("Google account linked successfully!", "success");
      } else {
        await updateDoc(userDocRef, {
          lastLoginAt: serverTimestamp(),
          avatarUrl: user.photoURL || userSnap.data().avatarUrl
        });
        showToast("Signed in with Google successfully!", "success");
      }
    } catch (dbError) {
      console.error("Firestore sync error with Google user:", dbError);
      showToast(`Logged in, but Firestore profile sync failed: ${dbError.message}`, "warning", 6000);
    }

    setTimeout(() => {
      window.location.href = "index.html";
    }, 1500);

  } catch (error) {
    console.error("Google Sign-In Error:", error);
    let errorMsg = `Google Login Failed: ${error.message}`;
    
    if (error.code === "auth/popup-closed-by-user") {
      errorMsg = "Sign-in popup closed before completion.";
    } else if (error.code === "auth/cancelled-popup-request") {
      errorMsg = "Login request cancelled.";
    }
    
    showToast(errorMsg, "error");
  }
});
