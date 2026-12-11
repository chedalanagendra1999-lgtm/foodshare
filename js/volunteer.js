(async () => {
    const {
        requireDashboardRole,
        apiFetch,
        showToast,
        escapeHtml,
        statusBadge,
        getExpiryMeta,
        openTrackingModal
    } = window.FoodShare;

    const session = await requireDashboardRole("volunteer");
    if (!session) return;

    const openBody = document.getElementById("openMissionsBody");
    const myBody = document.getElementById("myMissionsBody");
    const filterTabs = document.getElementById("volFilterTabs");

    let availableMissions = [];
    let myMissions = [];
    let currentFilter = "active";

    function renderStats() {
        document.getElementById("kpiOpen").textContent = availableMissions.length;
        document.getElementById("kpiAssigned").textContent = myMissions.filter((m) => m.status === "assigned").length;
        document.getElementById("kpiInTransit").textContent = myMissions.filter((m) => m.status === "picked_up").length;
        document.getElementById("kpiDone").textContent = myMissions.filter((m) => m.status === "delivered").length;
    }

    function renderMyMissions() {
        const list = myMissions.filter((m) => {
            if (currentFilter === "active") return ["assigned", "picked_up"].includes(m.status);
            if (currentFilter === "delivered") return m.status === "delivered";
            return true;
        });

        if (!list.length) {
            myBody.innerHTML = `<tr><td colspan="5" class="muted-text">No missions in this view yet.</td></tr>`;
            return;
        }

        myBody.innerHTML = list.map((m) => {
            const expiry = getExpiryMeta(m.deadline);
            return `
            <tr>
                <td><strong>${escapeHtml(m.tracking_code)}</strong></td>
                <td>
                    <strong>${escapeHtml(m.food_name)}</strong>
                    <div class="muted-text">${escapeHtml(m.quantity)} • Donor: ${escapeHtml(m.donor_name)}</div>
                    <div class="muted-text">Expires: ${escapeHtml(expiry.label)} (${escapeHtml(expiry.badgeText)})</div>
                </td>
                <td>${escapeHtml(m.location)} → ${escapeHtml(m.ngo_name || "Assigned NGO")}</td>
                <td>${statusBadge(m.status)}</td>
                <td>
                    <div class="action-row" style="flex-wrap:wrap;">
                        ${m.status === "assigned" ? `
                            <input type="text" class="qr-verify-input" data-id="${m.id}" placeholder="QR code (${escapeHtml(m.pickup_code || "optional")})"
                                style="height:32px; width:148px; border:1px solid var(--line); border-radius:6px; padding:0 8px; font-size:11px;">
                            <button type="button" class="btn btn-primary btn-sm progress-btn" data-id="${m.id}" data-next="picked_up">Verify QR &amp; Pick Up</button>
                        ` : ""}
                        ${m.status === "picked_up" ? `<button type="button" class="btn btn-primary btn-sm progress-btn" data-id="${m.id}" data-next="delivered">Confirm Delivered</button>` : ""}
                        <button type="button" class="btn-ghost track-btn" data-code="${escapeHtml(m.tracking_code)}">Track &amp; QR</button>
                    </div>
                </td>
            </tr>
        `;
        }).join("");

        myBody.querySelectorAll(".progress-btn").forEach((btn) => {
            btn.addEventListener("click", async () => {
                try {
                    const qrInput = myBody.querySelector(`.qr-verify-input[data-id="${btn.dataset.id}"]`);
                    const pickupCode = qrInput ? qrInput.value.trim() : "";
                    await apiFetch(`/api/volunteer/status/${btn.dataset.id}`, {
                        method: "POST",
                        body: { status: btn.dataset.next, pickupCode }
                    });
                    showToast(btn.dataset.next === "picked_up"
                        ? (pickupCode ? "QR verified & marked as picked up!" : "Marked as picked up!")
                        : "Delivery confirmed!");
                    await loadMissions();
                } catch (err) {
                    showToast(err.message);
                }
            });
        });

        myBody.querySelectorAll(".track-btn").forEach((btn) => {
            btn.addEventListener("click", () => openTrackingModal(btn.dataset.code));
        });
    }

    async function loadMissions() {
        const data = await apiFetch("/api/volunteer/missions");
        availableMissions = data.available || [];
        myMissions = data.mine || [];
        renderStats();

        if (!availableMissions.length) {
            openBody.innerHTML = `<tr><td colspan="6" class="muted-text">All current donations have been claimed. Check back soon!</td></tr>`;
        } else {
            openBody.innerHTML = availableMissions.map((m) => `
                <tr>
                    <td><strong>${escapeHtml(m.tracking_code)}</strong></td>
                    <td><strong>${escapeHtml(m.food_name)}</strong><div class="muted-text">${escapeHtml(m.quantity)}</div></td>
                    <td>${escapeHtml(m.location)}</td>
                    <td>${m.ngo_name ? escapeHtml(m.ngo_name) : "<span class='muted-text'>Partner NGO</span>"}</td>
                    <td>${statusBadge(m.status)}</td>
                    <td>
                        <div class="action-row">
                            <button type="button" class="btn btn-primary btn-sm claim-btn" data-id="${m.id}">Accept Pickup</button>
                            <button type="button" class="btn-ghost track-btn" data-code="${escapeHtml(m.tracking_code)}">Track</button>
                        </div>
                    </td>
                </tr>
            `).join("");
        }

        openBody.querySelectorAll(".claim-btn").forEach((btn) => {
            btn.addEventListener("click", async () => {
                try {
                    await apiFetch(`/api/volunteer/claim/${btn.dataset.id}`, { method: "POST" });
                    showToast("Pickup mission assigned to you!");
                    await loadMissions();
                } catch (err) {
                    showToast(err.message);
                }
            });
        });

        openBody.querySelectorAll(".track-btn").forEach((btn) => {
            btn.addEventListener("click", () => openTrackingModal(btn.dataset.code));
        });

        renderMyMissions();
    }

    filterTabs.querySelectorAll(".tab-btn").forEach((tab) => {
        tab.addEventListener("click", () => {
            filterTabs.querySelector(".active").classList.remove("active");
            tab.classList.add("active");
            currentFilter = tab.dataset.filter;
            renderMyMissions();
        });
    });

    await loadMissions();
})();
