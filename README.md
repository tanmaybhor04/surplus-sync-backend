# SurplusSync — Smart Food Rescue Network
Full-Stack Food Donation Platform (AWS Serverless Backend + Modern Connected Frontend)

![SurplusSync Platform](https://img.shields.io/badge/Status-Connected-emerald)
![AWS Serverless](https://img.shields.io/badge/AWS-Lambda%20%7C%20DynamoDB%20%7C%20API%20Gateway-orange)
![Frontend](https://img.shields.io/badge/Frontend-HTML5%20%7C%20CSS3%20%7C%20Vanilla%20JS-blue)

---

## 🌟 Key Features

- **Real-Time Surplus Listings**: Browse active food donations with live countdown timers (*"Expires in 2h 45m"*).
- **Interactive Claim System**: Verified NGOs can claim surplus food atomically with one click.
- **Instant Food Lister**: Restaurants, bakeries, and cafeterias can publish surplus meals with auto-expiry calculation.
- **Food Waste Intelligence Dashboard**: Real-time tracking of meals rescued, solid food weight salvaged, carbon avoided (kg CO₂), and community cost savings.
- **AWS Serverless Architecture**: Powered by Python AWS Lambda handlers, Amazon DynamoDB atomic updates, API Gateway, and optional SNS alerts.

---

## 📁 Repository Structure

```text
surplus-sync-backend/
├── index.html                 # Modern, polished SurplusSync frontend
├── style.css                  # Responsive design system & micro-interactions
├── app.js                     # Frontend API client connected to backend
├── lambda_function.py         # Production AWS Lambda handler (DynamoDB + SNS + CORS)
├── local_server.py            # Local zero-dependency Python Full-Stack server
├── local_donations_db.json    # Local JSON database for instant offline testing
├── template.yaml              # AWS SAM / CloudFormation Infrastructure-as-Code
├── requirements.txt           # Python dependencies (boto3)
└── README.md                  # Complete deployment & connection documentation
```

---

## ⚡ 1. Run the Entire Full-Stack App Locally (1 Step)

Open your terminal or PowerShell and run:

```bash
python local_server.py
```

Then open your browser to:
👉 **[http://localhost:5000](http://localhost:5000)**

The entire application will load with:
- Live sample donations
- Real-time claiming modal
- Donation listing form
- Impact counters & category filters

---

## 🚀 2. Deploy Frontend to Netlify

You can deploy the modern frontend to Netlify in 30 seconds:

### Method A: Netlify Drag & Drop (Fastest)
1. Go to **[app.netlify.com/drop](https://app.netlify.com/drop)**.
2. Drag and drop the `surplus-sync-backend` folder (or select `index.html`, `style.css`, `app.js`).
3. Netlify will deploy it instantly to a live `.netlify.app` URL!

### Method B: Connect GitHub to Netlify
1. Log in to Netlify > **Add new site > Import an existing project > GitHub**.
2. Select repository: `tanmaybhor04/surplus-sync-backend`.
3. Publish directory: leave as root `/` (or `.`).
4. Click **Deploy**. Netlify will automatically update whenever you push to GitHub!

---

## ☁️ 3. Deploy Backend to AWS

### Option A: Using AWS SAM CLI (Automated)
```bash
sam build
sam deploy --guided
```

### Option B: AWS Management Console (Manual)
1. **DynamoDB**: Create table `SurplusSyncDonations` with partition key `donation_id` (String).
2. **Lambda**: Create function `SurplusSyncFunction` with Python 3.11, paste `lambda_function.py`, and assign `AmazonDynamoDBFullAccess` IAM policy.
3. **API Gateway**: Create HTTP API, connect route `ANY /{proxy+}` to `SurplusSyncFunction`, and enable CORS (`*`).
4. Copy the **Invoke URL** and paste it into `app.js` at line 12:
   ```javascript
   const AWS_API_GATEWAY_URL = "https://<your-api-id>.execute-api.us-east-1.amazonaws.com/Prod";
   ```

---

## 👥 Hackathon Team Roles & Responsibilities

- **Person 1 (Architecture & Coordination)**: System design, slides & presentation.
- **Person 2 (Frontend Interface)**: UI/UX layout, forms, responsive styling (`index.html`, `style.css`).
- **Person 3 (AWS Backend)**: Python Lambda, DynamoDB atomic claiming, API Gateway, SNS alerts (`lambda_function.py`, `local_server.py`).
- **Person 4 (Dashboard & Intelligence)**: Food waste impact counters, expiry sorting, and notification delivery.
