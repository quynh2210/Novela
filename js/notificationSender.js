import {
  db,
  doc,
  getDoc,
  getDocs,
  addDoc,
  collection,
  query,
  where,
  serverTimestamp
} from "./firebase-config.js";

/**
 * Send a notification to a specific user.
 * @param {string} toUid   - UID of the recipient
 * @param {object} payload - { type, message, link, fromUid?, fromName?, fromAvatar?, coverUrl? }
 */
export async function sendNotification(toUid, payload) {
  if (!toUid || !payload) return;
  try {
    // Don't notify yourself
    const currentUser = (await import("./firebase-config.js")).auth.currentUser;
    if (currentUser && currentUser.uid === toUid) return;

    await addDoc(collection(db, "notifications"), {
      toUid,
      read: false,
      createdAt:serverTimestamp(),
      ...payload
    });
  } catch (err) {
    console.warn("[NotifSender] Failed to send notification:", err);
  }
}

/**
 * Notify all users who bookmarked a story about a new chapter.
 * Call this when a chapter is published.
 * @param {string} storyId
 * @param {string} storyTitle
 * @param {string} chapterTitle
 * @param {string} chapterId
 * @param {string} coverUrl
 */
export async function notifyBookmarkersNewChapter(storyId, storyTitle, chapterTitle, chapterId, coverUrl = "") {
  try {
    // Find all users who bookmarked this story
    // Bookmarks are stored as: users/{uid}/bookmarks/{storyId}
    // We need to query for all users that have this storyId bookmarked.
    // This requires a collection-group query on "bookmarks" subcollection.
    const bookmarksSnap = await getDocs(
      query(collection(db, "userBookmarks"), where("storyId", "==", storyId))
    );

    // Also check the subcollection pattern
    // Since Firebase doesn't directly support "find all users with subcollection doc X",
    // we use a separate flat collection "userBookmarks" that mirrors the subcollection.
    // If that collection doesn't exist yet, fall back gracefully.

 

    await Promise.all(promises);
  } catch (err) {
    console.warn("[NotifSender] notifyBookmarkersNewChapter error:", err);
  }
}

/**
 * Notify the story author when someone comments on their story.
 * @param {string} authorUid
 * @param {string} commenterName
 * @param {string} storyTitle
 * @param {string} storyId
 * @param {string} coverUrl
 */
export async function notifyStoryComment(authorUid, commenterName, storyTitle, storyId, coverUrl = "") {
  await sendNotification(authorUid, {
    type: "new_comment",
    message: `<strong>${commenterName}</strong> commented on your story "<strong>${storyTitle}</strong>"`,
    link: `story.html?id=${storyId}`,
    storyId,
    coverUrl,
    storyTitle
  });
}

/**
 * Notify the story author when someone comments on a specific chapter.
 * @param {string} authorUid
 * @param {string} commenterName
 * @param {string} storyTitle
 * @param {string} storyId
 * @param {string} chapterId
 * @param {string} chapterTitle
 * @param {string} coverUrl
 */
export async function notifyChapterComment(authorUid, commenterName, storyTitle, storyId, chapterId, chapterTitle = "", coverUrl = "") {
  await sendNotification(authorUid, {
    type: "new_comment",
    message: `<strong>${commenterName}</strong> commented on chapter "${chapterTitle || "a chapter"}" of <strong>${storyTitle}</strong>`,
    link: `reader.html?story=${storyId}&chapter=${chapterId}`,
    storyId,
    chapterId,
    coverUrl,
    storyTitle,
    chapterTitle
  });
}
