from fastapi import FastAPI, APIRouter, HTTPException
from dotenv import load_dotenv
from starlette.middleware.cors import CORSMiddleware
from motor.motor_asyncio import AsyncIOMotorClient
import os
import logging
from pathlib import Path
from pydantic import BaseModel, Field, EmailStr
from typing import List, Optional
import uuid
from datetime import datetime

ROOT_DIR = Path(__file__).parent
load_dotenv(ROOT_DIR / '.env')

# MongoDB connection
mongo_url = os.environ['MONGO_URL']
client = AsyncIOMotorClient(mongo_url)
db = client[os.environ['DB_NAME']]

# Create the main app
app = FastAPI(title="NZ Tax Calculator API")

# Create a router with the /api prefix
api_router = APIRouter(prefix="/api")

# NZ Tax Brackets for 2025/2026 (1 April 2025 - 31 March 2026)
# Easy to update yearly
TAX_BRACKETS_2025_2026 = {
    "year": "2025/2026",
    "effective_from": "2025-04-01",
    "effective_to": "2026-03-31",
    "brackets": [
        {"min": 0, "max": 15600, "rate": 0.105},
        {"min": 15601, "max": 53500, "rate": 0.175},
        {"min": 53501, "max": 78100, "rate": 0.30},
        {"min": 78101, "max": 180000, "rate": 0.33},
        {"min": 180001, "max": None, "rate": 0.39}  # None means no upper limit
    ]
}

# Current active tax brackets
CURRENT_TAX_BRACKETS = TAX_BRACKETS_2025_2026

# Models
class TaxBracket(BaseModel):
    min_income: float
    max_income: Optional[float]
    rate: float
    tax_in_bracket: float

class TaxCalculationResult(BaseModel):
    profit: float
    total_tax: float
    after_tax_income: float
    effective_rate: float
    breakdown: List[TaxBracket]
    tax_year: str

class TaxCalculationRequest(BaseModel):
    profit: float = Field(..., gt=0, description="Annual profit in NZD")

class ClientInfo(BaseModel):
    name: str = Field(..., min_length=1, description="Client's full name")
    email: str = Field(..., description="Client's email address")

class TaxCalculationCreate(BaseModel):
    client_name: str = Field(..., min_length=1)
    client_email: str
    profit: float = Field(..., gt=0)

class TaxCalculationRecord(BaseModel):
    id: str = Field(default_factory=lambda: str(uuid.uuid4()))
    client_name: str
    client_email: str
    profit: float
    total_tax: float
    after_tax_income: float
    effective_rate: float
    tax_year: str
    created_at: datetime = Field(default_factory=datetime.utcnow)
    email_sent: bool = False
    email_preview: Optional[str] = None

class EmailSendRequest(BaseModel):
    calculation_id: str

class EmailPreviewResponse(BaseModel):
    subject: str
    to: str
    to_name: str
    body_html: str
    body_text: str

# Tax Calculation Logic
def calculate_tax(profit: float) -> TaxCalculationResult:
    """Calculate NZ individual tax based on profit using progressive tax brackets."""
    brackets = CURRENT_TAX_BRACKETS["brackets"]
    total_tax = 0.0
    breakdown = []
    remaining_income = profit
    
    for bracket in brackets:
        min_income = bracket["min"]
        max_income = bracket["max"]
        rate = bracket["rate"]
        
        if profit < min_income:
            break
        
        # Calculate taxable amount in this bracket
        if max_income is None:
            # Top bracket - no upper limit
            taxable_in_bracket = max(0, profit - min_income)
        else:
            bracket_ceiling = min(profit, max_income)
            taxable_in_bracket = max(0, bracket_ceiling - min_income)
        
        tax_in_bracket = taxable_in_bracket * rate
        total_tax += tax_in_bracket
        
        breakdown.append(TaxBracket(
            min_income=min_income,
            max_income=max_income,
            rate=rate * 100,  # Convert to percentage for display
            tax_in_bracket=round(tax_in_bracket, 2)
        ))
    
    after_tax = profit - total_tax
    effective_rate = (total_tax / profit * 100) if profit > 0 else 0
    
    return TaxCalculationResult(
        profit=round(profit, 2),
        total_tax=round(total_tax, 2),
        after_tax_income=round(after_tax, 2),
        effective_rate=round(effective_rate, 2),
        breakdown=breakdown,
        tax_year=CURRENT_TAX_BRACKETS["year"]
    )

def generate_email_content(record: dict) -> EmailPreviewResponse:
    """Generate email content for tax calculation."""
    subject = f"Your Tax Calculation for {record['tax_year']} - {record['client_name']}"
    
    body_html = f"""
    <html>
    <body style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto; padding: 20px;">
        <div style="background: linear-gradient(135deg, #1a5f2a 0%, #2d8a3e 100%); padding: 30px; border-radius: 10px 10px 0 0;">
            <h1 style="color: white; margin: 0;">Tax Calculation Summary</h1>
            <p style="color: rgba(255,255,255,0.9); margin: 10px 0 0 0;">New Zealand Tax Year {record['tax_year']}</p>
        </div>
        
        <div style="background: #f9f9f9; padding: 30px; border: 1px solid #e0e0e0;">
            <p style="font-size: 16px; color: #333;">Dear <strong>{record['client_name']}</strong>,</p>
            
            <p style="color: #666;">Please find below your tax calculation based on the profit amount provided:</p>
            
            <table style="width: 100%; border-collapse: collapse; margin: 20px 0;">
                <tr style="background: #1a5f2a;">
                    <td style="padding: 15px; color: white; font-weight: bold;">Annual Profit</td>
                    <td style="padding: 15px; color: white; text-align: right; font-size: 18px;">NZ${record['profit']:,.2f}</td>
                </tr>
                <tr style="background: #dc3545;">
                    <td style="padding: 15px; color: white; font-weight: bold;">Total Tax Payable</td>
                    <td style="padding: 15px; color: white; text-align: right; font-size: 18px;">NZ${record['total_tax']:,.2f}</td>
                </tr>
                <tr style="background: #28a745;">
                    <td style="padding: 15px; color: white; font-weight: bold;">After-Tax Income</td>
                    <td style="padding: 15px; color: white; text-align: right; font-size: 18px;">NZ${record['after_tax_income']:,.2f}</td>
                </tr>
                <tr style="background: #fff;">
                    <td style="padding: 15px; color: #333; font-weight: bold; border: 1px solid #e0e0e0;">Effective Tax Rate</td>
                    <td style="padding: 15px; color: #1a5f2a; text-align: right; font-size: 18px; font-weight: bold; border: 1px solid #e0e0e0;">{record['effective_rate']:.2f}%</td>
                </tr>
            </table>
            
            <p style="color: #666; font-size: 14px; margin-top: 30px;">
                This calculation is based on the New Zealand individual tax rates for the {record['tax_year']} tax year.
                Please consult with a qualified tax professional for personalized advice.
            </p>
        </div>
        
        <div style="background: #333; padding: 20px; border-radius: 0 0 10px 10px; text-align: center;">
            <p style="color: #999; margin: 0; font-size: 12px;">This is an automated tax calculation. For official tax advice, please consult IRD or a tax professional.</p>
        </div>
    </body>
    </html>
    """
    
    body_text = f"""Tax Calculation Summary - New Zealand Tax Year {record['tax_year']}

Dear {record['client_name']},

Please find below your tax calculation based on the profit amount provided:

Annual Profit: NZ${record['profit']:,.2f}
Total Tax Payable: NZ${record['total_tax']:,.2f}
After-Tax Income: NZ${record['after_tax_income']:,.2f}
Effective Tax Rate: {record['effective_rate']:.2f}%

This calculation is based on the New Zealand individual tax rates for the {record['tax_year']} tax year.
Please consult with a qualified tax professional for personalized advice.
"""
    
    return EmailPreviewResponse(
        subject=subject,
        to=record['client_email'],
        to_name=record['client_name'],
        body_html=body_html,
        body_text=body_text
    )

# API Routes
@api_router.get("/")
async def root():
    return {"message": "NZ Tax Calculator API", "version": "1.0.0"}

@api_router.get("/tax-brackets")
async def get_tax_brackets():
    """Get current NZ tax brackets."""
    return {
        "year": CURRENT_TAX_BRACKETS["year"],
        "effective_from": CURRENT_TAX_BRACKETS["effective_from"],
        "effective_to": CURRENT_TAX_BRACKETS["effective_to"],
        "brackets": [
            {
                "range": f"${b['min']:,} - ${b['max']:,}" if b['max'] else f"${b['min']:,}+",
                "rate": f"{b['rate'] * 100}%"
            }
            for b in CURRENT_TAX_BRACKETS["brackets"]
        ]
    }

@api_router.post("/calculate", response_model=TaxCalculationResult)
async def calculate_tax_endpoint(request: TaxCalculationRequest):
    """Calculate tax for a given profit amount."""
    return calculate_tax(request.profit)

@api_router.post("/calculations", response_model=TaxCalculationRecord)
async def create_calculation(data: TaxCalculationCreate):
    """Create a new tax calculation record for a client."""
    # Calculate tax
    tax_result = calculate_tax(data.profit)
    
    # Create record
    record = TaxCalculationRecord(
        client_name=data.client_name,
        client_email=data.client_email,
        profit=data.profit,
        total_tax=tax_result.total_tax,
        after_tax_income=tax_result.after_tax_income,
        effective_rate=tax_result.effective_rate,
        tax_year=tax_result.tax_year
    )
    
    # Save to database
    await db.calculations.insert_one(record.dict())
    
    return record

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

@api_router.get("/calculations/{calculation_id}/email-preview", response_model=EmailPreviewResponse)
async def get_email_preview(calculation_id: str):
    """Get email preview for a calculation."""
    calculation = await db.calculations.find_one({"id": calculation_id})
    if not calculation:
        raise HTTPException(status_code=404, detail="Calculation not found")
    
    return generate_email_content(calculation)

@api_router.post("/calculations/{calculation_id}/send-email")
async def send_email(calculation_id: str):
    """Send email to client (MOCK - returns preview instead of sending)."""
    calculation = await db.calculations.find_one({"id": calculation_id})
    if not calculation:
        raise HTTPException(status_code=404, detail="Calculation not found")
    
    # Generate email content
    email_content = generate_email_content(calculation)
    
    # MOCK: In production, this would send via Microsoft Graph API
    # For now, we just mark it as "sent" and store the preview
    await db.calculations.update_one(
        {"id": calculation_id},
        {"$set": {"email_sent": True, "email_preview": email_content.body_html}}
    )
    
    return {
        "success": True,
        "message": "Email sent successfully (MOCK)",
        "email_preview": email_content.dict(),
        "note": "This is a mock email. Configure Outlook integration for real email sending."
    }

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

@app.on_event("shutdown")
async def shutdown_db_client():
    client.close()
