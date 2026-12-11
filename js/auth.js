(() => {
    const { apiFetch, showToast, getSession, logout } = window.FoodShare;

    const loginForm = document.getElementById("loginForm");
    const registerForm = document.getElementById("registerForm");
    const showLoginTab = document.getElementById("showLoginTab");
    const showRegisterTab = document.getElementById("showRegisterTab");
    const regRole = document.getElementById("regRole");
    const ngoRegFields = document.getElementById("ngoRegFields");
    const params = new URLSearchParams(window.location.search);
    const nextTarget = params.get("next");

    function roleHome(role) {
        if (nextTarget && /^[a-z0-9_-]+\.html$/i.test(nextTarget)) return nextTarget;
        return `${role}.html`;
    }

    showLoginTab.addEventListener("click", () => {
        showLoginTab.classList.add("active");
        showRegisterTab.classList.remove("active");
        loginForm.style.display = "flex";
        registerForm.style.display = "none";
    });

    showRegisterTab.addEventListener("click", () => {
        showRegisterTab.classList.add("active");
        showLoginTab.classList.remove("active");
        registerForm.style.display = "flex";
        loginForm.style.display = "none";
    });

    regRole.addEventListener("change", () => {
        ngoRegFields.style.display = regRole.value === "ngo" ? "flex" : "none";
    });

    async function doLogin(email, password) {
        try {
            const { user } = await apiFetch("/api/auth/login", {
                method: "POST",
                body: { email, password }
            });
            showToast(`Welcome back, ${user.name}!`);
            window.setTimeout(() => {
                window.location.href = roleHome(user.role);
            }, 450);
        } catch (err) {
            const isStaticOrOffline =
                window.location.protocol === "file:" ||
                /failed to fetch|networkerror|404|405/i.test(err.message || "");
            showToast(
                isStaticOrOffline
                    ? "Start the server with 'node server.js' and open http://localhost:3000/auth.html to sign in."
                    : err.message
            );
        }
    }

    loginForm.addEventListener("submit", (e) => {
        e.preventDefault();
        doLogin(
            document.getElementById("loginEmail").value,
            document.getElementById("loginPassword").value
        );
    });

    registerForm.addEventListener("submit", async (e) => {
        e.preventDefault();
        try {
            const { user } = await apiFetch("/api/auth/register", {
                method: "POST",
                body: {
                    name: document.getElementById("regName").value,
                    email: document.getElementById("regEmail").value,
                    role: regRole.value,
                    organization_name: document.getElementById("regOrgName").value,
                    registration_no: document.getElementById("regOrgNo").value,
                    district: document.getElementById("regDistrict").value,
                    phone: document.getElementById("regPhone").value,
                    password: document.getElementById("regPassword").value
                }
            });
            showToast(`Account created! Redirecting to ${user.role} dashboard...`);
            window.setTimeout(() => {
                window.location.href = roleHome(user.role);
            }, 500);
        } catch (err) {
            showToast(err.message);
        }
    });

    const toggleLoginPass = document.getElementById("toggleLoginPass");
    const loginPasswordInput = document.getElementById("loginPassword");
    const loginEmailInput = document.getElementById("loginEmail");

    if (toggleLoginPass && loginPasswordInput) {
        toggleLoginPass.addEventListener("click", () => {
            const isHidden = loginPasswordInput.type === "password";
            loginPasswordInput.type = isHidden ? "text" : "password";
            toggleLoginPass.textContent = isHidden ? "Hide" : "Show";
            toggleLoginPass.setAttribute("aria-label", isHidden ? "Hide password" : "Show password");
        });
    }

    function fillCredentials(email, password) {
        if (loginEmailInput) loginEmailInput.value = email || "";
        if (loginPasswordInput) loginPasswordInput.value = password || "Password123!";
    }

    document.querySelectorAll(".fill-cred-btn").forEach((btn) => {
        btn.addEventListener("click", () => {
            fillCredentials(btn.dataset.email, btn.dataset.pass);
            document.querySelectorAll(".fill-cred-btn").forEach((b) => {
                b.textContent = "Fill";
            });
            btn.textContent = "Filled ✓";
            const submitBtn = loginForm.querySelector('button[type="submit"]');
            if (submitBtn) submitBtn.focus({ preventScroll: true });
            window.setTimeout(() => {
                if (btn.textContent === "Filled ✓") btn.textContent = "Fill";
            }, 1800);
        });
    });

    document.querySelectorAll(".quick-signin-btn").forEach((btn) => {
        btn.addEventListener("click", () => {
            fillCredentials(btn.dataset.email, btn.dataset.pass);
            doLogin(btn.dataset.email, btn.dataset.pass || "Password123!");
        });
    });

    document.querySelectorAll(".demo-btn").forEach((btn) => {
        btn.addEventListener("click", () => {
            doLogin(btn.dataset.email, "Password123!");
        });
    });

    (async () => {
        const { user } = await getSession();
        if (!user) return;
        const box = document.getElementById("activeSessionBox");
        box.style.display = "flex";
        document.getElementById("currentSessionName").textContent = user.name;
        document.getElementById("currentSessionRole").textContent = `${user.role.toUpperCase()} • ${user.email}`;
        document.getElementById("goMyDashBtn").href = `${user.role}.html`;
        document.getElementById("portalLogoutBtn").addEventListener("click", logout);
    })();
})();
