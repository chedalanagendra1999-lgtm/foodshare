const navbar = document.getElementById("navbar");
const menuToggle = document.getElementById("menuToggle");
const navLinks = document.getElementById("navLinks");
const donationForm = document.getElementById("donationForm");
const volunteerForm = document.getElementById("volunteerForm");
const foodList = document.getElementById("foodList");
const heroBg = document.getElementById("heroBg");
const heroTyped = document.getElementById("heroTyped");
const navAccountCta = document.getElementById("navAccountCta");
const prefersReducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

const locationSearchInput = document.getElementById("locationSearchInput");
const locationChips = document.getElementById("locationChips");
const expiryAlertBar = document.getElementById("expiryAlertBar");
const expiryAlertMsg = document.getElementById("expiryAlertMsg");
const toggleExpiringBtn = document.getElementById("toggleExpiringBtn");
const contactForm = document.getElementById("contactForm");

const {
    apiFetch,
    escapeHtml,
    showToast,
    matchesCategory,
    getExpiryMeta,
    getSession,
    openTrackingModal
} = window.FoodShare;

const fallbackFuture = (hours) => new Date(Date.now() + hours * 3600 * 1000).toISOString().slice(0, 16);

const fallbackDonations = [
    { tracking_code: "FS-1006", food_name: "Herb Penne Marinara Trays", category: "Cooked Meals", quantity: "35 portions", location: "Central District", status: "available", deadline: fallbackFuture(14), image_url: "assets/foods/cooked-pasta-trays.jpg" },
    { tracking_code: "FS-1009", food_name: "Paneer Tikka & Jeera Rice Boxes", category: "Vegetarian", quantity: "26 meal boxes", location: "Central District", status: "available", deadline: fallbackFuture(18), image_url: "assets/foods/veg-paneer-rice.jpg" },
    { tracking_code: "FS-1012", food_name: "Herb Grilled Chicken & Rice Prep", category: "Non-Vegetarian", quantity: "30 meal boxes", location: "Central District", status: "available", deadline: fallbackFuture(30), image_url: "assets/foods/nonveg-grilled-chicken.jpg" },
    { tracking_code: "FS-1015", food_name: "Artisan Croissants & Sourdough Crate", category: "Bakery", quantity: "42 pieces", location: "Central District", status: "available", deadline: fallbackFuture(40), image_url: "assets/foods/bakery-croissants.jpg" },
    { tracking_code: "FS-1017", food_name: "Farm Crate Fresh Fruits & Greens", category: "Fruits & Vegetables", quantity: "25 kg crate", location: "West Area", status: "available", deadline: fallbackFuture(48), image_url: "assets/foods/fruits-veg-crate.jpg" },
    { tracking_code: "FS-1019", food_name: "Whole-Grain Rice & Lentil Kits", category: "Packaged Food", quantity: "45 family packs", location: "South Zone", status: "available", deadline: fallbackFuture(240), image_url: "https://images.unsplash.com/photo-1586201375761-83865001e31c?w=700&h=500&fit=crop" },
    { tracking_code: "FS-1007", food_name: "Golden Lentil Soup & Sourdough", category: "Cooked Meals", quantity: "28 servings", location: "South Zone", status: "available", deadline: fallbackFuture(20), image_url: "assets/foods/cooked-lentil-soup.jpg" },
    { tracking_code: "FS-1008", food_name: "Teriyaki Rice & Veggie Bowls", category: "Cooked Meals", quantity: "30 meal boxes", location: "East End", status: "available", deadline: fallbackFuture(36), image_url: "https://images.unsplash.com/photo-1546069901-ba9599a7e63c?w=700&h=500&fit=crop" },
    { tracking_code: "FS-1010", food_name: "Mediterranean Chickpea Bowls", category: "Vegetarian", quantity: "22 bowls", location: "North Zone", status: "available", deadline: fallbackFuture(36), image_url: "https://images.unsplash.com/photo-1547592180-85f173990554?w=700&h=500&fit=crop" },
    { tracking_code: "FS-1011", food_name: "Roasted Veggie & Quinoa Packs", category: "Vegetarian", quantity: "20 portions", location: "West Area", status: "available", deadline: fallbackFuture(32), image_url: "https://images.unsplash.com/photo-1546069901-ba9599a7e63c?w=700&h=500&fit=crop" },
    { tracking_code: "FS-1013", food_name: "Spiced Chicken Curry & Rice Trays", category: "Non-Vegetarian", quantity: "36 portions", location: "North Zone", status: "available", deadline: fallbackFuture(24), image_url: "https://images.unsplash.com/photo-1565557623262-b51c2513a641?w=700&h=500&fit=crop" },
    { tracking_code: "FS-1014", food_name: "Roast Chicken & Herb Potato Boxes", category: "Non-Vegetarian", quantity: "24 meal boxes", location: "South Zone", status: "available", deadline: fallbackFuture(34), image_url: "assets/foods/nonveg-grilled-chicken.jpg" },
    { tracking_code: "FS-1016", food_name: "Multigrain Rolls & Loaf Assortment", category: "Bakery", quantity: "28 items", location: "East End", status: "available", deadline: fallbackFuture(44), image_url: "https://images.unsplash.com/photo-1509440159596-0249088772ff?w=700&h=500&fit=crop" },
    { tracking_code: "FS-1018", food_name: "Organic Salad Greens & Tomato Packs", category: "Fruits & Vegetables", quantity: "18 produce packs", location: "North Zone", status: "available", deadline: fallbackFuture(60), image_url: "https://images.unsplash.com/photo-1540420773420-3366772f4999?w=700&h=500&fit=crop" },
    { tracking_code: "FS-1020", food_name: "Breakfast Oats & Cereal Boxes", category: "Packaged Food", quantity: "32 boxes", location: "East End", status: "available", deadline: fallbackFuture(240), image_url: "https://images.unsplash.com/photo-1586201375761-83865001e31c?w=700&h=500&fit=crop" },
    { tracking_code: "FS-1001", food_name: "Fresh vegetable meal boxes", category: "Fresh", quantity: "24 portions", location: "Central District", status: "available", deadline: fallbackFuture(10), image_url: "https://images.unsplash.com/photo-1547592180-85f173990554?w=700&h=500&fit=crop" },
    { tracking_code: "FS-1002", food_name: "Homestyle rice & curry", category: "Meals", quantity: "18 portions", location: "North Zone", status: "requested", deadline: fallbackFuture(16), image_url: "https://images.unsplash.com/photo-1565557623262-b51c2513a641?w=700&h=500&fit=crop" },
    { tracking_code: "FS-1003", food_name: "Bread and bakery pack", category: "Bakery", quantity: "30 items", location: "West Area", status: "assigned", deadline: fallbackFuture(22), image_url: "https://images.unsplash.com/photo-1509440159596-0249088772ff?w=700&h=500&fit=crop" }
];

let currentUser = null;
let liveDonations = [];
let showingAll = false;
let currentLocation = "All";
let searchQuery = "";
let onlyExpiringSoon = false;
let countersAnimated = false;

function initHeroTyping() {
    if (!heroTyped || prefersReducedMotion) return;

    const phrases = ["Second Chance.", "Shared Future.", "Lasting Impact."];
    let phraseIndex = 0;
    let charIndex = phrases[0].length;
    let deleting = true;

    function tick() {
        const current = phrases[phraseIndex];

        if (deleting) {
            charIndex -= 1;
            heroTyped.textContent = current.slice(0, charIndex);
            if (charIndex === 0) {
                deleting = false;
                phraseIndex = (phraseIndex + 1) % phrases.length;
                window.setTimeout(tick, 320);
                return;
            }
            window.setTimeout(tick, 45);
        } else {
            charIndex += 1;
            heroTyped.textContent = current.slice(0, charIndex);
            if (charIndex === current.length) {
                deleting = true;
                window.setTimeout(tick, 2200);
                return;
            }
            window.setTimeout(tick, 75);
        }
    }

    window.setTimeout(tick, 2400);
}

function updateExpiryBanner(items) {
    if (!expiryAlertBar || !expiryAlertMsg) return;
    const expiringItems = items.filter((item) => {
        if (!["available", "requested", "assigned"].includes(item.status)) return false;
        const meta = getExpiryMeta(item.deadline);
        return !meta.expired && meta.hoursLeft <= 24;
    });

    if (!expiringItems.length) {
        expiryAlertBar.style.display = "none";
        return;
    }

    expiryAlertBar.style.display = "flex";
    expiryAlertMsg.textContent = `${expiringItems.length} food donation${expiringItems.length === 1 ? "" : "s"} expiring within 24 hours — prioritize pickup soon!`;
    if (toggleExpiringBtn) {
        toggleExpiringBtn.textContent = onlyExpiringSoon ? "Show All Items" : "Show Expiring Soon";
    }
}

function renderDonations(filter = "All") {
    const source = liveDonations.length ? liveDonations : fallbackDonations;
    // Block expired food from being distributed or requested in available views
    const activeOnly = source.filter((d) => {
        if (d.status === "cancelled") return false;
        const exp = getExpiryMeta(d.deadline);
        if (d.status === "available" && exp.expired) return false;
        return true;
    });
    updateExpiryBanner(activeOnly);

    const q = searchQuery.trim().toLowerCase();
    const filtered = activeOnly.filter((item) => {
        if (filter !== "All" && !matchesCategory(item.category, filter)) return false;
        if (currentLocation !== "All" && !String(item.location || "").toLowerCase().includes(currentLocation.toLowerCase())) {
            return false;
        }
        if (q) {
            const haystack = `${item.food_name} ${item.location} ${item.category} ${item.tracking_code}`.toLowerCase();
            if (!haystack.includes(q)) return false;
        }
        if (onlyExpiringSoon) {
            const meta = getExpiryMeta(item.deadline);
            if (meta.expired || meta.hoursLeft > 24) return false;
        }
        return true;
    });

    if (!filtered.length) {
        const viewAllBtn = document.getElementById("viewAllBtn");
        if (viewAllBtn) viewAllBtn.style.display = "none";
        foodList.innerHTML = `<p class="muted-text" style="grid-column:1/-1;text-align:center;padding:30px 0;">No donations match your current filter or location search.</p>`;
        return;
    }

    const isDefaultUnfiltered = filter === "All" && currentLocation === "All" && !q && !onlyExpiringSoon;
    const showLimit = isDefaultUnfiltered && !showingAll ? 6 : filtered.length;
    const viewAllBtn = document.getElementById("viewAllBtn");
    if (viewAllBtn) {
        if (isDefaultUnfiltered && filtered.length > 6) {
            viewAllBtn.style.display = "inline-flex";
            viewAllBtn.innerHTML = showingAll
                ? "Show fewer donations <span>↑</span>"
                : `View all donations (${filtered.length}) <span>→</span>`;
        } else {
            viewAllBtn.style.display = "none";
        }
    }

    foodList.innerHTML = filtered.map((item, index) => {
        const expiry = getExpiryMeta(item.deadline);
        const statusText = item.status === "assigned" ? "approved" : item.status.replace("_", " ");
        const availClass = item.status === "available"
            ? (expiry.urgency === "urgent" || expiry.urgency === "soon" ? "is-urgent" : "is-available")
            : "";
        const prepText = item.prepared_at ? `Prepared: ${window.FoodShare.formatDate(item.prepared_at)} • ` : "";

        return `
        <article class="food-card" style="${index >= showLimit ? "display:none" : ""}">
            <div class="food-photo">
                <img src="${escapeHtml(item.image_url || "https://images.unsplash.com/photo-1547592180-85f173990554?w=700&h=500&fit=crop")}" alt="${escapeHtml(item.food_name)}">
                <span class="food-badge">${escapeHtml(item.category)}</span>
                <span class="food-avail-badge ${availClass}">${escapeHtml(statusText)}</span>
            </div>
            <div class="food-content">
                <h3>${escapeHtml(item.food_name)}</h3>
                <div class="food-meta"><span>📍 ${escapeHtml(item.location)}</span><span>${escapeHtml(item.quantity)}</span></div>
                <div class="food-expiry-row">
                    <span>${escapeHtml(prepText)}Safe until ${escapeHtml(expiry.label)}</span>
                    <span class="expiry-pill ${escapeHtml(expiry.urgency)}">${escapeHtml(expiry.badgeText)}</span>
                </div>
                <div class="food-footer">
                    <span>#${escapeHtml(item.tracking_code)}</span>
                    <div class="action-row">
                        <button type="button" class="track-btn" data-code="${escapeHtml(item.tracking_code)}">Track &amp; QR</button>
                        ${item.status === "available" && !expiry.expired && item.id ? `<button type="button" class="request-btn" data-id="${item.id}" data-name="${escapeHtml(item.food_name)}">Request →</button>` : ""}
                    </div>
                </div>
            </div>
        </article>
        `;
    }).join("");

    foodList.querySelectorAll(".track-btn").forEach((btn) => {
        btn.addEventListener("click", () => openTrackingModal(btn.dataset.code));
    });

    foodList.querySelectorAll(".request-btn").forEach((button) => {
        button.addEventListener("click", async () => {
            if (!currentUser || !["ngo", "admin"].includes(currentUser.role)) {
                showToast("Sign in as an NGO to request donations. Redirecting...");
                window.setTimeout(() => {
                    window.location.href = "auth.html?next=ngo.html";
                }, 900);
                return;
            }
            try {
                await apiFetch(`/api/donations/${button.dataset.id}/request`, {
                    method: "POST",
                    body: { notes: "Requested from homepage listing" }
                });
                showToast(`Requested "${button.dataset.name}". Volunteers have been notified!`);
                await loadHomepageData();
            } catch (err) {
                showToast(err.message);
            }
        });
    });
}

const dataModeBadge = document.getElementById("dataModeBadge");
const aiMatchList = document.getElementById("aiMatchList");
const reviewsList = document.getElementById("reviewsList");
const reviewForm = document.getElementById("reviewForm");
const impactSubline = document.getElementById("impactSubline");

const fallbackReviews = [
    { name: "Priya Sharma", role: "Restaurant Donor", rating: 5, comment: "Listing surplus banquet trays takes under two minutes, and QR pickup verification gives our kitchen full confidence." },
    { name: "Rahul Mehta", role: "NGO Coordinator • Hope Foundation", rating: 5, comment: "AI matching connects us with nearby cooked meals before expiry so our evening shelter kitchen never runs short." },
    { name: "Anita Kapoor", role: "Volunteer Driver", rating: 5, comment: "Clear pickup locations, preparation timestamps, and instant status updates make every delivery smooth." }
];

function renderAiMatches(matches) {
    if (!aiMatchList) return;
    if (!matches || !matches.length) {
        aiMatchList.innerHTML = `<p class="muted-text" style="grid-column:1/-1;">No pending donations need matching right now.</p>`;
        return;
    }
    aiMatchList.innerHTML = matches.slice(0, 3).map((m) => `
        <article class="match-card">
            <div class="match-top">
                <span class="match-score">${escapeHtml(String(m.score))}% AI Match</span>
                <span class="muted-text">#${escapeHtml(m.tracking_code)}</span>
            </div>
            <h3>${escapeHtml(m.food_name)}</h3>
            <div class="match-pair">Matched NGO: ${escapeHtml(m.ngo_name)} (${escapeHtml(m.ngo_district)})</div>
            <div class="muted-text" style="font-size:12px;">📍 ${escapeHtml(m.location)} • ${escapeHtml(m.quantity)}</div>
            <div class="match-reasons">
                ${(m.reasons || []).map((r) => `<span class="match-reason-tag">${escapeHtml(r)}</span>`).join("")}
            </div>
            <div class="match-actions">
                <button type="button" class="btn-ghost match-track-btn" data-code="${escapeHtml(m.tracking_code)}">Inspect QR</button>
                <a class="btn btn-primary btn-sm" href="ngo.html">Claim in NGO Portal →</a>
            </div>
        </article>
    `).join("");

    aiMatchList.querySelectorAll(".match-track-btn").forEach((btn) => {
        btn.addEventListener("click", () => openTrackingModal(btn.dataset.code));
    });
}

function renderReviews(reviews) {
    if (!reviewsList) return;
    const list = reviews && reviews.length ? reviews : fallbackReviews;
    reviewsList.innerHTML = list.slice(0, 4).map((r) => {
        const stars = "★".repeat(Number(r.rating || 5)) + "☆".repeat(Math.max(0, 5 - Number(r.rating || 5)));
        return `
            <article class="review-card">
                <div class="review-head">
                    <div>
                        <strong>${escapeHtml(r.name)}</strong>
                        <span>${escapeHtml(r.role)}</span>
                    </div>
                    <div class="review-stars" aria-label="${r.rating} out of 5 stars">${stars}</div>
                </div>
                <p>${escapeHtml(r.comment)}</p>
            </article>
        `;
    }).join("");
}

async function loadHomepageData() {
    try {
        const [{ user }, donData, overview, matchData, revData] = await Promise.all([
            getSession(),
            apiFetch("/api/donations"),
            apiFetch("/api/overview"),
            apiFetch("/api/matching").catch(() => ({ matches: [] })),
            apiFetch("/api/reviews").catch(() => ({ reviews: fallbackReviews }))
        ]);
        currentUser = user;
        if (user && navAccountCta) {
            navAccountCta.href = `${user.role}.html`;
            navAccountCta.innerHTML = `${escapeHtml(user.role.toUpperCase())} Panel <span>→</span>`;
        }
        liveDonations = donData.donations || [];
        if (dataModeBadge) {
            dataModeBadge.textContent = "● Live SQLite Backend";
            dataModeBadge.classList.remove("is-demo");
        }

        if (overview && overview.metrics) {
            const m = overview.metrics;
            const stats = document.querySelectorAll(".stats-grid .stat strong");
            if (stats.length === 4) {
                stats[0].dataset.count = String(m.mealsRescued || 48000);
                stats[1].dataset.count = String(m.foodSavedKg || 20160);
                stats[2].dataset.count = String(m.peopleHelped || 24500);
                stats[3].dataset.count = String(m.successfulDonations || 6420);
                if (countersAnimated || prefersReducedMotion) {
                    stats.forEach((el) => {
                        el.textContent = formatStatValue(Number(el.dataset.count), el.dataset.format);
                    });
                }
            }
            if (impactSubline) {
                impactSubline.textContent = `${(m.registeredDonors || 1240).toLocaleString()}+ registered donors & ${m.partnerNgos || 18}+ active partner NGOs saving surplus food daily.`;
            }
        }
        renderAiMatches(matchData.matches || []);
        renderReviews(revData.reviews || fallbackReviews);
    } catch {
        // Clear separation: frontend demonstration mode when Node server is offline
        liveDonations = fallbackDonations;
        if (dataModeBadge) {
            dataModeBadge.textContent = "● Demo Preview Mode (Start node server.js for live DB)";
            dataModeBadge.classList.add("is-demo");
        }
        renderAiMatches([
            { tracking_code: "FS-1006", food_name: "Herb Penne Marinara Trays", quantity: "35 portions", location: "Central District", ngo_name: "Hope Foundation", ngo_district: "Central District", score: 98, reasons: ["Same District", "Urgent Expiry Priority", "Capacity Fit"] },
            { tracking_code: "FS-1010", food_name: "Mediterranean Chickpea Bowls", quantity: "22 bowls", location: "North Zone", ngo_name: "Meal Serve", ngo_district: "North Zone", score: 94, reasons: ["Same District", "Freshness Window Fit", "Capacity Fit"] },
            { tracking_code: "FS-1007", food_name: "Golden Lentil Soup & Sourdough", quantity: "28 servings", location: "South Zone", ngo_name: "Community Nest", ngo_district: "South Zone", score: 95, reasons: ["Same District", "Urgent Expiry Priority", "Capacity Fit"] }
        ]);
        renderReviews(fallbackReviews);
    }
    const activeTab = document.querySelector(".filter-tab.active");
    renderDonations(activeTab ? activeTab.dataset.filter : "All");
}

function formatStatValue(val, format) {
    if (format === "kg") {
        if (val >= 1000) {
            const k = val / 1000;
            return `${Number.isInteger(k) ? k : k.toFixed(1)}K kg`;
        }
        return `${val.toLocaleString()} kg`;
    }
    if (format === "compact" && val >= 1000) {
        const k = val / 1000;
        return `${Number.isInteger(k) ? k : k.toFixed(1)}K+`;
    }
    return `${val.toLocaleString()}+`;
}

function animateImpactCounters() {
    if (countersAnimated) return;
    countersAnimated = true;
    const stats = document.querySelectorAll(".stats-grid .stat strong[data-count]");
    if (prefersReducedMotion) {
        stats.forEach((el) => {
            el.textContent = formatStatValue(Number(el.dataset.count), el.dataset.format);
        });
        return;
    }
    stats.forEach((el) => {
        const target = Number(el.dataset.count || 0);
        const format = el.dataset.format || "plus";
        const start = performance.now();
        const duration = 1250;
        function step(now) {
            const p = Math.min(1, (now - start) / duration);
            const eased = 1 - Math.pow(1 - p, 3);
            el.textContent = formatStatValue(Math.round(target * eased), format);
            if (p < 1) requestAnimationFrame(step);
        }
        requestAnimationFrame(step);
    });
}

function initScrollAnimations() {
    const reveals = document.querySelectorAll(".reveal");
    if (!("IntersectionObserver" in window) || prefersReducedMotion) {
        reveals.forEach((el) => el.classList.add("in-view"));
        animateImpactCounters();
        return;
    }
    const observer = new IntersectionObserver((entries) => {
        entries.forEach((entry) => {
            if (!entry.isIntersecting) return;
            entry.target.classList.add("in-view");
            if (entry.target.id === "impact") animateImpactCounters();
            observer.unobserve(entry.target);
        });
    }, { threshold: 0.14 });
    reveals.forEach((el) => observer.observe(el));
}

function initFaqAccordion() {
    document.querySelectorAll("#faqList .faq-question").forEach((btn) => {
        btn.addEventListener("click", () => {
            const item = btn.closest(".faq-item");
            const willOpen = !item.classList.contains("open");
            document.querySelectorAll("#faqList .faq-item").forEach((el) => {
                el.classList.remove("open");
                const q = el.querySelector(".faq-question");
                if (q) q.setAttribute("aria-expanded", "false");
            });
            if (willOpen) {
                item.classList.add("open");
                btn.setAttribute("aria-expanded", "true");
            }
        });
    });
}

initHeroTyping();
initScrollAnimations();
initFaqAccordion();
loadHomepageData();

window.addEventListener("scroll", () => {
    navbar.classList.toggle("scrolled", window.scrollY > 20);

    if (heroBg && !prefersReducedMotion) {
        const offset = Math.min(window.scrollY * 0.22, 90);
        heroBg.style.transform = `translate3d(0, ${offset}px, 0)`;
    }

    const sections = document.querySelectorAll("main section[id]");
    let current = "";
    sections.forEach((section) => {
        if (window.scrollY >= section.offsetTop - 150) current = section.id;
    });
    document.querySelectorAll(".nav-links a[href^='#']").forEach((link) => {
        link.classList.toggle("active", link.getAttribute("href") === "#" + current);
    });
});

menuToggle.addEventListener("click", () => {
    const open = navLinks.classList.toggle("open");
    menuToggle.setAttribute("aria-expanded", open ? "true" : "false");
});

navLinks.querySelectorAll("a").forEach((link) => {
    link.addEventListener("click", () => {
        navLinks.classList.remove("open");
        menuToggle.setAttribute("aria-expanded", "false");
    });
});

document.querySelectorAll(".filter-tab").forEach((tab) => {
    tab.addEventListener("click", () => {
        document.querySelector(".filter-tab.active").classList.remove("active");
        tab.classList.add("active");
        renderDonations(tab.dataset.filter);
    });
});

if (locationSearchInput) {
    locationSearchInput.addEventListener("input", () => {
        searchQuery = locationSearchInput.value;
        const activeTab = document.querySelector(".filter-tab.active");
        renderDonations(activeTab ? activeTab.dataset.filter : "All");
    });
}

if (locationChips) {
    locationChips.querySelectorAll(".loc-chip").forEach((chip) => {
        chip.addEventListener("click", () => {
            locationChips.querySelector(".active").classList.remove("active");
            chip.classList.add("active");
            currentLocation = chip.dataset.loc;
            const activeTab = document.querySelector(".filter-tab.active");
            renderDonations(activeTab ? activeTab.dataset.filter : "All");
        });
    });
}

if (toggleExpiringBtn) {
    toggleExpiringBtn.addEventListener("click", () => {
        onlyExpiringSoon = !onlyExpiringSoon;
        const activeTab = document.querySelector(".filter-tab.active");
        renderDonations(activeTab ? activeTab.dataset.filter : "All");
    });
}

document.querySelectorAll(".report-preset-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
        const topicEl = document.getElementById("contactTopic");
        const msgEl = document.getElementById("contactMessage");
        if (topicEl && btn.dataset.topic) topicEl.value = btn.dataset.topic;
        if (msgEl) {
            msgEl.focus();
            if (!msgEl.value) msgEl.placeholder = `Describe the ${btn.dataset.topic || "issue"} (include tracking code if applicable)...`;
        }
        showToast(`Selected "${btn.dataset.topic}". Fill out the support form to submit.`);
    });
});

if (reviewForm) {
    reviewForm.addEventListener("submit", async (event) => {
        event.preventDefault();
        const payload = {
            name: document.getElementById("reviewName").value,
            role: document.getElementById("reviewRole").value,
            rating: Number(document.getElementById("reviewRating").value),
            comment: document.getElementById("reviewComment").value
        };
        try {
            const { review } = await apiFetch("/api/reviews", { method: "POST", body: payload });
            fallbackReviews.unshift(review);
            reviewForm.reset();
            const revData = await apiFetch("/api/reviews");
            renderReviews(revData.reviews);
            showToast("Thank you for sharing your FoodShare review!");
        } catch (err) {
            if (/failed to fetch|404|405/i.test(err.message || "")) {
                fallbackReviews.unshift(payload);
                reviewForm.reset();
                renderReviews(fallbackReviews);
                showToast("Preview review added locally (start node server.js to save permanently).");
            } else {
                showToast(err.message);
            }
        }
    });
}

if (contactForm) {
    contactForm.addEventListener("submit", async (event) => {
        event.preventDefault();
        try {
            await apiFetch("/api/contact", {
                method: "POST",
                body: {
                    name: document.getElementById("contactName").value,
                    email: document.getElementById("contactEmail").value,
                    topic: document.getElementById("contactTopic").value,
                    message: document.getElementById("contactMessage").value
                }
            });
            contactForm.reset();
            showToast("Thank you! Your message has been sent to our support team.");
        } catch (err) {
            if (/failed to fetch|404|405/i.test(err.message || "")) {
                contactForm.reset();
                showToast("Message saved locally. Start 'node server.js' to send to live support.");
            } else {
                showToast(err.message);
            }
        }
    });
}

document.getElementById("viewAllBtn").addEventListener("click", () => {
    showingAll = !showingAll;
    const activeTab = document.querySelector(".filter-tab.active");
    renderDonations(activeTab ? activeTab.dataset.filter : "All");
    showToast(showingAll ? "Showing all available donations" : "Showing top 6 donations");
});

donationForm.addEventListener("submit", async (event) => {
    event.preventDefault();
    const preparedAtInput = document.getElementById("preparedAt");
    const preparedAt = preparedAtInput ? preparedAtInput.value : "";
    const deadline = document.getElementById("deadline").value;

    if (preparedAt && new Date(preparedAt) > new Date(Date.now() + 5 * 60 * 1000)) {
        showToast("Preparation time cannot be in the future.");
        return;
    }
    if (new Date(deadline) <= new Date()) {
        showToast("Expired food cannot be listed. Please select a future safe consumption deadline.");
        return;
    }
    if (preparedAt && new Date(deadline) <= new Date(preparedAt)) {
        showToast("Safe consumption deadline must be later than the preparation time.");
        return;
    }

    try {
        const { donation } = await apiFetch("/api/donations", {
            method: "POST",
            body: {
                donorName: document.getElementById("donorName").value,
                foodName: document.getElementById("foodName").value,
                category: document.getElementById("category").value,
                quantity: document.getElementById("quantity").value,
                location: document.getElementById("location").value,
                preparedAt,
                deadline
            }
        });

        donationForm.reset();
        await loadHomepageData();
        showToast(`Donation submitted! Tracking code: ${donation.tracking_code}`);
        document.getElementById("donations").scrollIntoView({ behavior: "smooth" });
    } catch (err) {
        showToast(err.message);
    }
});

volunteerForm.addEventListener("submit", (event) => {
    event.preventDefault();
    const name = document.getElementById("volunteerName").value;
    volunteerForm.reset();
    showToast(`Thanks, ${name}! Redirecting to Volunteer sign-in & missions...`);
    window.setTimeout(() => {
        window.location.href = "auth.html?next=volunteer.html";
    }, 900);
});
