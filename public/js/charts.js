/* ==========================================================================
   KILOBILL INTERACTIVE VANILLA SVG CHARTS LIBRARY (window.KiloCharts)
   Zero-dependency, 100% offline LAN ready, hover tooltips & PH formatting
   ========================================================================== */
(function (global) {
  'use strict';

  const DEFAULT_PALETTE = [
    '#1B365D', // Deep Navy
    '#C86D1F', // Copper
    '#0F766E', // Industrial Teal
    '#D97706', // Amber
    '#DC2626', // Crimson
    '#2563EB', // Steel Blue
    '#475569', // Slate
    '#7C3AED'  // Accent Purple
  ];

  function esc(s) {
    return (global.KiloBill && global.KiloBill.esc)
      ? global.KiloBill.esc(s)
      : String(s == null ? '' : s)
          .replace(/&/g, '&amp;')
          .replace(/</g, '&lt;')
          .replace(/>/g, '&gt;')
          .replace(/"/g, '&quot;');
  }

  function fmtVal(val, prefix, suffix) {
    const n = Number(val) || 0;
    const p = prefix || '';
    const s = suffix || '';
    if (p === '₱') {
      return (n < 0 ? '-₱' : '₱') + Math.abs(n).toLocaleString('en-PH', {
        minimumFractionDigits: 2,
        maximumFractionDigits: 2
      }) + s;
    }
    if (s.trim() === 'kg') {
      return n.toLocaleString('en-PH', {
        minimumFractionDigits: 2,
        maximumFractionDigits: 2
      }) + (s.startsWith(' ') ? s : ' ' + s);
    }
    return p + n.toLocaleString('en-PH', { maximumFractionDigits: 2 }) + s;
  }

  function fmtCompactAxis(val, prefix, suffix) {
    const n = Number(val) || 0;
    const p = prefix || '';
    const s = suffix ? (suffix.trim() === 'kg' ? ' kg' : suffix) : '';
    const abs = Math.abs(n);
    const sign = n < 0 ? '-' : '';
    if (abs >= 1e6) return sign + p + (abs / 1e6).toFixed(1).replace(/\.0$/, '') + 'M' + s;
    if (abs >= 1e3) return sign + p + (abs / 1e3).toFixed(1).replace(/\.0$/, '') + 'k' + s;
    return sign + p + Math.round(abs).toLocaleString('en-PH') + s;
  }

  function niceMax(rawMax) {
    if (!rawMax || rawMax <= 0) return 10;
    const exp = Math.floor(Math.log10(rawMax));
    const base = Math.pow(10, exp);
    const frac = rawMax / base;
    let nice;
    if (frac <= 1) nice = 1;
    else if (frac <= 2) nice = 2;
    else if (frac <= 2.5) nice = 2.5;
    else if (frac <= 5) nice = 5;
    else nice = 10;
    return nice * base;
  }

  function truncate(str, maxLen) {
    const s = String(str || '');
    return s.length > maxLen ? s.slice(0, maxLen - 1) + '…' : s;
  }

  function getTooltipEl() {
    let tip = document.getElementById('chart-tooltip');
    if (!tip) {
      tip = document.createElement('div');
      tip.id = 'chart-tooltip';
      tip.className = 'chart-tooltip hidden';
      document.body.appendChild(tip);
    }
    return tip;
  }

  function showTooltip(ev, html) {
    const tip = getTooltipEl();
    tip.innerHTML = html;
    tip.classList.remove('hidden');
    moveTooltip(ev);
  }

  function moveTooltip(ev) {
    const tip = getTooltipEl();
    if (tip.classList.contains('hidden')) return;
    const pad = 14;
    const tipRect = tip.getBoundingClientRect();
    let left = ev.clientX + pad;
    let top = ev.clientY - tipRect.height - 10;
    if (left + tipRect.width > window.innerWidth - 10) {
      left = ev.clientX - tipRect.width - pad;
    }
    if (top < 10) {
      top = ev.clientY + pad;
    }
    tip.style.left = Math.max(8, left) + 'px';
    tip.style.top = Math.max(8, top) + 'px';
  }

  function hideTooltip() {
    const tip = getTooltipEl();
    tip.classList.add('hidden');
  }

  function bindHoverTooltips(root) {
    root.querySelectorAll('[data-tip]').forEach((node) => {
      node.addEventListener('mouseenter', (ev) => {
        showTooltip(ev, node.getAttribute('data-tip'));
      });
      node.addEventListener('mousemove', moveTooltip);
      node.addEventListener('mouseleave', hideTooltip);
    });
  }

  /* ==========================================================================
     1. LINE / AREA CHART
     KiloCharts.renderLineAreaChart(el, { labels, series: [{ name, values, color }], valuePrefix, valueSuffix, height })
     ========================================================================== */
  function renderLineAreaChart(containerEl, opts) {
    if (!containerEl) return;
    const labels = (opts && Array.isArray(opts.labels)) ? opts.labels : [];
    const series = (opts && Array.isArray(opts.series)) ? opts.series : [];
    const valuePrefix = (opts && opts.valuePrefix) || '';
    const valueSuffix = (opts && opts.valueSuffix) || '';
    const height = (opts && opts.height) || 240;

    if (!labels.length || !series.length) {
      containerEl.innerHTML = `<div class="chart-empty">No trend data available for the selected range.</div>`;
      return;
    }

    const vbW = 640;
    const vbH = Math.max(190, height);
    const padL = 64;
    const padR = 20;
    const padT = 18;
    const padB = 38;
    const plotW = vbW - padL - padR;
    const plotH = vbH - padT - padB;

    let rawMax = 0;
    series.forEach((s) => {
      (s.values || []).forEach((v) => {
        const n = Number(v) || 0;
        if (n > rawMax) rawMax = n;
      });
    });
    const maxY = niceMax(rawMax || 10);
    const ticks = 4;

    const xFor = (i) => {
      if (labels.length === 1) return padL + plotW / 2;
      return padL + (i / (labels.length - 1)) * plotW;
    };
    const yFor = (v) => padT + plotH - ((Number(v) || 0) / maxY) * plotH;

    // Build smooth monotone-ish cubic path
    function buildSmoothPath(pts) {
      if (!pts.length) return '';
      if (pts.length === 1) return `M ${pts[0].x.toFixed(1)} ${pts[0].y.toFixed(1)}`;
      let d = `M ${pts[0].x.toFixed(1)} ${pts[0].y.toFixed(1)}`;
      for (let i = 0; i < pts.length - 1; i++) {
        const p0 = pts[i];
        const p1 = pts[i + 1];
        const cpx = ((p0.x + p1.x) / 2).toFixed(1);
        d += ` C ${cpx} ${p0.y.toFixed(1)}, ${cpx} ${p1.y.toFixed(1)}, ${p1.x.toFixed(1)} ${p1.y.toFixed(1)}`;
      }
      return d;
    }

    const uid = 'kbArea' + Math.random().toString(36).slice(2, 8);
    let defs = '';
    let gridSvg = '';
    let xLabelsSvg = '';
    let pathsSvg = '';
    let hoverColsSvg = '';

    for (let t = 0; t <= ticks; t++) {
      const val = (maxY / ticks) * t;
      const y = yFor(val);
      gridSvg += `
        <line x1="${padL}" y1="${y.toFixed(1)}" x2="${vbW - padR}" y2="${y.toFixed(1)}"
              stroke="#E2E8F0" stroke-width="1" ${t > 0 ? 'stroke-dasharray="3,3"' : ''} />
        <text x="${padL - 8}" y="${(y + 4).toFixed(1)}" text-anchor="end"
              fill="#64748B" font-size="11" class="num">${esc(fmtCompactAxis(val, valuePrefix, valueSuffix))}</text>
      `;
    }

    // X-axis labels (thin out automatically if many points)
    const maxLabels = 7;
    const step = labels.length <= maxLabels ? 1 : Math.ceil(labels.length / maxLabels);
    labels.forEach((lbl, idx) => {
      if (idx % step !== 0 && idx !== labels.length - 1) return;
      const x = xFor(idx);
      xLabelsSvg += `
        <text x="${x.toFixed(1)}" y="${vbH - 12}" text-anchor="middle"
              fill="#64748B" font-size="11">${esc(truncate(lbl, 12))}</text>
      `;
    });

    series.forEach((s, sIdx) => {
      const color = s.color || DEFAULT_PALETTE[sIdx % DEFAULT_PALETTE.length];
      const gradId = `${uid}_${sIdx}`;
      defs += `
        <linearGradient id="${gradId}" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stop-color="${color}" stop-opacity="0.22" />
          <stop offset="100%" stop-color="${color}" stop-opacity="0.01" />
        </linearGradient>
      `;

      const pts = labels.map((_, i) => ({
        x: xFor(i),
        y: yFor((s.values && s.values[i]) || 0),
        val: (s.values && s.values[i]) || 0
      }));

      const linePath = buildSmoothPath(pts);
      if (pts.length > 1) {
        const areaPath = `${linePath} L ${pts[pts.length - 1].x.toFixed(1)} ${(padT + plotH).toFixed(1)} L ${pts[0].x.toFixed(1)} ${(padT + plotH).toFixed(1)} Z`;
        pathsSvg += `<path d="${areaPath}" fill="url(#${gradId})" />`;
      }
      pathsSvg += `<path d="${linePath}" fill="none" stroke="${color}" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" />`;

      pts.forEach((p) => {
        pathsSvg += `<circle cx="${p.x.toFixed(1)}" cy="${p.y.toFixed(1)}" r="3.6" fill="#FFFFFF" stroke="${color}" stroke-width="2.2" />`;
      });
    });

    // Invisible hover strips per x-index for smooth multi-series tooltips
    const colW = labels.length > 1 ? plotW / (labels.length - 1) : plotW;
    labels.forEach((lbl, idx) => {
      const cx = xFor(idx);
      const rx = Math.max(padL, cx - colW / 2);
      const rw = Math.min(vbW - padR - rx, colW);
      const rowsHtml = series.map((s, sIdx) => {
        const color = s.color || DEFAULT_PALETTE[sIdx % DEFAULT_PALETTE.length];
        const v = (s.values && s.values[idx]) || 0;
        return `<div class="chart-tooltip-row">
          <span style="display:inline-flex;align-items:center;gap:6px;">
            <span style="width:8px;height:8px;border-radius:2px;background:${color};display:inline-block;"></span>
            ${esc(s.name || 'Value')}
          </span>
          <strong class="num">${esc(fmtVal(v, valuePrefix, valueSuffix))}</strong>
        </div>`;
      }).join('');
      const tipHtml = `<div class="chart-tooltip-title">${esc(lbl)}</div>${rowsHtml}`;
      hoverColsSvg += `
        <rect x="${rx.toFixed(1)}" y="${padT}" width="${Math.max(12, rw).toFixed(1)}" height="${plotH}"
              fill="transparent" class="chart-hover-target" data-tip="${esc(tipHtml)}" />
      `;
    });

    const legendHtml = series.length > 0 ? `
      <div class="chart-legend">
        ${series.map((s, sIdx) => {
          const color = s.color || DEFAULT_PALETTE[sIdx % DEFAULT_PALETTE.length];
          return `<span class="chart-legend-item">
            <span class="chart-legend-swatch" style="background:${color}"></span>
            <span>${esc(s.name || ('Series ' + (sIdx + 1)))}</span>
          </span>`;
        }).join('')}
      </div>
    ` : '';

    containerEl.innerHTML = `
      <div class="chart-svg-wrap">
        <svg viewBox="0 0 ${vbW} ${vbH}" class="chart-svg" role="img" aria-label="Trend Chart">
          <defs>${defs}</defs>
          ${gridSvg}
          ${xLabelsSvg}
          ${pathsSvg}
          ${hoverColsSvg}
        </svg>
        ${legendHtml}
      </div>
    `;
    bindHoverTooltips(containerEl);
  }

  /* ==========================================================================
     2. DONUT CHART
     KiloCharts.renderDonutChart(el, { items: [{ label, value, color }], centerLabel, centerValue, valuePrefix, valueSuffix, size })
     ========================================================================== */
  function renderDonutChart(containerEl, opts) {
    if (!containerEl) return;
    const rawItems = (opts && Array.isArray(opts.items)) ? opts.items : [];
    const valuePrefix = (opts && opts.valuePrefix) || '';
    const valueSuffix = (opts && opts.valueSuffix) || '';
    const size = (opts && opts.size) || 184;
    const centerLabel = (opts && opts.centerLabel) || 'Total';

    const items = rawItems.map((it, idx) => ({
      label: it.label || ('Item ' + (idx + 1)),
      value: Math.max(0, Number(it.value) || 0),
      color: it.color || DEFAULT_PALETTE[idx % DEFAULT_PALETTE.length]
    }));

    const total = items.reduce((sum, it) => sum + it.value, 0);
    const centerValue = (opts && opts.centerValue !== undefined && opts.centerValue !== null)
      ? opts.centerValue
      : fmtCompactAxis(total, valuePrefix, valueSuffix);

    if (!items.length || total <= 0) {
      containerEl.innerHTML = `<div class="chart-empty">No distribution data available.</div>`;
      return;
    }

    const r = 68;
    const cx = 92;
    const cy = 92;
    const strokeW = 24;
    const circumference = 2 * Math.PI * r;

    let offset = 0;
    let arcsSvg = '';
    items.forEach((it) => {
      if (it.value <= 0) return;
      const frac = it.value / total;
      const segLen = frac * circumference;
      const pct = (frac * 100).toFixed(1);
      const tipHtml = `
        <div class="chart-tooltip-title">${esc(it.label)}</div>
        <div class="chart-tooltip-row">
          <span>Amount</span>
          <strong class="num">${esc(fmtVal(it.value, valuePrefix, valueSuffix))}</strong>
        </div>
        <div class="chart-tooltip-row">
          <span>Share</span>
          <strong class="num">${pct}%</strong>
        </div>
      `;
      arcsSvg += `
        <circle cx="${cx}" cy="${cy}" r="${r}"
                fill="none"
                stroke="${it.color}"
                stroke-width="${strokeW}"
                stroke-dasharray="${segLen.toFixed(2)} ${(circumference - segLen).toFixed(2)}"
                stroke-dashoffset="${(-offset).toFixed(2)}"
                transform="rotate(-90 ${cx} ${cy})"
                class="chart-hover-target"
                data-tip="${esc(tipHtml)}" />
      `;
      offset += segLen;
    });

    const legendHtml = items.map((it) => {
      const pct = total > 0 ? ((it.value / total) * 100).toFixed(1) : '0.0';
      return `
        <div class="donut-legend-row">
          <div class="donut-legend-left">
            <span class="chart-legend-swatch" style="background:${it.color}"></span>
            <span class="donut-legend-name" title="${esc(it.label)}">${esc(it.label)}</span>
          </div>
          <div class="donut-legend-right">
            <span class="donut-legend-val num">${esc(fmtVal(it.value, valuePrefix, valueSuffix))}</span>
            <span class="donut-legend-pct num">${pct}%</span>
          </div>
        </div>
      `;
    }).join('');

    containerEl.innerHTML = `
      <div class="donut-layout">
        <div class="donut-svg-box">
          <svg width="${size}" height="${size}" viewBox="0 0 184 184" role="img" aria-label="Distribution Donut Chart">
            <circle cx="${cx}" cy="${cy}" r="${r}" fill="none" stroke="#E2E8F0" stroke-width="${strokeW}" />
            ${arcsSvg}
            <text x="${cx}" y="${cy - 4}" text-anchor="middle" fill="#64748B" font-size="11" font-weight="600">${esc(centerLabel)}</text>
            <text x="${cx}" y="${cy + 16}" text-anchor="middle" fill="#1B365D" font-size="16" font-weight="800" class="num">${esc(String(centerValue))}</text>
          </svg>
        </div>
        <div class="donut-legend-list">${legendHtml}</div>
      </div>
    `;
    bindHoverTooltips(containerEl);
  }

  /* ==========================================================================
     3. BAR CHART (Horizontal or Vertical + Optional Reorder Threshold Marker)
     KiloCharts.renderBarChart(el, { items: [{ label, sublabel, value, threshold?, color? }], valueSuffix, valuePrefix, horizontal, height })
     ========================================================================== */
  function renderBarChart(containerEl, opts) {
    if (!containerEl) return;
    const rawItems = (opts && Array.isArray(opts.items)) ? opts.items : [];
    const valuePrefix = (opts && opts.valuePrefix) || '';
    const valueSuffix = (opts && opts.valueSuffix) || '';
    const horizontal = opts && opts.horizontal !== undefined ? Boolean(opts.horizontal) : true;

    if (!rawItems.length) {
      containerEl.innerHTML = `<div class="chart-empty">No comparison data available.</div>`;
      return;
    }

    const items = rawItems.map((it) => ({
      label: it.label || '—',
      sublabel: it.sublabel || '',
      value: Math.max(0, Number(it.value) || 0),
      threshold: (it.threshold !== undefined && it.threshold !== null && it.threshold !== '')
        ? Number(it.threshold)
        : null,
      color: it.color || null
    }));

    const hasThreshold = items.some((it) => it.threshold !== null && it.threshold > 0);
    let rawMax = 0;
    items.forEach((it) => {
      if (it.value > rawMax) rawMax = it.value;
      if (it.threshold !== null && it.threshold > rawMax) rawMax = it.threshold;
    });
    const maxVal = niceMax(rawMax || 10);

    if (horizontal) {
      const rowH = 38;
      const padL = 136;
      const padR = 84;
      const padT = 10;
      const padB = 26;
      const vbW = 640;
      const vbH = Math.max((opts && opts.height) || 200, padT + padB + items.length * rowH);
      const plotW = vbW - padL - padR;

      let gridSvg = '';
      for (let t = 0; t <= 4; t++) {
        const val = (maxVal / 4) * t;
        const x = padL + (val / maxVal) * plotW;
        gridSvg += `
          <line x1="${x.toFixed(1)}" y1="${padT}" x2="${x.toFixed(1)}" y2="${vbH - padB}"
                stroke="#E2E8F0" stroke-width="1" ${t > 0 ? 'stroke-dasharray="3,3"' : ''} />
          <text x="${x.toFixed(1)}" y="${vbH - 8}" text-anchor="middle" fill="#64748B" font-size="10.5" class="num">${esc(fmtCompactAxis(val, valuePrefix, valueSuffix))}</text>
        `;
      }

      let barsSvg = '';
      items.forEach((it, idx) => {
        const yCenter = padT + idx * rowH + rowH / 2;
        const barH = 18;
        const barY = yCenter - barH / 2;
        const barW = Math.max(2, (it.value / maxVal) * plotW);
        const isPesoThreshold = valuePrefix === '₱';
        const isAlert = it.threshold !== null && (isPesoThreshold ? it.value > it.threshold : it.value <= it.threshold);
        const fillColor = it.color || (isAlert ? '#DC2626' : '#1B365D');

        const tipHtml = `
          <div class="chart-tooltip-title">${esc(it.label)}${it.sublabel ? ' · ' + esc(it.sublabel) : ''}</div>
          <div class="chart-tooltip-row">
            <span>${isPesoThreshold ? 'Balance' : 'Current'}</span>
            <strong class="num">${esc(fmtVal(it.value, valuePrefix, valueSuffix))}</strong>
          </div>
          ${it.threshold !== null ? `
            <div class="chart-tooltip-row">
              <span>${isPesoThreshold ? 'Credit Limit' : 'Reorder Level'}</span>
              <strong class="num">${esc(fmtVal(it.threshold, valuePrefix, valueSuffix))}</strong>
            </div>
            <div class="chart-tooltip-row">
              <span>Status</span>
              <strong style="color:${isAlert ? '#FCA5A5' : '#86EFAC'}">${isPesoThreshold ? (isAlert ? 'Over Credit Limit' : 'Within Limit') : (isAlert ? 'Low Stock Alert' : 'Healthy Stock')}</strong>
            </div>
          ` : ''}
        `;

        // Label (truncate cleanly on left)
        barsSvg += `
          <text x="${padL - 10}" y="${(yCenter + (it.sublabel ? -1 : 4)).toFixed(1)}" text-anchor="end"
                fill="#0F172A" font-size="11.5" font-weight="600">${esc(truncate(it.label, 18))}</text>
          ${it.sublabel ? `<text x="${padL - 10}" y="${(yCenter + 11).toFixed(1)}" text-anchor="end" fill="#64748B" font-size="10">${esc(truncate(it.sublabel, 20))}</text>` : ''}
          <rect x="${padL}" y="${barY.toFixed(1)}" width="${plotW}" height="${barH}" rx="4" fill="#F1F5F9" />
          <rect x="${padL}" y="${barY.toFixed(1)}" width="${barW.toFixed(1)}" height="${barH}" rx="4"
                fill="${fillColor}" class="chart-hover-target" data-tip="${esc(tipHtml)}" />
          <text x="${(padL + barW + 7).toFixed(1)}" y="${(yCenter + 4).toFixed(1)}"
                fill="${isAlert ? '#DC2626' : '#1B365D'}" font-size="11" font-weight="700" class="num">${esc(fmtCompactAxis(it.value, valuePrefix, valueSuffix))}</text>
        `;

        if (it.threshold !== null && it.threshold > 0) {
          const tx = padL + (it.threshold / maxVal) * plotW;
          barsSvg += `
            <line x1="${tx.toFixed(1)}" y1="${(barY - 4).toFixed(1)}" x2="${tx.toFixed(1)}" y2="${(barY + barH + 4).toFixed(1)}"
                  stroke="#C86D1F" stroke-width="2" stroke-dasharray="3,2" />
          `;
        }
      });

      const isPesoBar = valuePrefix === '₱';
      const legendHtml = hasThreshold ? (isPesoBar ? `
        <div class="chart-legend">
          <span class="chart-legend-item"><span class="chart-legend-swatch" style="background:#1B365D"></span>Within Credit Limit</span>
          <span class="chart-legend-item"><span class="chart-legend-swatch" style="background:#DC2626"></span>Over Credit Limit</span>
          <span class="chart-legend-item"><span class="chart-legend-swatch" style="background:#C86D1F"></span>Dashed Line = Credit Limit</span>
        </div>
      ` : `
        <div class="chart-legend">
          <span class="chart-legend-item"><span class="chart-legend-swatch" style="background:#1B365D"></span>Healthy Stock</span>
          <span class="chart-legend-item"><span class="chart-legend-swatch" style="background:#DC2626"></span>Low Stock (&le; Reorder)</span>
          <span class="chart-legend-item"><span class="chart-legend-swatch" style="background:#C86D1F"></span>Dashed Line = Reorder Threshold</span>
        </div>
      `) : '';

      containerEl.innerHTML = `
        <div class="chart-svg-wrap">
          <svg viewBox="0 0 ${vbW} ${vbH}" class="chart-svg" role="img" aria-label="Horizontal Bar Chart">
            ${gridSvg}
            ${barsSvg}
          </svg>
          ${legendHtml}
        </div>
      `;
      bindHoverTooltips(containerEl);
      return;
    }

    // Vertical Bar Chart
    const vbW = 640;
    const vbH = Math.max(210, (opts && opts.height) || 240);
    const padL = 62;
    const padR = 16;
    const padT = 18;
    const padB = 46;
    const plotW = vbW - padL - padR;
    const plotH = vbH - padT - padB;

    let gridSvg = '';
    for (let t = 0; t <= 4; t++) {
      const val = (maxVal / 4) * t;
      const y = padT + plotH - (val / maxVal) * plotH;
      gridSvg += `
        <line x1="${padL}" y1="${y.toFixed(1)}" x2="${vbW - padR}" y2="${y.toFixed(1)}"
              stroke="#E2E8F0" stroke-width="1" ${t > 0 ? 'stroke-dasharray="3,3"' : ''} />
        <text x="${padL - 8}" y="${(y + 4).toFixed(1)}" text-anchor="end" fill="#64748B" font-size="11" class="num">${esc(fmtCompactAxis(val, valuePrefix, valueSuffix))}</text>
      `;
    }

    const slotW = plotW / items.length;
    const barW = Math.min(44, Math.max(14, slotW * 0.58));
    let barsSvg = '';

    items.forEach((it, idx) => {
      const cx = padL + idx * slotW + slotW / 2;
      const h = (it.value / maxVal) * plotH;
      const y = padT + plotH - h;
      const isLow = it.threshold !== null && it.value <= it.threshold;
      const fillColor = it.color || (isLow ? '#DC2626' : DEFAULT_PALETTE[idx % 2]);

      const tipHtml = `
        <div class="chart-tooltip-title">${esc(it.label)}</div>
        <div class="chart-tooltip-row">
          <span>Value</span>
          <strong class="num">${esc(fmtVal(it.value, valuePrefix, valueSuffix))}</strong>
        </div>
        ${it.threshold !== null ? `<div class="chart-tooltip-row"><span>Threshold</span><strong class="num">${esc(fmtVal(it.threshold, valuePrefix, valueSuffix))}</strong></div>` : ''}
      `;

      barsSvg += `
        <rect x="${(cx - barW / 2).toFixed(1)}" y="${y.toFixed(1)}" width="${barW.toFixed(1)}" height="${Math.max(2, h).toFixed(1)}" rx="4"
              fill="${fillColor}" class="chart-hover-target" data-tip="${esc(tipHtml)}" />
        <text x="${cx.toFixed(1)}" y="${vbH - 18}" text-anchor="middle" fill="#334155" font-size="11">${esc(truncate(it.label, 12))}</text>
      `;

      if (it.threshold !== null && it.threshold > 0) {
        const ty = padT + plotH - (it.threshold / maxVal) * plotH;
        barsSvg += `
          <line x1="${(cx - barW / 2 - 4).toFixed(1)}" y1="${ty.toFixed(1)}" x2="${(cx + barW / 2 + 4).toFixed(1)}" y2="${ty.toFixed(1)}"
                stroke="#C86D1F" stroke-width="2" stroke-dasharray="3,2" />
        `;
      }
    });

    containerEl.innerHTML = `
      <div class="chart-svg-wrap">
        <svg viewBox="0 0 ${vbW} ${vbH}" class="chart-svg" role="img" aria-label="Vertical Bar Chart">
          ${gridSvg}
          ${barsSvg}
        </svg>
      </div>
    `;
    bindHoverTooltips(containerEl);
  }

  global.KiloCharts = {
    PALETTE: DEFAULT_PALETTE,
    renderLineAreaChart,
    renderDonutChart,
    renderBarChart
  };
})(window);
