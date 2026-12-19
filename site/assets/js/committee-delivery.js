/* Transport for the local API and the Gmail-backed Google Apps Script relay. */
(() => {
  const SCRIPT_URL = /^https:\/\/script\.google\.com\/macros\/s\/[A-Za-z0-9_-]+\/exec$/;
  const GOOGLE_ORIGIN = /^https:\/\/(?:script\.google\.com|script\.googleusercontent\.com|[a-z0-9-]+-script\.googleusercontent\.com)$/;
  const RESULT_TYPE = 'hiking-application-result';
  const configurationUrl = new URL('../../data/committee-delivery.json',
    document.currentScript?.src || new URL('../site/assets/js/committee-delivery.js', location.href));

  function checkConfiguration(value) {
    if (!value || !['local', 'google-apps-script'].includes(value.type)) {
      throw new Error('The application service is not configured. Please contact the committee.');
    }
    if (value.type === 'google-apps-script' && !SCRIPT_URL.test(value.url || '')) {
      throw new Error('The application service is not configured. Please contact the committee.');
    }
    if (value.type === 'local' && value.url !== '/api/committee/apply') {
      throw new Error('The application service is not configured. Please contact the committee.');
    }
    return value;
  }

  async function loadConfiguration() {
    const response = await fetch(configurationUrl, { cache: 'no-store' });
    if (!response.ok) throw new Error('The application service could not be loaded. Please try again later.');
    return checkConfiguration(await response.json());
  }

  async function sendLocal(payload) {
    const response = await fetch('/api/committee/apply', {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload)
    });
    let data;
    try { data = await response.json(); }
    catch {
      throw new Error('The application service is unavailable. Your answers are still on this page. Please contact the committee.');
    }
    if (!response.ok) {
      const error = new Error(data.error || 'We could not send your application. Please try again.');
      error.fields = data.fields || {};
      throw error;
    }
    if (typeof data.reference !== 'string' || !/^HC-[A-Z0-9]{8,16}$/.test(data.reference)) {
      throw new Error('We could not confirm your application. Your answers are still on this page.');
    }
    return data;
  }

  function sendGoogle(payload, configuration, { timeoutMs = 60000 } = {}) {
    return new Promise((resolve, reject) => {
      const nonce = crypto.randomUUID();
      const frame = document.createElement('iframe');
      frame.name = 'hiking-mail-' + nonce;
      frame.title = 'Application delivery';
      frame.hidden = true;
      const postForm = document.createElement('form');
      postForm.method = 'POST'; postForm.action = configuration.url;
      postForm.target = frame.name; postForm.hidden = true;
      const field = document.createElement('input');
      field.type = 'hidden'; field.name = 'payload';
      field.value = JSON.stringify({ ...payload, nonce, returnOrigin: location.origin });
      postForm.append(field);
      let timer;
      let settled = false;
      function finish(error, data) {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        window.removeEventListener('message', onMessage);
        frame.remove(); postForm.remove();
        if (error) reject(error); else resolve(data);
      }
      function onMessage(event) {
        const data = event.data;
        if (!GOOGLE_ORIGIN.test(event.origin) || !data || data.type !== RESULT_TYPE ||
            data.nonce !== nonce || data.requestKey !== payload.requestKey) return;
        if (data.ok === true && typeof data.reference === 'string' && /^HC-[A-Z0-9]{8,16}$/.test(data.reference)) {
          finish(null, { reference: data.reference });
        } else if (data.ok === false) {
          const error = new Error(typeof data.error === 'string' ? data.error : 'We could not send your application. Please try again.');
          error.fields = data.fields && typeof data.fields === 'object' ? data.fields : {};
          finish(error);
        }
      }
      window.addEventListener('message', onMessage);
      timer = setTimeout(() => finish(new Error('We could not confirm delivery. Your answers are still on this page. You can try again without changing them.')), timeoutMs);
      try {
        document.body.append(frame, postForm);
        postForm.submit();
      } catch {
        finish(new Error('We could not reach the application service. Your answers are still on this page. Please try again.'));
      }
    });
  }

  window.HikingCommitteeDelivery = {
    loadConfiguration,
    send(payload, configuration, options) {
      checkConfiguration(configuration);
      return configuration.type === 'google-apps-script' ? sendGoogle(payload, configuration, options) : sendLocal(payload);
    }
  };
})();
