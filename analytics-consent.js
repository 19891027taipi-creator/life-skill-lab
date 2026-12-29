(() => {
  'use strict';

  const key = 'life-skill-lab:analytics-consent:v2';
  const oldKey = 'life-skill-lab:analytics-consent:v1';
  const assetRoot = new URL('.', document.currentScript.src);
  const canonical = new URL(document.querySelector('link[rel="canonical"]').href);
  // Deliberately map only published/approved campaign labels; never forward raw query values.
  // A URL with any duplicate UTM field has ambiguous attribution and is ignored.
  const socialSources = ['x', 'instagram', 'facebook', 'tiktok', 'youtube', 'ameblo', 'note'];
  const dailyCampaigns = [
    ...Array.from({ length: 34 }, (_, i) => 'day' + (i + 1)),
    ...Array.from({ length: 31 }, (_, i) => '202701_day' + (i + 35))
  ];
  const referenceContent = {
    x: 'post_home', instagram: 'bio_home', tiktok: 'bio_home',
    youtube: 'profile_home', facebook: 'post_home', ameblo: 'article_home', note: 'article_home'
  };
  function approvedCampaign(query, pagePath) {
    const params = new URLSearchParams(query);
    if ([...params.keys()].some(k => /^utm_/i.test(k) &&
        (k !== k.toLowerCase() || params.getAll(k).length !== 1))) return {};
    const source = socialSources.find(s => s === params.get('utm_source'));
    const medium = params.get('utm_medium');
    const name = params.get('utm_campaign');
    const content = params.get('utm_content');
    if (!source) return {};
    if (medium === 'social' && !params.has('utm_content') && dailyCampaigns.includes(name)) {
      return { campaign_source: source, campaign_medium: 'social',
        campaign_name: dailyCampaigns.find(c => c === name) };
    }
    const homeCampaigns = ['profile', 'pinned_intro'];
    if (pagePath === assetRoot.pathname && medium === 'social' && !params.has('utm_content') &&
        homeCampaigns.includes(name)) {
      return { campaign_source: source, campaign_medium: 'social',
        campaign_name: homeCampaigns.find(c => c === name) };
    }
    if (pagePath === assetRoot.pathname + 'templates.html' && ['note', 'x'].includes(source) &&
        medium === 'social' && name === 'booth_launch_phase2' && content === 'launch_all') {
      return { campaign_source: source, campaign_medium: 'social',
        campaign_name: 'booth_launch_phase2', campaign_content: 'launch_all' };
    }
    const refMedium = ['ameblo', 'note'].includes(source) ? 'owned_media' : 'social';
    if (pagePath === assetRoot.pathname && medium === refMedium && name === 'lsl_reference' &&
        content === referenceContent[source]) {
      return { campaign_source: source, campaign_medium: refMedium,
        campaign_name: 'lsl_reference', campaign_content: referenceContent[source] };
    }
    return {};
  }
  const page = { location: canonical.origin + canonical.pathname, title: document.title,
    campaign: approvedCampaign(location.search, canonical.pathname) };
  const boothItems = Object.freeze({
    '9549690': 'booth_click_d101_p', '9549719': 'booth_click_d101_f',
    '9549721': 'booth_click_d102_p', '9549725': 'booth_click_d102_f',
    '9549726': 'booth_click_d103_p', '9549727': 'booth_click_d103_f'
  });
  function trackBoothClick(event) {
    if (choice !== 'granted' || !frame) return;
    const anchor = event.target?.closest?.('a[href]');
    if (!anchor) return;
    let target;
    try { target = new URL(anchor.href, canonical); }
    catch { return; }
    if (target.origin !== 'https://taslino-works.booth.pm') return;
    const match = /^\/items\/(\d+)$/.exec(target.pathname);
    if (match && Object.prototype.hasOwnProperty.call(boothItems, match[1])) {
      frame.contentWindow.trackLifeSkillBoothClick?.(boothItems[match[1]]);
    }
  }
  const footer = document.querySelector('footer .wrap');
  let choice = readChoice();
  let frame;
  let settingsSource;

  function readChoice() {
    try {
      const saved = localStorage.getItem(key);
      if (saved === 'granted' || saved === 'denied') return saved;
      // Prior refusals remain effective; prior approvals require opt-in for this expanded scope.
      return localStorage.getItem(oldKey) === 'denied' ? 'denied' : null;
    } catch {
      return null;
    }
  }

  function startMeasurement() {
    if (frame || choice !== 'granted') return;

    const tagFrame = document.createElement('iframe');
    tagFrame.hidden = true;
    tagFrame.title = 'アクセス解析';
    tagFrame.referrerPolicy = 'no-referrer';
    tagFrame.src = new URL('analytics-frame.html', assetRoot);
    tagFrame.addEventListener('load', () => {
      if (frame === tagFrame && choice === 'granted') {
        tagFrame.contentWindow.startLifeSkillMeasurement?.(page);
      }
    }, { once: true });
    frame = tagFrame;
    document.body.append(tagFrame);
  }

  function stopMeasurement() {
    if (!frame) return;
    frame.contentWindow['ga-disable-G-68X3B7TRYM'] = true;
    // Block any unload beacons before removing the tag's document.
    const frameDocument = frame.contentDocument;
    if (frameDocument?.head) {
      const policy = frameDocument.createElement('meta');
      policy.httpEquiv = 'Content-Security-Policy';
      policy.content = "default-src 'none'";
      frameDocument.head.append(policy);
    }
    frame.remove();
    frame = null;
  }

  function clearAnalyticsCookies() {
    const names = new Set(document.cookie.split(';').map(cookie => cookie.trim().split('=')[0]));
    if (!names.has('_ga_68X3B7TRYM')) return;
    const paths = new Set(['/', assetRoot.pathname, assetRoot.pathname.slice(0, -1)]);
    for (const name of ['_ga', '_ga_68X3B7TRYM']) {
      for (const path of paths) {
        const expiration = name + '=; Max-Age=0; Path=' + path;
        document.cookie = expiration;
        if (location.hostname.includes('.')) {
          document.cookie = expiration + '; Domain=' + location.hostname;
        }
      }
    }
  }

  function makeSettingsButton() {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'analytics-settings';
    button.textContent = 'アクセス解析の設定';
    button.setAttribute('aria-controls', 'analytics-consent');
    button.addEventListener('click', () => {
      settingsSource = button;
      render(true);
      panel.focus();
    });
    return button;
  }

  function render(open) {
    panel.hidden = !open;
    const granted = choice === 'granted';
    status.textContent = granted ? '現在、アクセス解析に同意しています。'
      : choice === 'denied' ? '現在、アクセス解析を拒否しています。'
      : 'アクセス解析への同意は任意です。';
    decline.textContent = granted ? '同意を撤回' : '拒否する';
    accept.hidden = granted;
    close.hidden = choice !== 'denied' && !granted;
  }

  function applyChoice(next) {
    choice = next;
    if (choice === 'granted') {
      startMeasurement();
    } else {
      stopMeasurement();
      clearAnalyticsCookies();
    }
  }

  function closePanel() {
    render(false);
    if (panel.contains(document.activeElement)) {
      (settingsSource || footerSettings).focus({ preventScroll: !settingsSource });
    }
    settingsSource = null;
  }

  function choose(next) {
    try {
      localStorage.setItem(key, next);
      if (next === 'denied') localStorage.setItem(oldKey, 'denied');
    } catch {
      // The choice still applies to the current page when storage is blocked.
    }
    applyChoice(next);
    closePanel();
  }

  const panel = document.createElement('aside');
  panel.id = 'analytics-consent';
  panel.tabIndex = -1;
  panel.setAttribute('aria-labelledby', 'analytics-consent-title');
  panel.innerHTML = `
    <h2 id="analytics-consent-title">アクセス解析への同意</h2>
    <p>同意した場合に、Google アナリティクス（GA4）が Cookie を使い、閲覧ページ、当サイトの既定の告知経路、BOOTH の商品リンクを押した回数などを Google に送信します。サイトと商品案内の改善に利用し、広告目的には利用しません。</p>
    <p><a class="analytics-policy-link">プライバシーポリシー</a></p>
    <p class="analytics-status"></p>
    <div class="analytics-actions">
      <button type="button" class="analytics-decline">拒否する</button>
      <button type="button" class="analytics-accept">同意する</button>
      <button type="button" class="analytics-close">閉じる</button>
    </div>`;
  panel.querySelector('.analytics-policy-link').href = new URL('privacy.html#analytics', assetRoot);
  const status = panel.querySelector('.analytics-status');
  const decline = panel.querySelector('.analytics-decline');
  const accept = panel.querySelector('.analytics-accept');
  const close = panel.querySelector('.analytics-close');
  decline.addEventListener('click', () => choose('denied'));
  accept.addEventListener('click', () => choose('granted'));
  close.addEventListener('click', closePanel);
  panel.addEventListener('keydown', event => {
    if (event.key === 'Escape' && !close.hidden) closePanel();
  });

  const footerSettings = makeSettingsButton();
  footer.append(footerSettings);
  document.getElementById('analytics-policy-settings')?.append(makeSettingsButton());
  document.body.append(panel);
  applyChoice(choice);
  render(choice !== 'granted' && choice !== 'denied');

  document.addEventListener('click', trackBoothClick);

  window.addEventListener('storage', event => {
    if (event.key !== null && event.key !== key && event.key !== oldKey) return;
    if (event.storageArea !== localStorage) return;
    applyChoice(readChoice());
    render(!panel.hidden || (choice !== 'granted' && choice !== 'denied'));
  });
  window.addEventListener('pagehide', event => {
    if (event.persisted) stopMeasurement();
  });
  window.addEventListener('pageshow', event => {
    if (!event.persisted) return;
    applyChoice(readChoice());
    render(choice !== 'granted' && choice !== 'denied');
  });
})();
