
// =====================================================
// VYBE — VYBE_007
// Social Feed + Nested Comments + Likes + Notifications
// + Post Options Dropdown Menu
// =====================================================

document.addEventListener("DOMContentLoaded", () => {
  const db = window.supabase.createClient(SUPABASE_URL, SUPABASE_KEY);

  const postsContainer = document.getElementById("postsContainer");
  const postForm = document.getElementById("postForm");
  const postContent = document.getElementById("postContent");
  const publishButton = document.getElementById("publishButton");
  const characterCount = document.getElementById("characterCount");
  const messageBox = document.getElementById("message");
  const welcomeText = document.getElementById("welcomeText");
  const refreshButton = document.getElementById("refreshButton");
  const logoutButton = document.getElementById("logoutButton");

  const notificationButton = document.getElementById("notificationButton");
  const notificationPanel = document.getElementById("notificationPanel");
  const notificationCount = document.getElementById("notificationCount");
  const notificationsList = document.getElementById("notificationsList");
  const markAllReadButton = document.getElementById("markAllReadButton");

  let currentUser = null;
  let currentProfile = null;
  let notificationLoading = false;
  let notificationTimer = null;

  const profileCache = new Map();

  // ---------------------------------------------------
  // HELPERS
  // ---------------------------------------------------

  function escapeHTML(value) {
    return String(value ?? "").replace(/[&<>"']/g, character => ({
      "&": "&amp;",
      "<": "&lt;",
      ">": "&gt;",
      '"': "&quot;",
      "'": "&#039;"
    })[character]);
  }

  function showMessage(text, type = "success") {
    messageBox.textContent = text;
    messageBox.className = `message show ${type}`;

    window.setTimeout(() => {
      messageBox.className = "message";
      messageBox.textContent = "";
    }, 4000);
  }

  function formatTime(dateValue) {
    if (!dateValue) return "Just now";

    const date = new Date(dateValue);
    if (Number.isNaN(date.getTime())) return "Just now";

    const seconds = Math.floor((Date.now() - date.getTime()) / 1000);

    if (seconds < 60) return "Just now";
    if (seconds < 3600) return `${Math.floor(seconds / 60)}m ago`;
    if (seconds < 86400) return `${Math.floor(seconds / 3600)}h ago`;
    if (seconds < 604800) return `${Math.floor(seconds / 86400)}d ago`;

    return date.toLocaleDateString();
  }

  function getInitial(name) {
    return String(name || "V").trim().charAt(0).toUpperCase() || "V";
  }

  function avatarHTML(profile, className = "avatar") {
    const name = profile?.display_name || profile?.username || "VYBE";
    const avatar = profile?.avatar_url;

    if (avatar) {
      return `
        <div class="${className}">
          <img src="${escapeHTML(avatar)}" alt="${escapeHTML(name)}">
        </div>
      `;
    }

    return `<div class="${className}">${escapeHTML(getInitial(name))}</div>`;
  }

  async function getProfiles(userIds) {
    const uniqueIds = [...new Set((userIds || []).filter(Boolean))];
    const missingIds = uniqueIds.filter(id => !profileCache.has(id));

    if (missingIds.length) {
      const { data, error } = await db
        .from("profiles")
        .select("id, username, display_name, avatar_url")
        .in("id", missingIds);

      if (!error && data) {
        data.forEach(profile => profileCache.set(profile.id, profile));
      }
    }

    return uniqueIds.map(id =>
      profileCache.get(id) || {
        id,
        username: "user",
        display_name: "VYBE member",
        avatar_url: null
      }
    );
  }

  function getProfile(userId) {
    return profileCache.get(userId) || {
      id: userId,
      username: "user",
      display_name: "VYBE member",
      avatar_url: null
    };
  }

  // ---------------------------------------------------
  // AUTHENTICATION
  // ---------------------------------------------------

  async function loadCurrentUser() {
    const { data, error } = await db.auth.getUser();

    if (error || !data.user) {
      window.location.href = "login.html";
      return false;
    }

    currentUser = data.user;

    const { data: profile, error: profileError } = await db
      .from("profiles")
      .select("*")
      .eq("id", currentUser.id)
      .maybeSingle();

    if (profileError) console.error("Profile loading error:", profileError);

    currentProfile = profile || {
      id: currentUser.id,
      username: currentUser.email?.split("@")[0] || "member",
      display_name: currentUser.user_metadata?.display_name || "VYBE member"
    };

    profileCache.set(currentUser.id, currentProfile);

    welcomeText.textContent =
      `Welcome back, ${currentProfile.display_name || currentProfile.username}. Connect. Share. Discover.`;

    return true;
  }

  // ---------------------------------------------------
  // POST AND COMMENT LIKES
  // ---------------------------------------------------

  async function getPostLikes(postIds) {
    if (!postIds.length) return [];

    const { data, error } = await db
      .from("likes")
      .select("id, post_id, user_id")
      .in("post_id", postIds);

    if (error) {
      console.error("Post likes error:", error);
      return [];
    }

    return data || [];
  }

  async function getCommentLikes(commentIds) {
    if (!commentIds.length) return [];

    const { data, error } = await db
      .from("comment_likes")
      .select("id, comment_id, user_id")
      .in("comment_id", commentIds);

    if (error) {
      console.error("Comment likes error:", error);
      return [];
    }

    return data || [];
  }

  // ---------------------------------------------------
  // COMMENT TREE
  // ---------------------------------------------------

  function buildCommentTree(comments) {
    const map = new Map();

    comments.forEach(comment => {
      map.set(comment.id, { ...comment, children: [] });
    });

    const roots = [];

    comments.forEach(comment => {
      const node = map.get(comment.id);

      if (comment.parent_comment_id && map.has(comment.parent_comment_id)) {
        map.get(comment.parent_comment_id).children.push(node);
      } else {
        roots.push(node);
      }
    });

    return roots;
  }

  function createCommentElement(comment, likes) {
    const author = getProfile(comment.user_id);

    const commentLikes = likes.filter(
      like => like.comment_id === comment.id
    );

    const likedByMe = commentLikes.some(
      like => like.user_id === currentUser.id
    );

    const likeCount = commentLikes.length;
    const canDelete = comment.user_id === currentUser.id;

    const node = document.createElement("div");
    node.className = "comment-node";
    node.dataset.commentId = comment.id;

    node.innerHTML = `
      <div class="comment-body">
        ${avatarHTML(author, "comment-avatar")}

        <div class="comment-main">
          <div class="comment-author">
            ${escapeHTML(author.display_name || author.username)}
            <span style="color:var(--muted);font-weight:400">
              @${escapeHTML(author.username)}
            </span>
          </div>

          <div class="comment-text">${escapeHTML(comment.content)}</div>

          <div class="comment-meta">
            <button class="comment-action comment-like ${likedByMe ? "liked" : ""}"
                    data-comment-id="${comment.id}">
              ${likedByMe ? "♥" : "♡"} ${likeCount}
            </button>

            <button class="comment-action reply-toggle"
                    data-comment-id="${comment.id}">
              Reply
            </button>

            ${canDelete ? `
              <button class="comment-action comment-delete"
                      data-comment-id="${comment.id}">
                Delete
              </button>
            ` : ""}

            <span style="color:var(--muted);font-size:10px">
              ${formatTime(comment.created_at)}
            </span>
          </div>
        </div>
      </div>

      <form class="reply-form" data-parent-id="${comment.id}">
        <textarea maxlength="1000" placeholder="Write a reply..." required></textarea>
        <button class="reply-submit" type="submit">Reply</button>
      </form>

      <div class="reply-children"></div>
    `;

    return node;
  }

  function renderCommentTree(nodes, likes) {
    const fragment = document.createDocumentFragment();

    nodes.forEach(comment => {
      const element = createCommentElement(comment, likes);
      const childrenContainer = element.querySelector(".reply-children");

      if (comment.children?.length) {
        childrenContainer.appendChild(
          renderCommentTree(comment.children, likes)
        );
      }

      fragment.appendChild(element);
    });

    return fragment;
  }

  // ---------------------------------------------------
  // LOAD COMMENTS
  // ---------------------------------------------------

  async function loadComments(postId, panel) {
    if (panel.dataset.loading === "true") return;

    panel.dataset.loading = "true";

    const list = panel.querySelector(".comment-list");
    list.innerHTML = `<div class="loading">Loading comments...</div>`;

    const { data: comments, error } = await db
      .from("comments")
      .select("*")
      .eq("post_id", postId)
      .order("created_at", { ascending: true });

    if (error) {
      console.error("Comments loading error:", error);
      list.innerHTML = `<div class="notification-empty">Unable to load comments.</div>`;
      panel.dataset.loading = "false";
      return;
    }

    if (!comments || comments.length === 0) {
      list.innerHTML = `<div class="notification-empty">No comments yet. Start the conversation.</div>`;
      panel.dataset.loading = "false";
      return;
    }

    await getProfiles(comments.map(comment => comment.user_id));

    const likes = await getCommentLikes(
      comments.map(comment => comment.id)
    );

    list.innerHTML = "";
    list.appendChild(
      renderCommentTree(buildCommentTree(comments), likes)
    );

    panel.dataset.loading = "false";
  }

  // ---------------------------------------------------
  // POST ELEMENT
  // ---------------------------------------------------

  function createPostElement(post, likes) {
    const author = getProfile(post.user_id);

    const postLikes = likes.filter(
      like => like.post_id === post.id
    );

    const likedByMe = postLikes.some(
      like => like.user_id === currentUser.id
    );

    const likeCount = postLikes.length;
    const canDelete = post.user_id === currentUser.id;

    const article = document.createElement("article");
    article.className = "post-card";
    article.dataset.postId = post.id;

    article.innerHTML = `
      <div class="post-top">
        <div class="author-info">
          ${avatarHTML(author)}
          <div>
            <div class="author-name">
              ${escapeHTML(author.display_name || author.username)}
            </div>
            <div class="author-username">
              @${escapeHTML(author.username)}
            </div>
            <div class="post-time">
              ${formatTime(post.created_at)}
            </div>
          </div>
        </div>

        ${canDelete ? `
          <div class="post-menu-wrap">
            <button class="post-menu-toggle"
                    data-post-id="${post.id}"
                    aria-label="Post options"
                    aria-expanded="false"
                    title="Post options">⋯</button>

            <div class="post-menu" data-post-menu="${post.id}">
              <button class="post-menu-item delete-option"
                      data-post-id="${post.id}">
                <span>🗑</span> Delete post
              </button>
              <button class="post-menu-item cancel-option"
                      data-post-id="${post.id}">
                Cancel
              </button>
            </div>
          </div>
        ` : ""}
      </div>

      <div class="post-content">${escapeHTML(post.content)}</div>

      <div class="post-actions">
        <button class="action-button post-like ${likedByMe ? "liked" : ""}"
                data-post-id="${post.id}">
          ${likedByMe ? "♥" : "♡"} <span>${likeCount}</span> Like
        </button>

        <button class="action-button comment-toggle"
                data-post-id="${post.id}">
          ◯ Comment
        </button>
      </div>

      <div class="comments-panel" data-post-id="${post.id}">
        <form class="comment-form" data-post-id="${post.id}">
          <textarea maxlength="1000" placeholder="Write a comment..." required></textarea>
          <button class="comment-submit" type="submit">Send</button>
        </form>
        <div class="comment-list"></div>
      </div>
    `;

    return article;
  }

  // ---------------------------------------------------
  // LOAD POSTS
  // ---------------------------------------------------

  async function loadPosts() {
    postsContainer.innerHTML =
      `<div class="loading">Loading your VYBE feed...</div>`;

    const { data: posts, error } = await db
      .from("posts")
      .select("*")
      .order("created_at", { ascending: false });

    if (error) {
      console.error("Posts loading error:", error);
      postsContainer.innerHTML =
        `<div class="empty-feed">Unable to load posts. Please refresh and try again.</div>`;
      return;
    }

    if (!posts || posts.length === 0) {
      postsContainer.innerHTML =
        `<div class="empty-feed">Your feed is waiting for its first post. Share something with your VYBE!</div>`;
      return;
    }

    await getProfiles(posts.map(post => post.user_id));

    const likes = await getPostLikes(posts.map(post => post.id));

    postsContainer.innerHTML = "";

    posts.forEach(post => {
      postsContainer.appendChild(createPostElement(post, likes));
    });
  }

  // ---------------------------------------------------
  // PUBLISH POST
  // ---------------------------------------------------

  postContent.addEventListener("input", () => {
    characterCount.textContent = `${postContent.value.length} / 2000`;
  });

  postForm.addEventListener("submit", async event => {
    event.preventDefault();

    const content = postContent.value.trim();

    if (!content) {
      showMessage("Please write something before publishing.", "error");
      return;
    }

    publishButton.disabled = true;
    publishButton.textContent = "Publishing...";

    const { data: insertedPost, error } = await db
      .from("posts")
      .insert({
        user_id: currentUser.id,
        content
      })
      .select()
      .single();

    if (error) {
      console.error("Publish error:", error);
      showMessage("Your post could not be published. Please try again.", "error");
      publishButton.disabled = false;
      publishButton.textContent = "Publish post";
      return;
    }

    postContent.value = "";
    characterCount.textContent = "0 / 2000";

    const emptyFeed = postsContainer.querySelector(".empty-feed");
    if (emptyFeed) postsContainer.innerHTML = "";

    postsContainer.prepend(createPostElement(insertedPost, []));

    showMessage("Your post is live on VYBE!", "success");

    publishButton.disabled = false;
    publishButton.textContent = "Publish post";
  });

  // ---------------------------------------------------
  // CLOSE ALL POST MENUS
  // ---------------------------------------------------

  function closePostMenus(exceptMenu = null) {
    document.querySelectorAll(".post-menu.open").forEach(menu => {
      if (menu !== exceptMenu) {
        menu.classList.remove("open");

        const wrap = menu.closest(".post-menu-wrap");
        const button = wrap?.querySelector(".post-menu-toggle");

        if (button) button.setAttribute("aria-expanded", "false");
      }
    });
  }

  // ---------------------------------------------------
  // POST AND COMMENT INTERACTIONS
  // ---------------------------------------------------

  postsContainer.addEventListener("click", async event => {
    const target = event.target;

    // OPEN THREE-DOT MENU
    const menuToggle = target.closest(".post-menu-toggle");

    if (menuToggle) {
      const wrap = menuToggle.closest(".post-menu-wrap");
      const menu = wrap.querySelector(".post-menu");
      const shouldOpen = !menu.classList.contains("open");

      closePostMenus(menu);

      menu.classList.toggle("open", shouldOpen);
      menuToggle.setAttribute("aria-expanded", String(shouldOpen));
      return;
    }

    // CANCEL MENU
    const cancelOption = target.closest(".cancel-option");

    if (cancelOption) {
      closePostMenus();
      return;
    }

    // DELETE POST FROM MENU
    const deleteOption = target.closest(".delete-option");

    if (deleteOption) {
      const postId = deleteOption.dataset.postId;

      closePostMenus();

      if (!confirm("Are you sure you want to delete this post?")) return;

      deleteOption.disabled = true;

      const { error } = await db
        .from("posts")
        .delete()
        .eq("id", postId)
        .eq("user_id", currentUser.id);

      if (error) {
        console.error("Post delete error:", error);
        alert("Unable to delete this post. Please try again.");
        return;
      }

      const postCard = [...postsContainer.querySelectorAll(".post-card")]
        .find(card => card.dataset.postId === postId);

      if (postCard) postCard.remove();

      if (!postsContainer.querySelector(".post-card")) {
        postsContainer.innerHTML =
          `<div class="empty-feed">Your feed is waiting for its first post. Share something with your VYBE!</div>`;
      }

      return;
    }

    // LIKE POST
    const postLikeButton = target.closest(".post-like");

    if (postLikeButton) {
      const postId = postLikeButton.dataset.postId;
      const wasLiked = postLikeButton.classList.contains("liked");
      const countElement = postLikeButton.querySelector("span");
      const oldCount = Number(countElement.textContent || 0);

      postLikeButton.classList.toggle("liked", !wasLiked);

      postLikeButton.innerHTML =
        `${wasLiked ? "♡" : "♥"} <span>${Math.max(0, oldCount + (wasLiked ? -1 : 1))}</span> Like`;

      const result = wasLiked
        ? await db.from("likes")
            .delete()
            .eq("post_id", postId)
            .eq("user_id", currentUser.id)
        : await db.from("likes")
            .insert({
              post_id: postId,
              user_id: currentUser.id
            });

      if (result.error) {
        console.error("Post like error:", result.error);
        postLikeButton.classList.toggle("liked", wasLiked);
        postLikeButton.innerHTML =
          `${wasLiked ? "♥" : "♡"} <span>${oldCount}</span> Like`;
      }

      return;
    }

    // OPEN COMMENTS
    const commentToggle = target.closest(".comment-toggle");

    if (commentToggle) {
      const postCard = commentToggle.closest(".post-card");
      const panel = postCard.querySelector(".comments-panel");

      panel.classList.toggle("open");

      if (panel.classList.contains("open") &&
          panel.dataset.loaded !== "true") {
        await loadComments(postCard.dataset.postId, panel);
        panel.dataset.loaded = "true";
      }

      return;
    }

    // LIKE COMMENT OR REPLY
    const commentLikeButton = target.closest(".comment-like");

    if (commentLikeButton) {
      const commentId = commentLikeButton.dataset.commentId;
      const wasLiked = commentLikeButton.classList.contains("liked");
      const oldText = commentLikeButton.textContent.trim();
      const oldCount = Number(oldText.replace(/[^0-9]/g, "")) || 0;

      commentLikeButton.classList.toggle("liked", !wasLiked);
      commentLikeButton.textContent =
        `${wasLiked ? "♡" : "♥"} ${Math.max(0, oldCount + (wasLiked ? -1 : 1))}`;

      const result = wasLiked
        ? await db.from("comment_likes")
            .delete()
            .eq("comment_id", commentId)
            .eq("user_id", currentUser.id)
        : await db.from("comment_likes")
            .insert({
              comment_id: commentId,
              user_id: currentUser.id
            });

      if (result.error) {
        console.error("Comment like error:", result.error);
        commentLikeButton.classList.toggle("liked", wasLiked);
        commentLikeButton.textContent = oldText;
      }

      return;
    }

    // OPEN REPLY FORM
    const replyToggle = target.closest(".reply-toggle");

    if (replyToggle) {
      const commentNode = replyToggle.closest(".comment-node");
      const replyForm = commentNode.querySelector(".reply-form");

      replyForm.classList.toggle("open");

      if (replyForm.classList.contains("open")) {
        replyForm.querySelector("textarea").focus();
      }

      return;
    }

    // DELETE COMMENT OR REPLY
    const commentDelete = target.closest(".comment-delete");

    if (commentDelete) {
      const commentId = commentDelete.dataset.commentId;

      if (!confirm("Delete this comment and its replies?")) return;

      const { error } = await db
        .from("comments")
        .delete()
        .eq("id", commentId)
        .eq("user_id", currentUser.id);

      if (error) {
        console.error("Comment delete error:", error);
        alert("Unable to delete this comment.");
        return;
      }

      const postCard = commentDelete.closest(".post-card");
      const panel = postCard.querySelector(".comments-panel");

      await loadComments(postCard.dataset.postId, panel);
      panel.dataset.loaded = "true";
    }
  });

  // Close a post menu when clicking elsewhere on the page.
  document.addEventListener("click", event => {
    if (!event.target.closest(".post-menu-wrap")) {
      closePostMenus();
    }
  });

  // ---------------------------------------------------
  // COMMENT AND REPLY SUBMISSION
  // ---------------------------------------------------

  postsContainer.addEventListener("submit", async event => {
    const form = event.target;

    // TOP-LEVEL COMMENT
    if (form.matches(".comment-form")) {
      event.preventDefault();

      const postId = form.dataset.postId;
      const textarea = form.querySelector("textarea");
      const content = textarea.value.trim();
      const button = form.querySelector("button");

      if (!content) return;

      button.disabled = true;
      button.textContent = "Sending...";

      const { error } = await db
        .from("comments")
        .insert({
          post_id: postId,
          user_id: currentUser.id,
          content
        });

      if (error) {
        console.error("Comment submission error:", error);
        alert("Unable to send your comment.");
        button.disabled = false;
        button.textContent = "Send";
        return;
      }

      textarea.value = "";
      button.disabled = false;
      button.textContent = "Send";

      const panel = form.closest(".comments-panel");
      await loadComments(postId, panel);
      panel.dataset.loaded = "true";

      return;
    }

    // NESTED REPLY
    if (form.matches(".reply-form")) {
      event.preventDefault();

      const parentId = form.dataset.parentId;
      const textarea = form.querySelector("textarea");
      const content = textarea.value.trim();
      const button = form.querySelector("button");

      if (!content) return;

      const postCard = form.closest(".post-card");
      const postId = postCard.dataset.postId;

      button.disabled = true;
      button.textContent = "Sending...";

      const { error } = await db
        .from("comments")
        .insert({
          post_id: postId,
          user_id: currentUser.id,
          parent_comment_id: parentId,
          content
        });

      if (error) {
        console.error("Reply submission error:", error);
        alert("Unable to send your reply.");
        button.disabled = false;
        button.textContent = "Reply";
        return;
      }

      textarea.value = "";
      button.disabled = false;
      button.textContent = "Reply";
      form.classList.remove("open");

      const panel = postCard.querySelector(".comments-panel");
      await loadComments(postId, panel);
      panel.dataset.loaded = "true";
    }
  });

  // ---------------------------------------------------
  // NOTIFICATIONS
  // ---------------------------------------------------

  function notificationMessage(notification) {
    const actor = getProfile(notification.actor_id);
    const name = actor.display_name || actor.username || "Someone";

    const messages = {
      post_like: `${name} liked your post.`,
      post_comment: `${name} commented on your post.`,
      comment_reply: `${name} replied to your comment.`,
      comment_like: `${name} liked your comment.`
    };

    return messages[notification.type] || `${name} interacted with you.`;
  }

  async function loadNotifications() {
    if (!currentUser || notificationLoading) return;

    notificationLoading = true;

    try {
      const { data: notifications, error } = await db
        .from("notifications")
        .select("*")
        .eq("recipient_id", currentUser.id)
        .order("created_at", { ascending: false })
        .limit(30);

      if (error) {
        console.error("Notifications loading error:", error);
        notificationsList.innerHTML =
          `<div class="notification-empty">Unable to load notifications.</div>`;
        return;
      }

      const items = notifications || [];
      const unreadCount = items.filter(item => !item.is_read).length;

      notificationCount.textContent =
        unreadCount > 99 ? "99+" : String(unreadCount);

      notificationCount.classList.toggle("visible", unreadCount > 0);

      if (!items.length) {
        notificationsList.innerHTML =
          `<div class="notification-empty">You're all caught up. No notifications yet.</div>`;
        return;
      }

      await getProfiles(items.map(item => item.actor_id));

      notificationsList.innerHTML = "";

      items.forEach(notification => {
        const item = document.createElement("div");

        item.className =
          `notification-item ${notification.is_read ? "" : "unread"}`;

        item.dataset.notificationId = notification.id;
        item.dataset.postId = notification.post_id || "";
        item.dataset.commentId = notification.comment_id || "";
        item.dataset.type = notification.type;

        item.innerHTML = `
          <span class="notification-dot ${notification.is_read ? "read" : ""}"></span>
          <div class="notification-copy">
            <p>${escapeHTML(notificationMessage(notification))}</p>
            <small>${formatTime(notification.created_at)}</small>
          </div>
        `;

        notificationsList.appendChild(item);
      });

    } finally {
      notificationLoading = false;
    }
  }

  async function markNotificationRead(notificationId) {
    const { error } = await db
      .from("notifications")
      .update({ is_read: true })
      .eq("id", notificationId)
      .eq("recipient_id", currentUser.id);

    if (error) console.error("Mark notification read error:", error);
  }

  async function markAllNotificationsRead() {
    markAllReadButton.disabled = true;

    const { error } = await db
      .from("notifications")
      .update({ is_read: true })
      .eq("recipient_id", currentUser.id)
      .eq("is_read", false);

    if (error) {
      console.error("Mark all notifications read error:", error);
      alert("Unable to update notifications.");
    } else {
      await loadNotifications();
    }

    markAllReadButton.disabled = false;
  }

  // ---------------------------------------------------
  // NOTIFICATION PANEL
  // ---------------------------------------------------

  notificationButton.addEventListener("click", async () => {
    const isOpen = notificationPanel.classList.toggle("open");

    notificationButton.setAttribute("aria-expanded", String(isOpen));

    if (isOpen) await loadNotifications();
  });

  document.addEventListener("click", event => {
    if (!event.target.closest(".notification-wrap")) {
      notificationPanel.classList.remove("open");
      notificationButton.setAttribute("aria-expanded", "false");
    }
  });

  markAllReadButton.addEventListener("click", markAllNotificationsRead);

  notificationsList.addEventListener("click", async event => {
    const item = event.target.closest(".notification-item");
    if (!item) return;

    const notificationId = item.dataset.notificationId;
    const postId = item.dataset.postId;
    const commentId = item.dataset.commentId;
    const type = item.dataset.type;

    if (item.classList.contains("unread")) {
      await markNotificationRead(notificationId);
    }

    await loadNotifications();

    notificationPanel.classList.remove("open");
    notificationButton.setAttribute("aria-expanded", "false");

    if (!postId) return;

    let postCard = [...postsContainer.querySelectorAll(".post-card")]
      .find(card => card.dataset.postId === postId);

    if (!postCard) {
      await loadPosts();

      postCard = [...postsContainer.querySelectorAll(".post-card")]
        .find(card => card.dataset.postId === postId);
    }

    if (!postCard) {
      alert("This post may have been deleted.");
      return;
    }

    postCard.scrollIntoView({ behavior: "smooth", block: "center" });
    postCard.style.borderColor = "var(--cyan)";

    window.setTimeout(() => {
      postCard.style.borderColor = "";
    }, 2500);

    if (type === "post_like") return;

    const panel = postCard.querySelector(".comments-panel");
    panel.classList.add("open");

    await loadComments(postId, panel);
    panel.dataset.loaded = "true";

    if (commentId) {
      window.setTimeout(() => {
        const commentElement = panel.querySelector(
          `[data-comment-id="${CSS.escape(commentId)}"]`
        );

        if (commentElement) {
          commentElement.scrollIntoView({
            behavior: "smooth",
            block: "center"
          });

          commentElement.style.outline = "1px solid var(--cyan)";
          commentElement.style.borderRadius = "10px";

          window.setTimeout(() => {
            commentElement.style.outline = "";
          }, 2500);
        }
      }, 100);
    }
  });

  // ---------------------------------------------------
  // REFRESH
  // ---------------------------------------------------

  refreshButton.addEventListener("click", async () => {
    refreshButton.disabled = true;
    refreshButton.textContent = "Refreshing...";

    await loadPosts();
    await loadNotifications();

    refreshButton.disabled = false;
    refreshButton.textContent = "↻ Refresh";
  });

  // ---------------------------------------------------
  // LOG OUT
  // ---------------------------------------------------

  logoutButton.addEventListener("click", async () => {
    logoutButton.disabled = true;
    logoutButton.textContent = "Logging out...";

    if (notificationTimer) clearInterval(notificationTimer);

    const { error } = await db.auth.signOut();

    if (error) {
      console.error("Logout error:", error);
      alert("Unable to log out. Please try again.");
      logoutButton.disabled = false;
      logoutButton.textContent = "Log out";
      return;
    }

    window.location.href = "login.html";
  });

  // ---------------------------------------------------
  // START VYBE
  // ---------------------------------------------------

  async function startFeed() {
    const authenticated = await loadCurrentUser();
    if (!authenticated) return;

    await loadPosts();
    await loadNotifications();

    notificationTimer = window.setInterval(() => {
      loadNotifications();
    }, 30000);
  }

  startFeed();
});
