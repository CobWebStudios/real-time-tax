from fastapi import FastAPI, APIRouter, HTTPException, Query, UploadFile, File
from fastapi.responses import StreamingResponse, RedirectResponse
from dotenv import load_dotenv
from starlette.middleware.cors import CORSMiddleware
from motor.motor_asyncio import AsyncIOMotorClient
import os
import logging
from pathlib import Path
from pydantic import BaseModel, Field
from typing import List, Optional, Dict, Any
import uuid
from datetime import datetime, timedelta
import io
import httpx
import base64
import json

# Microsoft Graph imports
from azure.identity import ClientSecretCredential
from msgraph import GraphServiceClient
from msgraph.generated.models.message import Message
from msgraph.generated.models.item_body import ItemBody
from msgraph.generated.models.body_type import BodyType
from msgraph.generated.models.recipient import Recipient
from msgraph.generated.models.email_address import EmailAddress
from msgraph.generated.users.item.send_mail.send_mail_post_request_body import SendMailPostRequestBody
import random

ROOT_DIR = Path(__file__).parent
load_dotenv(ROOT_DIR / '.env')

# Xero OAuth2 Configuration
XERO_CLIENT_ID = os.environ.get('XERO_CLIENT_ID')
XERO_CLIENT_SECRET = os.environ.get('XERO_CLIENT_SECRET')
XERO_REDIRECT_URI = os.environ.get('XERO_REDIRECT_URI') or (os.environ.get('APP_URL', 'http://localhost:3000') + '/api/xero/callback')
XERO_AUTH_URL = "https://login.xero.com/identity/connect/authorize"
XERO_TOKEN_URL = "https://identity.xero.com/connect/token"
XERO_CONNECTIONS_URL = "https://api.xero.com/connections"
XERO_PM_API_BASE = "https://api.xero.com/practicemanager/3.0"

# Xero token storage (in production, use Redis or database)
xero_tokens: Dict[str, Any] = {
    "access_token": None,
    "refresh_token": None,
    "expires_at": None,
    "tenant_id": None,
    "organisation_name": None
}

# ==================== XERO MOCK DATA ====================
# This simulates data that would come from Xero Practice Manager API
MOCK_XERO_CLIENTS = [
    {
        "id": "xero-001",
        "name": "Auckland Construction Ltd",
        "email": "accounts@aucklandconstruction.co.nz",
        "contact_name": "Mike Thompson",
        "tax_number": "123-456-789",
        "financial_year_end": "2026-03-31",
        "profit": 245000,
        "revenue": 890000,
        "expenses": 645000,
        "industry": "Construction"
    },
    {
        "id": "xero-002", 
        "name": "Wellington IT Solutions",
        "email": "finance@wellingtonit.co.nz",
        "contact_name": "Sarah Chen",
        "tax_number": "234-567-890",
        "financial_year_end": "2026-03-31",
        "profit": 178500,
        "revenue": 520000,
        "expenses": 341500,
        "industry": "Technology"
    },
    {
        "id": "xero-003",
        "name": "Christchurch Retail Group",
        "email": "admin@chcretail.co.nz",
        "contact_name": "James Wilson",
        "tax_number": "345-678-901",
        "financial_year_end": "2026-03-31",
        "profit": 92000,
        "revenue": 380000,
        "expenses": 288000,
        "industry": "Retail"
    },
    {
        "id": "xero-004",
        "name": "Hamilton Medical Centre",
        "email": "billing@hamiltonmedical.co.nz",
        "contact_name": "Dr. Emma Roberts",
        "tax_number": "456-789-012",
        "financial_year_end": "2026-03-31",
        "profit": 320000,
        "revenue": 1200000,
        "expenses": 880000,
        "industry": "Healthcare"
    },
    {
        "id": "xero-005",
        "name": "Tauranga Hospitality Co",
        "email": "accounts@taurangahospitality.co.nz",
        "contact_name": "David Brown",
        "tax_number": "567-890-123",
        "financial_year_end": "2026-03-31",
        "profit": 67500,
        "revenue": 450000,
        "expenses": 382500,
        "industry": "Hospitality"
    },
    {
        "id": "xero-006",
        "name": "Dunedin Legal Services",
        "email": "finance@dunedinlegal.co.nz",
        "contact_name": "Catherine Smith",
        "tax_number": "678-901-234",
        "financial_year_end": "2026-03-31",
        "profit": 195000,
        "revenue": 580000,
        "expenses": 385000,
        "industry": "Legal"
    },
    {
        "id": "xero-007",
        "name": "Queenstown Adventures Ltd",
        "email": "admin@queenstownadventures.co.nz",
        "contact_name": "Tom Anderson",
        "tax_number": "789-012-345",
        "financial_year_end": "2026-03-31",
        "profit": 135000,
        "revenue": 620000,
        "expenses": 485000,
        "industry": "Tourism"
    },
    {
        "id": "xero-008",
        "name": "Rotorua Manufacturing",
        "email": "accounts@rotoruamfg.co.nz",
        "contact_name": "Lisa Wang",
        "tax_number": "890-123-456",
        "financial_year_end": "2026-03-31",
        "profit": 285000,
        "revenue": 1450000,
        "expenses": 1165000,
        "industry": "Manufacturing"
    }
]

# Mock Xero connection state (in production, this would be stored in DB)
xero_connection_state = {
    "connected": False,
    "organisation_name": None,
    "tenant_id": None,
    "connected_at": None,
    "is_demo": False  # Will be True if using demo mode, False if real Xero
}

# Helper functions for Xero OAuth2
# Helper functions for Xero OAuth2
async def save_xero_tokens_to_db():
    """Save Xero tokens to MongoDB for persistence across restarts."""
    token_data = {
        "key": "xero_oauth_tokens",
        "access_token": xero_tokens.get("access_token"),
        "refresh_token": xero_tokens.get("refresh_token"),
        "expires_at": xero_tokens["expires_at"].isoformat() if xero_tokens.get("expires_at") else None,
        "tenant_id": xero_tokens.get("tenant_id") or xero_connection_state.get("tenant_id"),
        "organisation_name": xero_tokens.get("organisation_name") or xero_connection_state.get("organisation_name"),
        "connected": xero_connection_state.get("connected", False),
        "is_demo": xero_connection_state.get("is_demo", False),
        "connected_at": xero_connection_state.get("connected_at"),
        "updated_at": datetime.utcnow().isoformat()
    }
    await db.xero_tokens.update_one(
        {"key": "xero_oauth_tokens"},
        {"$set": token_data},
        upsert=True
    )
    logging.info("Xero tokens saved to database")

async def load_xero_tokens_from_db():
    """Load Xero tokens from MongoDB on startup."""
    global xero_tokens, xero_connection_state

    stored = await db.xero_tokens.find_one({"key": "xero_oauth_tokens"})
    if stored and (stored.get("access_token") or stored.get("connected")):
        xero_tokens["access_token"] = stored.get("access_token")
        xero_tokens["refresh_token"] = stored.get("refresh_token")
        xero_tokens["expires_at"] = datetime.fromisoformat(stored["expires_at"]) if stored.get("expires_at") else None
        xero_tokens["tenant_id"] = stored.get("tenant_id")
        xero_tokens["organisation_name"] = stored.get("organisation_name")

        xero_connection_state["connected"] = stored.get("connected", False)
        xero_connection_state["organisation_name"] = stored.get("organisation_name")
        xero_connection_state["tenant_id"] = stored.get("tenant_id")
        xero_connection_state["connected_at"] = stored.get("connected_at")
        xero_connection_state["is_demo"] = stored.get("is_demo", False)

        logging.info(f"Loaded Xero tokens from DB: {xero_tokens.get('organisation_name')} (demo={xero_connection_state.get('is_demo')})")
        return True
    return False

async def clear_xero_tokens_from_db():
    """Clear Xero tokens from MongoDB."""
    await db.xero_tokens.delete_one({"key": "xero_oauth_tokens"})
    logging.info("Xero tokens cleared from database")

async def refresh_xero_token():
    """Refresh the Xero access token using the refresh token."""
    global xero_tokens
    
    if not xero_tokens.get("refresh_token"):
        return False
    
    async with httpx.AsyncClient() as client:
        auth_string = base64.b64encode(f"{XERO_CLIENT_ID}:{XERO_CLIENT_SECRET}".encode()).decode()
        
        response = await client.post(
            XERO_TOKEN_URL,
            headers={
                "Authorization": f"Basic {auth_string}",
                "Content-Type": "application/x-www-form-urlencoded"
            },
            data={
                "grant_type": "refresh_token",
                "refresh_token": xero_tokens["refresh_token"]
            }
        )
        
        if response.status_code == 200:
            token_data = response.json()
            xero_tokens["access_token"] = token_data["access_token"]
            xero_tokens["refresh_token"] = token_data.get("refresh_token", xero_tokens["refresh_token"])
            xero_tokens["expires_at"] = datetime.utcnow() + timedelta(seconds=token_data.get("expires_in", 1800))
            await save_xero_tokens_to_db()
            return True
    
    return False

async def get_valid_xero_token():
    """Get a valid Xero access token, refreshing if necessary."""
    global xero_tokens
    
    if not xero_tokens.get("access_token"):
        return None
    
    # Check if token is expired or about to expire
    if xero_tokens.get("expires_at") and datetime.utcnow() >= xero_tokens["expires_at"] - timedelta(minutes=5):
        if not await refresh_xero_token():
            return None
    
    return xero_tokens["access_token"]

async def make_xero_request(method: str, url: str, **kwargs):
    """Make an authenticated request to Xero API."""
    token = await get_valid_xero_token()
    if not token:
        raise HTTPException(status_code=401, detail="Not connected to Xero or token expired")
    
    logging.info(f"Making Xero request: {method} {url}")
    logging.info(f"Using tenant_id: {xero_tokens.get('tenant_id')}")
    
    async with httpx.AsyncClient(timeout=30.0) as client:
        headers = kwargs.pop("headers", {})
        headers["Authorization"] = f"Bearer {token}"
        headers["Accept"] = "application/json"
        
        if xero_tokens.get("tenant_id"):
            headers["Xero-tenant-id"] = xero_tokens["tenant_id"]
        
        # Log headers without auth token
        safe_headers = {k: v for k, v in headers.items() if k != 'Authorization'}
        logging.info(f"Request headers (without auth): {safe_headers}")
        
        response = await client.request(method, url, headers=headers, **kwargs)
        logging.info(f"Response status: {response.status_code}")
        return response

# MongoDB connection
mongo_url = os.environ['MONGO_URL']
client = AsyncIOMotorClient(mongo_url)
db = client[os.environ['DB_NAME']]

# Azure/Microsoft Graph Configuration
AZURE_CLIENT_ID = os.environ.get('AZURE_CLIENT_ID')
AZURE_TENANT_ID = os.environ.get('AZURE_TENANT_ID')
AZURE_CLIENT_SECRET = os.environ.get('AZURE_CLIENT_SECRET')
EMAIL_FROM_ADDRESS = os.environ.get('EMAIL_FROM_ADDRESS')

# Initialize Microsoft Graph Client
graph_client = None
if AZURE_CLIENT_ID and AZURE_TENANT_ID and AZURE_CLIENT_SECRET:
    try:
        credential = ClientSecretCredential(
            tenant_id=AZURE_TENANT_ID,
            client_id=AZURE_CLIENT_ID,
            client_secret=AZURE_CLIENT_SECRET
        )
        graph_client = GraphServiceClient(credential)
        logging.info("Microsoft Graph client initialized successfully")
    except Exception as e:
        logging.error(f"Failed to initialize Microsoft Graph client: {e}")

# Create the main app
app = FastAPI(title="NZTaxation Calculator API")

# Create a router with the /api prefix
api_router = APIRouter(prefix="/api")

# NZ Tax Brackets for 2026/2027 (1 April 2026 - 31 March 2027)
TAX_BRACKETS_2025_2026 = {
    "year": "2026/2027",
    "effective_from": "2025-04-01",
    "effective_to": "2026-03-31",
    "brackets": [
        {"min": 0, "max": 15600, "rate": 0.105},
        {"min": 15601, "max": 53500, "rate": 0.175},
        {"min": 53501, "max": 78100, "rate": 0.30},
        {"min": 78101, "max": 180000, "rate": 0.33},
        {"min": 180001, "max": None, "rate": 0.39}
    ]
}

# ACC Levy Rates for 2026/2027
ACC_RATES_2025_2026 = {
    "year": "2026/2027",
    "earners_levy_rate": 1.45,
    "max_liable_earnings": 152790,
    "description": "ACC Earners' Levy covers non-work injuries"
}

CURRENT_TAX_BRACKETS = TAX_BRACKETS_2025_2026
CURRENT_ACC_RATES = ACC_RATES_2025_2026

# Models
class TaxBracket(BaseModel):
    min_income: float
    max_income: Optional[float]
    rate: float
    tax_in_bracket: float

class TaxCalculationResult(BaseModel):
    profit: float
    income_tax: float
    acc_levy: float
    total_deductions: float
    after_tax_income: float
    effective_tax_rate: float
    effective_total_rate: float
    tax_breakdown: List[TaxBracket]
    tax_year: str
    acc_rate_applied: float
    acc_max_earnings: float

class TaxCalculationRequest(BaseModel):
    profit: float = Field(..., gt=0, description="Annual profit in NZD")

class BulkCalculationRequest(BaseModel):
    clients: List[dict]

class TaxCalculationRecord(BaseModel):
    id: str = Field(default_factory=lambda: str(uuid.uuid4()))
    client_name: str
    client_email: str
    profit: float
    income_tax: float
    acc_levy: float
    total_deductions: float
    after_tax_income: float
    effective_rate: float
    tax_year: str
    provisional_tax: float = 0.0
    withholding_tax: float = 0.0
    total_tax_paid: float = 0.0
    residual_tax: float = 0.0
    as_of_date: Optional[str] = None
    period_start_date: Optional[str] = None
    gst_frequency: Optional[str] = None  # "2-monthly", "6-monthly", or "standard"
    created_at: datetime = Field(default_factory=datetime.utcnow)
    email_sent: bool = False
    batch_id: Optional[str] = None

class EmailPreviewResponse(BaseModel):
    subject: str
    to: str
    to_name: str
    body_html: str
    body_text: str

# Tax Calculation Logic
def calculate_income_tax(profit: float) -> tuple:
    """Calculate NZ individual income tax using progressive tax brackets."""
    brackets = CURRENT_TAX_BRACKETS["brackets"]
    total_tax = 0.0
    breakdown = []
    
    for bracket in brackets:
        min_income = bracket["min"]
        max_income = bracket["max"]
        rate = bracket["rate"]
        
        if profit < min_income:
            break
        
        if max_income is None:
            taxable_in_bracket = max(0, profit - min_income)
        else:
            bracket_ceiling = min(profit, max_income)
            taxable_in_bracket = max(0, bracket_ceiling - min_income)
        
        if min_income > 0:
            taxable_in_bracket += 1
        
        tax_in_bracket = taxable_in_bracket * rate
        total_tax += tax_in_bracket
        
        if taxable_in_bracket > 0:
            breakdown.append(TaxBracket(
                min_income=min_income,
                max_income=max_income,
                rate=rate * 100,
                tax_in_bracket=round(tax_in_bracket, 2)
            ))
    
    return round(total_tax, 2), breakdown

def calculate_acc_levy(profit: float) -> float:
    """Calculate ACC Earners' Levy."""
    liable_earnings = min(profit, CURRENT_ACC_RATES["max_liable_earnings"])
    levy = (liable_earnings / 100) * CURRENT_ACC_RATES["earners_levy_rate"]
    return round(levy, 2)

def calculate_full_tax(profit: float) -> TaxCalculationResult:
    """Calculate full tax including income tax and ACC levy."""
    income_tax, breakdown = calculate_income_tax(profit)
    acc_levy = calculate_acc_levy(profit)
    total_deductions = income_tax + acc_levy
    after_tax = profit - total_deductions
    
    effective_tax_rate = (income_tax / profit * 100) if profit > 0 else 0
    effective_total_rate = (total_deductions / profit * 100) if profit > 0 else 0
    
    return TaxCalculationResult(
        profit=round(profit, 2),
        income_tax=income_tax,
        acc_levy=acc_levy,
        total_deductions=round(total_deductions, 2),
        after_tax_income=round(after_tax, 2),
        effective_tax_rate=round(effective_tax_rate, 2),
        effective_total_rate=round(effective_total_rate, 2),
        tax_breakdown=breakdown,
        tax_year=CURRENT_TAX_BRACKETS["year"],
        acc_rate_applied=CURRENT_ACC_RATES["earners_levy_rate"],
        acc_max_earnings=CURRENT_ACC_RATES["max_liable_earnings"]
    )

def generate_email_content(record: dict) -> EmailPreviewResponse:
    """Generate email content for tax calculation."""
    subject = f"Your Income Tax Summary for {record['tax_year']}"
    
    # Generate dynamic profit period label using actual start and end dates
    import calendar
    period_start_date = record.get('period_start_date')
    as_of_date = record.get('as_of_date')
    
    # Determine the start date of the period
    if period_start_date:
        try:
            start_d = datetime.strptime(period_start_date, "%Y-%m-%d")
        except Exception:
            start_d = datetime(2026, 4, 1)
    else:
        start_d = datetime(2026, 4, 1)
    
    # Determine the end date of the period
    if as_of_date:
        try:
            d = datetime.strptime(as_of_date, "%Y-%m-%d")
        except Exception:
            d = datetime.utcnow()
    else:
        now = datetime.utcnow()
        d = now
    
    start_display = start_d.strftime('%-d %B %Y')
    end_display = d.strftime('%-d %B %Y')
    profit_period = f"Your Profit from {start_display} to {end_display}"
    
    # Calculate weeks in the profit period (start_date to as_of_date)
    period_days = (d - start_d).days + 1  # Include the end date itself
    period_weeks = max(period_days / 7, 1)  # At least 1 week to avoid division by zero
    period_weeks_display = max(int(round(period_weeks)), 1)
    weekly_spending = record['after_tax_income'] / period_weeks if period_weeks > 0 else record['after_tax_income']
    
    # Format the weekly period label (matches the profit period)
    weekly_period_label = f"{start_display} to {end_display} ({period_weeks_display} weeks)"
    
    # Calculate tax bracket breakdown for display in the email
    profit = record.get('profit', 0)
    income_tax_val, tax_breakdown = calculate_income_tax(profit)
    acc_levy_val = record.get('acc_levy', 0)
    liable_earnings = min(profit, CURRENT_ACC_RATES["max_liable_earnings"])
    acc_rate = CURRENT_ACC_RATES["earners_levy_rate"]
    effective_rate = record.get('effective_rate', 0)
    after_tax = record.get('after_tax_income', 0)
    
    # Build tax bracket breakdown rows
    bracket_rows_html = ""
    for b in tax_breakdown:
        min_str = f"${b.min_income:,.0f}"
        max_str = f"${b.max_income:,.0f}" if b.max_income else "and over"
        if b.max_income:
            range_str = f"{min_str} – {max_str}"
        else:
            range_str = f"{min_str} {max_str}"
        bracket_rows_html += f"""
                                    <tr>
                                        <td style="padding: 5px 12px; font-size: 12px; color: #666; border-bottom: 1px solid #f0f0f0;">{range_str}</td>
                                        <td style="padding: 5px 12px; font-size: 12px; color: #666; text-align: center; border-bottom: 1px solid #f0f0f0;">{b.rate:.1f}%</td>
                                        <td style="padding: 5px 12px; font-size: 12px; color: #333; font-weight: 600; text-align: right; border-bottom: 1px solid #f0f0f0;">${b.tax_in_bracket:,.2f}</td>
                                    </tr>"""
    
    bracket_section_html = f"""
                            <table role="presentation" cellpadding="0" cellspacing="0" width="100%" style="border-collapse: collapse;">
                                <tr>
                                    <td style="padding: 10px 0 4px 0;">
                                        <p style="font-size: 11px; font-weight: 700; color: #999; text-transform: uppercase; letter-spacing: 0.5px; margin: 0 0 6px 16px;">Income Tax Bracket Breakdown</p>
                                        <table role="presentation" cellpadding="0" cellspacing="0" width="100%" style="border-collapse: collapse; background: #fafafa; border-radius: 6px;">
                                            <tr>
                                                <td style="padding: 5px 12px; font-size: 10px; font-weight: 700; color: #aaa; text-transform: uppercase; border-bottom: 1px solid #e0e0e0;">Income Range</td>
                                                <td style="padding: 5px 12px; font-size: 10px; font-weight: 700; color: #aaa; text-transform: uppercase; text-align: center; border-bottom: 1px solid #e0e0e0;">Rate</td>
                                                <td style="padding: 5px 12px; font-size: 10px; font-weight: 700; color: #aaa; text-transform: uppercase; text-align: right; border-bottom: 1px solid #e0e0e0;">Tax</td>
                                            </tr>{bracket_rows_html}
                                            <tr>
                                                <td colspan="2" style="padding: 6px 12px; font-size: 12px; font-weight: 700; color: #333;">Total Income Tax</td>
                                                <td style="padding: 6px 12px; font-size: 13px; font-weight: 700; color: #0078C8; text-align: right;">${income_tax_val:,.2f}</td>
                                            </tr>
                                        </table>
                                    </td>
                                </tr>
                            </table>
                            
                            <table role="presentation" cellpadding="0" cellspacing="0" width="100%" style="border-collapse: collapse;">
                                <tr>
                                    <td style="padding: 4px 0 4px 0;">
                                        <p style="font-size: 11px; font-weight: 700; color: #999; text-transform: uppercase; letter-spacing: 0.5px; margin: 0 0 6px 16px;">ACC Earners Levy</p>
                                        <table role="presentation" cellpadding="0" cellspacing="0" width="100%" style="border-collapse: collapse; background: #fafafa; border-radius: 6px;">
                                            <tr>
                                                <td style="padding: 6px 12px; font-size: 12px; color: #666;">Liable earnings: ${liable_earnings:,.2f} @ {acc_rate}%</td>
                                                <td style="padding: 6px 12px; font-size: 13px; font-weight: 700; color: #0078C8; text-align: right;">${acc_levy_val:,.2f}</td>
                                            </tr>
                                        </table>
                                    </td>
                                </tr>
                            </table>"""
    
    provisional_tax = record.get('provisional_tax', 0) or 0
    withholding_tax = record.get('withholding_tax', 0) or 0
    total_tax_paid = record.get('total_tax_paid', 0) or 0
    residual_tax = record.get('residual_tax', 0) or 0
    has_tax_paid = total_tax_paid > 0
    
    # Build provisional tax payment schedule based on GST frequency
    gst_frequency = record.get('gst_frequency', '2-monthly') or '2-monthly'
    
    if gst_frequency == '6-monthly':
        prov_dates = [
            ("28 October 2026", "P1"),
            ("7 May 2027", "P2"),
        ]
        freq_label = "6-Monthly GST Filer — 2 payments"
    else:  # Default to 2-monthly
        prov_dates = [
            ("28 July 2026", "P1"),
            ("28 September 2026", "P2"),
            ("28 November 2026", "P3"),
            ("28 January 2027", "P4"),
            ("28 March 2027", "P5"),
            ("28 May 2027", "P6"),
        ]
        freq_label = "2-Monthly GST Filer — 6 payments"
    
    # Build provisional tax schedule HTML (due date reminders only)
    prov_schedule_rows = ""
    for date_str, period_label in prov_dates:
        prov_schedule_rows += f"""
                                    <tr>
                                        <td style="padding: 7px 12px; font-size: 13px; color: #555555; border-bottom: 1px solid #eee;">{period_label}</td>
                                        <td style="padding: 7px 12px; font-size: 13px; font-weight: 600; color: #c9a84c; text-align: right; border-bottom: 1px solid #eee;">{date_str}</td>
                                    </tr>"""
    
    prov_schedule_html = f"""
                            <table role="presentation" cellpadding="0" cellspacing="0" width="100%" style="border-collapse: collapse;">
                                <tr>
                                    <td style="padding: 16px 0 8px 0;">
                                        <table role="presentation" cellpadding="0" cellspacing="0" width="100%" style="border-collapse: collapse; background-color: #fdf8e8; border: 2px solid #f0d77b; border-radius: 8px;">
                                            <tr>
                                                <td style="padding: 14px 16px 10px 16px;">
                                                    <p style="color: #c9a84c; font-size: 12px; margin: 0 0 4px 0; font-weight: bold; text-transform: uppercase; letter-spacing: 0.5px;">Provisional Tax Due Dates</p>
                                                    <p style="color: #a0894a; font-size: 11px; margin: 0 0 10px 0;">{freq_label} &bull; As per IRD</p>
                                                    <table role="presentation" cellpadding="0" cellspacing="0" width="100%" style="border-collapse: collapse;">
                                                        <tr>
                                                            <td style="padding: 6px 12px; font-size: 11px; font-weight: 700; color: #999; text-transform: uppercase; border-bottom: 2px solid #e8d48a;">Period</td>
                                                            <td style="padding: 6px 12px; font-size: 11px; font-weight: 700; color: #999; text-transform: uppercase; text-align: right; border-bottom: 2px solid #e8d48a;">Due Date</td>
                                                        </tr>{prov_schedule_rows}
                                                    </table>
                                                    <p style="color: #999; font-size: 10px; margin: 8px 0 0 0; line-height: 1.4;">Source: ird.govt.nz — Please confirm amounts with your tax advisor.</p>
                                                </td>
                                            </tr>
                                        </table>
                                    </td>
                                </tr>
                            </table>"""
    
    # Build tax paid rows for HTML email (single-column stacked layout for mobile)
    tax_paid_html = ""
    tax_due_callout = ""
    if has_tax_paid:
        if provisional_tax > 0:
            tax_paid_html += f"""
                        <tr>
                            <td style="padding: 0;">
                                <table role="presentation" cellpadding="0" cellspacing="0" width="100%" style="border-collapse: collapse;">
                                    <tr>
                                        <td style="padding: 10px 16px; color: #333; font-weight: bold; background: #e3f2fd; border-bottom: 1px solid #bbdefb; font-size: 14px; line-height: 1.3;">Provisional Tax Paid</td>
                                        <td style="padding: 10px 16px; color: #1565c0; text-align: right; font-size: 14px; font-weight: bold; background: #e3f2fd; border-bottom: 1px solid #bbdefb; line-height: 1.3;" width="40%">-${provisional_tax:,.2f}</td>
                                    </tr>
                                </table>
                            </td>
                        </tr>"""
        if withholding_tax > 0:
            tax_paid_html += f"""
                        <tr>
                            <td style="padding: 0;">
                                <table role="presentation" cellpadding="0" cellspacing="0" width="100%" style="border-collapse: collapse;">
                                    <tr>
                                        <td style="padding: 10px 16px; color: #333; font-weight: bold; background: #e3f2fd; border-bottom: 1px solid #bbdefb; font-size: 14px; line-height: 1.3;">Withholding Tax (RWT)</td>
                                        <td style="padding: 10px 16px; color: #1565c0; text-align: right; font-size: 14px; font-weight: bold; background: #e3f2fd; border-bottom: 1px solid #bbdefb; line-height: 1.3;" width="40%">-${withholding_tax:,.2f}</td>
                                    </tr>
                                </table>
                            </td>
                        </tr>"""
        
        if residual_tax > 0:
            tax_paid_html += f"""
                        <tr>
                            <td style="padding: 0;">
                                <table role="presentation" cellpadding="0" cellspacing="0" width="100%" style="border-collapse: collapse;">
                                    <tr>
                                        <td style="padding: 12px 16px; color: white; font-weight: bold; background: #0078C8; font-size: 14px; line-height: 1.3;">Tax Still Due Today</td>
                                        <td style="padding: 12px 16px; color: white; text-align: right; font-size: 16px; font-weight: bold; background: #0078C8; line-height: 1.3;" width="40%">${residual_tax:,.2f}</td>
                                    </tr>
                                </table>
                            </td>
                        </tr>"""
            tax_due_callout = f"""
                    <table role="presentation" cellpadding="0" cellspacing="0" width="100%" style="border-collapse: collapse;">
                        <tr>
                            <td style="padding: 16px 0;">
                                <table role="presentation" cellpadding="0" cellspacing="0" width="100%" style="border-collapse: collapse; background: #e8f4fd; border: 2px solid #13B5EA; border-radius: 8px;">
                                    <tr>
                                        <td style="padding: 16px; text-align: center;">
                                            <p style="color: #0078C8; font-size: 12px; margin: 0 0 6px 0; font-weight: bold; text-transform: uppercase; letter-spacing: 0.5px;">Tax Still Due As Of Today</p>
                                            <p style="color: #005a9e; font-size: 28px; font-weight: bold; margin: 0; line-height: 1.2;">NZ${residual_tax:,.2f}</p>
                                            <p style="color: #0078C8; font-size: 12px; margin: 8px 0 0 0; line-height: 1.4;">Please set this amount aside — it is not spending money.</p>
                                        </td>
                                    </tr>
                                </table>
                            </td>
                        </tr>
                    </table>"""
        else:
            tax_paid_html += f"""
                        <tr>
                            <td style="padding: 0;">
                                <table role="presentation" cellpadding="0" cellspacing="0" width="100%" style="border-collapse: collapse;">
                                    <tr>
                                        <td style="padding: 12px 16px; color: white; font-weight: bold; background: #c9a84c; font-size: 14px; line-height: 1.3;">Tax Refund Expected</td>
                                        <td style="padding: 12px 16px; color: white; text-align: right; font-size: 16px; font-weight: bold; background: #c9a84c; line-height: 1.3;" width="40%">${abs(residual_tax):,.2f}</td>
                                    </tr>
                                </table>
                            </td>
                        </tr>"""
    
    body_html = f"""
    <html>
    <head>
        <meta name="viewport" content="width=device-width, initial-scale=1.0">
        <meta http-equiv="Content-Type" content="text/html; charset=utf-8">
        <!--[if !mso]><!-->
        <style type="text/css">
            body, table, td {{ -webkit-text-size-adjust: 100%; -ms-text-size-adjust: 100%; }}
            table, td {{ mso-table-lspace: 0pt; mso-table-rspace: 0pt; }}
        </style>
        <!--<![endif]-->
    </head>
    <body style="font-family: Arial, Helvetica, sans-serif; margin: 0; padding: 0; background-color: #f0f0f0; -webkit-text-size-adjust: 100%; -ms-text-size-adjust: 100%;">
        <!-- Outer wrapper table -->
        <table role="presentation" cellpadding="0" cellspacing="0" width="100%" style="background-color: #f0f0f0;">
        <tr>
            <td align="center" style="padding: 12px 8px;">
                <!-- Main card -->
                <table role="presentation" cellpadding="0" cellspacing="0" width="100%" style="max-width: 520px; background-color: #ffffff; border-radius: 10px; overflow: hidden;">
                    
                    <!-- Header -->
                    <tr>
                        <td style="background-color: #c9a84c; padding: 24px 20px;">
                            <h1 style="color: #ffffff; margin: 0; font-size: 20px; line-height: 1.3;">Your Income Tax Summary</h1>
                            <p style="color: #f5e6b8; margin: 6px 0 0 0; font-size: 13px; line-height: 1.3;">New Zealand Tax Year {record['tax_year']}</p>
                            <p style="color: #ffffffcc; margin: 8px 0 0 0; font-size: 11px; line-height: 1.4; font-style: italic;">Note: This summary does not include GST calculations. GST is calculated depending on your filing frequency and will be sent separately via email.</p>
                        </td>
                    </tr>
                    
                    <!-- Body content -->
                    <tr>
                        <td style="padding: 20px 16px;">
                            <!-- Greeting -->
                            <p style="font-size: 15px; color: #333333; margin: 0 0 10px 0; line-height: 1.4;">Hi <strong>{record['client_name']}</strong>,</p>
                            <p style="color: #555555; font-size: 13px; line-height: 1.5; margin: 0 0 10px 0;">As part of our ongoing service, we provide you with regular updates on your estimated tax position. These updates are intended to help you better understand your overall position and to support more informed budgeting decisions around your personal spending.</p>
                            <p style="color: #555555; font-size: 13px; line-height: 1.5; margin: 0 0 18px 0;">Here's your estimated tax position. Please review it carefully to understand your expected tax obligations and what may be available for you to spend.</p>
                            
                            <!-- Tax Breakdown - stacked single-column rows -->
                            <table role="presentation" cellpadding="0" cellspacing="0" width="100%" style="border-collapse: collapse;">
                                
                                <!-- Profit Row -->
                                <tr>
                                    <td style="padding: 0;">
                                        <table role="presentation" cellpadding="0" cellspacing="0" width="100%" style="border-collapse: collapse;">
                                            <tr>
                                                <td style="padding: 12px 16px; color: #ffffff; font-weight: bold; background-color: #c9a84c; font-size: 13px; line-height: 1.3; border-radius: 6px 0 0 0;">{profit_period}</td>
                                                <td style="padding: 12px 16px; color: #ffffff; text-align: right; font-size: 15px; font-weight: bold; background-color: #c9a84c; line-height: 1.3; border-radius: 0 6px 0 0;" width="40%">NZ${record['profit']:,.2f}</td>
                                            </tr>
                                        </table>
                                    </td>
                                </tr>
                                
                                <!-- Income Tax Row -->
                                <tr>
                                    <td style="padding: 0;">
                                        <table role="presentation" cellpadding="0" cellspacing="0" width="100%" style="border-collapse: collapse;">
                                            <tr>
                                                <td style="padding: 10px 16px; color: #333333; font-weight: bold; background-color: #fdf8e8; border-bottom: 1px solid #f0d77b; font-size: 14px; line-height: 1.3;">YTD Income Tax Estimate</td>
                                                <td style="padding: 10px 16px; color: #0078C8; text-align: right; font-size: 14px; font-weight: bold; background-color: #fdf8e8; border-bottom: 1px solid #f0d77b; line-height: 1.3;" width="40%">${record['income_tax']:,.2f}</td>
                                            </tr>
                                        </table>
                                    </td>
                                </tr>
                                
                                <!-- ACC Levy Row -->
                                <tr>
                                    <td style="padding: 0;">
                                        <table role="presentation" cellpadding="0" cellspacing="0" width="100%" style="border-collapse: collapse;">
                                            <tr>
                                                <td style="padding: 10px 16px; color: #333333; font-weight: bold; background-color: #ffffff; border-bottom: 1px solid #e0e0e0; font-size: 14px; line-height: 1.3;">YTD ACC Earners Levy</td>
                                                <td style="padding: 10px 16px; color: #0078C8; text-align: right; font-size: 14px; font-weight: bold; background-color: #ffffff; border-bottom: 1px solid #e0e0e0; line-height: 1.3;" width="40%">${record['acc_levy']:,.2f}</td>
                                            </tr>
                                        </table>
                                    </td>
                                </tr>
                                
                                <!-- Total Tax Row -->
                                <tr>
                                    <td style="padding: 0;">
                                        <table role="presentation" cellpadding="0" cellspacing="0" width="100%" style="border-collapse: collapse;">
                                            <tr>
                                                <td style="padding: 12px 16px; color: #ffffff; font-weight: bold; background-color: #0078C8; font-size: 14px; line-height: 1.3;">Total YTD Income Tax and ACC Levies</td>
                                                <td style="padding: 12px 16px; color: #ffffff; text-align: right; font-size: 15px; font-weight: bold; background-color: #0078C8; line-height: 1.3;" width="40%">${record['total_deductions']:,.2f}</td>
                                            </tr>
                                        </table>
                                    </td>
                                </tr>
                                
                                {tax_paid_html}
                                
                            </table>
                            
                            {tax_due_callout}
                            
                            {bracket_section_html}
                            
                            <!-- After Tax Income / Effective Rate -->
                            <table role="presentation" cellpadding="0" cellspacing="0" width="100%" style="border-collapse: collapse;">
                                <tr>
                                    <td style="padding: 10px 0 4px 0;">
                                        <table role="presentation" cellpadding="0" cellspacing="0" width="100%" style="border-collapse: collapse; background: #f0f4f8; border: 1px solid #c8d6e5; border-radius: 6px;">
                                            <tr>
                                                <td style="padding: 10px 16px;">
                                                    <table role="presentation" cellpadding="0" cellspacing="0" width="100%" style="border-collapse: collapse;">
                                                        <tr>
                                                            <td style="font-size: 13px; color: #555; padding: 4px 0;">After Tax Income</td>
                                                            <td style="font-size: 14px; font-weight: 700; color: #c9a84c; text-align: right; padding: 4px 0;">NZ${after_tax:,.2f}</td>
                                                        </tr>
                                                        <tr>
                                                            <td style="font-size: 12px; color: #888; padding: 2px 0;">Effective Tax Rate</td>
                                                            <td style="font-size: 12px; color: #888; text-align: right; padding: 2px 0;">{effective_rate:.1f}%</td>
                                                        </tr>
                                                    </table>
                                                </td>
                                            </tr>
                                        </table>
                                    </td>
                                </tr>
                            </table>
                            
                            <!-- Weekly Spending Card -->
                            <table role="presentation" cellpadding="0" cellspacing="0" width="100%" style="border-collapse: collapse;">
                                <tr>
                                    <td style="padding: 8px 0;">
                                        <table role="presentation" cellpadding="0" cellspacing="0" width="100%" style="border-collapse: collapse; background-color: #e3f2fd; border: 2px solid #42a5f5; border-radius: 8px;">
                                            <tr>
                                                <td style="padding: 16px 16px 12px 16px;">
                                                    <p style="color: #1565c0; font-size: 11px; margin: 0 0 10px 0; font-weight: bold; text-transform: uppercase; letter-spacing: 0.5px; line-height: 1.3;">Weekly Spending Available</p>
                                                    <table role="presentation" cellpadding="0" cellspacing="0" width="100%" style="border-collapse: collapse;">
                                                        <tr>
                                                            <td style="padding: 4px 0; font-size: 12px; color: #555;">After Tax Income</td>
                                                            <td style="padding: 4px 0; font-size: 12px; color: #333; font-weight: 600; text-align: right;">NZ${after_tax:,.2f}</td>
                                                        </tr>
                                                        <tr>
                                                            <td style="padding: 4px 0; font-size: 12px; color: #555;">Period</td>
                                                            <td style="padding: 4px 0; font-size: 12px; color: #333; font-weight: 600; text-align: right;">{weekly_period_label}</td>
                                                        </tr>
                                                        <tr>
                                                            <td style="padding: 4px 0; font-size: 12px; color: #555;">Calculation</td>
                                                            <td style="padding: 4px 0; font-size: 12px; color: #333; font-weight: 600; text-align: right;">${after_tax:,.2f} &divide; {period_weeks_display} weeks</td>
                                                        </tr>
                                                    </table>
                                                    <div style="border-top: 2px solid #42a5f5; margin-top: 10px; padding-top: 10px; text-align: center;">
                                                        <p style="color: #0d47a1; font-size: 26px; font-weight: bold; margin: 0; line-height: 1.2;">NZ${weekly_spending:,.2f}/wk</p>
                                                        <p style="color: #1565c0; font-size: 11px; margin: 6px 0 0 0; line-height: 1.4;">The most you should spend each week to stay on track.</p>
                                                    </div>
                                                </td>
                                            </tr>
                                        </table>
                                    </td>
                                </tr>
                            </table>
                            
                            <!-- YTD Explainer -->
                            <table role="presentation" cellpadding="0" cellspacing="0" width="100%" style="border-collapse: collapse;">
                                <tr>
                                    <td style="padding: 12px 0 0 0;">
                                        <table role="presentation" cellpadding="0" cellspacing="0" width="100%" style="border-collapse: collapse; background-color: #f0f4f8; border: 1px solid #c8d6e5; border-radius: 8px;">
                                            <tr>
                                                <td style="padding: 16px;">
                                                    <p style="color: #333; font-size: 13px; font-weight: 700; margin: 0 0 8px 0;">What does YTD mean in this report?</p>
                                                    <p style="color: #555; font-size: 12px; line-height: 1.6; margin: 0 0 10px 0;">
                                                        YTD stands for <strong>Year to Date</strong>. All figures in this report are based on your cumulative profit for the period:
                                                    </p>
                                                    <p style="color: #0d47a1; font-size: 15px; font-weight: 700; margin: 0 0 10px 0; text-align: center; padding: 10px; background: #e3f2fd; border-radius: 6px;">
                                                        {start_display} &ndash; {end_display}
                                                    </p>
                                                    <p style="color: #555; font-size: 12px; line-height: 1.6; margin: 0;">
                                                        This means the income tax and ACC levy estimates above reflect your <strong>total earnings from {start_display} to {end_display}</strong>, not just a single month or quarter. As your profit grows throughout the year, these estimates will change and your tax bracket may shift upward.
                                                    </p>
                                                </td>
                                            </tr>
                                        </table>
                                    </td>
                                </tr>
                            </table>
                            
                            <!-- Reminder -->
                            <table role="presentation" cellpadding="0" cellspacing="0" width="100%" style="border-collapse: collapse;">
                                <tr>
                                    <td style="padding: 12px 0 0 0;">
                                        <table role="presentation" cellpadding="0" cellspacing="0" width="100%" style="border-collapse: collapse; background-color: #fff3cd; border-radius: 6px;">
                                            <tr>
                                                <td style="padding: 14px 16px;">
                                                    <p style="color: #856404; font-size: 12px; margin: 0; line-height: 1.5;">
                                                        <strong>Reminder:</strong> Profit does not equal spending money. Make sure you've set aside enough for tax before making large purchases or commitments.
                                                    </p>
                                                </td>
                                            </tr>
                                        </table>
                                    </td>
                                </tr>
                            </table>
                            
                            <p style="color: #aaaaaa; font-size: 10px; margin: 14px 0 0 0; line-height: 1.4;">
                                ACC Levy: $1.45 per $100 of liable earnings (max $152,790).
                            </p>
                        </td>
                    </tr>
                    
                    <!-- Footer -->
                    <tr>
                        <td style="background-color: #c9a84c; padding: 16px; text-align: center;">
                            <p style="color: #333333; margin: 0; font-size: 11px; line-height: 1.4;">NZ Taxation | info@nztaxation.nz</p>
                            <p style="color: #333333; margin: 10px 0 0 0; font-size: 10px; line-height: 1.5; text-align: left;">
                                <strong style="color: #000000;">Important disclaimer:</strong><br>
                                This tax position is an estimate only and is based on the information available at the time of preparation. It is not a final tax calculation and may change as figures are updated, transactions are adjusted, or additional information becomes available. The purpose of this update is to give you a practical indication of how much you are effectively earning after tax, rather than a precise or final amount payable.
                            </p>
                        </td>
                    </tr>
                    
                </table>
            </td>
        </tr>
        </table>
    </body>
    </html>
    """
    
    # Build tax paid section for plain text
    tax_paid_text = ""
    if has_tax_paid:
        if provisional_tax > 0:
            tax_paid_text += f"\nProvisional Tax Already Paid: -NZ${provisional_tax:,.2f}"
        if withholding_tax > 0:
            tax_paid_text += f"\nWithholding Tax (RWT) Already Paid: -NZ${withholding_tax:,.2f}"
        if residual_tax > 0:
            tax_paid_text += f"\n\n>> TAX STILL DUE AS OF TODAY: NZ${residual_tax:,.2f} <<"
            tax_paid_text += f"\n   Please set this amount aside - it is NOT spending money."
        else:
            tax_paid_text += f"\nTax Refund Expected: NZ${abs(residual_tax):,.2f}"
    
    body_text = f"""Your Income Tax Summary - New Zealand Tax Year {record['tax_year']}

Hi {record['client_name']},

As part of our ongoing service, we provide you with regular updates on your estimated tax position. These updates are intended to help you better understand your overall position and to support more informed budgeting decisions around your personal spending.

Here's your estimated tax position. Please review it carefully to understand your expected tax obligations and what may be available for you to spend.

{profit_period}: NZ${record['profit']:,.2f}
YTD Income Tax Estimate: NZ${record['income_tax']:,.2f}
YTD ACC Earners Levy: NZ${record['acc_levy']:,.2f}
Total YTD Income Tax and ACC Levies: NZ${record['total_deductions']:,.2f}{tax_paid_text}

WEEKLY SPENDING AVAILABLE
{weekly_period_label}
NZ${weekly_spending:,.2f} per week
This is the maximum you should be spending each week.
Going over this means you may not have enough to cover your tax obligations.

A friendly reminder: Your profit is not the same as your spending money.
Please make sure you've set aside enough to cover your tax obligations
before making large purchases or commitments.

---
NZ Taxation | info@nztaxation.nz

Important disclaimer:
This tax position is an estimate only and is based on the information available at the time of preparation. It is not a final tax calculation and may change as figures are updated, transactions are adjusted, or additional information becomes available. The purpose of this update is to give you a practical indication of how much you are effectively earning after tax, rather than a precise or final amount payable.
"""
    
    return EmailPreviewResponse(
        subject=subject,
        to=record['client_email'],
        to_name=record['client_name'],
        body_html=body_html,
        body_text=body_text
    )

async def send_email_via_graph(to_email: str, to_name: str, subject: str, body_html: str) -> dict:
    """Send email using Microsoft Graph API."""
    global graph_client
    
    if not graph_client:
        return {
            "success": False,
            "error": "Microsoft Graph client not configured",
            "mock": True
        }
    
    if not EMAIL_FROM_ADDRESS:
        return {
            "success": False,
            "error": "Email from address not configured",
            "mock": True
        }
    
    try:
        # Build message
        message = Message()
        message.subject = subject
        
        # Set body
        body = ItemBody()
        body.content_type = BodyType.Html
        body.content = body_html
        message.body = body
        
        # Set recipient
        to_recipient = Recipient()
        email_address = EmailAddress()
        email_address.address = to_email
        email_address.name = to_name
        to_recipient.email_address = email_address
        message.to_recipients = [to_recipient]
        
        # Create request body
        request_body = SendMailPostRequestBody()
        request_body.message = message
        request_body.save_to_sent_items = True
        
        # Send email
        await graph_client.users.by_user_id(EMAIL_FROM_ADDRESS).send_mail.post(request_body)
        
        logging.info(f"Email sent successfully to {to_email}")
        return {
            "success": True,
            "message": f"Email sent to {to_email}",
            "mock": False
        }
        
    except Exception as e:
        logging.error(f"Failed to send email to {to_email}: {str(e)}")
        return {
            "success": False,
            "error": str(e),
            "mock": False
        }

# API Routes
@api_router.get("/")
async def root():
    return {
        "message": "NZTaxation Calculator API",
        "version": "2.0.0",
        "email_configured": graph_client is not None
    }

@api_router.get("/tax-brackets")
async def get_tax_brackets():
    """Get current NZ tax brackets and ACC levy rates."""
    return {
        "tax_year": CURRENT_TAX_BRACKETS["year"],
        "effective_from": CURRENT_TAX_BRACKETS["effective_from"],
        "effective_to": CURRENT_TAX_BRACKETS["effective_to"],
        "income_tax_brackets": [
            {
                "range": f"${b['min']:,} - ${b['max']:,}" if b['max'] else f"${b['min']:,}+",
                "rate": f"{b['rate'] * 100}%"
            }
            for b in CURRENT_TAX_BRACKETS["brackets"]
        ],
        "acc_levy": {
            "rate": f"${CURRENT_ACC_RATES['earners_levy_rate']} per $100",
            "max_earnings": f"${CURRENT_ACC_RATES['max_liable_earnings']:,}",
            "description": CURRENT_ACC_RATES["description"]
        }
    }

@api_router.get("/download-template")
async def download_template():
    """Generate and download Excel template for bulk tax calculations."""
    try:
        import openpyxl
        from openpyxl.styles import Font, PatternFill, Alignment, Border, Side
        
        wb = openpyxl.Workbook()
        ws = wb.active
        ws.title = "Client Tax Data"
        
        header_font = Font(bold=True, color="FFFFFF", size=12)
        header_fill = PatternFill(start_color="1a5f2a", end_color="1a5f2a", fill_type="solid")
        border = Border(
            left=Side(style='thin'),
            right=Side(style='thin'),
            top=Side(style='thin'),
            bottom=Side(style='thin')
        )
        
        headers = ["Client Name", "Client Email", "Annual Profit (NZD)", "Provisional Tax Paid", "Withholding Tax (RWT)"]
        for col, header in enumerate(headers, 1):
            cell = ws.cell(row=1, column=col, value=header)
            cell.font = header_font
            cell.fill = header_fill
            cell.alignment = Alignment(horizontal='center')
            cell.border = border
        
        sample_data = [
            ["John Smith", "john.smith@example.com", 85000, 10000, 2000],
            ["Jane Doe", "jane.doe@example.com", 120000, 15000, 0],
            ["Bob Wilson", "bob.wilson@example.com", 55000, 0, 0],
        ]
        
        for row_num, row_data in enumerate(sample_data, 2):
            for col_num, value in enumerate(row_data, 1):
                cell = ws.cell(row=row_num, column=col_num, value=value)
                cell.border = border
                if col_num >= 3:
                    cell.number_format = '#,##0.00'
        
        ws.column_dimensions['A'].width = 25
        ws.column_dimensions['B'].width = 35
        ws.column_dimensions['C'].width = 22
        ws.column_dimensions['D'].width = 22
        ws.column_dimensions['E'].width = 22
        
        ws2 = wb.create_sheet("Instructions")
        instructions = [
            ["NZTaxation Calculator - Instructions"],
            [""],
            ["How to use this template:"],
            ["1. Fill in client details in the 'Client Tax Data' sheet"],
            ["2. Column A: Client's full name"],
            ["3. Column B: Client's email address"],
            ["4. Column C: Annual profit amount in NZD"],
            ["5. Column D: Provisional tax already paid (optional, enter 0 if none)"],
            ["6. Column E: Withholding tax / RWT already paid (optional, enter 0 if none)"],
            ["7. Upload this file to the Tax Calculator app"],
            ["8. Review calculations and send emails to clients"],
            [""],
            ["Tax Year: 2026/2027 (1 April 2026 - 31 March 2027)"],
            [""],
            ["Income Tax Brackets:"],
            ["$0 - $15,600: 10.5%"],
            ["$15,601 - $53,500: 17.5%"],
            ["$53,501 - $78,100: 30%"],
            ["$78,101 - $180,000: 33%"],
            ["$180,001+: 39%"],
            [""],
            ["ACC Earners' Levy:"],
            ["Rate: $1.45 per $100 of liable earnings"],
            ["Maximum liable earnings: $152,790"],
        ]
        
        title_font = Font(bold=True, size=14, color="1a5f2a")
        for row_num, row_data in enumerate(instructions, 1):
            cell = ws2.cell(row=row_num, column=1, value=row_data[0] if row_data else "")
            if row_num == 1:
                cell.font = title_font
        
        ws2.column_dimensions['A'].width = 60
        
        output = io.BytesIO()
        wb.save(output)
        output.seek(0)
        
        return StreamingResponse(
            output,
            media_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
            headers={"Content-Disposition": "attachment; filename=NZ_Tax_Calculator_Template.xlsx"}
        )
        
    except ImportError:
        raise HTTPException(status_code=500, detail="openpyxl not installed")

@api_router.post("/calculate", response_model=TaxCalculationResult)
async def calculate_tax_endpoint(request: TaxCalculationRequest):
    """Calculate tax and ACC levy for a given profit amount."""
    return calculate_full_tax(request.profit)

@api_router.post("/bulk-calculate")
async def bulk_calculate(data: BulkCalculationRequest):
    """Calculate tax for multiple clients from uploaded Excel data."""
    results = []
    batch_id = str(uuid.uuid4())
    
    for client in data.clients:
        try:
            name = client.get("client_name", "").strip()
            email = client.get("client_email", "").strip()
            profit = float(client.get("profit", 0))
            provisional_tax = float(client.get("provisional_tax", 0))
            withholding_tax = float(client.get("withholding_tax", 0))
            as_of_date = client.get("as_of_date", None)
            period_start_date = client.get("period_start_date", None)
            gst_frequency = client.get("gst_frequency", "2-monthly")
            
            if not name or not email or profit <= 0:
                continue
            
            tax_result = calculate_full_tax(profit)
            
            total_tax_paid = round(provisional_tax + withholding_tax, 2)
            residual_tax = round(tax_result.total_deductions - total_tax_paid, 2)
            
            record = TaxCalculationRecord(
                client_name=name,
                client_email=email,
                profit=profit,
                income_tax=tax_result.income_tax,
                acc_levy=tax_result.acc_levy,
                total_deductions=tax_result.total_deductions,
                after_tax_income=tax_result.after_tax_income,
                effective_rate=tax_result.effective_total_rate,
                tax_year=tax_result.tax_year,
                provisional_tax=provisional_tax,
                withholding_tax=withholding_tax,
                total_tax_paid=total_tax_paid,
                residual_tax=residual_tax,
                as_of_date=as_of_date,
                period_start_date=period_start_date,
                gst_frequency=gst_frequency,
                batch_id=batch_id
            )
            
            await db.calculations.insert_one(record.dict())
            results.append(record.dict())
            
        except Exception as e:
            logging.error(f"Error processing client {client}: {e}")
            continue
    
    return {
        "success": True,
        "batch_id": batch_id,
        "processed": len(results),
        "calculations": results
    }

@api_router.get("/calculations", response_model=List[TaxCalculationRecord])
async def get_calculations():
    """Get all tax calculation records."""
    calculations = await db.calculations.find().sort("created_at", -1).to_list(100)
    return [TaxCalculationRecord(**calc) for calc in calculations]

@api_router.get("/calculations/{calculation_id}", response_model=TaxCalculationRecord)
async def get_calculation(calculation_id: str):
    """Get a specific tax calculation by ID."""
    calculation = await db.calculations.find_one({"id": calculation_id})
    if not calculation:
        raise HTTPException(status_code=404, detail="Calculation not found")
    return TaxCalculationRecord(**calculation)

@api_router.delete("/calculations/{calculation_id}")
async def delete_calculation(calculation_id: str):
    """Delete a tax calculation record."""
    result = await db.calculations.delete_one({"id": calculation_id})
    if result.deleted_count == 0:
        raise HTTPException(status_code=404, detail="Calculation not found")
    return {"message": "Calculation deleted successfully"}

@api_router.delete("/calculations")
async def delete_all_calculations():
    """Delete all tax calculation records."""
    result = await db.calculations.delete_many({})
    return {"success": True, "deleted_count": result.deleted_count}

@api_router.get("/calculations/{calculation_id}/email-preview", response_model=EmailPreviewResponse)
async def get_email_preview(calculation_id: str):
    """Get email preview for a calculation."""
    calculation = await db.calculations.find_one({"id": calculation_id})
    if not calculation:
        raise HTTPException(status_code=404, detail="Calculation not found")
    
    return generate_email_content(calculation)

@api_router.post("/calculations/{calculation_id}/send-email")
async def send_email(calculation_id: str):
    """Send email to client via Microsoft Outlook."""
    calculation = await db.calculations.find_one({"id": calculation_id})
    if not calculation:
        raise HTTPException(status_code=404, detail="Calculation not found")
    
    email_content = generate_email_content(calculation)
    
    # Send via Microsoft Graph
    result = await send_email_via_graph(
        to_email=email_content.to,
        to_name=email_content.to_name,
        subject=email_content.subject,
        body_html=email_content.body_html
    )
    
    if result["success"]:
        await db.calculations.update_one(
            {"id": calculation_id},
            {"$set": {"email_sent": True}}
        )
    
    return {
        "success": result["success"],
        "message": result.get("message", result.get("error", "Unknown error")),
        "email_preview": email_content.dict(),
        "is_mock": result.get("mock", False)
    }

@api_router.post("/send-bulk-emails")
async def send_bulk_emails(calculation_ids: List[str]):
    """Send emails to multiple clients via Microsoft Outlook."""
    sent_count = 0
    failed_count = 0
    errors = []
    
    for calc_id in calculation_ids:
        try:
            calculation = await db.calculations.find_one({"id": calc_id})
            if not calculation:
                errors.append({"id": calc_id, "error": "Not found"})
                failed_count += 1
                continue
            
            email_content = generate_email_content(calculation)
            
            result = await send_email_via_graph(
                to_email=email_content.to,
                to_name=email_content.to_name,
                subject=email_content.subject,
                body_html=email_content.body_html
            )
            
            if result["success"]:
                await db.calculations.update_one(
                    {"id": calc_id},
                    {"$set": {"email_sent": True}}
                )
                sent_count += 1
            else:
                errors.append({"id": calc_id, "error": result.get("error", "Unknown error")})
                failed_count += 1
                
        except Exception as e:
            errors.append({"id": calc_id, "error": str(e)})
            failed_count += 1
    
    return {
        "success": failed_count == 0,
        "message": f"Sent {sent_count} email(s), {failed_count} failed",
        "sent_count": sent_count,
        "failed_count": failed_count,
        "errors": errors if errors else None
    }

@api_router.get("/email-status")
async def get_email_status():
    """Check if email sending is configured."""
    return {
        "configured": graph_client is not None,
        "from_address": EMAIL_FROM_ADDRESS if EMAIL_FROM_ADDRESS else None
    }

# ==================== XERO PRACTICE MANAGER ENDPOINTS ====================

@api_router.get("/xero/status")
async def get_xero_status():
    """Get Xero connection status."""
    is_connected = xero_tokens.get("access_token") is not None or xero_connection_state["connected"]
    
    return {
        "connected": is_connected,
        "organisation_name": xero_tokens.get("organisation_name") or xero_connection_state["organisation_name"],
        "tenant_id": xero_tokens.get("tenant_id") or xero_connection_state["tenant_id"],
        "connected_at": xero_connection_state["connected_at"],
        "is_demo": xero_connection_state.get("is_demo", False),
        "xero_configured": bool(XERO_CLIENT_ID and XERO_CLIENT_SECRET)
    }

@api_router.get("/xero/auth-url")
async def get_xero_auth_url():
    """Get the Xero OAuth2 authorization URL."""
    if not XERO_CLIENT_ID:
        raise HTTPException(status_code=500, detail="Xero credentials not configured")
    
    # Generate state for CSRF protection
    state = str(uuid.uuid4())
    
    # New granular scopes for apps created after March 2026
    # accounting.contacts.read - to fetch contacts/clients
    # accounting.reports.profitandloss.read - to fetch P&L data
    scopes = "openid profile email offline_access accounting.contacts.read"
    
    auth_url = (
        f"{XERO_AUTH_URL}?"
        f"response_type=code&"
        f"client_id={XERO_CLIENT_ID}&"
        f"redirect_uri={XERO_REDIRECT_URI}&"
        f"scope={scopes}&"
        f"state={state}"
    )
    
    return {
        "auth_url": auth_url,
        "state": state
    }

@api_router.get("/xero/callback")
async def xero_callback(code: str = Query(None), state: str = Query(None), error: str = Query(None)):
    """Handle Xero OAuth2 callback."""
    global xero_tokens, xero_connection_state
    
    if error:
        # Redirect to frontend with error
        return RedirectResponse(url=f"https://real-time-tax.preview.emergentagent.com?xero_error={error}")
    
    if not code:
        return RedirectResponse(url="https://real-time-tax.preview.emergentagent.com?xero_error=no_code")
    
    try:
        # Exchange code for tokens
        async with httpx.AsyncClient() as client:
            auth_string = base64.b64encode(f"{XERO_CLIENT_ID}:{XERO_CLIENT_SECRET}".encode()).decode()
            
            response = await client.post(
                XERO_TOKEN_URL,
                headers={
                    "Authorization": f"Basic {auth_string}",
                    "Content-Type": "application/x-www-form-urlencoded"
                },
                data={
                    "grant_type": "authorization_code",
                    "code": code,
                    "redirect_uri": XERO_REDIRECT_URI
                }
            )
            
            if response.status_code != 200:
                logging.error(f"Token exchange failed: {response.text}")
                return RedirectResponse(url=f"https://real-time-tax.preview.emergentagent.com?xero_error=token_exchange_failed")
            
            token_data = response.json()
            xero_tokens["access_token"] = token_data["access_token"]
            xero_tokens["refresh_token"] = token_data.get("refresh_token")
            xero_tokens["expires_at"] = datetime.utcnow() + timedelta(seconds=token_data.get("expires_in", 1800))
            
            # Get connections to find tenant ID
            connections_response = await client.get(
                XERO_CONNECTIONS_URL,
                headers={"Authorization": f"Bearer {xero_tokens['access_token']}"}
            )
            
            if connections_response.status_code == 200:
                connections = connections_response.json()
                if connections:
                    # Use the first connection
                    xero_tokens["tenant_id"] = connections[0]["tenantId"]
                    xero_tokens["organisation_name"] = connections[0].get("tenantName", "Xero Organisation")
                    
                    xero_connection_state["connected"] = True
                    xero_connection_state["organisation_name"] = xero_tokens["organisation_name"]
                    xero_connection_state["tenant_id"] = xero_tokens["tenant_id"]
                    xero_connection_state["connected_at"] = datetime.utcnow().isoformat()
                    xero_connection_state["is_demo"] = False
            
            logging.info(f"Successfully connected to Xero: {xero_tokens.get('organisation_name')}")
            await save_xero_tokens_to_db()
            return RedirectResponse(url="https://real-time-tax.preview.emergentagent.com?xero_success=true")
            
    except Exception as e:
        logging.error(f"Xero callback error: {e}")
        return RedirectResponse(url=f"https://real-time-tax.preview.emergentagent.com?xero_error={str(e)}")

@api_router.post("/xero/connect")
async def connect_xero(use_demo: bool = False):
    """
    Connect to Xero - either redirect to OAuth or use demo mode.
    """
    global xero_connection_state
    
    if use_demo:
        # Use demo mode with mock data
        xero_connection_state["connected"] = True
        xero_connection_state["organisation_name"] = "NZ Taxation Practice (Demo)"
        xero_connection_state["tenant_id"] = "demo-tenant-" + str(uuid.uuid4())[:8]
        xero_connection_state["connected_at"] = datetime.utcnow().isoformat()
        xero_connection_state["is_demo"] = True

        await save_xero_tokens_to_db()

        return {
            "success": True,
            "message": "Connected to Xero (Demo Mode)",
            "organisation_name": xero_connection_state["organisation_name"],
            "is_demo": True
        }
    
    # Return auth URL for real OAuth flow
    if not XERO_CLIENT_ID:
        raise HTTPException(status_code=500, detail="Xero credentials not configured")
    
    state = str(uuid.uuid4())
    # New granular scopes for apps created after March 2026
    scopes = "openid profile email offline_access accounting.contacts.read"
    
    auth_url = (
        f"{XERO_AUTH_URL}?"
        f"response_type=code&"
        f"client_id={XERO_CLIENT_ID}&"
        f"redirect_uri={XERO_REDIRECT_URI}&"
        f"scope={scopes}&"
        f"state={state}"
    )
    
    return {
        "success": True,
        "auth_url": auth_url,
        "message": "Redirect to auth_url to connect to Xero"
    }

@api_router.post("/xero/disconnect")
async def disconnect_xero():
    """Disconnect from Xero."""
    global xero_tokens, xero_connection_state
    
    xero_tokens = {
        "access_token": None,
        "refresh_token": None,
        "expires_at": None,
        "tenant_id": None,
        "organisation_name": None
    }
    
    xero_connection_state = {
        "connected": False,
        "organisation_name": None,
        "tenant_id": None,
        "connected_at": None,
        "is_demo": False
    }

    await clear_xero_tokens_from_db()

    return {
        "success": True,
        "message": "Disconnected from Xero"
    }

@api_router.get("/xero/clients")
async def get_xero_clients():
    """
    Get clients from Xero.
    Uses real API if connected, otherwise uses demo data.
    """
    # Check if using demo mode
    if xero_connection_state.get("is_demo"):
        # Return mock data
        clients = []
        for client in MOCK_XERO_CLIENTS:
            clients.append({
                "id": client["id"],
                "name": client["name"],
                "email": client["email"],
                "contact_name": client["contact_name"],
                "tax_number": client["tax_number"],
                "industry": client["industry"],
                "financial_year_end": client["financial_year_end"],
                "financials": {
                    "revenue": client["revenue"],
                    "expenses": client["expenses"],
                    "profit": client["profit"]
                }
            })
        
        return {
            "success": True,
            "organisation": xero_connection_state["organisation_name"],
            "client_count": len(clients),
            "clients": clients,
            "is_demo": True
        }
    
    # Check if connected to real Xero
    if not xero_tokens.get("access_token"):
        raise HTTPException(status_code=401, detail="Not connected to Xero. Please connect first.")
    
    try:
        # Try to get contacts from Xero Accounting API
        # Fetch all contacts, not just customers
        response = await make_xero_request(
            "GET",
            "https://api.xero.com/api.xro/2.0/Contacts"
        )
        
        logging.info(f"Xero API response status: {response.status_code}")
        
        response_text = response.text
        logging.info(f"Xero API response body (first 500 chars): {response_text[:500]}")
        
        if response.status_code != 200:
            logging.error(f"Failed to fetch Xero contacts: {response_text}")
            return {
                "success": False,
                "error": f"Xero API returned status {response.status_code}",
                "detail": response_text[:500],
                "clients": []
            }
        
        # Try to parse JSON
        try:
            data = response.json()
        except Exception as json_error:
            logging.error(f"Failed to parse Xero response as JSON: {json_error}")
            return {
                "success": False,
                "error": "Invalid JSON response from Xero",
                "detail": response_text[:500],
                "clients": []
            }
        
        contacts = data.get("Contacts", [])
        logging.info(f"Total Xero contacts returned: {len(contacts)}")
        
        # Filter contacts to only include real clients/business contacts
        # Exclude system accounts (revenue accounts, expense accounts, etc.)
        # A real client typically has IsCustomer=true, IsSupplier=true, or has an email/phone
        clients = []
        skipped = []
        for contact in contacts:
            is_customer = contact.get("IsCustomer", False)
            is_supplier = contact.get("IsSupplier", False)
            has_email = bool(contact.get("EmailAddress", ""))
            contact_status = contact.get("ContactStatus", "")
            name = contact.get("Name", "Unknown")
            
            # Include if: is a customer, is a supplier, or has an email address
            # This filters out system/account contacts that are neither
            if is_customer or is_supplier or has_email:
                clients.append({
                    "id": contact.get("ContactID"),
                    "name": name,
                    "email": contact.get("EmailAddress", ""),
                    "contact_name": (contact.get("FirstName", "") + " " + contact.get("LastName", "")).strip(),
                    "tax_number": contact.get("TaxNumber", ""),
                    "industry": "Customer" if is_customer else ("Supplier" if is_supplier else "Contact"),
                    "is_customer": is_customer,
                    "is_supplier": is_supplier,
                    "financial_year_end": "2027-03-31",
                    "financials": {
                        "revenue": 0,
                        "expenses": 0,
                        "profit": 0
                    }
                })
            else:
                skipped.append(name)
        
        logging.info(f"Filtered to {len(clients)} client contacts, skipped {len(skipped)} system/account contacts")
        if skipped:
            logging.info(f"Skipped contacts: {skipped[:10]}...")  # Log first 10
        
        return {
            "success": True,
            "organisation": xero_tokens.get("organisation_name"),
            "client_count": len(clients),
            "total_contacts": len(contacts),
            "filtered_out": len(skipped),
            "clients": clients,
            "is_demo": False,
            "note": "Showing customers, suppliers, and contacts with email. Profit data needs to be entered manually."
        }
        
    except HTTPException:
        raise
    except Exception as e:
        logging.error(f"Error fetching Xero clients: {e}")
        import traceback
        logging.error(traceback.format_exc())
        raise HTTPException(status_code=500, detail=str(e))

@api_router.get("/xero/clients/{client_id}/financials")
async def get_xero_client_financials(client_id: str):
    """
    Get detailed financials for a specific Xero client.
    In production, this would fetch P&L data from Xero.
    """
    if not xero_connection_state["connected"]:
        raise HTTPException(status_code=401, detail="Not connected to Xero")
    
    # Find the mock client
    client = next((c for c in MOCK_XERO_CLIENTS if c["id"] == client_id), None)
    if not client:
        raise HTTPException(status_code=404, detail="Client not found")
    
    return {
        "success": True,
        "client_id": client_id,
        "client_name": client["name"],
        "financial_year": "2026/2027",
        "profit_and_loss": {
            "revenue": client["revenue"],
            "expenses": client["expenses"],
            "gross_profit": client["profit"],
            "net_profit": client["profit"]
        },
        "is_demo": True
    }

@api_router.post("/xero/import-clients")
async def import_xero_clients(client_ids: List[str] = None):
    """
    Import selected clients from Xero and calculate their taxes.
    If client_ids is None, import all clients.
    """
    if not xero_connection_state["connected"]:
        raise HTTPException(status_code=401, detail="Not connected to Xero")
    
    # Filter clients if specific IDs provided
    if client_ids:
        clients_to_import = [c for c in MOCK_XERO_CLIENTS if c["id"] in client_ids]
    else:
        clients_to_import = MOCK_XERO_CLIENTS
    
    if not clients_to_import:
        raise HTTPException(status_code=400, detail="No clients to import")
    
    results = []
    batch_id = str(uuid.uuid4())
    
    for client in clients_to_import:
        try:
            profit = client["profit"]
            tax_result = calculate_full_tax(profit)
            
            record = TaxCalculationRecord(
                client_name=client["name"],
                client_email=client["email"],
                profit=profit,
                income_tax=tax_result.income_tax,
                acc_levy=tax_result.acc_levy,
                total_deductions=tax_result.total_deductions,
                after_tax_income=tax_result.after_tax_income,
                effective_rate=tax_result.effective_total_rate,
                tax_year=tax_result.tax_year,
                batch_id=batch_id
            )
            
            await db.calculations.insert_one(record.dict())
            results.append({
                "client_name": client["name"],
                "client_email": client["email"],
                "xero_id": client["id"],
                "profit": profit,
                "income_tax": tax_result.income_tax,
                "acc_levy": tax_result.acc_levy,
                "total_deductions": tax_result.total_deductions,
                "after_tax_income": tax_result.after_tax_income,
                "effective_rate": tax_result.effective_total_rate,
                "calculation_id": record.id
            })
            
        except Exception as e:
            logging.error(f"Error importing client {client['name']}: {e}")
            continue
    
    return {
        "success": True,
        "message": f"Imported {len(results)} clients from Xero",
        "batch_id": batch_id,
        "imported_count": len(results),
        "calculations": results,
        "is_demo": True
    }


# ==================== JOBS MANAGEMENT ====================

def compute_next_gst_due(gst_frequency: str) -> Optional[str]:
    """Compute next GST due date based on filing frequency and NZ IRD rules."""
    from datetime import date
    today = date.today()
    
    if not gst_frequency or gst_frequency in ('None', '', 'No Taxable Activity in NZ'):
        return None
    
    freq_lower = gst_frequency.lower()
    
    # NZ GST due dates: 28th of month after period end
    if 'monthly' == freq_lower or freq_lower == 'monthly':
        # Monthly: due 28th of following month
        # Current period = last month, due = 28th this month
        due_day = 28
        if today.day <= due_day:
            return date(today.year, today.month, due_day).isoformat()
        else:
            m = today.month + 1
            y = today.year
            if m > 12: m, y = 1, y + 1
            return date(y, m, due_day).isoformat()
    
    elif 'two monthly' in freq_lower:
        # Two Monthly Odd: periods end Jan/Mar/May/Jul/Sep/Nov, due 28th of following month
        odd_months_due = [2, 4, 6, 8, 10, 12]  # Feb/Apr/Jun/Aug/Oct/Dec
        for m in odd_months_due:
            d = date(today.year, m, 28)
            if d >= today:
                return d.isoformat()
        return date(today.year + 1, 2, 28).isoformat()
    
    elif 'six monthly' in freq_lower:
        # Six Monthly Mar/Sep: due 28 Apr and 28 Oct
        apr = date(today.year, 4, 28)
        oct = date(today.year, 10, 28)
        if apr >= today: return apr.isoformat()
        if oct >= today: return oct.isoformat()
        return date(today.year + 1, 4, 28).isoformat()
    
    return None

# Seed default staff on startup
@app.on_event("startup")
async def seed_staff():
    existing = await db.staff.count_documents({})
    if existing == 0:
        await db.staff.insert_many([
            {"id": str(uuid.uuid4()), "name": "Jaime Mariano", "email": "jaime@nztaxation.nz", "active": True, "created_at": datetime.utcnow()},
            {"id": str(uuid.uuid4()), "name": "Michael Amador", "email": "info@nztaxation.nz", "active": True, "created_at": datetime.utcnow()},
        ])
        logging.info("Seeded default staff members")
    else:
        # Ensure existing staff have email fields
        await db.staff.update_one({"name": "Jaime Mariano", "email": {"$exists": False}}, {"$set": {"email": "jaime@nztaxation.nz"}})
        await db.staff.update_one({"name": "Michael Amador", "email": {"$exists": False}}, {"$set": {"email": "info@nztaxation.nz"}})

# --- Staff Endpoints ---

@api_router.get("/staff")
async def list_staff():
    staff = await db.staff.find({"active": True}).to_list(100)
    for s in staff:
        s.pop("_id", None)
    return {"staff": staff}

@api_router.post("/staff")
async def add_staff(data: dict):
    name = data.get("name", "").strip()
    if not name:
        raise HTTPException(status_code=400, detail="Staff name is required")
    email = data.get("email", "").strip()
    staff_doc = {"id": str(uuid.uuid4()), "name": name, "email": email, "active": True, "created_at": datetime.utcnow()}
    await db.staff.insert_one(staff_doc)
    staff_doc.pop("_id", None)
    return {"success": True, "staff": staff_doc}

@api_router.delete("/staff/{staff_id}")
async def remove_staff(staff_id: str):
    result = await db.staff.update_one({"id": staff_id}, {"$set": {"active": False}})
    if result.modified_count == 0:
        raise HTTPException(status_code=404, detail="Staff not found")
    return {"success": True}

# --- Jobs Endpoints ---

@api_router.get("/jobs")
async def list_jobs(status: Optional[str] = None, assigned_to: Optional[str] = None, search: Optional[str] = None, show_archived: bool = False):
    query = {}
    if not show_archived:
        query["is_archived"] = {"$ne": True}
    if status:
        query["status"] = status
    if assigned_to:
        query["assigned_to"] = assigned_to
    if search:
        query["customer_name"] = {"$regex": search, "$options": "i"}
    
    jobs = await db.jobs.find(query).sort([("status_order", 1), ("updated_at", -1)]).to_list(1000)
    for j in jobs:
        j.pop("_id", None)
    
    # Counts
    total = await db.jobs.count_documents({"is_archived": {"$ne": True}})
    new_count = await db.jobs.count_documents({"status": "New", "is_archived": {"$ne": True}})
    wip_high = await db.jobs.count_documents({"status": "WIP-High Priority", "is_archived": {"$ne": True}})
    wip_low = await db.jobs.count_documents({"status": "WIP-Low Priority", "is_archived": {"$ne": True}})
    in_review = await db.jobs.count_documents({"status": "In Review", "is_archived": {"$ne": True}})
    revision = await db.jobs.count_documents({"status": "Revision Needed", "is_archived": {"$ne": True}})
    complete = await db.jobs.count_documents({"status": "Complete", "is_archived": {"$ne": True}})
    awaiting_docs = await db.jobs.count_documents({"status": "Awaiting Client Documents", "is_archived": {"$ne": True}})
    
    return {
        "jobs": jobs,
        "counts": {
            "total": total,
            "new": new_count,
            "wip_high": wip_high,
            "wip_low": wip_low,
            "in_review": in_review,
            "revision": revision,
            "awaiting_docs": awaiting_docs,
            "complete": complete
        }
    }

async def send_job_notification(staff_name: str, job: dict, change_type: str, old_value: str = "", new_value: str = "", notes: str = ""):
    """Send email notification to staff member about a job change."""
    staff_doc = await db.staff.find_one({"name": staff_name, "active": True})
    if not staff_doc or not staff_doc.get("email"):
        logging.info(f"No email found for staff '{staff_name}', skipping notification")
        return
    
    staff_email = staff_doc["email"]
    customer_name = job.get("customer_name", "Unknown")
    job_notes = notes or job.get("notes", "")
    
    if change_type == "assigned":
        subject = f"New Job Assigned: {customer_name}"
        heading = "You've been assigned a new job"
        detail = f"<strong>{customer_name}</strong> has been assigned to you."
        action = "Please review and begin work on this job."
    elif change_type == "status_change":
        subject = f"Job Update: {customer_name} — {new_value}"
        heading = f"Job status changed to {new_value}"
        detail = f"<strong>{customer_name}</strong> has been updated from <em>{old_value}</em> to <strong>{new_value}</strong>."
        if new_value == "Revision Needed":
            action = "This job has been returned for revision. Please review and address any outstanding items."
        elif new_value == "In Review":
            action = "This job is now under review."
        elif new_value == "Complete":
            action = "This job has been marked as complete. Well done!"
        else:
            action = "Please check the job board for details."
    elif change_type == "reassigned":
        subject = f"Job Reassigned to You: {customer_name}"
        heading = "A job has been reassigned to you"
        detail = f"<strong>{customer_name}</strong> has been reassigned to you (previously with {old_value or 'unassigned'})."
        action = "Please review and pick up where it was left off."
    else:
        # General update notification
        subject = f"Job Update: {customer_name}"
        heading = "Job update notification"
        detail = f"There's an update on <strong>{customer_name}</strong> that requires your attention."
        action = "Please check the job board for details."
    
    notes_html = ""
    if job_notes:
        notes_html = f"""
                    <table role="presentation" cellpadding="0" cellspacing="0" width="100%" style="background: #fff8e1; border-left: 3px solid #c9a84c; border-radius: 4px; margin-bottom: 14px;">
                        <tr><td style="padding: 10px 14px;">
                            <p style="font-size: 11px; color: #888; margin: 0 0 4px; font-weight: 600; text-transform: uppercase;">Notes</p>
                            <p style="font-size: 13px; color: #333; margin: 0; line-height: 1.5;">{job_notes}</p>
                        </td></tr>
                    </table>"""
    
    tax_year = job.get("tax_year", "")
    gst_period = job.get("gst_period", "")
    job_type = job.get("job_type", "")
    
    body_html = f"""
    <html><head><meta name="viewport" content="width=device-width, initial-scale=1.0"></head>
    <body style="font-family: Arial, sans-serif; margin: 0; padding: 0; background: #f0f0f0;">
        <table role="presentation" cellpadding="0" cellspacing="0" width="100%" style="background: #f0f0f0;">
        <tr><td align="center" style="padding: 16px 8px;">
            <table role="presentation" cellpadding="0" cellspacing="0" width="100%" style="max-width: 500px; background: white; border-radius: 10px; overflow: hidden;">
                <tr><td style="background: #c9a84c; padding: 20px;">
                    <h2 style="color: #333; margin: 0; font-size: 18px;">{heading}</h2>
                </td></tr>
                <tr><td style="padding: 20px;">
                    <p style="font-size: 14px; color: #333; line-height: 1.5; margin: 0 0 12px;">{detail}</p>
                    <table role="presentation" cellpadding="0" cellspacing="0" width="100%" style="background: #f8f8f8; border-radius: 8px; margin-bottom: 14px;">
                        <tr><td style="padding: 12px 16px;">
                            <p style="font-size: 12px; color: #888; margin: 0 0 4px;">Client</p>
                            <p style="font-size: 14px; color: #333; font-weight: 700; margin: 0;">{customer_name}</p>
                            {"<p style='font-size: 12px; color: #888; margin: 8px 0 4px;'>Type</p><p style='font-size: 13px; color: #333; margin: 0;'>" + job.get('customer_type', '') + "</p>" if job.get('customer_type') else ""}
                            {"<p style='font-size: 12px; color: #888; margin: 8px 0 4px;'>IRD</p><p style='font-size: 13px; color: #333; margin: 0;'>" + job.get('customer_id', '') + "</p>" if job.get('customer_id') else ""}
                            {"<p style='font-size: 12px; color: #888; margin: 8px 0 4px;'>Task</p><p style='font-size: 13px; color: #333; margin: 0;'>" + job_type + "</p>" if job_type else ""}
                            {"<p style='font-size: 12px; color: #888; margin: 8px 0 4px;'>Tax Year</p><p style='font-size: 13px; color: #333; margin: 0;'>" + tax_year + "</p>" if tax_year else ""}
                            {"<p style='font-size: 12px; color: #888; margin: 8px 0 4px;'>GST Period</p><p style='font-size: 13px; color: #333; margin: 0;'>" + gst_period + "</p>" if gst_period else ""}
                        </td></tr>
                    </table>
                    {notes_html}
                    <p style="font-size: 13px; color: #0078C8; font-weight: 600; margin: 0;">{action}</p>
                </td></tr>
                <tr><td style="background: #c9a84c; padding: 12px; text-align: center;">
                    <p style="color: #333; margin: 0; font-size: 11px;">NZ Taxation Job Management</p>
                </td></tr>
            </table>
        </td></tr></table>
    </body></html>
    """
    
    try:
        await send_email_via_graph(staff_email, staff_name, subject, body_html)
        logging.info(f"Notification sent to {staff_name} ({staff_email}): {subject}")
    except Exception as e:
        logging.error(f"Failed to send notification to {staff_name}: {e}")

@api_router.put("/jobs/{job_id}")
async def update_job(job_id: str, data: dict):
    # Fetch current job before update to detect changes
    current_job = await db.jobs.find_one({"id": job_id})
    if not current_job:
        raise HTTPException(status_code=404, detail="Job not found")
    
    update_fields = {}
    status_order_map = {"New": 0, "Revision Needed": 1, "WIP-High Priority": 2, "WIP-Low Priority": 3, "Awaiting Client Documents": 4, "In Review": 5, "Complete": 6}
    
    for field in ["status", "assigned_to", "notes", "job_type", "tax_year", "gst_period"]:
        if field in data:
            update_fields[field] = data[field]
    
    if "status" in update_fields:
        update_fields["status_order"] = status_order_map.get(update_fields["status"], 5)
    
    update_fields["updated_at"] = datetime.utcnow()
    
    await db.jobs.update_one({"id": job_id}, {"$set": update_fields})
    
    return {"success": True}

@api_router.post("/jobs/{job_id}/notify")
async def notify_job_staff(job_id: str, data: dict = {}):
    """Manually send email notification to the assigned staff member about this job."""
    job = await db.jobs.find_one({"id": job_id})
    if not job:
        raise HTTPException(status_code=404, detail="Job not found")
    
    assigned_to = job.get("assigned_to", "")
    if not assigned_to:
        raise HTTPException(status_code=400, detail="No staff assigned to this job")
    
    job.pop("_id", None)
    notes = data.get("notes", job.get("notes", ""))
    change_type = data.get("change_type", "update")
    
    await send_job_notification(assigned_to, job, change_type, notes=notes)
    
    return {"success": True, "notified": assigned_to}

@api_router.put("/jobs/{job_id}/archive")
async def archive_job(job_id: str):
    result = await db.jobs.update_one({"id": job_id}, {"$set": {"is_archived": True, "updated_at": datetime.utcnow()}})
    if result.matched_count == 0:
        raise HTTPException(status_code=404, detail="Job not found")
    return {"success": True}

@api_router.post("/jobs")
async def add_job(data: dict):
    """Add a new client/job manually."""
    name = data.get("customer_name", "").strip()
    if not name:
        raise HTTPException(status_code=400, detail="Customer name is required")
    
    gst_freq = data.get("gst_frequency", "")
    job_doc = {
        "id": str(uuid.uuid4()),
        "customer_id": data.get("customer_id", ""),
        "customer_name": name,
        "customer_type": data.get("customer_type", "Individual"),
        "status": data.get("status", "New"),
        "status_order": 0,
        "assigned_to": data.get("assigned_to", ""),
        "gst_frequency": gst_freq,
        "lodgement_date": data.get("lodgement_date", ""),
        "overdue_inc": data.get("overdue_inc", "No"),
        "overdue_gst": data.get("overdue_gst", "No"),
        "next_gst_due": compute_next_gst_due(gst_freq),
        "notes": data.get("notes", ""),
        "job_type": data.get("job_type", "Income Tax Return"),
        "is_archived": False,
        "created_at": datetime.utcnow(),
        "updated_at": datetime.utcnow(),
    }
    await db.jobs.insert_one(job_doc)
    job_doc.pop("_id", None)
    return {"success": True, "job": job_doc}

@api_router.post("/jobs/upload")
async def upload_client_list(file: UploadFile = File(...)):
    """Upload Excel client list and create jobs."""
    import openpyxl
    
    contents = await file.read()
    wb = openpyxl.load_workbook(io.BytesIO(contents), read_only=True, data_only=True)
    ws = wb.active
    
    rows = list(ws.iter_rows(values_only=True))
    if not rows:
        raise HTTPException(status_code=400, detail="Empty spreadsheet")
    
    headers = [str(h).strip().lower() if h else "" for h in rows[0]]
    
    # Map column indices
    col_map = {}
    for i, h in enumerate(headers):
        if 'customer id' in h: col_map['customer_id'] = i
        elif 'customer name' in h: col_map['customer_name'] = i
        elif 'customer subtype' in h or 'subtype' in h: col_map['customer_type'] = i
        elif 'status' == h: col_map['status_col'] = i
        elif 'current year return lodgement date' in h: col_map['lodgement_date'] = i
        elif 'overdue inc' in h: col_map['overdue_inc'] = i
        elif 'overdue gst' in h: col_map['overdue_gst'] = i
        elif 'gst filing frequency' in h: col_map['gst_frequency'] = i
        elif 'return expected' in h: col_map['return_expected'] = i
    
    status_order_map = {"New": 0, "Revision Needed": 1, "WIP-High Priority": 2, "WIP-Low Priority": 3, "Awaiting Client Documents": 4, "In Review": 5, "Complete": 6}
    imported = 0
    skipped = 0
    
    for row in rows[1:]:
        customer_name = str(row[col_map.get('customer_name', 1)] or "").strip()
        if not customer_name:
            skipped += 1
            continue
        
        customer_id = str(row[col_map.get('customer_id', 0)] or "").strip()
        customer_type = str(row[col_map.get('customer_type', 2)] or "").strip()
        client_status = str(row[col_map.get('status_col', 3)] or "").strip()
        lodgement_raw = row[col_map.get('lodgement_date', 17)] if col_map.get('lodgement_date') is not None else None
        overdue_inc = str(row[col_map.get('overdue_inc', 6)] or "No").strip()
        overdue_gst = str(row[col_map.get('overdue_gst', 7)] or "No").strip()
        gst_freq = str(row[col_map.get('gst_frequency', 24)] or "").strip()
        
        # Parse lodgement date
        lodgement_date = ""
        if lodgement_raw:
            if isinstance(lodgement_raw, datetime):
                lodgement_date = lodgement_raw.strftime("%Y-%m-%d")
            else:
                lodgement_date = str(lodgement_raw).strip()
        
        # Skip withdrawn/inactive
        if client_status and ('withdrawn' in client_status.lower() or 'no longer' in client_status.lower()):
            skipped += 1
            continue
        
        # Check if already exists
        existing = await db.jobs.find_one({"customer_id": customer_id, "customer_name": customer_name})
        if existing:
            skipped += 1
            continue
        
        # Determine job status
        job_status = "Complete" if lodgement_date else "New"
        
        job_doc = {
            "id": str(uuid.uuid4()),
            "customer_id": customer_id,
            "customer_name": customer_name,
            "customer_type": customer_type,
            "status": job_status,
            "status_order": status_order_map.get(job_status, 0),
            "assigned_to": "",
            "gst_frequency": gst_freq,
            "lodgement_date": lodgement_date,
            "overdue_inc": overdue_inc,
            "overdue_gst": overdue_gst,
            "next_gst_due": compute_next_gst_due(gst_freq),
            "notes": "",
            "job_type": "Income Tax Return",
            "is_archived": False,
            "created_at": datetime.utcnow(),
            "updated_at": datetime.utcnow(),
        }
        await db.jobs.insert_one(job_doc)
        imported += 1
    
    wb.close()
    return {"success": True, "imported": imported, "skipped": skipped, "total_rows": len(rows) - 1}


# ==================== PROSAIC INTEGRATION ====================

PROSAIC_API_KEY = os.environ.get("PROSAIC_API_KEY", "")
PROSAIC_BASE_URL = os.environ.get("PROSAIC_BASE_URL", "https://beta.prosaic.works/api/public/v1")

@api_router.get("/prosaic/status")
async def prosaic_status():
    """Check if Prosaic API is configured."""
    return {
        "configured": bool(PROSAIC_API_KEY),
        "base_url": PROSAIC_BASE_URL
    }

@api_router.get("/prosaic/entities")
async def prosaic_entities():
    """Fetch all entities from Prosaic."""
    if not PROSAIC_API_KEY:
        raise HTTPException(status_code=400, detail="Prosaic API key not configured")
    
    try:
        async with httpx.AsyncClient(timeout=30) as client_http:
            response = await client_http.get(
                f"{PROSAIC_BASE_URL}/entities",
                headers={"Authorization": f"Bearer {PROSAIC_API_KEY}"}
            )
            
            if response.status_code != 200:
                raise HTTPException(status_code=response.status_code, detail=f"Prosaic API error: {response.text[:300]}")
            
            data = response.json()
            entities = data.get("data", [])
            
            result = []
            for e in entities:
                clients = e.get("clients", [])
                primary_client = clients[0] if clients else {}
                result.append({
                    "id": e.get("id"),
                    "name": e.get("name"),
                    "type": e.get("type", ""),
                    "client_name": primary_client.get("name", e.get("name")),
                    "client_email": primary_client.get("email", ""),
                    "trading_name": primary_client.get("tradingName", ""),
                })
            
            return {
                "success": True,
                "entity_count": len(result),
                "entities": result
            }
    except httpx.RequestError as exc:
        raise HTTPException(status_code=500, detail=f"Failed to connect to Prosaic: {str(exc)}")

def get_prosaic_period_params(period_type: str, start_date: str = None, end_date: str = None) -> dict:
    """Convert a human-friendly period type into Prosaic API query params.
    
    Prosaic only supports: this-financial-year, last-financial-year, custom.
    For monthly/quarterly periods, we use 'custom' with computed startDate/endDate.
    """
    from datetime import datetime
    import calendar
    
    now = datetime.utcnow()
    
    if period_type in ("this-financial-year", "last-financial-year"):
        return {"periodType": period_type}
    
    # Custom with user-provided dates
    if period_type == "custom" and start_date and end_date:
        return {
            "periodType": "custom",
            "startDate": start_date,
            "endDate": end_date,
        }
    
    if period_type == "this-month":
        start = now.replace(day=1)
        last_day = calendar.monthrange(now.year, now.month)[1]
        end = now.replace(day=last_day)
    elif period_type == "last-month":
        first_of_this_month = now.replace(day=1)
        end = first_of_this_month - timedelta(days=1)
        start = end.replace(day=1)
    elif period_type == "this-quarter":
        quarter_month = ((now.month - 1) // 3) * 3 + 1
        start = now.replace(month=quarter_month, day=1)
        end_month = quarter_month + 2
        last_day = calendar.monthrange(now.year, end_month)[1]
        end = now.replace(month=end_month, day=last_day)
    elif period_type == "last-quarter":
        quarter_month = ((now.month - 1) // 3) * 3 + 1
        end = now.replace(month=quarter_month, day=1) - timedelta(days=1)
        start_month = ((end.month - 1) // 3) * 3 + 1
        start = end.replace(month=start_month, day=1)
    elif period_type == "year-to-date":
        # NZ financial year starts 1 April
        if now.month >= 4:
            start = now.replace(month=4, day=1)
        else:
            start = now.replace(year=now.year - 1, month=4, day=1)
        end = now
    else:
        # Fallback: pass as-is (might fail)
        return {"periodType": period_type}
    
    return {
        "periodType": "custom",
        "startDate": start.strftime("%Y-%m-%d"),
        "endDate": end.strftime("%Y-%m-%d"),
    }

@api_router.get("/prosaic/entities/{entity_id}/profit-loss")
async def prosaic_profit_loss(entity_id: str, period_type: str = "this-financial-year"):
    """Fetch Profit & Loss report for a specific entity."""
    if not PROSAIC_API_KEY:
        raise HTTPException(status_code=400, detail="Prosaic API key not configured")
    
    try:
        period_params = get_prosaic_period_params(period_type)
        async with httpx.AsyncClient(timeout=30) as client_http:
            response = await client_http.get(
                f"{PROSAIC_BASE_URL}/entities/{entity_id}/reports/profit-loss",
                params={
                    **period_params,
                    "comparison": "none",
                    "includeZeroBalances": "false"
                },
                headers={"Authorization": f"Bearer {PROSAIC_API_KEY}"}
            )
            
            if response.status_code != 200:
                raise HTTPException(status_code=response.status_code, detail=f"Prosaic API error: {response.text[:300]}")
            
            data = response.json()
            metadata = data.get("metadata", {})
            totals = data.get("totals", {})
            
            trading_income = float(data.get("tradingIncome", {}).get("total", 0))
            cost_of_sales = float(data.get("costOfSales", {}).get("total", 0))
            other_income = float(data.get("otherIncome", {}).get("total", 0))
            operating_expenses = float(data.get("operatingExpenses", {}).get("total", 0))
            gross_profit = float(totals.get("grossProfit", 0))
            net_profit = float(totals.get("netProfit", 0))
            
            return {
                "success": True,
                "entity_name": metadata.get("entityName"),
                "period": metadata.get("periodDescription"),
                "start_date": metadata.get("startDate"),
                "end_date": metadata.get("endDate"),
                "trading_income": round(trading_income, 2),
                "cost_of_sales": round(cost_of_sales, 2),
                "other_income": round(other_income, 2),
                "operating_expenses": round(operating_expenses, 2),
                "gross_profit": round(gross_profit, 2),
                "net_profit": round(net_profit, 2)
            }
    except httpx.RequestError as exc:
        raise HTTPException(status_code=500, detail=f"Failed to connect to Prosaic: {str(exc)}")

@api_router.get("/prosaic/entities-with-profit")
async def prosaic_entities_with_profit(
    period_type: str = "last-financial-year",
    start_date: Optional[str] = None,
    end_date: Optional[str] = None
):
    """Fetch all entities with their P&L net profit using parallel requests."""
    if not PROSAIC_API_KEY:
        raise HTTPException(status_code=400, detail="Prosaic API key not configured")
    
    import asyncio
    
    try:
        async with httpx.AsyncClient(timeout=30) as client_http:
            # Step 1: Get entities
            ent_response = await client_http.get(
                f"{PROSAIC_BASE_URL}/entities",
                headers={"Authorization": f"Bearer {PROSAIC_API_KEY}"}
            )
            if ent_response.status_code != 200:
                raise HTTPException(status_code=ent_response.status_code, detail="Failed to fetch entities")
            
            entities = ent_response.json().get("data", [])
            
            # Step 2: Fetch P&L for all entities in parallel (batches of 8)
            period_params = get_prosaic_period_params(period_type, start_date, end_date)
            
            async def fetch_pl(entity):
                entity_id = entity.get("id")
                try:
                    pl_response = await client_http.get(
                        f"{PROSAIC_BASE_URL}/entities/{entity_id}/reports/profit-loss",
                        params={
                            **period_params,
                            "comparison": "none",
                            "includeZeroBalances": "false"
                        },
                        headers={"Authorization": f"Bearer {PROSAIC_API_KEY}"}
                    )
                    if pl_response.status_code == 200:
                        pl_data = pl_response.json()
                        return {
                            "net_profit": float(pl_data.get("totals", {}).get("netProfit", 0)),
                            "trading_income": float(pl_data.get("tradingIncome", {}).get("total", 0)),
                            "operating_expenses": float(pl_data.get("operatingExpenses", {}).get("total", 0)),
                            "period": pl_data.get("metadata", {}).get("periodDescription", ""),
                        }
                except Exception:
                    pass
                return {"net_profit": 0, "trading_income": 0, "operating_expenses": 0, "period": ""}
            
            # Process in batches of 8 for speed
            BATCH_SIZE = 8
            pl_results = [None] * len(entities)
            for i in range(0, len(entities), BATCH_SIZE):
                batch = entities[i:i + BATCH_SIZE]
                batch_results = await asyncio.gather(*[fetch_pl(e) for e in batch])
                for j, result in enumerate(batch_results):
                    pl_results[i + j] = result
            
            # Step 3: Combine results
            results = []
            for idx, e in enumerate(entities):
                clients = e.get("clients", [])
                primary_client = clients[0] if clients else {}
                pl = pl_results[idx] or {"net_profit": 0, "trading_income": 0, "operating_expenses": 0, "period": ""}
                
                results.append({
                    "id": e.get("id"),
                    "name": e.get("name"),
                    "type": e.get("type", ""),
                    "client_name": primary_client.get("name", e.get("name")),
                    "client_email": primary_client.get("email", ""),
                    "net_profit": round(pl["net_profit"], 2),
                    "trading_income": round(pl["trading_income"], 2),
                    "operating_expenses": round(pl["operating_expenses"], 2),
                    "period": pl["period"],
                })
            
            return {
                "success": True,
                "entity_count": len(results),
                "entities": results,
                "period_type": period_type
            }
    except httpx.RequestError as exc:
        raise HTTPException(status_code=500, detail=f"Failed to connect to Prosaic: {str(exc)}")

# Include the router in the main app
app.include_router(api_router)

app.add_middleware(
    CORSMiddleware,
    allow_credentials=True,
    allow_origins=["*"],
    allow_methods=["*"],
    allow_headers=["*"],
)

# Configure logging
logging.basicConfig(
    level=logging.INFO,
    format='%(asctime)s - %(name)s - %(levelname)s - %(message)s'
)
logger = logging.getLogger(__name__)

@app.on_event("startup")
async def startup_load_xero_tokens():
    """Load Xero tokens from database on application startup."""
    try:
        loaded = await load_xero_tokens_from_db()
        if loaded:
            logging.info("Xero connection restored from database")
        else:
            logging.info("No stored Xero tokens found")
    except Exception as e:
        logging.error(f"Error loading Xero tokens on startup: {e}")

@app.on_event("shutdown")
async def shutdown_db_client():
    client.close()
