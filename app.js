/* =========================================================
   LUMEN — app.js
   Private photo-sharing SPA powered by Firebase v10+
   ========================================================= */

/* ---------------------------------------------------------
   🔥 FIREBASE CONFIG — REPLACE WITH YOUR OWN PROJECT KEYS
   Get these from: Firebase Console → Project Settings → General
   --------------------------------------------------------- */
const firebaseConfig = {
  apiKey: "AIzaSyBiJkZQ8irLXMztEPfuR7QBfOLalrbr7fs",
  authDomain: "puw-site.firebaseapp.com",
  projectId: "puw-site",
  storageBucket: "puw-site.firebasestorage.app",
  messagingSenderId: "478449023746",
  appId: "1:478449023746:web:3ab48e3f248ee45a05601b",
  measurementId: "G-M91N0RNBDM"
};


/* ---------------------------------------------------------
   Firebase SDK imports (v10, modular, via CDN — no npm needed)
   --------------------------------------------------------- */
import { initializeApp } from "https://www.gstatic.com/firebasejs/10.13.0/firebase-app.js";
import {
  getAuth,
  onAuthStateChanged,
  signInWithEmailAndPassword,
  createUserWithEmailAndPassword,
  signOut,
} from "https://www.gstatic.com/firebasejs/10.13.0/firebase-auth.js";
import {
  getFirestore,
  collection,
  addDoc,
  deleteDoc,
  doc,
  query,
  where,
  orderBy,
  limit,
  onSnapshot,
  serverTimestamp,
  getDocs,
  getCountFromServer,
} from "https://www.gstatic.com/firebasejs/10.13.0/firebase-firestore.js";
import {
  getStorage,
  ref,
  uploadBytes,
  getDownloadURL,
  deleteObject,
} from "https://www.gstatic.com/firebasejs/10.13.0/firebase-storage.js";

const app = initializeApp(firebaseConfig);
const auth = getAuth(app);
const db = getFirestore(app);
const storage = getStorage(app);

/* ===========================================================
   DOM REFERENCES
   =========================================================== */
const $ = (id) => document.getElementById(id);

const initialLoader = $("initial-loader");
const authView = $("auth-view");
const appShell = $("app-shell");

const authForm = $("auth-form");
const authEmail = $("auth-email");
const authPassword = $("auth-password");
const authError = $("auth-error");
const authSubmit = $("auth-submit");
const authTitle = $("auth-title");
const authSubtitle = $("auth-subtitle");
const authToggleText = $("auth-toggle-text");
const authToggleBtn = $("auth-toggle-btn");

const backBtn = $("back-btn");
const viewTitle = $("view-title");
const viewSubtitle = $("view-subtitle");
const newAlbumBtn = $("new-album-btn");
const emptyNewAlbumBtn = $("empty-new-album-btn");

const userAvatarBtn = $("user-avatar-btn");
const userDropdown = $("user-dropdown");
const userEmailLabel = $("user-email");
const signOutBtn = $("sign-out-btn");

const dashboardView = $("dashboard-view");
const albumView = $("album-view");
const albumsGrid = $("albums-grid");
const albumsSkeleton = $("albums-skeleton");
const albumsEmpty = $("albums-empty");

const dropzone = $("dropzone");
const fileInput = $("file-input");
const browseBtn = $("browse-btn");
const uploadQueue = $("upload-queue");
const photosGrid = $("photos-grid");
const photosSkeleton = $("photos-skeleton");
const photosEmpty = $("photos-empty");

const albumModal = $("album-modal");
const albumForm = $("album-form");
const albumNameInput = $("album-name-input");
const albumModalCancel = $("album-modal-cancel");
const albumModalSubmit = $("album-modal-submit");

const confirmModal = $("confirm-modal");
const confirmTitle = $("confirm-title");
const confirmMessage = $("confirm-message");
const confirmCancelBtn = $("confirm-cancel");
const confirmOkBtn = $("confirm-ok");

const lightbox = $("lightbox");
const lightboxImg = $("lightbox-img");
const lightboxClose = $("lightbox-close");

const toastContainer = $("toast-container");

/* ===========================================================
   STATE
   =========================================================== */
let currentUser = null;
let isSignUpMode = false;
let unsubscribeAlbums = null;
let unsubscribePhotos = null;
let currentAlbum = null; // { id, name }
let authResolvedOnce = false;
let dragCounter = 0; // robust drag-enter/leave tracking (avoids flicker on child elements)

const MAX_UPLOAD_SIZE_MB = 25;

/* ===========================================================
   TOASTS
   =========================================================== */
function showToast(message, type = "default") {
  const toast = document.createElement("div");
  toast.className = `toast ${type}`;
  toast.innerHTML = `<span class="toast-dot"></span><span>${escapeHtml(message)}</span>`;
  toastContainer.appendChild(toast);
  setTimeout(() => {
    toast.classList.add("leaving");
    setTimeout(() => toast.remove(), 260);
  }, 3200);
}

function escapeHtml(str) {
  const div = document.createElement("div");
  div.textContent = str;
  return div.innerHTML;
}

/* ===========================================================
   CUSTOM CONFIRM MODAL (replaces native browser confirm())
   =========================================================== */
function askConfirm({ title = "Are you sure?", message = "This action can't be undone.", confirmLabel = "Delete" } = {}) {
  return new Promise((resolve) => {
    confirmTitle.textContent = title;
    confirmMessage.textContent = message;
    confirmOkBtn.textContent = confirmLabel;
    confirmModal.hidden = false;

    const cleanup = (result) => {
      confirmModal.hidden = true;
      confirmOkBtn.removeEventListener("click", onOk);
      confirmCancelBtn.removeEventListener("click", onCancel);
      confirmModal.removeEventListener("click", onOverlay);
      resolve(result);
    };
    const onOk = () => cleanup(true);
    const onCancel = () => cleanup(false);
    const onOverlay = (e) => { if (e.target === confirmModal) cleanup(false); };

    confirmOkBtn.addEventListener("click", onOk);
    confirmCancelBtn.addEventListener("click", onCancel);
    confirmModal.addEventListener("click", onOverlay);
    setTimeout(() => confirmOkBtn.focus(), 30);
  });
}

/* ===========================================================
   AUTH
   =========================================================== */
function setAuthMode(signUp) {
  isSignUpMode = signUp;
  authTitle.textContent = signUp ? "Create your account" : "Welcome back";
  authSubtitle.textContent = signUp
    ? "Set up your private space in seconds."
    : "Sign in to your private album space.";
  authSubmit.querySelector(".btn-label").textContent = signUp ? "Create account" : "Sign in";
  authToggleText.textContent = signUp ? "Already have an account?" : "Don't have an account?";
  authToggleBtn.textContent = signUp ? "Sign in" : "Create one";
  authError.hidden = true;
}

authToggleBtn.addEventListener("click", () => setAuthMode(!isSignUpMode));

authForm.addEventListener("submit", async (e) => {
  e.preventDefault();
  const email = authEmail.value.trim();
  const password = authPassword.value;

  authError.hidden = true;
  setButtonLoading(authSubmit, true);

  try {
    if (isSignUpMode) {
      await createUserWithEmailAndPassword(auth, email, password);
    } else {
      await signInWithEmailAndPassword(auth, email, password);
    }
  } catch (err) {
    authError.textContent = friendlyAuthError(err);
    authError.hidden = false;
  } finally {
    setButtonLoading(authSubmit, false);
  }
});

function friendlyAuthError(err) {
  const code = err.code || "";
  if (code.includes("email-already-in-use")) return "That email is already registered. Try signing in instead.";
  if (code.includes("invalid-credential") || code.includes("wrong-password") || code.includes("user-not-found"))
    return "Incorrect email or password.";
  if (code.includes("weak-password")) return "Password should be at least 6 characters.";
  if (code.includes("invalid-email")) return "That email address doesn't look right.";
  return "Something went wrong. Please try again.";
}

function setButtonLoading(btn, loading) {
  btn.disabled = loading;
  btn.querySelector(".btn-label").hidden = loading;
  const spinner = btn.querySelector(".btn-spinner");
  if (spinner) spinner.hidden = !loading;
}

signOutBtn.addEventListener("click", () => signOut(auth));

userAvatarBtn.addEventListener("click", (e) => {
  e.stopPropagation();
  userDropdown.hidden = !userDropdown.hidden;
});
document.addEventListener("click", () => (userDropdown.hidden = true));

onAuthStateChanged(auth, (user) => {
  currentUser = user;
  if (user) {
    authView.hidden = true;
    appShell.hidden = false;
    userEmailLabel.textContent = user.email;
    userAvatarBtn.textContent = (user.email || "?").charAt(0).toUpperCase();
    showDashboard();
  } else {
    appShell.hidden = true;
    authView.hidden = false;
    if (unsubscribeAlbums) unsubscribeAlbums();
    if (unsubscribePhotos) unsubscribePhotos();
  }

  if (!authResolvedOnce) {
    authResolvedOnce = true;
    initialLoader.classList.add("hidden");
    setTimeout(() => (initialLoader.hidden = true), 400);
  }
});

/* ===========================================================
   NAVIGATION / VIEW SWITCHING
   =========================================================== */
function showDashboard() {
  currentAlbum = null;
  if (unsubscribePhotos) unsubscribePhotos();

  albumView.hidden = true;
  dashboardView.hidden = false;
  backBtn.hidden = true;
  newAlbumBtn.hidden = false;
  viewTitle.textContent = "Your Albums";
  viewSubtitle.textContent = "Everything you've shared, in one place.";

  loadAlbums();
}

function showAlbum(album) {
  currentAlbum = album;
  if (unsubscribeAlbums) unsubscribeAlbums();

  dashboardView.hidden = true;
  albumView.hidden = false;
  backBtn.hidden = false;
  newAlbumBtn.hidden = true;
  viewTitle.textContent = album.name;
  viewSubtitle.textContent = "Drop in new photos or browse what's here.";

  loadPhotos(album.id);
}

backBtn.addEventListener("click", showDashboard);

/* ===========================================================
   ALBUMS — Firestore
   =========================================================== */
function loadAlbums() {
  albumsSkeleton.hidden = false;
  albumsGrid.hidden = true;
  albumsEmpty.hidden = true;

  const q = query(collection(db, "albums"), orderBy("createdAt", "desc"));

  unsubscribeAlbums = onSnapshot(
    q,
    (snapshot) => {
      albumsSkeleton.hidden = true;
      albumsGrid.hidden = false;

      const albums = snapshot.docs.map((d) => ({ id: d.id, ...d.data() }));

      if (albums.length === 0) {
        albumsEmpty.hidden = false;
        albumsGrid.innerHTML = "";
        return;
      }

      albumsEmpty.hidden = true;
      renderAlbums(albums);
    },
    (err) => {
      console.error(err);
      albumsSkeleton.hidden = true;
      showToast(friendlyFirestoreError(err, "albums"), "error");
    }
  );
}

/** Firestore throws a specific error when a query needs a composite index
 *  that hasn't been created yet — surface that clearly instead of a generic failure. */
function friendlyFirestoreError(err, context) {
  const msg = (err && err.message) || "";
  if (msg.includes("index")) {
    console.warn(
      `Firestore needs a composite index for this query. Firebase usually logs a direct ` +
      `"create it here" link in the console above — click it once and the query will work from then on.`
    );
    return "This view needs a one-time Firestore index. Check the browser console for a setup link.";
  }
  return `Couldn't load ${context}. Check your connection.`;
}

/** Deterministic hue from a string, so each empty album gets its own
 *  distinct gradient rather than an identical generic placeholder. */
function hueFromString(str) {
  let hash = 0;
  for (let i = 0; i < str.length; i++) hash = str.charCodeAt(i) + ((hash << 5) - hash);
  return Math.abs(hash) % 360;
}

function renderAlbums(albums) {
  albumsGrid.innerHTML = "";
  albums.forEach((album, i) => {
    const card = document.createElement("div");
    card.className = "album-card";
    card.style.animationDelay = `${Math.min(i * 40, 300)}ms`;
    card.tabIndex = 0;
    card.setAttribute("role", "button");
    card.setAttribute("aria-label", `Open album ${album.name}`);

    const createdDate = album.createdAt?.toDate
      ? album.createdAt.toDate().toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" })
      : "Just now";

    const hue = hueFromString(album.name || album.id);
    const gradient = `linear-gradient(135deg, hsla(${hue}, 70%, 60%, 0.35), hsla(${(hue + 40) % 360}, 60%, 30%, 0.9))`;

    card.innerHTML = `
      <div class="album-card-cover" style="background:${gradient}">
        <svg width="30" height="30" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.4">
          <rect x="3" y="3" width="18" height="18" rx="2"/><circle cx="8.5" cy="8.5" r="1.5"/><path d="M21 15l-5-5L5 21"/>
        </svg>
      </div>
      <div class="album-card-overlay"></div>
      <span class="album-card-badge" hidden></span>
      <button class="album-card-delete icon-btn" title="Delete album" aria-label="Delete album">
        <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M3 6h18M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2m3 0-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"/></svg>
      </button>
      <div class="album-card-body">
        <div>
          <p class="album-card-name">${escapeHtml(album.name)}</p>
          <p class="album-card-meta">${createdDate}</p>
        </div>
      </div>
    `;

    const openAlbum = () => showAlbum(album);
    card.addEventListener("click", openAlbum);
    card.addEventListener("keydown", (e) => {
      if (e.key === "Enter" || e.key === " ") {
        e.preventDefault();
        openAlbum();
      }
    });
    card.querySelector(".album-card-delete").addEventListener("click", (e) => {
      e.stopPropagation();
      handleDeleteAlbum(album);
    });

    albumsGrid.appendChild(card);
    hydrateAlbumCard(card, album);
  });
}

/** Fills in a real cover photo + live photo count for an album card,
 *  without blocking the initial (fast) album list render. */
async function hydrateAlbumCard(card, album) {
  try {
    const photosRef = collection(db, "photos");
    const albumQuery = query(photosRef, where("albumId", "==", album.id));

    const [countSnap, coverSnap] = await Promise.all([
      getCountFromServer(albumQuery),
      getDocs(query(albumQuery, orderBy("uploadedAt", "desc"), limit(1))),
    ]);

    const count = countSnap.data().count;
    const badge = card.querySelector(".album-card-badge");
    if (count > 0) {
      badge.textContent = `${count} photo${count === 1 ? "" : "s"}`;
      badge.hidden = false;
    }

    if (!coverSnap.empty) {
      const coverUrl = coverSnap.docs[0].data().imageUrl;
      const coverEl = card.querySelector(".album-card-cover");
      coverEl.innerHTML = `<img src="${coverUrl}" alt="" loading="lazy" />`;
      const img = coverEl.querySelector("img");
      img.addEventListener("load", () => img.classList.add("loaded"));
    }
  } catch (err) {
    // Non-critical: the card still works fine with its placeholder gradient.
    console.warn("Couldn't hydrate album card preview:", err);
  }
}

async function handleDeleteAlbum(album) {
  const confirmed = await askConfirm({
    title: `Delete "${album.name}"?`,
    message: "This will permanently remove the album and every photo inside it.",
    confirmLabel: "Delete album",
  });
  if (!confirmed) return;

  try {
    // Delete all photos in the album first (Storage + Firestore)
    const photosSnap = await getDocs(query(collection(db, "photos"), where("albumId", "==", album.id)));
    const deletions = photosSnap.docs.map(async (photoDoc) => {
      const data = photoDoc.data();
      try {
        if (data.storagePath) await deleteObject(ref(storage, data.storagePath));
      } catch (e) {
        console.warn("Storage file missing or already deleted:", e);
      }
      await deleteDoc(doc(db, "photos", photoDoc.id));
    });
    await Promise.all(deletions);

    await deleteDoc(doc(db, "albums", album.id));
    showToast(`"${album.name}" deleted`, "success");
  } catch (err) {
    console.error(err);
    showToast("Couldn't delete album. Please try again.", "error");
  }
}

/* ---- Create album modal ---- */
function openAlbumModal() {
  albumModal.hidden = false;
  albumNameInput.value = "";
  setTimeout(() => albumNameInput.focus(), 50);
}
function closeAlbumModal() {
  albumModal.hidden = true;
}

newAlbumBtn.addEventListener("click", openAlbumModal);
emptyNewAlbumBtn.addEventListener("click", openAlbumModal);
albumModalCancel.addEventListener("click", closeAlbumModal);
albumModal.addEventListener("click", (e) => {
  if (e.target === albumModal) closeAlbumModal();
});

albumForm.addEventListener("submit", async (e) => {
  e.preventDefault();
  const name = albumNameInput.value.trim();
  if (!name) return;

  setButtonLoading(albumModalSubmit, true);
  try {
    await addDoc(collection(db, "albums"), {
      name,
      createdBy: currentUser.uid,
      createdAt: serverTimestamp(),
    });
    closeAlbumModal();
    showToast("Album created", "success");
  } catch (err) {
    console.error(err);
    showToast("Couldn't create album. Please try again.", "error");
  } finally {
    setButtonLoading(albumModalSubmit, false);
  }
});

/* ===========================================================
   PHOTOS — Firestore + Storage
   =========================================================== */
function loadPhotos(albumId) {
  photosSkeleton.hidden = false;
  photosGrid.hidden = true;
  photosEmpty.hidden = true;

  const q = query(collection(db, "photos"), where("albumId", "==", albumId), orderBy("uploadedAt", "desc"));

  unsubscribePhotos = onSnapshot(
    q,
    (snapshot) => {
      photosSkeleton.hidden = true;
      photosGrid.hidden = false;

      const photos = snapshot.docs.map((d) => ({ id: d.id, ...d.data() }));

      if (photos.length === 0) {
        photosEmpty.hidden = false;
        photosGrid.innerHTML = "";
        return;
      }

      photosEmpty.hidden = true;
      renderPhotos(photos);
    },
    (err) => {
      console.error(err);
      photosSkeleton.hidden = true;
      showToast(friendlyFirestoreError(err, "photos"), "error");
    }
  );
}

function renderPhotos(photos) {
  photosGrid.innerHTML = "";
  photos.forEach((photo, i) => {
    const card = document.createElement("div");
    card.className = "photo-card";
    card.style.animationDelay = `${Math.min(i * 30, 300)}ms`;
    card.dataset.photoId = photo.id;

    card.innerHTML = `
      <img src="${photo.imageUrl}" alt="Uploaded photo" loading="lazy" tabindex="0" role="button" aria-label="View full-size photo" />
      <div class="photo-card-actions">
        <button class="photo-action-btn" title="Download" aria-label="Download photo">
          <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3v12m0 0-4-4m4 4 4-4"/><path d="M4 17v2a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-2"/></svg>
        </button>
        <button class="photo-action-btn danger" title="Delete" aria-label="Delete photo">
          <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M3 6h18M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2m3 0-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"/></svg>
        </button>
      </div>
    `;

    const imgEl = card.querySelector("img");
    imgEl.addEventListener("load", () => imgEl.classList.add("loaded"));
    if (imgEl.complete) imgEl.classList.add("loaded");
    imgEl.addEventListener("click", () => openLightbox(photo.imageUrl));
    imgEl.addEventListener("keydown", (e) => {
      if (e.key === "Enter" || e.key === " ") {
        e.preventDefault();
        openLightbox(photo.imageUrl);
      }
    });
    card.querySelector(".photo-action-btn:not(.danger)").addEventListener("click", (e) => {
      e.stopPropagation();
      downloadPhoto(photo);
    });
    card.querySelector(".photo-action-btn.danger").addEventListener("click", (e) => {
      e.stopPropagation();
      handleDeletePhoto(photo, card);
    });

    photosGrid.appendChild(card);
  });
}

async function downloadPhoto(photo) {
  try {
    const response = await fetch(photo.imageUrl);
    const blob = await response.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = photo.storagePath ? photo.storagePath.split("/").pop() : "photo.jpg";
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  } catch (err) {
    console.error(err);
    showToast("Couldn't download photo.", "error");
  }
}

async function handleDeletePhoto(photo, cardEl) {
  const confirmed = await askConfirm({
    title: "Delete this photo?",
    message: "This will permanently remove it from the album.",
    confirmLabel: "Delete photo",
  });
  if (!confirmed) return;

  cardEl.classList.add("removing");

  try {
    if (photo.storagePath) {
      await deleteObject(ref(storage, photo.storagePath));
    }
    await deleteDoc(doc(db, "photos", photo.id));
    showToast("Photo deleted", "success");
  } catch (err) {
    console.error(err);
    cardEl.classList.remove("removing");
    showToast("Couldn't delete photo. Please try again.", "error");
  }
}

/* ---- Lightbox ---- */
function openLightbox(src) {
  lightboxImg.src = src;
  lightbox.hidden = false;
}
function closeLightbox() {
  lightbox.hidden = true;
  lightboxImg.src = "";
}
lightboxClose.addEventListener("click", closeLightbox);
lightbox.addEventListener("click", (e) => {
  if (e.target === lightbox) closeLightbox();
});
document.addEventListener("keydown", (e) => {
  if (e.key === "Escape") {
    if (!lightbox.hidden) closeLightbox();
    if (!albumModal.hidden) closeAlbumModal();
    if (!confirmModal.hidden) confirmCancelBtn.click();
    if (!userDropdown.hidden) userDropdown.hidden = true;
  }
});

/* ===========================================================
   IMAGE COMPRESSION (Canvas) — keeps uploads small & fast
   =========================================================== */
function compressImage(file, { maxDimension = 1920, quality = 0.8 } = {}) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error("Couldn't read file"));
    reader.onload = (e) => {
      const img = new Image();
      img.onerror = () => reject(new Error("Couldn't decode image"));
      img.onload = () => {
        let { width, height } = img;

        if (width > maxDimension || height > maxDimension) {
          if (width > height) {
            height = Math.round((height * maxDimension) / width);
            width = maxDimension;
          } else {
            width = Math.round((width * maxDimension) / height);
            height = maxDimension;
          }
        }

        const canvas = document.createElement("canvas");
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext("2d");
        ctx.imageSmoothingQuality = "high";
        ctx.drawImage(img, 0, 0, width, height);

        canvas.toBlob(
          (blob) => {
            if (!blob) return reject(new Error("Compression failed"));
            resolve(blob);
          },
          "image/jpeg",
          quality
        );
      };
      img.src = e.target.result;
    };
    reader.readAsDataURL(file);
  });
}

/* ===========================================================
   UPLOAD — Drag & Drop + Click-to-browse
   =========================================================== */
browseBtn.addEventListener("click", (e) => {
  e.stopPropagation();
  fileInput.click();
});
dropzone.addEventListener("click", () => fileInput.click());

fileInput.addEventListener("change", (e) => {
  handleFiles(Array.from(e.target.files));
  fileInput.value = "";
});

// A simple enter/leave counter is the standard robust fix for the classic
// "dragleave fires when passing over a child element" flicker bug.
dropzone.addEventListener("dragenter", (e) => {
  e.preventDefault();
  e.stopPropagation();
  dragCounter++;
  dropzone.classList.add("drag-active");
});

dropzone.addEventListener("dragover", (e) => {
  e.preventDefault();
  e.stopPropagation();
});

dropzone.addEventListener("dragleave", (e) => {
  e.preventDefault();
  e.stopPropagation();
  dragCounter--;
  if (dragCounter <= 0) {
    dragCounter = 0;
    dropzone.classList.remove("drag-active");
  }
});

dropzone.addEventListener("drop", (e) => {
  e.preventDefault();
  e.stopPropagation();
  dragCounter = 0;
  dropzone.classList.remove("drag-active");
  const files = Array.from(e.dataTransfer.files).filter((f) => f.type.startsWith("image/"));
  if (files.length) handleFiles(files);
});

// Guard the rest of the page: dropping a file outside the dropzone should
// never make the browser navigate away and lose the app state.
window.addEventListener("dragover", (e) => e.preventDefault());
window.addEventListener("drop", (e) => e.preventDefault());

function handleFiles(files) {
  const imageFiles = files.filter((f) => f.type.startsWith("image/"));
  if (!imageFiles.length) {
    showToast("Please choose image files only.", "error");
    return;
  }

  const tooLarge = imageFiles.filter((f) => f.size > MAX_UPLOAD_SIZE_MB * 1024 * 1024);
  const okFiles = imageFiles.filter((f) => f.size <= MAX_UPLOAD_SIZE_MB * 1024 * 1024);

  if (tooLarge.length) {
    showToast(`${tooLarge.length} file${tooLarge.length > 1 ? "s were" : " was"} over ${MAX_UPLOAD_SIZE_MB}MB and skipped.`, "error");
  }

  okFiles.forEach(uploadFile);
}

async function uploadFile(file) {
  if (!currentAlbum) return;

  const itemEl = document.createElement("div");
  itemEl.className = "upload-item";
  const localPreview = URL.createObjectURL(file);
  itemEl.innerHTML = `
    <img class="upload-item-thumb" src="${localPreview}" alt="" />
    <div class="upload-item-info">
      <p class="upload-item-name">${escapeHtml(file.name)}</p>
      <div class="upload-item-bar"><div class="upload-item-bar-fill" style="width:8%"></div></div>
    </div>
    <span class="upload-item-status">Optimizing…</span>
  `;
  uploadQueue.appendChild(itemEl);

  const bar = itemEl.querySelector(".upload-item-bar-fill");
  const status = itemEl.querySelector(".upload-item-status");

  try {
    const compressedBlob = await compressImage(file);
    bar.style.width = "45%";
    status.textContent = "Uploading…";

    const timestamp = Date.now();
    const safeName = file.name.replace(/[^a-zA-Z0-9.\-_]/g, "_");
    const storagePath = `albums/${currentAlbum.id}/${timestamp}_${safeName}`;
    const storageRef = ref(storage, storagePath);

    await uploadBytes(storageRef, compressedBlob, { contentType: "image/jpeg" });
    bar.style.width = "80%";

    const imageUrl = await getDownloadURL(storageRef);
    bar.style.width = "100%";

    await addDoc(collection(db, "photos"), {
      albumId: currentAlbum.id,
      imageUrl,
      storagePath,
      uploadedBy: currentUser.uid,
      uploadedAt: serverTimestamp(),
    });

    status.textContent = "Done";
    status.classList.add("success");
    setTimeout(() => {
      itemEl.remove();
      URL.revokeObjectURL(localPreview);
    }, 1200);
  } catch (err) {
    console.error(err);
    status.textContent = "Failed";
    status.classList.add("error");
    bar.style.background = "var(--danger)";
    showToast(`Couldn't upload ${file.name}`, "error");
  }
}
