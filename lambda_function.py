import json
import os
import uuid
from datetime import datetime
from decimal import Decimal
import boto3
from botocore.exceptions import ClientError

# Configuration from Environment Variables
TABLE_NAME = os.environ.get("DYNAMODB_TABLE", "SurplusSyncDonations")
AWS_REGION = os.environ.get("AWS_REGION", "us-east-1")
SNS_TOPIC_ARN = os.environ.get("SNS_TOPIC_ARN", "")

# Initialize AWS clients
dynamodb = boto3.resource("dynamodb", region_name=AWS_REGION)
table = dynamodb.Table(TABLE_NAME)
sns_client = boto3.client("sns", region_name=AWS_REGION) if SNS_TOPIC_ARN else None


class DecimalEncoder(json.JSONEncoder):
    """Helper to convert DynamoDB Decimal types to standard Python int/float for JSON."""
    def default(self, obj):
        if isinstance(obj, Decimal):
            return int(obj) if obj % 1 == 0 else float(obj)
        return super().default(obj)


def build_response(status_code, body):
    """Standardized HTTP response with full CORS support."""
    return {
        "statusCode": status_code,
        "headers": {
            "Content-Type": "application/json",
            "Access-Control-Allow-Origin": "*",
            "Access-Control-Allow-Methods": "GET, POST, PATCH, PUT, DELETE, OPTIONS",
            "Access-Control-Allow-Headers": "Content-Type, Authorization, X-Requested-With",
        },
        "body": json.dumps(body, cls=DecimalEncoder),
    }


def parse_request(event):
    """
    Extracts HTTP method, path, and parsed JSON body across
    both API Gateway REST API (payload v1) and HTTP API (payload v2).
    """
    method = (
        event.get("httpMethod")
        or event.get("requestContext", {}).get("http", {}).get("method")
        or "GET"
    ).upper()

    raw_path = event.get("path") or event.get("rawPath") or "/"
    
    # Strip stage prefix if present (e.g., /prod/donations -> /donations)
    stage = event.get("requestContext", {}).get("stage")
    if stage and raw_path.startswith(f"/{stage}"):
        path = raw_path[len(stage) + 1 :]
    else:
        path = raw_path

    # Extract path parameters if provided by API Gateway
    path_parameters = event.get("pathParameters") or {}

    body = {}
    if event.get("body"):
        try:
            body = json.loads(event["body"])
        except Exception:
            body = {}

    return method, path, path_parameters, body


def get_all_donations():
    """Fetch all donations and sort by expiry_time ascending."""
    try:
        response = table.scan()
        donations = response.get("Items", [])

        # Sort by expiry_time ascending (soonest to expire first)
        donations.sort(key=lambda x: x.get("expiry_time", ""))
        return build_response(200, donations)
    except ClientError as e:
        print(f"Error scanning DynamoDB: {e}")
        return build_response(500, {"error": "Failed to retrieve donations", "details": str(e)})


def create_donation(data):
    """Validate and insert a new donation into DynamoDB."""
    donor_name = data.get("donor_name", "").strip() if isinstance(data.get("donor_name"), str) else ""
    food_name = data.get("food_name", "").strip() if isinstance(data.get("food_name"), str) else ""
    location = data.get("location", "").strip() if isinstance(data.get("location"), str) else ""
    quantity = data.get("quantity")
    expiry_time = data.get("expiry_time", "").strip() if isinstance(data.get("expiry_time"), str) else ""

    # Validation
    if not donor_name or not food_name or not location or not expiry_time:
        return build_response(400, {"error": "Missing required fields: donor_name, food_name, quantity, location, expiry_time"})

    try:
        quantity = int(quantity)
        if quantity <= 0:
            raise ValueError()
    except (TypeError, ValueError):
        return build_response(400, {"error": "Quantity must be a positive integer"})

    donation_id = str(uuid.uuid4())
    now_iso = datetime.utcnow().isoformat() + "Z"

    item = {
        "donation_id": donation_id,
        "donor_name": donor_name,
        "food_name": food_name,
        "quantity": quantity,
        "location": location,
        "expiry_time": expiry_time,
        "status": "AVAILABLE",
        "claimed_by": None,
        "created_at": now_iso,
    }

    try:
        table.put_item(Item=item)

        # Optional: Send SNS notification to NGOs/Volunteers
        if sns_client and SNS_TOPIC_ARN:
            try:
                sns_client.publish(
                    TopicArn=SNS_TOPIC_ARN,
                    Subject=f"SurplusSync: New Food Donation Available - {food_name}",
                    Message=(
                        f"A new donation is available!\n\n"
                        f"Food: {food_name}\n"
                        f"Quantity: {quantity} meals\n"
                        f"Donor: {donor_name}\n"
                        f"Location: {location}\n"
                        f"Expiry: {expiry_time}\n"
                        f"Donation ID: {donation_id}\n\n"
                        f"Please claim this donation quickly via SurplusSync."
                    ),
                )
            except Exception as sns_err:
                print(f"SNS publish failed (non-blocking): {sns_err}")

        return build_response(201, item)
    except ClientError as e:
        print(f"Error inserting into DynamoDB: {e}")
        return build_response(500, {"error": "Failed to create donation", "details": str(e)})


def claim_donation(donation_id, data):
    """
    Atomically updates status to CLAIMED if currently AVAILABLE.
    Prevents race condition / double claims.
    """
    if not donation_id:
        return build_response(400, {"error": "donation_id is required"})

    claimed_by = data.get("claimed_by", "Demo NGO") if data else "Demo NGO"

    try:
        response = table.update_item(
            Key={"donation_id": donation_id},
            UpdateExpression="SET #s = :claimed, claimed_by = :claimed_by, claimed_at = :now",
            ConditionExpression="attribute_exists(donation_id) AND #s = :available",
            ExpressionAttributeNames={"#s": "status"},
            ExpressionAttributeValues={
                ":claimed": "CLAIMED",
                ":claimed_by": claimed_by,
                ":available": "AVAILABLE",
                ":now": datetime.utcnow().isoformat() + "Z",
            },
            ReturnValues="ALL_NEW",
        )
        return build_response(200, response.get("Attributes", {}))
    except ClientError as e:
        if e.response["Error"]["Code"] == "ConditionalCheckFailedException":
            return build_response(409, {"error": "Donation is no longer available or already claimed."})
        print(f"Error updating DynamoDB: {e}")
        return build_response(500, {"error": "Failed to claim donation", "details": str(e)})


def update_status(donation_id, data):
    """Update status to PICKED_UP or DELIVERED."""
    new_status = data.get("status")
    if new_status not in ["AVAILABLE", "CLAIMED", "PICKED_UP", "DELIVERED"]:
        return build_response(400, {"error": "Invalid status value"})

    try:
        response = table.update_item(
            Key={"donation_id": donation_id},
            UpdateExpression="SET #s = :status, updated_at = :now",
            ConditionExpression="attribute_exists(donation_id)",
            ExpressionAttributeNames={"#s": "status"},
            ExpressionAttributeValues={
                ":status": new_status,
                ":now": datetime.utcnow().isoformat() + "Z",
            },
            ReturnValues="ALL_NEW",
        )
        return build_response(200, response.get("Attributes", {}))
    except ClientError as e:
        if e.response["Error"]["Code"] == "ConditionalCheckFailedException":
            return build_response(404, {"error": "Donation not found."})
        return build_response(500, {"error": "Failed to update donation status", "details": str(e)})


def get_metrics():
    """Aggregate statistics for the dashboard impact counter."""
    try:
        response = table.scan()
        donations = response.get("Items", [])

        total_donations = len(donations)
        completed = [d for d in donations if d.get("status") == "DELIVERED"]
        meals_claimed_or_delivered = sum(
            int(d.get("quantity", 0))
            for d in donations
            if d.get("status") in ["CLAIMED", "PICKED_UP", "DELIVERED"]
        )

        metrics = {
            "total_donations": total_donations,
            "meals_rescued": meals_claimed_or_delivered,
            "completed_donations": len(completed),
        }
        return build_response(200, metrics)
    except ClientError as e:
        return build_response(500, {"error": "Failed to calculate metrics", "details": str(e)})


def lambda_handler(event, context):
    """Main routing handler for API Gateway events."""
    method, path, path_params, body = parse_request(event)

    # Handle CORS Preflight OPTIONS
    if method == "OPTIONS":
        return build_response(200, {"message": "CORS preflight OK"})

    # Normalize path segments (e.g. /donations, /donations/123/claim)
    segments = [s for s in path.strip("/").split("/") if s]

    # Health check
    if not segments or segments[0] == "health":
        return build_response(200, {
            "status": "healthy",
            "service": "SurplusSync AWS Backend",
            "table": TABLE_NAME
        })

    # Route: /donations
    if segments[0] == "donations":
        if len(segments) == 1:
            if method == "GET":
                return get_all_donations()
            elif method == "POST":
                return create_donation(body)

        elif len(segments) == 2:
            donation_id = segments[1]
            if method == "GET":
                try:
                    res = table.get_item(Key={"donation_id": donation_id})
                    if "Item" in res:
                        return build_response(200, res["Item"])
                    return build_response(404, {"error": "Donation not found"})
                except ClientError as e:
                    return build_response(500, {"error": str(e)})
            elif method == "PATCH" or method == "PUT":
                return update_status(donation_id, body)

        elif len(segments) == 3 and segments[2] == "claim":
            donation_id = segments[1]
            if method in ["POST", "PATCH", "PUT"]:
                return claim_donation(donation_id, body)

        elif len(segments) == 3 and segments[2] == "status":
            donation_id = segments[1]
            if method in ["POST", "PATCH", "PUT"]:
                return update_status(donation_id, body)

    # Route: /metrics
    if segments[0] == "metrics" and method == "GET":
        return get_metrics()

    return build_response(404, {"error": f"Endpoint not found: {method} {path}"})
