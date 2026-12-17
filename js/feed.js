
// ==========================================
// VYBE_004 — SOCIAL FEED + COMMENTS
// Instant Posts • Instant Likes • Comments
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
  const busyComments = new Set();
  const loadedComments = new Set();
  const loadingComments = new Set();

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

  // ------------------------------------------
  // COMMENT DISPLAY
  // ------------------------------------------

  function createCommentElement(comment, author) {
    const name =
      author?.display_name ||
      author?.username ||
      "VYBE member";

    const username = author?.username
      ? "@" + author.username
      : "";

    const isOwner = comment.user_id === currentUser.id;

    const element = document.createElement("div");
    element.className = "comment";
    element.dataset.commentId = comment.id;

    element.innerHTML = `
      <div class="comment-avatar">
        ${escapeHTML(name.charAt(0).toUpperCase())}
      </div>

      <div class="comment-body">
        <div class="comment-meta">
          <span class="comment-author">
            ${escapeHTML(name)}
            ${username ? `<span style="color:#8996AA;font-weight:400">${escapeHTML(username)}</span>` : ""}
          </span>

          <span class="comment-time">
            ${escapeHTML(formatDate(comment.created_at))}
          </span>
        </div>

        <div class="comment-text">${escapeHTML(comment.content)}</div>

        ${isOwner
          ? `<button class="comment-delete" data-comment-delete="${escapeHTML(comment.id)}">Delete</button>`
          : ""}
      </div>
    `;

    return element;
  }

  // ------------------------------------------
  // BUILD A POST
  // ------------------------------------------

  function createPostElement(post, author, likes, commentCount = 0) {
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

        <button
          class="comment-toggle"
          data-comments-toggle="${escapeHTML(post.id)}"
          aria-expanded="false"
        >
          💬 Comment
        </button>

        <span class="comment-count" data-comment-count="${escapeHTML(post.id)}">
          ${commentCount} ${commentCount === 1 ? "comment" : "comments"}
        </span>
      </div>

      <section class="comments-panel" data-comments-panel="${escapeHTML(post.id)}" hidden>
        <div class="comments-heading">Conversation</div>

        <div class="comments-list" data-comments-list="${escapeHTML(post.id)}">
          <p class="comment-status">Open to view comments...</p>
        </div>

        <form class="comment-form" data-comment-form="${escapeHTML(post.id)}">
          <input
            class="comment-input"
            type="text"
            maxlength="1000"
            placeholder="Write a comment..."
            required
          >

          <button class="comment-submit" type="submit">
            Send →
          </button>
        </form>
      </section>
    `;

    return article;
  }

  // ------------------------------------------
  // LIKE DISPLAY
  // ------------------------------------------

  function updateLikeDisplay(article, liked, count) {
    const button = article.querySelector(".like-button");
    const counter = article.querySelector(".like-count");

    button.classList.toggle("liked", liked);
    button.setAttribute("aria-pressed", String(liked));
    button.textContent = liked ? "♥ Liked" : "♡ Like";

    counter.textContent =
      count + (count === 1 ? " like" : " likes");
  }

  // ------------------------------------------
  // COMMENT COUNT
  // ------------------------------------------

  function updateCommentCount(article, count) {
    const counter = article.querySelector(".comment-count");

    if (!counter) return;

    counter.textContent =
      count + (count === 1 ? " comment" : " comments");
  }

  // ------------------------------------------
  // LOAD COMMENTS FOR ONE POST
  // ------------------------------------------

  async function loadComments(postId, force = false) {
    const article = postsContainer.querySelector(
      `[data-post-id="${CSS.escape(postId)}"]`
    );

    if (!article) return;

    const list = article.querySelector(".comments-list");

    if (loadingComments.has(postId)) return;

    if (loadedComments.has(postId) && !force) return;

    loadingComments.add(postId);
    list.innerHTML = '<p class="comment-status">Loading comments...</p>';

    try {
      const { data: comments, error } = await supabaseClient
        .from("comments")
        .select("id, post_id, user_id, content, created_at")
        .eq("post_id", postId)
        .order("created_at", { ascending: true });

      if (error) throw error;

      const userIds = [...new Set(comments.map(comment => comment.user_id))];

      let profileMap = new Map();

      if (userIds.length > 0) {
        const { data: profiles, error: profilesError } =
          await supabaseClient
            .from("profiles")
            .select("id, display_name, username")
            .in("id", userIds);

        if (profilesError) throw profilesError;

        profileMap = new Map(
          profiles.map(profile => [profile.id, profile])
        );
      }

      const fragment = document.createDocumentFragment();

      comments.forEach(comment => {
        fragment.appendChild(
          createCommentElement(
            comment,
            profileMap.get(comment.user_id)
          )
        );
      });

      if (comments.length === 0) {
        list.innerHTML =
          '<p class="comment-status">No comments yet. Start the conversation! ✨</p>';
      } else {
        list.replaceChildren(fragment);
      }

      updateCommentCount(article, comments.length);
      loadedComments.add(postId);

    } catch (error) {
      list.innerHTML =
        '<p class="comment-status error">Could not load comments: ' +
        escapeHTML(error.message) + '</p>';

      showMessage("Comments error: " + error.message, true);

    } finally {
      loadingComments.delete(postId);
    }
  }

  // ------------------------------------------
  // INITIAL FEED LOADING
  // ------------------------------------------

  async function loadPosts() {
    if (loadingPosts) return;

    loadingPosts = true;
    loadedComments.clear();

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

      const [profilesResult, likesResult, commentsResult] =
        await Promise.all([
          supabaseClient
            .from("profiles")
            .select("id, display_name, username")
            .in("id", userIds),

          supabaseClient
            .from("likes")
            .select("post_id, user_id")
            .in("post_id", postIds),

          supabaseClient
            .from("comments")
            .select("id, post_id")
            .in("post_id", postIds)
        ]);

      if (profilesResult.error) throw profilesResult.error;
      if (likesResult.error) throw likesResult.error;
      if (commentsResult.error) throw commentsResult.error;

      const profileMap = new Map(
        profilesResult.data.map(profile => [profile.id, profile])
      );

      const likesMap = new Map();
      const commentsMap = new Map();

      likesResult.data.forEach(like => {
        if (!likesMap.has(like.post_id)) {
          likesMap.set(like.post_id, []);
        }

        likesMap.get(like.post_id).push(like.user_id);
      });

      commentsResult.data.forEach(comment => {
        commentsMap.set(
          comment.post_id,
          (commentsMap.get(comment.post_id) || 0) + 1
        );
      });

      const fragment = document.createDocumentFragment();

      posts.forEach(post => {
        fragment.appendChild(
          createPostElement(
            post,
            profileMap.get(post.user_id),
            likesMap.get(post.id) || [],
            commentsMap.get(post.id) || 0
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

  // ------------------------------------------
  // CHARACTER COUNTER
  // ------------------------------------------

  postContent.addEventListener("input", () => {
    characterCount.textContent =
      postContent.value.length + " / 2000";
  });

  // ------------------------------------------
  // PUBLISH POST
  // ------------------------------------------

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

      const username =
        usernameElement.textContent.replace(/^@/, "");

      const author = {
        display_name: profileName,
        username
      };

      const newPostElement = createPostElement(
        newPost,
        author,
        [],
        0
      );

      const emptyMessage = postsContainer.querySelector(".status");

      if (emptyMessage) {
        postsContainer.replaceChildren();
      }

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

  // ------------------------------------------
  // COMMENT SUBMISSION
  // ------------------------------------------

  postsContainer.addEventListener("submit", async event => {
    const form = event.target.closest("[data-comment-form]");

    if (!form) return;

    event.preventDefault();

    const postId = form.dataset.commentForm;
    const input = form.querySelector(".comment-input");
    const button = form.querySelector(".comment-submit");

    const content = input.value.trim();

    if (!content) return;
    if (busyComments.has(postId)) return;

    const article = form.closest(".post");
    const list = article.querySelector(".comments-list");

    busyComments.add(postId);
    button.disabled = true;
    button.textContent = "Sending...";

    try {
      const { data: newComment, error } = await supabaseClient
        .from("comments")
        .insert({
          post_id: postId,
          user_id: currentUser.id,
          content
        })
        .select("id, post_id, user_id, content, created_at")
        .single();

      if (error) throw error;

      const author = {
        display_name: displayNameElement.textContent,
        username: usernameElement.textContent.replace(/^@/, "")
      };

      const emptyMessage = list.querySelector(".comment-status");

      if (emptyMessage) {
        list.replaceChildren();
      }

      list.appendChild(
        createCommentElement(newComment, author)
      );

      const currentCount =
        article.querySelectorAll(".comment").length;

      updateCommentCount(article, currentCount);

      loadedComments.add(postId);

      input.value = "";

      showMessage("Your comment has been published! 💬");

    } catch (error) {
      showMessage("Comment failed: " + error.message, true);

    } finally {
      busyComments.delete(postId);
      button.disabled = false;
      button.textContent = "Send →";
    }
  });

  // ------------------------------------------
  // FEED BUTTON ACTIONS
  // ------------------------------------------

  postsContainer.addEventListener("click", async event => {

    // OPEN / CLOSE COMMENTS
    const commentsButton = event.target.closest(
      "[data-comments-toggle]"
    );

    if (commentsButton) {
      const postId = commentsButton.dataset.commentsToggle;

      const article = commentsButton.closest(".post");
      const panel = article.querySelector(".comments-panel");

      const isOpening = panel.hidden;

      panel.hidden = !isOpening;

      commentsButton.setAttribute(
        "aria-expanded",
        String(isOpening)
      );

      if (isOpening) {
        await loadComments(postId);
      }

      return;
    }

    // DELETE OWN COMMENT
    const commentDeleteButton = event.target.closest(
      "[data-comment-delete]"
    );

    if (commentDeleteButton) {
      const commentId = commentDeleteButton.dataset.commentDelete;

      if (!confirm("Delete this comment?")) return;

      commentDeleteButton.disabled = true;
      commentDeleteButton.textContent = "Deleting...";

      try {
        const { error } = await supabaseClient
          .from("comments")
          .delete()
          .eq("id", commentId)
          .eq("user_id", currentUser.id);

        if (error) throw error;

        const commentElement =
          commentDeleteButton.closest(".comment");

        const article = commentDeleteButton.closest(".post");
        const postId = article.dataset.postId;

        commentElement.remove();

        const remaining =
          article.querySelectorAll(".comment").length;

        updateCommentCount(article, remaining);

        if (remaining === 0) {
          article.querySelector(".comments-list").innerHTML =
            '<p class="comment-status">No comments yet. Start the conversation! ✨</p>';
        }

        showMessage("Comment deleted successfully.");

      } catch (error) {
        showMessage("Comment deletion failed: " + error.message, true);

        commentDeleteButton.disabled = false;
        commentDeleteButton.textContent = "Delete";
      }

      return;
    }

    // LIKE / UNLIKE
    const likeButton = event.target.closest("[data-like-id]");

    if (likeButton) {
      const postId = likeButton.dataset.likeId;

      if (busyLikes.has(postId)) return;

      const article = likeButton.closest(".post");
      const counter = article.querySelector(".like-count");

      const wasLiked = likeButton.classList.contains("liked");

      const previousCount =
        parseInt(counter.textContent, 10) || 0;

      const newCount = Math.max(
        0,
        previousCount + (wasLiked ? -1 : 1)
      );

      busyLikes.add(postId);
      likeButton.disabled = true;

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

      article.remove();

      loadedComments.delete(postId);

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

  // ------------------------------------------
  // MANUAL REFRESH
  // ------------------------------------------

  document.getElementById("refreshButton")
    .addEventListener("click", loadPosts);

  // ------------------------------------------
  // LOGOUT
  // ------------------------------------------

  document.getElementById("logoutButton")
    .addEventListener("click", async () => {
      const { error } = await supabaseClient.auth.signOut();

      if (error) {
        showMessage("Logout failed: " + error.message, true);
        return;
      }

      window.location.href = "login.html";
    });

  // ------------------------------------------
  // START VYBE
  // ------------------------------------------

  async function startFeed() {
    const authenticated = await loadUser();

    if (!authenticated) return;

    await loadPosts();
  }

  startFeed();
});
