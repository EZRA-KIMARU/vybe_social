
document.addEventListener("DOMContentLoaded", () => {
  const message = document.getElementById("message");

  function showMessage(text, success = false) {
    message.textContent = text;
    message.style.color = success ? "#37D6F5" : "#FF8585";
  }

  // REGISTRATION
  const registerForm = document.getElementById("registerForm");

  if (registerForm) {
    registerForm.addEventListener("submit", async (event) => {
      event.preventDefault();

      const button = document.getElementById("registerButton");
      const displayName = document.getElementById("displayName").value.trim();
      const username = document.getElementById("username").value.trim().toLowerCase();
      const email = document.getElementById("email").value.trim();
      const password = document.getElementById("password").value;
      const confirmPassword = document.getElementById("confirmPassword").value;

      if (username.length < 3 || !/^[a-z0-9_]+$/.test(username)) {
        showMessage("Use 3–20 characters: letters, numbers or underscores.");
        return;
      }

      if (password.length < 8) {
        showMessage("Password must contain at least 8 characters.");
        return;
      }

      if (password !== confirmPassword) {
        showMessage("Your passwords do not match.");
        return;
      }

      button.disabled = true;
      button.textContent = "Creating account...";

      try {
        const { data, error } = await supabaseClient.auth.signUp({
          email,
          password,
          options: {
            emailRedirectTo: window.location.origin +
              window.location.pathname.replace("register.html", "login.html"),
            data: {
              username,
              display_name: displayName
            }
          }
        });

        if (error) throw error;

        if (data.session) {
          showMessage("Account created! Welcome to VYBE.", true);
          setTimeout(() => {
            window.location.href = "feed.html";
          }, 1000);
        } else {
          showMessage(
            "Registration successful! Check your email to verify your account.",
            true
          );
          button.textContent = "Account Created";
        }
      } catch (error) {
        showMessage(error.message);
        button.disabled = false;
        button.textContent = "Create Account →";
      }
    });
  }

  // LOGIN
  const loginForm = document.getElementById("loginForm");

  if (loginForm) {
    loginForm.addEventListener("submit", async (event) => {
      event.preventDefault();

      const button = document.getElementById("loginButton");
      const email = document.getElementById("email").value.trim();
      const password = document.getElementById("password").value;

      button.disabled = true;
      button.textContent = "Signing in...";

      try {
        const { error } = await supabaseClient.auth.signInWithPassword({
          email,
          password
        });

        if (error) throw error;

        showMessage("Login successful! Welcome back.", true);

        setTimeout(() => {
          window.location.href = "feed.html";
        }, 800);

      } catch (error) {
        showMessage(error.message);
        button.disabled = false;
        button.textContent = "Log In →";
      }
    });
  }
});
