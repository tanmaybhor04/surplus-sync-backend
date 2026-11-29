/**
 * SurplusSync Frontend Integration Script (Connected to AWS API Gateway / Local Backend)
 * 
 * Replace your current `app.js` with this file!
 * Notice: This completely removes the Supabase dependency and directly connects
 * to your Python AWS Lambda / API Gateway backend.
 */

// ==========================================
// 1. CONFIGURATION
// ==========================================
// When running locally: "http://localhost:5000"
// When deployed to AWS: "https://<your-api-id>.execute-api.<region>.amazonaws.com/Prod"
const API_BASE_URL = "http://localhost:5000"; 

// ==========================================
// 2. BACKEND API METHODS (Replaces Supabase)
// ==========================================

// Load donations from Backend
async function getDonations() {
    const response = await fetch(`${API_BASE_URL}/donations`);
    if (!response.ok) {
        const err = await response.json().catch(() => ({}));
        throw new Error(err.error || `Failed to fetch donations (${response.status})`);
    }
    return await response.json();
}

// Save a new donation to Backend
async function createDonation(donation) {
    const response = await fetch(`${API_BASE_URL}/donations`, {
        method: "POST",
        headers: {
            "Content-Type": "application/json"
        },
        body: jsonSafeStringify(donation)
    });

    if (!response.ok) {
        const err = await response.json().catch(() => ({}));
        throw new Error(err.error || `Failed to create donation (${response.status})`);
    }
    return await response.json();
}

// Claim a donation in Backend
async function claimDonation(id) {
    const response = await fetch(`${API_BASE_URL}/donations/${id}/claim`, {
        method: "POST",
        headers: {
            "Content-Type": "application/json"
        },
        body: JSON.stringify({ claimed_by: "Demo NGO" })
    });

    if (!response.ok) {
        const err = await response.json().catch(() => ({}));
        throw new Error(err.error || `Failed to claim donation (${response.status})`);
    }
    return await response.json();
}

// Safe helper for JSON serialization
function jsonSafeStringify(obj) {
    return JSON.stringify(obj);
}

// ==========================================
// 3. UI RENDERING LOGIC
// ==========================================

// Display donations on website
function renderDonations(donations) {
    const list = document.getElementById("donationList");
    if (!list) return;
    list.replaceChildren();

    const now = Date.now();

    const available = donations.filter(d =>
        d.status === "AVAILABLE" &&
        new Date(d.expiry_time).getTime() > now
    );

    available.forEach(d => {
        const card = document.createElement("div");
        card.className = "donation-card";

        const title = document.createElement("h3");
        title.textContent = d.food_name;

        const details = document.createElement("p");
        details.textContent = `${d.quantity} meals • ${d.location}`;

        const donor = document.createElement("p");
        donor.textContent = `Donor: ${d.donor_name}`;

        const deadline = document.createElement("p");
        deadline.textContent = `Pickup by: ${new Date(d.expiry_time).toLocaleString()}`;

        const button = document.createElement("button");
        button.textContent = "Claim Donation";

        button.addEventListener("click", async () => {
            try {
                button.disabled = true;
                button.textContent = "Claiming...";
                await claimDonation(d.donation_id);
                await refresh();
                alert("Donation claimed successfully!");
            } catch (error) {
                alert(error.message);
                button.disabled = false;
                button.textContent = "Claim Donation";
            }
        });

        card.append(title, details, donor, deadline, button);
        list.appendChild(card);
    });

    const completed = donations.filter(
        d => d.status === "DELIVERED"
    );

    const countElem = document.getElementById("donationsCount");
    if (countElem) countElem.textContent = donations.length;

    const mealsElem = document.getElementById("meals");
    if (mealsElem) {
        mealsElem.textContent = donations
            .filter(d => ["CLAIMED", "PICKED_UP", "DELIVERED"].includes(d.status))
            .reduce((sum, d) => sum + Number(d.quantity), 0);
    }

    const completedElem = document.getElementById("completed");
    if (completedElem) completedElem.textContent = completed.length;
}

// Refresh the website
async function refresh() {
    try {
        const donations = await getDonations();
        renderDonations(donations);
    } catch (error) {
        console.error(error);
        const msgElem = document.getElementById("message");
        if (msgElem) {
            msgElem.textContent = "Unable to load donations: " + error.message;
        }
    }
}

// Handle donation form
const formElem = document.getElementById("donationForm");
if (formElem) {
    formElem.addEventListener("submit", async function(event) {
        event.preventDefault();

        const expiryValue = document.getElementById("expiryTime").value;
        const expiryDate = new Date(expiryValue);

        if (!Number.isFinite(expiryDate.getTime()) || expiryDate.getTime() <= Date.now()) {
            alert("Please select a valid future expiry time.");
            return;
        }

        const donation = {
            donor_name: document.getElementById("donorName").value.trim(),
            food_name: document.getElementById("foodName").value.trim(),
            quantity: Number(document.getElementById("quantity").value),
            location: document.getElementById("location").value.trim(),
            expiry_time: expiryDate.toISOString()
        };

        if (!donation.donor_name ||
            !donation.food_name ||
            !donation.location ||
            !Number.isInteger(donation.quantity) ||
            donation.quantity <= 0) {
            alert("Please enter valid donation details.");
            return;
        }

        try {
            await createDonation(donation);

            const msgElem = document.getElementById("message");
            if (msgElem) msgElem.textContent = "Donation successfully saved!";

            this.reset();
            await refresh();

        } catch (error) {
            const msgElem = document.getElementById("message");
            if (msgElem) msgElem.textContent = "Error: " + error.message;
        }
    });
}

// Load donations when website opens
refresh();
