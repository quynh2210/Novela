import { initializeApp } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js";
import { getAnalytics } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-analytics.js";

// Import các hàm cần thiết cho Auth (Xác thực)
import { 
  getAuth, 
  signInWithEmailAndPassword, 
  createUserWithEmailAndPassword, 
  signOut, 
  onAuthStateChanged,
  GoogleAuthProvider,
  signInWithPopup,
  updateProfile
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js";

// Import các hàm cần thiết cho Firestore (Database)
import { 
  getFirestore, 
  doc, 
  setDoc, 
  getDoc, 
  getDocs,
  updateDoc, 
  deleteDoc,
  collection, 
  addDoc, 
  onSnapshot, 
  query, 
  where, 
  orderBy, 
  limit, 
  increment, 
  serverTimestamp, 
  arrayUnion, 
  arrayRemove,
  runTransaction
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";

// Import các hàm cần thiết cho Storage (Lưu trữ ảnh bìa, avatar)
import { 
  getStorage, 
  ref, 
  uploadBytes, 
  getDownloadURL,
  deleteObject
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-storage.js";

// Cấu hình Firebase mà bạn cung cấp
const firebaseConfig = {
  apiKey: "AIzaSyAOIyGpQgZWOkhMGJRQf_WJBUP2waH0APg",
  authDomain: "novela-cead3.firebaseapp.com",
  projectId: "novela-cead3",
  storageBucket: "novela-cead3.firebasestorage.app",
  messagingSenderId: "598264317031",
  appId: "1:598264317031:web:3beaaaba2101f9297e00c2",
  measurementId: "G-BVGN4RRHLB"
};

// Khởi tạo ứng dụng Firebase
const app = initializeApp(firebaseConfig);
const analytics = getAnalytics(app);

// Khởi tạo các dịch vụ
const auth = getAuth(app);
const db = getFirestore(app);
const storage = getStorage(app);

// Export các instances và các hàm helper để các trang HTML khác chỉ cần import từ file này
export {
  app,
  analytics,
  auth,
  db,
  storage,
  
  // Auth Helpers
  signInWithEmailAndPassword,
  createUserWithEmailAndPassword,
  signOut,
  onAuthStateChanged,
  GoogleAuthProvider,
  signInWithPopup,
  updateProfile,
  
  // Firestore Helpers
  doc,
  setDoc,
  getDoc,
  getDocs,
  updateDoc,
  deleteDoc,
  collection,
  addDoc,
  onSnapshot,
  query,
  where,
  orderBy,
  limit,
  increment,
  serverTimestamp,
  arrayUnion,
  arrayRemove,
  runTransaction,
  
  // Storage Helpers
  ref,
  uploadBytes,
  getDownloadURL,
  deleteObject
};
