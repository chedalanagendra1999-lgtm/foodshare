(async () => {
    const {
        requireDashboardRole,
        apiFetch,
        showToast,
        escapeHtml,
        statusBadge,
        formatDate,
        openTrackingModal
    } = window.FoodShare;

    const session = await requireDashboardRole("admin");
    if (!session) return;

    const adminTabs = document.getElementById("adminTabs");

    function renderBars(containerId, rows, labelKey, orangeMode = false) {
        const el = document.getElementById(containerId);
        const total = Math.max(1, rows.reduce((sum, r) => sum + Number(r.count || 0), 0));
        if (!rows.length) {
            el.innerHTML = `<p class="muted-text">No data available yet.</p>`;
            return;
        }
        el.innerHTML = rows.map((r) => {
            const pct = Math.round((Number(r.count) / total) * 100);
            return `
                <div class="chart-row">
                    <strong>${escapeHtml(r[labelKey])}</strong>
                    <div class="chart-track">
                        <div class="chart-fill ${orangeMode ? "orange" : ""}" style="width:${pct}%"></div>
                    </div>
                    <span>${r.count} (${pct}%)</span>
                </div>
            `;
        }).join("");
    }

    async function loadAdminDashboard() {
        const data = await apiFetch("/api/admin/dashboard");
        const k = data.kpis;

        document.getElementById("kpiUsers").textContent = k.totalUsers;
        document.getElementById("kpiDonations").textContent = k.totalDonations;
        document.getElementById("kpiActiveSub").textContent = `${k.activeDonations} active • ${k.deliveredDonations} delivered`;
        document.getElementById("kpiNgos").textContent = k.verifiedNgos;
        document.getElementById("kpiPendingNgos").textContent = `${k.pendingNgos} pending approval`;
        document.getElementById("kpiRate").textContent = `${k.rescueRate}%`;
        document.getElementById("kpiMealsTotal").textContent = `${k.totalMeals.toLocaleString()} meals distributed`;

        renderBars("categoryChart", data.analytics.byCategory, "category", false);
        renderBars("statusChart", data.analytics.byStatus, "status", true);

        const donBody = document.getElementById("adminDonationsBody");
        donBody.innerHTML = data.donations.map((d) => {
            const pills = [
                `<span class="meta-chip green">${escapeHtml(d.category)}</span>`,
                d.storage_type ? `<span class="meta-chip">${escapeHtml(d.storage_type)}</span>` : "",
                d.allergens ? `<span class="meta-chip orange">Allergens: ${escapeHtml(d.allergens)}</span>` : ""
            ].filter(Boolean).join("");
            const prepText = d.prepared_at ? `Prep: ${formatDate(d.prepared_at)} • ` : "";

            return `
                <tr>
                    <td><strong>${escapeHtml(d.tracking_code)}</strong></td>
                    <td>
                        <div class="food-cell">
                            ${d.image_url ? `<img class="food-thumb" src="${escapeHtml(d.image_url)}" alt="${escapeHtml(d.food_name)}">` : ""}
                            <div>
                                <strong>${escapeHtml(d.food_name)}</strong>
                                <div class="muted-text">${escapeHtml(d.quantity)} • ${prepText}Due ${formatDate(d.deadline)}</div>
                                <div class="meta-pills">${pills}</div>
                                ${d.notes ? `<div class="muted-text" style="margin-top:4px;">Note: ${escapeHtml(d.notes)}</div>` : ""}
                            </div>
                        </div>
                    </td>
                    <td>
                        <div><strong>${escapeHtml(d.donor_name)}</strong>${d.donor_phone ? ` • ${escapeHtml(d.donor_phone)}` : ""}</div>
                        <div class="muted-text">${escapeHtml(d.location)}</div>
                    </td>
                    <td>
                        <div>NGO: ${escapeHtml(d.ngo_name || "Unassigned")}</div>
                        <div class="muted-text">Vol: ${escapeHtml(d.volunteer_name || "Unassigned")}</div>
                    </td>
                    <td>${statusBadge(d.status)}</td>
                    <td>
                        <div class="action-row">
                            <select class="btn-ghost admin-don-status" data-id="${d.id}" aria-label="Change status">
                                ${["available", "requested", "assigned", "picked_up", "delivered", "cancelled"].map((st) =>
                                    `<option value="${st}" ${d.status === st ? "selected" : ""}>${st}</option>`
                                ).join("")}
                            </select>
                            <button type="button" class="btn-ghost track-btn" data-code="${escapeHtml(d.tracking_code)}">Track</button>
                        </div>
                    </td>
                </tr>
            `;
        }).join("");

        const ngoBody = document.getElementById("adminNgosBody");
        ngoBody.innerHTML = data.ngos.map((n) => `
            <tr>
                <td><strong>${escapeHtml(n.organization_name)}</strong><div class="muted-text">${escapeHtml(n.contact_phone)}</div></td>
                <td>${escapeHtml(n.registration_no)}</td>
                <td>${escapeHtml(n.district)}<div class="muted-text">${n.capacity_meals} meals/day</div></td>
                <td><strong>${n.meals_distributed}</strong></td>
                <td>${statusBadge(n.status)}</td>
                <td>
                    <div class="action-row">
                        ${n.status !== "verified" ? `<button type="button" class="btn btn-primary btn-sm ngo-status-btn" data-id="${n.id}" data-status="verified">Approve</button>` : ""}
                        ${n.status !== "rejected" ? `<button type="button" class="btn-danger-soft ngo-status-btn" data-id="${n.id}" data-status="rejected">Reject</button>` : ""}
                    </div>
                </td>
            </tr>
        `).join("");

        const usersBody = document.getElementById("adminUsersBody");
        usersBody.innerHTML = data.users.map((u) => `
            <tr>
                <td><strong>${escapeHtml(u.name)}</strong></td>
                <td>${escapeHtml(u.email)}</td>
                <td><span class="status-pill status-approved">${escapeHtml(u.role.toUpperCase())}</span></td>
                <td>${escapeHtml(u.district || "—")}</td>
                <td>${statusBadge(u.status)}</td>
                <td>
                    ${u.id !== session.user.id ? `
                        <button type="button" class="${u.status === "active" ? "btn-danger-soft" : "btn-ghost"} user-toggle-btn"
                            data-id="${u.id}" data-next="${u.status === "active" ? "suspended" : "active"}">
                            ${u.status === "active" ? "Suspend" : "Activate"}
                        </button>
                    ` : "<span class='muted-text'>Current Admin</span>"}
                </td>
            </tr>
        `).join("");

        donBody.querySelectorAll(".admin-don-status").forEach((sel) => {
            sel.addEventListener("change", async () => {
                try {
                    await apiFetch(`/api/admin/donations/${sel.dataset.id}`, {
                        method: "PATCH",
                        body: { status: sel.value }
                    });
                    showToast("Donation status updated.");
                    await loadAdminDashboard();
                } catch (err) {
                    showToast(err.message);
                }
            });
        });

        donBody.querySelectorAll(".track-btn").forEach((btn) => {
            btn.addEventListener("click", () => openTrackingModal(btn.dataset.code));
        });

        ngoBody.querySelectorAll(".ngo-status-btn").forEach((btn) => {
            btn.addEventListener("click", async () => {
                try {
                    await apiFetch(`/api/admin/ngos/${btn.dataset.id}`, {
                        method: "PATCH",
                        body: { status: btn.dataset.status }
                    });
                    showToast(`NGO marked as ${btn.dataset.status}.`);
                    await loadAdminDashboard();
                } catch (err) {
                    showToast(err.message);
                }
            });
        });

        usersBody.querySelectorAll(".user-toggle-btn").forEach((btn) => {
            btn.addEventListener("click", async () => {
                try {
                    await apiFetch(`/api/admin/users/${btn.dataset.id}`, {
                        method: "PATCH",
                        body: { status: btn.dataset.next }
                    });
                    showToast(`User account ${btn.dataset.next}.`);
                    await loadAdminDashboard();
                } catch (err) {
                    showToast(err.message);
                }
            });
        });
    }

    adminTabs.querySelectorAll(".tab-btn").forEach((tab) => {
        tab.addEventListener("click", () => {
            adminTabs.querySelector(".active").classList.remove("active");
            tab.classList.add("active");
            ["donations", "ngos", "users"].forEach((name) => {
                document.getElementById(`tab-${name}`).style.display = name === tab.dataset.tab ? "block" : "none";
            });
        });
    });

    await loadAdminDashboard();
})();
