from fastapi import FastAPI, APIRouter, HTTPException
from fastapi.responses import StreamingResponse
from dotenv import load_dotenv
from starlette.middleware.cors import CORSMiddleware
from motor.motor_asyncio import AsyncIOMotorClient
import os
import logging
from pathlib import Path
from pydantic import BaseModel, Field
from typing import List, Optional
import uuid
from datetime import datetime
import io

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
TAX_BRACKETS_2025_2026 = {
    "year": "2025/2026",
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

# ACC Levy Rates for 2025/2026
ACC_RATES_2025_2026 = {
    "year": "2025/2026",
    "earners_levy_rate": 1.45,  # $1.45 per $100 of earnings
    "max_liable_earnings": 152790,  # Maximum earnings threshold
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

class ClientCalculation(BaseModel):
    client_name: str
    client_email: str
    profit: float
    income_tax: float
    acc_levy: float
    total_deductions: float
    after_tax_income: float
    effective_rate: float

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
            taxable_in_bracket += 1  # Include the threshold dollar
        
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
                <tr style="background: #e8f5e9;">
                    <td style="padding: 12px; color: #333; font-weight: bold;">Income Tax</td>
                    <td style="padding: 12px; color: #dc3545; text-align: right; font-size: 16px;">NZ${record['income_tax']:,.2f}</td>
                </tr>
                <tr style="background: #fff;">
                    <td style="padding: 12px; color: #333; font-weight: bold; border: 1px solid #e0e0e0;">ACC Earners' Levy</td>
                    <td style="padding: 12px; color: #dc3545; text-align: right; font-size: 16px; border: 1px solid #e0e0e0;">NZ${record['acc_levy']:,.2f}</td>
                </tr>
                <tr style="background: #dc3545;">
                    <td style="padding: 15px; color: white; font-weight: bold;">Total Deductions</td>
                    <td style="padding: 15px; color: white; text-align: right; font-size: 18px;">NZ${record['total_deductions']:,.2f}</td>
                </tr>
                <tr style="background: #28a745;">
                    <td style="padding: 15px; color: white; font-weight: bold;">After-Tax Income</td>
                    <td style="padding: 15px; color: white; text-align: right; font-size: 18px;">NZ${record['after_tax_income']:,.2f}</td>
                </tr>
                <tr style="background: #fff;">
                    <td style="padding: 12px; color: #333; font-weight: bold; border: 1px solid #e0e0e0;">Effective Rate (Tax + ACC)</td>
                    <td style="padding: 12px; color: #1a5f2a; text-align: right; font-size: 18px; font-weight: bold; border: 1px solid #e0e0e0;">{record['effective_rate']:.2f}%</td>
                </tr>
            </table>
            
            <div style="background: #fff3cd; border-radius: 8px; padding: 15px; margin-top: 20px;">
                <p style="color: #856404; font-size: 13px; margin: 0;">
                    <strong>Note:</strong> ACC Earners' Levy is calculated at $1.45 per $100 of liable earnings (max $152,790).
                    This covers non-work related injuries.
                </p>
            </div>
            
            <p style="color: #666; font-size: 14px; margin-top: 20px;">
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
Income Tax: NZ${record['income_tax']:,.2f}
ACC Earners' Levy: NZ${record['acc_levy']:,.2f}
Total Deductions: NZ${record['total_deductions']:,.2f}
After-Tax Income: NZ${record['after_tax_income']:,.2f}
Effective Rate (Tax + ACC): {record['effective_rate']:.2f}%

Note: ACC Earners' Levy is calculated at $1.45 per $100 of liable earnings (max $152,790).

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
    return {"message": "NZ Tax Calculator API", "version": "2.0.0"}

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
        from openpyxl.utils import get_column_letter
        
        wb = openpyxl.Workbook()
        ws = wb.active
        ws.title = "Client Tax Data"
        
        # Styles
        header_font = Font(bold=True, color="FFFFFF", size=12)
        header_fill = PatternFill(start_color="1a5f2a", end_color="1a5f2a", fill_type="solid")
        border = Border(
            left=Side(style='thin'),
            right=Side(style='thin'),
            top=Side(style='thin'),
            bottom=Side(style='thin')
        )
        
        # Headers
        headers = ["Client Name", "Client Email", "Annual Profit (NZD)"]
        for col, header in enumerate(headers, 1):
            cell = ws.cell(row=1, column=col, value=header)
            cell.font = header_font
            cell.fill = header_fill
            cell.alignment = Alignment(horizontal='center')
            cell.border = border
        
        # Sample data rows
        sample_data = [
            ["John Smith", "john.smith@example.com", 85000],
            ["Jane Doe", "jane.doe@example.com", 120000],
            ["Bob Wilson", "bob.wilson@example.com", 55000],
        ]
        
        for row_num, row_data in enumerate(sample_data, 2):
            for col_num, value in enumerate(row_data, 1):
                cell = ws.cell(row=row_num, column=col_num, value=value)
                cell.border = border
                if col_num == 3:
                    cell.number_format = '#,##0.00'
        
        # Column widths
        ws.column_dimensions['A'].width = 25
        ws.column_dimensions['B'].width = 35
        ws.column_dimensions['C'].width = 22
        
        # Add instructions sheet
        ws2 = wb.create_sheet("Instructions")
        instructions = [
            ["NZ Tax Calculator - Instructions"],
            [""],
            ["How to use this template:"],
            ["1. Fill in client details in the 'Client Tax Data' sheet"],
            ["2. Column A: Client's full name"],
            ["3. Column B: Client's email address"],
            ["4. Column C: Annual profit amount in NZD"],
            ["5. Upload this file to the Tax Calculator app"],
            ["6. Review calculations and send emails to clients"],
            [""],
            ["Tax Year: 2025/2026 (1 April 2025 - 31 March 2026)"],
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
        
        # Save to BytesIO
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
            
            if not name or not email or profit <= 0:
                continue
            
            tax_result = calculate_full_tax(profit)
            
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
    
    email_content = generate_email_content(calculation)
    
    await db.calculations.update_one(
        {"id": calculation_id},
        {"$set": {"email_sent": True}}
    )
    
    return {
        "success": True,
        "message": "Email sent successfully (MOCK)",
        "email_preview": email_content.dict(),
        "note": "This is a mock email. Configure Outlook integration for real email sending."
    }

@api_router.post("/send-bulk-emails")
async def send_bulk_emails(calculation_ids: List[str]):
    """Send emails to multiple clients (MOCK)."""
    sent_count = 0
    errors = []
    
    for calc_id in calculation_ids:
        try:
            calculation = await db.calculations.find_one({"id": calc_id})
            if calculation:
                await db.calculations.update_one(
                    {"id": calc_id},
                    {"$set": {"email_sent": True}}
                )
                sent_count += 1
        except Exception as e:
            errors.append({"id": calc_id, "error": str(e)})
    
    return {
        "success": True,
        "message": f"Sent {sent_count} emails (MOCK)",
        "sent_count": sent_count,
        "errors": errors if errors else None,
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
