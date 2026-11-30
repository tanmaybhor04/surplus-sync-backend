"""
SurplusSync Full-Stack Local Server (Backend APIs + Modern Frontend)
Zero dependencies required (Pure Python 3 standard library).
"""

import http.server
import json
import mimetypes
import os
import socketserver
import uuid
from datetime import datetime
from urllib.parse import urlparse

PORT = 5000
BASE_DIR = os.path.dirname(os.path.abspath(__file__))
DB_FILE = os.path.join(BASE_DIR, "local_donations_db.json")


def load_donations():
    if os.path.exists(DB_FILE):
        try:
            with open(DB_FILE, "r", encoding="utf-8") as f:
                return json.load(f)
        except Exception:
            return []
    return []


def save_donations(donations):
    with open(DB_FILE, "w", encoding="utf-8") as f:
        json.dump(donations, f, indent=2)


class SurplusSyncHandler(http.server.BaseHTTPRequestHandler):
    def _send_cors_headers(self):
        self.send_header("Access-Control-Allow-Origin", "*")
        self.send_header("Access-Control-Allow-Methods", "GET, POST, PATCH, PUT, DELETE, OPTIONS")
        self.send_header("Access-Control-Allow-Headers", "Content-Type, Authorization, X-Requested-With")

    def _send_json(self, status_code, data):
        body = json.dumps(data).encode("utf-8")
        self.send_response(status_code)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(body)))
        self._send_cors_headers()
        self.end_headers()
        self.wfile.write(body)

    def _serve_file(self, rel_path, default_content_type="text/plain"):
        filepath = os.path.join(BASE_DIR, rel_path)
        if not os.path.exists(filepath) or not os.path.isfile(filepath):
            self._send_json(404, {"error": f"File {rel_path} not found"})
            return

        content_type, _ = mimetypes.guess_type(filepath)
        if not content_type:
            content_type = default_content_type

        try:
            with open(filepath, "rb") as f:
                content = f.read()
            self.send_response(200)
            self.send_header("Content-Type", content_type)
            self.send_header("Content-Length", str(len(content)))
            self._send_cors_headers()
            self.end_headers()
            self.wfile.write(content)
        except Exception as e:
            self._send_json(500, {"error": str(e)})

    def do_OPTIONS(self):
        self.send_response(200)
        self._send_cors_headers()
        self.end_headers()

    def do_GET(self):
        parsed = urlparse(self.path)
        path = parsed.path.rstrip("/")
        segments = [s for s in path.split("/") if s]

        # 1. Frontend Web App Static File Serving
        if not segments or path == "" or path == "/":
            self._serve_file("index.html", "text/html")
            return

        if len(segments) == 1 and segments[0] in ["index.html", "style.css", "app.js", "favicon.ico"]:
            self._serve_file(segments[0])
            return

        # 2. Health Endpoint
        if segments[0] == "health":
            self._send_json(200, {"status": "healthy", "service": "SurplusSync Local Backend"})
            return

        # 3. Donations Endpoints
        if segments[0] == "donations":
            donations = load_donations()
            if len(segments) == 1:
                # Return all sorted by expiry ascending
                donations.sort(key=lambda x: x.get("expiry_time", ""))
                self._send_json(200, donations)
                return
            elif len(segments) == 2:
                donation_id = segments[1]
                found = next((d for d in donations if d.get("donation_id") == donation_id), None)
                if found:
                    self._send_json(200, found)
                else:
                    self._send_json(404, {"error": "Donation not found"})
                return

        # 4. Metrics Endpoint
        if segments[0] == "metrics":
            donations = load_donations()
            completed = [d for d in donations if d.get("status") == "DELIVERED"]
            meals = sum(
                int(d.get("quantity", 0))
                for d in donations
                if d.get("status") in ["CLAIMED", "PICKED_UP", "DELIVERED"]
            )
            self._send_json(200, {
                "total_donations": len(donations),
                "meals_rescued": meals,
                "completed_donations": len(completed),
            })
            return

        self._send_json(404, {"error": "Not Found"})

    def do_POST(self):
        parsed = urlparse(self.path)
        path = parsed.path.rstrip("/")
        segments = [s for s in path.split("/") if s]

        content_length = int(self.headers.get("Content-Length", 0))
        body = {}
        if content_length > 0:
            try:
                body = json.loads(self.rfile.read(content_length).decode("utf-8"))
            except Exception:
                body = {}

        if segments and segments[0] == "donations":
            if len(segments) == 1:
                # Create donation
                donor_name = body.get("donor_name", "").strip()
                food_name = body.get("food_name", "").strip()
                category = body.get("category", "Cooked Meals").strip()
                location = body.get("location", "").strip()
                quantity = body.get("quantity")
                expiry_time = body.get("expiry_time", "").strip()

                if not donor_name or not food_name or not location or not expiry_time:
                    self._send_json(400, {"error": "Missing required fields"})
                    return

                try:
                    quantity = int(quantity)
                    if quantity <= 0:
                        raise ValueError()
                except (TypeError, ValueError):
                    self._send_json(400, {"error": "Quantity must be a positive integer"})
                    return

                new_donation = {
                    "donation_id": str(uuid.uuid4()),
                    "donor_name": donor_name,
                    "food_name": food_name,
                    "category": category,
                    "quantity": quantity,
                    "location": location,
                    "expiry_time": expiry_time,
                    "status": "AVAILABLE",
                    "claimed_by": None,
                    "created_at": datetime.utcnow().isoformat() + "Z",
                }

                donations = load_donations()
                donations.append(new_donation)
                save_donations(donations)

                self._send_json(201, new_donation)
                return

            elif len(segments) == 3 and segments[2] == "claim":
                # Claim donation
                donation_id = segments[1]
                donations = load_donations()
                found = next((d for d in donations if d.get("donation_id") == donation_id), None)

                if not found:
                    self._send_json(404, {"error": "Donation not found"})
                    return

                if found.get("status") != "AVAILABLE":
                    self._send_json(409, {"error": "Donation is no longer available or already claimed."})
                    return

                found["status"] = "CLAIMED"
                found["claimed_by"] = body.get("claimed_by", "Demo NGO")
                found["claimed_at"] = datetime.utcnow().isoformat() + "Z"
                save_donations(donations)

                self._send_json(200, found)
                return

        self._send_json(404, {"error": "Not Found"})

    def do_PATCH(self):
        self.do_POST()

    def do_PUT(self):
        self.do_POST()


def run():
    # Pre-populate sample donations if empty
    if not os.path.exists(DB_FILE) or len(load_donations()) == 0:
        samples = [
            {
                "donation_id": "demo-1",
                "donor_name": "Sunrise Bakery",
                "food_name": "Fresh Bread & Bagels",
                "category": "Bakery",
                "quantity": 25,
                "location": "Downtown Community Center",
                "expiry_time": "2026-12-05T18:00:00.000Z",
                "status": "AVAILABLE",
                "claimed_by": None,
                "created_at": "2026-11-29T10:00:00.000Z",
            },
            {
                "donation_id": "demo-2",
                "donor_name": "Campus Dining Hall",
                "food_name": "Cooked Rice & Lentil Curry",
                "category": "Cooked Meals",
                "quantity": 50,
                "location": "North Campus Gate 3",
                "expiry_time": "2026-12-03T22:00:00.000Z",
                "status": "AVAILABLE",
                "claimed_by": None,
                "created_at": "2026-11-29T11:00:00.000Z",
            },
            {
                "donation_id": "demo-3",
                "donor_name": "Green Valley Farm",
                "food_name": "Organic Tomatoes & Greens",
                "category": "Produce",
                "quantity": 40,
                "location": "East Market Pavilion",
                "expiry_time": "2026-12-06T15:00:00.000Z",
                "status": "AVAILABLE",
                "claimed_by": None,
                "created_at": "2026-11-29T12:00:00.000Z",
            }
        ]
        save_donations(samples)

    print("=" * 60)
    print(f"🚀 SurplusSync Web App & Backend running on http://localhost:{PORT}")
    print("=" * 60)
    print("👉 Open http://localhost:5000 in your browser to view the modern website!")
    print("   APIs ready:")
    print("   - GET    /donations")
    print("   - POST   /donations")
    print("   - POST   /donations/<id>/claim")
    print("   - GET    /metrics")
    print("=" * 60)

    with socketserver.TCPServer(("", PORT), SurplusSyncHandler) as httpd:
        httpd.serve_forever()


if __name__ == "__main__":
    run()
