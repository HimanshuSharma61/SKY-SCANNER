// Fair Orbit Payment Gateway Controller
// Handles Card, UPI, Net Banking, Wallet payments and promo discounts

import { initCurrencyRates, formatCurrency } from './currency-service.js';

const PENDING_CHECKOUT_KEY = 'fairorbit_pending_checkout';
const COMPLETED_CHECKOUT_KEY = 'fairorbit_completed_checkout';
const CONFIRMED_FLIGHTS_KEY = 'skyscanner_all_confirmed_bookings';

let pendingCheckout = null;
let selectedMethod = 'card';
let selectedBank = 'HDFC Bank';
let selectedWallet = 'Amazon Pay Balance';
let appliedPromo = null;

document.addEventListener('DOMContentLoaded', async () => {
  await initCurrencyRates();
  loadPendingCheckout();
  setupPaymentTabs();
  setupCardHelpers();
  setupUpiHelpers();
  setupNetBankingHelpers();
  setupWalletHelpers();
  setupPromoCode();
  setupFormSubmit();
});

function loadPendingCheckout() {
  const layoutGrid = document.getElementById('payment-layout-grid');
  const emptyCard = document.getElementById('empty-checkout-card');
  const progressCard = document.getElementById('payment-progress-card');

  try {
    const raw = localStorage.getItem(PENDING_CHECKOUT_KEY);
    if (!raw) {
      if (layoutGrid) layoutGrid.style.display = 'none';
      if (progressCard) progressCard.style.display = 'none';
      if (emptyCard) emptyCard.style.display = 'block';
      return;
    }

    pendingCheckout = JSON.parse(raw);
    if (!pendingCheckout || !pendingCheckout.booking) {
      throw new Error('Invalid checkout payload');
    }
  } catch {
    if (layoutGrid) layoutGrid.style.display = 'none';
    if (progressCard) progressCard.style.display = 'none';
    if (emptyCard) emptyCard.style.display = 'block';
    return;
  }

  // Update progress labels per booking type
  const step1 = document.getElementById('step-label-1');
  const step2 = document.getElementById('step-label-2');
  const typePill = document.getElementById('summary-type-pill');

  if (pendingCheckout.type === 'flight') {
    if (step1) step1.textContent = '1. Deals';
    if (step2) step2.textContent = '2. Passenger Details';
    if (typePill) typePill.textContent = 'FLIGHT BOOKING';
  } else if (pendingCheckout.type === 'hotel') {
    if (step1) step1.textContent = '1. Room & Rate';
    if (step2) step2.textContent = '2. Guest Information';
    if (typePill) typePill.textContent = 'HOTEL RESERVATION';
  } else if (pendingCheckout.type === 'car') {
    if (step1) step1.textContent = '1. Protection & Extras';
    if (step2) step2.textContent = '2. Driver Details';
    if (typePill) typePill.textContent = 'CAR HIRE RESERVATION';
  }

  document.getElementById('summary-title').textContent = pendingCheckout.title || 'Travel Booking';
  document.getElementById('summary-subtitle').textContent = pendingCheckout.subtitle || '';
  document.getElementById('summary-customer-name').textContent = pendingCheckout.customer?.name || 'Traveller';
  document.getElementById('summary-customer-contact').textContent = pendingCheckout.customer?.email || '';

  // Pre-fill cardholder name with customer name
  const holderInput = document.getElementById('card-holder');
  if (holderInput && !holderInput.value && pendingCheckout.customer?.name) {
    holderInput.value = pendingCheckout.customer.name;
  }

  renderOrderSummary();
}

function getDiscountAmountINR() {
  if (!pendingCheckout || !appliedPromo) return 0;
  const base = Number(pendingCheckout.totalAmountINR) || 0;
  if (appliedPromo.code === 'FAIRORBIT10') {
    return Math.round(base * 0.10);
  }
  if (appliedPromo.code === 'ORBIT500') {
    return Math.min(500, Math.max(0, base - 100));
  }
  return 0;
}

function getFinalAmountINR() {
  const base = Number(pendingCheckout?.totalAmountINR) || 0;
  return Math.max(0, base - getDiscountAmountINR());
}

function renderOrderSummary() {
  if (!pendingCheckout) return;
  const currency = pendingCheckout.currency || 'INR';
  const breakdown = document.getElementById('summary-breakdown');
  const payBtn = document.getElementById('btn-pay-now');
  const discountINR = getDiscountAmountINR();
  const finalINR = getFinalAmountINR();

  const linesHtml = (pendingCheckout.lineItems || [])
    .map(item => `
      <div class="summary-line">
        <span>${item.label}</span>
        <span>${formatCurrency(item.amountINR, currency)}</span>
      </div>
    `).join('');

  const discountHtml = discountINR > 0
    ? `
      <div class="summary-line discount">
        <span>Promo (${appliedPromo.code}):</span>
        <span>-${formatCurrency(discountINR, currency)}</span>
      </div>
    ` : '';

  if (breakdown) {
    breakdown.innerHTML = `
      ${linesHtml}
      ${discountHtml}
      <div class="summary-line total-line">
        <strong>Total Payable:</strong>
        <strong class="text-primary">${formatCurrency(finalINR, currency)}</strong>
      </div>
    `;
  }

  if (payBtn) {
    payBtn.innerHTML = `<span>🔒 Pay ${formatCurrency(finalINR, currency)} Securely ➔</span>`;
  }
}

function setupPaymentTabs() {
  const tabs = document.querySelectorAll('.pm-tab-btn');
  const panels = document.querySelectorAll('.pm-panel');

  tabs.forEach(tab => {
    tab.addEventListener('click', () => {
      hideError();
      selectedMethod = tab.getAttribute('data-method') || 'card';

      tabs.forEach(t => {
        t.classList.remove('active');
        t.setAttribute('aria-selected', 'false');
      });
      tab.classList.add('active');
      tab.setAttribute('aria-selected', 'true');

      panels.forEach(p => p.classList.remove('active'));
      document.getElementById(`panel-${selectedMethod}`)?.classList.add('active');
    });
  });
}

function detectCardNetwork(digits) {
  if (digits.startsWith('4')) return 'VISA';
  if (/^(5[1-5]|2[2-7])/.test(digits)) return 'MASTERCARD';
  if (/^(34|37)/.test(digits)) return 'AMEX';
  if (/^(60|65|81|82|508)/.test(digits)) return 'RUPAY';
  return '';
}

function setupCardHelpers() {
  const numInput = document.getElementById('card-number');
  const expInput = document.getElementById('card-expiry');
  const cvvInput = document.getElementById('card-cvv');
  const badge = document.getElementById('card-network-badge');

  numInput?.addEventListener('input', (e) => {
    const digits = e.target.value.replace(/\D/g, '').slice(0, 16);
    e.target.value = digits.replace(/(.{4})/g, '$1 ').trim();

    const network = detectCardNetwork(digits);
    if (badge) {
      if (network) {
        badge.textContent = network;
        badge.style.display = 'inline-block';
      } else {
        badge.style.display = 'none';
      }
    }

    document.querySelectorAll('.card-network-pill').forEach(pill => {
      pill.classList.toggle('detected', pill.getAttribute('data-network') === network);
    });
  });

  expInput?.addEventListener('input', (e) => {
    const digits = e.target.value.replace(/\D/g, '').slice(0, 4);
    e.target.value = digits.length > 2 ? `${digits.slice(0, 2)}/${digits.slice(2)}` : digits;
  });

  cvvInput?.addEventListener('input', (e) => {
    e.target.value = e.target.value.replace(/\D/g, '').slice(0, 4);
  });
}

function setupUpiHelpers() {
  const upiInput = document.getElementById('upi-id-input');
  document.querySelectorAll('.upi-app-chip').forEach(chip => {
    chip.addEventListener('click', () => {
      document.querySelectorAll('.upi-app-chip').forEach(c => c.classList.remove('active'));
      chip.classList.add('active');
      const suffix = chip.getAttribute('data-upi-suffix') || '@okicici';
      const currentVal = (upiInput?.value || '').trim();
      const handle = currentVal.includes('@') ? currentVal.split('@')[0] : (currentVal || 'traveller');
      if (upiInput) upiInput.value = `${handle}${suffix}`;
    });
  });
}

function setupNetBankingHelpers() {
  const bankSelect = document.getElementById('other-bank-select');
  document.querySelectorAll('.bank-option-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('.bank-option-btn').forEach(b => b.classList.remove('active'));
      btn.classList.add('active');
      selectedBank = btn.getAttribute('data-bank') || 'HDFC Bank';
      if (bankSelect) bankSelect.value = '';
    });
  });

  bankSelect?.addEventListener('change', (e) => {
    if (e.target.value) {
      selectedBank = e.target.value;
      document.querySelectorAll('.bank-option-btn').forEach(b => b.classList.remove('active'));
    }
  });
}

function setupWalletHelpers() {
  document.querySelectorAll('.wallet-option-row').forEach(row => {
    row.addEventListener('click', () => {
      document.querySelectorAll('.wallet-option-row').forEach(r => r.classList.remove('active'));
      row.classList.add('active');
      const radio = row.querySelector('input[type="radio"]');
      if (radio) {
        radio.checked = true;
        selectedWallet = radio.value;
      }
    });
  });
}

function setupPromoCode() {
  const applyBtn = document.getElementById('btn-apply-promo');
  const input = document.getElementById('promo-code-input');
  const msg = document.getElementById('promo-status-msg');

  applyBtn?.addEventListener('click', () => {
    const code = (input?.value || '').trim().toUpperCase();
    if (!code) {
      appliedPromo = null;
      if (msg) {
        msg.textContent = 'Enter a promo code to apply a discount.';
        msg.style.color = '#c62828';
      }
      renderOrderSummary();
      return;
    }

    if (code === 'FAIRORBIT10' || code === 'ORBIT500') {
      appliedPromo = { code };
      if (msg) {
        msg.textContent = `✓ Promo code ${code} applied!`;
        msg.style.color = 'var(--sk-green-eco)';
      }
      renderOrderSummary();
    } else {
      appliedPromo = null;
      if (msg) {
        msg.textContent = 'Invalid promo code. Try FAIRORBIT10 or ORBIT500.';
        msg.style.color = '#c62828';
      }
      renderOrderSummary();
    }
  });
}

function showError(message) {
  const errBox = document.getElementById('payment-form-error');
  if (errBox) {
    errBox.textContent = message;
    errBox.style.display = 'block';
  }
}

function hideError() {
  const errBox = document.getElementById('payment-form-error');
  if (errBox) errBox.style.display = 'none';
}

function validatePaymentDetails() {
  if (selectedMethod === 'card') {
    const digits = (document.getElementById('card-number')?.value || '').replace(/\D/g, '');
    const expiry = (document.getElementById('card-expiry')?.value || '').trim();
    const cvv = (document.getElementById('card-cvv')?.value || '').trim();
    const holder = (document.getElementById('card-holder')?.value || '').trim();

    if (digits.length < 13 || digits.length > 16) {
      return { valid: false, error: 'Please enter a valid 13–16 digit card number.' };
    }
    if (!/^(0[1-9]|1[0-2])\/\d{2}$/.test(expiry)) {
      return { valid: false, error: 'Please enter a valid expiry date in MM/YY format.' };
    }
    const [mm, yy] = expiry.split('/').map(Number);
    const now = new Date();
    const expYear = 2000 + yy;
    if (expYear < now.getFullYear() || (expYear === now.getFullYear() && mm < now.getMonth() + 1)) {
      return { valid: false, error: 'This card appears to be expired. Please check the expiry date.' };
    }
    if (cvv.length < 3 || cvv.length > 4) {
      return { valid: false, error: 'Please enter a valid 3 or 4 digit CVV.' };
    }
    if (!holder) {
      return { valid: false, error: 'Please enter the cardholder name.' };
    }
    const network = detectCardNetwork(digits) || 'Card';
    return { valid: true, methodLabel: `${network} •••• ${digits.slice(-4)}` };
  }

  if (selectedMethod === 'upi') {
    const upiId = (document.getElementById('upi-id-input')?.value || '').trim();
    if (!/^[\w.-]{2,}@[a-zA-Z]{2,}$/.test(upiId)) {
      return { valid: false, error: 'Please enter a valid UPI ID (e.g. name@okicici).' };
    }
    return { valid: true, methodLabel: `UPI (${upiId})` };
  }

  if (selectedMethod === 'netbanking') {
    return { valid: true, methodLabel: `Net Banking (${selectedBank})` };
  }

  return { valid: true, methodLabel: selectedWallet };
}

function setupFormSubmit() {
  const form = document.getElementById('payment-gateway-form');
  form?.addEventListener('submit', (e) => {
    e.preventDefault();
    if (!pendingCheckout) return;

    hideError();
    const validation = validatePaymentDetails();
    if (!validation.valid) {
      showError(validation.error);
      return;
    }

    processGatewayTransaction(validation.methodLabel);
  });
}

function processGatewayTransaction(methodLabel) {
  const overlay = document.getElementById('payment-processing-overlay');
  const titleEl = document.getElementById('gateway-status-title');
  const subEl = document.getElementById('gateway-status-sub');

  if (overlay) overlay.classList.add('active');
  if (titleEl) titleEl.textContent = 'Connecting to Fair Orbit Payment Gateway...';
  if (subEl) subEl.textContent = `Authorizing ${methodLabel}...`;

  setTimeout(() => {
    if (titleEl) titleEl.textContent = 'Verifying Bank Authorization...';
    if (subEl) subEl.textContent = 'Completing 256-bit TLS secure verification...';
  }, 700);

  setTimeout(() => {
    if (titleEl) titleEl.textContent = 'Payment Successful!';
    if (subEl) subEl.textContent = 'Generating your confirmed booking voucher...';
  }, 1450);

  setTimeout(() => {
    finalizeCheckout(methodLabel);
  }, 2000);
}

function finalizeCheckout(methodLabel) {
  const discountINR = getDiscountAmountINR();
  const finalAmountINR = getFinalAmountINR();
  const transactionId = `TXN-FO-${Math.floor(10000000 + Math.random() * 90000000)}`;

  const paymentReceipt = {
    transactionId,
    method: methodLabel,
    paidAmountINR: finalAmountINR,
    discountINR,
    promoCode: appliedPromo?.code || null,
    paidAt: new Date().toISOString()
  };

  const completedBooking = {
    ...pendingCheckout.booking,
    payment: paymentReceipt
  };

  if (pendingCheckout.type === 'flight') {
    completedBooking.provider = {
      ...completedBooking.provider,
      price: finalAmountINR
    };
    try {
      const allBookings = JSON.parse(localStorage.getItem(CONFIRMED_FLIGHTS_KEY) || '[]');
      allBookings.unshift({
        pnr: completedBooking.pnr,
        passengerName: completedBooking.passengerName,
        email: completedBooking.email,
        seat: completedBooking.seat,
        flightNumber: completedBooking.flight?.flightNumber,
        airlineName: completedBooking.flight?.airline?.name,
        originCode: completedBooking.flight?.origin?.code,
        destCode: completedBooking.flight?.dest?.code,
        price: finalAmountINR,
        providerName: completedBooking.provider?.name,
        transactionId,
        paymentMethod: methodLabel,
        date: new Date().toLocaleDateString('en-GB')
      });
      localStorage.setItem(CONFIRMED_FLIGHTS_KEY, JSON.stringify(allBookings));
    } catch { }
  } else {
    completedBooking.totalPrice = finalAmountINR;
  }

  localStorage.setItem(COMPLETED_CHECKOUT_KEY, JSON.stringify({
    type: pendingCheckout.type,
    booking: completedBooking
  }));
  localStorage.removeItem(PENDING_CHECKOUT_KEY);

  window.location.href = 'index.html?paymentSuccess=true';
}
