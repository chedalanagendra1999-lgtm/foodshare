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

    const session = await requireDashboardRole("donor");
    if (!session) return;

    const { user } = session;
    const form = document.getElementById("donorCreateForm");
    const historyBody = document.getElementById("donorHistoryBody");
    const filterTabs = document.getElementById("donorFilterTabs");

    const foodNameInput = document.getElementById("foodName");
    const categorySelect = document.getElementById("category");
    const servingsCountInput = document.getElementById("servingsCount");
    const servingsUnitSelect = document.getElementById("servingsUnit");
    const preparedAtInput = document.getElementById("preparedAt");
    const deadlineInput = document.getElementById("deadline");
    const pickupAddressInput = document.getElementById("pickupAddress");
    const districtInput = document.getElementById("district");
    const donorPhoneInput = document.getElementById("donorPhone");
    const allergensInput = document.getElementById("allergens");
    const notesInput = document.getElementById("notes");
    const notesCounter = document.getElementById("notesCounter");

    const imageInput = document.getElementById("foodImageInput");
    const imageDropzone = document.getElementById("imageDropzone");
    const uploadEmptyState = document.getElementById("uploadEmptyState");
    const imagePreviewBox = document.getElementById("imagePreviewBox");
    const imagePreviewImg = document.getElementById("foodImagePreview");
    const imageFileNameEl = document.getElementById("imageFileName");
    const imageFileSizeEl = document.getElementById("imageFileSize");
    const changeImageBtn = document.getElementById("changeImageBtn");
    const removeImageBtn = document.getElementById("removeImageBtn");

    const safetyBanner = document.getElementById("safetyBanner");
    const safetyBannerText = document.getElementById("safetyBannerText");
    const safetyHeaderBadge = document.getElementById("safetyHeaderBadge");
    const safetyHeaderText = document.getElementById("safetyHeaderText");
    const formErrorBox = document.getElementById("formErrorBox");
    const submitBtn = document.getElementById("submitDonationBtn");
    const resetBtn = document.getElementById("resetDonationFormBtn");

    const successBanner = document.getElementById("submissionSuccessBanner");
    const createdTrackingCodeEl = document.getElementById("createdTrackingCode");
    const createdSummaryTextEl = document.getElementById("createdSummaryText");
    const copyTrackingCodeBtn = document.getElementById("copyTrackingCodeBtn");
    const trackCreatedBtn = document.getElementById("trackCreatedBtn");

    let allDonations = [];
    let currentFilter = "all";
    let uploadedImageData = "";
    let lastCreatedCode = "";

    function toLocalInputValue(dateObj) {
        const dt = new Date(dateObj.getTime() - dateObj.getTimezoneOffset() * 60000);
        return dt.toISOString().slice(0, 16);
    }

    function applyDefaultFormState() {
        const now = new Date();
        const oneHourAgo = new Date(now.getTime() - 1 * 3600 * 1000);
        const fourHoursLater = new Date(now.getTime() + 4 * 3600 * 1000);

        if (preparedAtInput) {
            preparedAtInput.value = toLocalInputValue(oneHourAgo);
            preparedAtInput.max = toLocalInputValue(now);
        }
        if (deadlineInput) {
            deadlineInput.value = toLocalInputValue(fourHoursLater);
            deadlineInput.min = toLocalInputValue(now);
        }
        if (districtInput && user.district && !districtInput.value) {
            districtInput.value = user.district;
        }
        if (donorPhoneInput && user.phone && !donorPhoneInput.value) {
            donorPhoneInput.value = user.phone;
        }
        if (notesCounter) {
            notesCounter.textContent = `${(notesInput.value || "").length} / 500`;
        }
        syncStorageCardUI();
        syncAllergenChipUI();
        updateSafetyIndicator();
    }

    function getSelectedStorage() {
        const checked = form.querySelector('input[name="storageType"]:checked');
        return checked ? checked.value : "Room Temperature";
    }

    function syncStorageCardUI() {
        form.querySelectorAll(".storage-card").forEach((card) => {
            const radio = card.querySelector('input[type="radio"]');
            card.classList.toggle("active", Boolean(radio && radio.checked));
        });
    }

    function clearFieldErrors() {
        formErrorBox.hidden = true;
        formErrorBox.textContent = "";
        form.querySelectorAll(".field-error").forEach((el) => {
            el.textContent = "";
        });
        form.querySelectorAll(".is-invalid").forEach((el) => {
            el.classList.remove("is-invalid");
        });
    }

    function setFieldError(errorId, inputEl, message) {
        const errEl = document.getElementById(errorId);
        if (errEl) errEl.textContent = message;
        if (inputEl) inputEl.classList.add("is-invalid");
    }

    function evaluateFoodSafety() {
        const category = categorySelect.value;
        const storageType = getSelectedStorage();
        const preparedVal = preparedAtInput.value;
        const deadlineVal = deadlineInput.value;

        if (!preparedVal || !deadlineVal) {
            return { level: "warning", message: "Enter preparation time and collection deadline to verify food safety." };
        }

        const now = Date.now();
        const preparedMs = new Date(preparedVal).getTime();
        const deadlineMs = new Date(deadlineVal).getTime();

        if (Number.isNaN(preparedMs) || Number.isNaN(deadlineMs)) {
            return { level: "danger", message: "Invalid preparation or deadline date format." };
        }
        if (deadlineMs <= now) {
            return { level: "danger", message: "Expired food cannot be listed: collection deadline is in the past." };
        }
        if (preparedMs > now + 5 * 60 * 1000) {
            return { level: "danger", message: "Preparation date & time cannot be in the future." };
        }
        if (deadlineMs <= preparedMs) {
            return { level: "danger", message: "Safe collection deadline must be after the preparation time." };
        }

        const ageHours = (now - preparedMs) / 3600000;
        const windowHours = (deadlineMs - preparedMs) / 3600000;
        const remainingHours = (deadlineMs - now) / 3600000;
        const isCookedOrPerishable = ["Cooked Meals", "Vegetarian", "Non-Vegetarian", ""].includes(category);
        const isFreshOrBakery = ["Bakery", "Fruits & Vegetables"].includes(category);

        if (storageType === "Room Temperature") {
            if (isCookedOrPerishable) {
                if (ageHours > 4) {
                    return { level: "danger", message: "Safety block: cooked/perishable food kept at Room Temperature over 4 hours cannot be listed." };
                }
                if (windowHours > 6) {
                    return { level: "danger", message: "Safety block: Room Temperature cooked food must be collected within 6 hours of preparation." };
                }
            } else if (isFreshOrBakery && windowHours > 48) {
                return { level: "danger", message: "Safety block: Room Temperature bakery or produce must be collected within 48 hours." };
            } else if (windowHours > 720) {
                return { level: "danger", message: "Safety block: Room Temperature packaged food deadline cannot exceed 30 days." };
            }
        } else if (storageType === "Refrigerated") {
            if (isCookedOrPerishable && windowHours > 48) {
                return { level: "danger", message: "Safety block: Refrigerated cooked meals must be collected within 48 hours of preparation." };
            }
            if (isFreshOrBakery && windowHours > 72) {
                return { level: "danger", message: "Safety block: Refrigerated bakery or produce must be collected within 72 hours." };
            }
            if (windowHours > 1440) {
                return { level: "danger", message: "Safety block: Refrigerated packaged food deadline cannot exceed 60 days." };
            }
        } else if (storageType === "Frozen") {
            const maxFrozen = isCookedOrPerishable || isFreshOrBakery ? 720 : 4320;
            if (windowHours > maxFrozen) {
                return { level: "danger", message: "Safety block: Collection deadline exceeds safe frozen storage guidelines." };
            }
        }

        const hrsText = remainingHours < 1
            ? `${Math.max(1, Math.round(remainingHours * 60))} mins`
            : `${remainingHours.toFixed(1)} hrs`;

        if (remainingHours < 1.5) {
            return {
                level: "warning",
                message: `Urgent pickup window: ${hrsText} remaining under ${storageType} storage.`
            };
        }

        return {
            level: "safe",
            message: `Food Safety Verified: ${hrsText} safe collection window (${storageType}).`
        };
    }

    function updateSafetyIndicator() {
        const result = evaluateFoodSafety();
        safetyBanner.className = `safety-callout ${result.level}`;
        safetyBannerText.textContent = result.message;

        safetyHeaderBadge.className = `safety-badge ${result.level}`;
        const iconEl = safetyHeaderBadge.querySelector("span");
        if (result.level === "safe") {
            if (iconEl) iconEl.textContent = "✓";
            safetyHeaderText.textContent = "Food Safety Ready";
        } else if (result.level === "warning") {
            if (iconEl) iconEl.textContent = "!";
            safetyHeaderText.textContent = "Review Safety Window";
        } else {
            if (iconEl) iconEl.textContent = "✕";
            safetyHeaderText.textContent = "Safety Check Failed";
        }
    }

    function clearImageSelection() {
        uploadedImageData = "";
        imageInput.value = "";
        imagePreviewImg.src = "";
        imagePreviewBox.hidden = true;
        uploadEmptyState.hidden = false;
        const errEl = document.getElementById("err-foodImage");
        if (errEl) errEl.textContent = "";
    }

    function handleImageFile(file) {
        if (!file) return;
        const allowedTypes = ["image/png", "image/jpeg", "image/webp", "image/gif"];
        if (!allowedTypes.includes(file.type)) {
            setFieldError("err-foodImage", null, "Unsupported file type. Please choose a PNG, JPG, WEBP, or GIF image.");
            return;
        }
        if (file.size > 3 * 1024 * 1024) {
            setFieldError("err-foodImage", null, "Image must be 3 MB or smaller.");
            return;
        }

        const reader = new FileReader();
        reader.onload = () => {
            uploadedImageData = String(reader.result || "");
            imagePreviewImg.src = uploadedImageData;
            imageFileNameEl.textContent = file.name;
            imageFileSizeEl.textContent = `${Math.max(1, Math.round(file.size / 1024))} KB`;
            uploadEmptyState.hidden = true;
            imagePreviewBox.hidden = false;
            const errEl = document.getElementById("err-foodImage");
            if (errEl) errEl.textContent = "";
        };
        reader.readAsDataURL(file);
    }

    imageDropzone.addEventListener("click", (e) => {
        if (e.target.closest("#changeImageBtn") || e.target.closest("#removeImageBtn")) return;
        imageInput.click();
    });
    imageDropzone.addEventListener("keydown", (e) => {
        if (e.key === "Enter" || e.key === " ") {
            e.preventDefault();
            imageInput.click();
        }
    });
    changeImageBtn.addEventListener("click", (e) => {
        e.stopPropagation();
        imageInput.click();
    });
    removeImageBtn.addEventListener("click", (e) => {
        e.stopPropagation();
        clearImageSelection();
    });
    imageInput.addEventListener("change", () => {
        if (imageInput.files && imageInput.files[0]) {
            handleImageFile(imageInput.files[0]);
        }
    });
    ["dragenter", "dragover"].forEach((evt) => {
        imageDropzone.addEventListener(evt, (e) => {
            e.preventDefault();
            imageDropzone.classList.add("dragover");
        });
    });
    ["dragleave", "drop"].forEach((evt) => {
        imageDropzone.addEventListener(evt, (e) => {
            e.preventDefault();
            imageDropzone.classList.remove("dragover");
        });
    });
    imageDropzone.addEventListener("drop", (e) => {
        const file = e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0];
        if (file) handleImageFile(file);
    });

    function parseAllergensList() {
        return allergensInput.value
            .split(",")
            .map((s) => s.trim())
            .filter(Boolean);
    }

    function syncAllergenChipUI() {
        const current = parseAllergensList().map((a) => a.toLowerCase());
        document.querySelectorAll("#allergenChips .chip-btn").forEach((btn) => {
            const val = btn.dataset.allergen.toLowerCase();
            btn.classList.toggle("active", current.includes(val));
        });
    }

    document.querySelectorAll("#allergenChips .chip-btn").forEach((btn) => {
        btn.addEventListener("click", () => {
            const target = btn.dataset.allergen;
            if (target === "None") {
                allergensInput.value = "None";
                syncAllergenChipUI();
                return;
            }
            let items = parseAllergensList().filter((item) => item.toLowerCase() !== "none");
            const existsIdx = items.findIndex((item) => item.toLowerCase() === target.toLowerCase());
            if (existsIdx >= 0) {
                items.splice(existsIdx, 1);
            } else {
                items.push(target);
            }
            allergensInput.value = items.join(", ");
            syncAllergenChipUI();
        });
    });

    allergensInput.addEventListener("input", syncAllergenChipUI);
    notesInput.addEventListener("input", () => {
        notesCounter.textContent = `${notesInput.value.length} / 500`;
    });

    form.querySelectorAll('input[name="storageType"]').forEach((radio) => {
        radio.addEventListener("change", () => {
            syncStorageCardUI();
            updateSafetyIndicator();
        });
    });
    [categorySelect, preparedAtInput, deadlineInput].forEach((el) => {
        el.addEventListener("change", updateSafetyIndicator);
    });

    function validateForm() {
        clearFieldErrors();
        const errors = [];

        const foodName = foodNameInput.value.trim();
        if (foodName.length < 3) {
            setFieldError("err-foodName", foodNameInput, "Enter at least 3 characters for the food item name.");
            errors.push("Food Item Name");
        }

        const category = categorySelect.value;
        if (!category) {
            setFieldError("err-category", categorySelect, "Select a food category.");
            errors.push("Food Category");
        }

        const servingsCount = Number(servingsCountInput.value);
        if (!Number.isFinite(servingsCount) || servingsCount < 1 || servingsCount > 5000) {
            setFieldError("err-quantity", servingsCountInput, "Enter a valid number of servings (1 – 5000).");
            errors.push("Quantity / Number of Servings");
        }

        if (!preparedAtInput.value) {
            setFieldError("err-preparedAt", preparedAtInput, "Select food preparation date & time.");
            errors.push("Food Preparation Date & Time");
        }
        if (!deadlineInput.value) {
            setFieldError("err-deadline", deadlineInput, "Select a safe collection deadline.");
            errors.push("Safe Collection Deadline");
        }

        const safety = evaluateFoodSafety();
        if (safety.level === "danger") {
            setFieldError("err-deadline", deadlineInput, safety.message);
            errors.push(safety.message);
        }

        const pickupAddress = pickupAddressInput.value.trim();
        if (pickupAddress.length < 4) {
            setFieldError("err-pickupAddress", pickupAddressInput, "Enter a complete street or building pickup address.");
            errors.push("Pickup Address");
        }

        const district = districtInput.value.trim();
        if (district.length < 2) {
            setFieldError("err-district", districtInput, "Enter the pickup district or zone.");
            errors.push("District");
        }

        const donorPhone = donorPhoneInput.value.trim();
        const digits = donorPhone.replace(/\D/g, "");
        if (digits.length < 7 || digits.length > 15) {
            setFieldError("err-donorPhone", donorPhoneInput, "Enter a valid contact phone number (7–15 digits).");
            errors.push("Donor Contact Number");
        }

        const allergens = allergensInput.value.trim();
        if (!allergens) {
            setFieldError("err-allergens", allergensInput, "Specify allergens or click 'None (Allergen-Free)'.");
            errors.push("Allergens Information");
        }

        if (errors.length) {
            formErrorBox.hidden = false;
            formErrorBox.textContent = safety.level === "danger"
                ? safety.message
                : `Please review the highlighted fields before submitting (${errors.length} issue${errors.length > 1 ? "s" : ""}).`;
            return null;
        }

        return {
            detailed: true,
            donorName: user.name,
            foodName,
            category,
            quantity: `${Math.round(servingsCount)} ${servingsUnitSelect.value}`,
            preparedAt: preparedAtInput.value,
            deadline: deadlineInput.value,
            storageType: getSelectedStorage(),
            pickupAddress,
            district,
            location: pickupAddress.toLowerCase().includes(district.toLowerCase())
                ? pickupAddress
                : `${pickupAddress}, ${district}`,
            donorPhone,
            allergens,
            notes: notesInput.value.trim(),
            imageData: uploadedImageData || ""
        };
    }

    function renderStats() {
        document.getElementById("kpiTotal").textContent = allDonations.length;
        document.getElementById("kpiActive").textContent = allDonations.filter((d) =>
            ["available", "requested", "assigned", "picked_up"].includes(d.status)
        ).length;
        document.getElementById("kpiDelivered").textContent = allDonations.filter((d) => d.status === "delivered").length;
        document.getElementById("kpiCancelled").textContent = allDonations.filter((d) => d.status === "cancelled").length;
    }

    function renderTable() {
        const list = currentFilter === "all"
            ? allDonations
            : allDonations.filter((d) => d.status === currentFilter);

        if (!list.length) {
            historyBody.innerHTML = `<tr><td colspan="6" class="muted-text">No donations match this filter yet.</td></tr>`;
            return;
        }

        historyBody.innerHTML = list.map((d) => {
            const canCancel = ["available", "requested"].includes(d.status);
            const partnerInfo = [
                d.ngo_name ? `NGO: ${escapeHtml(d.ngo_name)}` : "",
                d.volunteer_name ? `Vol: ${escapeHtml(d.volunteer_name)}` : ""
            ].filter(Boolean).join("<br>") || "<span class='muted-text'>Awaiting match</span>";

            const pills = [
                `<span class="meta-chip green">${escapeHtml(d.category)}</span>`,
                d.storage_type ? `<span class="meta-chip">${escapeHtml(d.storage_type)}</span>` : "",
                d.allergens ? `<span class="meta-chip orange">Allergens: ${escapeHtml(d.allergens)}</span>` : ""
            ].filter(Boolean).join("");

            return `
                <tr>
                    <td><strong>${escapeHtml(d.tracking_code)}</strong></td>
                    <td>
                        <div class="food-cell">
                            ${d.image_url ? `<img class="food-thumb" src="${escapeHtml(d.image_url)}" alt="${escapeHtml(d.food_name)}">` : ""}
                            <div>
                                <strong>${escapeHtml(d.food_name)}</strong>
                                <div class="muted-text">${escapeHtml(d.quantity)} • By ${formatDate(d.deadline)}</div>
                                <div class="meta-pills">${pills}</div>
                            </div>
                        </div>
                    </td>
                    <td>
                        <div>${escapeHtml(d.location)}</div>
                        ${d.donor_phone ? `<div class="muted-text">${escapeHtml(d.donor_phone)}</div>` : ""}
                    </td>
                    <td>${partnerInfo}</td>
                    <td>${statusBadge(d.status)}</td>
                    <td>
                        <div class="action-row">
                            <button type="button" class="btn-ghost track-btn" data-code="${escapeHtml(d.tracking_code)}">Track</button>
                            ${canCancel ? `<button type="button" class="btn-danger-soft cancel-btn" data-id="${d.id}">Cancel</button>` : ""}
                        </div>
                    </td>
                </tr>
            `;
        }).join("");

        historyBody.querySelectorAll(".track-btn").forEach((btn) => {
            btn.addEventListener("click", () => openTrackingModal(btn.dataset.code));
        });

        historyBody.querySelectorAll(".cancel-btn").forEach((btn) => {
            btn.addEventListener("click", async () => {
                try {
                    await apiFetch(`/api/donations/${btn.dataset.id}/cancel`, { method: "PATCH" });
                    showToast("Donation listing cancelled.");
                    await loadHistory();
                } catch (err) {
                    showToast(err.message);
                }
            });
        });
    }

    async function loadHistory() {
        const query = user.role === "admin" ? "/api/donations" : "/api/donations?mine=1";
        const data = await apiFetch(query);
        allDonations = data.donations || [];
        renderStats();
        renderTable();
    }

    filterTabs.querySelectorAll(".tab-btn").forEach((tab) => {
        tab.addEventListener("click", () => {
            filterTabs.querySelector(".active").classList.remove("active");
            tab.classList.add("active");
            currentFilter = tab.dataset.status;
            renderTable();
        });
    });

    resetBtn.addEventListener("click", () => {
        form.reset();
        clearFieldErrors();
        clearImageSelection();
        applyDefaultFormState();
    });

    copyTrackingCodeBtn.addEventListener("click", async () => {
        if (!lastCreatedCode) return;
        try {
            await navigator.clipboard.writeText(lastCreatedCode);
            showToast(`Copied ${lastCreatedCode} to clipboard.`);
        } catch {
            showToast(`Donation ID: ${lastCreatedCode}`);
        }
    });

    trackCreatedBtn.addEventListener("click", () => {
        if (lastCreatedCode) openTrackingModal(lastCreatedCode);
    });

    form.addEventListener("submit", async (e) => {
        e.preventDefault();
        const payload = validateForm();
        if (!payload) {
            showToast("Please fix the highlighted fields.");
            return;
        }

        submitBtn.disabled = true;
        submitBtn.textContent = "Submitting...";
        try {
            const { donation } = await apiFetch("/api/donations", {
                method: "POST",
                body: payload
            });

            lastCreatedCode = donation.tracking_code;
            createdTrackingCodeEl.textContent = donation.tracking_code;
            createdSummaryTextEl.textContent = `${donation.food_name} (${donation.quantity}, ${donation.storage_type}) is now live for verified NGOs.`;
            successBanner.hidden = false;

            form.reset();
            clearFieldErrors();
            clearImageSelection();
            applyDefaultFormState();

            showToast(`Donation listed! Unique ID: ${donation.tracking_code}`);
            await loadHistory();
        } catch (err) {
            formErrorBox.hidden = false;
            formErrorBox.textContent = err.message;
            showToast(err.message);
        } finally {
            submitBtn.disabled = false;
            submitBtn.innerHTML = "Submit Food Donation <span>→</span>";
        }
    });

    applyDefaultFormState();
    await loadHistory();
})();
