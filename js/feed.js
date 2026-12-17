
// ==========================================
// VYBE_003 — SMOOTH SOCIAL FEED
// Instant Publishing • Instant Likes
// No Full Feed Reloads After Actions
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
  let loadingPosts = false;
  const busyLikes = new Set();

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
      showMessage("Could not load profile: " + profileError.message, true);
      return false;
    }

    displayNameElement.textContent =
      profile?.display_name ||
      profile?.username ||
      currentUser.user_metadata?.display_name ||
      "VYBE member";

    usernameElement.textContent =
      profile?.username
        ? "@" + profile.username
        : currentUser.user_metadata?.username
          ? "@" + currentUser.user_metadata.username
          : "";

    return true;
  }

  // Build one post without rebuilding the whole feed.
  function createPostElement(post, author, likes) {
    const name =
      author?.display_name ||
      author?.username ||
      "VYBE member";

    const username = author?.username
      ? "@" + author.username
      : "";

    const initial = name.charAt(0).toUpperCase();

    const likeCount = likes.length;
    const hasLiked = likes.includes(currentUser.id);
    const isOwner = post.user_id === currentUser.id;

    const article = document.createElement("article");
    article.className = "post";
    article.dataset.postId = post.id;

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

      <div class="post-actions">
        <button
          class="like-button ${hasLiked ? "liked" : ""}"
          data-like-id="${escapeHTML(post.id)}"
          aria-pressed="${hasLiked}"
        >
          ${hasLiked ? "♥ Liked" : "♡ Like"}
        </button>

        <span class="like-count">
          ${likeCount} ${likeCount === 1 ? "like" : "likes"}
        </span>
      </div>
    `;

    return article;
  }

  // Update only one post's like display.
  function updateLikeDisplay(article, liked, count) {
    const button = article.querySelector(".like-button");
    const counter = article.querySelector(".like-count");

    button.classList.toggle("liked", liked);
    button.setAttribute("aria-pressed", String(liked));
    button.textContent = liked ? "♥ Liked" : "♡ Like";

    counter.textContent =
      count + (count === 1 ? " like" : " likes");
  }

  // Initial feed loading and manual refresh.
  async function loadPosts() {
    if (loadingPosts) return;
    loadingPosts = true;

    postsContainer.innerHTML =
      '<p class="status">Loading posts...</p>';

    try {
      const { data: posts, error } = await supabaseClient
        .from("posts")
        .select("id, user_id, content, created_at")
        .order("created_at", { ascending: false });

      if (error) throw error;

      if (!posts || posts.length === 0) {
        postsContainer.innerHTML =
          '<p class="status">No posts yet. Be the first to share something! ✨</p>';
        return;
      }

      const postIds = posts.map(post => post.id);
      const userIds = [...new Set(posts.map(post => post.user_id))];

      const [profilesResult, likesResult] = await Promise.all([
        supabaseClient
          .from("profiles")
          .select("id, display_name, username")
          .in("id", userIds),

        supabaseClient
          .from("likes")
          .select("post_id, user_id")
          .in("post_id", postIds)
      ]);

      if (profilesResult.error) throw profilesResult.error;
      if (likesResult.error) throw likesResult.error;

      const profileMap = new Map(
        profilesResult.data.map(profile => [profile.id, profile])
      );

      const likesMap = new Map();

      likesResult.data.forEach(like => {
        if (!likesMap.has(like.post_id)) {
          likesMap.set(like.post_id, []);
        }

        likesMap.get(like.post_id).push(like.user_id);
      });

      const fragment = document.createDocumentFragment();

      posts.forEach(post => {
        fragment.appendChild(
          createPostElement(
            post,
            profileMap.get(post.user_id),
            likesMap.get(post.id) || []
          )
        );
      });

      postsContainer.replaceChildren(fragment);

    } catch (error) {
      postsContainer.innerHTML =
        '<p class="status error">Could not load posts: ' +
        escapeHTML(error.message) + '</p>';
    } finally {
      loadingPosts = false;
    }
  }

  // Character counter.
  postContent.addEventListener("input", () => {
    characterCount.textContent =
      postContent.value.length + " / 2000";
  });

  // Publish and insert the new post into the feed directly.
  postForm.addEventListener("submit", async event => {
    event.preventDefault();

    const content = postContent.value.trim();

    if (!content) {
      showMessage("Please write something before publishing.", true);
      return;
    }

    publishButton.disabled = true;
    publishButton.textContent = "Publishing...";

    try {
      const { data: newPost, error } = await supabaseClient
        .from("posts")
        .insert({
          user_id: currentUser.id,
          content
        })
        .select("id, user_id, content, created_at")
        .single();

      if (error) throw error;

      const profileName =
        displayNameElement.textContent || "VYBE member";

      const username = usernameElement.textContent.replace(/^@/, "");

      const author = {
        display_name: profileName,
        username
      };

      const newPostElement = createPostElement(
        newPost,
        author,
        []
      );

      // Remove empty-feed message if present.
      const emptyMessage = postsContainer.querySelector(".status");

      if (emptyMessage) {
        postsContainer.replaceChildren();
      }

      // Add the new post at the top without reloading.
      postsContainer.prepend(newPostElement);

      postContent.value = "";
      characterCount.textContent = "0 / 2000";

      showMessage("Your post is live on VYBE! 🎉");

    } catch (error) {
      showMessage("Publishing failed: " + error.message, true);
    } finally {
      publishButton.disabled = false;
      publishButton.textContent = "Publish post →";
    }
  });

  // Like, unlike and delete using event delegation.
  postsContainer.addEventListener("click", async event => {

    // LIKE / UNLIKE
    const likeButton = event.target.closest("[data-like-id]");

    if (likeButton) {
      const postId = likeButton.dataset.likeId;

      if (busyLikes.has(postId)) return;

      const article = likeButton.closest(".post");
      const counter = article.querySelector(".like-count");

      const wasLiked = likeButton.classList.contains("liked");
      const previousCount = parseInt(counter.textContent, 10) || 0;
      const newCount = Math.max(
        0,
        previousCount + (wasLiked ? -1 : 1)
      );

      busyLikes.add(postId);
      likeButton.disabled = true;

      // Instantly update the interface.
      updateLikeDisplay(article, !wasLiked, newCount);

      try {
        if (wasLiked) {
          const { error } = await supabaseClient
            .from("likes")
            .delete()
            .eq("post_id", postId)
            .eq("user_id", currentUser.id);

          if (error) throw error;

        } else {
          const { error } = await supabaseClient
            .from("likes")
            .insert({
              post_id: postId,
              user_id: currentUser.id
            });

          if (error) throw error;
        }

      } catch (error) {
        // Restore previous display if the database rejects the action.
        updateLikeDisplay(article, wasLiked, previousCount);
        showMessage("Like action failed: " + error.message, true);

      } finally {
        busyLikes.delete(postId);
        likeButton.disabled = false;
      }

      return;
    }

    // DELETE OWN POST
    const deleteButton = event.target.closest("[data-delete-id]");

    if (!deleteButton) return;

    const postId = deleteButton.dataset.deleteId;

    if (!confirm("Are you sure you want to delete this post?")) {
      return;
    }

    deleteButton.disabled = true;
    deleteButton.textContent = "Deleting...";

    try {
      const { error } = await supabaseClient
        .from("posts")
        .delete()
        .eq("id", postId)
        .eq("user_id", currentUser.id);

      if (error) throw error;

      const article = deleteButton.closest(".post");

      // Remove only this post.
      article.remove();

      if (!postsContainer.querySelector(".post")) {
        postsContainer.innerHTML =
          '<p class="status">No posts yet. Be the first to share something! ✨</p>';
      }

      showMessage("Post deleted successfully.");

    } catch (error) {
      showMessage("Delete failed: " + error.message, true);
      deleteButton.disabled = false;
      deleteButton.textContent = "Delete";
    }
  });

  // Manual refresh for posts from other users.
  document.getElementById("refreshButton")
    .addEventListener("click", loadPosts);

  // Logout.
  document.getElementById("logoutButton")
    .addEventListener("click", async () => {
      const { error } = await supabaseClient.auth.signOut();

      if (error) {
        showMessage("Logout failed: " + error.message, true);
        return;
      }

      window.location.href = "login.html";
    });

  // Start VYBE.
  async function startFeed() {
    const authenticated = await loadUser();

    if (!authenticated) return;

    await loadPosts();
  }

  startFeed();
});
