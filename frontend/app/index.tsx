import React, { useState, useEffect, useCallback } from 'react';
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  StyleSheet,
  ScrollView,
  ActivityIndicator,
  Alert,
  KeyboardAvoidingView,
  Platform,
  Modal,
  RefreshControl,
  Linking,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import * as DocumentPicker from 'expo-document-picker';
import * as FileSystem from 'expo-file-system';
import * as XLSX from 'xlsx';

const API_URL = process.env.EXPO_PUBLIC_BACKEND_URL || '';

interface TaxCalculation {
  id: string;
  client_name: string;
  client_email: string;
  profit: number;
  income_tax: number;
  acc_levy: number;
  total_deductions: number;
  after_tax_income: number;
  effective_rate: number;
  tax_year: string;
  created_at: string;
  email_sent: boolean;
  batch_id?: string;
}

interface EmailPreview {
  subject: string;
  to: string;
  to_name: string;
  body_html: string;
  body_text: string;
}

interface TaxBracketsData {
  tax_year: string;
  effective_from: string;
  effective_to: string;
  income_tax_brackets: Array<{ range: string; rate: string }>;
  acc_levy: {
    rate: string;
    max_earnings: string;
    description: string;
  };
}

interface EmailStatus {
  configured: boolean;
  from_address: string | null;
}

interface XeroStatus {
  connected: boolean;
  organisation_name: string | null;
  tenant_id: string | null;
  connected_at: string | null;
  is_demo: boolean;
}

interface XeroClient {
  id: string;
  name: string;
  email: string;
  contact_name: string;
  tax_number: string;
  industry: string;
  financial_year_end: string;
  financials: {
    revenue: number;
    expenses: number;
    profit: number;
  };
}

export default function TaxCalculator() {
  const [activeTab, setActiveTab] = useState<'xero' | 'upload' | 'manual' | 'history'>('xero');
  const [clientName, setClientName] = useState('');
  const [clientEmail, setClientEmail] = useState('');
  const [profit, setProfit] = useState('');
  const [loading, setLoading] = useState(false);
  const [calculations, setCalculations] = useState<TaxCalculation[]>([]);
  const [selectedCalculation, setSelectedCalculation] = useState<TaxCalculation | null>(null);
  const [emailPreview, setEmailPreview] = useState<EmailPreview | null>(null);
  const [showEmailModal, setShowEmailModal] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [taxBrackets, setTaxBrackets] = useState<TaxBracketsData | null>(null);
  const [uploadedData, setUploadedData] = useState<any[]>([]);
  const [showUploadPreview, setShowUploadPreview] = useState(false);
  const [selectedForEmail, setSelectedForEmail] = useState<Set<string>>(new Set());
  const [emailStatus, setEmailStatus] = useState<EmailStatus | null>(null);
  
  // Xero state
  const [xeroStatus, setXeroStatus] = useState<XeroStatus | null>(null);
  const [xeroClients, setXeroClients] = useState<XeroClient[]>([]);
  const [selectedXeroClients, setSelectedXeroClients] = useState<Set<string>>(new Set());
  const [showXeroClients, setShowXeroClients] = useState(false);

  useEffect(() => {
    fetchCalculations();
    fetchTaxBrackets();
    fetchEmailStatus();
    fetchXeroStatus();
  }, []);

  const fetchEmailStatus = async () => {
    try {
      const response = await fetch(`${API_URL}/api/email-status`);
      const data = await response.json();
      setEmailStatus(data);
    } catch (error) {
      console.error('Error fetching email status:', error);
    }
  };

  const fetchXeroStatus = async () => {
    try {
      const response = await fetch(`${API_URL}/api/xero/status`);
      const data = await response.json();
      setXeroStatus(data);
    } catch (error) {
      console.error('Error fetching Xero status:', error);
    }
  };

  const fetchTaxBrackets = async () => {
    try {
      const response = await fetch(`${API_URL}/api/tax-brackets`);
      const data = await response.json();
      setTaxBrackets(data);
    } catch (error) {
      console.error('Error fetching tax brackets:', error);
    }
  };

  const fetchCalculations = async () => {
    try {
      const response = await fetch(`${API_URL}/api/calculations`);
      const data = await response.json();
      setCalculations(data);
    } catch (error) {
      console.error('Error fetching calculations:', error);
    }
  };

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    await fetchCalculations();
    setRefreshing(false);
  }, []);

  // Xero functions
  const handleConnectXero = async (useDemo: boolean = false) => {
    setLoading(true);
    try {
      const response = await fetch(`${API_URL}/api/xero/connect?use_demo=${useDemo}`, {
        method: 'POST',
      });
      const data = await response.json();
      
      if (data.success) {
        if (data.auth_url && !useDemo) {
          // Real OAuth - open in browser
          await Linking.openURL(data.auth_url);
        } else {
          // Demo mode
          Alert.alert(
            'Connected to Xero',
            `Successfully connected to ${data.organisation_name}\n\n(Demo Mode - Using sample data)`,
            [{ text: 'OK' }]
          );
          fetchXeroStatus();
        }
      }
    } catch (error) {
      Alert.alert('Error', 'Failed to connect to Xero');
    } finally {
      setLoading(false);
    }
  };

  const handleDisconnectXero = async () => {
    Alert.alert(
      'Disconnect Xero',
      'Are you sure you want to disconnect from Xero?',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Disconnect',
          style: 'destructive',
          onPress: async () => {
            try {
              await fetch(`${API_URL}/api/xero/disconnect`, { method: 'POST' });
              setXeroStatus(null);
              setXeroClients([]);
              setShowXeroClients(false);
              fetchXeroStatus();
            } catch (error) {
              Alert.alert('Error', 'Failed to disconnect');
            }
          },
        },
      ]
    );
  };

  const handleFetchXeroClients = async () => {
    setLoading(true);
    try {
      const response = await fetch(`${API_URL}/api/xero/clients`);
      const data = await response.json();
      
      if (data.success) {
        setXeroClients(data.clients);
        setShowXeroClients(true);
        setSelectedXeroClients(new Set());
      }
    } catch (error) {
      Alert.alert('Error', 'Failed to fetch clients from Xero');
    } finally {
      setLoading(false);
    }
  };

  const toggleXeroClientSelection = (id: string) => {
    const newSet = new Set(selectedXeroClients);
    if (newSet.has(id)) {
      newSet.delete(id);
    } else {
      newSet.add(id);
    }
    setSelectedXeroClients(newSet);
  };

  const selectAllXeroClients = () => {
    if (selectedXeroClients.size === xeroClients.length) {
      setSelectedXeroClients(new Set());
    } else {
      setSelectedXeroClients(new Set(xeroClients.map(c => c.id)));
    }
  };

  const handleImportXeroClients = async () => {
    if (selectedXeroClients.size === 0) {
      Alert.alert('Error', 'Please select at least one client to import');
      return;
    }

    setLoading(true);
    try {
      const response = await fetch(`${API_URL}/api/xero/import-clients`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(Array.from(selectedXeroClients)),
      });
      const data = await response.json();

      if (data.success) {
        Alert.alert(
          'Import Complete',
          `Successfully imported ${data.imported_count} clients and calculated their taxes!`,
          [{ text: 'View History', onPress: () => setActiveTab('history') }]
        );
        setShowXeroClients(false);
        setSelectedXeroClients(new Set());
        fetchCalculations();
      }
    } catch (error) {
      Alert.alert('Error', 'Failed to import clients');
    } finally {
      setLoading(false);
    }
  };

  const handleDownloadTemplate = async () => {
    try {
      const url = `${API_URL}/api/download-template`;
      await Linking.openURL(url);
    } catch (error) {
      Alert.alert('Error', 'Failed to download template. Please try again.');
    }
  };

  const handlePickDocument = async () => {
    try {
      const result = await DocumentPicker.getDocumentAsync({
        type: [
          'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
          'application/vnd.ms-excel',
        ],
        copyToCacheDirectory: true,
      });

      if (result.canceled) {
        return;
      }

      const file = result.assets[0];
      setLoading(true);

      const fileContent = await FileSystem.readAsStringAsync(file.uri, {
        encoding: FileSystem.EncodingType.Base64,
      });

      const workbook = XLSX.read(fileContent, { type: 'base64' });
      const sheetName = workbook.SheetNames[0];
      const worksheet = workbook.Sheets[sheetName];
      const jsonData = XLSX.utils.sheet_to_json(worksheet);

      const clients = jsonData.map((row: any) => ({
        client_name: row['Client Name'] || row['client_name'] || '',
        client_email: row['Client Email'] || row['client_email'] || '',
        profit: parseFloat(row['Annual Profit (NZD)'] || row['profit'] || row['Profit'] || 0),
      })).filter((c: any) => c.client_name && c.client_email && c.profit > 0);

      if (clients.length === 0) {
        Alert.alert('Error', 'No valid client data found in the Excel file.');
        setLoading(false);
        return;
      }

      setUploadedData(clients);
      setShowUploadPreview(true);
      setLoading(false);
    } catch (error) {
      Alert.alert('Error', 'Failed to read Excel file.');
      setLoading(false);
    }
  };

  const handleProcessUpload = async () => {
    if (uploadedData.length === 0) return;

    setLoading(true);
    try {
      const response = await fetch(`${API_URL}/api/bulk-calculate`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ clients: uploadedData }),
      });

      const result = await response.json();

      if (result.success) {
        Alert.alert('Success', `Processed ${result.processed} client calculations!`);
        setShowUploadPreview(false);
        setUploadedData([]);
        fetchCalculations();
        setActiveTab('history');
      }
    } catch (error) {
      Alert.alert('Error', 'Failed to process calculations.');
    } finally {
      setLoading(false);
    }
  };

  const handleManualCalculate = async () => {
    if (!clientName.trim() || !clientEmail.trim() || !profit.trim() || isNaN(Number(profit)) || Number(profit) <= 0) {
      Alert.alert('Error', 'Please fill in all fields with valid data');
      return;
    }

    setLoading(true);
    try {
      const response = await fetch(`${API_URL}/api/bulk-calculate`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          clients: [{
            client_name: clientName.trim(),
            client_email: clientEmail.trim(),
            profit: Number(profit),
          }],
        }),
      });

      const result = await response.json();

      if (result.success && result.calculations.length > 0) {
        setSelectedCalculation(result.calculations[0]);
        setCalculations(prev => [result.calculations[0], ...prev]);
        setClientName('');
        setClientEmail('');
        setProfit('');
        Alert.alert('Success', 'Tax calculation completed!');
      }
    } catch (error) {
      Alert.alert('Error', 'Failed to calculate tax.');
    } finally {
      setLoading(false);
    }
  };

  const handleEmailPreview = async (calculation: TaxCalculation) => {
    setLoading(true);
    try {
      const response = await fetch(`${API_URL}/api/calculations/${calculation.id}/email-preview`);
      const preview = await response.json();
      setEmailPreview(preview);
      setSelectedCalculation(calculation);
      setShowEmailModal(true);
    } catch (error) {
      Alert.alert('Error', 'Failed to load email preview');
    } finally {
      setLoading(false);
    }
  };

  const handleSendEmail = async () => {
    if (!selectedCalculation) return;

    setLoading(true);
    try {
      const response = await fetch(`${API_URL}/api/calculations/${selectedCalculation.id}/send-email`, {
        method: 'POST',
      });
      const result = await response.json();

      if (result.success) {
        Alert.alert('Email Sent', `Email successfully sent to ${emailPreview?.to}`);
        setShowEmailModal(false);
        fetchCalculations();
      } else {
        Alert.alert('Error', result.message || 'Failed to send email');
      }
    } catch (error) {
      Alert.alert('Error', 'Failed to send email');
    } finally {
      setLoading(false);
    }
  };

  const handleSendBulkEmails = async () => {
    if (selectedForEmail.size === 0) {
      Alert.alert('Error', 'Please select at least one calculation to email');
      return;
    }

    Alert.alert(
      'Send Bulk Emails',
      `Send emails to ${selectedForEmail.size} client(s)?`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Send',
          onPress: async () => {
            setLoading(true);
            try {
              const response = await fetch(`${API_URL}/api/send-bulk-emails`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(Array.from(selectedForEmail)),
              });
              const result = await response.json();

              if (result.success) {
                Alert.alert('Emails Sent', `Successfully sent ${result.sent_count} email(s)`);
                setSelectedForEmail(new Set());
                fetchCalculations();
              } else {
                Alert.alert('Error', result.message || 'Failed to send emails');
              }
            } catch (error) {
              Alert.alert('Error', 'Failed to send bulk emails');
            } finally {
              setLoading(false);
            }
          },
        },
      ]
    );
  };

  const toggleEmailSelection = (id: string) => {
    const newSet = new Set(selectedForEmail);
    if (newSet.has(id)) {
      newSet.delete(id);
    } else {
      newSet.add(id);
    }
    setSelectedForEmail(newSet);
  };

  const selectAllForEmail = () => {
    const unsentCalcs = calculations.filter(c => !c.email_sent);
    if (selectedForEmail.size === unsentCalcs.length) {
      setSelectedForEmail(new Set());
    } else {
      setSelectedForEmail(new Set(unsentCalcs.map(c => c.id)));
    }
  };

  const handleDeleteCalculation = async (id: string) => {
    Alert.alert(
      'Delete Calculation',
      'Are you sure you want to delete this calculation?',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete',
          style: 'destructive',
          onPress: async () => {
            try {
              await fetch(`${API_URL}/api/calculations/${id}`, { method: 'DELETE' });
              setCalculations(prev => prev.filter(c => c.id !== id));
              selectedForEmail.delete(id);
              setSelectedForEmail(new Set(selectedForEmail));
            } catch (error) {
              Alert.alert('Error', 'Failed to delete calculation');
            }
          },
        },
      ]
    );
  };

  const formatCurrency = (amount: number) => {
    return `NZ$${amount.toLocaleString('en-NZ', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  };

  const formatDate = (dateString: string) => {
    return new Date(dateString).toLocaleDateString('en-NZ', {
      day: 'numeric',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  };

  const renderXeroTab = () => (
    <ScrollView style={styles.tabContent} showsVerticalScrollIndicator={false}>
      {/* Xero Connection Card */}
      <View style={styles.xeroCard}>
        <View style={styles.xeroHeader}>
          <View style={styles.xeroLogo}>
            <Text style={styles.xeroLogoText}>xero</Text>
          </View>
          <View style={styles.xeroInfo}>
            <Text style={styles.xeroTitle}>Xero Practice Manager</Text>
            <Text style={styles.xeroSubtitle}>
              {xeroStatus?.connected 
                ? `Connected to ${xeroStatus.organisation_name}`
                : 'Import client profit data automatically'
              }
            </Text>
          </View>
        </View>

        {xeroStatus?.is_demo && xeroStatus?.connected && (
          <View style={styles.demoBanner}>
            <Ionicons name="information-circle" size={16} color="#856404" />
            <Text style={styles.demoBannerText}>Demo Mode - Using sample data</Text>
          </View>
        )}

        {xeroStatus?.connected ? (
          <View style={styles.xeroConnected}>
            <View style={styles.xeroStatusBadge}>
              <Ionicons name="checkmark-circle" size={20} color="#28a745" />
              <Text style={styles.xeroStatusText}>Connected</Text>
            </View>
            
            <TouchableOpacity
              style={styles.xeroFetchButton}
              onPress={handleFetchXeroClients}
              disabled={loading}
            >
              {loading ? (
                <ActivityIndicator color="#fff" size="small" />
              ) : (
                <>
                  <Ionicons name="download-outline" size={20} color="#fff" />
                  <Text style={styles.xeroFetchButtonText}>Fetch Clients</Text>
                </>
              )}
            </TouchableOpacity>

            <TouchableOpacity
              style={styles.xeroDisconnectButton}
              onPress={handleDisconnectXero}
            >
              <Text style={styles.xeroDisconnectText}>Disconnect</Text>
            </TouchableOpacity>
          </View>
        ) : (
          <View style={styles.xeroButtons}>
            <TouchableOpacity
              style={[styles.xeroConnectButton, loading && styles.buttonDisabled]}
              onPress={() => handleConnectXero(false)}
              disabled={loading}
            >
              {loading ? (
                <ActivityIndicator color="#fff" />
              ) : (
                <>
                  <Ionicons name="link" size={20} color="#fff" />
                  <Text style={styles.xeroConnectButtonText}>Connect to Xero</Text>
                </>
              )}
            </TouchableOpacity>
            
            <TouchableOpacity
              style={styles.xeroDemoButton}
              onPress={() => handleConnectXero(true)}
              disabled={loading}
            >
              <Ionicons name="flask-outline" size={18} color="#13B5EA" />
              <Text style={styles.xeroDemoButtonText}>Try Demo Mode</Text>
            </TouchableOpacity>
          </View>
        )}
      </View>

      {/* How it works */}
      <View style={styles.howItWorksCard}>
        <Text style={styles.howItWorksTitle}>How Xero Integration Works</Text>
        
        <View style={styles.step}>
          <View style={styles.stepNumber}><Text style={styles.stepNumberText}>1</Text></View>
          <View style={styles.stepContent}>
            <Text style={styles.stepTitle}>Connect Your Xero Account</Text>
            <Text style={styles.stepDescription}>Securely link your Xero Practice Manager</Text>
          </View>
        </View>

        <View style={styles.step}>
          <View style={styles.stepNumber}><Text style={styles.stepNumberText}>2</Text></View>
          <View style={styles.stepContent}>
            <Text style={styles.stepTitle}>Fetch Client Data</Text>
            <Text style={styles.stepDescription}>Automatically retrieve client profit figures</Text>
          </View>
        </View>

        <View style={styles.step}>
          <View style={styles.stepNumber}><Text style={styles.stepNumberText}>3</Text></View>
          <View style={styles.stepContent}>
            <Text style={styles.stepTitle}>Calculate &amp; Email</Text>
            <Text style={styles.stepDescription}>Generate tax calculations and send to clients</Text>
          </View>
        </View>
      </View>

      {/* Tax Year Info */}
      {taxBrackets && (
        <View style={styles.taxInfoCardSmall}>
          <Text style={styles.taxInfoSmallTitle}>Tax Year {taxBrackets.tax_year}</Text>
          <Text style={styles.taxInfoSmallSubtitle}>
            Income Tax + ACC Earners&apos; Levy ({taxBrackets.acc_levy.rate})
          </Text>
        </View>
      )}
    </ScrollView>
  );

  const renderUploadTab = () => (
    <ScrollView style={styles.tabContent} showsVerticalScrollIndicator={false}>
      <View style={styles.uploadCard}>
        <Text style={styles.uploadTitle}>Upload Client Data</Text>
        <Text style={styles.uploadDescription}>
          Download the Excel template, fill in your client data, then upload to calculate taxes.
        </Text>

        <TouchableOpacity style={styles.downloadButton} onPress={handleDownloadTemplate}>
          <Ionicons name="download-outline" size={20} color="#1a5f2a" />
          <Text style={styles.downloadButtonText}>Download Excel Template</Text>
        </TouchableOpacity>

        <View style={styles.divider} />

        <TouchableOpacity
          style={[styles.uploadButton, loading && styles.buttonDisabled]}
          onPress={handlePickDocument}
          disabled={loading}
        >
          {loading ? (
            <ActivityIndicator color="#fff" />
          ) : (
            <>
              <Ionicons name="cloud-upload" size={24} color="#fff" />
              <Text style={styles.uploadButtonText}>Upload Excel File</Text>
            </>
          )}
        </TouchableOpacity>

        <Text style={styles.uploadHint}>Supported formats: .xlsx, .xls</Text>
      </View>
    </ScrollView>
  );

  const renderManualTab = () => (
    <ScrollView style={styles.tabContent} showsVerticalScrollIndicator={false}>
      <View style={styles.formCard}>
        <Text style={styles.formTitle}>Manual Entry</Text>

        <View style={styles.inputGroup}>
          <Text style={styles.inputLabel}>Client Name</Text>
          <View style={styles.inputWrapper}>
            <Ionicons name="person-outline" size={20} color="#666" style={styles.inputIcon} />
            <TextInput
              style={styles.input}
              placeholder="Enter client's full name"
              placeholderTextColor="#999"
              value={clientName}
              onChangeText={setClientName}
            />
          </View>
        </View>

        <View style={styles.inputGroup}>
          <Text style={styles.inputLabel}>Client Email</Text>
          <View style={styles.inputWrapper}>
            <Ionicons name="mail-outline" size={20} color="#666" style={styles.inputIcon} />
            <TextInput
              style={styles.input}
              placeholder="client@example.com"
              placeholderTextColor="#999"
              value={clientEmail}
              onChangeText={setClientEmail}
              keyboardType="email-address"
              autoCapitalize="none"
            />
          </View>
        </View>

        <View style={styles.inputGroup}>
          <Text style={styles.inputLabel}>Annual Profit (NZD)</Text>
          <View style={styles.inputWrapper}>
            <Text style={styles.currencyPrefix}>$</Text>
            <TextInput
              style={[styles.input, styles.currencyInput]}
              placeholder="0.00"
              placeholderTextColor="#999"
              value={profit}
              onChangeText={setProfit}
              keyboardType="numeric"
            />
          </View>
        </View>

        <TouchableOpacity
          style={[styles.calculateButton, loading && styles.buttonDisabled]}
          onPress={handleManualCalculate}
          disabled={loading}
        >
          {loading ? (
            <ActivityIndicator color="#fff" />
          ) : (
            <>
              <Ionicons name="calculator" size={20} color="#fff" />
              <Text style={styles.calculateButtonText}>Calculate Tax</Text>
            </>
          )}
        </TouchableOpacity>
      </View>

      {selectedCalculation && (
        <View style={styles.resultCard}>
          <Text style={styles.resultTitle}>Latest Calculation</Text>
          <Text style={styles.clientNameText}>{selectedCalculation.client_name}</Text>

          <View style={styles.resultGrid}>
            <View style={styles.resultItem}>
              <Text style={styles.resultLabel}>Profit</Text>
              <Text style={styles.resultValue}>{formatCurrency(selectedCalculation.profit)}</Text>
            </View>
            <View style={styles.resultItem}>
              <Text style={styles.resultLabel}>Income Tax</Text>
              <Text style={[styles.resultValue, styles.taxValue]}>{formatCurrency(selectedCalculation.income_tax)}</Text>
            </View>
            <View style={styles.resultItem}>
              <Text style={styles.resultLabel}>ACC Levy</Text>
              <Text style={[styles.resultValue, styles.taxValue]}>{formatCurrency(selectedCalculation.acc_levy)}</Text>
            </View>
            <View style={styles.resultItem}>
              <Text style={styles.resultLabel}>After Tax</Text>
              <Text style={[styles.resultValue, styles.afterTaxValue]}>{formatCurrency(selectedCalculation.after_tax_income)}</Text>
            </View>
          </View>

          <TouchableOpacity style={styles.emailButton} onPress={() => handleEmailPreview(selectedCalculation)}>
            <Ionicons name="mail" size={18} color="#fff" />
            <Text style={styles.emailButtonText}>Preview &amp; Send Email</Text>
          </TouchableOpacity>
        </View>
      )}
    </ScrollView>
  );

  const renderHistoryTab = () => (
    <View style={styles.historyContainer}>
      {calculations.length > 0 && (
        <View style={styles.bulkActions}>
          <TouchableOpacity style={styles.selectAllButton} onPress={selectAllForEmail}>
            <Ionicons
              name={selectedForEmail.size === calculations.filter(c => !c.email_sent).length ? "checkbox" : "square-outline"}
              size={20}
              color="#1a5f2a"
            />
            <Text style={styles.selectAllText}>Select All Unsent</Text>
          </TouchableOpacity>

          {selectedForEmail.size > 0 && (
            <TouchableOpacity style={styles.sendBulkButton} onPress={handleSendBulkEmails}>
              <Ionicons name="send" size={16} color="#fff" />
              <Text style={styles.sendBulkText}>Send ({selectedForEmail.size})</Text>
            </TouchableOpacity>
          )}
        </View>
      )}

      <ScrollView
        style={styles.tabContent}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor="#1a5f2a" />}
      >
        {calculations.length === 0 ? (
          <View style={styles.emptyState}>
            <Ionicons name="document-text-outline" size={60} color="#ccc" />
            <Text style={styles.emptyStateText}>No calculations yet</Text>
            <Text style={styles.emptyStateSubtext}>Import from Xero or upload Excel</Text>
          </View>
        ) : (
          calculations.map((calc) => (
            <View key={calc.id} style={styles.historyCard}>
              <View style={styles.historyHeader}>
                <TouchableOpacity
                  style={styles.checkboxContainer}
                  onPress={() => !calc.email_sent && toggleEmailSelection(calc.id)}
                  disabled={calc.email_sent}
                >
                  <Ionicons
                    name={calc.email_sent ? "checkmark-circle" : (selectedForEmail.has(calc.id) ? "checkbox" : "square-outline")}
                    size={22}
                    color={calc.email_sent ? "#28a745" : "#1a5f2a"}
                  />
                </TouchableOpacity>
                <View style={styles.clientInfo}>
                  <Text style={styles.historyName}>{calc.client_name}</Text>
                  <Text style={styles.historyEmail}>{calc.client_email}</Text>
                </View>
                {calc.email_sent && (
                  <View style={styles.emailSentBadge}>
                    <Text style={styles.emailSentText}>Sent</Text>
                  </View>
                )}
              </View>

              <View style={styles.historyDetails}>
                <View style={styles.historyRow}>
                  <Text style={styles.historyLabel}>Profit:</Text>
                  <Text style={styles.historyValue}>{formatCurrency(calc.profit)}</Text>
                </View>
                <View style={styles.historyRow}>
                  <Text style={styles.historyLabel}>Total Tax:</Text>
                  <Text style={[styles.historyValue, { color: '#dc3545' }]}>{formatCurrency(calc.total_deductions)}</Text>
                </View>
                <View style={styles.historyRow}>
                  <Text style={styles.historyLabel}>After Tax:</Text>
                  <Text style={[styles.historyValue, { color: '#28a745' }]}>{formatCurrency(calc.after_tax_income)}</Text>
                </View>
              </View>

              <Text style={styles.historyDate}>{formatDate(calc.created_at)}</Text>

              <View style={styles.historyActions}>
                <TouchableOpacity style={styles.historyActionButton} onPress={() => handleEmailPreview(calc)}>
                  <Ionicons name="mail-outline" size={18} color="#1a5f2a" />
                  <Text style={styles.historyActionText}>Preview</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={[styles.historyActionButton, styles.deleteButton]}
                  onPress={() => handleDeleteCalculation(calc.id)}
                >
                  <Ionicons name="trash-outline" size={18} color="#dc3545" />
                  <Text style={[styles.historyActionText, { color: '#dc3545' }]}>Delete</Text>
                </TouchableOpacity>
              </View>
            </View>
          ))
        )}
      </ScrollView>
    </View>
  );

  return (
    <SafeAreaView style={styles.container}>
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : 'height'} style={styles.keyboardView}>
        {/* Header */}
        <View style={styles.header}>
          <Text style={styles.headerTitle}>NZ Tax Calculator</Text>
          <Text style={styles.headerSubtitle}>Income Tax + ACC Levies</Text>
        </View>

        {/* Tabs */}
        <View style={styles.tabBar}>
          <TouchableOpacity
            style={[styles.tab, activeTab === 'xero' && styles.activeTab]}
            onPress={() => setActiveTab('xero')}
          >
            <View style={[styles.xeroTabIcon, activeTab === 'xero' && styles.xeroTabIconActive]}>
              <Text style={[styles.xeroTabIconText, activeTab === 'xero' && styles.xeroTabIconTextActive]}>X</Text>
            </View>
            <Text style={[styles.tabText, activeTab === 'xero' && styles.activeTabText]}>Xero</Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={[styles.tab, activeTab === 'upload' && styles.activeTab]}
            onPress={() => setActiveTab('upload')}
          >
            <Ionicons name="cloud-upload-outline" size={18} color={activeTab === 'upload' ? '#1a5f2a' : '#666'} />
            <Text style={[styles.tabText, activeTab === 'upload' && styles.activeTabText]}>Excel</Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={[styles.tab, activeTab === 'manual' && styles.activeTab]}
            onPress={() => setActiveTab('manual')}
          >
            <Ionicons name="calculator-outline" size={18} color={activeTab === 'manual' ? '#1a5f2a' : '#666'} />
            <Text style={[styles.tabText, activeTab === 'manual' && styles.activeTabText]}>Manual</Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={[styles.tab, activeTab === 'history' && styles.activeTab]}
            onPress={() => setActiveTab('history')}
          >
            <Ionicons name="time-outline" size={18} color={activeTab === 'history' ? '#1a5f2a' : '#666'} />
            <Text style={[styles.tabText, activeTab === 'history' && styles.activeTabText]}>
              History
            </Text>
          </TouchableOpacity>
        </View>

        {/* Content */}
        {activeTab === 'xero' && renderXeroTab()}
        {activeTab === 'upload' && renderUploadTab()}
        {activeTab === 'manual' && renderManualTab()}
        {activeTab === 'history' && renderHistoryTab()}

        {/* Xero Clients Modal */}
        <Modal
          visible={showXeroClients}
          animationType="slide"
          presentationStyle="pageSheet"
          onRequestClose={() => setShowXeroClients(false)}
        >
          <SafeAreaView style={styles.modalContainer}>
            <View style={styles.modalHeader}>
              <TouchableOpacity onPress={() => setShowXeroClients(false)}>
                <Ionicons name="close" size={28} color="#333" />
              </TouchableOpacity>
              <Text style={styles.modalTitle}>Xero Clients</Text>
              <View style={{ width: 28 }} />
            </View>

            <View style={styles.xeroClientActions}>
              <TouchableOpacity style={styles.selectAllButton} onPress={selectAllXeroClients}>
                <Ionicons
                  name={selectedXeroClients.size === xeroClients.length ? "checkbox" : "square-outline"}
                  size={20}
                  color="#1a5f2a"
                />
                <Text style={styles.selectAllText}>Select All ({xeroClients.length})</Text>
              </TouchableOpacity>

              {selectedXeroClients.size > 0 && (
                <TouchableOpacity
                  style={styles.importButton}
                  onPress={handleImportXeroClients}
                  disabled={loading}
                >
                  {loading ? (
                    <ActivityIndicator color="#fff" size="small" />
                  ) : (
                    <>
                      <Ionicons name="calculator" size={16} color="#fff" />
                      <Text style={styles.importButtonText}>Calculate ({selectedXeroClients.size})</Text>
                    </>
                  )}
                </TouchableOpacity>
              )}
            </View>

            <ScrollView style={styles.modalContent}>
              {xeroClients.map((client) => (
                <TouchableOpacity
                  key={client.id}
                  style={[
                    styles.xeroClientCard,
                    selectedXeroClients.has(client.id) && styles.xeroClientCardSelected
                  ]}
                  onPress={() => toggleXeroClientSelection(client.id)}
                >
                  <View style={styles.xeroClientHeader}>
                    <Ionicons
                      name={selectedXeroClients.has(client.id) ? "checkbox" : "square-outline"}
                      size={22}
                      color="#1a5f2a"
                    />
                    <View style={styles.xeroClientInfo}>
                      <Text style={styles.xeroClientName}>{client.name}</Text>
                      <Text style={styles.xeroClientEmail}>{client.email}</Text>
                    </View>
                    <View style={styles.industryBadge}>
                      <Text style={styles.industryBadgeText}>{client.industry}</Text>
                    </View>
                  </View>

                  <View style={styles.xeroClientFinancials}>
                    <View style={styles.financialItem}>
                      <Text style={styles.financialLabel}>Revenue</Text>
                      <Text style={styles.financialValue}>{formatCurrency(client.financials.revenue)}</Text>
                    </View>
                    <View style={styles.financialItem}>
                      <Text style={styles.financialLabel}>Expenses</Text>
                      <Text style={styles.financialValue}>{formatCurrency(client.financials.expenses)}</Text>
                    </View>
                    <View style={styles.financialItem}>
                      <Text style={styles.financialLabel}>Profit</Text>
                      <Text style={[styles.financialValue, styles.profitValue]}>{formatCurrency(client.financials.profit)}</Text>
                    </View>
                  </View>
                </TouchableOpacity>
              ))}
            </ScrollView>
          </SafeAreaView>
        </Modal>

        {/* Upload Preview Modal */}
        <Modal
          visible={showUploadPreview}
          animationType="slide"
          presentationStyle="pageSheet"
          onRequestClose={() => setShowUploadPreview(false)}
        >
          <SafeAreaView style={styles.modalContainer}>
            <View style={styles.modalHeader}>
              <TouchableOpacity onPress={() => setShowUploadPreview(false)}>
                <Ionicons name="close" size={28} color="#333" />
              </TouchableOpacity>
              <Text style={styles.modalTitle}>Upload Preview</Text>
              <View style={{ width: 28 }} />
            </View>

            <ScrollView style={styles.modalContent}>
              <Text style={styles.previewCount}>{uploadedData.length} client(s) found</Text>

              {uploadedData.map((client, index) => (
                <View key={index} style={styles.previewItem}>
                  <Text style={styles.previewName}>{client.client_name}</Text>
                  <Text style={styles.previewEmail}>{client.client_email}</Text>
                  <Text style={styles.previewProfit}>{formatCurrency(client.profit)}</Text>
                </View>
              ))}

              <TouchableOpacity
                style={[styles.processButton, loading && styles.buttonDisabled]}
                onPress={handleProcessUpload}
                disabled={loading}
              >
                {loading ? (
                  <ActivityIndicator color="#fff" />
                ) : (
                  <>
                    <Ionicons name="checkmark-circle" size={20} color="#fff" />
                    <Text style={styles.processButtonText}>Calculate All Taxes</Text>
                  </>
                )}
              </TouchableOpacity>
            </ScrollView>
          </SafeAreaView>
        </Modal>

        {/* Email Preview Modal */}
        <Modal
          visible={showEmailModal}
          animationType="slide"
          presentationStyle="pageSheet"
          onRequestClose={() => setShowEmailModal(false)}
        >
          <SafeAreaView style={styles.modalContainer}>
            <View style={styles.modalHeader}>
              <TouchableOpacity onPress={() => setShowEmailModal(false)}>
                <Ionicons name="close" size={28} color="#333" />
              </TouchableOpacity>
              <Text style={styles.modalTitle}>Email Preview</Text>
              <View style={{ width: 28 }} />
            </View>

            {emailPreview && (
              <ScrollView style={styles.modalContent}>
                <View style={styles.emailHeader}>
                  <Text style={styles.emailHeaderLabel}>To:</Text>
                  <Text style={styles.emailHeaderValue}>{emailPreview.to_name} ({emailPreview.to})</Text>
                </View>
                <View style={styles.emailHeader}>
                  <Text style={styles.emailHeaderLabel}>Subject:</Text>
                  <Text style={styles.emailHeaderValue}>{emailPreview.subject}</Text>
                </View>

                <View style={styles.emailBody}>
                  <Text style={styles.emailBodyTitle}>Email Content:</Text>
                  <View style={styles.emailPreviewBox}>
                    <Text style={styles.emailPreviewText}>{emailPreview.body_text}</Text>
                  </View>
                </View>

                <View style={styles.mockNotice}>
                  <Ionicons name={emailStatus?.configured ? "checkmark-circle" : "information-circle"} size={20} color={emailStatus?.configured ? "#28a745" : "#856404"} />
                  <Text style={[styles.mockNoticeText, emailStatus?.configured && { color: '#155724' }]}>
                    {emailStatus?.configured 
                      ? `Email will be sent from: ${emailStatus.from_address}`
                      : "Email sending is not configured."
                    }
                  </Text>
                </View>

                <TouchableOpacity style={styles.sendEmailButton} onPress={handleSendEmail} disabled={loading}>
                  {loading ? (
                    <ActivityIndicator color="#fff" />
                  ) : (
                    <>
                      <Ionicons name="send" size={20} color="#fff" />
                      <Text style={styles.sendEmailButtonText}>Send Email</Text>
                    </>
                  )}
                </TouchableOpacity>
              </ScrollView>
            )}
          </SafeAreaView>
        </Modal>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#f5f5f5' },
  keyboardView: { flex: 1 },
  header: { backgroundColor: '#1a5f2a', paddingHorizontal: 20, paddingVertical: 16, paddingTop: 8 },
  headerTitle: { fontSize: 24, fontWeight: 'bold', color: '#fff' },
  headerSubtitle: { fontSize: 13, color: 'rgba(255,255,255,0.8)', marginTop: 2 },
  tabBar: { flexDirection: 'row', backgroundColor: '#fff', borderBottomWidth: 1, borderBottomColor: '#e0e0e0' },
  tab: { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', paddingVertical: 10, gap: 4 },
  activeTab: { borderBottomWidth: 2, borderBottomColor: '#1a5f2a' },
  tabText: { fontSize: 12, color: '#666', fontWeight: '500' },
  activeTabText: { color: '#1a5f2a', fontWeight: '600' },
  xeroTabIcon: { width: 18, height: 18, borderRadius: 4, backgroundColor: '#e0e0e0', alignItems: 'center', justifyContent: 'center' },
  xeroTabIconActive: { backgroundColor: '#13B5EA' },
  xeroTabIconText: { fontSize: 11, fontWeight: 'bold', color: '#666' },
  xeroTabIconTextActive: { color: '#fff' },
  tabContent: { flex: 1, padding: 16 },
  
  // Xero styles
  xeroCard: { backgroundColor: '#fff', borderRadius: 12, padding: 20, marginBottom: 16 },
  xeroHeader: { flexDirection: 'row', alignItems: 'center', marginBottom: 16 },
  xeroLogo: { width: 50, height: 50, borderRadius: 10, backgroundColor: '#13B5EA', alignItems: 'center', justifyContent: 'center', marginRight: 14 },
  xeroLogoText: { fontSize: 16, fontWeight: 'bold', color: '#fff' },
  xeroInfo: { flex: 1 },
  xeroTitle: { fontSize: 18, fontWeight: '600', color: '#333' },
  xeroSubtitle: { fontSize: 13, color: '#666', marginTop: 2 },
  demoBanner: { flexDirection: 'row', alignItems: 'center', backgroundColor: '#fff3cd', borderRadius: 8, padding: 10, marginBottom: 16, gap: 8 },
  demoBannerText: { fontSize: 13, color: '#856404' },
  xeroConnected: { gap: 12 },
  xeroStatusBadge: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  xeroStatusText: { fontSize: 14, color: '#28a745', fontWeight: '500' },
  xeroFetchButton: { backgroundColor: '#13B5EA', borderRadius: 10, paddingVertical: 14, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8 },
  xeroFetchButtonText: { color: '#fff', fontSize: 15, fontWeight: '600' },
  xeroDisconnectButton: { alignItems: 'center', paddingVertical: 8 },
  xeroDisconnectText: { color: '#dc3545', fontSize: 14 },
  xeroConnectButton: { backgroundColor: '#13B5EA', borderRadius: 10, paddingVertical: 16, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8 },
  xeroConnectButtonText: { color: '#fff', fontSize: 16, fontWeight: '600' },
  xeroButtons: { gap: 12 },
  xeroDemoButton: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', paddingVertical: 12, borderRadius: 10, borderWidth: 2, borderColor: '#13B5EA', gap: 8 },
  xeroDemoButtonText: { color: '#13B5EA', fontSize: 14, fontWeight: '600' },
  
  howItWorksCard: { backgroundColor: '#fff', borderRadius: 12, padding: 20, marginBottom: 16 },
  howItWorksTitle: { fontSize: 16, fontWeight: '600', color: '#333', marginBottom: 16 },
  step: { flexDirection: 'row', marginBottom: 16 },
  stepNumber: { width: 28, height: 28, borderRadius: 14, backgroundColor: '#1a5f2a', alignItems: 'center', justifyContent: 'center', marginRight: 12 },
  stepNumberText: { color: '#fff', fontSize: 14, fontWeight: '600' },
  stepContent: { flex: 1 },
  stepTitle: { fontSize: 14, fontWeight: '600', color: '#333' },
  stepDescription: { fontSize: 13, color: '#666', marginTop: 2 },
  
  taxInfoCardSmall: { backgroundColor: '#1a5f2a', borderRadius: 12, padding: 16, marginBottom: 16 },
  taxInfoSmallTitle: { fontSize: 16, fontWeight: '600', color: '#fff' },
  taxInfoSmallSubtitle: { fontSize: 13, color: 'rgba(255,255,255,0.8)', marginTop: 4 },

  // Upload styles
  uploadCard: { backgroundColor: '#fff', borderRadius: 12, padding: 20, marginBottom: 16 },
  uploadTitle: { fontSize: 18, fontWeight: '600', color: '#333', marginBottom: 8 },
  uploadDescription: { fontSize: 14, color: '#666', lineHeight: 20, marginBottom: 16 },
  downloadButton: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', paddingVertical: 14, borderRadius: 10, borderWidth: 2, borderColor: '#1a5f2a', gap: 8 },
  downloadButtonText: { fontSize: 15, fontWeight: '600', color: '#1a5f2a' },
  divider: { height: 1, backgroundColor: '#e0e0e0', marginVertical: 20 },
  uploadButton: { backgroundColor: '#1a5f2a', borderRadius: 10, paddingVertical: 16, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 10 },
  uploadButtonText: { color: '#fff', fontSize: 16, fontWeight: '600' },
  uploadHint: { fontSize: 12, color: '#999', textAlign: 'center', marginTop: 10 },

  // Form styles
  formCard: { backgroundColor: '#fff', borderRadius: 12, padding: 20, marginBottom: 16 },
  formTitle: { fontSize: 18, fontWeight: '600', color: '#333', marginBottom: 16 },
  inputGroup: { marginBottom: 16 },
  inputLabel: { fontSize: 14, fontWeight: '500', color: '#555', marginBottom: 8 },
  inputWrapper: { flexDirection: 'row', alignItems: 'center', backgroundColor: '#f8f9fa', borderRadius: 10, borderWidth: 1, borderColor: '#e0e0e0' },
  inputIcon: { paddingLeft: 14 },
  currencyPrefix: { paddingLeft: 14, fontSize: 16, color: '#666', fontWeight: '500' },
  input: { flex: 1, paddingVertical: 14, paddingHorizontal: 12, fontSize: 16, color: '#333' },
  currencyInput: { paddingLeft: 4 },
  calculateButton: { backgroundColor: '#1a5f2a', borderRadius: 10, paddingVertical: 16, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, marginTop: 8 },
  buttonDisabled: { opacity: 0.7 },
  calculateButtonText: { color: '#fff', fontSize: 16, fontWeight: '600' },

  // Result styles
  resultCard: { backgroundColor: '#fff', borderRadius: 12, padding: 20, marginBottom: 16 },
  resultTitle: { fontSize: 14, color: '#666', marginBottom: 4 },
  clientNameText: { fontSize: 20, fontWeight: '600', color: '#333', marginBottom: 16 },
  resultGrid: { flexDirection: 'row', flexWrap: 'wrap', marginHorizontal: -8 },
  resultItem: { width: '50%', paddingHorizontal: 8, marginBottom: 16 },
  resultLabel: { fontSize: 12, color: '#666', marginBottom: 4 },
  resultValue: { fontSize: 16, fontWeight: '600', color: '#333' },
  taxValue: { color: '#dc3545' },
  afterTaxValue: { color: '#28a745' },
  emailButton: { backgroundColor: '#0078d4', borderRadius: 10, paddingVertical: 14, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8 },
  emailButtonText: { color: '#fff', fontSize: 15, fontWeight: '600' },

  // History styles
  historyContainer: { flex: 1 },
  bulkActions: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingHorizontal: 16, paddingVertical: 12, backgroundColor: '#fff', borderBottomWidth: 1, borderBottomColor: '#e0e0e0' },
  selectAllButton: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  selectAllText: { fontSize: 14, color: '#1a5f2a', fontWeight: '500' },
  sendBulkButton: { flexDirection: 'row', alignItems: 'center', backgroundColor: '#0078d4', paddingHorizontal: 16, paddingVertical: 8, borderRadius: 20, gap: 6 },
  sendBulkText: { color: '#fff', fontSize: 14, fontWeight: '600' },
  emptyState: { alignItems: 'center', justifyContent: 'center', paddingVertical: 60 },
  emptyStateText: { fontSize: 18, fontWeight: '600', color: '#666', marginTop: 16 },
  emptyStateSubtext: { fontSize: 14, color: '#999', marginTop: 4 },
  historyCard: { backgroundColor: '#fff', borderRadius: 12, padding: 16, marginBottom: 12 },
  historyHeader: { flexDirection: 'row', alignItems: 'flex-start', marginBottom: 12 },
  checkboxContainer: { marginRight: 12, marginTop: 2 },
  clientInfo: { flex: 1 },
  historyName: { fontSize: 17, fontWeight: '600', color: '#333' },
  historyEmail: { fontSize: 13, color: '#666', marginTop: 2 },
  emailSentBadge: { backgroundColor: '#d4edda', paddingHorizontal: 10, paddingVertical: 4, borderRadius: 12 },
  emailSentText: { fontSize: 12, color: '#28a745', fontWeight: '500' },
  historyDetails: { backgroundColor: '#f8f9fa', borderRadius: 8, padding: 12, marginBottom: 12 },
  historyRow: { flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 4 },
  historyLabel: { fontSize: 14, color: '#666' },
  historyValue: { fontSize: 14, fontWeight: '600', color: '#333' },
  historyDate: { fontSize: 12, color: '#999', marginBottom: 12 },
  historyActions: { flexDirection: 'row', gap: 12 },
  historyActionButton: { flexDirection: 'row', alignItems: 'center', paddingVertical: 8, paddingHorizontal: 16, borderRadius: 8, backgroundColor: '#e8f5e9', gap: 6 },
  deleteButton: { backgroundColor: '#ffebee' },
  historyActionText: { fontSize: 14, fontWeight: '500', color: '#1a5f2a' },

  // Modal styles
  modalContainer: { flex: 1, backgroundColor: '#fff' },
  modalHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 16, paddingVertical: 16, borderBottomWidth: 1, borderBottomColor: '#e0e0e0' },
  modalTitle: { fontSize: 18, fontWeight: '600', color: '#333' },
  modalContent: { flex: 1, padding: 16 },

  // Xero clients modal
  xeroClientActions: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingHorizontal: 16, paddingVertical: 12, backgroundColor: '#f8f9fa', borderBottomWidth: 1, borderBottomColor: '#e0e0e0' },
  importButton: { flexDirection: 'row', alignItems: 'center', backgroundColor: '#1a5f2a', paddingHorizontal: 16, paddingVertical: 8, borderRadius: 20, gap: 6 },
  importButtonText: { color: '#fff', fontSize: 14, fontWeight: '600' },
  xeroClientCard: { backgroundColor: '#fff', borderRadius: 12, padding: 16, marginBottom: 12, borderWidth: 2, borderColor: 'transparent' },
  xeroClientCardSelected: { borderColor: '#1a5f2a', backgroundColor: '#f0fff4' },
  xeroClientHeader: { flexDirection: 'row', alignItems: 'flex-start', marginBottom: 12 },
  xeroClientInfo: { flex: 1, marginLeft: 12 },
  xeroClientName: { fontSize: 16, fontWeight: '600', color: '#333' },
  xeroClientEmail: { fontSize: 13, color: '#666', marginTop: 2 },
  industryBadge: { backgroundColor: '#e8f5e9', paddingHorizontal: 10, paddingVertical: 4, borderRadius: 12 },
  industryBadgeText: { fontSize: 11, color: '#1a5f2a', fontWeight: '500' },
  xeroClientFinancials: { flexDirection: 'row', backgroundColor: '#f8f9fa', borderRadius: 8, padding: 12 },
  financialItem: { flex: 1, alignItems: 'center' },
  financialLabel: { fontSize: 11, color: '#666', marginBottom: 4 },
  financialValue: { fontSize: 13, fontWeight: '600', color: '#333' },
  profitValue: { color: '#1a5f2a' },

  // Upload preview
  previewCount: { fontSize: 16, fontWeight: '600', color: '#333', marginBottom: 16 },
  previewItem: { backgroundColor: '#f8f9fa', borderRadius: 8, padding: 12, marginBottom: 8 },
  previewName: { fontSize: 15, fontWeight: '600', color: '#333' },
  previewEmail: { fontSize: 13, color: '#666', marginTop: 2 },
  previewProfit: { fontSize: 15, fontWeight: '600', color: '#1a5f2a', marginTop: 4 },
  processButton: { backgroundColor: '#1a5f2a', borderRadius: 10, paddingVertical: 16, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, marginTop: 20, marginBottom: 40 },
  processButtonText: { color: '#fff', fontSize: 16, fontWeight: '600' },

  // Email preview
  emailHeader: { flexDirection: 'row', marginBottom: 12 },
  emailHeaderLabel: { fontSize: 14, fontWeight: '600', color: '#666', width: 60 },
  emailHeaderValue: { fontSize: 14, color: '#333', flex: 1 },
  emailBody: { marginTop: 16 },
  emailBodyTitle: { fontSize: 14, fontWeight: '600', color: '#666', marginBottom: 12 },
  emailPreviewBox: { backgroundColor: '#f8f9fa', borderRadius: 8, padding: 16, borderWidth: 1, borderColor: '#e0e0e0' },
  emailPreviewText: { fontSize: 14, color: '#333', lineHeight: 22 },
  mockNotice: { flexDirection: 'row', alignItems: 'flex-start', backgroundColor: '#d4edda', borderRadius: 8, padding: 12, marginTop: 20, gap: 8 },
  mockNoticeText: { flex: 1, fontSize: 13, color: '#155724', lineHeight: 18 },
  sendEmailButton: { backgroundColor: '#0078d4', borderRadius: 10, paddingVertical: 16, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, marginTop: 20, marginBottom: 40 },
  sendEmailButtonText: { color: '#fff', fontSize: 16, fontWeight: '600' },
});
