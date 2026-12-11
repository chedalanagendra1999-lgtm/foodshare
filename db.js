const path = require("node:path");
const crypto = require("node:crypto");
const { DatabaseSync } = require("node:sqlite");

const DB_PATH = path.join(__dirname, "foodshare.db");
const db = new DatabaseSync(DB_PATH);

db.exec(`
    PRAGMA journal_mode = WAL;
    PRAGMA foreign_keys = ON;

    CREATE TABLE IF NOT EXISTS settings (
        key TEXT PRIMARY KEY,
        value TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS users (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        name TEXT NOT NULL,
        email TEXT NOT NULL UNIQUE,
        password_hash TEXT NOT NULL,
        role TEXT NOT NULL CHECK(role IN ('donor', 'ngo', 'volunteer', 'admin')),
        phone TEXT DEFAULT '',
        district TEXT DEFAULT '',
        status TEXT NOT NULL DEFAULT 'active' CHECK(status IN ('active', 'suspended')),
        created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS ngos (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        user_id INTEGER UNIQUE,
        organization_name TEXT NOT NULL,
        registration_no TEXT NOT NULL,
        district TEXT NOT NULL,
        address TEXT NOT NULL,
        capacity_meals INTEGER NOT NULL DEFAULT 100,
        contact_phone TEXT NOT NULL DEFAULT '',
        status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN ('pending', 'verified', 'rejected')),
        meals_distributed INTEGER NOT NULL DEFAULT 0,
        created_at TEXT NOT NULL DEFAULT (datetime('now')),
        FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE SET NULL
    );

    CREATE TABLE IF NOT EXISTS donations (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        tracking_code TEXT NOT NULL UNIQUE,
        donor_id INTEGER,
        donor_name TEXT NOT NULL,
        food_name TEXT NOT NULL,
        category TEXT NOT NULL CHECK(category IN (
            'Vegetarian', 'Non-Vegetarian', 'Bakery',
            'Fruits & Vegetables', 'Packaged Food', 'Cooked Meals',
            'Meals', 'Fresh', 'Packaged'
        )),
        quantity TEXT NOT NULL,
        location TEXT NOT NULL,
        pickup_address TEXT DEFAULT '',
        district TEXT DEFAULT '',
        prepared_at TEXT DEFAULT '',
        deadline TEXT NOT NULL,
        storage_type TEXT NOT NULL DEFAULT 'Room Temperature'
            CHECK(storage_type IN ('Room Temperature', 'Refrigerated', 'Frozen')),
        donor_phone TEXT DEFAULT '',
        allergens TEXT DEFAULT '',
        notes TEXT DEFAULT '',
        image_url TEXT DEFAULT '',
        status TEXT NOT NULL DEFAULT 'available'
            CHECK(status IN ('available', 'requested', 'assigned', 'picked_up', 'delivered', 'cancelled')),
        ngo_id INTEGER,
        volunteer_id INTEGER,
        created_at TEXT NOT NULL DEFAULT (datetime('now')),
        updated_at TEXT NOT NULL DEFAULT (datetime('now')),
        FOREIGN KEY (donor_id) REFERENCES users(id) ON DELETE SET NULL,
        FOREIGN KEY (ngo_id) REFERENCES ngos(id) ON DELETE SET NULL,
        FOREIGN KEY (volunteer_id) REFERENCES users(id) ON DELETE SET NULL
    );

    CREATE TABLE IF NOT EXISTS requests (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        donation_id INTEGER NOT NULL,
        ngo_id INTEGER NOT NULL,
        requester_user_id INTEGER,
        requested_quantity TEXT NOT NULL,
        notes TEXT DEFAULT '',
        status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN ('pending', 'approved', 'fulfilled', 'declined')),
        created_at TEXT NOT NULL DEFAULT (datetime('now')),
        FOREIGN KEY (donation_id) REFERENCES donations(id) ON DELETE CASCADE,
        FOREIGN KEY (ngo_id) REFERENCES ngos(id) ON DELETE CASCADE,
        FOREIGN KEY (requester_user_id) REFERENCES users(id) ON DELETE SET NULL
    );

    CREATE TABLE IF NOT EXISTS tracking_events (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        donation_id INTEGER NOT NULL,
        status TEXT NOT NULL,
        actor_name TEXT NOT NULL,
        actor_role TEXT NOT NULL,
        note TEXT NOT NULL,
        created_at TEXT NOT NULL DEFAULT (datetime('now')),
        FOREIGN KEY (donation_id) REFERENCES donations(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS notifications (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        user_id INTEGER,
        target_role TEXT,
        title TEXT NOT NULL,
        message TEXT NOT NULL,
        type TEXT NOT NULL DEFAULT 'info' CHECK(type IN ('info', 'success', 'warning')),
        is_read INTEGER NOT NULL DEFAULT 0,
        created_at TEXT NOT NULL DEFAULT (datetime('now')),
        FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS support_messages (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        name TEXT NOT NULL,
        email TEXT NOT NULL,
        topic TEXT NOT NULL DEFAULT 'General Inquiry',
        message TEXT NOT NULL,
        created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS reviews (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        name TEXT NOT NULL,
        role TEXT NOT NULL DEFAULT 'Community Member',
        rating INTEGER NOT NULL DEFAULT 5 CHECK(rating BETWEEN 1 AND 5),
        comment TEXT NOT NULL,
        created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
`);

const FOOD_CATEGORIES = [
    "Vegetarian",
    "Non-Vegetarian",
    "Bakery",
    "Fruits & Vegetables",
    "Packaged Food",
    "Cooked Meals"
];
const LEGACY_CATEGORIES = ["Meals", "Fresh", "Packaged"];
const ALL_CATEGORIES = [...FOOD_CATEGORIES, ...LEGACY_CATEGORIES];
const STORAGE_TYPES = ["Room Temperature", "Refrigerated", "Frozen"];

function migrateDonationsSchema() {
    const tableInfo = db.prepare("SELECT sql FROM sqlite_master WHERE type='table' AND name='donations'").get();
    const cols = db.prepare("PRAGMA table_info(donations)").all().map((c) => c.name);
    const needsMigration =
        !tableInfo ||
        !tableInfo.sql.includes("'Vegetarian'") ||
        !cols.includes("prepared_at") ||
        !cols.includes("storage_type") ||
        !cols.includes("pickup_address") ||
        !cols.includes("district") ||
        !cols.includes("donor_phone") ||
        !cols.includes("allergens");

    if (!needsMigration) return;

    db.exec("PRAGMA foreign_keys = OFF; BEGIN;");
    try {
        db.exec(`
            CREATE TABLE donations_migrated (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                tracking_code TEXT NOT NULL UNIQUE,
                donor_id INTEGER,
                donor_name TEXT NOT NULL,
                food_name TEXT NOT NULL,
                category TEXT NOT NULL CHECK(category IN (
                    'Vegetarian', 'Non-Vegetarian', 'Bakery',
                    'Fruits & Vegetables', 'Packaged Food', 'Cooked Meals',
                    'Meals', 'Fresh', 'Packaged'
                )),
                quantity TEXT NOT NULL,
                location TEXT NOT NULL,
                pickup_address TEXT DEFAULT '',
                district TEXT DEFAULT '',
                prepared_at TEXT DEFAULT '',
                deadline TEXT NOT NULL,
                storage_type TEXT NOT NULL DEFAULT 'Room Temperature'
                    CHECK(storage_type IN ('Room Temperature', 'Refrigerated', 'Frozen')),
                donor_phone TEXT DEFAULT '',
                allergens TEXT DEFAULT '',
                notes TEXT DEFAULT '',
                image_url TEXT DEFAULT '',
                status TEXT NOT NULL DEFAULT 'available'
                    CHECK(status IN ('available', 'requested', 'assigned', 'picked_up', 'delivered', 'cancelled')),
                ngo_id INTEGER,
                volunteer_id INTEGER,
                created_at TEXT NOT NULL DEFAULT (datetime('now')),
                updated_at TEXT NOT NULL DEFAULT (datetime('now')),
                FOREIGN KEY (donor_id) REFERENCES users(id) ON DELETE SET NULL,
                FOREIGN KEY (ngo_id) REFERENCES ngos(id) ON DELETE SET NULL,
                FOREIGN KEY (volunteer_id) REFERENCES users(id) ON DELETE SET NULL
            );

            INSERT INTO donations_migrated (
                id, tracking_code, donor_id, donor_name, food_name, category,
                quantity, location, pickup_address, district, prepared_at, deadline,
                storage_type, donor_phone, allergens, notes, image_url, status,
                ngo_id, volunteer_id, created_at, updated_at
            )
            SELECT
                id, tracking_code, donor_id, donor_name, food_name, category,
                quantity, location,
                ${cols.includes("pickup_address") ? "pickup_address" : "location"},
                ${cols.includes("district") ? "district" : "''"},
                ${cols.includes("prepared_at") ? "prepared_at" : "''"},
                deadline,
                ${cols.includes("storage_type") ? "storage_type" : "'Room Temperature'"},
                ${cols.includes("donor_phone") ? "donor_phone" : "''"},
                ${cols.includes("allergens") ? "allergens" : "''"},
                notes, image_url, status,
                ngo_id, volunteer_id, created_at, updated_at
            FROM donations;

            DROP TABLE donations;
            ALTER TABLE donations_migrated RENAME TO donations;
            COMMIT;
        `);
    } catch (err) {
        db.exec("ROLLBACK;");
        throw err;
    } finally {
        db.exec("PRAGMA foreign_keys = ON;");
    }
}

migrateDonationsSchema();

function hashPassword(password) {
    const salt = crypto.randomBytes(16).toString("hex");
    const derived = crypto.scryptSync(password, salt, 64).toString("hex");
    return `${salt}:${derived}`;
}

function verifyPassword(password, storedHash) {
    const [salt, keyHex] = String(storedHash || "").split(":");
    if (!salt || !keyHex) return false;
    const derived = crypto.scryptSync(password, salt, 64);
    const keyBuf = Buffer.from(keyHex, "hex");
    if (derived.length !== keyBuf.length) return false;
    return crypto.timingSafeEqual(derived, keyBuf);
}

function getCookieSecret() {
    const row = db.prepare("SELECT value FROM settings WHERE key = ?").get("cookie_secret");
    if (row) return row.value;
    const secret = crypto.randomBytes(32).toString("hex");
    db.prepare("INSERT INTO settings (key, value) VALUES (?, ?)").run("cookie_secret", secret);
    return secret;
}

const CATEGORY_IMAGES = {
    Vegetarian: "https://images.unsplash.com/photo-1547592180-85f173990554?w=700&h=500&fit=crop",
    "Non-Vegetarian": "https://images.unsplash.com/photo-1565557623262-b51c2513a641?w=700&h=500&fit=crop",
    Bakery: "https://images.unsplash.com/photo-1509440159596-0249088772ff?w=700&h=500&fit=crop",
    "Fruits & Vegetables": "https://images.unsplash.com/photo-1540420773420-3366772f4999?w=700&h=500&fit=crop",
    "Packaged Food": "https://images.unsplash.com/photo-1586201375761-83865001e31c?w=700&h=500&fit=crop",
    "Cooked Meals": "https://images.unsplash.com/photo-1546069901-ba9599a7e63c?w=700&h=500&fit=crop",
    Meals: "https://images.unsplash.com/photo-1565557623262-b51c2513a641?w=700&h=500&fit=crop",
    Fresh: "https://images.unsplash.com/photo-1547592180-85f173990554?w=700&h=500&fit=crop",
    Packaged: "https://images.unsplash.com/photo-1509440159596-0249088772ff?w=700&h=500&fit=crop"
};

function addTrackingEvent(donationId, status, actorName, actorRole, note) {
    db.prepare(`
        INSERT INTO tracking_events (donation_id, status, actor_name, actor_role, note)
        VALUES (?, ?, ?, ?, ?)
    `).run(donationId, status, actorName, actorRole, note);
}

function addNotification({ userId = null, targetRole = null, title, message, type = "info" }) {
    db.prepare(`
        INSERT INTO notifications (user_id, target_role, title, message, type)
        VALUES (?, ?, ?, ?, ?)
    `).run(userId, targetRole, title, message, type);
}

function seedDatabase() {
    const existingUsers = db.prepare("SELECT COUNT(*) AS count FROM users").get();
    if (existingUsers.count > 0) return;

    const demoPass = hashPassword("Password123!");

    const insertUser = db.prepare(`
        INSERT INTO users (name, email, password_hash, role, phone, district)
        VALUES (?, ?, ?, ?, ?, ?)
    `);

    const donorId = insertUser.run("Amina Rahman", "donor@foodshare.org", demoPass, "donor", "+1 (555) 210-4411", "Central District").lastInsertRowid;
    const ngoUserId = insertUser.run("Rahul Mehta", "ngo@foodshare.org", demoPass, "ngo", "+1 (555) 334-9901", "Central District").lastInsertRowid;
    const volunteerId = insertUser.run("Anita Kapoor", "volunteer@foodshare.org", demoPass, "volunteer", "+1 (555) 774-2280", "North Zone").lastInsertRowid;
    const adminId = insertUser.run("Sarah Ali", "admin@foodshare.org", demoPass, "admin", "+1 (555) 240-1120", "HQ").lastInsertRowid;

    const insertNgo = db.prepare(`
        INSERT INTO ngos (user_id, organization_name, registration_no, district, address, capacity_meals, contact_phone, status, meals_distributed)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);

    const hopeNgoId = insertNgo.run(ngoUserId, "Hope Foundation", "NGO-2022-881", "Central District", "42 Crescent Ave, Central District", 350, "+1 (555) 334-9901", "verified", 1240).lastInsertRowid;
    const mealServeId = insertNgo.run(null, "Meal Serve", "NGO-2023-412", "North Zone", "18 Oakridge Rd, North Zone", 280, "+1 (555) 552-1820", "verified", 980).lastInsertRowid;
    insertNgo.run(null, "Community Nest", "NGO-2024-109", "South Zone", "9 Harbor St, South Zone", 200, "+1 (555) 619-7400", "verified", 760);
    insertNgo.run(null, "Kindness Kitchen", "NGO-2026-045", "West Area", "105 Elm Blvd, West Area", 150, "+1 (555) 890-3321", "pending", 620);

    const futureDate = (hours) => new Date(Date.now() + hours * 3600 * 1000).toISOString().slice(0, 16);

    const insertDonation = db.prepare(`
        INSERT INTO donations (tracking_code, donor_id, donor_name, food_name, category, quantity, location, deadline, notes, image_url, status, ngo_id, volunteer_id)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);

    const d1 = insertDonation.run(
        "FS-1001", donorId, "Amina Rahman", "Fresh vegetable meal boxes", "Fresh",
        "24 portions", "Central District", futureDate(4), "Packed in sealed thermal containers",
        CATEGORY_IMAGES.Fresh, "available", null, null
    ).lastInsertRowid;

    const d2 = insertDonation.run(
        "FS-1002", donorId, "Amina Rahman", "Homestyle rice & curry", "Meals",
        "18 portions", "North Zone", futureDate(5), "Nut-free vegetarian meals",
        CATEGORY_IMAGES.Meals, "requested", hopeNgoId, null
    ).lastInsertRowid;

    const d3 = insertDonation.run(
        "FS-1003", donorId, "Green Leaf Catering", "Bread and bakery pack", "Bakery",
        "30 items", "West Area", futureDate(6), "Assorted whole wheat loaves and rolls",
        CATEGORY_IMAGES.Bakery, "assigned", hopeNgoId, volunteerId
    ).lastInsertRowid;

    const d4 = insertDonation.run(
        "FS-1004", donorId, "Amina Rahman", "Packaged grain & lentil kits", "Packaged",
        "40 packs", "South Zone", futureDate(12), "Dry shelf-stable family kits",
        CATEGORY_IMAGES.Packaged, "picked_up", mealServeId, volunteerId
    ).lastInsertRowid;

    const d5 = insertDonation.run(
        "FS-1005", donorId, "City Banquet Hall", "Warm biryani & salad trays", "Meals",
        "60 portions", "Central District", futureDate(2), "Delivered to evening shelter drive",
        CATEGORY_IMAGES.Meals, "delivered", hopeNgoId, volunteerId
    ).lastInsertRowid;

    db.prepare(`
        INSERT INTO requests (donation_id, ngo_id, requester_user_id, requested_quantity, notes, status)
        VALUES (?, ?, ?, ?, ?, ?)
    `).run(d2, hopeNgoId, ngoUserId, "18 portions", "Needed for evening community kitchen", "pending");

    db.prepare(`
        INSERT INTO requests (donation_id, ngo_id, requester_user_id, requested_quantity, notes, status)
        VALUES (?, ?, ?, ?, ?, ?)
    `).run(d3, hopeNgoId, ngoUserId, "30 items", "Morning breakfast distribution", "approved");

    db.prepare(`
        INSERT INTO requests (donation_id, ngo_id, requester_user_id, requested_quantity, notes, status)
        VALUES (?, ?, ?, ?, ?, ?)
    `).run(d5, hopeNgoId, ngoUserId, "60 portions", "Shelter dinner program", "fulfilled");

    addTrackingEvent(d1, "available", "Amina Rahman", "donor", "Donation listed and ready for NGO requests.");

    addTrackingEvent(d2, "available", "Amina Rahman", "donor", "Donation listed for pickup in North Zone.");
    addTrackingEvent(d2, "requested", "Hope Foundation", "ngo", "NGO requested 18 portions for community kitchen.");

    addTrackingEvent(d3, "available", "Green Leaf Catering", "donor", "Bakery surplus pack listed.");
    addTrackingEvent(d3, "requested", "Hope Foundation", "ngo", "Requested for morning shelter distribution.");
    addTrackingEvent(d3, "assigned", "Anita Kapoor", "volunteer", "Volunteer assigned for pickup at West Area.");

    addTrackingEvent(d4, "available", "Amina Rahman", "donor", "40 dry grain kits listed.");
    addTrackingEvent(d4, "requested", "Meal Serve", "ngo", "Requested by Meal Serve.");
    addTrackingEvent(d4, "assigned", "Anita Kapoor", "volunteer", "Volunteer accepted pickup mission.");
    addTrackingEvent(d4, "picked_up", "Anita Kapoor", "volunteer", "Items verified and picked up; en route to Meal Serve.");

    addTrackingEvent(d5, "available", "City Banquet Hall", "donor", "60 warm meal portions listed.");
    addTrackingEvent(d5, "requested", "Hope Foundation", "ngo", "Approved for evening shelter drive.");
    addTrackingEvent(d5, "assigned", "Anita Kapoor", "volunteer", "Volunteer dispatched to City Banquet Hall.");
    addTrackingEvent(d5, "picked_up", "Anita Kapoor", "volunteer", "Meals picked up in insulated carriers.");
    addTrackingEvent(d5, "delivered", "Anita Kapoor", "volunteer", "Successfully delivered to Hope Foundation.");

    addNotification({
        userId: donorId,
        title: "Donation Delivered",
        message: "FS-1005 (Warm biryani & salad trays) was delivered to Hope Foundation.",
        type: "success"
    });
    addNotification({
        userId: ngoUserId,
        title: "Volunteer Assigned",
        message: "Anita Kapoor is assigned to deliver FS-1003 (Bread and bakery pack).",
        type: "info"
    });
    addNotification({
        targetRole: "volunteer",
        title: "New Pickup Ready",
        message: "FS-1002 in North Zone has been requested and needs a volunteer driver.",
        type: "warning"
    });
    addNotification({
        userId: adminId,
        targetRole: "admin",
        title: "NGO Verification Pending",
        message: "Kindness Kitchen submitted registration details for approval.",
        type: "warning"
    });
}

function ensureCatalogDonations() {
    const donor = db.prepare("SELECT id FROM users WHERE role = 'donor' ORDER BY id ASC LIMIT 1").get();
    const donorId = donor ? donor.id : null;
    const futureDate = (hours) => new Date(Date.now() + hours * 3600 * 1000).toISOString().slice(0, 16);

    const catalogItems = [
        {
            tracking_code: "FS-1006",
            donor_name: "Bella Cucina Kitchen",
            food_name: "Herb Penne Marinara Trays",
            category: "Cooked Meals",
            quantity: "35 portions",
            location: "Central District",
            storage_type: "Room Temperature",
            hours: 24,
            notes: "Freshly cooked pasta trays with basil & parmesan, packed warm.",
            image_url: "assets/foods/cooked-pasta-trays.jpg"
        },
        {
            tracking_code: "FS-1007",
            donor_name: "Harvest Hearth Bistro",
            food_name: "Golden Lentil Soup & Sourdough",
            category: "Cooked Meals",
            quantity: "28 servings",
            location: "South Zone",
            storage_type: "Room Temperature",
            hours: 20,
            notes: "Dairy-free lentil vegetable soup with freshly sliced sourdough.",
            image_url: "assets/foods/cooked-lentil-soup.jpg"
        },
        {
            tracking_code: "FS-1008",
            donor_name: "Urban Bowl Co.",
            food_name: "Teriyaki Rice & Veggie Bowls",
            category: "Cooked Meals",
            quantity: "30 meal boxes",
            location: "East End",
            storage_type: "Refrigerated",
            hours: 36,
            notes: "Individually sealed cooked meal bowls ready for reheating.",
            image_url: CATEGORY_IMAGES["Cooked Meals"]
        },
        {
            tracking_code: "FS-1009",
            donor_name: "Saffron Spice Kitchen",
            food_name: "Paneer Tikka & Jeera Rice Boxes",
            category: "Vegetarian",
            quantity: "26 meal boxes",
            location: "Central District",
            storage_type: "Room Temperature",
            hours: 22,
            notes: "100% vegetarian two-compartment meal boxes with cumin rice.",
            image_url: "assets/foods/veg-paneer-rice.jpg"
        },
        {
            tracking_code: "FS-1010",
            donor_name: "Green Table Cafe",
            food_name: "Mediterranean Chickpea Bowls",
            category: "Vegetarian",
            quantity: "22 bowls",
            location: "North Zone",
            storage_type: "Refrigerated",
            hours: 36,
            notes: "High-protein vegetarian chickpea, cucumber & herb bowls.",
            image_url: CATEGORY_IMAGES.Vegetarian
        },
        {
            tracking_code: "FS-1011",
            donor_name: "Lotus Community Catering",
            food_name: "Roasted Veggie & Quinoa Packs",
            category: "Vegetarian",
            quantity: "20 portions",
            location: "West Area",
            storage_type: "Refrigerated",
            hours: 32,
            notes: "Vegan-friendly roasted seasonal vegetables with quinoa.",
            image_url: CATEGORY_IMAGES["Cooked Meals"]
        },
        {
            tracking_code: "FS-1012",
            donor_name: "Cedar Grill Kitchen",
            food_name: "Herb Grilled Chicken & Rice Prep",
            category: "Non-Vegetarian",
            quantity: "30 meal boxes",
            location: "Central District",
            storage_type: "Refrigerated",
            hours: 30,
            notes: "High-protein grilled chicken breast with seasoned rice & veggies.",
            image_url: "assets/foods/nonveg-grilled-chicken.jpg"
        },
        {
            tracking_code: "FS-1013",
            donor_name: "Royal Tandoor House",
            food_name: "Spiced Chicken Curry & Rice Trays",
            category: "Non-Vegetarian",
            quantity: "36 portions",
            location: "North Zone",
            storage_type: "Room Temperature",
            hours: 24,
            notes: "Halal-certified chicken curry trays paired with steamed rice.",
            image_url: CATEGORY_IMAGES["Non-Vegetarian"]
        },
        {
            tracking_code: "FS-1014",
            donor_name: "Harbor Bistro",
            food_name: "Roast Chicken & Herb Potato Boxes",
            category: "Non-Vegetarian",
            quantity: "24 meal boxes",
            location: "South Zone",
            storage_type: "Refrigerated",
            hours: 34,
            notes: "Balanced non-vegetarian meal packs stored chilled.",
            image_url: "assets/foods/nonveg-grilled-chicken.jpg"
        },
        {
            tracking_code: "FS-1015",
            donor_name: "Morning Crumb Bakery",
            food_name: "Artisan Croissants & Sourdough Crate",
            category: "Bakery",
            quantity: "42 pieces",
            location: "Central District",
            storage_type: "Room Temperature",
            hours: 40,
            notes: "Same-day butter croissants, seeded rolls & sourdough loaves.",
            image_url: "assets/foods/bakery-croissants.jpg"
        },
        {
            tracking_code: "FS-1016",
            donor_name: "Golden Oven Co.",
            food_name: "Multigrain Rolls & Loaf Assortment",
            category: "Bakery",
            quantity: "28 items",
            location: "East End",
            storage_type: "Room Temperature",
            hours: 44,
            notes: "Freshly baked whole-grain loaves and breakfast rolls.",
            image_url: CATEGORY_IMAGES.Bakery
        },
        {
            tracking_code: "FS-1017",
            donor_name: "Valley Orchard Co-op",
            food_name: "Farm Crate Fresh Fruits & Greens",
            category: "Fruits & Vegetables",
            quantity: "25 kg crate",
            location: "West Area",
            storage_type: "Room Temperature",
            hours: 48,
            notes: "Crisp apples, oranges, bananas, vine tomatoes, carrots & lettuce.",
            image_url: "assets/foods/fruits-veg-crate.jpg"
        },
        {
            tracking_code: "FS-1018",
            donor_name: "Sunny Acre Market",
            food_name: "Organic Salad Greens & Tomato Packs",
            category: "Fruits & Vegetables",
            quantity: "18 produce packs",
            location: "North Zone",
            storage_type: "Refrigerated",
            hours: 60,
            notes: "Washed leafy greens and fresh garden vegetables.",
            image_url: CATEGORY_IMAGES["Fruits & Vegetables"]
        },
        {
            tracking_code: "FS-1019",
            donor_name: "Community Pantry Hub",
            food_name: "Whole-Grain Rice & Lentil Kits",
            category: "Packaged Food",
            quantity: "45 family packs",
            location: "South Zone",
            storage_type: "Room Temperature",
            hours: 240,
            notes: "Factory-sealed dry rice, lentils & pantry staples.",
            image_url: CATEGORY_IMAGES["Packaged Food"]
        },
        {
            tracking_code: "FS-1020",
            donor_name: "Sunrise Grocery Partner",
            food_name: "Breakfast Oats & Cereal Boxes",
            category: "Packaged Food",
            quantity: "32 boxes",
            location: "East End",
            storage_type: "Room Temperature",
            hours: 240,
            notes: "Unopened sealed cartons of rolled oats, cereal & nutrition bars.",
            image_url: CATEGORY_IMAGES["Packaged Food"]
        }
    ];

    const existsStmt = db.prepare("SELECT id FROM donations WHERE tracking_code = ?");
    const insertStmt = db.prepare(`
        INSERT INTO donations (
            tracking_code, donor_id, donor_name, food_name, category,
            quantity, location, pickup_address, district, deadline,
            storage_type, notes, image_url, status
        )
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'available')
    `);

    for (const item of catalogItems) {
        if (existsStmt.get(item.tracking_code)) continue;
        const result = insertStmt.run(
            item.tracking_code,
            donorId,
            item.donor_name,
            item.food_name,
            item.category,
            item.quantity,
            item.location,
            item.location,
            item.location,
            futureDate(item.hours),
            item.storage_type,
            item.notes,
            item.image_url
        );
        addTrackingEvent(
            result.lastInsertRowid,
            "available",
            item.donor_name,
            "donor",
            `${item.food_name} (${item.quantity}) listed and ready for NGO requests.`
        );
    }

    // Keep seeded demo listings active across restarts if their sample deadlines passed
    const nowMs = Date.now();
    const demoHourMap = {
        "FS-1001": 10,
        "FS-1002": 14,
        "FS-1003": 22,
        "FS-1006": 12,
        "FS-1007": 16,
        "FS-1009": 18
    };
    catalogItems.forEach((c) => {
        if (!demoHourMap[c.tracking_code]) demoHourMap[c.tracking_code] = c.hours;
    });
    const updateDeadlineStmt = db.prepare("UPDATE donations SET deadline = ?, prepared_at = CASE WHEN prepared_at = '' THEN ? ELSE prepared_at END WHERE id = ?");
    const demoRows = db.prepare(`
        SELECT id, tracking_code, deadline, prepared_at, status
        FROM donations
        WHERE tracking_code LIKE 'FS-10%' AND status IN ('available', 'requested', 'assigned')
    `).all();
    const pastPrep = new Date(Date.now() - 90 * 60 * 1000).toISOString().slice(0, 16);
    for (const row of demoRows) {
        const ms = new Date(row.deadline).getTime();
        if (Number.isNaN(ms) || ms <= nowMs) {
            const hrs = demoHourMap[row.tracking_code] || 36;
            updateDeadlineStmt.run(futureDate(hrs), pastPrep, row.id);
        } else if (!row.prepared_at) {
            db.prepare("UPDATE donations SET prepared_at = ? WHERE id = ?").run(pastPrep, row.id);
        }
    }

    const reviewCount = db.prepare("SELECT COUNT(*) AS count FROM reviews").get().count;
    if (reviewCount === 0) {
        const insertReview = db.prepare("INSERT INTO reviews (name, role, rating, comment) VALUES (?, ?, ?, ?)");
        insertReview.run("Priya Sharma", "Restaurant Donor", 5, "Listing surplus banquet trays takes under two minutes, and QR pickup verification gives our kitchen full confidence.");
        insertReview.run("Rahul Mehta", "NGO Coordinator • Hope Foundation", 5, "AI matching connects us with nearby cooked meals before expiry so our evening shelter kitchen never runs short.");
        insertReview.run("Anita Kapoor", "Volunteer Driver", 5, "Clear pickup locations, preparation timestamps, and instant status updates make every delivery smooth.");
    }
}

seedDatabase();
ensureCatalogDonations();

function getPickupCode(trackingCode) {
    const hmac = crypto.createHmac("sha256", getCookieSecret())
        .update(String(trackingCode || ""))
        .digest("hex")
        .slice(0, 6)
        .toUpperCase();
    return `QR-${hmac}`;
}

module.exports = {
    db,
    FOOD_CATEGORIES,
    ALL_CATEGORIES,
    STORAGE_TYPES,
    CATEGORY_IMAGES,
    hashPassword,
    verifyPassword,
    getCookieSecret,
    getPickupCode,
    addTrackingEvent,
    addNotification
};
