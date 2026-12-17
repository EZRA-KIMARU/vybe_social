
// ==========================================
// VYBE_005 — INTERACTIVE CONVERSATIONS
// Posts • Likes • Nested Replies • Comment Likes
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
  const busyCommentLikes = new Set();
  const busyCommentSubmissions = new Set();
  const loadingComments = new Set();
  const loadedComments = new Set();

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

  function getDisplayName(profile) {
    return profile?.display_name || profile?.username || "VYBE member";
  }

  function getUsername(profile) {
    return profile?.username ? "@" + profile.username : "";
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
  // CREATE COMMENT NODE
  // ------------------------------------------

  function createCommentElement(comment, profile, likes) {
    const name = getDisplayName(profile);
    const username = getUsername(profile);
    const isOwner = comment.user_id === currentUser.id;
    const hasLiked = likes.includes(currentUser.id);

    const node = document.createElement("div");
    node.className = "comment-node";
    node.dataset.commentId = comment.id;

    node.innerHTML = `
      <div class="comment">
        <div class="comment-avatar">
          ${escapeHTML(name.charAt(0).toUpperCase())}
        </div>

        <div class="comment-body">
          <div class="comment-meta">
            <span class="comment-author">
              ${escapeHTML(name)}
              ${username
                ? `<span class="comment-username">${escapeHTML(username)}</span>`
                : ""}
            </span>

            <span class="comment-time">
              ${escapeHTML(formatDate(comment.created_at))}
            </span>
          </div>

          <div class="comment-text">${escapeHTML(comment.content)}</div>

          <div class="comment-tools">
            <button
              class="comment-like-button ${hasLiked ? "liked" : ""}"
              data-comment-like="${escapeHTML(comment.id)}"
              aria-pressed="${hasLiked}"
            >
              ${hasLiked ? "♥ Liked" : "♡ Like"}
            </button>

            <span class="comment-like-count" data-comment-like-count="${escapeHTML(comment.id)}">
              ${likes.length} ${likes.length === 1 ? "like" : "likes"}
            </span>

            <button
              class="reply-button"
              data-reply-toggle="${escapeHTML(comment.id)}"
            >
              ↩ Reply
            </button>

            ${isOwner
              ? `<button class="comment-delete" data-comment-delete="${escapeHTML(comment.id)}">Delete</button>`
              : ""}
          </div>
        </div>
      </div>

      <form class="reply-form" data-reply-form="${escapeHTML(comment.id)}" hidden>
        <input
          class="comment-input"
          type="text"
          maxlength="1000"
          placeholder="Write a reply..."
          required
        >
        <button class="comment-submit" type="submit">Reply →</button>
      </form>

      <div class="comment-children" data-comment-children="${escapeHTML(comment.id)}"></div>
    `;

    return node;
  }

  // ------------------------------------------
  // BUILD NESTED COMMENT TREE
  // ------------------------------------------

  function buildCommentTree(comments) {
    const map = new Map();

    comments.forEach(comment => {
      map.set(comment.id, {
        ...comment,
        children: []
      });
    });

    const roots = [];

    map.forEach(comment => {
      if (comment.parent_comment_id && map.has(comment.parent_comment_id)) {
        map.get(comment.parent_comment_id).children.push(comment);
      } else {
        roots.push(comment);
      }
    });

    return roots;
  }

  function renderCommentTree(comments, profileMap, likesMap) {
    const fragment = document.createDocumentFragment();

    function appendComment(comment, parent) {
      const node = createCommentElement(
        comment,
        profileMap.get(comment.user_id),
        likesMap.get(comment.id) || []
      );

      parent.appendChild(node);

      const childrenContainer = node.querySelector(
        `[data-comment-children="${CSS.escape(comment.id)}"]`
      );

      comment.children.forEach(child => {
        appendComment(child, childrenContainer);
      });
    }

    comments.forEach(comment => appendComment(comment, fragment));

    return fragment;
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
    list.innerHTML = '<p class="comment-status">Loading conversation...</p>';

    try {
      const { data: comments, error } = await supabaseClient
        .from("comments")
        .select("id, post_id, user_id, parent_comment_id, content, created_at")
        .eq("post_id", postId)
        .order("created_at", { ascending: true });

      if (error) throw error;

      const commentIds = comments.map(comment => comment.id);

      const userIds = [
        ...new Set(comments.map(comment => comment.user_id))
      ];

      let profileMap = new Map();
      let likesMap = new Map();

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

      if (commentIds.length > 0) {
        const { data: likes, error: likesError } =
          await supabaseClient
            .from("comment_likes")
            .select("comment_id, user_id")
            .in("comment_id", commentIds);

        if (likesError) throw likesError;

        likes.forEach(like => {
          if (!likesMap.has(like.comment_id)) {
            likesMap.set(like.comment_id, []);
          }

          likesMap.get(like.comment_id).push(like.user_id);
        });
      }

      if (comments.length === 0) {
        list.innerHTML =
          '<p class="comment-status">No comments yet. Start the conversation! ✨</p>';
      } else {
        const tree = buildCommentTree(comments);

        list.replaceChildren(
          renderCommentTree(tree, profileMap, likesMap)
        );
      }

      updateCommentCount(article, comments.length);
      loadedComments.add(postId);

    } catch (error) {
      list.innerHTML =
        '<p class="comment-status error">Could not load conversation: ' +
        escapeHTML(error.message) + '</p>';

      showMessage("Comments error: " + error.message, true);

    } finally {
      loadingComments.delete(postId);
    }
  }

  // ------------------------------------------
  // BUILD POST
  // ------------------------------------------

  function createPostElement(post, author, likes, commentCount = 0) {
    const name = getDisplayName(author);
    const username = getUsername(author);
    const hasLiked = likes.includes(currentUser.id);
    const isOwner = post.user_id === currentUser.id;

    const article = document.createElement("article");
    article.className = "post";
    article.dataset.postId = post.id;

    article.innerHTML = `
      <div class="post-top">
        <div class="author">
          <div class="avatar">${escapeHTML(name.charAt(0).toUpperCase())}</div>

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
          ${likes.length} ${likes.length === 1 ? "like" : "likes"}
        </span>

        <button
          class="comment-toggle"
          data-comments-toggle="${escapeHTML(post.id)}"
          aria-expanded="false"
        >
          💬 Comments
        </button>

        <span class="comment-count">
          ${commentCount} ${commentCount === 1 ? "comment" : "comments"}
        </span>
      </div>

      <section class="comments-panel" hidden>
        <div class="comments-heading">Conversation</div>

        <div class="comments-list">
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
          <button class="comment-submit" type="submit">Send →</button>
        </form>
      </section>
    `;

    return article;
  }

  // ------------------------------------------
  // LOAD FEED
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
  // POST CHARACTER COUNTER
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

      const author = {
        display_name: displayNameElement.textContent,
        username: usernameElement.textContent.replace(/^@/, "")
      };

      const newPostElement = createPostElement(
        newPost,
        author,
        [],
        0
      );

      const emptyMessage = postsContainer.querySelector(".status");

      if (emptyMessage) postsContainer.replaceChildren();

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
  // COMMENT AND REPLY SUBMISSION
  // ------------------------------------------

  postsContainer.addEventListener("submit", async event => {
    const topLevelForm = event.target.closest("[data-comment-form]");
    const replyForm = event.target.closest("[data-reply-form]");

    if (!topLevelForm && !replyForm) return;

    event.preventDefault();

    const form = topLevelForm || replyForm;
    const input = form.querySelector(".comment-input");
    const button = form.querySelector(".comment-submit");

    const content = input.value.trim();

    if (!content) return;

    const parentCommentId = replyForm
      ? replyForm.dataset.replyForm
      : null;

    const busyKey = parentCommentId || form.dataset.commentForm;

    if (busyCommentSubmissions.has(busyKey)) return;

    const article = form.closest(".post");
    const postId = article.dataset.postId;

    busyCommentSubmissions.add(busyKey);
    button.disabled = true;
    button.textContent = "Sending...";

    try {
      const commentData = {
        post_id: postId,
        user_id: currentUser.id,
        content
      };

      if (parentCommentId) {
        commentData.parent_comment_id = parentCommentId;
      }

      const { data: newComment, error } = await supabaseClient
        .from("comments")
        .insert(commentData)
        .select("id, post_id, user_id, parent_comment_id, content, created_at")
        .single();

      if (error) throw error;

      input.value = "";

      // Ensure the comments panel is visible.
      const panel = article.querySelector(".comments-panel");
      const toggle = article.querySelector("[data-comments-toggle]");

      panel.hidden = false;
      toggle.setAttribute("aria-expanded", "true");

      // Update only this post's comments.
      loadedComments.delete(postId);
      await loadComments(postId, true);

      showMessage(
        parentCommentId
          ? "Your reply has been published! 💬"
          : "Your comment has been published! 💬"
      );

    } catch (error) {
      showMessage("Comment failed: " + error.message, true);

    } finally {
      busyCommentSubmissions.delete(busyKey);
      button.disabled = false;
      button.textContent = parentCommentId ? "Reply →" : "Send →";
    }
  });

  // ------------------------------------------
  // FEED INTERACTIONS
  // ------------------------------------------

  postsContainer.addEventListener("click", async event => {

    // OPEN OR CLOSE COMMENT PANEL
    const commentsButton = event.target.closest(
      "[data-comments-toggle]"
    );

    if (commentsButton) {
      const article = commentsButton.closest(".post");
      const panel = article.querySelector(".comments-panel");
      const postId = article.dataset.postId;

      const isOpening = panel.hidden;

      panel.hidden = !isOpening;
      commentsButton.setAttribute(
        "aria-expanded",
        String(isOpening)
      );

      if (isOpening) await loadComments(postId);

      return;
    }

    // OPEN OR CLOSE REPLY FORM
    const replyButton = event.target.closest("[data-reply-toggle]");

    if (replyButton) {
      const commentId = replyButton.dataset.replyToggle;

      const node = replyButton.closest(".comment-node");
      const form = node.querySelector(
        `[data-reply-form="${CSS.escape(commentId)}"]`
      );

      form.hidden = !form.hidden;

      if (!form.hidden) {
        form.querySelector(".comment-input").focus();
      }

      return;
    }

    // LIKE OR UNLIKE COMMENT
    const commentLikeButton = event.target.closest(
      "[data-comment-like]"
    );

    if (commentLikeButton) {
      const commentId = commentLikeButton.dataset.commentLike;

      if (busyCommentLikes.has(commentId)) return;

      const node = commentLikeButton.closest(".comment-node");
      const countElement = node.querySelector(
        `[data-comment-like-count="${CSS.escape(commentId)}"]`
      );

      const wasLiked =
        commentLikeButton.classList.contains("liked");

      const previousCount =
        parseInt(countElement.textContent, 10) || 0;

      const newCount = Math.max(
        0,
        previousCount + (wasLiked ? -1 : 1)
      );

      busyCommentLikes.add(commentId);
      commentLikeButton.disabled = true;

      // Update the button immediately.
      commentLikeButton.classList.toggle("liked", !wasLiked);
      commentLikeButton.setAttribute(
        "aria-pressed",
        String(!wasLiked)
      );

      commentLikeButton.textContent =
        wasLiked ? "♡ Like" : "♥ Liked";

      countElement.textContent =
        newCount + (newCount === 1 ? " like" : " likes");

      try {
        if (wasLiked) {
          const { error } = await supabaseClient
            .from("comment_likes")
            .delete()
            .eq("comment_id", commentId)
            .eq("user_id", currentUser.id);

          if (error) throw error;

        } else {
          const { error } = await supabaseClient
            .from("comment_likes")
            .insert({
              comment_id: commentId,
              user_id: currentUser.id
            });

          if (error) throw error;
        }

      } catch (error) {
        commentLikeButton.classList.toggle("liked", wasLiked);
        commentLikeButton.setAttribute(
          "aria-pressed",
          String(wasLiked)
        );

        commentLikeButton.textContent =
          wasLiked ? "♥ Liked" : "♡ Like";

        countElement.textContent =
          previousCount +
          (previousCount === 1 ? " like" : " likes");

        showMessage("Comment like failed: " + error.message, true);

      } finally {
        busyCommentLikes.delete(commentId);
        commentLikeButton.disabled = false;
      }

      return;
    }

    // DELETE OWN COMMENT OR REPLY
    const commentDeleteButton = event.target.closest(
      "[data-comment-delete]"
    );

    if (commentDeleteButton) {
      const commentId =
        commentDeleteButton.dataset.commentDelete;

      if (!confirm(
        "Delete this comment and all replies beneath it?"
      )) return;

      commentDeleteButton.disabled = true;
      commentDeleteButton.textContent = "Deleting...";

      try {
        const article = commentDeleteButton.closest(".post");
        const postId = article.dataset.postId;

        const { error } = await supabaseClient
          .from("comments")
          .delete()
          .eq("id", commentId)
          .eq("user_id", currentUser.id);

        if (error) throw error;

        // Reload only this post's conversation so all
        // cascaded replies and likes are reflected.
        loadedComments.delete(postId);
        await loadComments(postId, true);

        showMessage("Comment and its replies deleted.");

      } catch (error) {
        showMessage("Comment deletion failed: " + error.message, true);
        commentDeleteButton.disabled = false;
        commentDeleteButton.textContent = "Delete";
      }

      return;
    }

    // LIKE OR UNLIKE POST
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

      likeButton.classList.toggle("liked", !wasLiked);
      likeButton.setAttribute(
        "aria-pressed",
        String(!wasLiked)
      );

      likeButton.textContent =
        wasLiked ? "♡ Like" : "♥ Liked";

      counter.textContent =
        newCount + (newCount === 1 ? " like" : " likes");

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
        likeButton.classList.toggle("liked", wasLiked);
        likeButton.setAttribute(
          "aria-pressed",
          String(wasLiked)
        );

        likeButton.textContent =
          wasLiked ? "♥ Liked" : "♡ Like";

        counter.textContent =
          previousCount +
          (previousCount === 1 ? " like" : " likes");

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

      deleteButton.closest(".post").remove();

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
  // MANUAL FEED REFRESH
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
