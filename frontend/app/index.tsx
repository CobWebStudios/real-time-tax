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
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';

const API_URL = process.env.EXPO_PUBLIC_BACKEND_URL || '';

interface TaxBracket {
  min_income: number;
  max_income: number | null;
  rate: number;
  tax_in_bracket: number;
}

interface TaxCalculation {
  id: string;
  client_name: string;
  client_email: string;
  profit: number;
  total_tax: number;
  after_tax_income: number;
  effective_rate: number;
  tax_year: string;
  created_at: string;
  email_sent: boolean;
}

interface EmailPreview {
  subject: string;
  to: string;
  to_name: string;
  body_html: string;
  body_text: string;
}

export default function TaxCalculator() {
  const [activeTab, setActiveTab] = useState<'calculator' | 'history'>('calculator');
  const [clientName, setClientName] = useState('');
  const [clientEmail, setClientEmail] = useState('');
  const [profit, setProfit] = useState('');
  const [loading, setLoading] = useState(false);
  const [calculations, setCalculations] = useState<TaxCalculation[]>([]);
  const [selectedCalculation, setSelectedCalculation] = useState<TaxCalculation | null>(null);
  const [emailPreview, setEmailPreview] = useState<EmailPreview | null>(null);
  const [showEmailModal, setShowEmailModal] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [taxBrackets, setTaxBrackets] = useState<any>(null);

  // Fetch calculations on mount
  useEffect(() => {
    fetchCalculations();
    fetchTaxBrackets();
  }, []);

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

  const handleCalculate = async () => {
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
      const response = await fetch(`${API_URL}/api/calculations`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          client_name: clientName.trim(),
          client_email: clientEmail.trim(),
          profit: Number(profit),
        }),
      });

      if (!response.ok) throw new Error('Calculation failed');

      const result = await response.json();
      setSelectedCalculation(result);
      setCalculations(prev => [result, ...prev]);
      
      // Clear form
      setClientName('');
      setClientEmail('');
      setProfit('');
      
      Alert.alert('Success', 'Tax calculation completed!');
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
          'Email Sent (Mock)',
          'The email preview has been generated. Configure Outlook integration for real email sending.',
          [{ text: 'OK' }]
        );
        setShowEmailModal(false);
        fetchCalculations();
      }
    } catch (error) {
      Alert.alert('Error', 'Failed to send email');
    } finally {
      setLoading(false);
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

  const renderCalculator = () => (
    <ScrollView style={styles.tabContent} showsVerticalScrollIndicator={false}>
      {/* Tax Year Info */}
      {taxBrackets && (
        <View style={styles.taxYearCard}>
          <View style={styles.taxYearHeader}>
            <Ionicons name="calendar" size={20} color="#fff" />
            <Text style={styles.taxYearTitle}>Tax Year {taxBrackets.year}</Text>
          </View>
          <Text style={styles.taxYearSubtitle}>
            {taxBrackets.effective_from} to {taxBrackets.effective_to}
          </Text>
          <View style={styles.bracketsContainer}>
            {taxBrackets.brackets.map((bracket: any, index: number) => (
              <View key={index} style={styles.bracketRow}>
                <Text style={styles.bracketRange}>{bracket.range}</Text>
                <Text style={styles.bracketRate}>{bracket.rate}</Text>
              </View>
            ))}
          </View>
        </View>
      )}

      {/* Input Form */}
      <View style={styles.formCard}>
        <Text style={styles.formTitle}>New Tax Calculation</Text>
        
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
          onPress={handleCalculate}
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

      {/* Latest Result */}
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
              <Text style={styles.resultLabel}>Tax</Text>
              <Text style={[styles.resultValue, styles.taxValue]}>{formatCurrency(selectedCalculation.total_tax)}</Text>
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
            <Text style={styles.emailButtonText}>Preview & Send Email</Text>
          </TouchableOpacity>
        </View>
      )}
    </ScrollView>
  );

  const renderHistory = () => (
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
          <Text style={styles.emptyStateSubtext}>Create your first tax calculation above</Text>
        </View>
      ) : (
        calculations.map((calc) => (
          <View key={calc.id} style={styles.historyCard}>
            <View style={styles.historyHeader}>
              <View>
                <Text style={styles.historyName}>{calc.client_name}</Text>
                <Text style={styles.historyEmail}>{calc.client_email}</Text>
              </View>
              {calc.email_sent && (
                <View style={styles.emailSentBadge}>
                  <Ionicons name="checkmark-circle" size={14} color="#28a745" />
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
                <Text style={styles.historyLabel}>Tax:</Text>
                <Text style={[styles.historyValue, { color: '#dc3545' }]}>{formatCurrency(calc.total_tax)}</Text>
              </View>
              <View style={styles.historyRow}>
                <Text style={styles.historyLabel}>After Tax:</Text>
                <Text style={[styles.historyValue, { color: '#28a745' }]}>{formatCurrency(calc.after_tax_income)}</Text>
              </View>
              <View style={styles.historyRow}>
                <Text style={styles.historyLabel}>Rate:</Text>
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
                <Text style={styles.historyActionText}>Email</Text>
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
          <Text style={styles.headerSubtitle}>Individual Tax Rates</Text>
        </View>

        {/* Tabs */}
        <View style={styles.tabBar}>
          <TouchableOpacity
            style={[styles.tab, activeTab === 'calculator' && styles.activeTab]}
            onPress={() => setActiveTab('calculator')}
          >
            <Ionicons
              name="calculator"
              size={20}
              color={activeTab === 'calculator' ? '#1a5f2a' : '#666'}
            />
            <Text style={[styles.tabText, activeTab === 'calculator' && styles.activeTabText]}>
              Calculator
            </Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={[styles.tab, activeTab === 'history' && styles.activeTab]}
            onPress={() => setActiveTab('history')}
          >
            <Ionicons
              name="time"
              size={20}
              color={activeTab === 'history' ? '#1a5f2a' : '#666'}
            />
            <Text style={[styles.tabText, activeTab === 'history' && styles.activeTabText]}>
              History ({calculations.length})
            </Text>
          </TouchableOpacity>
        </View>

        {/* Content */}
        {activeTab === 'calculator' ? renderCalculator() : renderHistory()}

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
                  <Ionicons name="information-circle" size={20} color="#856404" />
                  <Text style={styles.mockNoticeText}>
                    This is a MOCK email preview. Configure Microsoft Outlook integration to send real emails.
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
                      <Text style={styles.sendEmailButtonText}>Send Email (Mock)</Text>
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
    fontSize: 28,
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
    paddingVertical: 14,
    gap: 8,
  },
  activeTab: {
    borderBottomWidth: 2,
    borderBottomColor: '#1a5f2a',
  },
  tabText: {
    fontSize: 14,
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
  taxYearCard: {
    backgroundColor: '#1a5f2a',
    borderRadius: 12,
    padding: 16,
    marginBottom: 16,
  },
  taxYearHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  taxYearTitle: {
    fontSize: 18,
    fontWeight: 'bold',
    color: '#fff',
  },
  taxYearSubtitle: {
    fontSize: 12,
    color: 'rgba(255,255,255,0.8)',
    marginTop: 4,
    marginBottom: 12,
  },
  bracketsContainer: {
    backgroundColor: 'rgba(255,255,255,0.1)',
    borderRadius: 8,
    padding: 12,
  },
  bracketRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingVertical: 6,
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(255,255,255,0.1)',
  },
  bracketRange: {
    fontSize: 13,
    color: '#fff',
  },
  bracketRate: {
    fontSize: 13,
    color: '#fff',
    fontWeight: '600',
  },
  formCard: {
    backgroundColor: '#fff',
    borderRadius: 12,
    padding: 20,
    marginBottom: 16,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.05,
    shadowRadius: 4,
    elevation: 2,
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
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.05,
    shadowRadius: 4,
    elevation: 2,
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
    fontSize: 18,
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
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.05,
    shadowRadius: 4,
    elevation: 2,
  },
  historyHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    marginBottom: 12,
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
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#d4edda',
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 12,
    gap: 4,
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
