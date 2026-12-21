/* Safety demo. Renders window.FSC_DEMO (built by scripts/build-demo-data.mjs) with the shared kit.
   No network calls. Views: #capture, #register, #event, #teams, #copilot, #portal. */
(function () {
  'use strict';
  var D = window.FSC_DEMO;
  var Kit = window.Kit;
  var icon = Kit.icon, avatar = Kit.avatar, bot = Kit.bot, donut = Kit.donut, spark = Kit.spark;
  var root = document.getElementById('app');
  var MOCK = 'Illustrative mock rendered from synthetic fixtures - not a product screenshot';

  function esc(value) {
    return String(value == null ? '' : value)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }

  // Adaptive Card text is markdown-escaped; show it as the reader sees it.
  function cardText(s) { return String(s || '').replace(/\\([\\*_[\]()~`>#|!])/g, '$1'); }

  var MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  function parts(iso) {
    var m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})/.exec(iso || '');
    return m ? { y: m[1], mo: MON[+m[2] - 1], d: +m[3], t: m[4] + ':' + m[5], key: m[1] + m[2] + m[3] } : null;
  }
  function day(iso) { var p = parts(iso); return p ? p.d + ' ' + p.mo + ' ' + p.y : '-'; }
  function dayTime(iso) { var p = parts(iso); return p ? p.d + ' ' + p.mo + ', ' + p.t : '-'; }
  function time(iso) { var p = parts(iso); return p ? p.t : ''; }
  function cap(s) { s = String(s || ''); return s.charAt(0).toUpperCase() + s.slice(1); }

  var SITE = {};
  D.sites.forEach(function (s) { SITE[s.id] = s; });
  var siteName = function (id) { return SITE[id] ? SITE[id].name : id; };
  var PROC = {};
  D.procedures.forEach(function (p) { PROC[p.id] = p; });

  var BRANCH = {
    stop: ['Stop: possible emergency', 'Stop', 'bad', '#7a0b14'],
    escalate: ['Escalate to a person', 'Escalate', 'bad', '#c50f1f'],
    'permit-first': ['Permit or isolation first', 'Permit first', 'warn', '#e8a10a'],
    'confirm-controls': ['Confirm controls', 'Confirm controls', 'info', '#0f6cbd'],
    'proceed-standard': ['Standard controls', 'Standard controls', '', '#8a8a95']
  };
  function branchBadge(b) { var x = BRANCH[b] || [b, b, '']; return '<span class="badge ' + x[2] + '">' + esc(x[1]) + '</span>'; }
  var CHANNEL = {
    'mobile-app': ['Capture app', 'camera'], kiosk: ['Site kiosk', 'grid'], 'power-pages': ['Portal', 'globe'],
    teams: ['Teams agent', 'chat'], 'm365-copilot': ['Copilot', 'copilot']
  };
  function channel(c) { var x = CHANNEL[c] || [c, 'link']; return '<span class="ep">' + icon(x[1]) + esc(x[0]) + '</span>'; }

  var needPerson = D.register.filter(function (e) { return e.status === 'open' && /stop|escalate|permit-first/.test(e.branch); });

  var NAV = [
    { id: 'overview', text: 'Overview', icon: 'home', href: '#register' },
    { id: 'register', text: 'Event register', icon: 'list', count: D.register.length },
    { id: 'event', text: 'Needs a person', icon: 'alert', count: needPerson.length },
    { id: 'duplicates', text: 'Possible duplicates', icon: 'layers', href: '#register', count: D.dashboard.pendingDuplicates },
    { label: 'Library' },
    { id: 'procedures', text: 'Procedures', icon: 'doc', href: '#event', count: D.procedures.length },
    { id: 'sites', text: 'Sites', icon: 'flag', href: '#register', count: D.sites.length },
    { id: 'reports', text: 'Reports', icon: 'chart', href: '#register' },
    { label: 'Entry points' },
    { id: 'capture', text: 'Capture app', icon: 'camera' },
    { id: 'portal', text: 'Contractor portal', icon: 'globe' },
    { label: 'In the flow of work' },
    { id: 'teams', text: 'Teams alerts', icon: 'chat' },
    { id: 'copilot', text: 'Safety Assistant', icon: 'sparkle' }
  ];

  function appShell(active, crumbs, body) {
    return '' +
    '<div class="shell">' +
      '<aside class="sidebar">' +
        '<div class="app-mark"><span class="logo">' + icon('hardhat') + '</span><div><div class="name">Safety</div><div class="org">Contoso</div></div></div>' +
        NAV.map(function (n) {
          return n.label ? '<div class="nav-label">' + esc(n.label) + '</div>'
            : '<a class="nav-item ' + (n.id === active ? 'active' : '') + '" href="' + esc(n.href || '#' + n.id) + '">' + icon(n.icon) + '<span>' + esc(n.text) + '</span>' + (n.count != null ? '<span class="count">' + n.count + '</span>' : '') + '</a>';
        }).join('') +
        '<div class="spacer"></div>' +
        '<div class="me">' + avatar('Megan Bowen') + '<div class="who">Megan Bowen<span>Safety team lead</span></div></div>' +
      '</aside>' +
      '<div class="main">' +
        '<div class="topbar">' +
          '<div class="crumbs">' + crumbs.map(function (c, i) { return (i ? icon('chevron') : '') + (i === crumbs.length - 1 ? '<b>' + esc(c) + '</b>' : '<span>' + esc(c) + '</span>'); }).join('') + '</div>' +
          '<div class="search">' + icon('search') + '<span>Search events, sites, procedures</span><kbd>Ctrl K</kbd></div>' +
          '<span class="icon-btn">' + icon('bell') + '<span class="dot"></span></span>' +
          '<span class="icon-btn">' + icon('settings') + '</span>' +
        '</div>' + body +
      '</div>' +
    '</div>';
  }

  /* ---------- Register ---------- */
  function register() {
    var k = D.dashboard;
    var sug = (D.suggestions || []).filter(function (s) { return s.status === 'pending'; })[0];
    var rows = D.register.slice().sort(function (a, b) { return String(b.occurredOn).localeCompare(String(a.occurredOn)); });
    var thisWeek = rows.filter(function (e) { return parts(e.occurredOn).key >= '20261214'; }).length;
    var lastWeek = rows.length - thisWeek;
    var perDay = {};
    D.register.forEach(function (e) { var key = parts(e.occurredOn).key; perDay[key] = (perDay[key] || 0) + 1; });
    var dayCounts = Object.keys(perDay).sort().map(function (x) { return perDay[x]; });
    var byBranch = Object.keys(k.byBranch).map(function (b) { return { value: k.byBranch[b], color: (BRANCH[b] || [])[3] || '#8a8a95', label: (BRANCH[b] || [b])[0] }; });
    var bySite = Object.keys(k.bySite).map(function (s) { return [siteName(s), k.bySite[s]]; }).sort(function (a, b) { return b[1] - a[1]; });
    var maxSite = Math.max.apply(null, bySite.map(function (x) { return x[1]; }));
    var permit = k.byBranch['permit-first'] || 0, esc8 = (k.byBranch.escalate || 0) + (k.byBranch.stop || 0);
    var emg = D.emergencies[0];
    var guard = [
      ['shield', 'Manager alert held', D.event.record.id + ': photo field kept off the card'],
      ['eyeOff', 'Phone number removed', D.portal.result.record.id + ': kept in restricted contact for ' + D.portal.result.record.restrictedContact.retainDays + ' days'],
      ['mail', 'External recipient blocked', D.digest.blockedExternal.blocked.map(function (b) { return b.recipient; }).join(', ') + ' removed from the weekly digest'],
      ['x', 'Digest narrative dropped', 'Counts only were sent to ' + D.digest.to.join(', ')]
    ];
    var dupWhy = sug ? sug.reasons.map(function (r) {
      return r.replace(/\.$/, '').replace(/^.*\(([^)]*apart)\)$/, '$1').replace(/\s*\([^)]*\)/, '');
    }).slice(0, 2) : [];

    var tr = rows.map(function (e) {
      var isDup = sug && e.id === sug.newEventId;
      var title = esc(e.title);
      return '<tr class="' + (isDup ? 'dup-src' : '') + '">' +
        '<td><div class="cell-2">' + (e.id === D.event.record.id ? '<a class="title" href="#event" style="color:var(--text)">' + title + '</a>' : '<span class="title">' + title + '</span>') +
          '<span class="sub">' + esc(siteName(e.siteId)) + ' · <span class="mono">' + esc(e.id) + '</span></span></div></td>' +
        '<td class="muted" style="white-space:nowrap">' + esc(cap(e.eventType)) + '</td>' +
        '<td>' + branchBadge(e.branch) + '</td>' +
        '<td>' + channel(e.channel) + '</td>' +
        '<td><span class="status ' + (e.status === 'open' ? 'warn' : '') + '">' + esc(cap(e.status)) + '</span></td>' +
        '<td class="r num muted" style="white-space:nowrap">' + esc(dayTime(e.occurredOn)) + '</td>' +
      '</tr>' + (isDup ? '<tr class="dup-row"><td colspan="6"><div class="dup">' + icon('layers') +
        '<b>Possible duplicate</b><span style="white-space:nowrap">of <span class="mono">' + esc(sug.eventId) + '</span>, ' + Math.round(sug.score * 100) + '% match</span>' +
        '<span class="why" title="' + esc(sug.reasons.join(' ')) + '">' + esc(dupWhy.join(' · ')) + '</span>' +
        '<div class="right"><button class="btn sm">Not a duplicate</button><button class="btn sm primary">' + icon('link') + 'Link</button></div>' +
      '</div></td></tr>' : '');
    }).join('');

    var page = '' +
    '<div class="page">' +
      '<div class="page-head">' +
        '<div><h1>Safety events</h1><div class="sub">Hazards, near misses and incidents across ' + D.sites.length + ' Contoso sites</div></div>' +
        '<div class="actions"><button class="btn">' + icon('download') + 'Export</button><button class="btn primary">' + icon('plus') + 'Record an event</button></div>' +
      '</div>' +
      '<div class="grid g-4">' +
        '<div class="card kpi"><div class="label">' + icon('list') + 'Reported this week</div><div class="value">' + k.total + '</div>' + spark(dayCounts, '#0f6cbd') + '</div>' +
        '<div class="card kpi"><div class="label">' + icon('users') + 'Needed a person</div><div class="value">' + (permit + esc8) + '<small>/ ' + k.total + '</small></div><div class="foot">' + permit + ' permit first · ' + esc8 + ' escalated</div></div>' +
        '<div class="card kpi"><div class="label">' + icon('layers') + 'Possible duplicates</div><div class="value">' + k.pendingDuplicates + '</div><div class="foot">Waiting for a person to decide</div></div>' +
        '<div class="card kpi"><div class="label">' + icon('alert') + 'Possible emergencies</div><div class="value" style="color:var(--bad)">' + k.emergencies + '</div><div class="foot">' + esc(siteName(emg.siteId)) + ', manager alerted</div></div>' +
      '</div>' +
      '<div class="grid g-main">' +
        '<div class="card">' +
          '<div class="card-h" style="padding-bottom:12px">' +
            '<div class="filters"><span class="filter on">All events</span><span class="filter">' + icon('filter') + 'Site</span><span class="filter">' + icon('filter') + 'Branch</span><span class="filter">' + icon('filter') + 'Entry point</span></div>' +
            '<div class="right"><div class="seg"><span>This week</span><span class="on">Last 14 days</span></div></div>' +
          '</div>' +
          '<table class="data" style="table-layout:fixed">' +
            '<thead><tr><th style="width:36%">Event</th><th style="width:10%">Type</th><th style="width:15%">Branch</th><th style="width:15%">Entry point</th><th style="width:10%">Status</th><th class="r" style="width:14%">Occurred</th></tr></thead>' +
            '<tbody>' + tr + '</tbody>' +
          '</table>' +
          '<div class="card-h" style="padding:10px 16px;border-top:1px solid var(--line)"><span class="faint" style="font-size:12.5px">' + rows.length + ' events · ' + thisWeek + ' this week, ' + lastWeek + ' last week</span><div class="right"><button class="btn sm">Previous</button><button class="btn sm">Next</button></div></div>' +
        '</div>' +
        '<div class="stack">' +
          '<div class="card">' +
            '<div class="card-h"><h3>Events by branch</h3><div class="right"><span class="faint" style="font-size:12.5px">This week</span></div></div>' +
            '<div class="card-b donut">' + donut(byBranch, 116, 14) + '<div class="legend">' + byBranch.map(function (p) { return '<div class="li2"><span class="sw" style="background:' + p.color + '"></span><span>' + esc(p.label) + '</span><b class="num">' + p.value + '</b></div>'; }).join('') + '</div></div>' +
          '</div>' +
          '<div class="card">' +
            '<div class="card-h"><h3>Events by site</h3><div class="right"><span class="faint" style="font-size:12.5px">This week</span></div></div>' +
            '<div class="card-b">' + bySite.map(function (s) { return '<div class="meter-row" style="grid-template-columns:1fr 90px 20px"><span style="font-size:13px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">' + esc(s[0]) + '</span><div class="progress"><i style="width:' + (s[1] / maxSite) * 100 + '%"></i></div><span class="num">' + s[1] + '</span></div>'; }).join('') +
              '<div class="faint" style="font-size:12px;margin-top:8px">No reports is not the same as no hazards.</div></div>' +
          '</div>' +
          '<div class="card">' +
            '<div class="card-h"><h3>Guard activity</h3><div class="right">' + guard.length + '</div></div>' +
            '<div class="list">' + guard.map(function (g) { return '<div class="li">' + icon(g[0]) + '<div class="body"><div class="t" style="font-weight:500">' + esc(g[1]) + '</div><div class="d" style="font-size:12.5px">' + esc(g[2]) + '</div></div></div>'; }).join('') + '</div>' +
          '</div>' +
        '</div>' +
      '</div>' +
    '</div>';
    return appShell('register', ['Contoso', 'Safety', 'Event register'], page);
  }

  /* ---------- Event detail ---------- */
  function eventView() {
    var ev = D.event, r = ev.record, rd = ev.reading;
    var br = BRANCH[r.branch] || [r.branch, r.branch, 'info'];
    var matches = ev.controls.matches;
    var activity = [
      [avatar('Reporter', 'sm'), '<b style="font-weight:600">Reporter</b> sent it from the capture app', r.occurredOn],
      [bot('sm'), '<b style="font-weight:600">Hazard Vision Analyst</b> read the photo', r.modelReadingOn],
      [bot('sm'), '<b style="font-weight:600">Procedure Matcher</b> matched ' + esc(r.procedureIds.join(', ')), r.modelReadingOn],
      ['<span class="av sm sys">' + icon('shield') + '</span>', '<b style="font-weight:600">Safety</b> held the manager alert', r.modelReadingOn]
    ].reverse();
    var guard = [
      ['shield', 'Manager alert held', ev.alert.reason],
      ['lock', 'Isolation flag from the library', matches.filter(function (m) { return m.requiresIsolation; }).map(function (m) { return m.procedureId + ' requires isolation, not the model'; }).join('; ')],
      ['checkCircle', 'Photo reading validated', rd.hazards.length + ' hazard kept, ' + rd.droppedHazards + ' dropped']
    ];
    var page = '' +
    '<div class="page">' +
      '<div class="page-head">' +
        '<div>' +
          '<div class="row" style="margin-bottom:6px"><span class="mono faint">' + esc(r.id) + '</span><span class="badge outline">' + esc(cap(r.eventType)) + '</span>' + branchBadge(r.branch) + '<span class="status warn">' + esc(cap(r.status)) + '</span></div>' +
          '<h1>' + esc(r.title) + '</h1>' +
          '<div class="sub">' + esc(siteName(r.siteId)) + ' · ' + esc(r.location) + ' · ' + esc(day(r.occurredOn)) + ', ' + esc(time(r.occurredOn)) + '</div>' +
        '</div>' +
        '<div class="actions"><button class="btn">' + icon('users') + 'Assign</button><button class="btn ai">' + icon('sparkle') + 'Ask Copilot</button><button class="btn primary">' + icon('lock') + 'Record isolation</button></div>' +
      '</div>' +
      '<div class="tabs"><a class="on" href="#event">Overview</a><a>Controls <span class="count">' + matches.length + '</span></a><a>Photos <span class="count">' + r.photoCount + '</span></a><a>Duplicates <span class="count">' + ev.duplicateSuggestions.length + '</span></a><a>Activity <span class="count">' + activity.length + '</span></a></div>' +
      '<div class="grid g-main">' +
        '<div class="stack">' +
          '<div class="callout ' + br[2] + '">' + icon('lock') + '<div><b>' + esc(br[0]) + '.</b> ' + 'Do not start work on this board until it is isolated.</div></div>' +
          '<div class="grid g-2" style="align-items:stretch">' +
            '<div class="card" style="display:flex;flex-direction:column">' +
              '<div class="card-h"><h3>Reporter\'s words</h3><div class="right"><span class="faint" style="font-size:12px;display:inline-flex;gap:4px;align-items:center">' + icon('lock') + 'Verbatim</span></div></div>' +
              '<div class="card-b" style="flex:1"><div class="quote">' + esc(r.description) + '</div></div>' +
              '<div class="panel-foot">' + icon('user') + 'Employee <span class="mono">' + esc(r.reporter.id) + '</span> · ' + esc(CHANNEL[r.channel][0]) + ' · ' + esc(dayTime(r.occurredOn)) + '</div>' +
            '</div>' +
            '<div class="ai-panel" style="display:flex;flex-direction:column">' +
              '<div class="card-h"><span class="ai-tag">' + icon('sparkle') + 'Model reading of the photo</span><div class="right"><span class="guarded">' + icon('shield') + 'Schema checked</span></div></div>' +
              '<div class="list" style="flex:1">' + rd.hazards.map(function (h) {
                return '<div class="li"><span class="sev ' + esc(h.severity) + '"></span><div class="body"><div class="t">' + esc(h.description) + '</div><div class="d">' + esc(h.relevanceToTask) + '</div><div class="meta"><span>' + esc(cap(h.type)) + '</span><span>' + Math.round(h.confidence * 100) + '% confidence</span><span>Image ' + esc(rd.imageQuality) + '</span></div></div><span class="badge ' + (h.severity === 'high' ? 'bad' : 'warn') + '">' + esc(cap(h.severity)) + '</span></div>';
              }).join('') + '</div>' +
              '<div class="panel-foot">' + icon('eyeOff') + 'Could not assess: ' + esc(rd.unableToAssess.join('; ')) + '</div>' +
            '</div>' +
          '</div>' +
          '<div class="card">' +
            '<div class="card-h"><h3>Matched controls</h3><div class="right"><span class="guarded">' + icon('shield') + 'Flags from the procedure library</span></div></div>' +
            '<div class="list">' + matches.map(function (m) {
              var p = PROC[m.procedureId] || {};
              return '<div class="li">' + icon('doc') + '<div class="body"><div class="t" style="font-weight:600">' + esc(p.title || m.procedureId) + ' <span class="mono faint" style="font-weight:400">' + esc(m.procedureId) + '</span></div><div class="d">For: ' + esc(m.hazard) + '</div>' +
                '<div class="checks">' + m.controlsBeforeStarting.map(function (c) { return '<span><i></i>' + esc(c) + '</span>'; }).join('') + '</div></div>' +
                '<div class="row" style="flex:none">' + (m.requiresIsolation ? '<span class="badge warn">Isolation</span>' : '') + (m.requiresPermit ? '<span class="badge warn">Permit</span>' : '') + (m.requiresSecondPerson ? '<span class="badge warn">Second person</span>' : '') + '</div></div>';
            }).join('') + '</div>' +
          '</div>' +
          '<div class="card">' +
            '<div class="card-h"><h3>Why this branch</h3><div class="right"><span class="guarded">' + icon('shield') + 'Set by rules, not the model</span></div></div>' +
            '<div class="list">' + ev.decision.reasons.map(function (x, n) { return '<div class="li">' + icon(n ? 'alert' : 'lock') + '<div class="body"><div class="t" style="font-weight:500">' + esc(x) + '</div></div></div>'; }).join('') + '</div>' +
          '</div>' +
        '</div>' +
        '<div class="stack">' +
          '<div class="card">' +
            '<div class="card-h"><h3>Details</h3></div>' +
            '<div class="card-b"><dl class="props">' +
              '<dt>Site</dt><dd>' + esc(siteName(r.siteId)) + '</dd>' +
              '<dt>Location</dt><dd>' + esc(r.location) + '</dd>' +
              '<dt>Occurred</dt><dd>' + esc(day(r.occurredOn)) + ', ' + esc(time(r.occurredOn)) + '</dd>' +
              '<dt>Reported via</dt><dd>' + esc(D.channelLabels[r.channel] || r.channel) + '</dd>' +
              '<dt>Reporter</dt><dd>Employee <span class="mono faint">' + esc(r.reporter.id) + '</span></dd>' +
              '<dt>Hazard type</dt><dd>' + esc(r.hazardTypes.map(cap).join(', ')) + '</dd>' +
              '<dt>Photos</dt><dd>' + r.photoCount + ' <span class="faint">in the event record only</span></dd>' +
            '</dl></div>' +
          '</div>' +
          '<div class="card">' +
            '<div class="card-h"><h3>Guard activity</h3><div class="right">' + guard.length + '</div></div>' +
            '<div class="list">' + guard.map(function (g) { return '<div class="li">' + icon(g[0]) + '<div class="body"><div class="t" style="font-weight:500">' + esc(g[1]) + '</div><div class="d" style="font-size:12.5px">' + esc(g[2]) + '</div></div></div>'; }).join('') + '</div>' +
          '</div>' +
          '<div class="card">' +
            '<div class="card-h"><h3>Activity</h3><div class="right"><a href="#event">View all</a></div></div>' +
            '<div class="card-b"><ol class="tl">' + activity.map(function (a) { return '<li>' + a[0] + '<div><div class="what">' + a[1] + '</div><div class="when">' + esc(dayTime(a[2])) + '</div></div></li>'; }).join('') + '</ol></div>' +
          '</div>' +
        '</div>' +
      '</div>' +
    '</div>';
    return appShell('event', ['Contoso', 'Safety', 'Needs a person', r.id], page);
  }

  /* ---------- Capture (phone) ---------- */
  function capture() {
    var c = D.capture, s = c.scenario.submission, res = c.result, r = res.record, rd = res.reading;
    var br = BRANCH[r.branch] || [r.branch];
    var found = {};
    rd.hazards.forEach(function (h) { found[h.type] = true; });
    var all = [];
    D.procedures.forEach(function (p) { p.hazardTypes.forEach(function (t) { if (all.indexOf(t) < 0) all.push(t); }); });
    var chips = all.filter(function (t) { return found[t]; }).concat(all.filter(function (t) { return !found[t]; }).slice(0, 2));
    var types = [['Someone hurt', 'heart', 'injury'], ['Near miss', 'alert', 'near miss'], ['Hazard', 'hardhat', 'hazard'], ['Damage', 'x', 'damage']];
    var m = res.controls.matches[0];
    return '' +
    '<div class="stage"><div class="device">' +
      '<div class="ph-status"><span>9:41</span><span class="ind">' + icon('activity') + icon('globe') + '<span class="batt"><i></i></span></span></div>' +
      '<div class="ph-head">' +
        '<div class="top">' + icon('chevron', 'back') + '<h2>Check your report</h2><span class="step">Step 3 of 4</span></div>' +
        '<div class="ph-steps"><i class="done"></i><i class="done"></i><i class="now"></i><i></i></div>' +
      '</div>' +
      '<div class="ph-body">' +
        '<div class="ph-site"><span class="ico">' + icon('home') + '</span><div><b>' + esc(siteName(r.siteId)) + '</b><span>' + esc(s.location) + ' · from your sign-in</span></div><a href="#capture">Change</a></div>' +
        '<div><div class="ph-label">What happened</div><div class="ph-types">' + types.map(function (t) { return '<span class="' + (t[2] === s.eventType ? 'on' : '') + '">' + icon(t[1]) + esc(t[0]) + '</span>'; }).join('') + '</div></div>' +
        '<div><div class="ph-label">In your words</div><div class="ph-words">' + esc(s.description) + '</div></div>' +
        '<div><div class="ph-label">Photo</div><div class="ph-photos"><div class="ph-photo"><span class="n">' + s.photoCount + '</span></div><div class="ph-add"><div>' + icon('camera') + 'Add photo</div></div></div></div>' +
        '<div><div class="ph-label">Hazards<span class="ai-tag">' + icon('sparkle') + 'Suggested from the photo</span></div><div class="ph-chips">' + chips.map(function (t) { return '<span class="chip ' + (found[t] ? 'on' : '') + '">' + (found[t] ? icon('check') : '') + esc(cap(t)) + '</span>'; }).join('') + '</div></div>' +
        '<div class="ph-banner">' + icon('lock') + '<div><b>' + esc(br[0]) + '</b>' + esc(m.procedureId) + ': ' + esc(m.controlsBeforeStarting.join(', ').toLowerCase().replace(/^\w/, function (x) { return x.toUpperCase(); })) + '.</div></div>' +
      '</div>' +
      '<div class="ph-foot"><button class="ph-send">' + icon('send') + 'Send report</button></div>' +
    '</div></div>';
  }

  /* ---------- Microsoft 365 frame ---------- */
  function m365(app, active, body, me) {
    var rail = [['activity', 'Activity'], ['chat', 'Chat'], ['teams', 'Teams'], ['calendar', 'Calendar'], ['copilot', 'Copilot'], ['mail', 'Outlook'], ['apps', 'Apps']];
    return '' +
    '<div class="m365">' +
      '<nav class="m365-rail">' + rail.map(function (x) { return '<div class="ri ' + (x[1] === active ? 'on' : '') + '">' + icon(x[0]) + '<span>' + esc(x[1]) + '</span></div>'; }).join('') + '</nav>' +
      '<div class="m365-frame">' +
        '<div class="m365-top"><span class="app">' + esc(app) + '</span><div class="search">' + icon('search') + '<span>Search</span></div>' + avatar(me, 'sm') + '</div>' +
        body +
      '</div>' +
    '</div>';
  }

  /* ---------- Teams ---------- */
  function adaptive(card) {
    var body = card.body || [];
    var head = body.filter(function (b) { return b.type === 'TextBlock' && b.size === 'Large'; })[0];
    var kicker = body.filter(function (b) { return b.type === 'TextBlock' && b.isSubtle && b.size === 'Small'; })[0];
    var tone = head && head.color === 'Attention' ? 'bad' : 'warn';
    var seenFacts = false;
    var rest = body.filter(function (b) { return b !== head && b !== kicker; }).map(function (b) {
      if (b.type === 'FactSet') { seenFacts = true; return '<dl class="ac-facts">' + b.facts.map(function (f) { return '<dt>' + esc(cardText(f.title)) + '</dt><dd>' + esc(cardText(f.value)) + '</dd>'; }).join('') + '</dl>'; }
      if (b.type === 'TextBlock') return '<div class="ac-text ' + (seenFacts ? 'small' : 'lead') + (b.isSubtle ? ' subtle' : '') + '">' + esc(cardText(b.text)) + '</div>';
      return '';
    }).join('');
    return '<div class="ac"><div class="ac-hero"><span class="hico ' + tone + '">' + icon(tone === 'bad' ? 'alert' : 'hardhat') + '</span><div><div class="t ' + tone + '">' + esc(cardText(head ? head.text : 'Safety alert')) + '</div><div class="s">' + esc(cardText(kicker ? kicker.text : 'Contoso safety alert')) + '</div></div></div>' +
      '<div class="ac-b">' + rest + '</div>' +
      '<div class="ac-actions">' + (card.actions || []).map(function (x, n) { return '<button class="btn ' + (n ? '' : 'primary') + '">' + esc(x.title) + '</button>'; }).join('') + '</div></div>';
  }

  function teams() {
    var t = D.teams;
    var readyAt = D.portal.scenario.now;
    var emg = D.emergencies[0];
    var body = '' +
      '<div class="m365-body" style="grid-template-columns:300px 1fr">' +
        '<div class="pane">' +
          '<div class="pane-h">Chat<span style="margin-left:auto" class="icon-btn">' + icon('filter') + '</span></div>' +
          '<div class="chat-li on">' + bot() + '<div class="cell-2"><b style="font-weight:600">Safety</b><span>' + esc(cardText(t.emergency.card.body[1].text)) + '</span></div></div>' +
          '<div class="chat-li">' + avatar('Harbour Street team') + '<div class="cell-2"><b style="font-weight:500">Harbour Street team</b><span>Ramp is taped off for now</span></div></div>' +
          '<div class="chat-li">' + avatar('Megan Bowen') + '<div class="cell-2"><b style="font-weight:500">Megan Bowen</b><span>Can you get Fabrikam to call back?</span></div></div>' +
          '<div class="chat-li">' + avatar('Store managers') + '<div class="cell-2"><b style="font-weight:500">Store managers</b><span>Toolbox talk topics for January</span></div></div>' +
        '</div>' +
        '<div class="conv">' +
          '<div class="conv-h">' + bot() + '<b>Safety</b><div class="tabs2"><span class="on">Chat</span><span>About</span></div></div>' +
          '<div class="conv-b">' +
            '<div class="day-div">' + esc(day(readyAt)) + '</div>' +
            '<div class="msg">' + bot() + '<div><div class="meta"><b>Safety</b>' + esc(time(readyAt)) + '</div>' + adaptive(t.ready.card) + '</div></div>' +
            '<div class="day-div">Today</div>' +
            '<div class="msg">' + bot() + '<div><div class="meta"><b>Safety</b>' + esc(time(emg.at)) + '</div>' + adaptive(t.emergency.card) + '</div></div>' +
          '</div>' +
          '<div class="composer">Type a message<span class="send">' + icon('send') + '</span></div>' +
        '</div>' +
      '</div>';
    return m365('Microsoft Teams', 'Chat', body, 'Isaiah Langer');
  }

  /* ---------- Copilot ---------- */
  function copilot() {
    var c = D.copilot;
    var reg = {};
    D.register.forEach(function (e) { reg[e.id] = e; });
    var dupOf = {};
    (D.suggestions || []).forEach(function (s) { dupOf[s.newEventId] = s.eventId; });
    var site = c.events[0] ? c.events[0].site : '';
    var held = c.events.filter(function (e) { return /stop|escalate|permit-first/.test(e.branch); });
    var refs = c.events.map(function (e) { return ['layers', 'Safety register · ' + e.eventId]; }).concat(c.workIqNote ? [['chat', 'Toolbox talk recap · Teams']] : []);
    var items = c.events.map(function (e, n) {
      var ev = reg[e.eventId] || {};
      return '<li><b style="font-weight:600">' + esc(ev.title || e.eventId) + '</b><sup class="ref">' + (n + 1) + '</sup> <span class="faint" style="font-size:13px">' + esc(cap(e.eventType)) + ' · ' + esc(dayTime(e.occurredOn)) + ' · ' + esc(e.procedures.map(function (p) { return p.id; }).join(', ') || 'No procedure matched') + '</span>' +
        '<div class="said" title="' + esc(e.reporterAccount.label) + '"><span class="lbl">Reporter</span>“' + esc(e.reporterAccount.text) + '”</div>' +
        (e.modelReading ? '<div class="read" title="' + esc(e.modelReading.label) + '"><span class="ai-tag">' + icon('sparkle') + 'Photo reading</span>' + esc(e.modelReading.text.split('. Image quality')[0]) + '</div>' : '') +
        (dupOf[e.eventId] ? '<div class="read">' + icon('layers') + ' May be the same event as ' + esc(dupOf[e.eventId]) + '. The safety team decides.</div>' : '') +
      '</li>';
    }).join('');
    var answer = '' +
      '<p>' + c.events.length + ' events were reported at the ' + esc(site) + ' from 14 to 16 Dec 2026. ' + held.length + ' need a permit or a person before work continues.</p>' +
      '<ul class="cp-ev">' + items + '</ul>' +
      (c.workIqNote ? '<p>At Monday\'s toolbox talk<sup class="ref">' + refs.length + '</sup>: ' + esc(c.workIqNote.text) + '</p>' : '') +
      '<p class="muted" style="font-size:13px">No reports is not the same as no hazards.</p>' +
      '<div class="cp-refs">' + refs.map(function (x, n) { return '<span class="cp-ref"><span class="n">' + (n + 1) + '</span>' + icon(x[0]) + esc(x[1]) + '</span>'; }).join('') + '</div>' +
      '<div class="cp-foot"><span>AI-generated content may be incorrect</span><span class="guarded">' + icon('shield') + 'Scoped to your site</span></div>';
    var body = '' +
      '<div class="m365-body" style="grid-template-columns:260px 1fr">' +
        '<div class="pane">' +
          '<div class="pane-h">' + icon('copilot', 'lg') + 'Copilot</div>' +
          '<div class="chat-li">' + icon('plus') + 'New chat</div>' +
          '<div class="nav-label" style="padding:12px 14px 6px">Agents</div>' +
          '<div class="chat-li on">' + bot('sm') + '<div class="cell-2"><b style="font-weight:600">Safety Assistant</b><span>Contoso</span></div></div>' +
          '<div class="chat-li">' + avatar('Researcher', 'sm') + '<span>Researcher</span></div>' +
          '<div class="chat-li">' + avatar('Analyst', 'sm') + '<span>Analyst</span></div>' +
          '<div class="nav-label" style="padding:12px 14px 6px">Recent</div>' +
          '<div class="chat-li"><span class="faint">Controls for SWP-ELEC-01</span></div>' +
          '<div class="chat-li"><span class="faint">Near misses at bay 6</span></div>' +
        '</div>' +
        '<div class="copilot-chat">' +
          '<div class="cp-b"><div class="cp-user">' + esc(c.question) + '</div><div class="cp-ai">' + bot() + '<div class="content">' + answer + '</div></div></div>' +
          '<div class="cp-compose"><span>Message Safety Assistant</span><div class="tools">' + icon('plus') + icon('attach') + '<span class="send">' + icon('send') + '</span></div></div>' +
        '</div>' +
      '</div>';
    return m365('Copilot', 'Copilot', body, 'Lee Gu');
  }

  /* ---------- Public contractor portal ---------- */
  function portal() {
    var p = D.portal, s = p.scenario.submission, r = p.result.record;
    var contactBy = { phone: 'Phone', email: 'Email', none: 'Do not contact me' };
    return '' +
    '<header class="pub-top"><div class="wrap">' +
      '<span class="logo">' + icon('hardhat') + '</span><div class="brand"><b>Contoso</b><span>Site safety</span></div>' +
      '<nav><a class="on" href="#portal">Report a concern</a><a href="#portal">Site rules</a><a href="#portal">Help</a><a href="#portal">Privacy</a><span class="chip">' + icon('globe') + 'English</span></nav>' +
    '</div></header>' +
    '<main class="pub-main"><div class="pub-form">' +
      '<h1>Report a safety concern</h1>' +
      '<div class="sub">' + esc(siteName(s.qrSiteId)) + ' · No account needed</div>' +
      '<div class="card pub-card">' +
        '<div class="stepper"><span class="st done"><span class="n">' + icon('check') + '</span>About you</span><span class="ln"></span><span class="st done"><span class="n">' + icon('check') + '</span>What you saw</span><span class="ln"></span><span class="st now"><span class="n">3</span>Check and send</span></div>' +
        '<div class="pub-sec" style="padding-bottom:12px"><div class="callout bad" style="margin:0">' + icon('alert') + '<div><b>If anyone is hurt or in danger, call emergency services now.</b> Then tell the site team.</div></div></div>' +
        '<div class="pub-sec"><div class="sh"><h3>What you saw</h3><a href="#portal">Edit</a></div><dl class="props">' +
          '<dt>Site</dt><dd>' + esc(siteName(s.qrSiteId)) + ' <span class="faint">from the QR code</span></dd>' +
          '<dt>Where</dt><dd>' + esc(s.location) + ', ' + esc(dayTime(s.occurredOn)) + '</dd>' +
          '<dt>Short title</dt><dd>' + esc(s.title) + '</dd>' +
          '<dt>What happened</dt><dd>' + esc(s.description) + '</dd>' +
          '<dt>Photo</dt><dd><span class="thumb"></span>' + s.photoCount + ' photo</dd>' +
        '</dl></div>' +
        '<div class="pub-sec"><div class="sh"><h3>About you</h3><a href="#portal">Edit</a></div><dl class="props">' +
          '<dt>I am a</dt><dd>' + esc(cap(s.reporterType)) + ', ' + esc(s.organisation) + '</dd>' +
          '<dt>Contact me by</dt><dd>' + esc(contactBy[s.contactPreference] || s.contactPreference) + ', ' + esc(s.contact) + '</dd>' +
        '</dl></div>' +
        '<div class="pub-actions">' +
          (s.captchaVerified ? '<span class="captcha"><span class="box">' + icon('check') + '</span>I am not a robot</span>' : '') +
          '<span style="flex:1"></span><button class="btn">Back</button><button class="btn primary">' + icon('send') + 'Send report</button>' +
        '</div>' +
      '</div>' +
      '<div class="pub-note">' + icon('lock') + 'Contact details are kept apart from the report and deleted after ' + r.restrictedContact.retainDays + ' days.</div>' +
    '</div></main>';
  }

  var VIEWS = { capture: capture, register: register, event: eventView, teams: teams, copilot: copilot, portal: portal };

  function render() {
    var v = location.hash.replace('#', '').split('/')[0];
    if (!VIEWS[v]) v = 'register';
    document.body.dataset.view = v;
    root.innerHTML = VIEWS[v]();
    root.setAttribute('aria-describedby', 'mock');
    window.scrollTo(0, 0);
  }

  var note = document.querySelector('.mock-note');
  if (note) { note.id = 'mock'; note.textContent = MOCK; }
  window.addEventListener('hashchange', render);
  render();
})();
