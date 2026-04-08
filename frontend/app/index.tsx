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

export default function TaxCalculator() {
  const [activeTab, setActiveTab] = useState<'upload' | 'manual' | 'history'>('upload');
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

  useEffect(() => {
    fetchCalculations();
    fetchTaxBrackets();
    fetchEmailStatus();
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

      // Read file content
      const fileContent = await FileSystem.readAsStringAsync(file.uri, {
        encoding: FileSystem.EncodingType.Base64,
      });

      // Parse Excel
      const workbook = XLSX.read(fileContent, { type: 'base64' });
      const sheetName = workbook.SheetNames[0];
      const worksheet = workbook.Sheets[sheetName];
      const jsonData = XLSX.utils.sheet_to_json(worksheet);

      // Map to expected format
      const clients = jsonData.map((row: any) => ({
        client_name: row['Client Name'] || row['client_name'] || '',
        client_email: row['Client Email'] || row['client_email'] || '',
        profit: parseFloat(row['Annual Profit (NZD)'] || row['profit'] || row['Profit'] || 0),
      })).filter((c: any) => c.client_name && c.client_email && c.profit > 0);

      if (clients.length === 0) {
        Alert.alert('Error', 'No valid client data found in the Excel file. Please check the format.');
        setLoading(false);
        return;
      }

      setUploadedData(clients);
      setShowUploadPreview(true);
      setLoading(false);
    } catch (error) {
      console.error('Error picking document:', error);
      Alert.alert('Error', 'Failed to read Excel file. Please ensure it is a valid .xlsx file.');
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
        Alert.alert(
          'Success',
          `Processed ${result.processed} client calculations!`,
          [{ text: 'OK' }]
        );
        setShowUploadPreview(false);
        setUploadedData([]);
        fetchCalculations();
        setActiveTab('history');
      }
    } catch (error) {
      Alert.alert('Error', 'Failed to process calculations. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  const handleManualCalculate = async () => {
    if (!clientName.trim()) {
      Alert.alert('Error', 'Please enter client name');
      return;
    }
    if (!clientEmail.trim()) {
      Alert.alert('Error', 'Please enter client email');
      return;
    }
    if (!profit.trim() || isNaN(Number(profit)) || Number(profit) <= 0) {
      Alert.alert('Error', 'Please enter a valid profit amount');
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
      Alert.alert('Error', 'Failed to calculate tax. Please try again.');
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
        Alert.alert(
          'Email Sent',
          `Email successfully sent to ${emailPreview?.to}`,
          [{ text: 'OK' }]
        );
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
                Alert.alert(
                  'Emails Sent',
                  `Successfully sent ${result.sent_count} email(s)${result.failed_count > 0 ? `. ${result.failed_count} failed.` : ''}`,
                  [{ text: 'OK' }]
                );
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
              await fetch(`${API_URL}/api/calculations/${id}`, {
                method: 'DELETE',
              });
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

  const renderUploadTab = () => (
    <ScrollView style={styles.tabContent} showsVerticalScrollIndicator={false}>
      {/* Tax Info Card */}
      {taxBrackets && (
        <View style={styles.taxInfoCard}>
          <View style={styles.taxInfoHeader}>
            <Ionicons name="calendar" size={20} color="#fff" />
            <Text style={styles.taxInfoTitle}>Tax Year {taxBrackets.tax_year}</Text>
          </View>
          <Text style={styles.taxInfoSubtitle}>
            {taxBrackets.effective_from} to {taxBrackets.effective_to}
          </Text>

          <View style={styles.taxSection}>
            <Text style={styles.taxSectionTitle}>Income Tax Brackets</Text>
            {taxBrackets.income_tax_brackets.map((bracket, index) => (
              <View key={index} style={styles.bracketRow}>
                <Text style={styles.bracketRange}>{bracket.range}</Text>
                <Text style={styles.bracketRate}>{bracket.rate}</Text>
              </View>
            ))}
          </View>

          <View style={styles.accSection}>
            <Text style={styles.taxSectionTitle}>ACC Earners&apos; Levy</Text>
            <View style={styles.bracketRow}>
              <Text style={styles.bracketRange}>Rate</Text>
              <Text style={styles.bracketRate}>{taxBrackets.acc_levy.rate}</Text>
            </View>
            <View style={styles.bracketRow}>
              <Text style={styles.bracketRange}>Max Earnings</Text>
              <Text style={styles.bracketRate}>{taxBrackets.acc_levy.max_earnings}</Text>
            </View>
          </View>
        </View>
      )}

      {/* Upload Section */}
      <View style={styles.uploadCard}>
        <Text style={styles.uploadTitle}>Upload Client Data</Text>
        <Text style={styles.uploadDescription}>
          Download the Excel template, fill in your client data, then upload to calculate taxes for all clients at once.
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

        <Text style={styles.uploadHint}>
          Supported formats: .xlsx, .xls
        </Text>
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
              <Text style={styles.resultLabel}>Total Deductions</Text>
              <Text style={[styles.resultValue, styles.taxValue]}>{formatCurrency(selectedCalculation.total_deductions)}</Text>
            </View>
            <View style={styles.resultItem}>
              <Text style={styles.resultLabel}>After Tax</Text>
              <Text style={[styles.resultValue, styles.afterTaxValue]}>{formatCurrency(selectedCalculation.after_tax_income)}</Text>
            </View>
            <View style={styles.resultItem}>
              <Text style={styles.resultLabel}>Effective Rate</Text>
              <Text style={styles.resultValue}>{selectedCalculation.effective_rate.toFixed(2)}%</Text>
            </View>
          </View>

          <TouchableOpacity
            style={styles.emailButton}
            onPress={() => handleEmailPreview(selectedCalculation)}
          >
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
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor="#1a5f2a" />
        }
      >
        {calculations.length === 0 ? (
          <View style={styles.emptyState}>
            <Ionicons name="document-text-outline" size={60} color="#ccc" />
            <Text style={styles.emptyStateText}>No calculations yet</Text>
            <Text style={styles.emptyStateSubtext}>Upload an Excel file or add manually</Text>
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
                  <Text style={styles.historyLabel}>Income Tax:</Text>
                  <Text style={[styles.historyValue, { color: '#dc3545' }]}>{formatCurrency(calc.income_tax)}</Text>
                </View>
                <View style={styles.historyRow}>
                  <Text style={styles.historyLabel}>ACC Levy:</Text>
                  <Text style={[styles.historyValue, { color: '#dc3545' }]}>{formatCurrency(calc.acc_levy)}</Text>
                </View>
                <View style={styles.historyRow}>
                  <Text style={styles.historyLabel}>After Tax:</Text>
                  <Text style={[styles.historyValue, { color: '#28a745' }]}>{formatCurrency(calc.after_tax_income)}</Text>
                </View>
                <View style={styles.historyRow}>
                  <Text style={styles.historyLabel}>Effective Rate:</Text>
                  <Text style={styles.historyValue}>{calc.effective_rate.toFixed(2)}%</Text>
                </View>
              </View>

              <Text style={styles.historyDate}>{formatDate(calc.created_at)}</Text>

              <View style={styles.historyActions}>
                <TouchableOpacity
                  style={styles.historyActionButton}
                  onPress={() => handleEmailPreview(calc)}
                >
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
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
        style={styles.keyboardView}
      >
        {/* Header */}
        <View style={styles.header}>
          <Text style={styles.headerTitle}>NZ Tax Calculator</Text>
          <Text style={styles.headerSubtitle}>Income Tax + ACC Levies</Text>
        </View>

        {/* Tabs */}
        <View style={styles.tabBar}>
          <TouchableOpacity
            style={[styles.tab, activeTab === 'upload' && styles.activeTab]}
            onPress={() => setActiveTab('upload')}
          >
            <Ionicons
              name="cloud-upload-outline"
              size={18}
              color={activeTab === 'upload' ? '#1a5f2a' : '#666'}
            />
            <Text style={[styles.tabText, activeTab === 'upload' && styles.activeTabText]}>
              Upload
            </Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={[styles.tab, activeTab === 'manual' && styles.activeTab]}
            onPress={() => setActiveTab('manual')}
          >
            <Ionicons
              name="calculator-outline"
              size={18}
              color={activeTab === 'manual' ? '#1a5f2a' : '#666'}
            />
            <Text style={[styles.tabText, activeTab === 'manual' && styles.activeTabText]}>
              Manual
            </Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={[styles.tab, activeTab === 'history' && styles.activeTab]}
            onPress={() => setActiveTab('history')}
          >
            <Ionicons
              name="time-outline"
              size={18}
              color={activeTab === 'history' ? '#1a5f2a' : '#666'}
            />
            <Text style={[styles.tabText, activeTab === 'history' && styles.activeTabText]}>
              History ({calculations.length})
            </Text>
          </TouchableOpacity>
        </View>

        {/* Content */}
        {activeTab === 'upload' && renderUploadTab()}
        {activeTab === 'manual' && renderManualTab()}
        {activeTab === 'history' && renderHistoryTab()}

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
              <Text style={styles.previewCount}>
                {uploadedData.length} client(s) found in file
              </Text>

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
                  <Text style={styles.emailBodyTitle}>Email Content Preview:</Text>
                  <View style={styles.emailPreviewBox}>
                    <Text style={styles.emailPreviewText}>{emailPreview.body_text}</Text>
                  </View>
                </View>

                <View style={styles.mockNotice}>
                  <Ionicons name={emailStatus?.configured ? "checkmark-circle" : "information-circle"} size={20} color={emailStatus?.configured ? "#28a745" : "#856404"} />
                  <Text style={[styles.mockNoticeText, emailStatus?.configured && { color: '#155724' }]}>
                    {emailStatus?.configured 
                      ? `Email will be sent from: ${emailStatus.from_address}`
                      : "Email sending is not configured. Contact administrator."
                    }
                  </Text>
                </View>

                <TouchableOpacity
                  style={styles.sendEmailButton}
                  onPress={handleSendEmail}
                  disabled={loading}
                >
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
  container: {
    flex: 1,
    backgroundColor: '#f5f5f5',
  },
  keyboardView: {
    flex: 1,
  },
  header: {
    backgroundColor: '#1a5f2a',
    paddingHorizontal: 20,
    paddingVertical: 20,
    paddingTop: 10,
  },
  headerTitle: {
    fontSize: 26,
    fontWeight: 'bold',
    color: '#fff',
  },
  headerSubtitle: {
    fontSize: 14,
    color: 'rgba(255,255,255,0.8)',
    marginTop: 4,
  },
  tabBar: {
    flexDirection: 'row',
    backgroundColor: '#fff',
    borderBottomWidth: 1,
    borderBottomColor: '#e0e0e0',
  },
  tab: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 12,
    gap: 6,
  },
  activeTab: {
    borderBottomWidth: 2,
    borderBottomColor: '#1a5f2a',
  },
  tabText: {
    fontSize: 13,
    color: '#666',
    fontWeight: '500',
  },
  activeTabText: {
    color: '#1a5f2a',
    fontWeight: '600',
  },
  tabContent: {
    flex: 1,
    padding: 16,
  },
  taxInfoCard: {
    backgroundColor: '#1a5f2a',
    borderRadius: 12,
    padding: 16,
    marginBottom: 16,
  },
  taxInfoHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  taxInfoTitle: {
    fontSize: 18,
    fontWeight: 'bold',
    color: '#fff',
  },
  taxInfoSubtitle: {
    fontSize: 12,
    color: 'rgba(255,255,255,0.8)',
    marginTop: 4,
    marginBottom: 12,
  },
  taxSection: {
    backgroundColor: 'rgba(255,255,255,0.1)',
    borderRadius: 8,
    padding: 12,
    marginBottom: 8,
  },
  accSection: {
    backgroundColor: 'rgba(255,255,255,0.15)',
    borderRadius: 8,
    padding: 12,
  },
  taxSectionTitle: {
    fontSize: 13,
    fontWeight: '600',
    color: '#fff',
    marginBottom: 8,
  },
  bracketRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingVertical: 4,
  },
  bracketRange: {
    fontSize: 12,
    color: 'rgba(255,255,255,0.9)',
  },
  bracketRate: {
    fontSize: 12,
    color: '#fff',
    fontWeight: '600',
  },
  uploadCard: {
    backgroundColor: '#fff',
    borderRadius: 12,
    padding: 20,
    marginBottom: 16,
  },
  uploadTitle: {
    fontSize: 18,
    fontWeight: '600',
    color: '#333',
    marginBottom: 8,
  },
  uploadDescription: {
    fontSize: 14,
    color: '#666',
    lineHeight: 20,
    marginBottom: 16,
  },
  downloadButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 14,
    borderRadius: 10,
    borderWidth: 2,
    borderColor: '#1a5f2a',
    gap: 8,
  },
  downloadButtonText: {
    fontSize: 15,
    fontWeight: '600',
    color: '#1a5f2a',
  },
  divider: {
    height: 1,
    backgroundColor: '#e0e0e0',
    marginVertical: 20,
  },
  uploadButton: {
    backgroundColor: '#1a5f2a',
    borderRadius: 10,
    paddingVertical: 16,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
  },
  uploadButtonText: {
    color: '#fff',
    fontSize: 16,
    fontWeight: '600',
  },
  uploadHint: {
    fontSize: 12,
    color: '#999',
    textAlign: 'center',
    marginTop: 10,
  },
  formCard: {
    backgroundColor: '#fff',
    borderRadius: 12,
    padding: 20,
    marginBottom: 16,
  },
  formTitle: {
    fontSize: 18,
    fontWeight: '600',
    color: '#333',
    marginBottom: 16,
  },
  inputGroup: {
    marginBottom: 16,
  },
  inputLabel: {
    fontSize: 14,
    fontWeight: '500',
    color: '#555',
    marginBottom: 8,
  },
  inputWrapper: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#f8f9fa',
    borderRadius: 10,
    borderWidth: 1,
    borderColor: '#e0e0e0',
  },
  inputIcon: {
    paddingLeft: 14,
  },
  currencyPrefix: {
    paddingLeft: 14,
    fontSize: 16,
    color: '#666',
    fontWeight: '500',
  },
  input: {
    flex: 1,
    paddingVertical: 14,
    paddingHorizontal: 12,
    fontSize: 16,
    color: '#333',
  },
  currencyInput: {
    paddingLeft: 4,
  },
  calculateButton: {
    backgroundColor: '#1a5f2a',
    borderRadius: 10,
    paddingVertical: 16,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    marginTop: 8,
  },
  buttonDisabled: {
    opacity: 0.7,
  },
  calculateButtonText: {
    color: '#fff',
    fontSize: 16,
    fontWeight: '600',
  },
  resultCard: {
    backgroundColor: '#fff',
    borderRadius: 12,
    padding: 20,
    marginBottom: 16,
  },
  resultTitle: {
    fontSize: 14,
    color: '#666',
    marginBottom: 4,
  },
  clientNameText: {
    fontSize: 20,
    fontWeight: '600',
    color: '#333',
    marginBottom: 16,
  },
  resultGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    marginHorizontal: -8,
  },
  resultItem: {
    width: '50%',
    paddingHorizontal: 8,
    marginBottom: 16,
  },
  resultLabel: {
    fontSize: 12,
    color: '#666',
    marginBottom: 4,
  },
  resultValue: {
    fontSize: 16,
    fontWeight: '600',
    color: '#333',
  },
  taxValue: {
    color: '#dc3545',
  },
  afterTaxValue: {
    color: '#28a745',
  },
  emailButton: {
    backgroundColor: '#0078d4',
    borderRadius: 10,
    paddingVertical: 14,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  emailButtonText: {
    color: '#fff',
    fontSize: 15,
    fontWeight: '600',
  },
  historyContainer: {
    flex: 1,
  },
  bulkActions: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingVertical: 12,
    backgroundColor: '#fff',
    borderBottomWidth: 1,
    borderBottomColor: '#e0e0e0',
  },
  selectAllButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  selectAllText: {
    fontSize: 14,
    color: '#1a5f2a',
    fontWeight: '500',
  },
  sendBulkButton: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#0078d4',
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderRadius: 20,
    gap: 6,
  },
  sendBulkText: {
    color: '#fff',
    fontSize: 14,
    fontWeight: '600',
  },
  emptyState: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 60,
  },
  emptyStateText: {
    fontSize: 18,
    fontWeight: '600',
    color: '#666',
    marginTop: 16,
  },
  emptyStateSubtext: {
    fontSize: 14,
    color: '#999',
    marginTop: 4,
  },
  historyCard: {
    backgroundColor: '#fff',
    borderRadius: 12,
    padding: 16,
    marginBottom: 12,
  },
  historyHeader: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    marginBottom: 12,
  },
  checkboxContainer: {
    marginRight: 12,
    marginTop: 2,
  },
  clientInfo: {
    flex: 1,
  },
  historyName: {
    fontSize: 17,
    fontWeight: '600',
    color: '#333',
  },
  historyEmail: {
    fontSize: 13,
    color: '#666',
    marginTop: 2,
  },
  emailSentBadge: {
    backgroundColor: '#d4edda',
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 12,
  },
  emailSentText: {
    fontSize: 12,
    color: '#28a745',
    fontWeight: '500',
  },
  historyDetails: {
    backgroundColor: '#f8f9fa',
    borderRadius: 8,
    padding: 12,
    marginBottom: 12,
  },
  historyRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingVertical: 4,
  },
  historyLabel: {
    fontSize: 14,
    color: '#666',
  },
  historyValue: {
    fontSize: 14,
    fontWeight: '600',
    color: '#333',
  },
  historyDate: {
    fontSize: 12,
    color: '#999',
    marginBottom: 12,
  },
  historyActions: {
    flexDirection: 'row',
    gap: 12,
  },
  historyActionButton: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 8,
    paddingHorizontal: 16,
    borderRadius: 8,
    backgroundColor: '#e8f5e9',
    gap: 6,
  },
  deleteButton: {
    backgroundColor: '#ffebee',
  },
  historyActionText: {
    fontSize: 14,
    fontWeight: '500',
    color: '#1a5f2a',
  },
  modalContainer: {
    flex: 1,
    backgroundColor: '#fff',
  },
  modalHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 16,
    borderBottomWidth: 1,
    borderBottomColor: '#e0e0e0',
  },
  modalTitle: {
    fontSize: 18,
    fontWeight: '600',
    color: '#333',
  },
  modalContent: {
    flex: 1,
    padding: 16,
  },
  previewCount: {
    fontSize: 16,
    fontWeight: '600',
    color: '#333',
    marginBottom: 16,
  },
  previewItem: {
    backgroundColor: '#f8f9fa',
    borderRadius: 8,
    padding: 12,
    marginBottom: 8,
  },
  previewName: {
    fontSize: 15,
    fontWeight: '600',
    color: '#333',
  },
  previewEmail: {
    fontSize: 13,
    color: '#666',
    marginTop: 2,
  },
  previewProfit: {
    fontSize: 15,
    fontWeight: '600',
    color: '#1a5f2a',
    marginTop: 4,
  },
  processButton: {
    backgroundColor: '#1a5f2a',
    borderRadius: 10,
    paddingVertical: 16,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    marginTop: 20,
    marginBottom: 40,
  },
  processButtonText: {
    color: '#fff',
    fontSize: 16,
    fontWeight: '600',
  },
  emailHeader: {
    flexDirection: 'row',
    marginBottom: 12,
  },
  emailHeaderLabel: {
    fontSize: 14,
    fontWeight: '600',
    color: '#666',
    width: 60,
  },
  emailHeaderValue: {
    fontSize: 14,
    color: '#333',
    flex: 1,
  },
  emailBody: {
    marginTop: 16,
  },
  emailBodyTitle: {
    fontSize: 14,
    fontWeight: '600',
    color: '#666',
    marginBottom: 12,
  },
  emailPreviewBox: {
    backgroundColor: '#f8f9fa',
    borderRadius: 8,
    padding: 16,
    borderWidth: 1,
    borderColor: '#e0e0e0',
  },
  emailPreviewText: {
    fontSize: 14,
    color: '#333',
    lineHeight: 22,
  },
  mockNotice: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    backgroundColor: '#fff3cd',
    borderRadius: 8,
    padding: 12,
    marginTop: 20,
    gap: 8,
  },
  mockNoticeText: {
    flex: 1,
    fontSize: 13,
    color: '#856404',
    lineHeight: 18,
  },
  sendEmailButton: {
    backgroundColor: '#0078d4',
    borderRadius: 10,
    paddingVertical: 16,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    marginTop: 20,
    marginBottom: 40,
  },
  sendEmailButtonText: {
    color: '#fff',
    fontSize: 16,
    fontWeight: '600',
  },
});
