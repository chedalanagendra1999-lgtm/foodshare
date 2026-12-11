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

    const session = await requireDashboardRole("ngo");
    if (!session) return;

    const profileForm = document.getElementById("ngoProfileForm");
    const availBody = document.getElementById("availableDonationsBody");
    const reqBody = document.getElementById("ngoRequestsBody");
    const catTabs = document.getElementById("ngoCategoryTabs");
    const locationSearch = document.getElementById("ngoLocationSearch");
    const aiMatchesEl = document.getElementById("ngoAiMatches");

    let currentCategory = "All";
    let currentQuery = "";
    let cachedDonations = [];

    function fillNgoProfile(ngo) {
        const statusEl = document.getElementById("ngoStatusBadge");
        if (!ngo) {
            document.getElementById("kpiNgoStatus").textContent = "Unregistered";
            document.getElementById("kpiOrgName").textContent = "Complete registration form";
            document.getElementById("kpiMeals").textContent = "0";
            statusEl.innerHTML = statusBadge("pending");
            return;
        }
        document.getElementById("orgName").value = ngo.organization_name || "";
        document.getElementById("regNo").value = ngo.registration_no || "";
        document.getElementById("ngoDistrict").value = ngo.district || "";
        document.getElementById("ngoAddress").value = ngo.address || "";
        document.getElementById("ngoCapacity").value = ngo.capacity_meals || 150;
        document.getElementById("ngoPhone").value = ngo.contact_phone || "";

        document.getElementById("kpiNgoStatus").textContent = ngo.status.toUpperCase();
        document.getElementById("kpiOrgName").textContent = ngo.organization_name;
        document.getElementById("kpiMeals").textContent = ngo.meals_distributed || 0;
        statusEl.innerHTML = statusBadge(ngo.status);
    }

    function renderAvailableRows() {
        const q = currentQuery.trim().toLowerCase();
        const filtered = cachedDonations.filter((d) => {
            if (!q) return true;
            return `${d.food_name} ${d.location} ${d.district || ""} ${d.tracking_code}`.toLowerCase().includes(q);
        });

        if (!filtered.length) {
            availBody.innerHTML = `<tr><td colspan="5" class="muted-text">No available donations match this filter right now.</td></tr>`;
            return;
        }

        availBody.innerHTML = filtered.map((d) => {
            const pills = [
                `<span class="meta-chip green">${escapeHtml(d.category)}</span>`,
                d.storage_type ? `<span class="meta-chip">${escapeHtml(d.storage_type)}</span>` : "",
                d.allergens ? `<span class="meta-chip orange">Allergens: ${escapeHtml(d.allergens)}</span>` : ""
            ].filter(Boolean).join("");
            const prepLine = d.prepared_at ? `Prepared: ${formatDate(d.prepared_at)} • ` : "";

            return `
                <tr>
                    <td><strong>${escapeHtml(d.tracking_code)}</strong></td>
                    <td>
                        <div class="food-cell">
                            ${d.image_url ? `<img class="food-thumb" src="${escapeHtml(d.image_url)}" alt="${escapeHtml(d.food_name)}">` : ""}
                            <div>
                                <strong>${escapeHtml(d.food_name)}</strong>
                                <div class="muted-text">${escapeHtml(d.quantity)} • ${prepLine}Collect by ${formatDate(d.deadline)}</div>
                                <div class="meta-pills">${pills}</div>
                                ${d.notes ? `<div class="muted-text" style="margin-top:4px;">Note: ${escapeHtml(d.notes)}</div>` : ""}
                            </div>
                        </div>
                    </td>
                    <td>
                        <div>${escapeHtml(d.pickup_address || d.location)}</div>
                        ${d.district ? `<div class="muted-text">${escapeHtml(d.district)}</div>` : ""}
                    </td>
                    <td>
                        <div>${escapeHtml(d.donor_name)}</div>
                        ${d.donor_phone ? `<div class="muted-text">${escapeHtml(d.donor_phone)}</div>` : ""}
                    </td>
                    <td>
                        <div class="action-row">
                            <button type="button" class="btn btn-primary btn-sm request-food-btn" data-id="${d.id}">Request Food</button>
                            <button type="button" class="btn-ghost track-btn" data-code="${escapeHtml(d.tracking_code)}">Track</button>
                        </div>
                    </td>
                </tr>
            `;
        }).join("");

        availBody.querySelectorAll(".request-food-btn").forEach((btn) => {
            btn.addEventListener("click", async () => {
                try {
                    await apiFetch(`/api/donations/${btn.dataset.id}/request`, {
                        method: "POST",
                        body: { notes: "Requested via NGO Dashboard" }
                    });
                    showToast("Food request submitted! Volunteers have been notified.");
                    await loadNgoData();
                } catch (err) {
                    showToast(err.message);
                }
            });
        });

        availBody.querySelectorAll(".track-btn").forEach((btn) => {
            btn.addEventListener("click", () => openTrackingModal(btn.dataset.code));
        });
    }

    async function loadNgoData() {
        const [{ ngo }, { donations }, { requests }, matchData] = await Promise.all([
            apiFetch("/api/ngos/me"),
            apiFetch(`/api/donations?status=available&category=${encodeURIComponent(currentCategory)}`),
            apiFetch("/api/ngo/requests"),
            apiFetch("/api/matching").catch(() => ({ matches: [] }))
        ]);

        fillNgoProfile(ngo);
        cachedDonations = donations || [];
        document.getElementById("kpiAvailable").textContent = cachedDonations.length;
        document.getElementById("kpiRequests").textContent = requests.filter((r) => r.status !== "fulfilled").length;

        renderAvailableRows();

        if (aiMatchesEl) {
            const matches = matchData.matches || [];
            if (!matches.length) {
                aiMatchesEl.innerHTML = `<p class="muted-text">No pending donations to match right now.</p>`;
            } else {
                aiMatchesEl.innerHTML = matches.slice(0, 3).map((m) => `
                    <article class="match-card">
                        <div class="match-top">
                            <span class="match-score">${escapeHtml(String(m.score))}% Match</span>
                            <span class="muted-text">#${escapeHtml(m.tracking_code)}</span>
                        </div>
                        <h3>${escapeHtml(m.food_name)}</h3>
                        <div class="match-pair">📍 ${escapeHtml(m.location)} • ${escapeHtml(m.quantity)}</div>
                        <div class="match-reasons">${(m.reasons || []).map((r) => `<span class="match-reason-tag">${escapeHtml(r)}</span>`).join("")}</div>
                        <div class="match-actions">
                            <button type="button" class="btn-ghost track-btn" data-code="${escapeHtml(m.tracking_code)}">Track &amp; QR</button>
                            <button type="button" class="btn btn-primary btn-sm request-food-btn" data-id="${m.donation_id}">Claim Match →</button>
                        </div>
                    </article>
                `).join("");
            }
        }

        if (!requests.length) {
            reqBody.innerHTML = `<tr><td colspan="7" class="muted-text">You have not requested any food donations yet.</td></tr>`;
        } else {
            reqBody.innerHTML = requests.map((r) => `
                <tr>
                    <td><strong>${escapeHtml(r.tracking_code)}</strong></td>
                    <td><strong>${escapeHtml(r.food_name)}</strong><div class="muted-text">${escapeHtml(r.location)}</div></td>
                    <td>${escapeHtml(r.requested_quantity)}</td>
                    <td>${r.volunteer_name ? escapeHtml(r.volunteer_name) : "<span class='muted-text'>Awaiting volunteer</span>"}</td>
                    <td>${statusBadge(r.status)}</td>
                    <td>${statusBadge(r.donation_status)}</td>
                    <td><button type="button" class="btn-ghost track-btn" data-code="${escapeHtml(r.tracking_code)}">Track</button></td>
                </tr>
            `).join("");
        }

        if (aiMatchesEl) {
            aiMatchesEl.querySelectorAll(".request-food-btn").forEach((btn) => {
                btn.addEventListener("click", async () => {
                    try {
                        await apiFetch(`/api/donations/${btn.dataset.id}/request`, {
                            method: "POST",
                            body: { notes: "Claimed from AI Smart Match" }
                        });
                        showToast("AI-matched food request submitted! Volunteers have been notified.");
                        await loadNgoData();
                    } catch (err) {
                        showToast(err.message);
                    }
                });
            });
            aiMatchesEl.querySelectorAll(".track-btn").forEach((btn) => {
                btn.addEventListener("click", () => openTrackingModal(btn.dataset.code));
            });
        }

        reqBody.querySelectorAll(".track-btn").forEach((btn) => {
            btn.addEventListener("click", () => openTrackingModal(btn.dataset.code));
        });
    }

    if (locationSearch) {
        locationSearch.addEventListener("input", () => {
            currentQuery = locationSearch.value;
            renderAvailableRows();
        });
    }

    catTabs.querySelectorAll(".tab-btn").forEach((tab) => {
        tab.addEventListener("click", () => {
            catTabs.querySelector(".active").classList.remove("active");
            tab.classList.add("active");
            currentCategory = tab.dataset.category;
            loadNgoData();
        });
    });

    profileForm.addEventListener("submit", async (e) => {
        e.preventDefault();
        try {
            await apiFetch("/api/ngos/register", {
                method: "POST",
                body: {
                    organization_name: document.getElementById("orgName").value,
                    registration_no: document.getElementById("regNo").value,
                    district: document.getElementById("ngoDistrict").value,
                    address: document.getElementById("ngoAddress").value,
                    capacity_meals: Number(document.getElementById("ngoCapacity").value),
                    contact_phone: document.getElementById("ngoPhone").value
                }
            });
            showToast("NGO registration profile saved.");
            await loadNgoData();
        } catch (err) {
            showToast(err.message);
        }
    });

    await loadNgoData();
})();
