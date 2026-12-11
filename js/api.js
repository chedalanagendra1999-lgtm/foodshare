window.FoodShare = (() => {
    const STATUS_LABELS = {
        available: "Available",
        requested: "Requested",
        assigned: "Approved",
        picked_up: "Picked Up",
        delivered: "Delivered",
        cancelled: "Cancelled",
        pending: "Pending",
        verified: "Verified",
        rejected: "Rejected",
        approved: "Approved",
        fulfilled: "Fulfilled",
        declined: "Declined",
        active: "Active",
        suspended: "Suspended"
    };

    function escapeHtml(str) {
        return String(str ?? "")
            .replace(/&/g, "&amp;")
            .replace(/</g, "&lt;")
            .replace(/>/g, "&gt;")
            .replace(/"/g, "&quot;")
            .replace(/'/g, "&#39;");
    }

    async function apiFetch(url, options = {}) {
        const config = {
            credentials: "same-origin",
            headers: {
                "Content-Type": "application/json",
                ...(options.headers || {})
            },
            ...options
        };
        if (config.body && typeof config.body !== "string") {
            config.body = JSON.stringify(config.body);
        }
        const res = await fetch(url, config);
        const data = await res.json().catch(() => ({}));
        if (!res.ok) {
            throw new Error(data.error || `Request failed (${res.status})`);
        }
        return data;
    }

    function showToast(message) {
        let toast = document.getElementById("toast");
        if (!toast) {
            toast = document.createElement("div");
            toast.id = "toast";
            toast.className = "toast";
            toast.setAttribute("role", "status");
            toast.setAttribute("aria-live", "polite");
            document.body.appendChild(toast);
        }
        toast.textContent = message;
        toast.classList.add("show");
        window.clearTimeout(showToast.timer);
        showToast.timer = window.setTimeout(() => toast.classList.remove("show"), 3400);
    }

    function statusBadge(status) {
        const safe = escapeHtml(status || "available");
        const label = STATUS_LABELS[status] || safe;
        return `<span class="status-pill status-${safe}">${escapeHtml(label)}</span>`;
    }

    function formatDate(dateStr) {
        if (!dateStr) return "—";
        const d = new Date(dateStr.includes("T") ? dateStr : dateStr.replace(" ", "T") + "Z");
        if (Number.isNaN(d.getTime())) return escapeHtml(dateStr);
        return d.toLocaleString(undefined, {
            month: "short",
            day: "numeric",
            hour: "numeric",
            minute: "2-digit"
        });
    }

    async function getSession() {
        try {
            return await apiFetch("/api/auth/me");
        } catch {
            return { user: null, ngo: null };
        }
    }

    async function logout() {
        await apiFetch("/api/auth/logout", { method: "POST" });
        window.location.href = "auth.html";
    }

    function getExpiryMeta(deadline) {
        if (!deadline) {
            return { label: "Flexible pickup", badgeText: "Available", urgency: "fresh", expired: false, hoursLeft: 999 };
        }
        const ms = new Date(deadline).getTime();
        if (Number.isNaN(ms)) {
            return { label: escapeHtml(deadline), badgeText: "Available", urgency: "fresh", expired: false, hoursLeft: 999 };
        }
        const hoursLeft = (ms - Date.now()) / 3600000;
        const label = formatDate(deadline);
        if (hoursLeft <= 0) {
            return { label, badgeText: "Expired", urgency: "expired", expired: true, hoursLeft };
        }
        if (hoursLeft <= 6) {
            const mins = Math.max(15, Math.round(hoursLeft * 60));
            return { label, badgeText: hoursLeft < 1 ? `Expires in ${mins}m` : `Expires in ${Math.ceil(hoursLeft)}h`, urgency: "urgent", expired: false, hoursLeft };
        }
        if (hoursLeft <= 24) {
            return { label, badgeText: `Expiring in ${Math.round(hoursLeft)}h`, urgency: "soon", expired: false, hoursLeft };
        }
        return { label, badgeText: "Fresh", urgency: "fresh", expired: false, hoursLeft };
    }

    function generateQrSvg(text, size = 108) {
        const bytes = Array.from(new TextEncoder().encode(String(text || "FOODSHARE")));
        const versions = [
            { v: 2, size: 25, dataCw: 34, ecCw: 10, align: [18] },
            { v: 3, size: 29, dataCw: 55, ecCw: 15, align: [22] },
            { v: 4, size: 33, dataCw: 80, ecCw: 20, align: [26] }
        ];
        const cfg = versions.find((c) => bytes.length + 2 <= c.dataCw) || versions[2];
        const payload = bytes.slice(0, cfg.dataCw - 2);

        const bits = [];
        const pushBits = (val, len) => {
            for (let i = len - 1; i >= 0; i -= 1) bits.push((val >> i) & 1);
        };
        pushBits(0b0100, 4);
        pushBits(payload.length, 8);
        payload.forEach((b) => pushBits(b, 8));
        for (let i = 0; i < 4 && bits.length < cfg.dataCw * 8; i += 1) bits.push(0);
        while (bits.length % 8 !== 0) bits.push(0);
        const padBytes = [0xec, 0x11];
        let padIdx = 0;
        while (bits.length < cfg.dataCw * 8) {
            pushBits(padBytes[padIdx % 2], 8);
            padIdx += 1;
        }

        const dataBytes = [];
        for (let i = 0; i < bits.length; i += 8) {
            let b = 0;
            for (let j = 0; j < 8; j += 1) b = (b << 1) | bits[i + j];
            dataBytes.push(b);
        }

        const gfExp = new Uint8Array(512);
        const gfLog = new Uint8Array(256);
        let x = 1;
        for (let i = 0; i < 255; i += 1) {
            gfExp[i] = x;
            gfLog[x] = i;
            x <<= 1;
            if (x & 0x100) x ^= 0x11d;
        }
        for (let i = 255; i < 512; i += 1) gfExp[i] = gfExp[i - 255];
        const gfMul = (a, b) => (a === 0 || b === 0 ? 0 : gfExp[gfLog[a] + gfLog[b]]);

        let gen = [1];
        for (let i = 0; i < cfg.ecCw; i += 1) {
            const next = new Array(gen.length + 1).fill(0);
            for (let j = 0; j < gen.length; j += 1) {
                next[j] ^= gen[j];
                next[j + 1] ^= gfMul(gen[j], gfExp[i]);
            }
            gen = next;
        }

        const ec = new Array(cfg.ecCw).fill(0);
        for (const d of dataBytes) {
            const factor = d ^ ec.shift();
            ec.push(0);
            if (factor !== 0) {
                for (let j = 0; j < cfg.ecCw; j += 1) ec[j] ^= gfMul(gen[j + 1], factor);
            }
        }
        const allCodewords = [...dataBytes, ...ec];
        const stream = [];
        allCodewords.forEach((cw) => {
            for (let i = 7; i >= 0; i -= 1) stream.push((cw >> i) & 1);
        });

        const n = cfg.size;
        const grid = Array.from({ length: n }, () => new Array(n).fill(-1));
        const reserved = Array.from({ length: n }, () => new Array(n).fill(false));

        const setMod = (r, c, val, lock = true) => {
            if (r < 0 || c < 0 || r >= n || c >= n) return;
            grid[r][c] = val;
            if (lock) reserved[r][c] = true;
        };

        const placeFinder = (r0, c0) => {
            for (let r = -1; r <= 7; r += 1) {
                for (let c = -1; c <= 7; c += 1) {
                    const rr = r0 + r;
                    const cc = c0 + c;
                    if (rr < 0 || cc < 0 || rr >= n || cc >= n) continue;
                    const inOuter = r >= 0 && r <= 6 && c >= 0 && c <= 6;
                    const isDark = inOuter && (r === 0 || r === 6 || c === 0 || c === 6 || (r >= 2 && r <= 4 && c >= 2 && c <= 4));
                    setMod(rr, cc, isDark ? 1 : 0);
                }
            }
        };
        placeFinder(0, 0);
        placeFinder(0, n - 7);
        placeFinder(n - 7, 0);

        for (const a of cfg.align) {
            for (let r = -2; r <= 2; r += 1) {
                for (let c = -2; c <= 2; c += 1) {
                    const isDark = Math.abs(r) === 2 || Math.abs(c) === 2 || (r === 0 && c === 0);
                    setMod(a + r, a + c, isDark ? 1 : 0);
                }
            }
        }

        for (let i = 8; i < n - 8; i += 1) {
            setMod(6, i, i % 2 === 0 ? 1 : 0);
            setMod(i, 6, i % 2 === 0 ? 1 : 0);
        }
        setMod(4 * cfg.v + 9, 8, 1);

        const formatBits = [1, 1, 1, 0, 1, 1, 1, 1, 1, 0, 0, 0, 1, 0, 0];
        for (let i = 0; i <= 5; i += 1) setMod(8, i, formatBits[i]);
        setMod(8, 7, formatBits[6]);
        setMod(8, 8, formatBits[7]);
        setMod(7, 8, formatBits[8]);
        for (let i = 0; i <= 5; i += 1) setMod(5 - i, 8, formatBits[9 + i]);
        for (let i = 0; i < 7; i += 1) setMod(n - 1 - i, 8, formatBits[i]);
        for (let i = 0; i < 8; i += 1) setMod(8, n - 8 + i, formatBits[7 + i]);

        let bitIdx = 0;
        let dirUp = true;
        for (let col = n - 1; col > 0; col -= 2) {
            if (col === 6) col -= 1;
            for (let step = 0; step < n; step += 1) {
                const row = dirUp ? n - 1 - step : step;
                for (let dx = 0; dx < 2; dx += 1) {
                    const c = col - dx;
                    if (!reserved[row][c]) {
                        const raw = bitIdx < stream.length ? stream[bitIdx] : 0;
                        bitIdx += 1;
                        const masked = (row + c) % 2 === 0 ? raw ^ 1 : raw;
                        setMod(row, c, masked, false);
                    }
                }
            }
            dirUp = !dirUp;
        }

        let rects = "";
        for (let r = 0; r < n; r += 1) {
            for (let c = 0; c < n; c += 1) {
                if (grid[r][c] === 1) rects += `<rect x="${c + 2}" y="${r + 2}" width="1" height="1"/>`;
            }
        }
        const total = n + 4;
        return `<svg class="qr-svg" viewBox="0 0 ${total} ${total}" width="${size}" height="${size}" role="img" aria-label="QR code for ${escapeHtml(text)}"><rect width="${total}" height="${total}" rx="2" fill="#ffffff"/><g fill="#123d2d">${rects}</g></svg>`;
    }

    function derivePickupCode(trackingCode) {
        return `QR-${String(trackingCode || "FS").replace(/[^A-Za-z0-9]/g, "").toUpperCase()}`;
    }

    function renderQrPassHtml(donation) {
        const pickupCode = donation.pickup_code || derivePickupCode(donation.tracking_code);
        const qrPayload = `FOODSHARE|${donation.tracking_code}|${pickupCode}`;
        return `
            <div class="qr-pass-card">
                <div class="qr-pass-code">${generateQrSvg(qrPayload, 96)}</div>
                <div class="qr-pass-info">
                    <span class="section-kicker">QR Pickup Verification</span>
                    <h4>Scan or verify code at pickup</h4>
                    <p>Show this QR code to the assigned volunteer during collection.</p>
                    <div class="qr-token-row">
                        <span>Verification Code:</span>
                        <code>${escapeHtml(pickupCode)}</code>
                    </div>
                </div>
            </div>
        `;
    }

    function ensureTrackingModal() {
        let modal = document.getElementById("trackingModal");
        if (modal) return modal;
        modal = document.createElement("div");
        modal.id = "trackingModal";
        modal.className = "fs-modal-backdrop";
        modal.innerHTML = `
            <div class="fs-modal" role="dialog" aria-modal="true" aria-labelledby="trackModalTitle">
                <div class="fs-modal-header">
                    <div>
                        <span class="section-kicker">Live Tracking</span>
                        <h3 id="trackModalTitle">Donation Timeline</h3>
                    </div>
                    <button type="button" class="fs-modal-close" aria-label="Close modal">✕</button>
                </div>
                <div id="trackModalBody" class="fs-modal-body"></div>
            </div>
        `;
        document.body.appendChild(modal);
        modal.querySelector(".fs-modal-close").addEventListener("click", () => modal.classList.remove("open"));
        modal.addEventListener("click", (e) => {
            if (e.target === modal) modal.classList.remove("open");
        });
        return modal;
    }

    async function openTrackingModal(trackingCode) {
        const modal = ensureTrackingModal();
        const body = document.getElementById("trackModalBody");
        modal.classList.add("open");
        body.innerHTML = `<p class="muted-text">Loading tracking history for ${escapeHtml(trackingCode)}...</p>`;
        try {
            const data = await apiFetch(`/api/track/${encodeURIComponent(trackingCode)}`);
            const d = data.donation;
            const steps = ["available", "requested", "assigned", "picked_up", "delivered"];
            const currentIdx = steps.indexOf(d.status);

            const metaBits = [
                d.category ? `<span class="meta-chip green">${escapeHtml(d.category)}</span>` : "",
                d.storage_type ? `<span class="meta-chip">${escapeHtml(d.storage_type)}</span>` : "",
                d.prepared_at ? `<span class="meta-chip">Prepared ${formatDate(d.prepared_at)}</span>` : "",
                d.allergens ? `<span class="meta-chip orange">Allergens: ${escapeHtml(d.allergens)}</span>` : "",
                d.deadline ? `<span class="meta-chip">Safe until ${formatDate(d.deadline)}</span>` : ""
            ].filter(Boolean).join("");

            body.innerHTML = `
                <div class="track-summary">
                    <div style="display:flex; gap:12px; align-items:center;">
                        ${d.image_url ? `<img src="${escapeHtml(d.image_url)}" alt="${escapeHtml(d.food_name)}" class="food-thumb" style="width:58px;height:58px;">` : ""}
                        <div>
                            <strong class="track-code">${escapeHtml(d.tracking_code)}</strong>
                            <h4>${escapeHtml(d.food_name)}</h4>
                            <p>${escapeHtml(d.quantity)} • ${escapeHtml(d.location)}${d.donor_phone ? ` • ${escapeHtml(d.donor_phone)}` : ""}</p>
                            ${metaBits ? `<div class="meta-pills">${metaBits}</div>` : ""}
                        </div>
                    </div>
                    <div>${statusBadge(d.status)}</div>
                </div>
                ${d.notes ? `<div class="safety-callout"><span class="safety-dot"></span><p><strong>Handling / Dietary Notes:</strong> ${escapeHtml(d.notes)}</p></div>` : ""}
                ${d.status !== "cancelled" ? renderQrPassHtml(d) : ""}
                ${d.status !== "cancelled" ? `
                <div class="track-progress">
                    ${steps.map((s, idx) => `
                        <div class="track-step ${idx <= currentIdx ? "done" : ""}">
                            <span>${idx + 1}</span>
                            <small>${escapeHtml(STATUS_LABELS[s])}</small>
                        </div>
                    `).join("")}
                </div>` : ""}
                <div class="track-timeline">
                    ${data.events.map((ev) => `
                        <div class="timeline-item">
                            <div class="timeline-dot"></div>
                            <div class="timeline-content">
                                <div class="timeline-top">
                                    <strong>${escapeHtml(STATUS_LABELS[ev.status] || ev.status)}</strong>
                                    <span>${formatDate(ev.created_at)}</span>
                                </div>
                                <p>${escapeHtml(ev.note)}</p>
                                <small>By ${escapeHtml(ev.actor_name)} (${escapeHtml(ev.actor_role)})</small>
                            </div>
                        </div>
                    `).join("")}
                </div>
            `;
        } catch (err) {
            body.innerHTML = `<p class="error-box">${escapeHtml(err.message)}</p>`;
        }
    }

    async function loadNotifications(containerEl, badgeEl) {
        if (!containerEl || !badgeEl) return;
        try {
            const { notifications, unreadCount } = await apiFetch("/api/notifications");
            badgeEl.textContent = unreadCount > 9 ? "9+" : String(unreadCount);
            badgeEl.style.display = unreadCount > 0 ? "grid" : "none";

            if (!notifications.length) {
                containerEl.innerHTML = `<div class="notif-empty">No notifications yet.</div>`;
                return;
            }
            containerEl.innerHTML = notifications.map((n) => `
                <div class="notif-item ${n.is_read ? "" : "unread"}" data-id="${n.id}">
                    <div class="notif-dot ${escapeHtml(n.type)}"></div>
                    <div>
                        <strong>${escapeHtml(n.title)}</strong>
                        <p>${escapeHtml(n.message)}</p>
                        <small>${formatDate(n.created_at)}</small>
                    </div>
                </div>
            `).join("");
        } catch {
            // ignore background polling errors
        }
    }

    function bindNotificationWidget() {
        const bellBtn = document.getElementById("notifBellBtn");
        const panel = document.getElementById("notifPanel");
        const list = document.getElementById("notifList");
        const badge = document.getElementById("notifBadge");
        const markAllBtn = document.getElementById("markAllReadBtn");

        if (!bellBtn || !panel) return;

        loadNotifications(list, badge);
        window.setInterval(() => loadNotifications(list, badge), 15000);

        bellBtn.addEventListener("click", (e) => {
            e.stopPropagation();
            panel.classList.toggle("open");
        });

        document.addEventListener("click", (e) => {
            if (!panel.contains(e.target) && e.target !== bellBtn) {
                panel.classList.remove("open");
            }
        });

        if (markAllBtn) {
            markAllBtn.addEventListener("click", async () => {
                await apiFetch("/api/notifications/read", { method: "POST", body: { all: true } });
                loadNotifications(list, badge);
                showToast("All notifications marked as read.");
            });
        }
    }

    async function requireDashboardRole(requiredRole) {
        const { user, ngo } = await getSession();
        const userChip = document.getElementById("sidebarUser");
        const logoutBtn = document.getElementById("logoutBtn");
        const sidebarToggle = document.getElementById("sidebarToggle");
        const sidebar = document.getElementById("dashSidebar");

        if (sidebarToggle && sidebar) {
            sidebarToggle.addEventListener("click", () => sidebar.classList.toggle("open"));
        }

        if (logoutBtn) {
            logoutBtn.addEventListener("click", logout);
        }

        if (!user) {
            if (userChip) {
                userChip.innerHTML = `<a class="btn btn-primary btn-sm" href="auth.html?next=${encodeURIComponent(window.location.pathname.split("/").pop())}">Sign In</a>`;
            }
            const main = document.getElementById("dashMain");
            if (main) {
                main.innerHTML = `
                    <div class="auth-gate-card">
                        <span class="section-kicker">Authentication Required</span>
                        <h2>Sign in to access the ${escapeHtml(requiredRole.toUpperCase())} Dashboard</h2>
                        <p>Use your account or one-click demo access on the sign-in portal.</p>
                        <a class="btn btn-primary" href="auth.html?next=${encodeURIComponent(window.location.pathname.split("/").pop())}">Go to Sign In Portal →</a>
                    </div>
                `;
            }
            return null;
        }

        if (userChip) {
            userChip.innerHTML = `
                <div class="user-avatar">${escapeHtml(user.name.slice(0, 1).toUpperCase())}</div>
                <div class="user-meta">
                    <strong>${escapeHtml(user.name)}</strong>
                    <span>${escapeHtml(user.role.toUpperCase())}</span>
                </div>
            `;
        }

        bindNotificationWidget();

        if (requiredRole && user.role !== requiredRole && user.role !== "admin") {
            const main = document.getElementById("dashMain");
            if (main) {
                main.innerHTML = `
                    <div class="auth-gate-card">
                        <span class="section-kicker">Role Switch Required</span>
                        <h2>You are signed in as ${escapeHtml(user.role.toUpperCase())}</h2>
                        <p>This page is for <strong>${escapeHtml(requiredRole.toUpperCase())}</strong> accounts (or Admin). Switch to a ${escapeHtml(requiredRole)} account to manage these actions.</p>
                        <div class="gate-actions">
                            <a class="btn btn-primary" href="auth.html?next=${encodeURIComponent(window.location.pathname.split("/").pop())}">Switch Account →</a>
                            <a class="btn btn-outline" href="${escapeHtml(user.role)}.html">Go to My Dashboard</a>
                        </div>
                    </div>
                `;
            }
            return null;
        }

        return { user, ngo };
    }

    const CATEGORY_ALIASES = {
        "Cooked Meals": ["Cooked Meals", "Meals"],
        "Fruits & Vegetables": ["Fruits & Vegetables", "Fresh"],
        "Packaged Food": ["Packaged Food", "Packaged"],
        Bakery: ["Bakery"],
        Vegetarian: ["Vegetarian"],
        "Non-Vegetarian": ["Non-Vegetarian"]
    };

    function matchesCategory(itemCategory, filter) {
        if (!filter || filter === "All") return true;
        const allowed = CATEGORY_ALIASES[filter] || [filter];
        return allowed.includes(itemCategory);
    }

    return {
        escapeHtml,
        apiFetch,
        showToast,
        statusBadge,
        formatDate,
        getExpiryMeta,
        generateQrSvg,
        renderQrPassHtml,
        matchesCategory,
        getSession,
        logout,
        openTrackingModal,
        bindNotificationWidget,
        requireDashboardRole
    };
})();
