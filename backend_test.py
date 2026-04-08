#!/usr/bin/env python3
"""
Comprehensive test suite for NZ Tax Calculator API
Tests all endpoints and validates tax calculation accuracy
"""

import requests
import json
import sys
from typing import Dict, Any, List
import uuid

# Use the production URL from frontend .env
BASE_URL = "https://real-time-tax.preview.emergentagent.com/api"

class TaxCalculatorTester:
    def __init__(self):
        self.base_url = BASE_URL
        self.test_results = []
        self.created_calculations = []  # Track created records for cleanup
        
    def log_test(self, test_name: str, success: bool, details: str = ""):
        """Log test results"""
        status = "✅ PASS" if success else "❌ FAIL"
        print(f"{status} {test_name}")
        if details:
            print(f"   Details: {details}")
        self.test_results.append({
            "test": test_name,
            "success": success,
            "details": details
        })
        
    def test_root_endpoint(self):
        """Test GET /api/ - Root endpoint"""
        try:
            response = requests.get(f"{self.base_url}/")
            if response.status_code == 200:
                data = response.json()
                if "message" in data and "NZ Tax Calculator API" in data["message"]:
                    self.log_test("Root endpoint", True, f"Response: {data}")
                else:
                    self.log_test("Root endpoint", False, f"Unexpected response: {data}")
            else:
                self.log_test("Root endpoint", False, f"Status: {response.status_code}, Response: {response.text}")
        except Exception as e:
            self.log_test("Root endpoint", False, f"Exception: {str(e)}")
    
    def test_tax_brackets_endpoint(self):
        """Test GET /api/tax-brackets"""
        try:
            response = requests.get(f"{self.base_url}/tax-brackets")
            if response.status_code == 200:
                data = response.json()
                required_fields = ["year", "effective_from", "effective_to", "brackets"]
                if all(field in data for field in required_fields):
                    if data["year"] == "2025/2026" and len(data["brackets"]) == 5:
                        self.log_test("Tax brackets endpoint", True, f"Found {len(data['brackets'])} brackets for {data['year']}")
                    else:
                        self.log_test("Tax brackets endpoint", False, f"Unexpected data structure: {data}")
                else:
                    self.log_test("Tax brackets endpoint", False, f"Missing required fields: {data}")
            else:
                self.log_test("Tax brackets endpoint", False, f"Status: {response.status_code}, Response: {response.text}")
        except Exception as e:
            self.log_test("Tax brackets endpoint", False, f"Exception: {str(e)}")
    
    def test_tax_calculation(self, profit: float, expected_tax_range: tuple = None):
        """Test POST /api/calculate with specific profit amount"""
        try:
            payload = {"profit": profit}
            response = requests.post(f"{self.base_url}/calculate", json=payload)
            
            if response.status_code == 200:
                data = response.json()
                required_fields = ["profit", "total_tax", "after_tax_income", "effective_rate", "breakdown", "tax_year"]
                
                if all(field in data for field in required_fields):
                    # Validate calculation logic (allow for small floating-point precision errors)
                    calculated_after_tax = profit - data["total_tax"]
                    if abs(calculated_after_tax - data["after_tax_income"]) < 0.02:
                        # Check if tax is within expected range if provided
                        if expected_tax_range:
                            min_tax, max_tax = expected_tax_range
                            if min_tax <= data["total_tax"] <= max_tax:
                                self.log_test(f"Tax calculation for ${profit:,.0f}", True, 
                                            f"Tax: ${data['total_tax']:,.2f}, After-tax: ${data['after_tax_income']:,.2f}, Rate: {data['effective_rate']:.2f}%")
                            else:
                                self.log_test(f"Tax calculation for ${profit:,.0f}", False, 
                                            f"Tax ${data['total_tax']:,.2f} not in expected range ${min_tax:,.0f}-${max_tax:,.0f}")
                        else:
                            self.log_test(f"Tax calculation for ${profit:,.0f}", True, 
                                        f"Tax: ${data['total_tax']:,.2f}, After-tax: ${data['after_tax_income']:,.2f}, Rate: {data['effective_rate']:.2f}%")
                    else:
                        self.log_test(f"Tax calculation for ${profit:,.0f}", False, 
                                    f"Math error: {profit} - {data['total_tax']} ≠ {data['after_tax_income']}")
                else:
                    self.log_test(f"Tax calculation for ${profit:,.0f}", False, f"Missing required fields: {data}")
            else:
                self.log_test(f"Tax calculation for ${profit:,.0f}", False, f"Status: {response.status_code}, Response: {response.text}")
        except Exception as e:
            self.log_test(f"Tax calculation for ${profit:,.0f}", False, f"Exception: {str(e)}")
    
    def test_create_calculation_record(self):
        """Test POST /api/calculations - Create calculation record"""
        try:
            test_data = {
                "client_name": "Sarah Johnson",
                "client_email": "sarah.johnson@example.com",
                "profit": 75000
            }
            
            response = requests.post(f"{self.base_url}/calculations", json=test_data)
            
            if response.status_code == 200:
                data = response.json()
                required_fields = ["id", "client_name", "client_email", "profit", "total_tax", "after_tax_income", "effective_rate", "tax_year", "created_at"]
                
                if all(field in data for field in required_fields):
                    # Store the ID for later tests and cleanup
                    self.created_calculations.append(data["id"])
                    self.log_test("Create calculation record", True, 
                                f"Created record for {data['client_name']} with ID: {data['id']}")
                    return data["id"]
                else:
                    self.log_test("Create calculation record", False, f"Missing required fields: {data}")
            else:
                self.log_test("Create calculation record", False, f"Status: {response.status_code}, Response: {response.text}")
        except Exception as e:
            self.log_test("Create calculation record", False, f"Exception: {str(e)}")
        return None
    
    def test_get_all_calculations(self):
        """Test GET /api/calculations - List all calculations"""
        try:
            response = requests.get(f"{self.base_url}/calculations")
            
            if response.status_code == 200:
                data = response.json()
                if isinstance(data, list):
                    self.log_test("Get all calculations", True, f"Retrieved {len(data)} calculation records")
                    return data
                else:
                    self.log_test("Get all calculations", False, f"Expected list, got: {type(data)}")
            else:
                self.log_test("Get all calculations", False, f"Status: {response.status_code}, Response: {response.text}")
        except Exception as e:
            self.log_test("Get all calculations", False, f"Exception: {str(e)}")
        return []
    
    def test_get_specific_calculation(self, calculation_id: str):
        """Test GET /api/calculations/{id} - Get specific calculation"""
        try:
            response = requests.get(f"{self.base_url}/calculations/{calculation_id}")
            
            if response.status_code == 200:
                data = response.json()
                if data.get("id") == calculation_id:
                    self.log_test("Get specific calculation", True, f"Retrieved calculation for {data.get('client_name')}")
                    return data
                else:
                    self.log_test("Get specific calculation", False, f"ID mismatch: expected {calculation_id}, got {data.get('id')}")
            elif response.status_code == 404:
                self.log_test("Get specific calculation", False, f"Calculation not found: {calculation_id}")
            else:
                self.log_test("Get specific calculation", False, f"Status: {response.status_code}, Response: {response.text}")
        except Exception as e:
            self.log_test("Get specific calculation", False, f"Exception: {str(e)}")
        return None
    
    def test_email_preview(self, calculation_id: str):
        """Test GET /api/calculations/{id}/email-preview"""
        try:
            response = requests.get(f"{self.base_url}/calculations/{calculation_id}/email-preview")
            
            if response.status_code == 200:
                data = response.json()
                required_fields = ["subject", "to", "to_name", "body_html", "body_text"]
                
                if all(field in data for field in required_fields):
                    # Check if email content contains expected elements
                    if "Tax Calculation" in data["subject"] and "NZ$" in data["body_html"]:
                        self.log_test("Email preview", True, f"Generated email for {data['to_name']}")
                    else:
                        self.log_test("Email preview", False, f"Email content seems incomplete: {data}")
                else:
                    self.log_test("Email preview", False, f"Missing required fields: {data}")
            elif response.status_code == 404:
                self.log_test("Email preview", False, f"Calculation not found: {calculation_id}")
            else:
                self.log_test("Email preview", False, f"Status: {response.status_code}, Response: {response.text}")
        except Exception as e:
            self.log_test("Email preview", False, f"Exception: {str(e)}")
    
    def test_send_email_mock(self, calculation_id: str):
        """Test POST /api/calculations/{id}/send-email - Mock email sending"""
        try:
            response = requests.post(f"{self.base_url}/calculations/{calculation_id}/send-email")
            
            if response.status_code == 200:
                data = response.json()
                if data.get("success") and "MOCK" in data.get("message", ""):
                    self.log_test("Send email (mock)", True, f"Mock email sent successfully")
                else:
                    self.log_test("Send email (mock)", False, f"Unexpected response: {data}")
            elif response.status_code == 404:
                self.log_test("Send email (mock)", False, f"Calculation not found: {calculation_id}")
            else:
                self.log_test("Send email (mock)", False, f"Status: {response.status_code}, Response: {response.text}")
        except Exception as e:
            self.log_test("Send email (mock)", False, f"Exception: {str(e)}")
    
    def test_delete_calculation(self, calculation_id: str):
        """Test DELETE /api/calculations/{id}"""
        try:
            response = requests.delete(f"{self.base_url}/calculations/{calculation_id}")
            
            if response.status_code == 200:
                data = response.json()
                if "deleted successfully" in data.get("message", ""):
                    self.log_test("Delete calculation", True, f"Deleted calculation {calculation_id}")
                else:
                    self.log_test("Delete calculation", False, f"Unexpected response: {data}")
            elif response.status_code == 404:
                self.log_test("Delete calculation", False, f"Calculation not found: {calculation_id}")
            else:
                self.log_test("Delete calculation", False, f"Status: {response.status_code}, Response: {response.text}")
        except Exception as e:
            self.log_test("Delete calculation", False, f"Exception: {str(e)}")
    
    def test_error_handling(self):
        """Test error handling for invalid inputs"""
        print("\n--- Testing Error Handling ---")
        
        # Test invalid profit (negative)
        try:
            response = requests.post(f"{self.base_url}/calculate", json={"profit": -1000})
            if response.status_code == 422:  # Validation error
                self.log_test("Error handling - negative profit", True, "Correctly rejected negative profit")
            else:
                self.log_test("Error handling - negative profit", False, f"Status: {response.status_code}")
        except Exception as e:
            self.log_test("Error handling - negative profit", False, f"Exception: {str(e)}")
        
        # Test missing required fields
        try:
            response = requests.post(f"{self.base_url}/calculations", json={"client_name": "Test"})
            if response.status_code == 422:  # Validation error
                self.log_test("Error handling - missing fields", True, "Correctly rejected incomplete data")
            else:
                self.log_test("Error handling - missing fields", False, f"Status: {response.status_code}")
        except Exception as e:
            self.log_test("Error handling - missing fields", False, f"Exception: {str(e)}")
        
        # Test non-existent calculation ID
        fake_id = str(uuid.uuid4())
        try:
            response = requests.get(f"{self.base_url}/calculations/{fake_id}")
            if response.status_code == 404:
                self.log_test("Error handling - non-existent ID", True, "Correctly returned 404 for non-existent ID")
            else:
                self.log_test("Error handling - non-existent ID", False, f"Status: {response.status_code}")
        except Exception as e:
            self.log_test("Error handling - non-existent ID", False, f"Exception: {str(e)}")
    
    def run_all_tests(self):
        """Run comprehensive test suite"""
        print(f"🧪 Testing NZ Tax Calculator API at: {self.base_url}")
        print("=" * 60)
        
        # Basic endpoint tests
        print("\n--- Basic Endpoint Tests ---")
        self.test_root_endpoint()
        self.test_tax_brackets_endpoint()
        
        # Tax calculation tests with known values
        print("\n--- Tax Calculation Tests ---")
        # Test various income levels
        self.test_tax_calculation(15000)  # Below first bracket threshold
        self.test_tax_calculation(60000, (10000, 11000))  # Expected ~$10,220 tax
        self.test_tax_calculation(100000)  # Higher income
        self.test_tax_calculation(200000)  # Top bracket
        
        # CRUD operations tests
        print("\n--- CRUD Operations Tests ---")
        calculation_id = self.test_create_calculation_record()
        
        if calculation_id:
            self.test_get_all_calculations()
            self.test_get_specific_calculation(calculation_id)
            self.test_email_preview(calculation_id)
            self.test_send_email_mock(calculation_id)
            # Don't delete immediately - test it separately
        
        # Error handling tests
        self.test_error_handling()
        
        # Cleanup - delete test records
        print("\n--- Cleanup ---")
        for calc_id in self.created_calculations:
            self.test_delete_calculation(calc_id)
        
        # Summary
        print("\n" + "=" * 60)
        print("📊 TEST SUMMARY")
        print("=" * 60)
        
        passed = sum(1 for result in self.test_results if result["success"])
        total = len(self.test_results)
        
        print(f"Total Tests: {total}")
        print(f"Passed: {passed}")
        print(f"Failed: {total - passed}")
        print(f"Success Rate: {(passed/total)*100:.1f}%")
        
        if total - passed > 0:
            print("\n❌ FAILED TESTS:")
            for result in self.test_results:
                if not result["success"]:
                    print(f"  • {result['test']}: {result['details']}")
        
        return passed == total

def main():
    """Main test execution"""
    tester = TaxCalculatorTester()
    success = tester.run_all_tests()
    
    if success:
        print("\n🎉 All tests passed!")
        sys.exit(0)
    else:
        print("\n💥 Some tests failed!")
        sys.exit(1)

if __name__ == "__main__":
    main()