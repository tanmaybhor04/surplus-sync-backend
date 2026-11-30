/**
 * SurplusSync — Modern Connected Frontend Script
 * Connected to Python / AWS Lambda & DynamoDB REST Backend
 */

// =========================================================================
// 1. CONFIGURATION
// =========================================================================
// Automatically selects current origin if running on local_server.py (port 5000),
// or defaults to http://localhost:5000 for local dev.
// When deployed to AWS production, replace this with your AWS API Gateway URL.
const AWS_API_GATEWAY_URL = ""; // e.g. "https://xxxxxx.execute-api.us-east-1.amazonaws.com/Prod"

const API_BASE_URL = AWS_API_GATEWAY_URL
    ? AWS_API_GATEWAY_URL.replace(/\/$/, "")
    : (window.location.port === "5000" ? "" : "http://localhost:5000");

// State
let allDonations = [];
let currentCategory = "all";
let currentSearch = "";
let pendingClaimDonationId = null;

// =========================================================================
// 2. TOAST NOTIFICATIONS
// =========================================================================
function showToast(message, type = "success") {
    const container = document.getElementById("toastContainer");
    if (!container) return;

    const toast = document.createElement("div");
    toast.className = `toast toast-${type}`;
    
    const icon = type === "error" ? "❌" : (type === "warning" ? "⚠️" : "✅");
    toast.innerHTML = `<span>${icon}</span> <span>${message}</span>`;

    container.appendChild(toast);

    setTimeout(() => {
        toast.style.opacity = "0";
        toast.style.transform = "translateY(-10px)";
        setTimeout(() => toast.remove(), 300);
    }, 3500);
}

// =========================================================================
// 3. BACKEND API METHODS
// =========================================================================
async function checkBackendHealth() {
    const pill = document.getElementById("backendStatusPill");
    const text = document.getElementById("backendStatusText");

    try {
        const res = await fetch(`${API_BASE_URL}/health`, { method: "GET" });
        if (res.ok) {
            pill.className = "status-pill status-online";
            text.textContent = "Backend Online";
            return true;
        }
        throw new Error();
    } catch {
        // Fallback check against /donations
        try {
            const res = await fetch(`${API_BASE_URL}/donations`);
            if (res.ok) {
                pill.className = "status-pill status-online";
                text.textContent = "Backend Online";
                return true;
            }
        } catch (_) {}

        pill.className = "status-pill status-offline";
        text.textContent = "Backend Offline";
        return false;
    }
}

async function fetchDonations() {
    const res = await fetch(`${API_BASE_URL}/donations`);
    if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err.error || `Failed to fetch (${res.status})`);
    }
    return await res.json();
}

async function createDonationApi(donation) {
    const res = await fetch(`${API_BASE_URL}/donations`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(donation)
    });
    if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err.error || "Failed to create donation");
    }
    return await res.json();
}

async function claimDonationApi(donationId, claimedBy) {
    const res = await fetch(`${API_BASE_URL}/donations/${donationId}/claim`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ claimed_by: claimedBy || "Demo Food Bank" })
    });
    if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err.error || "Failed to claim donation");
    }
    return await res.json();
}

async function fetchMetrics() {
    try {
        const res = await fetch(`${API_BASE_URL}/metrics`);
        if (res.ok) return await res.json();
    } catch (_) {}
    return null;
}

// =========================================================================
// 4. RENDERING & UI UPDATES
// =========================================================================
function formatTimeRemaining(expiryIso) {
    const diffMs = new Date(expiryIso).getTime() - Date.now();
    if (diffMs <= 0) return { text: "Expired", urgent: true };

    const hours = Math.floor(diffMs / (1000 * 60 * 60));
    const mins = Math.floor((diffMs % (1000 * 60 * 60)) / (1000 * 60));

    if (hours > 24) {
        const days = Math.floor(hours / 24);
        return { text: `${days}d ${hours % 24}h left`, urgent: false };
    }
    if (hours > 0) {
        return { text: `${hours}h ${mins}m left`, urgent: hours < 4 };
    }
    return { text: `${mins}m left`, urgent: true };
}

function renderDonationCard(d) {
    const countdown = formatTimeRemaining(d.expiry_time);
    const category = d.category || "Cooked Meals";

    return `
        <div class="card" id="card-${d.donation_id}">
            <div class="card-top">
                <div class="card-badges">
                    <span class="badge badge-available">Available</span>
                    <span class="badge badge-category">${category}</span>
                </div>
                <h3 class="card-title">${escapeHtml(d.food_name)}</h3>
                
                <div class="card-meta-list">
                    <div class="card-meta-item">
                        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 2v20M17 5H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6"/></svg>
                        <strong>${d.quantity} portions / meals</strong>
                    </div>
                    <div class="card-meta-item">
                        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0 1 18 0z"></path><circle cx="12" cy="10" r="3"></circle></svg>
                        <span>${escapeHtml(d.location)}</span>
                    </div>
                    <div class="card-meta-item">
                        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"></path><circle cx="12" cy="7" r="4"></circle></svg>
                        <span>Donor: <strong>${escapeHtml(d.donor_name)}</strong></span>
                    </div>
                </div>

                <div class="countdown-badge ${countdown.urgent ? 'countdown-urgent' : 'countdown-normal'}">
                    ⏱️ ${countdown.text} (Expires: ${new Date(d.expiry_time).toLocaleTimeString([], {hour: '2-digit', minute:'2-digit'})})
                </div>
            </div>

            <div class="card-footer">
                <button class="btn btn-primary btn-sm btn-block" onclick="openClaimModal('${d.donation_id}', '${escapeJs(d.food_name)}', '${d.quantity}', '${escapeJs(d.donor_name)}')">
                    <span>Claim Donation</span>
                </button>
            </div>
        </div>
    `;
}

function renderClaimedCard(d) {
    return `
        <div class="card">
            <div class="card-top">
                <div class="card-badges">
                    <span class="badge badge-claimed">Rescued / Claimed</span>
                    <span class="badge badge-category">${d.category || 'Surplus'}</span>
                </div>
                <h3 class="card-title">${escapeHtml(d.food_name)}</h3>

                <div class="card-meta-list">
                    <div class="card-meta-item">
                        <strong>${d.quantity} meals rescued</strong>
                    </div>
                    <div class="card-meta-item">
                        <span>Pickup: ${escapeHtml(d.location)}</span>
                    </div>
                    <div class="card-meta-item">
                        <span>Donor: ${escapeHtml(d.donor_name)}</span>
                    </div>
                </div>
            </div>

            <div class="card-footer">
                <div class="card-claimed-info">
                    🤝 Claimed by: <strong>${escapeHtml(d.claimed_by || 'NGO Volunteer')}</strong>
                </div>
            </div>
        </div>
    `;
}

function renderUI() {
    const grid = document.getElementById("donationsGrid");
    const emptyState = document.getElementById("emptyState");
    const claimsGrid = document.getElementById("claimsGrid");
    const claimsEmpty = document.getElementById("claimsEmptyState");

    const now = Date.now();

    // 1. Filter Available donations
    const available = allDonations.filter(d => {
        if (d.status !== "AVAILABLE") return false;
        if (new Date(d.expiry_time).getTime() <= now) return false;

        // Category filter
        if (currentCategory !== "all" && d.category && !d.category.toLowerCase().includes(currentCategory.toLowerCase())) {
            return false;
        }

        // Search filter
        if (currentSearch) {
            const query = currentSearch.toLowerCase();
            const text = `${d.food_name} ${d.location} ${d.donor_name}`.toLowerCase();
            if (!text.includes(query)) return false;
        }

        return true;
    });

    // 2. Render Available grid
    if (grid) {
        if (available.length === 0) {
            grid.innerHTML = "";
            emptyState.classList.remove("hidden");
        } else {
            emptyState.classList.add("hidden");
            grid.innerHTML = available.map(renderDonationCard).join("");
        }
    }

    // 3. Render Claims grid
    const claimed = allDonations.filter(d => ["CLAIMED", "PICKED_UP", "DELIVERED"].includes(d.status));
    if (claimsGrid) {
        if (claimed.length === 0) {
            claimsGrid.innerHTML = "";
            claimsEmpty.classList.remove("hidden");
        } else {
            claimsEmpty.classList.add("hidden");
            claimsGrid.innerHTML = claimed.map(renderClaimedCard).join("");
        }
    }

    // 4. Update Header Metrics
    const mealsRescued = claimed.reduce((sum, d) => sum + Number(d.quantity || 0), 0);
    const co2SavedKg = Math.round(mealsRescued * 2.5); // Approx 2.5kg CO2 per kg food saved

    document.getElementById("metricMealsRescued").textContent = mealsRescued.toLocaleString();
    document.getElementById("metricActiveDonations").textContent = available.length;
    document.getElementById("metricCo2Saved").textContent = `${co2SavedKg.toLocaleString()} kg`;
    document.getElementById("metricCompletedRescues").textContent = claimed.length;

    // 5. Update Impact Tab
    document.getElementById("impactMeals").textContent = mealsRescued.toLocaleString();
    document.getElementById("impactWasteKg").textContent = `${Math.round(mealsRescued * 0.45).toLocaleString()} kg`;
    document.getElementById("impactCo2").textContent = `${co2SavedKg.toLocaleString()} kg`;
    document.getElementById("impactValue").textContent = `₹${(mealsRescued * 50).toLocaleString()}`;
}

async function refreshAll() {
    try {
        await checkBackendHealth();
        allDonations = await fetchDonations();
        renderUI();
    } catch (err) {
        console.error("Refresh error:", err);
        showToast("Could not connect to backend server: " + err.message, "error");
    }
}

// =========================================================================
// 5. MODAL WORKFLOW (CLAIMING)
// =========================================================================
function openClaimModal(donationId, foodName, quantity, donor) {
    pendingClaimDonationId = donationId;
    document.getElementById("modalFoodTitle").textContent = `Claim ${foodName}`;
    document.getElementById("modalFoodDetails").textContent =
        `You are requesting ${quantity} portions from ${donor}.`;
    
    document.getElementById("claimModal").classList.remove("hidden");
}

function closeClaimModal() {
    pendingClaimDonationId = null;
    document.getElementById("claimModal").classList.add("hidden");
}

document.getElementById("btnConfirmClaim").addEventListener("click", async function() {
    if (!pendingClaimDonationId) return;

    const select = document.getElementById("claimingNgoName");
    const custom = document.getElementById("customNgoInput");
    const ngoName = select.value === "Other Verified NGO" && custom.value.trim()
        ? custom.value.trim()
        : select.value;

    const btn = this;
    btn.disabled = true;
    btn.textContent = "Processing...";

    try {
        await claimDonationApi(pendingClaimDonationId, ngoName);
        showToast(`Successfully claimed! ${ngoName} registered for pickup.`);
        closeClaimModal();
        await refreshAll();
    } catch (err) {
        showToast(err.message, "error");
    } finally {
        btn.disabled = false;
        btn.textContent = "Confirm & Claim";
    }
});

// =========================================================================
// 6. FORM SUBMISSION (DONATING)
// =========================================================================
document.getElementById("donationForm").addEventListener("submit", async function(e) {
    e.preventDefault();

    const expiryVal = document.getElementById("expiryTime").value;
    const expiryDate = new Date(expiryVal);

    if (!Number.isFinite(expiryDate.getTime()) || expiryDate.getTime() <= Date.now()) {
        showToast("Please choose a future expiry time.", "warning");
        return;
    }

    const donation = {
        donor_name: document.getElementById("donorName").value.trim(),
        food_name: document.getElementById("foodName").value.trim(),
        category: document.getElementById("foodCategory").value,
        quantity: Number(document.getElementById("quantity").value),
        location: document.getElementById("location").value.trim(),
        expiry_time: expiryDate.toISOString(),
    };

    const submitBtn = document.getElementById("btnSubmitDonation");
    submitBtn.disabled = true;

    try {
        await createDonationApi(donation);
        showToast("Surplus food donation successfully published!");
        this.reset();
        setDefaultExpiry();
        await refreshAll();
        switchTab("tab-explore");
    } catch (err) {
        showToast("Failed to save donation: " + err.message, "error");
    } finally {
        submitBtn.disabled = false;
    }
});

// Default expiry helper: set to 4 hours from now
function setDefaultExpiry() {
    const now = new Date();
    now.setHours(now.getHours() + 4);
    now.setMinutes(0);
    const isoLocal = new Date(now.getTime() - now.getTimezoneOffset() * 60000)
        .toISOString()
        .slice(0, 16);
    const field = document.getElementById("expiryTime");
    if (field) field.value = isoLocal;
}

// =========================================================================
// 7. TAB NAVIGATION & FILTERS
// =========================================================================
function switchTab(tabId) {
    document.querySelectorAll(".nav-btn").forEach(btn => {
        btn.classList.toggle("active", btn.dataset.tab === tabId);
    });

    document.querySelectorAll(".tab-pane").forEach(pane => {
        pane.classList.toggle("active", pane.id === tabId);
    });
}

document.querySelectorAll(".nav-btn").forEach(btn => {
    btn.addEventListener("click", () => switchTab(btn.dataset.tab));
});

// Filter chips
document.querySelectorAll(".chip").forEach(chip => {
    chip.addEventListener("click", function() {
        document.querySelectorAll(".chip").forEach(c => c.classList.remove("active"));
        this.classList.add("active");
        currentCategory = this.dataset.category;
        renderUI();
    });
});

// Search input debounce
document.getElementById("searchInput").addEventListener("input", function(e) {
    currentSearch = e.target.value.trim();
    renderUI();
});

document.getElementById("btnRefreshDonations").addEventListener("click", refreshAll);

// Handle Custom NGO dropdown
document.getElementById("claimingNgoName").addEventListener("change", function() {
    const customGroup = document.getElementById("customNgoGroup");
    customGroup.style.display = this.value === "Other Verified NGO" ? "block" : "none";
});

// Security helpers
function escapeHtml(str) {
    if (!str) return "";
    return String(str).replace(/[&<>"']/g, s => ({
        "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
    })[s]);
}

function escapeJs(str) {
    if (!str) return "";
    return String(str).replace(/'/g, "\\'").replace(/"/g, '\\"');
}

// =========================================================================
// 8. INITIALIZE
// =========================================================================
setDefaultExpiry();
refreshAll();
// Refresh automatically every 30 seconds
setInterval(refreshAll, 30000);
