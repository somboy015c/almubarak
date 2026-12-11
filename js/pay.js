/* Payment screen used by the website and the Android app.
   Opens the gateway's own popup on this page (Asbify or Flutterwave), then shows a
   full-screen page that confirms the payment with our server and shows the result.
   Nothing is credited by this file: the server checks every payment with the gateway. */
(function () {
  const SCRIPTS = {
    asbify: 'https://merchant.asbify.com/inline.js',
    flutterwave: 'https://checkout.flutterwave.com/v3.js'
  };
  const GLOBALS = { asbify: 'AsbifyCheckout', flutterwave: 'FlutterwaveCheckout' };
  const LABELS = { asbify: 'Secured by Asbify', flutterwave: 'Secured by Flutterwave' };
  const POLL_EVERY_MS = 3000;
  const POLL_FOR_MS = 90000; // bank transfers can take a minute to confirm

  const isApp = () => !!window.Capacitor?.isNativePlatform?.();
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const naira = (n) => '₦' + Number(n || 0).toLocaleString('en-NG', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));

  const ICONS = {
    lock: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="4" y="11" width="16" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/></svg>',
    success: '<svg viewBox="0 0 52 52"><path class="pf-tick" d="M15 27l7 7 15-16" fill="none" stroke="currentColor" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"/></svg>',
    pending: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"/><path d="M12 6v6l4 2"/></svg>',
    failed: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"/><path d="M15 9l-6 6M9 9l6 6"/></svg>'
  };

  const CSS = `
.pf-screen{position:fixed;inset:0;z-index:1000;display:flex;flex-direction:column;background:#fff;transform:translateY(24px);opacity:0;transition:opacity 180ms ease,transform 220ms cubic-bezier(.2,.8,.2,1);font-family:inherit}
.pf-screen.open{transform:none;opacity:1}
html.pf-open body{overflow:hidden}
.pf-head{display:flex;align-items:center;justify-content:space-between;gap:12px;min-height:58px;padding:0 18px;border-bottom:1px solid #DCEAE2}
.pf-head-title{font-weight:700;color:#0B3D2B;font-size:1.02rem;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;min-width:0}
.pf-secure{display:flex;align-items:center;gap:6px;flex:none;color:#6B7A72;font-size:.74rem;font-weight:600}
.pf-secure svg{width:14px;height:14px}
.pf-progress,.pf-progress-space{height:3px;flex:none}
.pf-progress{position:relative;overflow:hidden;background:#D7EBDF}
.pf-progress i{position:absolute;top:0;bottom:0;left:0;width:40%;background:#146C43;border-radius:2px;animation:pf-bar 1.1s cubic-bezier(.4,0,.2,1) infinite}
.pf-body{flex:1;overflow-y:auto;display:flex;flex-direction:column;align-items:center;padding:40px 22px 20px;text-align:center;width:100%;max-width:520px;margin:0 auto;box-sizing:border-box}
.pf-icon{width:84px;height:84px;border-radius:50%;display:flex;align-items:center;justify-content:center;flex:none}
.pf-icon svg{width:44px;height:44px}
.pf-neutral{background:#EEF5F1;color:#146C43;animation:pf-pulse 1.6s ease-in-out infinite}
.pf-success{background:#E3F4EA;color:#138A4B;animation:pf-pop 380ms cubic-bezier(.2,1.4,.4,1)}
.pf-success svg{width:56px;height:56px}
.pf-success .pf-tick{stroke-dasharray:40;stroke-dashoffset:40;animation:pf-draw 420ms 180ms ease forwards}
.pf-pending{background:#FFF4DE;color:#B7791F;animation:pf-pop 380ms cubic-bezier(.2,1.4,.4,1)}
.pf-failed{background:#FDECEA;color:#C0392B;animation:pf-pop 380ms cubic-bezier(.2,1.4,.4,1)}
.pf-title{margin:22px 0 4px;font-size:1.3rem;color:#0B3D2B}
.pf-amount{font-size:clamp(1.5rem,8vw,2rem);font-weight:800;color:#0B3D2B;letter-spacing:-.01em;overflow-wrap:anywhere}
.pf-msg{margin:10px 0 0;color:#4E5D55;line-height:1.5;font-size:.94rem}
.pf-token{position:relative;width:100%;margin-top:18px;padding:14px 84px 14px 16px;box-sizing:border-box;text-align:left;border-radius:14px;background:#F2F8F4;border:1px dashed #9CC9B0}
.pf-token small{display:block;color:#6B7A72;font-size:.74rem;text-transform:uppercase;letter-spacing:.05em}
.pf-token strong{display:block;margin-top:4px;font-size:1.05rem;color:#0B3D2B;word-break:break-all;letter-spacing:.04em}
.pf-copy{position:absolute;right:10px;top:50%;transform:translateY(-50%);border:0;border-radius:20px;padding:8px 14px;background:#146C43;color:#fff;font-weight:600;font-size:.8rem;font-family:inherit;cursor:pointer}
.pf-rows{width:100%;margin-top:22px;border-top:1px solid #DCEAE2}
.pf-row{display:flex;justify-content:space-between;gap:16px;padding:12px 2px;border-bottom:1px solid #EEF3F0;font-size:.88rem}
.pf-row span{color:#6B7A72;flex:none}
.pf-row strong{color:#0B3D2B;text-align:right;overflow-wrap:anywhere;min-width:0}
.pf-actions{display:flex;flex-direction:column;gap:10px;padding:14px 18px 20px;width:100%;max-width:520px;margin:0 auto;box-sizing:border-box}
.pf-btn{height:52px;border:0;border-radius:14px;background:#146C43;color:#fff;font-weight:600;font-size:1rem;font-family:inherit;cursor:pointer}
.pf-btn:active{filter:brightness(.92)}
.pf-btn-outline{background:#fff;color:#146C43;border:1.5px solid #146C43}
@keyframes pf-pulse{50%{transform:scale(1.06)}}
@keyframes pf-pop{from{transform:scale(.6);opacity:0}}
@keyframes pf-draw{to{stroke-dashoffset:0}}
@keyframes pf-bar{from{transform:translateX(-100%)}to{transform:translateX(260%)}}`;

  let screen = null;

  function mount() {
    if (!document.getElementById('pf-style')) {
      const st = document.createElement('style');
      st.id = 'pf-style';
      st.textContent = CSS;
      document.head.appendChild(st);
    }
    screen = document.createElement('div');
    screen.className = 'pf-screen';
    screen.setAttribute('role', 'dialog');
    screen.setAttribute('aria-live', 'polite');
    document.body.appendChild(screen);
    requestAnimationFrame(() => screen && screen.classList.add('open'));
    document.documentElement.classList.add('pf-open');
  }
  function unmount() {
    if (!screen) return;
    const el = screen;
    screen = null;
    el.classList.remove('open');
    document.documentElement.classList.remove('pf-open');
    setTimeout(() => el.remove(), 220);
  }

  function render({ busy, icon, tone, title, amount, message, extra = '', actions = '' }, ctx) {
    screen.innerHTML = `
      <header class="pf-head">
        <span class="pf-head-title">${esc(ctx.title)}</span>
        <span class="pf-secure">${ICONS.lock} ${esc(LABELS[ctx.gateway] || 'Secure payment')}</span>
      </header>
      ${busy ? '<div class="pf-progress"><i></i></div>' : '<div class="pf-progress-space"></div>'}
      <div class="pf-body">
        <div class="pf-icon pf-${tone || 'neutral'}">${icon || ''}</div>
        <h2 class="pf-title">${esc(title)}</h2>
        ${amount !== undefined ? `<div class="pf-amount">${naira(amount)}</div>` : ''}
        ${message ? `<p class="pf-msg">${esc(message)}</p>` : ''}
        ${extra}
      </div>
      ${actions ? `<div class="pf-actions">${actions}</div>` : ''}`;
  }

  const rowsHtml = (rows) => {
    const list = rows.filter((r) => r && r[1] !== undefined && r[1] !== null && r[1] !== '');
    return list.length ? `<div class="pf-rows">${list.map(([k, v]) => `<div class="pf-row"><span>${esc(k)}</span><strong>${esc(v)}</strong></div>`).join('')}</div>` : '';
  };

  function tokenHtml(order) {
    let out = '';
    if (order?.token) out += `<div class="pf-token"><small>Token / PIN</small><strong>${esc(order.token)}</strong><button type="button" class="pf-copy" data-copy="${esc(order.token)}">Copy</button></div>`;
    if (Array.isArray(order?.cards)) {
      out += order.cards.map((c) => {
        const value = typeof c === 'object' ? Object.values(c).join(' / ') : String(c);
        const label = typeof c === 'object' ? Object.keys(c).join(' / ') : 'PIN';
        return `<div class="pf-token"><small>${esc(label)}</small><strong>${esc(value)}</strong><button type="button" class="pf-copy" data-copy="${esc(value)}">Copy</button></div>`;
      }).join('');
    }
    return out;
  }

  function loadScript(gateway) {
    if (window[GLOBALS[gateway]]) return Promise.resolve(true);
    return new Promise((resolve) => {
      const s = document.createElement('script');
      s.src = SCRIPTS[gateway];
      s.onload = () => resolve(!!window[GLOBALS[gateway]]);
      s.onerror = () => resolve(false);
      document.head.appendChild(s);
      setTimeout(() => resolve(!!window[GLOBALS[gateway]]), 15000);
    });
  }

  // Ask our server. Returns { state: success|pending|failed, ...response }.
  async function verify(reference) {
    try {
      return await Api.post('/wallet/fund/verify', { reference });
    } catch (err) {
      if (err.data?.state === 'failed') return { state: 'failed', error: err.message };
      return { state: 'pending', error: err.message, offline: true };
    }
  }

  // Opens the gateway's popup on this page. Resolves "paid" | "closed" | "unavailable".
  async function openGateway(data, ctx) {
    const gateway = data.gateway || 'flutterwave';
    const inline = data.inline;
    const usable = gateway === 'asbify' ? inline?.checkout : inline?.public_key;
    if (!usable) return 'unavailable';
    render({ busy: true, icon: ICONS.lock, tone: 'neutral', title: 'Opening secure payment', amount: ctx.amount, message: gateway === 'asbify' ? 'You will pay by bank transfer into a one-time account.' : 'Card, bank transfer or USSD' }, ctx);
    if (!(await loadScript(gateway))) return 'unavailable';

    return new Promise((resolve) => {
      let paid = false;
      let done = false;
      const finish = (v) => { if (!done) { done = true; resolve(v); } };
      try {
        if (gateway === 'asbify') {
          window.AsbifyCheckout.open({
            key: inline.key,
            checkout: inline.checkout,
            onSuccess: () => { paid = true; setTimeout(() => finish('paid'), 300); },
            onClose: () => finish(paid ? 'paid' : 'closed')
          });
        } else {
          const modal = window.FlutterwaveCheckout({
            ...inline,
            callback: (resp) => {
              paid = !resp || resp.status !== 'cancelled';
              try { modal?.close?.(); } catch (e) {}
              setTimeout(() => finish(paid ? 'paid' : 'closed'), 300);
            },
            onclose: () => finish(paid ? 'paid' : 'closed')
          });
        }
      } catch (e) {
        finish('unavailable');
      }
    });
  }

  async function confirm(reference, ctx, patient) {
    render({ busy: true, icon: ICONS.pending, tone: 'neutral', title: 'Confirming your payment', amount: ctx.amount, message: 'This usually takes a few seconds, and up to a minute for bank transfers. Please stay on this page.' }, ctx);
    const until = Date.now() + (patient ? POLL_FOR_MS : 0);
    let result = await verify(reference);
    while (result.state === 'pending' && !result.partial && Date.now() < until) {
      await wait(POLL_EVERY_MS);
      result = await verify(reference);
    }
    return result;
  }

  function showResult(result, ctx, reference, closedEarly) {
    return new Promise((resolve) => {
      const order = result.order;
      const orderState = order ? order.state : null;
      let tone;
      let title;
      if (result.state === 'success' && !order) { tone = 'success'; title = 'Wallet funded'; }
      else if (result.state === 'success') {
        tone = orderState === 'success' ? 'success' : orderState === 'pending' ? 'pending' : 'failed';
        title = { success: 'Payment successful', pending: 'Order processing', failed: 'Order not completed' }[tone];
      } else if (result.state === 'pending') { tone = 'pending'; title = result.partial ? 'Part payment received' : closedEarly ? 'Payment not completed' : 'Payment processing'; }
      else { tone = 'failed'; title = 'Payment failed'; }

      let message;
      if (result.state === 'success') message = order ? order.message : result.message || 'Your wallet has been credited.';
      else if (result.partial) message = result.message;
      else if (result.state === 'pending') {
        message = closedEarly
          ? 'We haven\'t received this payment. If you have already sent the money, tap "Check again" in a minute.'
          : result.offline
            ? 'We couldn\'t reach the server to confirm this payment. Check your internet connection, then tap "Check again".'
            : 'Your bank hasn\'t confirmed this payment yet. If you were charged, your wallet will be credited automatically within a few minutes.';
      } else message = result.error || 'This payment was not successful. You have not been charged.';

      const rows = [
        ...(order ? [['Service', order.description]] : ctx.rows),
        ['Paid with', ctx.gateway === 'asbify' ? 'Bank transfer (Asbify)' : 'Flutterwave'],
        ['Reference', order?.reference || reference],
        ['Date', new Date().toLocaleString('en-NG')]
      ];
      const again = result.state === 'pending' ? '<button type="button" class="pf-btn pf-btn-outline" data-pf="again">Check again</button>' : '';
      render({ icon: ICONS[tone], tone, title, amount: order?.amount ?? ctx.amount, message, extra: tokenHtml(order) + rowsHtml(rows), actions: `${again}<button type="button" class="pf-btn" data-pf="done">Done</button>` }, ctx);

      screen.querySelectorAll('.pf-copy').forEach((b) => b.addEventListener('click', async () => {
        try { await navigator.clipboard.writeText(b.dataset.copy); b.textContent = 'Copied'; } catch (e) {}
      }));
      screen.querySelector('[data-pf="done"]').addEventListener('click', () => resolve('done'));
      screen.querySelector('[data-pf="again"]')?.addEventListener('click', () => resolve('again'));
    });
  }

  // data: the server's response { gateway, reference, inline, authorization_url, mock }
  // ctx:  { title, amount, rows }
  // Resolves with the final verify result (or null if the payment never opened).
  async function pay(data, ctx = {}) {
    ctx = { title: ctx.title || 'Payment', amount: ctx.amount, rows: ctx.rows || [], gateway: data.gateway || 'flutterwave' };
    const reference = data.reference;
    localStorage.setItem('pending_funding_ref', reference); // re-checked if the page is closed mid-payment
    mount();
    try {
      const outcome = data.mock ? 'paid' : await openGateway(data, ctx);
      if (outcome === 'unavailable') {
        // Website: fall back to the gateway's own payment page. The app stays in the app.
        if (!isApp() && data.authorization_url) {
          location.href = data.authorization_url;
          return new Promise(() => {}); // leaving the page
        }
        render({ icon: ICONS.failed, tone: 'failed', title: 'Couldn\'t open payment', amount: ctx.amount,
          message: 'Check your internet connection and try again, or choose another payment method. You have not been charged.',
          actions: '<button type="button" class="pf-btn" data-pf="done">Close</button>' }, ctx);
        await new Promise((r) => screen.querySelector('[data-pf="done"]').addEventListener('click', r));
        localStorage.removeItem('pending_funding_ref');
        return null;
      }
      let result = await confirm(reference, ctx, outcome === 'paid');
      for (;;) {
        const choice = await showResult(result, ctx, reference, outcome === 'closed');
        if (choice !== 'again') break;
        result = await confirm(reference, ctx, true);
      }
      if (result.state !== 'pending' || outcome === 'closed') localStorage.removeItem('pending_funding_ref');
      return result;
    } finally {
      unmount();
    }
  }

  window.PayFlow = { pay, isOpen: () => !!screen };
})();
