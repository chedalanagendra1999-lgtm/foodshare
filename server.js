const http = require("node:http");
const fs = require("node:fs");
const path = require("node:path");
const crypto = require("node:crypto");
const { URL } = require("node:url");
const {
    db,
    ALL_CATEGORIES,
    STORAGE_TYPES,
    CATEGORY_IMAGES,
    hashPassword,
    verifyPassword,
    getCookieSecret,
    getPickupCode,
    addTrackingEvent,
    addNotification
} = require("./db");

const PORT = Number(process.env.PORT || 3000);
const COOKIE_NAME = "fs_session";
const COOKIE_SECRET = getCookieSecret();
const ROOT_DIR = __dirname;

const MIME_TYPES = {
    ".html": "text/html; charset=utf-8",
    ".css": "text/css; charset=utf-8",
    ".js": "application/javascript; charset=utf-8",
    ".json": "application/json; charset=utf-8",
    ".png": "image/png",
    ".jpg": "image/jpeg",
    ".jpeg": "image/jpeg",
    ".webp": "image/webp",
    ".gif": "image/gif",
    ".svg": "image/svg+xml",
    ".ico": "image/x-icon"
};

function signSession(userId) {
    const payload = Buffer.from(JSON.stringify({
        uid: userId,
        exp: Date.now() + 7 * 24 * 3600 * 1000
    })).toString("base64url");
    const sig = crypto.createHmac("sha256", COOKIE_SECRET).update(payload).digest("base64url");
    return `${payload}.${sig}`;
}

function verifySessionToken(token) {
    if (!token || !token.includes(".")) return null;
    const [payload, sig] = token.split(".");
    const expected = crypto.createHmac("sha256", COOKIE_SECRET).update(payload).digest("base64url");
    const sigBuf = Buffer.from(sig);
    const expBuf = Buffer.from(expected);
    if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
        return null;
    }
    try {
        const data = JSON.parse(Buffer.from(payload, "base64url").toString("utf8"));
        if (!data.uid || data.exp < Date.now()) return null;
        return data.uid;
    } catch {
        return null;
    }
}

function parseCookies(req) {
    const header = req.headers.cookie || "";
    const out = {};
    for (const part of header.split(";")) {
        const idx = part.indexOf("=");
        if (idx > 0) {
            const key = part.slice(0, idx).trim();
            const val = decodeURIComponent(part.slice(idx + 1).trim());
            out[key] = val;
        }
    }
    return out;
}

function getAuthUser(req) {
    const cookies = parseCookies(req);
    const uid = verifySessionToken(cookies[COOKIE_NAME]);
    if (!uid) return null;
    const user = db.prepare(`
        SELECT id, name, email, role, phone, district, status, created_at
        FROM users
        WHERE id = ?
    `).get(uid);
    if (!user || user.status !== "active") return null;
    return user;
}

function sendJson(res, status, data, headers = {}) {
    const body = JSON.stringify(data);
    res.writeHead(status, {
        "Content-Type": "application/json; charset=utf-8",
        "Cache-Control": "no-store",
        ...headers
    });
    res.end(body);
}

function setSessionCookie(res, userId) {
    const token = signSession(userId);
    res.setHeader(
        "Set-Cookie",
        `${COOKIE_NAME}=${encodeURIComponent(token)}; HttpOnly; SameSite=Lax; Path=/; Max-Age=${7 * 24 * 3600}`
    );
}

function clearSessionCookie(res) {
    res.setHeader(
        "Set-Cookie",
        `${COOKIE_NAME}=; HttpOnly; SameSite=Lax; Path=/; Max-Age=0`
    );
}

function readJsonBody(req) {
    return new Promise((resolve, reject) => {
        let raw = "";
        req.on("data", (chunk) => {
            raw += chunk;
            if (raw.length > 6 * 1024 * 1024) {
                reject(new Error("Payload too large (max 6 MB)."));
                req.destroy();
            }
        });
        req.on("end", () => {
            if (!raw.trim()) return resolve({});
            try {
                resolve(JSON.parse(raw));
            } catch {
                reject(new Error("Invalid JSON body"));
            }
        });
        req.on("error", reject);
    });
}

function requireAuth(req, res, roles = null) {
    const user = getAuthUser(req);
    if (!user) {
        sendJson(res, 401, { error: "Authentication required. Please sign in first." });
        return null;
    }
    if (roles && !roles.includes(user.role)) {
        sendJson(res, 403, { error: `Access denied. Requires ${roles.join(" or ")} role.` });
        return null;
    }
    return user;
}

function generateTrackingCode() {
    const row = db.prepare("SELECT COALESCE(MAX(id), 0) AS maxId FROM donations").get();
    let seq = 1001 + Number(row.maxId || 0);
    while (db.prepare("SELECT 1 FROM donations WHERE tracking_code = ?").get(`FS-${seq}`)) {
        seq += 1;
    }
    return `FS-${seq}`;
}

function saveUploadedImage(imageData) {
    if (!imageData) return "";
    const match = String(imageData).match(/^data:image\/(png|jpeg|jpg|webp|gif);base64,([A-Za-z0-9+/=]+)$/);
    if (!match) {
        throw new Error("Invalid food image format. Please upload a PNG, JPG, WEBP, or GIF image.");
    }
    const ext = match[1] === "jpeg" ? "jpg" : match[1];
    const buffer = Buffer.from(match[2], "base64");
    if (buffer.length > 3.5 * 1024 * 1024) {
        throw new Error("Food image is too large. Please upload an image under 3 MB.");
    }
    const uploadDir = path.join(ROOT_DIR, "uploads");
    fs.mkdirSync(uploadDir, { recursive: true });
    const filename = `don-${Date.now()}-${crypto.randomBytes(4).toString("hex")}.${ext}`;
    fs.writeFileSync(path.join(uploadDir, filename), buffer);
    return `/uploads/${filename}`;
}

function validateFoodSafety({ category, preparedAt, deadline, storageType }) {
    const now = Date.now();
    const deadlineMs = new Date(deadline).getTime();
    if (Number.isNaN(deadlineMs)) {
        return "Please enter a valid safe collection deadline.";
    }
    if (deadlineMs <= now) {
        return "This food's collection deadline has already passed. Expired food cannot be listed.";
    }

    if (!preparedAt) {
        return null;
    }

    const preparedMs = new Date(preparedAt).getTime();
    if (Number.isNaN(preparedMs)) {
        return "Please enter a valid food preparation date and time.";
    }
    if (preparedMs > now + 5 * 60 * 1000) {
        return "Food preparation date & time cannot be in the future.";
    }
    if (deadlineMs <= preparedMs) {
        return "Safe collection deadline must be later than the food preparation time.";
    }

    const ageHours = (now - preparedMs) / 3600000;
    const windowHours = (deadlineMs - preparedMs) / 3600000;
    const isCookedOrPerishable = ["Cooked Meals", "Vegetarian", "Non-Vegetarian", "Meals"].includes(category);
    const isFreshOrBakery = ["Bakery", "Fruits & Vegetables", "Fresh"].includes(category);

    if (storageType === "Room Temperature") {
        if (isCookedOrPerishable) {
            if (ageHours > 4) {
                return "Food safety check failed: cooked/perishable food kept at Room Temperature for over 4 hours cannot be safely listed.";
            }
            if (windowHours > 6) {
                return "Food safety check failed: Room Temperature cooked/perishable food must have a collection deadline within 6 hours of preparation.";
            }
        } else if (isFreshOrBakery && windowHours > 48) {
            return "Food safety check failed: Room Temperature bakery or fresh produce must be collected within 48 hours of preparation.";
        } else if (windowHours > 720) {
            return "Food safety check failed: Room Temperature packaged food deadline cannot exceed 30 days from preparation.";
        }
    } else if (storageType === "Refrigerated") {
        if (isCookedOrPerishable && windowHours > 48) {
            return "Food safety check failed: Refrigerated cooked meals must be collected within 48 hours of preparation.";
        }
        if (isFreshOrBakery && windowHours > 72) {
            return "Food safety check failed: Refrigerated bakery or produce must be collected within 72 hours of preparation.";
        }
        if (windowHours > 1440) {
            return "Food safety check failed: Refrigerated packaged food deadline cannot exceed 60 days.";
        }
    } else if (storageType === "Frozen") {
        const maxFrozenHours = isCookedOrPerishable || isFreshOrBakery ? 720 : 4320;
        if (windowHours > maxFrozenHours) {
            return "Food safety check failed: Collection deadline exceeds safe frozen storage guidelines.";
        }
    }

    return null;
}

const CATEGORY_FILTER_ALIASES = {
    "Cooked Meals": ["Cooked Meals", "Meals"],
    "Fruits & Vegetables": ["Fruits & Vegetables", "Fresh"],
    "Packaged Food": ["Packaged Food", "Packaged"],
    Bakery: ["Bakery"],
    Vegetarian: ["Vegetarian"],
    "Non-Vegetarian": ["Non-Vegetarian"],
    Meals: ["Meals", "Cooked Meals"],
    Fresh: ["Fresh", "Fruits & Vegetables"],
    Packaged: ["Packaged", "Packaged Food"]
};

function extractNumericQuantity(quantityText) {
    const match = String(quantityText || "").match(/\d+/);
    return match ? Number(match[0]) : 20;
}

function getDonationWithRelations(whereClause = "", params = []) {
    return db.prepare(`
        SELECT
            d.*,
            n.organization_name AS ngo_name,
            v.name AS volunteer_name
        FROM donations d
        LEFT JOIN ngos n ON d.ngo_id = n.id
        LEFT JOIN users v ON d.volunteer_id = v.id
        ${whereClause}
        ORDER BY d.id DESC
    `).all(...params).map((row) => ({
        ...row,
        pickup_code: getPickupCode(row.tracking_code)
    }));
}

async function handleApi(req, res, urlObj) {
    const pathname = urlObj.pathname;
    const method = req.method;

    // --- AUTH ---
    if (pathname === "/api/auth/me" && method === "GET") {
        const user = getAuthUser(req);
        if (!user) return sendJson(res, 200, { user: null, ngo: null });
        const ngo = user.role === "ngo"
            ? db.prepare("SELECT * FROM ngos WHERE user_id = ?").get(user.id) || null
            : null;
        return sendJson(res, 200, { user, ngo });
    }

    if (pathname === "/api/auth/register" && method === "POST") {
        const body = await readJsonBody(req);
        const name = String(body.name || "").trim();
        const email = String(body.email || "").trim().toLowerCase();
        const password = String(body.password || "");
        const role = ["donor", "ngo", "volunteer"].includes(body.role) ? body.role : "donor";
        const phone = String(body.phone || "").trim();
        const district = String(body.district || "").trim();

        if (!name || !email || password.length < 6) {
            return sendJson(res, 400, { error: "Name, valid email, and password (6+ characters) are required." });
        }

        const existing = db.prepare("SELECT id FROM users WHERE email = ?").get(email);
        if (existing) {
            return sendJson(res, 409, { error: "An account with this email already exists." });
        }

        const result = db.prepare(`
            INSERT INTO users (name, email, password_hash, role, phone, district)
            VALUES (?, ?, ?, ?, ?, ?)
        `).run(name, email, hashPassword(password), role, phone, district);

        const userId = Number(result.lastInsertRowid);

        if (role === "ngo" && body.organization_name) {
            db.prepare(`
                INSERT INTO ngos (user_id, organization_name, registration_no, district, address, capacity_meals, contact_phone, status)
                VALUES (?, ?, ?, ?, ?, ?, ?, 'pending')
            `).run(
                userId,
                String(body.organization_name).trim(),
                String(body.registration_no || `NGO-${Date.now().toString().slice(-5)}`).trim(),
                district || "Central District",
                String(body.address || district || "Pending address").trim(),
                Number(body.capacity_meals || 150),
                phone
            );
            addNotification({
                targetRole: "admin",
                title: "New NGO Registration",
                message: `${String(body.organization_name).trim()} registered and awaits verification.`,
                type: "warning"
            });
        }

        addNotification({
            userId,
            title: "Welcome to FoodShare",
            message: `Your ${role.toUpperCase()} account is ready.`,
            type: "success"
        });

        setSessionCookie(res, userId);
        const user = db.prepare("SELECT id, name, email, role, phone, district, status, created_at FROM users WHERE id = ?").get(userId);
        return sendJson(res, 201, { user });
    }

    if (pathname === "/api/auth/login" && method === "POST") {
        const body = await readJsonBody(req);
        const email = String(body.email || "").trim().toLowerCase();
        const password = String(body.password || "");

        const userRow = db.prepare("SELECT * FROM users WHERE email = ?").get(email);
        if (!userRow || !verifyPassword(password, userRow.password_hash)) {
            return sendJson(res, 401, { error: "Invalid email or password." });
        }
        if (userRow.status !== "active") {
            return sendJson(res, 403, { error: "Your account is currently suspended. Contact an administrator." });
        }

        setSessionCookie(res, userRow.id);
        const { password_hash, ...safeUser } = userRow;
        return sendJson(res, 200, { user: safeUser });
    }

    if (pathname === "/api/auth/logout" && method === "POST") {
        clearSessionCookie(res);
        return sendJson(res, 200, { ok: true });
    }

    // --- PUBLIC OVERVIEW & DONATIONS ---
    if (pathname === "/api/overview" && method === "GET") {
        const totalDonations = db.prepare("SELECT COUNT(*) AS count FROM donations").get().count;
        const deliveredCount = db.prepare("SELECT COUNT(*) AS count FROM donations WHERE status = 'delivered'").get().count;
        const registeredDonors = db.prepare("SELECT COUNT(*) AS count FROM users WHERE role = 'donor' AND status = 'active'").get().count;
        const verifiedNgos = db.prepare("SELECT COUNT(*) AS count FROM ngos WHERE status = 'verified'").get().count;
        const activeVolunteers = db.prepare("SELECT COUNT(*) AS count FROM users WHERE role = 'volunteer' AND status = 'active'").get().count;
        const ngos = db.prepare("SELECT id, organization_name, district, meals_distributed, status FROM ngos WHERE status = 'verified' ORDER BY meals_distributed DESC LIMIT 6").all();

        const nowMs = Date.now();
        const soonMs = nowMs + 24 * 3600 * 1000;
        const expiringSoon = db.prepare("SELECT tracking_code, food_name, deadline, location, status FROM donations WHERE status IN ('available', 'requested', 'assigned')").all()
            .filter((d) => {
                const ms = new Date(d.deadline).getTime();
                return !Number.isNaN(ms) && ms > nowMs && ms <= soonMs;
            });

        const mealsRescued = 48000 + deliveredCount * 35;
        const familiesSupported = 8500 + deliveredCount * 6;
        const foodSavedKg = Math.round(mealsRescued * 0.42);
        const peopleHelped = 24500 + deliveredCount * 15;
        const successfulDonations = 6420 + deliveredCount;

        return sendJson(res, 200, {
            metrics: {
                mealsRescued,
                foodSavedKg,
                peopleHelped,
                successfulDonations,
                registeredDonors: 1240 + registeredDonors,
                familiesSupported,
                activeVolunteers: 319 + activeVolunteers,
                partnerNgos: 14 + verifiedNgos,
                successfulDeliveries: successfulDonations,
                rescueRate: totalDonations ? Math.min(99, Math.round(((totalDonations - db.prepare("SELECT COUNT(*) AS count FROM donations WHERE status = 'cancelled'").get().count) / totalDonations) * 94)) : 92,
                totalDonations,
                verifiedNgos,
                expiringSoonCount: expiringSoon.length
            },
            expiringSoon,
            ngos
        });
    }

    if (pathname === "/api/matching" && method === "GET") {
        const nowMs = Date.now();
        const ngos = db.prepare("SELECT * FROM ngos WHERE status = 'verified' ORDER BY meals_distributed DESC").all();
        const avail = getDonationWithRelations("WHERE d.status = 'available'", []).filter((d) => {
            const ms = new Date(d.deadline).getTime();
            return Number.isNaN(ms) || ms > nowMs;
        });

        const matches = avail.slice(0, 8).map((d) => {
            const qty = extractNumericQuantity(d.quantity);
            const hoursLeft = Math.max(1, (new Date(d.deadline).getTime() - nowMs) / 3600000);
            let best = null;
            let bestScore = -1;
            let reasons = [];

            for (const ngo of ngos) {
                let score = 52;
                const r = [];
                const sameDistrict = String(d.district || d.location || "").toLowerCase().includes(String(ngo.district || "").toLowerCase());
                if (sameDistrict) {
                    score += 28;
                    r.push("Same District");
                } else {
                    score += 10;
                    r.push("Nearby Zone");
                }
                if (hoursLeft <= 24) {
                    score += 12;
                    r.push("Urgent Expiry Priority");
                } else {
                    score += 6;
                    r.push("Freshness Window Fit");
                }
                if (Number(ngo.capacity_meals || 100) >= qty) {
                    score += 6;
                    r.push("Capacity Fit");
                }
                if (score > bestScore) {
                    bestScore = Math.min(99, score);
                    best = ngo;
                    reasons = r;
                }
            }

            return {
                donation_id: d.id,
                tracking_code: d.tracking_code,
                food_name: d.food_name,
                category: d.category,
                quantity: d.quantity,
                location: d.location,
                deadline: d.deadline,
                image_url: d.image_url,
                ngo_id: best ? best.id : null,
                ngo_name: best ? best.organization_name : "Hope Foundation",
                ngo_district: best ? best.district : "Central District",
                score: bestScore > 0 ? bestScore : 91,
                reasons
            };
        }).sort((a, b) => b.score - a.score);

        return sendJson(res, 200, { matches });
    }

    if (pathname === "/api/reviews" && method === "GET") {
        const reviews = db.prepare("SELECT * FROM reviews ORDER BY id DESC LIMIT 12").all();
        return sendJson(res, 200, { reviews });
    }

    if (pathname === "/api/reviews" && method === "POST") {
        const body = await readJsonBody(req);
        const name = String(body.name || "").trim();
        const role = String(body.role || "Community Member").trim();
        const rating = Math.min(5, Math.max(1, Number(body.rating || 5)));
        const comment = String(body.comment || "").trim();
        if (name.length < 2 || comment.length < 6) {
            return sendJson(res, 400, { error: "Please enter your name and feedback (at least 6 characters)." });
        }
        const info = db.prepare("INSERT INTO reviews (name, role, rating, comment) VALUES (?, ?, ?, ?)").run(name, role, rating, comment);
        const review = db.prepare("SELECT * FROM reviews WHERE id = ?").get(info.lastInsertRowid);
        return sendJson(res, 201, { review });
    }

    if (pathname === "/api/contact" && method === "POST") {
        const body = await readJsonBody(req);
        const name = String(body.name || "").trim();
        const email = String(body.email || "").trim();
        const topic = String(body.topic || "General Support").trim();
        const message = String(body.message || "").trim();
        if (!name || !email || !email.includes("@") || message.length < 5) {
            return sendJson(res, 400, { error: "Please enter your name, a valid email, and a short message." });
        }
        db.prepare(`
            INSERT INTO support_messages (name, email, topic, message)
            VALUES (?, ?, ?, ?)
        `).run(name, email, topic, message);
        addNotification({
            targetRole: "admin",
            title: "New Support Message",
            message: `${name} (${email}) sent a ${topic} inquiry.`,
            type: "info"
        });
        return sendJson(res, 201, { ok: true });
    }

    if (pathname === "/api/donations" && method === "GET") {
        const category = urlObj.searchParams.get("category");
        const status = urlObj.searchParams.get("status");
        const mine = urlObj.searchParams.get("mine");
        const excludeExpired = urlObj.searchParams.get("excludeExpired");
        const user = getAuthUser(req);

        const conditions = [];
        const params = [];

        if (category && category !== "All") {
            const matchedCategories = CATEGORY_FILTER_ALIASES[category] || [category];
            const placeholders = matchedCategories.map(() => "?").join(", ");
            conditions.push(`d.category IN (${placeholders})`);
            params.push(...matchedCategories);
        }
        if (status && status !== "all") {
            conditions.push("d.status = ?");
            params.push(status);
        }
        if (mine === "1") {
            if (!user) return sendJson(res, 401, { error: "Sign in to view your donations." });
            conditions.push("d.donor_id = ?");
            params.push(user.id);
        }

        const whereClause = conditions.length ? `WHERE ${conditions.join(" AND ")}` : "";
        let items = getDonationWithRelations(whereClause, params);
        if (excludeExpired === "1" || status === "available") {
            const nowMs = Date.now();
            items = items.filter((item) => {
                const ms = new Date(item.deadline).getTime();
                return Number.isNaN(ms) || ms > nowMs;
            });
        }
        return sendJson(res, 200, { donations: items });
    }

    if (pathname === "/api/donations" && method === "POST") {
        const user = getAuthUser(req);
        const body = await readJsonBody(req);

        const isDetailed = Boolean(body.detailed);
        const donorName = String(body.donorName || (user ? user.name : "")).trim();
        const foodName = String(body.foodName || "").trim();
        const category = ALL_CATEGORIES.includes(body.category) ? body.category : "";
        const quantity = String(body.quantity || "").trim();
        const pickupAddress = String(body.pickupAddress || body.location || "").trim();
        const district = String(body.district || (user ? user.district : "") || "").trim();
        const location = pickupAddress && district && !pickupAddress.toLowerCase().includes(district.toLowerCase())
            ? `${pickupAddress}, ${district}`
            : (String(body.location || pickupAddress || district).trim());
        const preparedAt = String(body.preparedAt || "").trim();
        const deadline = String(body.deadline || "").trim();
        const storageType = STORAGE_TYPES.includes(body.storageType) ? body.storageType : "Room Temperature";
        const donorPhone = String(body.donorPhone || (user ? user.phone : "") || "").trim();
        const allergens = String(body.allergens || "").trim();
        const notes = String(body.notes || "").trim();

        if (!donorName || !foodName || !category || !quantity || !location || !deadline) {
            return sendJson(res, 400, { error: "Please fill in all required donation fields." });
        }
        if (foodName.length < 3) {
            return sendJson(res, 400, { error: "Food item name must be at least 3 characters." });
        }
        if (extractNumericQuantity(quantity) <= 0) {
            return sendJson(res, 400, { error: "Please provide a valid quantity greater than zero." });
        }

        if (isDetailed) {
            if (!pickupAddress || !district) {
                return sendJson(res, 400, { error: "Both pickup address and district are required." });
            }
            if (!preparedAt) {
                return sendJson(res, 400, { error: "Food preparation date & time is required for safety verification." });
            }
            if (!STORAGE_TYPES.includes(body.storageType)) {
                return sendJson(res, 400, { error: "Please select a valid storage type." });
            }
            const phoneDigits = donorPhone.replace(/\D/g, "");
            if (phoneDigits.length < 7 || phoneDigits.length > 15) {
                return sendJson(res, 400, { error: "Please enter a valid donor contact phone number." });
            }
            if (!allergens) {
                return sendJson(res, 400, { error: "Please specify allergens information (or choose 'None')." });
            }
        }

        const safetyError = validateFoodSafety({ category, preparedAt, deadline, storageType });
        if (safetyError) {
            return sendJson(res, 400, { error: safetyError });
        }

        let imageUrl = CATEGORY_IMAGES[category] || CATEGORY_IMAGES.Vegetarian;
        if (body.imageData) {
            try {
                imageUrl = saveUploadedImage(body.imageData);
            } catch (imgErr) {
                return sendJson(res, 400, { error: imgErr.message });
            }
        }

        const trackingCode = generateTrackingCode();

        const info = db.prepare(`
            INSERT INTO donations (
                tracking_code, donor_id, donor_name, food_name, category, quantity,
                location, pickup_address, district, prepared_at, deadline,
                storage_type, donor_phone, allergens, notes, image_url, status
            )
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'available')
        `).run(
            trackingCode, user ? user.id : null, donorName, foodName, category, quantity,
            location, pickupAddress, district, preparedAt, deadline,
            storageType, donorPhone, allergens, notes, imageUrl
        );

        const donationId = Number(info.lastInsertRowid);
        addTrackingEvent(
            donationId,
            "available",
            donorName,
            user ? user.role : "donor",
            `Listed ${quantity} of ${foodName} (${storageType}) for pickup at ${location}.`
        );

        addNotification({
            targetRole: "ngo",
            title: "New Food Donation Available",
            message: `${trackingCode}: ${foodName} (${quantity}) • ${storageType} in ${district || location}.`,
            type: "info"
        });
        addNotification({
            targetRole: "admin",
            title: "Donation Submitted",
            message: `${donorName} listed ${trackingCode} (${foodName}).`,
            type: "info"
        });

        const donation = getDonationWithRelations("WHERE d.id = ?", [donationId])[0];
        return sendJson(res, 201, { donation });
    }

    // Cancel donation (Donor or Admin)
    const cancelMatch = pathname.match(/^\/api\/donations\/(\d+)\/cancel$/);
    if (cancelMatch && method === "PATCH") {
        const user = requireAuth(req, res, ["donor", "admin"]);
        if (!user) return;
        const donationId = Number(cancelMatch[1]);
        const donation = db.prepare("SELECT * FROM donations WHERE id = ?").get(donationId);
        if (!donation) return sendJson(res, 404, { error: "Donation not found." });
        if (user.role !== "admin" && donation.donor_id !== user.id) {
            return sendJson(res, 403, { error: "You can only cancel your own donations." });
        }
        if (!["available", "requested"].includes(donation.status)) {
            return sendJson(res, 400, { error: "Only available or requested donations can be cancelled." });
        }

        db.prepare("UPDATE donations SET status = 'cancelled', updated_at = datetime('now') WHERE id = ?").run(donationId);
        addTrackingEvent(donationId, "cancelled", user.name, user.role, "Donation listing was cancelled.");
        return sendJson(res, 200, { ok: true });
    }

    // Track by code
    const trackMatch = pathname.match(/^\/api\/track\/([A-Za-z0-9-]+)$/);
    if (trackMatch && method === "GET") {
        const code = trackMatch[1].toUpperCase();
        const donation = getDonationWithRelations("WHERE UPPER(d.tracking_code) = ?", [code])[0];
        if (!donation) return sendJson(res, 404, { error: `No donation found with tracking code "${code}".` });
        const events = db.prepare("SELECT * FROM tracking_events WHERE donation_id = ? ORDER BY id ASC").all(donation.id);
        return sendJson(res, 200, { donation, events });
    }

    // --- NGO ROUTES ---
    if (pathname === "/api/ngos" && method === "GET") {
        const showAll = urlObj.searchParams.get("all") === "1";
        if (showAll) {
            const user = requireAuth(req, res, ["admin"]);
            if (!user) return;
            const ngos = db.prepare("SELECT * FROM ngos ORDER BY id DESC").all();
            return sendJson(res, 200, { ngos });
        }
        const ngos = db.prepare("SELECT * FROM ngos WHERE status = 'verified' ORDER BY meals_distributed DESC").all();
        return sendJson(res, 200, { ngos });
    }

    if (pathname === "/api/ngos/me" && method === "GET") {
        const user = requireAuth(req, res, ["ngo", "admin"]);
        if (!user) return;
        const ngo = db.prepare("SELECT * FROM ngos WHERE user_id = ?").get(user.id) || null;
        return sendJson(res, 200, { ngo });
    }

    if (pathname === "/api/ngos/register" && method === "POST") {
        const user = requireAuth(req, res, ["ngo", "admin"]);
        if (!user) return;
        const body = await readJsonBody(req);
        const orgName = String(body.organization_name || "").trim();
        const regNo = String(body.registration_no || "").trim();
        const district = String(body.district || "").trim();
        const address = String(body.address || "").trim();
        const capacity = Number(body.capacity_meals || 100);
        const phone = String(body.contact_phone || "").trim();

        if (!orgName || !regNo || !district || !address) {
            return sendJson(res, 400, { error: "Organization name, registration number, district, and address are required." });
        }

        const existing = db.prepare("SELECT * FROM ngos WHERE user_id = ?").get(user.id);
        if (existing) {
            db.prepare(`
                UPDATE ngos
                SET organization_name = ?, registration_no = ?, district = ?, address = ?, capacity_meals = ?, contact_phone = ?
                WHERE id = ?
            `).run(orgName, regNo, district, address, capacity, phone, existing.id);
        } else {
            db.prepare(`
                INSERT INTO ngos (user_id, organization_name, registration_no, district, address, capacity_meals, contact_phone, status)
                VALUES (?, ?, ?, ?, ?, ?, ?, 'pending')
            `).run(user.id, orgName, regNo, district, address, capacity, phone);

            addNotification({
                targetRole: "admin",
                title: "NGO Verification Needed",
                message: `${orgName} submitted registration #${regNo} for approval.`,
                type: "warning"
            });
        }

        const ngo = db.prepare("SELECT * FROM ngos WHERE user_id = ?").get(user.id);
        return sendJson(res, 200, { ngo });
    }

    const requestMatch = pathname.match(/^\/api\/donations\/(\d+)\/request$/);
    if (requestMatch && method === "POST") {
        const user = requireAuth(req, res, ["ngo", "admin"]);
        if (!user) return;
        const donationId = Number(requestMatch[1]);
        const donation = db.prepare("SELECT * FROM donations WHERE id = ?").get(donationId);
        if (!donation) return sendJson(res, 404, { error: "Donation not found." });
        if (donation.status !== "available") {
            return sendJson(res, 400, { error: `This donation is already ${donation.status}.` });
        }
        const deadlineMs = new Date(donation.deadline).getTime();
        if (!Number.isNaN(deadlineMs) && deadlineMs <= Date.now()) {
            return sendJson(res, 400, { error: "This food donation has expired and cannot be distributed." });
        }

        const ngo = db.prepare("SELECT * FROM ngos WHERE user_id = ?").get(user.id)
            || db.prepare("SELECT * FROM ngos WHERE status = 'verified' ORDER BY id ASC LIMIT 1").get();
        if (!ngo) {
            return sendJson(res, 400, { error: "Please register your NGO profile before requesting food." });
        }

        const body = await readJsonBody(req);
        const reqQty = String(body.requested_quantity || donation.quantity).trim();
        const notes = String(body.notes || "Requested for community distribution").trim();

        db.prepare(`
            INSERT INTO requests (donation_id, ngo_id, requester_user_id, requested_quantity, notes, status)
            VALUES (?, ?, ?, ?, ?, 'pending')
        `).run(donationId, ngo.id, user.id, reqQty, notes);

        db.prepare(`
            UPDATE donations
            SET status = 'requested', ngo_id = ?, updated_at = datetime('now')
            WHERE id = ?
        `).run(ngo.id, donationId);

        addTrackingEvent(donationId, "requested", ngo.organization_name, "ngo", `${ngo.organization_name} requested ${reqQty}.`);

        if (donation.donor_id) {
            addNotification({
                userId: donation.donor_id,
                title: "Donation Requested",
                message: `${ngo.organization_name} requested ${donation.tracking_code} (${donation.food_name}).`,
                type: "success"
            });
        }
        addNotification({
            targetRole: "volunteer",
            title: "Pickup Mission Ready",
            message: `${donation.tracking_code} (${donation.food_name}) needs pickup from ${donation.location}.`,
            type: "info"
        });

        const updated = getDonationWithRelations("WHERE d.id = ?", [donationId])[0];
        return sendJson(res, 200, { donation: updated });
    }

    if (pathname === "/api/ngo/requests" && method === "GET") {
        const user = requireAuth(req, res, ["ngo", "admin"]);
        if (!user) return;
        const ngo = db.prepare("SELECT * FROM ngos WHERE user_id = ?").get(user.id);
        if (!ngo && user.role === "ngo") {
            return sendJson(res, 200, { requests: [] });
        }
        const rows = ngo
            ? db.prepare(`
                SELECT r.*, d.tracking_code, d.food_name, d.category, d.location, d.deadline, d.status AS donation_status, v.name AS volunteer_name
                FROM requests r
                JOIN donations d ON r.donation_id = d.id
                LEFT JOIN users v ON d.volunteer_id = v.id
                WHERE r.ngo_id = ?
                ORDER BY r.id DESC
            `).all(ngo.id)
            : db.prepare(`
                SELECT r.*, n.organization_name, d.tracking_code, d.food_name, d.category, d.location, d.deadline, d.status AS donation_status
                FROM requests r
                JOIN donations d ON r.donation_id = d.id
                JOIN ngos n ON r.ngo_id = n.id
                ORDER BY r.id DESC
            `).all();
        return sendJson(res, 200, { requests: rows });
    }

    // --- VOLUNTEER ROUTES ---
    if (pathname === "/api/volunteer/missions" && method === "GET") {
        const user = requireAuth(req, res, ["volunteer", "admin"]);
        if (!user) return;

        const available = getDonationWithRelations(
            "WHERE d.volunteer_id IS NULL AND d.status IN ('available', 'requested')"
        );
        const mine = user.role === "admin"
            ? getDonationWithRelations("WHERE d.volunteer_id IS NOT NULL")
            : getDonationWithRelations("WHERE d.volunteer_id = ?", [user.id]);

        return sendJson(res, 200, { available, mine });
    }

    const claimMatch = pathname.match(/^\/api\/volunteer\/claim\/(\d+)$/);
    if (claimMatch && method === "POST") {
        const user = requireAuth(req, res, ["volunteer", "admin"]);
        if (!user) return;
        const donationId = Number(claimMatch[1]);
        const donation = db.prepare("SELECT * FROM donations WHERE id = ?").get(donationId);
        if (!donation) return sendJson(res, 404, { error: "Donation not found." });
        if (donation.volunteer_id || !["available", "requested"].includes(donation.status)) {
            return sendJson(res, 400, { error: "This pickup mission is already claimed or closed." });
        }

        let targetNgoId = donation.ngo_id;
        if (!targetNgoId) {
            const fallbackNgo = db.prepare("SELECT id FROM ngos WHERE status = 'verified' ORDER BY id ASC LIMIT 1").get();
            targetNgoId = fallbackNgo ? fallbackNgo.id : null;
        }

        db.prepare(`
            UPDATE donations
            SET volunteer_id = ?, ngo_id = ?, status = 'assigned', updated_at = datetime('now')
            WHERE id = ?
        `).run(user.id, targetNgoId, donationId);

        db.prepare(`
            UPDATE requests SET status = 'approved'
            WHERE donation_id = ? AND status = 'pending'
        `).run(donationId);

        addTrackingEvent(
            donationId,
            "assigned",
            user.name,
            user.role,
            `${user.name} accepted the pickup mission from ${donation.location}.`
        );

        if (donation.donor_id) {
            addNotification({
                userId: donation.donor_id,
                title: "Volunteer On The Way",
                message: `${user.name} accepted pickup for ${donation.tracking_code}.`,
                type: "info"
            });
        }
        if (targetNgoId) {
            const ngoRow = db.prepare("SELECT user_id FROM ngos WHERE id = ?").get(targetNgoId);
            if (ngoRow && ngoRow.user_id) {
                addNotification({
                    userId: ngoRow.user_id,
                    title: "Volunteer Assigned",
                    message: `${user.name} is picking up ${donation.tracking_code} (${donation.food_name}).`,
                    type: "info"
                });
            }
        }

        const updated = getDonationWithRelations("WHERE d.id = ?", [donationId])[0];
        return sendJson(res, 200, { donation: updated });
    }

    const volStatusMatch = pathname.match(/^\/api\/volunteer\/status\/(\d+)$/);
    if (volStatusMatch && method === "POST") {
        const user = requireAuth(req, res, ["volunteer", "admin"]);
        if (!user) return;
        const donationId = Number(volStatusMatch[1]);
        const donation = db.prepare("SELECT * FROM donations WHERE id = ?").get(donationId);
        if (!donation) return sendJson(res, 404, { error: "Donation not found." });
        if (user.role !== "admin" && donation.volunteer_id !== user.id) {
            return sendJson(res, 403, { error: "You can only update your own assigned pickups." });
        }

        const body = await readJsonBody(req);
        const nextStatus = body.status;
        if (!["picked_up", "delivered"].includes(nextStatus)) {
            return sendJson(res, 400, { error: "Status must be 'picked_up' or 'delivered'." });
        }
        if (nextStatus === "picked_up" && donation.status !== "assigned") {
            return sendJson(res, 400, { error: "Donation must be in 'assigned' state before marking picked up." });
        }
        if (nextStatus === "delivered" && !["assigned", "picked_up"].includes(donation.status)) {
            return sendJson(res, 400, { error: "Donation must be assigned or picked up before marking delivered." });
        }

        const expectedPickupCode = getPickupCode(donation.tracking_code);
        const submittedCode = String(body.pickupCode || "").trim().toUpperCase();
        if (nextStatus === "picked_up" && submittedCode) {
            const matchesQr = submittedCode === expectedPickupCode || submittedCode === donation.tracking_code.toUpperCase();
            if (!matchesQr) {
                return sendJson(res, 400, { error: `QR verification failed. Expected pickup code ${expectedPickupCode}.` });
            }
        }

        const note = String(body.note || (
            nextStatus === "picked_up"
                ? (submittedCode
                    ? `QR pickup verified (${expectedPickupCode}) and collected by volunteer.`
                    : "Food verified and collected by volunteer.")
                : "Food safely delivered to partner NGO."
        )).trim();

        db.prepare(`
            UPDATE donations
            SET status = ?, updated_at = datetime('now')
            WHERE id = ?
        `).run(nextStatus, donationId);

        addTrackingEvent(donationId, nextStatus, user.name, user.role, note);

        if (nextStatus === "delivered") {
            db.prepare("UPDATE requests SET status = 'fulfilled' WHERE donation_id = ?").run(donationId);
            if (donation.ngo_id) {
                const mealsAdded = extractNumericQuantity(donation.quantity);
                db.prepare("UPDATE ngos SET meals_distributed = meals_distributed + ? WHERE id = ?").run(mealsAdded, donation.ngo_id);
                const ngoRow = db.prepare("SELECT user_id FROM ngos WHERE id = ?").get(donation.ngo_id);
                if (ngoRow && ngoRow.user_id) {
                    addNotification({
                        userId: ngoRow.user_id,
                        title: "Delivery Completed",
                        message: `${donation.tracking_code} (${donation.food_name}) has arrived safely.`,
                        type: "success"
                    });
                }
            }
            if (donation.donor_id) {
                addNotification({
                    userId: donation.donor_id,
                    title: "Donation Delivered",
                    message: `Thank you! ${donation.tracking_code} (${donation.food_name}) was delivered.`,
                    type: "success"
                });
            }
            addNotification({
                targetRole: "admin",
                title: "Delivery Verified",
                message: `${user.name} completed delivery of ${donation.tracking_code}.`,
                type: "success"
            });
        }

        const updated = getDonationWithRelations("WHERE d.id = ?", [donationId])[0];
        return sendJson(res, 200, { donation: updated });
    }

    // --- ADMIN ROUTES ---
    if (pathname === "/api/admin/dashboard" && method === "GET") {
        const user = requireAuth(req, res, ["admin"]);
        if (!user) return;

        const users = db.prepare("SELECT id, name, email, role, phone, district, status, created_at FROM users ORDER BY id DESC").all();
        const ngos = db.prepare("SELECT * FROM ngos ORDER BY id DESC").all();
        const donations = getDonationWithRelations();
        const requests = db.prepare(`
            SELECT r.*, n.organization_name, d.tracking_code, d.food_name
            FROM requests r
            JOIN ngos n ON r.ngo_id = n.id
            JOIN donations d ON r.donation_id = d.id
            ORDER BY r.id DESC
        `).all();

        const byCategory = db.prepare("SELECT category, COUNT(*) AS count FROM donations GROUP BY category").all();
        const byStatus = db.prepare("SELECT status, COUNT(*) AS count FROM donations GROUP BY status").all();

        const delivered = donations.filter((d) => d.status === "delivered").length;
        const active = donations.filter((d) => !["delivered", "cancelled"].includes(d.status)).length;
        const verifiedNgos = ngos.filter((n) => n.status === "verified").length;
        const pendingNgos = ngos.filter((n) => n.status === "pending").length;
        const totalMeals = ngos.reduce((sum, n) => sum + Number(n.meals_distributed || 0), 0);

        return sendJson(res, 200, {
            kpis: {
                totalUsers: users.length,
                totalDonations: donations.length,
                activeDonations: active,
                deliveredDonations: delivered,
                verifiedNgos,
                pendingNgos,
                totalMeals,
                rescueRate: donations.length
                    ? Math.round(((donations.length - donations.filter((d) => d.status === "cancelled").length) / donations.length) * 100)
                    : 100
            },
            analytics: { byCategory, byStatus },
            users,
            ngos,
            donations,
            requests
        });
    }

    const adminUserMatch = pathname.match(/^\/api\/admin\/users\/(\d+)$/);
    if (adminUserMatch && method === "PATCH") {
        const admin = requireAuth(req, res, ["admin"]);
        if (!admin) return;
        const targetId = Number(adminUserMatch[1]);
        const body = await readJsonBody(req);

        if (targetId === admin.id && body.status === "suspended") {
            return sendJson(res, 400, { error: "You cannot suspend your own admin account." });
        }

        const target = db.prepare("SELECT id, status, role FROM users WHERE id = ?").get(targetId);
        if (!target) return sendJson(res, 404, { error: "User not found." });

        const nextStatus = ["active", "suspended"].includes(body.status) ? body.status : target.status;
        const nextRole = ["donor", "ngo", "volunteer", "admin"].includes(body.role) ? body.role : target.role;

        db.prepare("UPDATE users SET status = ?, role = ? WHERE id = ?").run(nextStatus, nextRole, targetId);
        return sendJson(res, 200, { ok: true });
    }

    const adminNgoMatch = pathname.match(/^\/api\/admin\/ngos\/(\d+)$/);
    if (adminNgoMatch && method === "PATCH") {
        const admin = requireAuth(req, res, ["admin"]);
        if (!admin) return;
        const ngoId = Number(adminNgoMatch[1]);
        const body = await readJsonBody(req);
        if (!["pending", "verified", "rejected"].includes(body.status)) {
            return sendJson(res, 400, { error: "Invalid NGO status." });
        }
        const ngo = db.prepare("SELECT * FROM ngos WHERE id = ?").get(ngoId);
        if (!ngo) return sendJson(res, 404, { error: "NGO not found." });

        db.prepare("UPDATE ngos SET status = ? WHERE id = ?").run(body.status, ngoId);
        if (ngo.user_id) {
            addNotification({
                userId: ngo.user_id,
                title: "NGO Verification Update",
                message: `${ngo.organization_name} status changed to "${body.status}".`,
                type: body.status === "verified" ? "success" : "warning"
            });
        }
        return sendJson(res, 200, { ok: true });
    }

    const adminDonationMatch = pathname.match(/^\/api\/admin\/donations\/(\d+)$/);
    if (adminDonationMatch && method === "PATCH") {
        const admin = requireAuth(req, res, ["admin"]);
        if (!admin) return;
        const donationId = Number(adminDonationMatch[1]);
        const body = await readJsonBody(req);
        const allowed = ["available", "requested", "assigned", "picked_up", "delivered", "cancelled"];
        if (!allowed.includes(body.status)) {
            return sendJson(res, 400, { error: "Invalid donation status." });
        }
        const donation = db.prepare("SELECT * FROM donations WHERE id = ?").get(donationId);
        if (!donation) return sendJson(res, 404, { error: "Donation not found." });

        db.prepare("UPDATE donations SET status = ?, updated_at = datetime('now') WHERE id = ?").run(body.status, donationId);
        addTrackingEvent(donationId, body.status, admin.name, "admin", `Admin updated status to ${body.status}.`);
        return sendJson(res, 200, { ok: true });
    }

    if (pathname === "/api/admin/export" && method === "GET") {
        const admin = requireAuth(req, res, ["admin"]);
        if (!admin) return;
        const rows = getDonationWithRelations();
        const escapeCsv = (v) => `"${String(v ?? "").replace(/"/g, '""')}"`;
        const header = [
            "Donation ID", "Food Name", "Category", "Quantity", "Storage Type",
            "Prepared At", "Deadline", "Allergens", "Donor", "Donor Phone",
            "Pickup Address", "District", "Location", "Notes", "Status",
            "NGO", "Volunteer", "Created At"
        ].join(",");
        const lines = rows.map((r) => [
            r.tracking_code, r.food_name, r.category, r.quantity, r.storage_type || "",
            r.prepared_at || "", r.deadline, r.allergens || "", r.donor_name, r.donor_phone || "",
            r.pickup_address || "", r.district || "", r.location, r.notes || "", r.status,
            r.ngo_name || "", r.volunteer_name || "", r.created_at
        ].map(escapeCsv).join(","));

        res.writeHead(200, {
            "Content-Type": "text/csv; charset=utf-8",
            "Content-Disposition": "attachment; filename=foodshare-donations-report.csv"
        });
        return res.end([header, ...lines].join("\n"));
    }

    // --- NOTIFICATIONS ---
    if (pathname === "/api/notifications" && method === "GET") {
        const user = getAuthUser(req);
        if (!user) return sendJson(res, 200, { notifications: [], unreadCount: 0 });
        const notifications = db.prepare(`
            SELECT * FROM notifications
            WHERE user_id = ? OR (user_id IS NULL AND target_role = ?)
            ORDER BY id DESC
            LIMIT 25
        `).all(user.id, user.role);
        const unreadCount = notifications.filter((n) => n.is_read === 0).length;
        return sendJson(res, 200, { notifications, unreadCount });
    }

    if (pathname === "/api/notifications/read" && method === "POST") {
        const user = requireAuth(req, res);
        if (!user) return;
        const body = await readJsonBody(req);
        if (body.all) {
            db.prepare(`
                UPDATE notifications SET is_read = 1
                WHERE user_id = ? OR (user_id IS NULL AND target_role = ?)
            `).run(user.id, user.role);
        } else if (body.id) {
            db.prepare(`
                UPDATE notifications SET is_read = 1
                WHERE id = ? AND (user_id = ? OR (user_id IS NULL AND target_role = ?))
            `).run(Number(body.id), user.id, user.role);
        }
        return sendJson(res, 200, { ok: true });
    }

    return sendJson(res, 404, { error: "API route not found." });
}

function serveStatic(res, pathname) {
    const cleanPath = pathname === "/" ? "/index.html" : pathname;
    const safeRel = path.normalize(cleanPath).replace(/^(\.\.[/\\])+/, "");
    const filePath = path.join(ROOT_DIR, safeRel);

    if (!filePath.startsWith(ROOT_DIR)) {
        res.writeHead(403, { "Content-Type": "text/plain" });
        return res.end("Forbidden");
    }

    // Do not expose server/database source files directly
    const base = path.basename(filePath).toLowerCase();
    if (["server.js", "db.js", "foodshare.db", "foodshare.db-wal", "foodshare.db-shm"].includes(base)) {
        res.writeHead(404, { "Content-Type": "text/plain" });
        return res.end("Not found");
    }

    fs.readFile(filePath, (err, content) => {
        if (err) {
            res.writeHead(404, { "Content-Type": "text/plain" });
            return res.end("Not found");
        }
        const ext = path.extname(filePath).toLowerCase();
        res.writeHead(200, { "Content-Type": MIME_TYPES[ext] || "application/octet-stream" });
        res.end(content);
    });
}

const server = http.createServer(async (req, res) => {
    const urlObj = new URL(req.url, `http://${req.headers.host || "localhost"}`);
    if (urlObj.pathname.startsWith("/api/")) {
        try {
            await handleApi(req, res, urlObj);
        } catch (err) {
            console.error("API error:", err);
            sendJson(res, 500, { error: err.message || "Internal server error" });
        }
        return;
    }
    serveStatic(res, urlObj.pathname);
});

if (require.main === module) {
    server.listen(PORT, () => {
        console.log(`FoodShare server running at http://localhost:${PORT}`);
    });
}

module.exports = {
    server,
    handleApi,
    validateFoodSafety,
    generateTrackingCode,
    saveUploadedImage
};
