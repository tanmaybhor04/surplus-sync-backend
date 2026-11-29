# SurplusSync Backend (AWS Lambda + Amazon DynamoDB + API Gateway)

This repository contains the backend for **SurplusSync: Smart Food Rescue Network** designed for Person 3 & the Hackathon team.

---

## 📁 Project Structure

```text
surplus-sync-backend/
├── lambda_function.py         # Production AWS Lambda handler (DynamoDB + SNS + CORS)
├── local_server.py            # Local zero-dependency Python REST server for instant testing
├── template.yaml              # AWS SAM / CloudFormation Infrastructure-as-Code
├── requirements.txt           # Python dependencies (boto3)
├── frontend_integration/
│   └── app_api_connected.js   # Ready-to-use updated app.js for the frontend
└── README.md                  # Complete deployment & connection guide
```

---

## ⚡ 1. Quick Start: Test Locally in 10 Seconds

You can test the entire backend locally without needing an active AWS account:

```bash
python local_server.py
```

- Server runs at: `http://localhost:5000`
- Seeded with sample food donations.
- All endpoints (`GET /donations`, `POST /donations`, `POST /donations/<id>/claim`, `GET /metrics`) are ready and CORS-enabled.

---

## 🚀 2. Deploy to AWS

### Option A: Using AWS SAM CLI (Recommended & Automated)

If you have the AWS CLI and SAM CLI installed:

```bash
cd surplus-sync-backend
sam build
sam deploy --guided
```

SAM will automatically:
1. Create the DynamoDB table `SurplusSyncDonations`
2. Create the SNS topic `SurplusSync-Donation-Alerts`
3. Deploy the Python 3.11 Lambda function with required IAM policies
4. Create the API Gateway with CORS enabled
5. Output your live **`ApiUrl`** (e.g. `https://xxxxxx.execute-api.us-east-1.amazonaws.com/Prod`)

---

### Option B: Using AWS Management Console (Manual Step-by-Step)

#### Step 1: Create DynamoDB Table
1. Go to **AWS Console > DynamoDB > Create Table**.
2. **Table name:** `SurplusSyncDonations`
3. **Partition key (Primary Key):** `donation_id` (Type: `String`)
4. Table settings: **On-demand** (Free Tier eligible).
5. Click **Create table**.

#### Step 2: Create Lambda Function
1. Go to **AWS Console > Lambda > Create function**.
2. **Function name:** `SurplusSyncFunction`
3. **Runtime:** `Python 3.11` (or 3.10/3.12).
4. Click **Create function**.
5. Copy the code from `lambda_function.py` and paste it into the code editor (`lambda_function.py`).
6. Click **Deploy**.
7. Go to **Configuration > Permissions** > Click the Role name under Execution role.
8. Attach policy: `AmazonDynamoDBFullAccess` (and optionally `AmazonSNSFullAccess`).
9. Under **Configuration > Environment variables**, add:
   - `DYNAMODB_TABLE`: `SurplusSyncDonations`

#### Step 3: Create API Gateway
1. Go to **AWS Console > API Gateway > Create API**.
2. Choose **HTTP API** (fastest & easiest) or **REST API** > Click **Build**.
3. Under Integrations, choose **Lambda** and select `SurplusSyncFunction`.
4. API Name: `SurplusSyncAPI`.
5. Configure Routes:
   - `ANY /{proxy+}` -> `SurplusSyncFunction`
   - Or configure:
     - `GET /donations`
     - `POST /donations`
     - `ANY /donations/{id}/claim`
     - `GET /metrics`
6. Under **CORS**, enable:
   - Access-Control-Allow-Origin: `*`
   - Access-Control-Allow-Methods: `GET, POST, PATCH, PUT, DELETE, OPTIONS`
   - Access-Control-Allow-Headers: `*`
7. Click **Deploy** to stage `$default` or `Prod`.
8. Copy your **Invoke URL** (e.g., `https://abc123xyz.execute-api.us-east-1.amazonaws.com`).

---

## 🔗 3. Connecting Backend to Frontend (`surplusssync.netlify.app`)

Currently, the frontend uses temporary client-side Supabase credentials. Follow these 2 simple steps to switch it to your Python backend:

### Step 1: Update `index.html`
Remove or comment out the Supabase CDN script in `index.html`:
```html
<!-- REMOVE OR COMMENT OUT THIS LINE: -->
<!-- <script src="https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2"></script> -->

<script src="app.js"></script>
```

### Step 2: Update `app.js`
Replace the contents of `app.js` with `frontend_integration/app_api_connected.js`!

Change line 12:
```javascript
// For local testing:
const API_BASE_URL = "http://localhost:5000";

// For live AWS production:
// const API_BASE_URL = "https://<your-api-id>.execute-api.<region>.amazonaws.com/Prod";
```

Push to your GitHub repository or re-deploy to Netlify, and your frontend will be connected to your AWS backend.
