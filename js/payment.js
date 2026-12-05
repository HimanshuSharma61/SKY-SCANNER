// Fair Orbit Payment Gateway Controller
// Handles Card, UPI, Net Banking, Wallet payments, live card preview, and promo discounts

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
  startPriceHoldTimer();
});

function startPriceHoldTimer() {
  const timerEl = document.getElementById('price-hold-timer');
  if (!timerEl) return;

  let remainingSeconds = 15 * 60 - 1;
  setInterval(() => {
    if (remainingSeconds <= 0) return;
    remainingSeconds -= 1;
    const mins = String(Math.floor(remainingSeconds / 60)).padStart(2, '0');
    const secs = String(remainingSeconds % 60).padStart(2, '0');
    timerEl.textContent = `${mins}:${secs}`;
  }, 1000);
}

function getInitials(name = '') {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'FO';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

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

  const step1 = document.getElementById('step-label-1');
  const step2 = document.getElementById('step-label-2');
  const typePill = document.getElementById('summary-type-pill');

  if (pendingCheckout.type === 'flight') {
    if (step1) step1.textContent = 'Deals';
    if (step2) step2.textContent = 'Passenger Details';
    if (typePill) typePill.textContent = 'FLIGHT BOOKING';
  } else if (pendingCheckout.type === 'hotel') {
    if (step1) step1.textContent = 'Room & Rate';
    if (step2) step2.textContent = 'Guest Information';
    if (typePill) typePill.textContent = 'HOTEL RESERVATION';
  } else if (pendingCheckout.type === 'car') {
    if (step1) step1.textContent = 'Protection & Extras';
    if (step2) step2.textContent = 'Driver Details';
    if (typePill) typePill.textContent = 'CAR HIRE RESERVATION';
  }

  const customerName = pendingCheckout.customer?.name || 'Traveller';
  document.getElementById('summary-title').textContent = pendingCheckout.title || 'Travel Booking';
  document.getElementById('summary-subtitle').textContent = pendingCheckout.subtitle || '';
  document.getElementById('summary-customer-name').textContent = customerName;
  document.getElementById('summary-customer-contact').textContent = pendingCheckout.customer?.email || '';

  const avatarEl = document.getElementById('summary-customer-avatar');
  if (avatarEl) avatarEl.textContent = getInitials(customerName);

  const holderInput = document.getElementById('card-holder');
  if (holderInput && !holderInput.value && pendingCheckout.customer?.name) {
    holderInput.value = pendingCheckout.customer.name;
    syncVirtualCardPreview();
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
        <span>${Number(item.amountINR) === 0 ? '<span class="summary-free-tag">FREE</span>' : formatCurrency(item.amountINR, currency)}</span>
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
    payBtn.innerHTML = `
      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4">
        <rect x="3" y="11" width="18" height="11" rx="2" ry="2" />
        <path d="M7 11V7a5 5 0 0 1 10 0v4" />
      </svg>
      <span>Pay ${formatCurrency(finalINR, currency)} Securely ➔</span>
    `;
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

function syncVirtualCardPreview() {
  const numDigits = (document.getElementById('card-number')?.value || '').replace(/\D/g, '');
  const expiry = (document.getElementById('card-expiry')?.value || '').trim();
  const holder = (document.getElementById('card-holder')?.value || '').trim();

  const vcNum = document.getElementById('vc-number');
  const vcHolder = document.getElementById('vc-holder');
  const vcExpiry = document.getElementById('vc-expiry');
  const vcNetwork = document.getElementById('vc-network');

  if (vcNum) {
    if (!numDigits) {
      vcNum.textContent = '•••• •••• •••• ••••';
    } else {
      const padded = numDigits.padEnd(16, '•');
      vcNum.textContent = padded.replace(/(.{4})/g, '$1 ').trim();
    }
  }
  if (vcHolder) vcHolder.textContent = holder ? holder.toUpperCase() : 'YOUR NAME';
  if (vcExpiry) vcExpiry.textContent = expiry || 'MM/YY';
  if (vcNetwork) vcNetwork.textContent = detectCardNetwork(numDigits) || 'CARD';
}

function setupCardHelpers() {
  const numInput = document.getElementById('card-number');
  const expInput = document.getElementById('card-expiry');
  const cvvInput = document.getElementById('card-cvv');
  const holderInput = document.getElementById('card-holder');
  const badge = document.getElementById('card-network-badge');
  const cardPreview = document.getElementById('virtual-card-preview');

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
    syncVirtualCardPreview();
  });

  expInput?.addEventListener('input', (e) => {
    const digits = e.target.value.replace(/\D/g, '').slice(0, 4);
    e.target.value = digits.length > 2 ? `${digits.slice(0, 2)}/${digits.slice(2)}` : digits;
    syncVirtualCardPreview();
  });

  cvvInput?.addEventListener('input', (e) => {
    e.target.value = e.target.value.replace(/\D/g, '').slice(0, 4);
  });

  cvvInput?.addEventListener('focus', () => cardPreview?.classList.add('cvv-focus'));
  cvvInput?.addEventListener('blur', () => cardPreview?.classList.remove('cvv-focus'));

  holderInput?.addEventListener('input', syncVirtualCardPreview);

  document.getElementById('btn-fill-demo-card')?.addEventListener('click', () => {
    if (numInput) {
      numInput.value = '4532 8910 2345 6789';
      numInput.dispatchEvent(new Event('input'));
    }
    if (expInput) {
      expInput.value = '08/29';
      expInput.dispatchEvent(new Event('input'));
    }
    if (cvvInput) cvvInput.value = '428';
    if (holderInput && !holderInput.value) {
      holderInput.value = pendingCheckout?.customer?.name || 'Himan Verma';
      syncVirtualCardPreview();
    }
    hideError();
  });

  syncVirtualCardPreview();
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

function applyPromo(codeRaw) {
  const input = document.getElementById('promo-code-input');
  const msg = document.getElementById('promo-status-msg');
  const code = (codeRaw || '').trim().toUpperCase();
  if (input && codeRaw !== undefined) input.value = code;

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
      msg.textContent = `✓ Promo code ${code} applied! Savings updated in your summary.`;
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
}

function setupPromoCode() {
  const applyBtn = document.getElementById('btn-apply-promo');
  const input = document.getElementById('promo-code-input');

  applyBtn?.addEventListener('click', () => {
    applyPromo(input?.value || '');
  });

  document.querySelectorAll('.promo-chip-btn').forEach(chip => {
    chip.addEventListener('click', () => {
      const code = chip.getAttribute('data-promo') || '';
      applyPromo(code);
    });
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
