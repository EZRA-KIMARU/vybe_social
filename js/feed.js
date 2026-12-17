
// ==========================================
// VYBE_001 — SOCIAL FEED
// Publish • Explore • Connect
// ==========================================

document.addEventListener("DOMContentLoaded", () => {
  const displayNameElement = document.getElementById("displayName");
  const usernameElement = document.getElementById("profileUsername");
  const postForm = document.getElementById("postForm");
  const postContent = document.getElementById("postContent");
  const publishButton = document.getElementById("publishButton");
  const characterCount = document.getElementById("characterCount");
  const postsContainer = document.getElementById("postsContainer");
  const message = document.getElementById("message");

  let currentUser = null;
  let currentProfile = null;

  function showMessage(text, isError = false) {
    message.textContent = text;
    message.className = isError ? "status error" : "status";
  }

  function escapeHTML(value) {
    return String(value ?? "").replace(/[&<>"']/g, character => ({
      "&": "&amp;",
      "<": "&lt;",
      ">": "&gt;",
      '"': "&quot;",
      "'": "&#39;"
    })[character]);
  }

  function formatDate(dateValue) {
    const date = new Date(dateValue);

    if (Number.isNaN(date.getTime())) return "Recently";

    return date.toLocaleString([], {
      dateStyle: "medium",
      timeStyle: "short"
    });
  }

  async function loadUser() {
    const { data, error } = await supabaseClient.auth.getUser();

    if (error || !data.user) {
      window.location.href = "login.html";
      return false;
    }

    currentUser = data.user;

    const { data: profile, error: profileError } = await supabaseClient
      .from("profiles")
      .select("id, display_name, username")
      .eq("id", currentUser.id)
      .maybeSingle();

    if (profileError) {
      showMessage("Could not load your profile: " + profileError.message, true);
      return false;
    }

    currentProfile = profile;

    if (profile) {
      displayNameElement.textContent =
        profile.display_name || profile.username || "VYBE member";

      usernameElement.textContent =
        profile.username ? "@" + profile.username : "";
    } else {
      displayNameElement.textContent =
        currentUser.user_metadata?.display_name || "VYBE member";

      usernameElement.textContent =
        currentUser.user_metadata?.username
          ? "@" + currentUser.user_metadata.username
          : "";
    }

    return true;
  }

  async function loadPosts() {
    postsContainer.innerHTML =
      '<p class="status">Loading posts...</p>';

    const { data: posts, error } = await supabaseClient
      .from("posts")
      .select("id, user_id, content, created_at")
      .order("created_at", { ascending: false });

    if (error) {
      postsContainer.innerHTML =
        '<p class="status error">Could not load posts: ' +
        escapeHTML(error.message) + '</p>';
      return;
    }

    if (!posts || posts.length === 0) {
      postsContainer.innerHTML =
        '<p class="status">No posts yet. Be the first to share something! ✨</p>';
      return;
    }

    const userIds = [...new Set(posts.map(post => post.user_id))];

    const { data: profiles, error: profilesError } = await supabaseClient
      .from("profiles")
      .select("id, display_name, username")
      .in("id", userIds);

    if (profilesError) {
      postsContainer.innerHTML =
        '<p class="status error">Could not load post authors: ' +
        escapeHTML(profilesError.message) + '</p>';
      return;
    }

    const profileMap = new Map(
      (profiles || []).map(profile => [profile.id, profile])
    );

    postsContainer.innerHTML = "";

    posts.forEach(post => {
      const author = profileMap.get(post.user_id);
      const name = author?.display_name || author?.username || "VYBE member";
      const username = author?.username ? "@" + author.username : "";
      const initial = name.charAt(0).toUpperCase();
      const isOwner = post.user_id === currentUser.id;

      const article = document.createElement("article");
      article.className = "post";

      article.innerHTML = `
        <div class="post-top">
          <div class="author">
            <div class="avatar">${escapeHTML(initial)}</div>
            <div>
              <div class="author-name">${escapeHTML(name)}</div>
              <div class="username">${escapeHTML(username)}</div>
              <div class="post-time">${escapeHTML(formatDate(post.created_at))}</div>
            </div>
          </div>

          ${isOwner
            ? `<button class="delete-button" data-delete-id="${escapeHTML(post.id)}">Delete</button>`
            : ""}
        </div>

        <div class="post-content">${escapeHTML(post.content)}</div>
      `;

      postsContainer.appendChild(article);
    });
  }

  postContent.addEventListener("input", () => {
    characterCount.textContent =
      postContent.value.length + " / 2000";
  });

  postForm.addEventListener("submit", async event => {
    event.preventDefault();

    const content = postContent.value.trim();

    if (!content) {
      showMessage("Please write something before publishing.", true);
      return;
    }

    if (!currentUser) {
      showMessage("Please log in again.", true);
      return;
    }

    publishButton.disabled = true;
    publishButton.textContent = "Publishing...";

    const { error } = await supabaseClient
      .from("posts")
      .insert({
        user_id: currentUser.id,
        content: content
      });

    if (error) {
      showMessage("Publishing failed: " + error.message, true);
    } else {
      postContent.value = "";
      characterCount.textContent = "0 / 2000";
      showMessage("Your post is live on VYBE! 🎉");
      await loadPosts();
    }

    publishButton.disabled = false;
    publishButton.textContent = "Publish post →";
  });

  postsContainer.addEventListener("click", async event => {
    const deleteButton = event.target.closest("[data-delete-id]");

    if (!deleteButton) return;

    const postId = deleteButton.dataset.deleteId;

    if (!confirm("Are you sure you want to delete this post?")) {
      return;
    }

    deleteButton.disabled = true;
    deleteButton.textContent = "Deleting...";

    const { error } = await supabaseClient
      .from("posts")
      .delete()
      .eq("id", postId)
      .eq("user_id", currentUser.id);

    if (error) {
      showMessage("Delete failed: " + error.message, true);
      deleteButton.disabled = false;
      deleteButton.textContent = "Delete";
      return;
    }

    showMessage("Post deleted successfully.");
    await loadPosts();
  });

  document.getElementById("refreshButton").addEventListener("click", loadPosts);

  document.getElementById("logoutButton").addEventListener("click", async () => {
    const { error } = await supabaseClient.auth.signOut();

    if (error) {
      showMessage("Logout failed: " + error.message, true);
      return;
    }

    window.location.href = "login.html";
  });

  async function startFeed() {
    const authenticated = await loadUser();

    if (!authenticated) return;

    await loadPosts();
  }

  startFeed();
});
